import type { DailyCheckIn } from '../types';

/** Sample check-ins on the days of the sample events (see mockEvents). Labelled as sample in the UI. */
export const mockCheckIns = (): DailyCheckIn[] => [
  { date: '20261119', sleep: 'lt5', medication: 'taken', stress: 'high' },
  { date: '20261118', sleep: '5to7', medication: 'taken', stress: 'moderate' },
  { date: '20261116', sleep: 'lt5', medication: 'delayed', stress: 'moderate' },
  { date: '20261109', sleep: 'lt5', medication: 'taken', stress: 'low' },
];

export const DEFAULT_ACTION_PLAN =
  '1. Stay with the person and keep them safe.\n2. Note the time and what you saw.\n3. Cancel the alert if it was a mistake.';
