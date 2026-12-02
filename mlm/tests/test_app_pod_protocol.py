"""The app's pod payload decoder (src/services/pod/protocol.ts) against lyra_mlm.ble, byte for byte.
Node runs the TypeScript file directly (type stripping, Node >= 23.6). SYNTHETIC payloads only."""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from lyra_mlm.ble import (GATT_UUIDS, CommandCode, DeviceInfoPayload, DeviceStatusPayload, EventStatusPayload,
                          ImuTelemetryPayload, PayloadOrigin, PhoneCommandPayload)

PROTOCOL_TS = Path(__file__).resolve().parents[2] / "src" / "services" / "pod" / "protocol.ts"
RUNNER = """
import { readFileSync } from 'node:fs';
const p = await import(process.argv[2]);
const out = JSON.parse(readFileSync(process.argv[3], 'utf8')).map(([kind, hex]) => {
  const bytes = Uint8Array.from(Buffer.from(hex, 'hex'));
  try {
    const v = kind === 'status' ? p.decodeDeviceStatus(bytes) : p.decodeEventStatus(bytes);
    const again = kind === 'status' ? p.encodeDeviceStatus(v) : p.encodeEventStatus(v);
    return { ok: true, value: v, reencoded: Buffer.from(again).toString('hex') };
  } catch (e) {
    return { ok: false, error: e instanceof p.PayloadError ? 'PayloadError' : String(e) };
  }
});
console.log(JSON.stringify(out));
"""
QUALITY = ["VALID", "DEGRADED", "INVALID", "MISSING", "UNSYNCHRONIZED"]
STATES = ["idle", "accumulating", "possible_event", "refractory"]
CANCELS = ["none", "cancelled_on_pod", "cancelled_on_phone"]
ORIGIN = {1: "hardware", 2: "simulated"}


def node_version() -> tuple[int, ...]:
    if shutil.which("node") is None:
        return (0,)
    out = subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip().lstrip("v")
    return tuple(int(x) for x in out.split(".")[:2])


pytestmark = pytest.mark.skipif(node_version() < (23, 6), reason="needs Node >= 23.6 (runs TypeScript directly)")


