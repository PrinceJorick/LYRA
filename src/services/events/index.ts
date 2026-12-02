import type { EventOutcome, EventPattern, PossibleEvent, ReviewStatus } from '../../types';
import { dayKey } from '../../utils/format';

export const EVENT_LABEL = 'Possible event'; // never "Seizure detected/confirmed"

export const outcomeLabel: Record<EventOutcome, string> = {
  sample_record: 'Demo sample',
  cancelled: 'Cancelled by user',
  notification_simulated: 'Caregiver notification simulated',
  caregiver_alert: 'Countdown ended (caregiver alert)',
};

export const reviewLabel: Record<ReviewStatus, string> = {
  needs_review: 'Needs review',
  reviewed: 'Reviewed',
};

export const sortNewestFirst = (events: PossibleEvent[]) =>
  [...events].sort((a, b) => b.timestamp - a.timestamp);

export function nextEventId(events: PossibleEvent[], ts: number): string {
  const prefix = `EVT-${dayKey(ts)}-`;
  const n = events.filter((e) => e.id.startsWith(prefix)).length + 1;
  return `${prefix}${String(n).padStart(3, '0')}`;
}

export type ActivityRange = '7d' | '14d' | '30d' | '90d' | '1y';
export type ActivityUnit = 'day' | 'week' | 'month';

const RANGES: Record<ActivityRange, { bins: number; unit: ActivityUnit }> = {
  '7d': { bins: 7, unit: 'day' },
  '14d': { bins: 14, unit: 'day' },
  '30d': { bins: 30, unit: 'day' },
  '90d': { bins: 13, unit: 'week' },
  '1y': { bins: 12, unit: 'month' },
};

/**
 * Event counts per day, week or month over a range that ends on the day of `end` (the newest record, so
 * bundled sample dates stay meaningful). Bins step by calendar date, so daylight saving cannot shift them.
 */
export function activity(events: PossibleEvent[], range: ActivityRange, end: number) {
  const { bins, unit } = RANGES[range];
  const d = new Date(end);
  const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  return {
    unit,
    bins: Array.from({ length: bins }, (_, i) => {
      const k = bins - 1 - i; // bins back from the newest
      const [from, to] =
        unit === 'day' ? [new Date(y, m, day - k), new Date(y, m, day - k + 1)]
        : unit === 'week' ? [new Date(y, m, day - 7 * k - 6), new Date(y, m, day - 7 * k + 1)]
        : [new Date(y, m - k, 1), new Date(y, m - k + 1, 1)];
      const [a, b] = [from.getTime(), to.getTime()];
      return { start: a, end: b, count: events.filter((e) => e.timestamp >= a && e.timestamp < b).length };
    }),
  };
}

export const patternLabel: Record<EventPattern | 'none', string> = {
  tonic_clonic: 'Tonic-Clonic',
  tonic: 'Tonic Phase',
  clonic: 'Clonic Burst',
  adl: 'ADL Pattern',
  none: 'Not recorded',
};

/** Table status: a cancelled alert reads as Cancelled, otherwise the review state. */
export type TableStatus = 'needs_review' | 'reviewed' | 'canceled';
export const tableStatusLabel: Record<TableStatus, string> = {
  needs_review: 'Needs review',
  reviewed: 'Reviewed',
  canceled: 'Cancelled',
};
export const tableStatus = (e: PossibleEvent): TableStatus =>
  e.outcome === 'cancelled' ? 'canceled' : e.review;
