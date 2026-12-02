import { PermissionsAndroid, Platform } from 'react-native';
import type BleManagerType from 'react-native-ble-manager';
import {
  decodeDeviceInfo, decodeDeviceStatus, decodeEventStatus, decodeImuTelemetry, encodePhoneCommand, GATT_UUIDS, PayloadError,
  type DeviceInfoPayload, type DeviceStatusPayload, type ImuSample, type PhoneCommand,
} from './protocol';
import type { PodLink } from './types';
import { isWifiPod, openWifi, WIFI_POD_ID, wifiOnly, type WifiSocket } from './wifi';
import { KEYS, loadJson, saveJson } from '../storage';

/**
 * The real pod over Bluetooth LE (react-native-ble-manager). Phone = GATT central, pod = peripheral.
 * Nothing here runs at app start: the native module is loaded on the first scan, so Expo Go, the web build
 * and phones without Bluetooth only ever see state 'unsupported' / 'bluetooth_off', never a crash.
 * Every payload is decoded by ./protocol; malformed ones are counted and dropped, never guessed.
 * Where there is no BLE module (Expo Go, web) the same link runs over Wi-Fi instead (./wifi).
 */

export type LinkState =
  | 'idle' | 'unsupported' | 'bluetooth_off' | 'permission_required' | 'scanning' | 'found'
  | 'connecting' | 'discovering' | 'connected' | 'streaming' | 'reconnecting' | 'error';

export interface FoundPod { id: string; name: string; rssi: number }

export interface LiveSnapshot {
  state: LinkState;
  error: string | null;
  found: FoundPod[];
  peripheralId: string | null;
  name: string | null;
  info: DeviceInfoPayload | null;
  status: DeviceStatusPayload | null;
  statusAt: number | null;
  lastSample: ImuSample | null;
  lastSampleAt: number | null; // phone time of the last accepted telemetry packet
  samplesReceived: number;
  samplesLost: number; // index gaps plus pod-reported drops
  packetsRejected: number;
  reconnectAttempt: number;
}

const SCAN_SECONDS = 8;
const CONNECT_TIMEOUT_MS = 10_000;
const DISCOVER_TIMEOUT_MS = 8_000;
const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 20_000];
const PERSISTENT_RETRY_MS = 30_000; // background link: after the quick retries, keep trying at this pace
const UI_THROTTLE_MS = 250; // telemetry arrives at ~5 packets/s; the UI snapshot updates at most 4x/s
const RING = 512; // ~20 s at 25 Hz

const SERVICE = GATT_UUIDS.service;
const lower = (s: string) => s.toLowerCase();

let snap: LiveSnapshot = {
  state: 'idle', error: null, found: [], peripheralId: null, name: null, info: null, status: null, statusAt: null,
  lastSample: null, lastSampleAt: null, samplesReceived: 0, samplesLost: 0, packetsRejected: 0, reconnectAttempt: 0,
};
const snapListeners = new Set<() => void>();
const set = (patch: Partial<LiveSnapshot>) => {
  snap = { ...snap, ...patch };
  snapListeners.forEach((l) => l());
};

// Telemetry ring: struct-of-arrays so the chart can read a window without allocating per sample.
const ring = { ax: new Float32Array(RING), ay: new Float32Array(RING), az: new Float32Array(RING),
  gx: new Float32Array(RING), gy: new Float32Array(RING), gz: new Float32Array(RING), n: 0, head: 0 };
let expectedIndex = 0;
let lastUiPush = 0;

const podListeners = new Set<{ status: (b: Uint8Array) => void; event: (b: Uint8Array) => void }>();
const sampleListeners = new Set<(s: ImuSample[]) => void>(); // fresh IMU samples, in order (the phone-side detector)

let mgr: typeof BleManagerType | null | undefined;
let started: Promise<boolean> | null = null;
let userDisconnect = false;
let streamWanted = false; // telemetry arriving after Stop (in flight) must not flip the state back to streaming
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let persistent = false; // "Keep connected in the background" (Settings): never give up reconnecting on its own
let wifi: WifiSocket | null = null; // the open socket while the live pod is a Wi-Fi pod