def run(vectors, tmp_path):
    (tmp_path / "runner.mjs").write_text(RUNNER)
    (tmp_path / "vectors.json").write_text(json.dumps(vectors))
    r = subprocess.run(["node", str(tmp_path / "runner.mjs"), PROTOCOL_TS.as_uri(), str(tmp_path / "vectors.json")],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_typescript_decoder_matches_python_payloads(tmp_path):
    rng = np.random.default_rng(0)
    statuses, events = [], []
    for _ in range(150):
        statuses.append(DeviceStatusPayload(
            origin=int(rng.integers(1, 3)), battery_percent=int(rng.integers(0, 101)), battery_mv=int(rng.integers(0, 65536)),
            emg_quality=int(rng.integers(0, 5)), imu_quality=int(rng.integers(0, 5)),
            heartbeat_seq=int(rng.integers(0, 65536)), uptime_s=int(rng.integers(0, 2**32))))
        events.append(EventStatusPayload(
            origin=int(rng.integers(1, 3)), event_id=int(rng.integers(0, 65536)), state=int(rng.integers(0, 4)),
            cancellation=int(rng.integers(0, 3)), timestamp_s=int(rng.integers(0, 2**32)),
            available_modalities=int(rng.integers(0, 4))))
    vectors = [["status", s.pack().hex()] for s in statuses] + [["event", e.pack().hex()] for e in events]
    out = run(vectors, tmp_path)
    for (kind, hexs), r, src in zip(vectors, out, statuses + events):
        assert r["ok"] and r["reencoded"] == hexs  # decode -> encode reproduces the exact bytes
        v = r["value"]
        assert v["origin"] == ORIGIN[int(src.origin)]
        if kind == "status":
            assert (v["batteryPercent"], v["batteryMv"], v["heartbeatSeq"], v["uptimeS"]) == \
                (src.battery_percent, src.battery_mv, src.heartbeat_seq, src.uptime_s)
            assert (v["emgQuality"], v["imuQuality"]) == (QUALITY[src.emg_quality], QUALITY[src.imu_quality])
        else:
            assert (v["eventId"], v["timestampS"], v["state"], v["cancellation"]) == \
                (src.event_id, src.timestamp_s, STATES[src.state], CANCELS[src.cancellation])
            assert (v["emgAvailable"], v["imuAvailable"]) == (bool(src.available_modalities & 1), bool(src.available_modalities & 2))


def test_typescript_decoder_rejects_what_python_rejects(tmp_path):
    good_s = DeviceStatusPayload(1, 80, 3900, 0, 1, 5, 100).pack()
    good_e = EventStatusPayload(2, 7, 2, 0, 1234, 3).pack()
    bad = [
        ("status", good_s[:12]),                      # wrong length
        ("status", b"\x02" + good_s[1:]),              # unknown protocol version
        ("status", good_s[:1] + b"\x03" + good_s[2:]),  # unknown origin
        ("status", good_s[:2] + b"\x65" + good_s[3:]),  # battery 101 %
        ("status", good_s[:5] + b"\x05" + good_s[6:]),  # unknown quality code
        ("event", good_e[:4] + b"\x04" + good_e[5:]),   # unknown event state
        ("event", good_e[:5] + b"\x03" + good_e[6:]),   # unknown cancellation code
        ("event", good_e[:10] + b"\x04"),              # modality bits outside 0..3
    ]
    out = run([[k, b.hex()] for k, b in bad], tmp_path)
    for (kind, b), r in zip(bad, out):
        assert r == {"ok": False, "error": "PayloadError"}, (kind, b.hex(), r)
        with pytest.raises(ValueError):
            (DeviceStatusPayload if kind == "status" else EventStatusPayload).unpack(b)


COMMAND_RUNNER = """
const p = await import(process.argv[2]);
const out = { uuids: p.GATT_UUIDS, encoded: [], decoded: [] };
for (const [origin, id] of [['hardware', 1], ['simulated', 513], ['hardware', 65535]])
  out.encoded.push(Buffer.from(p.encodePhoneCommand({ origin, command: 'cancel_event', eventId: id })).toString('hex'));
for (const hex of JSON.parse(process.argv[3])) {
  try { out.decoded.push(p.decodePhoneCommand(Uint8Array.from(Buffer.from(hex, 'hex')))); }
  catch (e) { out.decoded.push(e instanceof p.PayloadError ? 'PayloadError' : String(e)); }
}
console.log(JSON.stringify(out));
"""


def test_phone_command_and_gatt_uuids_match_python(tmp_path):
    good = PhoneCommandPayload(PayloadOrigin.SIMULATED, CommandCode.CANCEL_EVENT, 513).pack()
    probes = [good, good[:4], good[:2] + b"\x00" + good[3:], b"\x02" + good[1:]]
    (tmp_path / "cmd.mjs").write_text(COMMAND_RUNNER)
    r = subprocess.run(["node", str(tmp_path / "cmd.mjs"), PROTOCOL_TS.as_uri(), json.dumps([b.hex() for b in probes])],
                       capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    camel = {k: k.split("_")[0] + "".join(w.title() for w in k.split("_")[1:]) for k in GATT_UUIDS}
    assert {camel[k]: v for k, v in GATT_UUIDS.items()} == out["uuids"]
    assert out["encoded"] == [PhoneCommandPayload(o, CommandCode.CANCEL_EVENT, i).pack().hex()
                              for o, i in ((PayloadOrigin.HARDWARE, 1), (PayloadOrigin.SIMULATED, 513),
                                           (PayloadOrigin.HARDWARE, 65535))]
    assert out["decoded"] == [{"origin": "simulated", "command": "cancel_event", "eventId": 513}] + ["PayloadError"] * 3


INFO_IMU_RUNNER = """
const p = await import(process.argv[2]);
const run = (f) => { try { return f(); } catch (e) { return e instanceof p.PayloadError ? 'PayloadError' : String(e); } };
const hex = (b) => Buffer.from(b).toString('hex');
const bytes = (h) => Uint8Array.from(Buffer.from(h, 'hex'));
const v = JSON.parse(process.argv[3]);
console.log(JSON.stringify({
  info: v.info.map((h) => run(() => { const d = p.decodeDeviceInfo(bytes(h)); return { d, again: hex(p.encodeDeviceInfo(d)) }; })),
  imu: v.imu.map((h) => run(() => { const d = p.decodeImuTelemetry(bytes(h)); return { d, again: hex(p.encodeImuTelemetry(d)) }; })),
  cmds: ['start_imu_stream', 'stop_imu_stream'].map((command) => hex(p.encodePhoneCommand({ origin: 'hardware', command, eventId: 0 }))),
}));
"""


def test_typescript_device_info_and_imu_match_python(tmp_path):
    rng = np.random.default_rng(5)
    infos = [DeviceInfoPayload(1, 0, 2, 0, 1, int(rng.integers(0, 2**32)), 25, 8, 1000, int(rng.integers(0, 8)))
             for _ in range(20)]
    imus = []
    for _ in range(50):
        n = int(rng.integers(1, 9))
        imus.append(ImuTelemetryPayload(1, int(rng.integers(0, 65536)), int(rng.integers(0, 2**31)), int(rng.integers(0, 2**31)),
                                        25, int(rng.integers(0, 4)),
                                        tuple(tuple(int(x) for x in (*rng.integers(-16000, 16001, 3), *rng.integers(-20000, 20001, 3)))
                                              for _ in range(n))))
    good = imus[0].pack()
    bad_imu = [good[:14], good[:-1], good[:13] + b"\x00" + good[14:], good[:13] + b"\x09" + good[14:],
               good[:14] + b"\x04" + good[15:], good[:12] + b"\x00" + good[13:], b"\x02" + good[1:],
               good[:15] + (16001).to_bytes(2, "little") + good[17:]]
    bad_info = [infos[0].pack()[:14], infos[0].pack()[:14] + b"\x08"]
    (tmp_path / "r.mjs").write_text(INFO_IMU_RUNNER)
    vectors = {"info": [i.pack().hex() for i in infos] + [b.hex() for b in bad_info],
               "imu": [i.pack().hex() for i in imus] + [b.hex() for b in bad_imu]}
    r = subprocess.run(["node", str(tmp_path / "r.mjs"), PROTOCOL_TS.as_uri(), json.dumps(vectors)], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    for src, res in zip(infos, out["info"]):
        assert res["again"] == src.pack().hex()
        d = res["d"]
        assert (d["deviceId"], d["firmware"], d["imuOdrHz"], d["accelRangeG"], d["gyroRangeDps"]) == \
            (src.device_id, "0.2.0", 25, 8, 1000)
        assert (d["imuPresent"], d["emgPresent"], d["fuelGaugePresent"]) == tuple(bool(src.sensor_flags & b) for b in (1, 2, 4))
    assert out["info"][len(infos):] == ["PayloadError"] * len(bad_info)
    for src, res in zip(imus, out["imu"]):
        assert res["again"] == src.pack().hex()  # decode -> encode reproduces the exact bytes
        d = res["d"]
        assert (d["seq"], d["firstIndex"], d["t0Ms"], d["status"]) == (src.seq, src.first_index, src.t0_ms, src.status)
        for i, (s, raw) in enumerate(zip(d["samples"], src.samples)):
            assert s["index"] == src.first_index + i
            assert [round(s[k] * 1000) for k in ("ax", "ay", "az")] == list(raw[:3])  # g <- mg
            assert [round(s[k] * 10) for k in ("gx", "gy", "gz")] == list(raw[3:])  # deg/s <- 0.1 deg/s
    assert out["imu"][len(imus):] == ["PayloadError"] * len(bad_imu)
    assert out["cmds"] == [PhoneCommandPayload(PayloadOrigin.HARDWARE, c, 0).pack().hex()
                           for c in (CommandCode.START_IMU_STREAM, CommandCode.STOP_IMU_STREAM)]
