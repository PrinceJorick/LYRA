# LYRA BLE protocol v1 (pod ↔ phone)

This is the one contract between the pod firmware and the app. Three implementations must produce the same bytes:

| Side | File |
|---|---|
| Reference (Python) | `mlm/src/lyra_mlm/ble.py` |
| Pod firmware (C) | `firmware/components/lyra_pod/lyra_ble.c` / `.h` |
| App (TypeScript) | `src/services/pod/protocol.ts` |

Parity tests: `mlm/tests/test_firmware_core.py` (C ↔ Python) and `mlm/tests/test_app_pod_protocol.py` (TypeScript ↔ Python),
including the UUID strings. Run them with `cd mlm && uv run --extra dev pytest tests/test_firmware_core.py tests/test_app_pod_protocol.py`.

| Status | |
|---|---|
| Codecs in Python, C and TypeScript | Implemented and tested (byte-for-byte parity) |
| Firmware GATT server (`firmware/lyra_pod_fw`) | Implemented; compiles on ESP-IDF v6.1.1. **Not tested on a board** |
| App BLE client (`src/services/pod/blePodLink.ts`) | Implemented; tested against a fake BLE module. **Not tested with a real pod** |

## Architecture

```
BMI270 --I2C--> ESP32-S3 (GATT server, peripheral) ==BLE==> phone (GATT client, central) --> app
```

The BMI270 does not talk Bluetooth. The ESP32-S3 reads it over I2C and serves the GATT service below.

## GATT service

One custom primary service. The base is a random 128-bit UUID, never the Bluetooth SIG base.

| Part | UUID | Properties | Payload |
|---|---|---|---|
| LYRA Pod service | `28b70001-8eb8-490a-aaa2-b981ca09340c` | primary service | |
| Device status | `28b70002-8eb8-490a-aaa2-b981ca09340c` | read, notify | §1, 13 B |
| Event status | `28b70003-8eb8-490a-aaa2-b981ca09340c` | read, **indicate** | §2, 11 B |
| Device configuration | `28b70004-8eb8-490a-aaa2-b981ca09340c` | read, write with response | §3, 10 B |
| Phone command | `28b70005-8eb8-490a-aaa2-b981ca09340c` | write with response | §4, 5 B |
| Device information | `28b70006-8eb8-490a-aaa2-b981ca09340c` | read | §5, 15 B |
| IMU telemetry | `28b70007-8eb8-490a-aaa2-b981ca09340c` | notify (only while streaming) | §6, 27–111 B |

### Advertising

- Name (scan response): `LYRA-XXXX`, where `XXXX` is the low 16 bits of the device id in hex.
- Advertising data: flags plus the complete 128-bit service UUID. The app scans with a service-UUID filter, and also
  accepts names starting with `LYRA`.
- One connection at a time. The pod advertises again after a disconnect.

### Common rules

- Little-endian. Byte 0 is always `version` (1), byte 1 is always `origin` (1 = HARDWARE, 2 = SIMULATED).
- The app shows SIMULATED payloads as simulated. The live link rejects any SIMULATED telemetry or device info.
- Unknown versions, origins, enum codes, out-of-range values and wrong lengths are rejected whole. Nothing is decoded
  partly or guessed. A pod with a different protocol version is refused with "Incompatible pod firmware".
- A malformed write is rejected with an ATT application error: `0x80` malformed, `0x81` ATT MTU too small to stream.
- Pairing/bonding is not used in v1 (open link). See "Open items".

## 1. Device status (notify every 5 s, read) — `<BBBHBBHI`, 13 bytes

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0 | version | u8 | 1 |
| 1 | origin | u8 | |
| 2 | battery_percent | u8 | 0–100, MAX17048 state of charge |
| 3 | battery_mv | u16 | MAX17048 cell voltage. **0 = no fuel-gauge reading**; the app then shows no battery |
| 5 | emg_quality | u8 | `QualityCode`: 0 VALID, 1 DEGRADED, 2 INVALID, 3 MISSING, 4 UNSYNCHRONIZED |
| 6 | imu_quality | u8 | same codes. Firmware 0.2: VALID (reads OK), INVALID (read errors), MISSING (BMI270 not found) |
| 7 | heartbeat_seq | u16 | +1 per status; a gap reveals a missed notification |
| 9 | uptime_s | u32 | pod clock (seconds since boot) |

Firmware 0.2 always reports `emg_quality` = MISSING: the MyoWare ENV channel is not sampled yet.