/** Loads the native module once. Missing (Expo Go, web) or failing: null, and the link stays 'unsupported'. */
function manager(): typeof BleManagerType | null {
  if (mgr !== undefined) return mgr;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mgr = Platform.OS === 'web' ? null : (require('react-native-ble-manager').default as typeof BleManagerType);
  } catch {
    mgr = null;
  }
  return mgr;
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000} s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e));

/** Android 12+: BLUETOOTH_SCAN (declared neverForLocation) + BLUETOOTH_CONNECT. Android 11 and older: fine location. */
async function permissionsGranted(): Promise<boolean> {
  if (Platform.OS !== 'android') return true; // iOS asks on first use (NSBluetoothAlwaysUsageDescription)
  const P = PermissionsAndroid.PERMISSIONS;
  const wanted = Number(Platform.Version) >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(wanted);
  return wanted.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

function ensureStarted(): Promise<boolean> {
  started ??= (async () => {
    const m = manager();
    if (!m) return false;
    try {
      // iOS: state restoration lets Core Bluetooth relaunch the app for pod events after the system ended it.
      await m.start({ showAlert: false, ...(Platform.OS === 'ios' ? { restoreIdentifierKey: 'lyra-pod-central' } : {}) });
    } catch {
      mgr = null;
      return false;
    }
    // Registered once for the app's lifetime, so reconnects never add duplicate listeners.
    m.onDiscoverPeripheral((p) => {
      const advertised = (p.advertising?.serviceUUIDs ?? []).map(lower);
      const name = p.name ?? p.advertising?.localName ?? '';
      if (!advertised.includes(SERVICE) && !name.startsWith('LYRA')) return;
      if (snap.found.some((f) => f.id === p.id)) return;
      set({ found: [...snap.found, { id: p.id, name: name || 'LYRA Pod', rssi: p.rssi }], state: 'found' });
    });
    m.onStopScan(() => {
      if (snap.state === 'scanning') set({ state: snap.found.length ? 'found' : 'error', error: snap.found.length ? null : 'No LYRA pod found. Is it powered and advertising?' });
    });
    m.onDisconnectPeripheral(({ peripheral }) => {
      if (peripheral !== snap.peripheralId) return;
      if (userDisconnect) return;
      scheduleReconnect('The pod disconnected.');
    });
    m.onDidUpdateValueForCharacteristic(({ peripheral, characteristic, value }) => {
      if (peripheral !== snap.peripheralId) return;
      onValue(lower(characteristic), Uint8Array.from(value));
    });
    m.onDidUpdateState(({ state }) => {
      if (state === 'off' && snap.peripheralId) set({ state: 'bluetooth_off', error: 'Bluetooth was turned off.' });
      // Bluetooth back on: resume the link the person had, unless they disconnected it.
      if (state === 'on' && snap.peripheralId && !userDisconnect && snap.state === 'bluetooth_off')
        void connectTo(snap.peripheralId, snap.name ?? 'LYRA Pod', true);
    });
    return true;
  })();
  return started;
}

/** Bluetooth on, permissions granted, module present; otherwise sets the matching state and returns false. */
async function ready(): Promise<boolean> {
  if (!(await ensureStarted())) {
    set({ state: 'unsupported', error: 'Bluetooth needs the LYRA development or release build (not Expo Go or web).' });
    return false;
  }
  if (!(await permissionsGranted())) {
    set({ state: 'permission_required', error: 'Allow Nearby devices (Bluetooth) for LYRA in system settings.' });
    return false;
  }
  const state = await manager()!.checkState();
  if (state !== 'on') {
    set({ state: 'bluetooth_off', error: state === 'unauthorized' ? 'Bluetooth permission was denied.' : 'Turn on Bluetooth to find the pod.' });
    return false;
  }
  return true;
}

function onValue(uuid: string, bytes: Uint8Array) {
  try {
    if (uuid === GATT_UUIDS.imuTelemetry) return onTelemetry(bytes);
    if (uuid === GATT_UUIDS.deviceStatus) {
      const status = decodeDeviceStatus(bytes);
      set({ status, statusAt: Date.now() });
      podListeners.forEach((l) => l.status(bytes));
    } else if (uuid === GATT_UUIDS.eventStatus) {
      decodeEventStatus(bytes); // validate first, so listeners never see a malformed event
      podListeners.forEach((l) => l.event(bytes));
    }
  } catch (e) {
    if (!(e instanceof PayloadError)) throw e;
    set({ packetsRejected: snap.packetsRejected + 1 });
    console.warn('Dropped pod payload:', e.message);
  }
}

function onTelemetry(bytes: Uint8Array) {
  const t = decodeImuTelemetry(bytes);
  if (!streamWanted) return;
  if (t.origin !== 'hardware') throw new PayloadError('telemetry from a simulated source on the live link');
  let lost = t.status & 2 ? 1 : 0; // the pod dropped samples it could not queue; the index gap counts them too
  const fresh = t.samples.filter((s) => s.index >= expectedIndex); // repeats of an older packet are ignored
  if (fresh.length && fresh[0].index > expectedIndex) lost = fresh[0].index - expectedIndex;
  for (const s of fresh) {
    const i = ring.head;
    ring.ax[i] = s.ax; ring.ay[i] = s.ay; ring.az[i] = s.az;
    ring.gx[i] = s.gx; ring.gy[i] = s.gy; ring.gz[i] = s.gz;
    ring.head = (i + 1) % RING;
    ring.n = Math.min(RING, ring.n + 1);
  }
  if (!fresh.length) return;
  if (lost) sampleListeners.forEach((l) => l([])); // a gap: listeners restart their window
  sampleListeners.forEach((l) => l(fresh));
  expectedIndex = fresh[fresh.length - 1].index + 1;
  const now = Date.now();
  const counts = { samplesReceived: snap.samplesReceived + fresh.length, samplesLost: snap.samplesLost + lost };
  snap = { ...snap, ...counts, lastSample: fresh[fresh.length - 1], lastSampleAt: now };
  if (now - lastUiPush >= UI_THROTTLE_MS || snap.state !== 'streaming') {
    lastUiPush = now;
    set({ state: 'streaming' });
  }
}

function resetSession() {
  ring.n = 0;
  ring.head = 0;
  expectedIndex = 0;
}

function scheduleReconnect(reason: string) {
  const attempt = snap.reconnectAttempt;
  if (persistent && snap.peripheralId && attempt >= RETRY_DELAYS_MS.length) {
    set({ state: 'reconnecting', error: `${reason} Still trying every ${PERSISTENT_RETRY_MS / 1000} s.`, reconnectAttempt: attempt + 1 });
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (!userDisconnect && snap.peripheralId) void connectTo(snap.peripheralId, snap.name ?? 'LYRA Pod', true);
    }, PERSISTENT_RETRY_MS);
    return;
  }
  if (attempt >= RETRY_DELAYS_MS.length || !snap.peripheralId) {
    set({ state: 'error', error: `${reason} Reconnection failed; press Retry.`, reconnectAttempt: 0 });
    return;
  }
  set({ state: 'reconnecting', error: reason, reconnectAttempt: attempt + 1 });
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (userDisconnect || !snap.peripheralId) return;
    void connectTo(snap.peripheralId, snap.name ?? 'LYRA Pod', true);
  }, RETRY_DELAYS_MS[attempt]);
}

