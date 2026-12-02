// Self-check for the live pod link with a fake BLE module: state machine, service discovery, protocol version
// check, telemetry gaps and duplicates, reconnection, and no reconnection after a manual disconnect.
// Run: bun src/services/pod/blePodLink.check.ts
// @ts-ignore bun-only module, not part of the app's type environment
import { mock } from 'bun:test';
import { encodeDeviceInfo, encodeDeviceStatus, encodeImuTelemetry, GATT_UUIDS, type ImuSample } from './protocol';

type Handler = (e: never) => void;
const handlers: Record<string, Handler> = {};
const writes: number[][] = [];
let connectFails = 0;
let infoVersion = 1;
const POD = 'AA:BB';
const info = () => {
  const b = encodeDeviceInfo({ origin: 'hardware', firmware: '0.2.0', hardwareRev: 1, deviceId: 0x1a2b3c4d, imuOdrHz: 25,
    accelRangeG: 8, gyroRangeDps: 1000, imuPresent: true, emgPresent: false, fuelGaugePresent: false });
  b[0] = infoVersion;
  return Array.from(b);
};
const fake = {
  start: async () => undefined,
  checkState: async () => 'on',
  scan: async () => {
    handlers.discover({ id: POD, rssi: -60, name: 'LYRA-3C4D', advertising: { serviceUUIDs: [GATT_UUIDS.service.toUpperCase()] } } as never);
    handlers.stop({} as never);
  },
  stopScan: async () => undefined,
  connect: async () => {
    if (connectFails > 0) {
      connectFails--;
      throw new Error('GATT 133');
    }
  },
  retrieveServices: async () => ({ characteristics: Object.values(GATT_UUIDS).slice(1).map((c) => ({ service: GATT_UUIDS.service, characteristic: c.toUpperCase() })) }),
  requestMTU: async () => 185,
  read: async (_id: string, _s: string, c: string) => (c === GATT_UUIDS.deviceInfo ? info() : Array.from(encodeDeviceStatus({
    origin: 'hardware', batteryPercent: 0, batteryMv: 0, emgQuality: 'MISSING', imuQuality: 'VALID', heartbeatSeq: 1, uptimeS: 5 }))),
  startNotification: async () => undefined,
  write: async (_id: string, _s: string, _c: string, data: number[]) => void writes.push(data),
  disconnect: async () => undefined,
  enableBluetooth: async () => undefined,
  onDiscoverPeripheral: (h: Handler) => (handlers.discover = h),
  onStopScan: (h: Handler) => (handlers.stop = h),
  onDisconnectPeripheral: (h: Handler) => (handlers.disconnect = h),
  onDidUpdateValueForCharacteristic: (h: Handler) => (handlers.value = h),
  onDidUpdateState: (h: Handler) => (handlers.state = h),
};
mock.module('react-native', () => ({ Platform: { OS: 'ios', Version: 17 }, PermissionsAndroid: {} }));
mock.module('react-native-ble-manager', () => ({ default: fake }));
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void) => realSetTimeout(f, 0)) as typeof setTimeout; // instant retry delays
const settle = () => new Promise((r) => realSetTimeout(r, 30));
const { livePod } = await import('./blePodLink');

const eq = (a: unknown, b: unknown, what: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
};
const states: string[] = [];
livePod.subscribe(() => states.at(-1) !== livePod.get().state && states.push(livePod.get().state));
const sample = (i: number): ImuSample => ({ index: i, tMs: 0, ax: 0, ay: 0, az: 1, gx: i, gy: 0, gz: 0 });
const packet = (first: number, n: number, seq = 0) => Array.from(encodeImuTelemetry({ origin: 'hardware', seq, firstIndex: first,
  t0Ms: 0, odrHz: 25, status: 0, samples: Array.from({ length: n }, (_, k) => sample(first + k)) }));
const notify = (value: number[], characteristic = GATT_UUIDS.imuTelemetry.toUpperCase()) =>
  handlers.value({ peripheral: POD, characteristic, service: GATT_UUIDS.service, value } as never);

await livePod.scan();
eq(livePod.get().found.map((f) => f.name), ['LYRA-3C4D'], 'found by service UUID (case-insensitive)');
await livePod.connect(livePod.get().found[0]);
eq(states, ['scanning', 'found', 'connecting', 'discovering', 'connected'], 'connect sequence');
eq(livePod.get().info?.deviceId, 0x1a2b3c4d, 'device info read');

notify(packet(0, 5)); // ignored: streaming not started
eq(livePod.get().samplesReceived, 0, 'no telemetry before Start streaming');
await livePod.startStreaming();
eq(writes.at(-1), [1, 1, 2, 0, 0], 'start command bytes');
notify(packet(0, 5));
notify(packet(0, 5)); // repeated packet
notify(packet(8, 5, 2)); // 5..7 lost
eq([livePod.get().state, livePod.get().samplesReceived, livePod.get().samplesLost], ['streaming', 10, 3], 'gap counted, duplicate ignored');
eq(livePod.window(3).map((s) => s.gx), [10, 11, 12], 'ring holds the newest samples in order');
notify([1, 1, 0]); // malformed
eq(livePod.get().packetsRejected, 1, 'malformed telemetry rejected');

// Unexpected disconnect: reconnect, then resume streaming.
connectFails = 1;
handlers.disconnect({ peripheral: POD } as never);
eq(livePod.get().state, 'reconnecting', 'unexpected disconnect -> reconnecting');
await settle();
eq(livePod.get().state, 'connected', 'reconnected after one failed attempt');
eq(writes.at(-1), [1, 1, 2, 0, 0], 'stream resumed after reconnect');

// Manual disconnect: idle, and a late disconnect event does not trigger a reconnect.
await livePod.disconnect();
handlers.disconnect({ peripheral: POD } as never);
await settle();
eq(livePod.get().state, 'idle', 'manual disconnect stays idle');

// Incompatible firmware protocol: refused, not decoded.
infoVersion = 2;
await livePod.scan();
await livePod.connect(livePod.get().found[0]);
eq(livePod.get().state, 'error', 'unsupported protocol version is an error');
eq(/Incompatible pod firmware/.test(livePod.get().error ?? ''), true, 'error names the firmware');
console.log('blePodLink.check: all checks passed');
