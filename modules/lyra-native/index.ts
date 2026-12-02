import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export interface SmsStatus {
  telephony: boolean;
  sendPermission: boolean;
  phoneStatePermission: boolean;
  simReady: boolean;
  subscriptions: { id: number; slot: number; label: string | null; carrier: string | null }[];
  defaultSubscriptionId: number;
}

export interface SmsResult {
  status: 'sent' | 'failed' | 'unknown';
  error?: string;
  parts?: number;
}

interface LyraNativeModule {
  startLinkService(title: string, text: string): boolean;
  stopLinkService(): void;
  isLinkServiceRunning(): boolean;
  batteryStatus(): { ignoringOptimizations: boolean; manufacturer: string; sdk: number };
  openBatterySettings(): boolean;
  /** Android: shows the system "let LYRA run unrestricted" prompt. True if already exempt or the prompt opened. */
  requestIgnoreBatteryOptimizations?(): boolean;
  openAppSettings(): boolean;
  requestNotifications?(): Promise<boolean>; // iOS only; Android asks through PermissionsAndroid
  notify(id: number, title: string, body: string): boolean;
  /** Android: vibration flagged as an alarm (still felt on silent / Do Not Disturb). [wait, on, wait, on, …] ms. */
  vibrateAlarm(pattern: number[]): boolean;
  cancelVibration(): void;
  smsStatus(): SmsStatus;
  sendSms(key: string, to: string, body: string, subscriptionId: number | null): Promise<SmsResult>;
  smsDelivery(key: string): 'delivered' | 'failed' | null;
}

/**
 * The native module, or null where it is not compiled in (Expo Go, web, an older APK). Callers must handle null:
 * a missing module never crashes the app.
 */
export const LyraNative: LyraNativeModule | null =
  Platform.OS === 'web' ? null : requireOptionalNativeModule<LyraNativeModule>('LyraNative');