/** Wi-Fi counterpart of connectTo: same checks (device info must be hardware), same states and retries. */
async function connectWifi(id: string, name: string, isRetry: boolean): Promise<void> {
  userDisconnect = false;
  wifi?.close();
  wifi = null;
  set({ state: 'connecting', error: null, peripheralId: id, name, ...(isRetry ? {} : { reconnectAttempt: 0 }) });
  let socket: WifiSocket | null = null;
  try {
    const opened = await openWifi(onValue, () => {
      wifi = null;
      if (!userDisconnect) scheduleReconnect('The pod left the Wi-Fi network.');
    }, CONNECT_TIMEOUT_MS);
    socket = opened.socket;
    const info = decodeDeviceInfo(opened.info);
    if (info.origin !== 'hardware') throw new Error('The pod reports simulated data; it is not used on the live link.');
    const status = decodeDeviceStatus(opened.status);
    if (userDisconnect) return socket.close();
    wifi = socket;
    set({ state: 'connected', info, status, statusAt: Date.now(), reconnectAttempt: 0, error: null });
    void saveJson(KEYS.lastPod, { id, name });
  } catch (e) {
    socket?.close();
    if (userDisconnect) return;
    const incompatible = e instanceof PayloadError;
    if (isRetry && !incompatible) return scheduleReconnect(`Reconnect failed: ${message(e)}.`);
    set({ state: 'error', error: incompatible ? `Incompatible pod firmware (${e.message}). Flash firmware for protocol v1.` : message(e) });
  }
}

