import AsyncStorage from '@react-native-async-storage/async-storage';

/** Small on-device key-value store for preferences. Nothing here leaves the phone. */
export const KEYS = {
  theme: 'lyra.theme',
  checkIns: 'lyra.checkIns.v2', // v2: the person's own check-ins only (v1 also held old samples)
  actionPlan: 'lyra.actionPlan',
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
