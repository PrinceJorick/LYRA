import type { DailyCheckIn, Observation, PossibleEvent } from '../types';

/**
 * The one demonstration dataset (Nov 26 – Dec 3, 2026). History, the calendar, Event Details, the
 * observation form, Insights and the assistant all read these records through AppState; no screen keeps
 * its own copy. Everything here is simulated and labelled "Demo data" in the UI. It is not patient history.
 *
 * Built so the associations are real counts, not scripted text: of the 4 non-cancelled events, 2 fall on
 * days with missed medication, 1 on a delayed day and 1 on a day with no check-in.
 * Dec 3 is a planned day: no records, shown as planned while it is still in the future.
 */
export const SAMPLE_RANGE = { first: '20261126', last: '20261203' } as const;

const at = (m: number, d: number, h: number, min: number) => new Date(2026, m, d, h, min).getTime();

const base = {
  origin: 'demo_sample',
  outcome: 'sample_record',
  detectionSource: 'mock',
  reportStatus: 'not_started',
} as const;

const blankObservation = {
  startNote: '', durationApprox: '', activityBefore: '', firstChange: '', features: [], phases: '',
  recoveryTime: '', recovery: '', notes: '',
} satisfies Partial<Observation>;

/** Complete witness account (sample). */
const OBS_1127: Observation = {
  ...blankObservation,
  reporter: 'witness',
  complete: true,
  recordedAt: at(10, 27, 21, 50),
  witnessed: 'yes',
  startNote: 'Around 9:15 PM, watching TV (sample)',
  durationApprox: 'About 1 minute',
  durationMeasured: 'estimated',
  activityBefore: 'Sitting on the sofa',
  onset: 'sudden',
  firstChange: 'Stopped talking and stared, then the arms stiffened',
  features: ['awareness_change', 'stiffening', 'rhythmic'],
  respondedToVoice: 'no',
  followedInstructions: 'no',
  aware: 'no',
  remembers: 'no',
  changedDuring: 'yes',
  phases: 'Stiffening first, then rhythmic jerking of both arms',
  ending: 'gradual',
  recoveryTime: 'About 20 minutes',
  tiredOrConfused: 'yes',
  speechDifficulty: 'yes',
  assistanceNeeded: 'yes',
  recovery: 'Slept for an hour afterwards (sample)',
  notes: 'Sample witness note for demonstration only.',
};

/** Draft: started by a caregiver, not finished. */
const OBS_1128: Observation = {
  ...blankObservation,
  reporter: 'caregiver',
  complete: false,
  recordedAt: at(10, 28, 7, 30),
  witnessed: 'partly',
  durationApprox: 'Not sure, saw the end only',
  durationMeasured: 'unknown',
  activityBefore: 'Asleep',
  onset: 'unknown',
  features: ['rhythmic'],
  respondedToVoice: 'no',
  aware: 'unknown',
};

/** Self-report with partial recall (sample). */
const OBS_1202: Observation = {
  ...blankObservation,
  reporter: 'self',
  complete: true,
  recordedAt: at(11, 2, 8, 10),
  witnessed: 'no',
  startNote: 'Woke up around 2:20 AM (sample)',
  durationApprox: 'Unknown',
  durationMeasured: 'unknown',
  activityBefore: 'Asleep',
  onset: 'unknown',
  firstChange: 'Not observed',
  features: [],
  respondedToVoice: 'not_observed',
  followedInstructions: 'not_observed',
  aware: 'unknown',
  remembers: 'no',
  changedDuring: 'unknown',
  ending: 'unknown',
  recoveryTime: 'About 30 minutes',
  tiredOrConfused: 'yes',
  speechDifficulty: 'no',
  assistanceNeeded: 'no',
  recovery: 'Sore muscles in the morning (sample)',
};

export const sampleEvents = (): PossibleEvent[] => [
  {
    ...base,
    id: 'EVT-20261202-001',
    timestamp: at(11, 2, 2, 18),
    review: 'reviewed',
    reportStatus: 'ready',
    pattern: 'tonic',
    durationSec: 34,
    sensorNote: 'Sustained sEMG envelope rise with little limb motion (simulated)',
    observation: OBS_1202,
    signalSeed: 19,
  },
  {
    ...base,
    id: 'EVT-20261201-001',
    timestamp: at(11, 1, 23, 5),
    review: 'needs_review',
    pattern: 'clonic',
    durationSec: 55,
    sensorNote: 'Rhythmic accelerometer bursts with sEMG peaks (simulated)',
    signalSeed: 29,
  },
  {
    ...base,
    id: 'EVT-20261129-001',
    timestamp: at(10, 29, 15, 30),
    outcome: 'cancelled',
    review: 'needs_review',
    pattern: 'adl',
    durationSec: 12,
    sensorNote: 'Short motion burst consistent with daily activity (simulated)',
    signalSeed: 37,
  },
  {
    ...base,
    id: 'EVT-20261128-001',
    timestamp: at(10, 28, 6, 52),
    review: 'needs_review',
    reportStatus: 'not_started',
    pattern: 'tonic_clonic',
    durationSec: 72,
    sensorNote: 'sEMG envelope rise followed by rhythmic motion (simulated)',
    observation: OBS_1128,
    signalSeed: 41,
  },
  {
    ...base,
    id: 'EVT-20261127-001',
    timestamp: at(10, 27, 21, 14),
    review: 'reviewed',
    reportStatus: 'ready',
    pattern: 'tonic_clonic',
    durationSec: 48,
    sensorNote: 'sEMG envelope rise followed by rhythmic motion (simulated)',
    observation: OBS_1127,
    classification: { label: 'Focal to bilateral tonic-clonic (sample clinician entry)', at: at(10, 30, 10, 0) },
    signalSeed: 53,
  },
];

/** Daily check-ins. Nov 29 and Dec 2 have none (not recorded); Dec 3 is planned. */
export const sampleCheckIns = (): DailyCheckIn[] => [
  { date: '20261126', sleep: 'gt7', sleepHours: 7.5, medication: 'taken', stress: 'low', sample: true },
  { date: '20261127', sleep: '5to7', sleepHours: 6, medication: 'delayed', stress: 'moderate', sample: true },
  { date: '20261128', sleep: 'lt5', sleepHours: 4.5, medication: 'missed', stress: 'high', sample: true },
  { date: '20261130', sleep: 'gt7', sleepHours: 8, medication: 'taken', stress: 'low', sample: true },
  { date: '20261201', sleep: '5to7', sleepHours: 6.5, medication: 'missed', stress: 'moderate', illness: true, sample: true },
];

export const DEFAULT_ACTION_PLAN =
  '1. Stay with the person and keep them safe.\n2. Note the time and what you saw.\n3. Cancel the alert if it was a mistake.';
