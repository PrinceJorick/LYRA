// Pod <-> phone BLE payloads (protocol v1, docs/BLE_PROTOCOL.md). Byte-exact with
// mlm/src/lyra_mlm/ble.py and firmware/components/lyra_pod/lyra_ble.c (parity checked by
// mlm/tests/test_app_pod_protocol.py). Little-endian. Unknown versions, origins, codes and wrong
// lengths are rejected, never guessed. Self-contained so Node can run it for that test.

export const PROTOCOL_VERSION = 1;
export const DEVICE_STATUS_LENGTH = 13; // <BBBHBBHI
export const EVENT_STATUS_LENGTH = 11; // <BBHBBIB
export const PHONE_COMMAND_LENGTH = 5; // <BBBH
export const DEVICE_INFO_LENGTH = 15; // <BBBBBBIBBHB
export const IMU_HEADER_LENGTH = 15; // <BBHIIBBB, then `count` samples of <hhhhhh
export const IMU_SAMPLE_LENGTH = 12;
export const IMU_MAX_SAMPLES = 8; // 15 + 8 x 12 = 111 B, fits an ATT MTU of 114 or more
/** Physical limits of the BMI270 at its widest ranges (±16 g, ±2000 deg/s): larger values are corrupt. */
export const ACCEL_LIMIT_MG = 16000;
export const GYRO_LIMIT_DDPS = 20000;

/** GATT layout. Same strings as lyra_mlm.ble.GATT_UUIDS and lyra_ble.h. */
export const GATT_UUIDS = {
  service: '28b70001-8eb8-490a-aaa2-b981ca09340c',
  deviceStatus: '28b70002-8eb8-490a-aaa2-b981ca09340c', // read + notify
  eventStatus: '28b70003-8eb8-490a-aaa2-b981ca09340c', // read + indicate
  deviceConfig: '28b70004-8eb8-490a-aaa2-b981ca09340c', // read + write with response
  phoneCommand: '28b70005-8eb8-490a-aaa2-b981ca09340c', // write with response
  deviceInfo: '28b70006-8eb8-490a-aaa2-b981ca09340c', // read
  imuTelemetry: '28b70007-8eb8-490a-aaa2-b981ca09340c', // notify, only while streaming
};

/** Every payload says whether it came from pod hardware or a simulation; show simulated ones as simulated. */
export type PayloadOrigin = 'hardware' | 'simulated';
export type QualityCode = 'VALID' | 'DEGRADED' | 'INVALID' | 'MISSING' | 'UNSYNCHRONIZED';
export type EventState = 'idle' | 'accumulating' | 'possible_event' | 'refractory';
export type Cancellation = 'none' | 'cancelled_on_pod' | 'cancelled_on_phone';
/** Phone -> pod. cancel_event: the user cancelled the alert on the phone. The stream commands carry eventId 0. */
export type PhoneCommand = 'cancel_event' | 'start_imu_stream' | 'stop_imu_stream';

const ORIGINS: Record<number, PayloadOrigin> = { 1: 'hardware', 2: 'simulated' };
const QUALITY: QualityCode[] = ['VALID', 'DEGRADED', 'INVALID', 'MISSING', 'UNSYNCHRONIZED'];
const STATES: EventState[] = ['idle', 'accumulating', 'possible_event', 'refractory'];
const CANCELS: Cancellation[] = ['none', 'cancelled_on_pod', 'cancelled_on_phone'];
const COMMANDS: Record<number, PhoneCommand> = { 1: 'cancel_event', 2: 'start_imu_stream', 3: 'stop_imu_stream' };
const COMMAND_CODES: Record<PhoneCommand, number> = { cancel_event: 1, start_imu_stream: 2, stop_imu_stream: 3 };

export interface DeviceStatusPayload {
  origin: PayloadOrigin;
  batteryPercent: number;
  batteryMv: number;
  emgQuality: QualityCode;
  imuQuality: QualityCode;
  heartbeatSeq: number;
  uptimeS: number;
}

