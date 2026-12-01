import type { ContextLog, DailyCheckIn, MedicationAdherence, PossibleEvent } from '../../types';
import { addDays, dayKey } from '../../utils/format';

/*
 * Descriptive counts over the person's records. Every number here is a count of records with its
 * denominator. Nothing is a probability, a risk score, a forecast or a cause. Cancelled alerts are not
 * counted as recorded events.
 */

/** Fewer recorded events than this and no pattern is described: one or two records prove nothing. */
export const MIN_LINKED = 3;
/** A factor needs at least this many recorded days with it, and without it, before it is compared. */
const MIN_DAYS = 2;

export type Adherence = MedicationAdherence | 'not_recorded';
export const ADHERENCE: Adherence[] = ['taken', 'delayed', 'missed', 'not_recorded'];
export const adherenceLabel: Record<Adherence, string> = {
  taken: 'Taken', delayed: 'Delayed', missed: 'Missed', not_recorded: 'Not recorded',
};

export interface Day {
  date: string; // YYYYMMDD
  checkIn?: DailyCheckIn;
  events: PossibleEvent[]; // recorded (not cancelled)
  cancelled: number;
  contextLogged: boolean;
}

export const fromKey = (k: string) => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8)).getTime();
const isCancelled = (e: PossibleEvent) => e.outcome === 'cancelled';

/**
 * One row per calendar day from the first record to `today` (inclusive). Later days are planned, not
 * missing (e.g. `through` = the end of the sample range), so they are returned apart and never enter a denominator.
 */
export function buildDays(events: PossibleEvent[], checkIns: DailyCheckIn[], logs: ContextLog[], today: string, through = today) {
  const keys = [...events.map((e) => dayKey(e.timestamp)), ...checkIns.map((c) => c.date), today, through].sort();
  const days: Day[] = [];
  const planned: string[] = [];
  const checkByDay = new Map(checkIns.map((c) => [c.date, c]));
  const logDays = new Set(logs.map((l) => dayKey(l.at)));
  for (let t = fromKey(keys[0]), last = fromKey(keys[keys.length - 1]); t <= last; t = addDays(t, 1)) {
    const date = dayKey(t);
    if (date > today) {
      planned.push(date);
      continue;
    }
    const all = events.filter((e) => dayKey(e.timestamp) === date);
    days.push({
      date,
      checkIn: checkByDay.get(date),
      events: all.filter((e) => !isCancelled(e)),
      cancelled: all.filter(isCancelled).length,
      contextLogged: logDays.has(date),
    });
  }
  return { days, planned };
}

const med = (d: Day): Adherence => d.checkIn?.medication ?? 'not_recorded';
const countEvents = (days: Day[]) => days.reduce((n, d) => n + d.events.length, 0);

export function adherence(days: Day[]) {
  const rows = ADHERENCE.map((a) => {
    const ds = days.filter((d) => med(d) === a);
    return { value: a, days: ds.length, events: countEvents(ds) };
  });
  return { rows, totalDays: days.length, recorded: days.filter((d) => med(d) !== 'not_recorded').length, events: countEvents(days) };
}

export type FactorStatus = 'pattern' | 'insufficient' | 'none';
export const factorStatusLabel: Record<FactorStatus, string> = {
  pattern: 'Pattern observed',
  insufficient: 'Insufficient information',
  none: 'No clear association',
};
export interface Factor {
  id: string;
  label: string;
  status: FactorStatus;
  text: string;
}

/**
 * For each factor: on the days where it was recorded, compare the share of days with a recorded event
 * when the factor was present vs absent. "Pattern observed" needs ≥ 2 event days with the factor and a
 * higher share than without it. Days where the factor was not recorded are left out, never counted as "no".
 */
