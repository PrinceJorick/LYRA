"""BLE payload schemas (protocol v1): pod = GATT peripheral/server, phone = GATT central/client.

The reference for firmware/components/lyra_pod/lyra_ble.c and src/services/pod/protocol.ts
(docs/BLE_PROTOCOL.md). Every payload carries an origin byte so a simulated payload can never pass
as a hardware reading. Status and event payloads are always on; BMI270 telemetry is streamed only
after the phone sends START_IMU_STREAM.
"""

from __future__ import annotations

import struct
from dataclasses import astuple, dataclass, fields
from enum import IntEnum
from typing import ClassVar

from .confirmation import ConfirmationState
from .quality import QualityState

PROTOCOL_VERSION = 1

# GATT layout (docs/BLE_PROTOCOL.md). A random 128-bit base (uuid4),
# never the Bluetooth SIG base; the low 16 bits of the first group number the service and its parts.
# The firmware (lyra_ble.h) and the app (src/services/pod/protocol.ts) must use exactly these strings.
GATT_BASE = "28b7{:04x}-8eb8-490a-aaa2-b981ca09340c"
GATT_UUIDS = {
    "service": GATT_BASE.format(0x0001),
    "device_status": GATT_BASE.format(0x0002),  # read + notify
    "event_status": GATT_BASE.format(0x0003),  # read + indicate (acknowledged: safety-relevant)
    "device_config": GATT_BASE.format(0x0004),  # read + write with response
    "phone_command": GATT_BASE.format(0x0005),  # write with response
    "device_info": GATT_BASE.format(0x0006),  # read
    "imu_telemetry": GATT_BASE.format(0x0007),  # notify, only while streaming
}


class PayloadOrigin(IntEnum):
    HARDWARE = 1
    SIMULATED = 2


class QualityCode(IntEnum):
    VALID = 0
    DEGRADED = 1
    INVALID = 2
    MISSING = 3
    UNSYNCHRONIZED = 4

    @classmethod
    def of(cls, state: QualityState) -> QualityCode:
        return cls[state.value]


class EventStateCode(IntEnum):
    IDLE = 0
    ACCUMULATING = 1
    POSSIBLE_EVENT = 2
    REFRACTORY = 3

    @classmethod
    def of(cls, state: ConfirmationState) -> EventStateCode:
        return cls[state.name]


class CancellationCode(IntEnum):
    NONE = 0
    CANCELLED_ON_POD = 1  # tactile cancellation button
    CANCELLED_ON_PHONE = 2


class CommandCode(IntEnum):
    CANCEL_EVENT = 1  # the user cancelled the alert on the phone
    START_IMU_STREAM = 2  # event_id 0
    STOP_IMU_STREAM = 3  # event_id 0


class _Payload:
    FORMAT: ClassVar[str]  # little-endian; first byte is always PROTOCOL_VERSION
    ENUMS: ClassVar[dict[str, type[IntEnum]]] = {}
    RANGES: ClassVar[dict[str, tuple[int, int]]] = {}

    def __post_init__(self) -> None:
        for name, enum in self.ENUMS.items():
            object.__setattr__(self, name, enum(getattr(self, name)))  # unknown codes raise
        for name, (lo, hi) in self.RANGES.items():
            if not lo <= getattr(self, name) <= hi:
                raise ValueError(f"{name}={getattr(self, name)} outside {lo}..{hi}")

    def pack(self) -> bytes:
        return struct.pack(self.FORMAT, PROTOCOL_VERSION, *astuple(self))

    @classmethod
    def unpack(cls, data: bytes):
        if len(data) != struct.calcsize(cls.FORMAT):
            raise ValueError(f"{cls.__name__}: expected {struct.calcsize(cls.FORMAT)} bytes, got {len(data)}")
        version, *values = struct.unpack(cls.FORMAT, data)
        if version != PROTOCOL_VERSION:
            raise ValueError(f"unsupported protocol version {version}")
        return cls(**dict(zip((f.name for f in fields(cls)), values)))


@dataclass(frozen=True)
class DeviceStatusPayload(_Payload):
    """Battery (MAX17048), per-modality sensor health and heartbeat."""

    FORMAT = "<BBBHBBHI"
    ENUMS = {"origin": PayloadOrigin, "emg_quality": QualityCode, "imu_quality": QualityCode}
    RANGES = {"battery_percent": (0, 100)}
    origin: PayloadOrigin
    battery_percent: int
    battery_mv: int
    emg_quality: QualityCode
    imu_quality: QualityCode
    heartbeat_seq: int
    uptime_s: int


@dataclass(frozen=True)
class EventStatusPayload(_Payload):
    """Possible-event state from EventConfirmation plus user cancellation status."""

    FORMAT = "<BBHBBIB"
    ENUMS = {"origin": PayloadOrigin, "state": EventStateCode, "cancellation": CancellationCode}
    RANGES = {"available_modalities": (0, 3)}
    origin: PayloadOrigin
    event_id: int
    state: EventStateCode
    cancellation: CancellationCode
    timestamp_s: int  # pod uptime at the state change
    available_modalities: int  # bit 0 = EMG, bit 1 = IMU


