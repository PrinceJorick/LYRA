import type { SmsStatus } from '../../types';

/** Contact numbers and the caregiver message text. Sending lives in ./index.ts (SIM SMS through LyraNative). */

export const SMS_STATUS_LABEL: Record<SmsStatus, string> = {
  simulated: 'Simulated (demo, not sent)',
  not_sent: 'Not sent',
  sending: 'Sending from this phone',
  sent: 'Sent by this phone (delivery not confirmed yet)',
  delivered: 'Delivered (carrier report)',
  failed: 'Failed',
  unknown: 'Outcome unknown',
};

/** States that will not change any more. */
export const isFinal = (s: SmsStatus) => s !== 'sending';

/**
 * Normalises a typed number to E.164 (+ country code + number, 8–15 digits). Accepts spaces, dashes, dots,
 * brackets and a leading 00. A national number without a country code is rejected rather than guessed.
 */
export function toE164(input: string): { ok: true; value: string } | { ok: false; error: string } {
  let s = input.trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (!s.startsWith('+')) return { ok: false, error: 'Start with + and the country code, e.g. +63 917 123 4567.' };
  if (!/^\+[1-9]\d{7,14}$/.test(s)) return { ok: false, error: 'Enter 8 to 15 digits after the +, no letters.' };
  return { ok: true, value: s };
}

// ITU country codes that are 2 digits long (1 and 7 are the only 1-digit codes; everything else is 3 digits).
const CC2 = new Set('20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98'.split(' '));

/**
 * Readable grouping for display only; storage keeps the E.164 form. Splits off the country code, then groups the
 * national number: 10 digits 3-3-4 (+63 917 123 4567, +1 415 555 0100), 9 → 3-3-3, 8 → 4-4, 11 → 3-4-4.
 */
export function formatPhone(e164: string): string {
  const m = /^\+(\d+)$/.exec(e164);
  if (!m) return e164;
  const d = m[1];
  const ccLen = d[0] === '1' || d[0] === '7' ? 1 : CC2.has(d.slice(0, 2)) ? 2 : 3;
  const cc = d.slice(0, ccLen);
  const n = d.slice(ccLen);
  const sizes = n.length === 10 ? [3, 3, 4] : n.length === 9 ? [3, 3, 3] : n.length === 8 ? [4, 4] : n.length === 11 ? [3, 4, 4] : [];
  const groups: string[] = [];
  let i = 0;
  for (const k of sizes) groups.push(n.slice(i, (i += k)));
  if (!sizes.length) for (; i < n.length; i += 3) groups.push(n.slice(i, i + 3));
  return `+${cc} ${groups.join(' ')}`;
}

/** Fixed caregiver text: no name, location, diagnosis or sensor data. Also used to pre-fill the SMS composer. */
export const alertText = (timeLabel: string) =>
  `LYRA ALERT\n\nA possible event has been recorded for your designated contact.\n\nPlease check on them when safe to do so.\n\nTime: ${timeLabel}\n\nThis is an automated notification and is not a medical diagnosis.`;

export const testText = () =>
  'LYRA TEST MESSAGE\n\nThis is a test of LYRA caregiver alerts. No event has occurred and no action is needed.';

/** Alerts older than this are never sent: a caregiver must not get a stale alarm long after the fact. */
export const MAX_ALERT_AGE_MS = 15 * 60_000;
