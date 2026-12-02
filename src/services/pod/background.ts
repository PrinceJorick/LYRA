import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { LyraNative } from '../../../modules/lyra-native';
import { cloud } from '../cloud';
import { KEYS, loadJson, saveJson } from '../storage';
import { livePod, type LinkState, type LiveSnapshot } from './blePodLink';

/**
 * "Keep connected in the background" (docs/BACKGROUND_BLE.md). On: the live pod link reconnects without a limit, it
 * is restored at app start, and on Android a connectedDevice foreground service (persistent notification) keeps the
 * app process running while a pod link exists. iOS uses Core Bluetooth background mode instead; nothing to start.
 * Also reports the pod's connection to LYRA Cloud for the dashboard.
 */

const LINKED: LinkState[] = ['connecting', 'discovering', 'connected', 'streaming', 'reconnecting', 'bluetooth_off'];
const DEVICE_REPORT_MS = 60_000;

let enabled = false;
let serviceOn = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function syncService(s: LiveSnapshot) {
  if (Platform.OS !== 'android' || !LyraNative) return;
  const want = enabled && LINKED.includes(s.state);
  if (want === serviceOn) return; // started once per link, so it never needs a (restricted) start from the background
  serviceOn = want;
  if (want) serviceOn = LyraNative.startLinkService('LYRA pod link active', 'Keeping the Bluetooth link to your pod. Tap to open LYRA.');
  else LyraNative.stopLinkService();
}

const connectionOf = (s: LinkState) =>
  s === 'connected' || s === 'streaming' ? 'connected' : s === 'reconnecting' || s === 'connecting' || s === 'discovering' ? 'reconnecting' : 'disconnected';

let lastReport = { key: '', at: 0 };
function reportDevice(s: LiveSnapshot) {
  if (!s.info) return;
  const connection = connectionOf(s.state);
  const key = `${s.info.deviceId}:${connection}`;
  const now = Date.now();
  if (key === lastReport.key && now - lastReport.at < DEVICE_REPORT_MS) return;
  lastReport = { key, at: now };
  const gauge = s.info.fuelGaugePresent && s.status && s.status.batteryMv > 0;
  cloud.reportDevice({
    hardwareId: `LYRA-${s.info.deviceId.toString(16).toUpperCase().padStart(8, '0')}`,
    name: s.name ?? 'LYRA Pod', firmware: s.info.firmware, connection,
    batteryPercent: gauge ? s.status!.batteryPercent : null,
  });
}

/** Starts watching the live link. Returns the cleanup. Called once by the app state provider. */
export function startBackgroundLink(): () => void {
  let alive = true;
  void loadJson<boolean>(KEYS.background).then((v) => {
    if (!alive) return;
    enabled = v === true;
    livePod.setPersistent(enabled);
    emit();
    if (enabled) void livePod.restore();
  });
  const off = livePod.subscribe(() => {
    const s = livePod.get();
    syncService(s);
    reportDevice(s);
  });
  return () => {
    alive = false;
    off();
  };
}

export const backgroundLink = {
  get: () => enabled,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  setEnabled(v: boolean) {
    enabled = v;
    void saveJson(KEYS.background, v);
    livePod.setPersistent(v);
    syncService(livePod.get());
    emit();
  },
  serviceRunning: () => (Platform.OS === 'android' ? LyraNative?.isLinkServiceRunning() ?? false : false),
};

export const useBackgroundLink = () => useSyncExternalStore(backgroundLink.subscribe, backgroundLink.get, backgroundLink.get);
