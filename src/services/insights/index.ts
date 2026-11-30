import type { DailyCheckIn, PossibleEvent } from '../../types';
import { dayKey } from '../../utils/format';

/** Fewer linked events than this and no pattern is shown: one or two records prove nothing. */
export const MIN_LINKED = 3;

export interface Association {
  id: 'sleep' | 'medication' | 'stress';
  text: string;
  count: number;
  of: number;
}

/**
 * Observational associations only. Each event is matched to the check-in from the same calendar
 * day. The counts describe the records; they are not causes, predictions or trigger evidence.
 */
export function associations(events: PossibleEvent[], checkIns: DailyCheckIn[]) {
  const byDay = new Map(checkIns.map((c) => [c.date, c]));
  const linked = events
    .map((e) => byDay.get(dayKey(e.timestamp)))
    .filter((c): c is DailyCheckIn => !!c);
  const of = linked.length;
  const count = (f: (c: DailyCheckIn) => boolean) => linked.filter(f).length;
  const items: Association[] = [
    {
      id: 'sleep',
      text: `${count((c) => c.sleep === 'lt5')} of ${of} logged events followed less than 5 hours of sleep.`,
      count: count((c) => c.sleep === 'lt5'),
      of,
    },
    {
      id: 'medication',
      text: `${count((c) => c.medication !== 'taken')} of ${of} events had a delayed or missed medication check-in.`,
      count: count((c) => c.medication !== 'taken'),
      of,
    },
    {
      id: 'stress',
      text: `${count((c) => c.stress === 'high')} of ${of} events had high stress or illness reported that day.`,
      count: count((c) => c.stress === 'high'),
      of,
    },
  ];
  return { linked: of, items };
}
