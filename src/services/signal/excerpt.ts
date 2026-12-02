import data from '../../data/seizeitExcerpt.json';

/** Real SeizeIT2 replay excerpt (see mlm/scripts/export_signal_excerpt.py). Display-scaled, not clinical. */
export interface Excerpt {
  source: string;
  note: string;
  stepSeconds: number;
  onsetSeconds: number;
  eventSeconds: number;
  env: number[]; // 0..1 a.u.
  motion: number[]; // 0..1 a.u.
  /** Heart rate in bpm from the same run's chest ECG; null where the ECG is unreadable. Not from the pod. */
  hr?: (number | null)[];
  hrNote?: string;
}

export const EXCERPT = data as Excerpt;
export const EXCERPT_LENGTH = EXCERPT.env.length;
export const ONSET_INDEX = Math.round(EXCERPT.onsetSeconds / EXCERPT.stepSeconds);
export const OFFSET_INDEX = ONSET_INDEX + Math.round(EXCERPT.eventSeconds / EXCERPT.stepSeconds);
