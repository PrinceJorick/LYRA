// Real BLE transport to the ESP32-S3 pod over the DRAFT GATT layout in ./protocol (mlm/docs/BLE_PROTOCOL.md).
// Needs a development build: Expo Go and web have no BLE native module, so the index files fall back to
// the simulator there. BleManager is created lazily, so importing this file never touches native code.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, State, type BleError, type Characteristic, type Subscription } from 'react-native-ble-plx';
import type { DeviceService, PodReading } from '../device/types';
import { decodeDeviceStatus, decodeEventStatus, GATT_UUIDS } from './protocol';
import { simulatedPodLink } from './simulatedPodLink';

export const bleAvailable = Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

const SCAN_MS = 10000;
const CONNECT_MS = 10000;
const { service, deviceStatus, eventStatus, phoneCommand } = GATT_UUIDS;

let manager: BleManager | null = null;
const ble = () => (manager ??= new BleManager());

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

type Listener = { status: (b: Uint8Array) => void; event: (b: Uint8Array) => void };
const listeners = new Set<Listener>();
const lostListeners = new Set<() => void>();
let link: { id: string; subs: Subscription[] } | null = null;
/** Which side raised the latest possible event, so the phone's cancel goes back to that side. */
let alertFrom: 'pod' | 'demo' = 'demo';
const raisesAlert = (b: Uint8Array) => {
  try {
    return decodeEventStatus(b).state === 'possible_event';
  } catch {
    return false; // AppState drops and logs malformed payloads
  }
};

/** Resolves the first settled adapter state (iOS reports Unknown for a moment at launch). */
function adapterState(): Promise<State> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      sub.remove();
      resolve(State.Unknown);
    }, 5000);
    const sub = ble().onStateChange((s) => {
      if (s === State.Unknown || s === State.Resetting) return;
      clearTimeout(timer);
      sub.remove();
      resolve(s);
    }, true);
  });
}

async function ready() {
  if (Platform.OS === 'android') {
    const P = PermissionsAndroid.PERMISSIONS;
    // API 31+: the library manifest declares BLUETOOTH_SCAN with neverForLocation, so no location prompt.
    const wanted = Number(Platform.Version) >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];
    const granted = await PermissionsAndroid.requestMultiple(wanted);
    if (wanted.some((p) => granted[p] !== PermissionsAndroid.RESULTS.GRANTED)) throw new Error('Bluetooth permission was not granted.');
  }
  const state = await adapterState();
  if (state === State.Unauthorized) throw new Error('Bluetooth permission was not granted.');
  if (state !== State.PoweredOn) throw new Error('Bluetooth is off or unavailable.');
}

function detach() {
  link?.subs.forEach((s) => s.remove());
  link = null;
}

/** Streams the pod's notifications (status) and indications (event) to every PodLink subscriber. */
function attach(id: string) {
  detach();
  const fan = (pick: (l: Listener) => (b: Uint8Array) => void, isEvent: boolean) =>
    (error: BleError | null, c: Characteristic | null) => {
      if (error) {
        if (link?.id === id) console.warn('Pod notifications stopped:', error.message);
        return;
      }
      if (!c?.value) return;
      const b = fromB64(c.value);
      if (isEvent && raisesAlert(b)) alertFrom = 'pod';
      listeners.forEach((l) => pick(l)(b));
    };
  link = {
    id,
    subs: [
      ble().monitorCharacteristicForDevice(id, service, deviceStatus, fan((l) => l.status, false)),
      ble().monitorCharacteristicForDevice(id, service, eventStatus, fan((l) => l.event, true)),
      ble().onDeviceDisconnected(id, () => {
        detach();
        lostListeners.forEach((f) => f());
      }),
    ],
  };
}

async function read(podId: string): Promise<PodReading> {
  const c = await ble().readCharacteristicForDevice(podId, service, deviceStatus);
  const s = decodeDeviceStatus(fromB64(c.value ?? ''));
  return { batteryPercent: s.batteryPercent, origin: s.origin, syncedAt: Date.now() };
}

export const bleDeviceService: DeviceService = {
  async scan() {
    await ready();
    return new Promise((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer);
        void ble().stopDeviceScan();
      };
      const timer = setTimeout(() => {
        stop();
        resolve([]);
      }, SCAN_MS);
      // Filtered by the LYRA service UUID, which the pod advertises; the first pod seen wins.
      ble()
        .startDeviceScan([service], null, (error, device) => {
          if (error) {
            stop();
            reject(error);
          } else if (device) {
            stop();
            resolve([{ id: device.id, name: device.localName ?? device.name ?? 'LYRA Pod' }]);
          }
        })
        .catch((e: unknown) => {
          stop();
          reject(e);
        });
    });
  },
  async pair(podId, onProgress) {
    await ready();
    onProgress(0);
    try {
      const device = await ble().connectToDevice(podId, { timeout: CONNECT_MS });
      onProgress(40);
      await device.discoverAllServicesAndCharacteristics();
      onProgress(70);
      const reading = await read(podId);
      attach(podId);
      onProgress(100);
      return reading;
    } catch (e) {
      await ble().cancelDeviceConnection(podId).catch(() => undefined);
      throw e;
    }
  },
  async disconnect(podId) {
    detach();
    await ble().cancelDeviceConnection(podId).catch(() => undefined); // already gone is fine
  },
  read,
  onDisconnected(listener) {
    lostListeners.add(listener);
    return () => {
      lostListeners.delete(listener);
    };
  },
};

export const blePodLink: typeof simulatedPodLink = {
  subscribe(onDeviceStatus, onEventStatus) {
    const l = { status: onDeviceStatus, event: onEventStatus };
    listeners.add(l);
    // The demo alert keeps working; simulated heartbeats are dropped so they never overwrite the real pod's status.
    const unsubDemo = simulatedPodLink.subscribe(() => undefined, (b) => {
      if (raisesAlert(b)) alertFrom = 'demo';
      onEventStatus(b);
    });
    return () => {
      listeners.delete(l);
      unsubDemo();
    };
  },
  async sendCommand(bytes) {
    if (alertFrom === 'demo') return simulatedPodLink.sendCommand(bytes);
    if (!link) throw new Error('Pod is not connected.');
    await ble().writeCharacteristicWithResponseForDevice(link.id, service, phoneCommand, toB64(bytes));
  },
  simulatePossibleEvent: () => simulatedPodLink.simulatePossibleEvent(),
  simulatePodCancel: () => simulatedPodLink.simulatePodCancel(),
};