/** Writes a phone command over whichever transport the live pod uses. */
async function writeCommand(bytes: Uint8Array) {
  if (isWifiPod(snap.peripheralId)) {
    if (!wifi) throw new Error('No live pod connected.');
    return wifi.send(GATT_UUIDS.phoneCommand, bytes);
  }
  const m = manager();
  if (!m || !snap.peripheralId) throw new Error('No live pod connected.');
  await m.write(snap.peripheralId, SERVICE, GATT_UUIDS.phoneCommand, Array.from(bytes));
}

async function connectTo(id: string, name: string, isRetry = false): Promise<void> {
  if (isWifiPod(id)) return connectWifi(id, name, isRetry);
  const m = manager();
  if (!m) return;
  userDisconnect = false;
  set({ state: 'connecting', error: null, peripheralId: id, name, ...(isRetry ? {} : { reconnectAttempt: 0 }) });
  try {
    await withTimeout(m.connect(id), CONNECT_TIMEOUT_MS, 'Connecting');
    set({ state: 'discovering' });
    const gatt = await withTimeout(m.retrieveServices(id, [SERVICE]), DISCOVER_TIMEOUT_MS, 'Service discovery');
    const chars = new Set((gatt.characteristics ?? []).filter((c) => lower(c.service) === SERVICE).map((c) => lower(c.characteristic)));
    const missing = Object.entries(GATT_UUIDS).filter(([k, u]) => k !== 'service' && !chars.has(u)).map(([k]) => k);
    if (missing.length) throw new Error(`LYRA GATT service incomplete (missing ${missing.join(', ')}). Update the pod firmware.`);
    if (Platform.OS === 'android') await m.requestMTU(id, 185).catch(() => 23); // telemetry needs >= 30; 114 for 8 samples
    const info = decodeDeviceInfo(Uint8Array.from(await m.read(id, SERVICE, GATT_UUIDS.deviceInfo)));
    if (info.origin !== 'hardware') throw new Error('The pod reports simulated data; it is not used on the live link.');
    const status = decodeDeviceStatus(Uint8Array.from(await m.read(id, SERVICE, GATT_UUIDS.deviceStatus)));
    for (const c of [GATT_UUIDS.deviceStatus, GATT_UUIDS.eventStatus, GATT_UUIDS.imuTelemetry]) await m.startNotification(id, SERVICE, c);
    set({ state: 'connected', info, status, statusAt: Date.now(), reconnectAttempt: 0, error: null });
    void saveJson(KEYS.lastPod, { id, name });
    if (streamWanted) await livePod.startStreaming(); // resume a stream the link dropped
  } catch (e) {
    const incompatible = e instanceof PayloadError;
    await m.disconnect(id).catch(() => undefined);
    if (userDisconnect) return;
    if (isRetry && !incompatible) return scheduleReconnect(`Reconnect failed: ${message(e)}.`);
    set({
      state: 'error',
      error: incompatible ? `Incompatible pod firmware (${e.message}). Flash firmware for BLE protocol v1.` : message(e),
    });
  }
}

async function command(cmd: PhoneCommand) {
  if (!['connected', 'streaming'].includes(snap.state)) throw new Error('No live pod connected.');
  await writeCommand(encodePhoneCommand({ origin: 'hardware', command: cmd, eventId: 0 }));
}

/** Expo Go and web: "scanning" is one connection attempt to the pod's Wi-Fi address. */
async function scanWifi() {
  set({ state: 'scanning', error: null, found: [] });
  try {
    const { socket } = await openWifi(() => undefined, () => undefined, SCAN_SECONDS * 1000);
    socket.close();
    set({ state: 'found', found: [{ id: WIFI_POD_ID, name: 'LYRA Pod (Wi-Fi)', rssi: 0 }] });
  } catch (e) {
    set({ state: 'error', error: message(e) });
  }
}