export interface EventStatusPayload {
  origin: PayloadOrigin;
  eventId: number;
  state: EventState;
  cancellation: Cancellation;
  /** Pod uptime (s) at the state change: pod clock, not phone time. */
  timestampS: number;
  emgAvailable: boolean;
  imuAvailable: boolean;
}

export interface PhoneCommandPayload {
  origin: PayloadOrigin;
  command: PhoneCommand;
  /** The event_id of the EventStatus being cancelled; the pod ignores a stale id. */
  eventId: number;
}

export interface DeviceInfoPayload {
  origin: PayloadOrigin;
  firmware: string; // "major.minor.patch"
  hardwareRev: number;
  /** Stable logical id generated once and kept in the pod's NVS; not the Bluetooth address. */
  deviceId: number;
  imuOdrHz: number;
  accelRangeG: number;
  gyroRangeDps: number;
  imuPresent: boolean; // BMI270 answered and was configured at boot
  emgPresent: boolean; // MyoWare ENV wired and sampled (not in firmware 0.2)
  fuelGaugePresent: boolean; // MAX17048 answered on I2C
}

/** One BMI270 sample. Acceleration in g, rotation rate in deg/s (wire units: mg and 0.1 deg/s). */
export interface ImuSample {
  index: number; // sample counter since streaming started; a gap means samples were lost
  tMs: number; // pod uptime in ms (nominal: t0 + i x period)
  ax: number; ay: number; az: number;
  gx: number; gy: number; gz: number;
}

export interface ImuTelemetryPayload {
  origin: PayloadOrigin;
  seq: number; // packet counter (u16, wraps)
  firstIndex: number;
  t0Ms: number;
  odrHz: number;
  /** Bit 0: a sensor read failed since the last packet (those samples were skipped). Bit 1: samples were dropped (queue full). */
  status: number;
  samples: ImuSample[];
}

export const IMU_STATUS_READ_ERROR = 1;
export const IMU_STATUS_DROPPED = 2;

export class PayloadError extends Error {}

