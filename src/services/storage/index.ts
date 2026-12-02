import AsyncStorage from '@react-native-async-storage/async-storage';

/** Small on-device key-value store. Values here never leave the phone (cloud uploads go through services/cloud). */
export const KEYS = {
  theme: 'lyra.theme',
  checkIns: 'lyra.checkIns.v2', // v2: the person's own check-ins only (v1 also held old samples)
  actionPlan: 'lyra.actionPlan',
  caregivers: 'lyra.caregivers.v1',
  prefs: 'lyra.prefs.v1',
  events: 'lyra.events.v1', // alert-flow events only; the bundled samples are never stored
  smsTests: 'lyra.smsTests.v2', // v2: SIM SMS tests (v1 held SMS-server results)
  lastPod: 'lyra.lastPod.v1', // { id, name } of the pod connected last; null after a manual disconnect
  outbox: 'lyra.outbox.v1', // records waiting to upload to LYRA Cloud
  cloudState: 'lyra.cloud.v1', // patient id, last sync, per-event cloud status
  background: 'lyra.background.v1', // keep the pod link in the background
  gemma: 'lyra.gemma.v1', // chosen on-device model (e2b / e4b)
  onboarding: 'lyra.onboarding.v1', // first-run setup finished
} as const;

export async function loadJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null; // unreadable or storage unavailable: fall back to the defaults
  }
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: the value stays in memory for this session.
  }
}
