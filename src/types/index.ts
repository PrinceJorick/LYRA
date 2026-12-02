// Shared domain types. ML contracts live in services/ml/types.ts.

export type ReviewStatus = 'needs_review' | 'reviewed';
export type ReportStatus = 'not_started' | 'ready' | 'exported';
/** sample_record = bundled demo data; the other two come from the alert flow. */
export type EventOutcome = 'sample_record' | 'cancelled' | 'notification_simulated';
/** pod_hardware = reported by a real pod (payload origin HARDWARE); simulated pod payloads stay 'simulated_alert'. */
export type EventOrigin = 'demo_sample' | 'simulated_alert' | 'pod_hardware';

/** Signal pattern the record shows. Undefined when the pod payload did not carry one. */
export type EventPattern = 'adl' | 'tonic' | 'clonic' | 'tonic_clonic';

/** Who filled in the observation. Kept apart from sensor data and from clinician conclusions. */
export type Reporter = 'self' | 'witness' | 'caregiver';
/** Every question accepts "unknown" and "not observed": a blank is never read as "no". */
export type Answer = 'yes' | 'no' | 'unknown' | 'not_observed';
export type Pace = 'sudden' | 'gradual' | 'unknown';

/**
 * Patient or witness account of one event, worded after ILAE seizure-description terms (consciousness =
 * awareness + responsiveness; observable manifestations in time order). It records what was seen, never a
 * seizure type. complete = false is a draft saved to finish later.
 */
export interface Observation {
  reporter: Reporter;
  complete: boolean;
  recordedAt: number;
  // A. Event information
  witnessed?: 'yes' | 'partly' | 'no';
  startNote: string; // when it began, in the reporter's words
  durationApprox: string; // free text, e.g. "about 1 minute"
  durationMeasured?: 'measured' | 'estimated' | 'unknown';
  // B. Beginning
  activityBefore: string;
  onset?: Pace;
  firstChange: string;
  // C. What was seen (FEATURE_OPTIONS ids)
  features: string[];
  // D. Awareness and responsiveness
  respondedToVoice?: Answer;
  followedInstructions?: Answer;
  aware?: Answer;
  remembers?: Answer;
  // E. Progression
  changedDuring?: Answer;
  phases: string;
  ending?: Pace;
  // F. Recovery
  recoveryTime: string;
  tiredOrConfused?: Answer;
  speechDifficulty?: Answer;
  assistanceNeeded?: Answer;
  recovery: string; // other changes afterwards
  // G. Notes
  notes: string;
}

/** A conclusion written by a qualified clinician. Never derived from the questionnaire or the sensors. */
export interface ClinicianClassification {
  label: string;
  at: number;
}

export interface NotificationRecipientStatus {
  caregiverName: string;
  sending: 'simulated';
  delivery: 'simulated';
  acknowledgment: 'not_simulated';
}

export interface NotificationResult {
  simulated: true;
  at: number;
  recipients: NotificationRecipientStatus[];
}

export interface PossibleEvent {
  id: string;
  timestamp: number;
  origin: EventOrigin;
  outcome: EventOutcome;
  review: ReviewStatus;
  reportStatus: ReportStatus;
  /** Who/what raised the event: the mock detector, or (later) a real model. */
  detectionSource: 'mock' | 'ml_model';
  observation?: Observation;
  notification?: NotificationResult;
  pattern?: EventPattern;
  /** Sensor-estimated duration in seconds (simulated for demo records). */
  durationSec?: number;
  /** Short description of the automated sensor observation (simulated for demo records). */
  sensorNote?: string;
  classification?: ClinicianClassification;
  /** Seed for the illustrative waveforms shown on the detail screen. */
  signalSeed: number;
}

export interface Caregiver {
  id: string;
  name: string;
  relationship: string;
  phone: string;
}

export interface NotificationPrefs {
  notifyOnTimeout: boolean;
  countdownSeconds: number; // 7–10
}

export interface ContextLog {
  id: string;
  at: number;
  triggers: string[];
  medicationNote: string; // user-entered only; LYRA gives no medication advice
  notes: string;
}

export type ConnectionState = 'disconnected' | 'connected';

export interface DeviceStatus {
  connection: ConnectionState;
  deviceId: string;
  name: string;
  batteryPercent: number;
  /** Origin byte of the pod's last status: 'simulated' for the mock pod and the bench firmware. */
  origin: 'hardware' | 'simulated';
  lastSyncAt: number | null;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export type SleepBand = 'lt5' | '5to7' | 'gt7';
export type MedicationAdherence = 'taken' | 'delayed' | 'missed';
export type StressLevel = 'low' | 'moderate' | 'high';

/**
 * One daily Before-phase check-in. Self-reported; date is the local calendar day (YYYYMMDD, same key as
 * dayKey). A missing field means "not recorded", never "fine".
 */
export interface DailyCheckIn {
  date: string;
  sleep?: SleepBand;
  sleepHours?: number;
  medication?: MedicationAdherence;
  stress?: StressLevel;
  illness?: boolean;
  /** Bundled demonstration record, not the person's history. */
  sample?: true;
}