@dataclass(frozen=True)
class DeviceConfigPayload(_Payload):
    """Phone -> pod configuration. EMG rate is not yet specified for the hardware."""

    FORMAT = "<BBHBHHB"
    ENUMS = {"origin": PayloadOrigin}
    RANGES = {"emg_rate_hz": (1, 65535), "window_ms": (1, 65535), "step_ms": (1, 65535),
              "countdown_s": (7, 10)}
    origin: PayloadOrigin
    emg_rate_hz: int
    imu_odr_hz: int  # 25 initial, 50 experimental
    window_ms: int
    step_ms: int
    countdown_s: int  # phone cancellation countdown; 8 s app default vs 10 s pod spec is unresolved

    def __post_init__(self) -> None:
        super().__post_init__()
        if self.imu_odr_hz not in (25, 50):
            raise ValueError("imu_odr_hz must be 25 (initial) or 50 (experimental)")
        if not 0 < self.step_ms <= self.window_ms:
            raise ValueError("need 0 < step_ms <= window_ms")


@dataclass(frozen=True)
class PhoneCommandPayload(_Payload):
    """Phone -> pod command (DRAFT). CANCEL_EVENT names the event_id of the EventStatus being cancelled.
    The pod ignores a stale id and confirms a valid cancel with EventStatus(IDLE, CANCELLED_ON_PHONE)."""

    FORMAT = "<BBBH"
    ENUMS = {"origin": PayloadOrigin, "command": CommandCode}
    origin: PayloadOrigin
    command: CommandCode
    event_id: int


@dataclass(frozen=True)
class DeviceInfoPayload(_Payload):
    """Firmware version, logical device id (kept in NVS, not the BLE address), IMU settings, sensor presence."""

    FORMAT = "<BBBBBBIBBHB"
    ENUMS = {"origin": PayloadOrigin}
    RANGES = {"sensor_flags": (0, 7)}
    origin: PayloadOrigin
    fw_major: int
    fw_minor: int
    fw_patch: int
    hw_rev: int
    device_id: int
    imu_odr_hz: int
    accel_range_g: int
    gyro_range_dps: int
    sensor_flags: int  # bit 0 BMI270 ok, bit 1 MyoWare ENV sampled, bit 2 MAX17048 ok


IMU_HEADER = "<BBHIIBBB"
IMU_SAMPLE = "<hhhhhh"
IMU_MAX_SAMPLES = 8
ACCEL_LIMIT_MG = 16000  # BMI270 widest range, +-16 g
GYRO_LIMIT_DDPS = 20000  # +-2000 deg/s in 0.1 deg/s


@dataclass(frozen=True)
class ImuTelemetryPayload:
    """BMI270 samples, variable count (1..8). Acceleration in mg, rotation rate in 0.1 deg/s (int16).
    first_index counts samples since streaming started, so a gap shows lost samples. status bit 0: a sensor
    read failed (skipped), bit 1: samples dropped because the BLE queue was full."""

    origin: PayloadOrigin
    seq: int
    first_index: int
    t0_ms: int
    odr_hz: int
    status: int
    samples: tuple[tuple[int, int, int, int, int, int], ...]

    def __post_init__(self) -> None:
        object.__setattr__(self, "origin", PayloadOrigin(self.origin))
        if not 1 <= len(self.samples) <= IMU_MAX_SAMPLES:
            raise ValueError(f"sample count {len(self.samples)} outside 1..{IMU_MAX_SAMPLES}")
        if self.odr_hz < 1 or not 0 <= self.status <= 3:
            raise ValueError("odr_hz must be >= 1 and status 0..3")
        for s in self.samples:
            if any(abs(a) > ACCEL_LIMIT_MG for a in s[:3]) or any(abs(g) > GYRO_LIMIT_DDPS for g in s[3:]):
                raise ValueError(f"sample {s} outside the BMI270 range")

    def pack(self) -> bytes:
        head = struct.pack(IMU_HEADER, PROTOCOL_VERSION, self.origin, self.seq, self.first_index, self.t0_ms,
                           self.odr_hz, len(self.samples), self.status)
        return head + b"".join(struct.pack(IMU_SAMPLE, *s) for s in self.samples)

    @classmethod
    def unpack(cls, data: bytes) -> ImuTelemetryPayload:
        hl, sl = struct.calcsize(IMU_HEADER), struct.calcsize(IMU_SAMPLE)
        if len(data) < hl:
            raise ValueError(f"ImuTelemetry: {len(data)} bytes, header needs {hl}")
        version, origin, seq, first, t0, odr, count, status = struct.unpack_from(IMU_HEADER, data)
        if version != PROTOCOL_VERSION:
            raise ValueError(f"unsupported protocol version {version}")
        if len(data) != hl + count * sl:
            raise ValueError(f"ImuTelemetry: expected {hl + count * sl} bytes, got {len(data)}")
        samples = tuple(struct.unpack_from(IMU_SAMPLE, data, hl + i * sl) for i in range(count))
        return cls(origin, seq, first, t0, odr, status, samples)