export const livePod = {
  get: () => snap,
  subscribe(l: () => void) {
    snapListeners.add(l);
    return () => {
      snapListeners.delete(l);
    };
  },
  async scan() {
    if (wifiOnly) return scanWifi();
    if (!(await ready())) return;
    set({ state: 'scanning', error: null, found: [] });
    try {
      await manager()!.scan({ serviceUUIDs: [SERVICE], seconds: SCAN_SECONDS, allowDuplicates: false });
    } catch (e) {
      set({ state: 'error', error: `Scan failed: ${message(e)}` });
    }
  },
  async connect(pod: FoundPod) {
    await manager()?.stopScan().catch(() => undefined);
    if (snap.peripheralId && snap.peripheralId !== pod.id) await livePod.disconnect();
    await connectTo(pod.id, pod.name);
  },
  /** Manual disconnect: no reconnection attempts afterwards. */
  async disconnect() {
    userDisconnect = true;
    streamWanted = false;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    const id = snap.peripheralId;
    if (isWifiPod(id)) {
      wifi?.close();
      wifi = null;
    } else if (id) await manager()?.disconnect(id).catch(() => undefined);
    void saveJson(KEYS.lastPod, null); // a manual disconnect is not restored at the next launch
    resetSession();
    set({ state: 'idle', error: null, peripheralId: null, name: null, info: null, status: null, statusAt: null,
      lastSample: null, lastSampleAt: null, reconnectAttempt: 0 });
  },
  /** Asks for the Bluetooth permissions (onboarding); true when granted. */
  requestPermissions: () => permissionsGranted(),
  /** Background mode: keep reconnecting without a limit (Settings → Connection & background). */
  setPersistent(on: boolean) {
    persistent = on;
  },
  /** App start with background mode on: reconnect to the pod used last, if it was not disconnected by hand. */
  async restore() {
    if (snap.peripheralId) return;
    const last = await loadJson<{ id: string; name: string }>(KEYS.lastPod);
    if (!last?.id || (!isWifiPod(last.id) && !(await ready()))) return;
    set({ reconnectAttempt: 0 });
    await connectTo(last.id, last.name, true);
  },
  async retry() {
    if (snap.peripheralId) return connectTo(snap.peripheralId, snap.name ?? 'LYRA Pod');
    return livePod.scan();
  },
  async startStreaming() {
    resetSession(); // the pod restarts its sample index at 0
    set({ samplesReceived: 0, samplesLost: 0, lastSample: null, lastSampleAt: null });
    await command('start_imu_stream');
    streamWanted = true;
    lastUiPush = 0;
  },
  async stopStreaming() {
    streamWanted = false;
    await command('stop_imu_stream');
    set({ state: 'connected' });
  },
  async enableBluetooth() {
    if (Platform.OS === 'android') await manager()?.enableBluetooth().catch(() => undefined);
  },
  /** Every accepted IMU sample batch, in order; an empty batch marks lost samples. */
  onSamples(l: (s: ImuSample[]) => void) {
    sampleListeners.add(l);
    return () => {
      sampleListeners.delete(l);
    };
  },
  /** Last `n` samples, oldest first (fewer while the ring fills). */
  window(n: number): ImuSample[] {
    const k = Math.min(n, ring.n);
    const out: ImuSample[] = [];
    for (let j = k; j > 0; j--) {
      const i = (ring.head - j + RING) % RING;
      out.push({ index: 0, tMs: 0, ax: ring.ax[i], ay: ring.ay[i], az: ring.az[i], gx: ring.gx[i], gy: ring.gy[i], gz: ring.gz[i] });
    }
    return out;
  },
};

/** PodLink over BLE: event and status notifications of the connected pod; commands go to phone_command. */
export const blePodLink: PodLink = {
  subscribe(onDeviceStatus, onEventStatus) {
    const l = { status: onDeviceStatus, event: onEventStatus };
    podListeners.add(l);
    return () => {
      podListeners.delete(l);
    };
  },
  sendCommand: writeCommand, // over BLE or Wi-Fi, whichever the live pod uses
};
