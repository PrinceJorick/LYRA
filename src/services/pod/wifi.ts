// Wi-Fi transport for the live pod (./blePodLink): the same protocol payloads as BLE, over a WebSocket
// on the local network (ws://<host>/pod). Used where there is no BLE module (Expo Go, web). Each binary
// frame is [channel][payload]; the channel is the low byte of the characteristic UUID (0x02 status,
// 0x03 event, 0x05 phone command, 0x06 device info). On every new socket the pod sends info, status,
// then the current event. The phone and the pod must be on the same Wi-Fi network.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { GATT_UUIDS } from './protocol';

/** Expo Go and web have no BLE module, so the live pod is reached over Wi-Fi there. */
export const wifiOnly = Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
/** The pod announces lyra-pod.local over mDNS; set EXPO_PUBLIC_POD_HOST (e.g. its IP) if that does not resolve. */
export const POD_HOST = process.env.EXPO_PUBLIC_POD_HOST || 'lyra-pod.local';
export const WIFI_POD_ID = `wifi:${POD_HOST}`;
export const isWifiPod = (id: string | null) => !!id?.startsWith('wifi:');

const URL = `ws://${POD_HOST}/pod`;
const channelOf = (uuid: string) => parseInt(uuid.slice(6, 8), 16); // 28b700XX-… -> 0xXX
const UUID_OF = new Map(Object.values(GATT_UUIDS).map((u) => [channelOf(u), u]));

export interface WifiSocket {
  send(uuid: string, bytes: Uint8Array): void;
  /** Closes without calling onClose. */
  close(): void;
}

/**
 * Opens the socket and resolves with the pod's first device info and status. Later frames go to
 * onValue(characteristic UUID, payload); onClose runs if the pod or the network drops the socket.
 */
export function openWifi(
  onValue: (uuid: string, bytes: Uint8Array) => void,
  onClose: () => void,
  timeoutMs: number,
): Promise<{ socket: WifiSocket; info: Uint8Array; status: Uint8Array }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL);
    ws.binaryType = 'arraybuffer';
    let info: Uint8Array | null = null;
    let status: Uint8Array | null = null;
    let open = false;
    const socket: WifiSocket = {
      send(uuid, bytes) {
        if (ws.readyState !== WebSocket.OPEN) throw new Error('No live pod connected.');
        const out = new Uint8Array(bytes.length + 1);
        out[0] = channelOf(uuid);
        out.set(bytes, 1);
        ws.send(out.buffer);
      },
      close() {
        ws.onclose = null;
        ws.close();
      },
    };
    const fail = () => {
      if (open) return;
      open = true; // settled
      clearTimeout(timer);
      socket.close();
      reject(new Error(`No LYRA pod answered at ${POD_HOST}. The phone and the pod must be on the same Wi-Fi.`));
    };
    const timer = setTimeout(fail, timeoutMs);
    ws.onerror = fail;
    ws.onclose = () => (open ? onClose() : fail());
    ws.onmessage = (m) => {
      if (!(m.data instanceof ArrayBuffer) || m.data.byteLength < 2) return;
      const b = new Uint8Array(m.data);
      const uuid = UUID_OF.get(b[0]);
      if (!uuid) return;
      const payload = b.slice(1);
      if (open) return onValue(uuid, payload);
      if (uuid === GATT_UUIDS.deviceInfo) info = payload;
      else if (uuid === GATT_UUIDS.deviceStatus) status = payload;
      if (info && status) {
        open = true;
        clearTimeout(timer);
        resolve({ socket, info, status });
      }
    };
  });
}