## 2. Event status (indicate, read) — `<BBHBBIB`, 11 bytes

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0, 1 | version, origin | u8, u8 | |
| 2 | event_id | u16 | per possible event |
| 4 | state | u8 | 0 IDLE, 1 ACCUMULATING, 2 POSSIBLE_EVENT, 3 REFRACTORY |
| 5 | cancellation | u8 | 0 NONE, 1 CANCELLED_ON_POD, 2 CANCELLED_ON_PHONE |
| 6 | timestamp_s | u32 | pod uptime at the change |
| 10 | available_modalities | u8 | bit 0 EMG, bit 1 IMU |

Indicate (acknowledged) so a possible event or a cancellation is not silently lost. On `POSSIBLE_EVENT` the app shows
"Possible convulsive seizure detected. This is not a diagnosis." and starts the cancellation countdown.

**Firmware 0.2 runs no detector.** Its event status is always `IDLE`, event id 0, and it never indicates a possible
event. Live alerts need the detector port (`firmware/components/lyra_pod/lyra_pod.c`) plus the MyoWare ENV channel.

## 3. Device configuration (write with response, read) — `<BBHBHHB`, 10 bytes

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0, 1 | version, origin | u8, u8 | |
| 2 | emg_rate_hz | u16 | 50 (locked) |
| 4 | imu_odr_hz | u8 | 25 or 50 |
| 5 | window_ms | u16 | |
| 7 | step_ms | u16 | 0 < step ≤ window |
| 9 | countdown_s | u8 | 7–10 |

Only `countdown_s` is applied in v1; rates and windows are fixed by the trained model. The app does not write this
characteristic yet.

## 4. Phone command (write with response) — `<BBBH`, 5 bytes

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0, 1 | version, origin | u8, u8 | origin SIMULATED only when talking to the simulated pod |
| 2 | command | u8 | 1 CANCEL_EVENT, 2 START_IMU_STREAM, 3 STOP_IMU_STREAM. Others rejected |
| 3 | event_id | u16 | CANCEL_EVENT: the event being cancelled. Stream commands: 0 |

- CANCEL_EVENT for the pod's current `event_id` cancels like the pod button and the pod indicates
  `(IDLE, CANCELLED_ON_PHONE)`. A stale id is ignored, so a late cancel never resets a newer event.
- START_IMU_STREAM restarts the sample index and packet sequence at 0. It fails with `0x81` if the ATT MTU cannot carry
  one sample (MTU < 30).
- STOP_IMU_STREAM stops telemetry. The pod also stops streaming on disconnect or when the phone unsubscribes.

Example: start streaming = `01 01 02 00 00`.

## 5. Device information (read) — `<BBBBBBIBBHB`, 15 bytes

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0, 1 | version, origin | u8, u8 | |
| 2 | fw_major | u8 | firmware 0.2.0 → 0, 2, 0 |
| 3 | fw_minor | u8 | |
| 4 | fw_patch | u8 | |
| 5 | hw_rev | u8 | `CONFIG_LYRA_HW_REV` |
| 6 | device_id | u32 | logical id: random, generated on first boot and kept in NVS. **Not the Bluetooth address** |
| 10 | imu_odr_hz | u8 | 25 |
| 11 | accel_range_g | u8 | 8 (±8 g) |
| 12 | gyro_range_dps | u16 | 1000 (±1000 °/s) |
| 14 | sensor_flags | u8 | bit 0 BMI270 answered at boot, bit 1 MyoWare ENV sampled, bit 2 MAX17048 answered. 0–7 |

The app shows the id as `LYRA-1A2B3C4D`. It survives reflashing the app; erasing NVS (`idf.py erase-flash`) makes a new one.

## 6. IMU telemetry (notify) — header `<BBHIIBBB` (15 B) + count × `<hhhhhh` (12 B)

| Offset | Field | Type | Notes |
|---|---|---|---|
| 0, 1 | version, origin | u8, u8 | always HARDWARE from the pod |
| 2 | seq | u16 | packet counter since START_IMU_STREAM, wraps |
| 4 | first_index | u32 | index of the first sample since START_IMU_STREAM |
| 8 | t0_ms | u32 | pod uptime (ms) when the first sample was read |
| 12 | odr_hz | u8 | 25; sample *i* is nominally at `t0_ms + i × 1000 / odr_hz` |
| 13 | count | u8 | 1–8 samples (firmware 0.2 sends up to 5: one packet per 200 ms) |
| 14 | status | u8 | bit 0 READ_ERROR: a sensor read failed since the last packet. bit 1 DROPPED: samples were not sent (no BLE buffer, or MTU too small) |
| 15 + 12k | ax, ay, az | i16 ×3 | acceleration, **milli-g** (1 mg = 0.001 g) |
| 21 + 12k | gx, gy, gz | i16 ×3 | angular rate, **0.1 °/s** |

