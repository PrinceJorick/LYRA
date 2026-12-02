// Shared domain types. ML contracts live in services/ml/types.ts.

export type ReviewStatus = 'needs_review' | 'reviewed';
export type ReportStatus = 'not_started' | 'ready' | 'exported';
/**
 * sample_record = bundled demo data. The rest come from the alert flow: cancelled; notification_simulated (demo
 * pod, nothing sent); caregiver_alert (hardware event whose countdown ended; `notification` says what really happened).
 */
export type EventOutcome = 'sample_record' | 'cancelled' | 'notification_simulated' | 'caregiver_alert';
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

/**
 * Caregiver SMS from the phone's own SIM (Android offline fallback, docs/CAREGIVER_ALERTS.md). 'sent' = the radio
 * handed it to the carrier; only a carrier delivery report makes it 'delivered'. 'simulated' is demo mode.
 */
export type SmsStatus = 'simulated' | 'not_sent' | 'sending' | 'sent' | 'delivered' | 'failed' | 'unknown';

export interface NotificationRecipientStatus {
  caregiverId: string;
  caregiverName: string;
  phone: string; // E.164
  status: SmsStatus;
  /** One key per event and contact: a message is never sent twice for the same event. */
  idempotencyKey: string;
  error?: string;
  updatedAt: number;
}

export interface NotificationResult {
  /** demo: simulated pod, never sent. live: hardware event. test: a test message the person asked for. */
  mode: 'demo' | 'live' | 'test';
  at: number;
  eventId?: string;
  /**
   * live only. cloud: the event reached LYRA Cloud, caregivers see it on their dashboard (no SMS). sim_sms: no
   * connection, SMS sent from this phone's SIM. manual: no connection and no automatic SMS (iOS, or SMS off).
   */
  route?: 'waiting' | 'cloud' | 'sim_sms' | 'manual';
  recipients: NotificationRecipientStatus[];
  /** Why no message was attempted (fallback off, no consent, no contacts, no SIM). */
  skipped?: string;
}

/** Where an event stands in LYRA Cloud. A synced event is stored remotely; it does not mean anyone has seen it. */
export interface EventCloudState {
  sync: 'pending' | 'synced' | 'failed';
  syncedAt?: number;
  status?: 'recorded' | 'acknowledged' | 'resolved';
  acknowledgedAt?: number;
  acknowledgedBy?: string;
  resolvedAt?: number;
  error?: string;
}

export interface PossibleEvent {
  id: string;
  /** LYRA Cloud id (UUID v4), made on the phone when the event is recorded. Bundled samples have none: never synced. */
  uuid?: string;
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
  phone: string; // E.164, e.g. +639171234567
  /** Receives alert SMS when live messages are on. */
  notify: boolean;
  primary: boolean;
  /** Bundled placeholder: never messaged; editing it makes it the person's own contact. */
  sample?: true;
}

export interface NotificationPrefs {
  /** Demo pod: show a simulated caregiver message when the countdown ends. */
  notifyOnTimeout: boolean;
  countdownSeconds: number; // 7–10
  /** Android: SMS from this phone's SIM when a live alert cannot reach LYRA Cloud. Off until consent in Care. */
  simSmsEnabled: boolean;
  simSmsConsentAt: number | null;
  /** Vibrate during a possible-event alert (pattern in services/alertHaptics). Default on. */
  vibrateOnAlert: boolean;
  /** Dual SIM: the subscription to send from; null = the phone's default SMS SIM. */
  simSubscriptionId: number | null;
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