function view(bytes: Uint8Array, length: number, name: string): DataView {
  if (bytes.length < 2 || bytes.length !== length) throw new PayloadError(`${name}: expected ${length} bytes, got ${bytes.length}`);
  if (bytes[0] !== PROTOCOL_VERSION) throw new PayloadError(`${name}: unsupported protocol version ${bytes[0]}`);
  if (!(bytes[1] in ORIGINS)) throw new PayloadError(`${name}: unknown origin ${bytes[1]}`);
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function code<T>(table: T[], value: number, field: string): T {
  if (value >= table.length) throw new PayloadError(`${field}: unknown code ${value}`);
  return table[value];
}

export function decodeDeviceStatus(bytes: Uint8Array): DeviceStatusPayload {
  const v = view(bytes, DEVICE_STATUS_LENGTH, 'DeviceStatus');
  const batteryPercent = v.getUint8(2);
  if (batteryPercent > 100) throw new PayloadError(`battery_percent ${batteryPercent} outside 0..100`);
  return {
    origin: ORIGINS[v.getUint8(1)],
    batteryPercent,
    batteryMv: v.getUint16(3, true),
    emgQuality: code(QUALITY, v.getUint8(5), 'emg_quality'),
    imuQuality: code(QUALITY, v.getUint8(6), 'imu_quality'),
    heartbeatSeq: v.getUint16(7, true),
    uptimeS: v.getUint32(9, true),
  };
}

export function decodeEventStatus(bytes: Uint8Array): EventStatusPayload {
  const v = view(bytes, EVENT_STATUS_LENGTH, 'EventStatus');
  const available = v.getUint8(10);
  if (available > 3) throw new PayloadError(`available_modalities ${available} outside 0..3`);
  return {
    origin: ORIGINS[v.getUint8(1)],
    eventId: v.getUint16(2, true),
    state: code(STATES, v.getUint8(4), 'state'),
    cancellation: code(CANCELS, v.getUint8(5), 'cancellation'),
    timestampS: v.getUint32(6, true),
    emgAvailable: (available & 1) !== 0,
    imuAvailable: (available & 2) !== 0,
  };
}

const originCode = (o: PayloadOrigin) => (o === 'hardware' ? 1 : 2);

/** For the simulated pod: the bytes real firmware would send. */
export function encodeDeviceStatus(p: DeviceStatusPayload): Uint8Array {
  const b = new Uint8Array(DEVICE_STATUS_LENGTH);
  const v = new DataView(b.buffer);
  v.setUint8(0, PROTOCOL_VERSION);
  v.setUint8(1, originCode(p.origin));
  v.setUint8(2, p.batteryPercent);
  v.setUint16(3, p.batteryMv, true);
  v.setUint8(5, QUALITY.indexOf(p.emgQuality));
  v.setUint8(6, QUALITY.indexOf(p.imuQuality));
  v.setUint16(7, p.heartbeatSeq, true);
  v.setUint32(9, p.uptimeS, true);
  return b;
}

export function encodeEventStatus(p: EventStatusPayload): Uint8Array {
  const b = new Uint8Array(EVENT_STATUS_LENGTH);
  const v = new DataView(b.buffer);
  v.setUint8(0, PROTOCOL_VERSION);
  v.setUint8(1, originCode(p.origin));
  v.setUint16(2, p.eventId, true);
  v.setUint8(4, STATES.indexOf(p.state));
  v.setUint8(5, CANCELS.indexOf(p.cancellation));
  v.setUint32(6, p.timestampS, true);
  v.setUint8(10, (p.emgAvailable ? 1 : 0) | (p.imuAvailable ? 2 : 0));
  return b;
}

export function encodePhoneCommand(p: PhoneCommandPayload): Uint8Array {
  const b = new Uint8Array(PHONE_COMMAND_LENGTH);
  const v = new DataView(b.buffer);
  v.setUint8(0, PROTOCOL_VERSION);
  v.setUint8(1, originCode(p.origin));
  v.setUint8(2, COMMAND_CODES[p.command]);
  v.setUint16(3, p.eventId, true);
  return b;
}

/** For the simulated pod: validates a command exactly as the firmware does. */
export function decodePhoneCommand(bytes: Uint8Array): PhoneCommandPayload {
  const v = view(bytes, PHONE_COMMAND_LENGTH, 'PhoneCommand');
  const command = COMMANDS[v.getUint8(2)];
  if (!command) throw new PayloadError(`command: unknown code ${v.getUint8(2)}`);
  return { origin: ORIGINS[v.getUint8(1)], command, eventId: v.getUint16(3, true) };
}

export function decodeDeviceInfo(bytes: Uint8Array): DeviceInfoPayload {
  const v = view(bytes, DEVICE_INFO_LENGTH, 'DeviceInfo');
  const flags = v.getUint8(14);
  if (flags > 7) throw new PayloadError(`sensor_flags ${flags} outside 0..7`);
  return {
    origin: ORIGINS[v.getUint8(1)],
    firmware: `${v.getUint8(2)}.${v.getUint8(3)}.${v.getUint8(4)}`,
    hardwareRev: v.getUint8(5),
    deviceId: v.getUint32(6, true),
    imuOdrHz: v.getUint8(10),
    accelRangeG: v.getUint8(11),
    gyroRangeDps: v.getUint16(12, true),
    imuPresent: (flags & 1) !== 0,
    emgPresent: (flags & 2) !== 0,
    fuelGaugePresent: (flags & 4) !== 0,
  };
}

export function encodeDeviceInfo(p: DeviceInfoPayload): Uint8Array {
  const b = new Uint8Array(DEVICE_INFO_LENGTH);
  const v = new DataView(b.buffer);
  const [major, minor, patch] = p.firmware.split('.').map(Number);
  v.setUint8(0, PROTOCOL_VERSION);
  v.setUint8(1, originCode(p.origin));
  v.setUint8(2, major);
  v.setUint8(3, minor);
  v.setUint8(4, patch);
  v.setUint8(5, p.hardwareRev);
  v.setUint32(6, p.deviceId, true);
  v.setUint8(10, p.imuOdrHz);
  v.setUint8(11, p.accelRangeG);
  v.setUint16(12, p.gyroRangeDps, true);
  v.setUint8(14, (p.imuPresent ? 1 : 0) | (p.emgPresent ? 2 : 0) | (p.fuelGaugePresent ? 4 : 0));
  return b;
}

/** Whole packet or nothing: a sample outside the BMI270's physical range rejects the packet. */
export function decodeImuTelemetry(bytes: Uint8Array): ImuTelemetryPayload {
  const count = bytes.length >= IMU_HEADER_LENGTH ? bytes[13] : 0;
  if (count < 1 || count > IMU_MAX_SAMPLES) throw new PayloadError(`ImuTelemetry: sample count ${count} outside 1..${IMU_MAX_SAMPLES}`);
  const v = view(bytes, IMU_HEADER_LENGTH + count * IMU_SAMPLE_LENGTH, 'ImuTelemetry');
  const odrHz = v.getUint8(12);
  if (odrHz === 0) throw new PayloadError('ImuTelemetry: odr_hz 0');
  const status = v.getUint8(14);
  if (status > 3) throw new PayloadError(`ImuTelemetry: status ${status} outside 0..3`);
  const firstIndex = v.getUint32(4, true);
  const t0Ms = v.getUint32(8, true);
  const samples: ImuSample[] = [];
  for (let i = 0; i < count; i++) {
    const o = IMU_HEADER_LENGTH + i * IMU_SAMPLE_LENGTH;
    const raw = [0, 2, 4, 6, 8, 10].map((k) => v.getInt16(o + k, true));
    if (raw.slice(0, 3).some((a) => Math.abs(a) > ACCEL_LIMIT_MG) || raw.slice(3).some((g) => Math.abs(g) > GYRO_LIMIT_DDPS))
      throw new PayloadError(`ImuTelemetry: sample ${i} outside the BMI270 range`);
    samples.push({
      index: firstIndex + i,
      tMs: t0Ms + Math.round((i * 1000) / odrHz),
      ax: raw[0] / 1000, ay: raw[1] / 1000, az: raw[2] / 1000,
      gx: raw[3] / 10, gy: raw[4] / 10, gz: raw[5] / 10,
    });
  }
  return { origin: ORIGINS[v.getUint8(1)], seq: v.getUint16(2, true), firstIndex, t0Ms, odrHz, status, samples };
}

/** For tests and the simulator: samples in g and deg/s, rounded to the wire units. */
export function encodeImuTelemetry(p: ImuTelemetryPayload): Uint8Array {
  const b = new Uint8Array(IMU_HEADER_LENGTH + p.samples.length * IMU_SAMPLE_LENGTH);
  const v = new DataView(b.buffer);
  v.setUint8(0, PROTOCOL_VERSION);
  v.setUint8(1, originCode(p.origin));
  v.setUint16(2, p.seq, true);
  v.setUint32(4, p.firstIndex, true);
  v.setUint32(8, p.t0Ms, true);
  v.setUint8(12, p.odrHz);
  v.setUint8(13, p.samples.length);
  v.setUint8(14, p.status);
  p.samples.forEach((s, i) => {
    const o = IMU_HEADER_LENGTH + i * IMU_SAMPLE_LENGTH;
    [s.ax * 1000, s.ay * 1000, s.az * 1000, s.gx * 10, s.gy * 10, s.gz * 10].forEach((x, k) => v.setInt16(o + 2 * k, Math.round(x), true));
  });
  return b;
}