- Samples in a packet are consecutive (`first_index + k`). A failed read is skipped, never repeated or interpolated;
  its index is not reused, so the gap shows the loss. The app counts gaps as "lost" and ignores samples whose index it
  has already seen (repeated packets).
- Validation: |a| ≤ 16000 mg and |g| ≤ 20000 (2000 °/s), the BMI270's widest ranges. Anything outside rejects the
  packet.
- Axes are the BMI270's own axes (datasheet figure "Device orientation"); no remapping to body axes.
- Size: 15 + 12 × count bytes. 5 samples = 75 B, which needs an ATT MTU ≥ 78. The pod prefers MTU 185; the app
  requests 185 on Android (iOS negotiates by itself). With a smaller MTU the pod sends fewer samples per packet.

### Example packet

Firmware stream, packet 3, 5 samples starting at index 15, pod still on a table (z ≈ +1 g):

```
01 01 03 00 0f 00 00 00 a8 61 00 00 19 05 00
0c 00 f6 ff e8 03 03 00 fe ff 00 00   <- sample 15: a = (+0.012, -0.010, +1.000) g, g = (+0.3, -0.2, 0.0) °/s
... 4 more samples ...
```

Header: version 1, origin HARDWARE, seq 3, first_index 15, t0_ms 25000, 25 Hz, 5 samples, status 0.

## Connection sequence (app)

1. Check Bluetooth state and permissions (Android 12+: Nearby devices; Android ≤ 11: location; iOS: Bluetooth).
2. Scan 8 s for the service UUID → list `LYRA-XXXX` pods.
3. Connect (10 s timeout) → discover services (8 s timeout). All six characteristics must be present.
4. Android: request MTU 185.
5. Read Device information. A wrong protocol version or a SIMULATED origin ends the connection with an error.
6. Read Device status, then subscribe to Device status, Event status and IMU telemetry.
7. State `connected`. **Start streaming** writes START_IMU_STREAM; the state becomes `streaming` on the first packet.
8. **Stop streaming** writes STOP_IMU_STREAM. **Disconnect** stops all reconnection attempts.

States: `idle → (unsupported | bluetooth_off | permission_required) → scanning → found → connecting → discovering →
connected → streaming`, plus `reconnecting` and `error`.

### Errors and reconnection

- Unexpected disconnect: up to 5 reconnect attempts after 1, 2, 5, 10 and 20 s, then `error` with a Retry button. A
  stream that was running is restarted after reconnecting.
- BLE listeners are registered once for the app's lifetime, so reconnects never add duplicate subscriptions.
- Telemetry stops for more than 1.5 s while streaming: the Signal Preview shows "Interrupted" and says the traces are
  the last data received, not live values. The Device screen shows "No data for N s" after 2 s.

## Wi-Fi transport (Expo Go and web)

Expo Go and the web build have no BLE module, so `livePod` reaches the pod over Wi-Fi instead
(`src/services/pod/wifi.ts`). The payloads are the same bytes as over BLE.

- The pod joins the local Wi-Fi as a station, announces `lyra-pod.local` over mDNS, and serves a WebSocket at
  `ws://lyra-pod.local/pod` (port 80). The phone and the pod must be on the same network. Set
  `EXPO_PUBLIC_POD_HOST` (for example to the pod's IP) when `.local` names do not resolve.
- Each binary frame is `[channel][payload]`. The channel is the low byte of the characteristic UUID: `0x02`
  device status, `0x03` event status, `0x05` phone command (phone → pod), `0x06` device information.
- On every new socket the pod sends device information, then device status, then the current event status.
  After that it sends status as a heartbeat and event status on every state change.
- The app applies the same checks as on BLE. Device information must be `HARDWARE`, and every payload is decoded by
  `protocol.ts`. A dropped socket goes through the same reconnect schedule.
- WebSocket runs over TCP, so frames are not lost silently while the socket is open. A broken socket ends the link,
  just as a BLE disconnect does.
- There is no authentication or encryption yet, which is the same open item as BLE pairing below.

## Not in v1

- Research data transfer (chunked raw windows with CRC) — deferred.
- sEMG (MyoWare ENV) telemetry: add a characteristic with its own header; the IMU format stays unchanged.

## Open items

- Pairing/bonding and encryption (LE Secure Connections). Today any phone in range can connect and read sensor data.
- Whether to add the standard Battery (0x180F) and Device Information (0x180A) services.
- Connection parameters (interval/latency) for battery life.