export function factors(days: Day[]): Factor[] {
  const defs: { id: string; label: string; known: (d: Day) => boolean; has: (d: Day) => boolean }[] = [
    { id: 'missed', label: 'Missed medication', known: (d) => !!d.checkIn?.medication, has: (d) => med(d) === 'missed' },
    { id: 'delayed', label: 'Delayed medication', known: (d) => !!d.checkIn?.medication, has: (d) => med(d) === 'delayed' },
    { id: 'sleep', label: 'Sleep under 5 hours', known: (d) => !!d.checkIn?.sleep, has: (d) => d.checkIn?.sleep === 'lt5' },
    { id: 'stress', label: 'High stress', known: (d) => !!d.checkIn?.stress, has: (d) => d.checkIn?.stress === 'high' },
    { id: 'illness', label: 'Illness', known: (d) => !!d.checkIn, has: (d) => !!d.checkIn?.illness },
    { id: 'context', label: 'Other logged context', known: () => true, has: (d) => d.contextLogged },
  ];
  const events = countEvents(days);
  return defs.map(({ id, label, known, has }) => {
    const rec = days.filter(known);
    const yes = rec.filter(has);
    const no = rec.filter((d) => !has(d));
    const eYes = yes.filter((d) => d.events.length).length;
    const eNo = no.filter((d) => d.events.length).length;
    const counts = `Event days: ${eYes} of ${yes.length} with, ${eNo} of ${no.length} without.`;
    if (events < MIN_LINKED || yes.length < MIN_DAYS || no.length < MIN_DAYS)
      return { id, label, status: 'insufficient' as const, text: `${yes.length} ${yes.length === 1 ? 'day' : 'days'} recorded with this. ${counts}` };
    const pattern = eYes >= 2 && eYes / yes.length > eNo / no.length;
    return { id, label, status: pattern ? ('pattern' as const) : ('none' as const), text: counts };
  });
}

/** Plain sentences built only from the counts above. */
export function patterns(days: Day[]): string[] {
  const n = countEvents(days);
  if (n < MIN_LINKED) return [`${n} recorded ${n === 1 ? 'event' : 'events'}. Not enough data to establish a meaningful pattern.`];
  const { rows } = adherence(days);
  const r = Object.fromEntries(rows.map((x) => [x.value, x])) as Record<Adherence, (typeof rows)[number]>;
  const out = [
    `${r.missed.events} of ${n} recorded events occurred on days with missed medication.`,
    `${r.delayed.days} ${r.delayed.days === 1 ? 'day' : 'days'} with delayed medication ${r.delayed.days === 1 ? 'was' : 'were'} recorded (${r.delayed.events} ${r.delayed.events === 1 ? 'event' : 'events'}).`,
    `Days marked taken: ${r.taken.events} ${r.taken.events === 1 ? 'event' : 'events'} over ${r.taken.days} ${r.taken.days === 1 ? 'day' : 'days'}.`,
  ];
  if (r.not_recorded.events)
    out.push(`${r.not_recorded.events} of ${n} events fell on days with no medication check-in, so they cannot be compared.`);
  return out;
}

/** Record-keeping suggestions only. Never anything about dose, stopping or changing treatment. */
export function recommendations(days: Day[], events: PossibleEvent[], hasPattern: boolean): string[] {
  const missing = days.filter((d) => !d.checkIn).length;
  const review = events.filter((e) => e.review === 'needs_review' && !isCancelled(e)).length;
  const drafts = events.filter((e) => e.observation && !e.observation.complete).length;
  return [
    missing ? `Complete missing daily check-ins (${missing} ${missing === 1 ? 'day has' : 'days have'} none).` : 'Keep recording medication adherence to improve your history.',
    ...(drafts ? [`Finish ${drafts} incomplete ${drafts === 1 ? 'observation' : 'observations'}.`] : []),
    ...(review ? [`${review} ${review === 1 ? 'event is' : 'events are'} waiting for review.`] : []),
    hasPattern ? 'Review recurring patterns with your healthcare professional.' : 'Share your event history at your next clinical consultation.',
  ];
}
