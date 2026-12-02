import { supabase } from './supabase';
import type {
  ActivityRow, CareRow, CheckInRow, DeviceRow, EventRow, EventStatus, NoteRow, ObservationRow, Patient, Profile, SummaryRow,
} from './types';

/** Every read goes through RLS: a query returns only rows this account is allowed to see. */
const db = () => {
  if (!supabase) throw new Error('LYRA Cloud is not configured (VITE_SUPABASE_URL).');
  return supabase;
};

async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data as T;
}

export const api = {
  myProfile: (uid: string) => rows<Profile>(db().from('profiles').select('*').eq('id', uid).single()),
  /** Names of people on shared care teams (for "acknowledged by", note authors). */
  profiles: (ids: string[]) =>
    ids.length ? rows<Pick<Profile, 'id' | 'display_name' | 'email' | 'role'>[]>(db().from('profiles').select('id,display_name,email,role').in('id', ids)) : Promise.resolve([]),
  patients: () => rows<Patient[]>(db().from('patients').select('id,owner_id,display_name').order('display_name')),
  /** Pending invitations addressed to this account's email (not the ones a patient sent). */
  invitations: async () => {
    const { data } = await db().auth.getUser();
    return rows<CareRow[]>(db().from('care_team').select('*').eq('status', 'pending').eq('invited_email', data.user?.email ?? ''));
  },
  acceptInvite: (id: string) => rows(db().rpc('accept_care_invite', { invite: id })),

  events: (pid: string, sinceIso?: string) => {
    let q = db().from('events').select('*').eq('patient_id', pid).order('occurred_at', { ascending: false }).limit(500);
    if (sinceIso) q = q.gte('occurred_at', sinceIso);
    return rows<EventRow[]>(q);
  },
  /** Open alerts across all the account's patients, for the overview. */
  openEvents: () => rows<Pick<EventRow, 'id' | 'patient_id' | 'occurred_at' | 'status' | 'origin' | 'outcome' | 'synced_at' | 'recorded_at'>[]>(
    db().from('events').select('id,patient_id,occurred_at,status,origin,outcome,synced_at,recorded_at').eq('status', 'recorded').order('occurred_at', { ascending: false })),
  /** All events this account may see, newest first (Alerts page). */
  allEvents: () => rows<EventRow[]>(db().from('events').select('*').order('occurred_at', { ascending: false }).limit(300)),
  /** Newest event time per patient. */
  lastEvents: async () => {
    const r = await rows<{ patient_id: string; occurred_at: string }[]>(db().from('events').select('patient_id,occurred_at').order('occurred_at', { ascending: false }).limit(500));
    const out: Record<string, string> = {};
    for (const e of r) out[e.patient_id] ??= e.occurred_at;
    return out;
  },
  updateName: (uid: string, name: string) => rows(db().from('profiles').update({ display_name: name.trim() }).eq('id', uid)),
  deleteMyAccount: () => rows(db().rpc('delete_my_account')),
  /** Demo accounts only (enforced in the database): back to the fixed sample history. */
  resetDemo: () => rows(db().rpc('reset_demo_data')),
  observations: (pid: string) => rows<ObservationRow[]>(db().from('observations').select('*').eq('patient_id', pid)),
  notes: (pid: string) => rows<NoteRow[]>(db().from('notes').select('*').eq('patient_id', pid).order('created_at', { ascending: false })),
  activity: (pid: string) => rows<ActivityRow[]>(db().from('event_activity').select('*').eq('patient_id', pid).order('at', { ascending: false }).limit(200)),
  devices: (pid?: string) => {
    const q = db().from('devices').select('*, patient_id');
    return rows<(DeviceRow & { patient_id: string })[]>(pid ? q.eq('patient_id', pid) : q);
  },
  checkIns: (pid: string) => rows<CheckInRow[]>(db().from('check_ins').select('day,data').eq('patient_id', pid)),
  careTeam: (pid: string) => rows<CareRow[]>(db().from('care_team').select('*').eq('patient_id', pid).order('created_at')),
  summaries: (pid: string) => rows<SummaryRow[]>(db().from('ai_summaries').select('*').eq('patient_id', pid).order('created_at', { ascending: false }).limit(10)),

  setStatus: (eventId: string, next: EventStatus, note?: string) =>
    rows<EventRow>(db().rpc('set_event_status', { event: eventId, next, note: note?.trim() || null })),
  addNote: (pid: string, uid: string, body: string, eventId?: string) =>
    rows(db().from('notes').insert({ patient_id: pid, author_id: uid, author_role: '', body: body.trim(), event_id: eventId ?? null })),
  invite: (pid: string, uid: string, email: string, role: CareRow['role']) =>
    rows(db().from('care_team').insert({ patient_id: pid, invited_email: email.trim().toLowerCase(), role, invited_by: uid })),
  revoke: (id: string) => rows(db().from('care_team').update({ status: 'revoked', revoked_at: new Date().toISOString() }).eq('id', id)),
  saveSummary: (pid: string, uid: string, body: string, from: string, to: string) =>
    rows(db().from('ai_summaries').insert({ patient_id: pid, created_by: uid, source: 'simulated', body, period_start: from, period_end: to })),

  // Administration (RLS + admin_set_role check the caller is an administrator).
  allProfiles: () => rows<Profile[]>(db().from('profiles').select('*').order('created_at', { ascending: false })),
  setRole: (uid: string, role: Profile['role']) => rows(db().rpc('admin_set_role', { target: uid, new_role: role })),
  organizations: () => rows<{ id: string; name: string; kind: string }[]>(db().from('organizations').select('*').order('name')),
  addOrganization: (name: string, kind: string) => rows(db().from('organizations').insert({ name, kind })),
};
