import { PermissionsAndroid, Platform } from 'react-native';
import { LyraNative } from '../../../modules/lyra-native';
import type { Caregiver, NotificationPrefs, NotificationRecipientStatus, NotificationResult, SmsStatus } from '../../types';
import { alertText, MAX_ALERT_AGE_MS, testText } from './sms';

export * from './sms';

/**
 * Caregiver messages without any paid SMS service (docs/CAREGIVER_ALERTS.md).
 * Online, caregivers see live alerts on the LYRA dashboard (LYRA Cloud); no SMS is sent. Only when a live alert
 * cannot reach LYRA Cloud does Android send an SMS from this phone's own SIM, if the person turned that on.
 * iOS has no public API for that: the person gets a local notification and can open the SMS composer.
 * Demo pod events never send anything.
 */

const DELIVERY_POLL_MS = [10_000, 20_000, 30_000, 60_000];
const inFlight = new Set<string>(); // keys being sent: a second trigger for the same event and contact never sends twice

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const SEND_ERROR: Record<string, string> = {
  permission_denied: 'SMS permission is off for LYRA (Care → Offline SMS fallback).',
  no_service: 'No mobile network service.',
  radio_off: 'Airplane mode is on or the radio is off.',
  null_pdu: 'The phone could not encode the message.',
  generic_failure: 'The phone or carrier refused the message (check SIM credit and SMS plan).',
  no_sms_manager: 'This phone cannot send SMS.',
  unsupported_ios: 'iOS does not allow apps to send SMS automatically.',
  no_radio_report: 'The phone did not report whether the message left.',
};

function recipient(c: Caregiver, key: string, status: SmsStatus, error?: string): NotificationRecipientStatus {
  return { caregiverId: c.id, caregiverName: c.name, phone: c.phone, status, idempotencyKey: key, error, updatedAt: Date.now() };
}

export const simSms = {
  /** Android with the LYRA native module (a build from this repo); false on iOS, web and Expo Go. */
  supported: Platform.OS === 'android' && !!LyraNative,
  status: () => (Platform.OS === 'android' ? LyraNative?.smsStatus() ?? null : null),
  /** SEND_SMS to send; READ_PHONE_STATE to list SIMs (dual SIM choice). Asked only when the person turns SMS on. */
  async requestPermissions(): Promise<boolean> {
    if (!simSms.supported) return false;
    const P = PermissionsAndroid.PERMISSIONS;
    const res = await PermissionsAndroid.requestMultiple([P.SEND_SMS, P.READ_PHONE_STATE]);
    return res[P.SEND_SMS] === PermissionsAndroid.RESULTS.GRANTED;
  },
  /** Why an automatic SMS cannot go out right now, or null when it can. */
  blocker(): string | null {
    if (Platform.OS === 'ios') return 'iOS does not allow apps to send SMS automatically.';
    if (!simSms.supported) return 'This build has no SIM SMS support (needs the LYRA APK, not Expo Go or web).';
    const s = simSms.status();
    if (!s?.telephony) return 'This phone cannot send SMS.';
    if (!s.sendPermission) return 'SMS permission is off for LYRA.';
    if (!s.simReady) return 'No SIM card is ready.';
    return null;
  },
};

/** One SMS from the SIM, then the carrier delivery report if one arrives. Every change goes to update. */
async function sendOne(start: NotificationRecipientStatus, body: string, subscriptionId: number | null,
  update: (r: NotificationRecipientStatus) => void) {
  const key = start.idempotencyKey;
  if (inFlight.has(key) || !LyraNative) return;
  inFlight.add(key);
  let r = start;
  const set = (patch: Partial<NotificationRecipientStatus>) => {
    r = { ...r, ...patch, updatedAt: Date.now() };
    update(r);
  };
  try {
    set({ status: 'sending', error: undefined });
    const res = await LyraNative.sendSms(key, r.phone, body, subscriptionId);
    if (res.status !== 'sent') {
      set({ status: res.status === 'unknown' ? 'unknown' : 'failed', error: SEND_ERROR[res.error ?? ''] ?? res.error });
      return;
    }
    set({ status: 'sent' });
    for (const wait of DELIVERY_POLL_MS) {
      await sleep(wait);
      const d = LyraNative.smsDelivery(key);
      if (d) return set({ status: d === 'delivered' ? 'delivered' : 'failed', error: d === 'failed' ? 'The carrier reported the message as not delivered.' : undefined });
    }
    set({ error: 'No delivery report from the carrier (many carriers do not send one).' });
  } catch (e) {
    set({ status: 'unknown', error: e instanceof Error ? e.message : 'Sending stopped unexpectedly.' });
  } finally {
    inFlight.delete(key);
  }
}

