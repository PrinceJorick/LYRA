// Rows as stored in LYRA Cloud (supabase/migrations). Health data stays in these rows; Realtime only signals changes.

export type AccountRole = 'patient' | 'caregiver' | 'clinician' | 'admin';
export type EventStatus = 'recorded' | 'acknowledged' | 'resolved';

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  role: AccountRole;
  requested_role: AccountRole;
  organization_id: string | null;
  created_at: string;
}

export interface Patient {
  id: string;
  owner_id: string;
  display_name: string;
}

export interface CareRow {
  id: string;
  patient_id: string;
  invited_email: string;
  grantee_id: string | null;
  role: 'caregiver' | 'clinician';
  status: 'pending' | 'active' | 'revoked';
  can_add_notes: boolean;
  created_at: string;
  accepted_at: string | null;
}

export interface EventRow {
  id: string;
  patient_id: string;
  local_ref: string;
  occurred_at: string;
  recorded_at: string;
  synced_at: string;
  origin: 'pod_hardware' | 'simulated_alert';
  outcome: 'cancelled' | 'notification_simulated' | 'caregiver_alert';
  pattern: 'adl' | 'tonic' | 'clonic' | 'tonic_clonic' | null;
  duration_sec: number | null;
  review: 'needs_review' | 'reviewed';
  sensor_summary: Record<string, unknown>;
  status: EventStatus;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
}

export interface ObservationRow {
  id: string;
  event_id: string;
  author_id: string | null;
  reporter: 'self' | 'witness' | 'caregiver';
  complete: boolean;
  data: Record<string, unknown>;
  updated_at: string;
}

export interface NoteRow {
  id: string;
  patient_id: string;
  event_id: string | null;
  author_id: string | null;
  author_role: string;
  body: string;
  created_at: string;
}

export interface ActivityRow {
  id: string;
  event_id: string;
  actor_id: string | null;
  kind: string;
  detail: Record<string, unknown>;
  at: string;
}

export interface DeviceRow {
  id: string;
  hardware_id: string;
  name: string;
  firmware: string | null;
  connection: 'connected' | 'disconnected' | 'reconnecting' | 'unknown';
  battery_percent: number | null;
  last_seen_at: string | null;
  phone_last_sync_at: string | null;
}

export interface CheckInRow {
  day: string; // YYYY-MM-DD
  data: { sleep?: string; sleepHours?: number; medication?: string; stress?: string; illness?: boolean };
}

export interface SummaryRow {
  id: string;
  source: 'simulated' | 'local_model';
  model: string | null;
  body: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  created_by: string | null;
}