export const notificationService = {
  /** Demo pod: shows what would be sent. Nothing leaves the phone. */
  demo(caregivers: Caregiver[], eventId: string): NotificationResult {
    return {
      mode: 'demo', at: Date.now(), eventId,
      recipients: caregivers.map((c) => recipient(c, `demo:${eventId}:${c.id}`, 'simulated')),
    };
  },

  /**
   * A live alert that could not reach LYRA Cloud. Android with the fallback on: SIM SMS to every contact with alerts
   * on. Otherwise a 'manual' result saying why; the alert screen then offers the SMS composer.
   */
  offlineAlert(eventId: string, eventTime: number, timeLabel: string, caregivers: Caregiver[], prefs: NotificationPrefs,
    onChange: (n: NotificationResult) => void): NotificationResult {
    const base = { mode: 'live' as const, at: Date.now(), eventId };
    const manual = (skipped: string): NotificationResult => ({ ...base, route: 'manual', recipients: [], skipped });
    if (Platform.OS !== 'android') return manual('No connection to LYRA Cloud. iOS cannot send SMS automatically.');
    if (!prefs.simSmsEnabled || !prefs.simSmsConsentAt) return manual('No connection to LYRA Cloud, and offline SMS is off (Care).');
    if (Date.now() - eventTime > MAX_ALERT_AGE_MS) return manual('Not sent: the alert is more than 15 minutes old.');
    const targets = caregivers.filter((c) => c.notify && !c.sample);
    if (!targets.length) return manual('No connection to LYRA Cloud, and no contact has alert SMS on.');
    const blocked = simSms.blocker();
    if (blocked) return { ...base, route: 'sim_sms', recipients: targets.map((c) => recipient(c, `alert:${eventId}:${c.id}`, 'not_sent', blocked)) };

    let result: NotificationResult = { ...base, route: 'sim_sms', recipients: targets.map((c) => recipient(c, `alert:${eventId}:${c.id}`, 'sending')) };
    const body = alertText(timeLabel);
    for (const start of result.recipients) {
      void sendOne(start, body, prefs.simSubscriptionId, (r) => {
        result = { ...result, recipients: result.recipients.map((x) => (x.idempotencyKey === r.idempotencyKey ? r : x)) };
        onChange(result);
      });
    }
    return result;
  },

  /** A clearly labelled test message to one contact, sent only when the person presses Send test SMS twice. */
  test(c: Caregiver, prefs: NotificationPrefs, onChange: (n: NotificationResult) => void): NotificationResult {
    const key = `test:${c.id}:${Date.now()}`;
    const blocked = simSms.blocker();
    let result: NotificationResult = { mode: 'test', at: Date.now(), recipients: [recipient(c, key, blocked ? 'not_sent' : 'sending', blocked ?? undefined)] };
    if (!blocked)
      void sendOne(result.recipients[0], testText(), prefs.simSubscriptionId, (r) => {
        result = { ...result, recipients: [r] };
        onChange(result);
      });
    return result;
  },

  /** Local notification on this phone (both platforms). False when not allowed or not available. */
  local(id: number, title: string, body: string): boolean {
    try {
      return LyraNative?.notify(id, title, body) ?? false;
    } catch {
      return false;
    }
  },

  /** Asks for notification permission (Android 13+, iOS). */
  async requestLocalPermission(): Promise<boolean> {
    if (Platform.OS === 'android') {
      if (Number(Platform.Version) < 33) return true;
      const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      return r === PermissionsAndroid.RESULTS.GRANTED;
    }
    return (await LyraNative?.requestNotifications?.()) ?? false;
  },
};
