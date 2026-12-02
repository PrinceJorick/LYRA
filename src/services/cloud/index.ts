import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { DailyCheckIn, EventCloudState, Observation, PossibleEvent } from '../../types';
import { KEYS, loadJson, saveJson } from '../storage';
import { supabase } from './client';

/**
 * LYRA Cloud sync (docs/SYNC.md). Offline first: every record is saved on the phone first and queued here (the
 * outbox, stored on the phone). The queue uploads in order when there is a session and a connection, and retries
 * with backoff. Uploads are idempotent (ids made on the phone), so a retry after a lost reply never duplicates.
 * Nothing is ever dropped because an upload failed: failed items stay queued and visible.
 *
 * Downstream, the patient's private Realtime channel says when an event changed (e.g. a caregiver acknowledged it);
 * the app then refetches it. Realtime only signals; the database is the record.
 */

export type CloudState = 'not_configured' | 'signed_out' | 'not_patient' | 'offline' | 'syncing' | 'synced' | 'error';
export type ChannelState = 'off' | 'connecting' | 'live' | 'reconnecting';

type OpKind = 'event' | 'observation' | 'checkIn' | 'activity' | 'device';
interface Op {
  key: string; // one pending op per record: a newer change replaces the queued one
  kind: OpKind;
  payload: Record<string, unknown>;
  queuedAt: number;
  attempts: number;
  error?: string; // last failure; a 'rejected' op is kept but no longer retried automatically
  rejected?: boolean;
}

export interface CareMember {
  id: string;
  invited_email: string;
  role: 'caregiver' | 'clinician';
  status: 'pending' | 'active' | 'revoked';
  created_at: string;
}

export interface CloudSnapshot {
  state: CloudState;
  channel: ChannelState;
  email: string | null;
  displayName: string | null;
  patientId: string | null;
  pending: number;
  rejected: number;
  lastSyncAt: number | null;
  error: string | null;
  events: Record<string, EventCloudState>; // by event uuid
  /** Upload demo-pod alerts too (labelled as demo on the dashboard), to test the pipeline without hardware. */
  syncDemoEvents: boolean;
}

const RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000];
const DEMO_EMAILS = ['demo.patient@example.com', 'demo.caregiver@example.com', 'demo.clinician@example.com'];

let outbox: Op[] = [];
let snap: CloudSnapshot = {
  state: supabase ? 'signed_out' : 'not_configured', channel: 'off', email: null, displayName: null, patientId: null,
  pending: 0, rejected: 0, lastSyncAt: null, error: null, events: {}, syncDemoEvents: false,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<CloudSnapshot>) => {
  snap = { ...snap, ...patch, pending: outbox.filter((o) => !o.rejected).length, rejected: outbox.filter((o) => o.rejected).length };
  listeners.forEach((l) => l());
};
const persist = () => {
  void saveJson(KEYS.outbox, outbox);
  void saveJson(KEYS.cloudState, { patientId: snap.patientId, lastSyncAt: snap.lastSyncAt, events: snap.events, syncDemoEvents: snap.syncDemoEvents });
};

const iso = (ms: number) => new Date(ms).toISOString();
const ms = (s: string | null | undefined) => (s ? Date.parse(s) : undefined);
// SQL / RLS / validation errors will fail the same way again; anything else (network, timeout, 5xx) is retried.
const permanent = (e: { code?: string } | null) => !!e?.code && /^(22|23|42|P0)/.test(e.code);

let session: Session | null = null;
let channel: RealtimeChannel | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let flushing = false;
let loaded: Promise<void> | null = null;

function setEvent(uuid: string, patch: Partial<EventCloudState>) {
  set({ events: { ...snap.events, [uuid]: { ...(snap.events[uuid] ?? { sync: 'pending' }), ...patch } } });
}

function enqueue(op: Omit<Op, 'queuedAt' | 'attempts'>) {
  const i = outbox.findIndex((o) => o.key === op.key);
  const next: Op = { ...op, queuedAt: Date.now(), attempts: 0 };
  if (i >= 0) outbox[i] = next; // keep the original position so parents still upload before children
  else outbox.push(next);
  set({});
  persist();
  void flush();
}

async function send(op: Op): Promise<{ error: { code?: string; message: string } | null }> {
  const db = supabase!;
  const p = { ...op.payload, patient_id: snap.patientId };
  switch (op.kind) {
    case 'event': {
      const { data, error } = await db.rpc('sync_event', { e: p });
      if (!error && data) applyRemoteEvent(data as RemoteEvent);
      return { error };
    }
    case 'observation':
      return db.from('observations').upsert({ ...p, author_id: session!.user.id });
    case 'checkIn':
      return db.from('check_ins').upsert(p);
    case 'activity':
      return db.from('event_activity').upsert({ ...p, actor_id: session!.user.id }, { ignoreDuplicates: true });
    case 'device':
      return db.from('devices').upsert(p, { onConflict: 'patient_id,hardware_id' });
  }
}

async function flush(): Promise<void> {
  if (flushing || !supabase || !session || !snap.patientId) return;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  flushing = true;
  try {
    const queue = outbox.filter((o) => !o.rejected);
    if (queue.length) set({ state: 'syncing' });
    for (const op of queue) {
      let error: { code?: string; message: string } | null;
      try {
        ({ error } = await send(op));
      } catch (e) {
        error = { message: e instanceof Error ? e.message : 'Network error' };
      }
      if (!error) {
        outbox = outbox.filter((o) => o !== op);
        if (op.kind === 'event') setEvent(String(op.payload.id), { sync: 'synced', error: undefined });
        failures = 0;
        persist();
        continue;
      }
      op.attempts += 1;
      op.error = error.message;
      if (permanent(error)) {
        op.rejected = true; // kept on the phone and shown; Retry in Settings → LYRA Cloud sends it again
        if (op.kind === 'event') setEvent(String(op.payload.id), { sync: 'failed', error: error.message });
        persist();
        continue;
      }
      // Offline or server unreachable: stop here (order matters) and try again later.
      persist();
      const wait = RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)];
      retryTimer = setTimeout(() => void flush(), wait);
      set({ state: 'offline', error: `Not connected to LYRA Cloud. Retrying in ${Math.round(wait / 1000)} s.` });
      return;
    }
    set({ state: snap.rejected ? 'error' : 'synced', lastSyncAt: Date.now(), error: snap.rejected ? 'Some records were refused by LYRA Cloud.' : null });
    persist();
  } finally {
    flushing = false;
  }
}

interface RemoteEvent {
  id: string; status: EventCloudState['status']; synced_at: string; acknowledged_at: string | null;
  acknowledged_by: string | null; resolved_at: string | null;
}
const names = new Map<string, string>();

function applyRemoteEvent(r: RemoteEvent) {
  setEvent(r.id, {
    sync: 'synced', syncedAt: ms(r.synced_at), status: r.status, acknowledgedAt: ms(r.acknowledged_at),
    acknowledgedBy: r.acknowledged_by ? names.get(r.acknowledged_by) ?? 'A care team member' : undefined,
    resolvedAt: ms(r.resolved_at),
  });
}

/** Refetches status for the given events (or all synced ones) after a broadcast or a reconnect. */
async function pull(ids?: string[]) {
  if (!supabase || !session || !snap.patientId) return;
  let q = supabase.from('events').select('id,status,synced_at,acknowledged_at,acknowledged_by,resolved_at').eq('patient_id', snap.patientId);
  if (ids) q = q.in('id', ids);
  const { data, error } = await q;
  if (error || !data) return;
  const who = [...new Set(data.map((r) => r.acknowledged_by).filter((x): x is string => !!x && !names.has(x)))];
  if (who.length) {
    const { data: people } = await supabase.from('profiles').select('id,display_name,email').in('id', who);
    for (const p of people ?? []) names.set(p.id, p.display_name || p.email);
  }
  for (const r of data as RemoteEvent[]) if (snap.events[r.id] || !ids) applyRemoteEvent(r);
  persist();
}

async function subscribe() {
  if (!supabase || !snap.patientId || channel) return;
  set({ channel: 'connecting' });
  await supabase.realtime.setAuth(); // private channel: Realtime checks this user's access (RLS on realtime.messages)
  channel = supabase
    .channel(`patient:${snap.patientId}`, { config: { private: true } })
    .on('broadcast', { event: 'events:update' }, ({ payload }) => void pull([String(payload.id)]))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        set({ channel: 'live' });
        void pull(); // catch up on anything missed while disconnected
        void flush();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') set({ channel: 'reconnecting' });
      else if (status === 'CLOSED') set({ channel: 'off' });
    });
}

async function unsubscribe() {
  if (channel && supabase) await supabase.removeChannel(channel);
  channel = null;
  set({ channel: 'off' });
}

/** After sign-in: load the profile, make sure a patient record exists (patient accounts only), start syncing. */
async function attach(s: Session | null) {
  session = s;
  if (!supabase) return;
  if (!s) {
    await unsubscribe();
    set({ state: 'signed_out', email: null, displayName: null });
    return;
  }
  const { data: profile, error } = await supabase.from('profiles').select('role,display_name,email').eq('id', s.user.id).single();
  if (error || !profile) {
    set({ state: 'offline', email: s.user.email ?? null, error: 'Could not load your LYRA Cloud profile. Retrying.' });
    retryTimer = setTimeout(() => void attach(session), 15_000);
    return;
  }
  set({ email: profile.email, displayName: profile.display_name });
  if (profile.role !== 'patient') {
    set({ state: 'not_patient', error: 'This is a caregiver or clinician account. The phone app uploads a patient\'s records; use the LYRA dashboard on the web.' });
    return;
  }
  let { data: patient } = await supabase.from('patients').select('id').eq('owner_id', s.user.id).maybeSingle();
  if (!patient) {
    ({ data: patient } = await supabase.from('patients')
      .insert({ owner_id: s.user.id, display_name: profile.display_name || 'LYRA patient' }).select('id').single());
  }
  if (!patient) {
    set({ state: 'error', error: 'Could not create your patient record in LYRA Cloud.' });
    return;
  }
  set({ patientId: patient.id, error: null });
  persist();
  await subscribe();
  await flush();
}

const eventPayload = (e: PossibleEvent, changedAt: number) => ({
  id: e.uuid, local_ref: e.id, occurred_at: iso(e.timestamp), recorded_at: iso(e.timestamp), origin: e.origin,
  outcome: e.outcome, pattern: e.pattern ?? null, duration_sec: e.durationSec ?? null, sensor_summary: {},
  review: e.review, client_updated_at: iso(changedAt),
});

export const cloud = {
  configured: !!supabase,
  get: () => snap,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },

  /** Once at app start: restore the queue and the session. Safe to call again. */
  load(): Promise<void> {
    loaded ??= (async () => {
      const [ops, saved] = await Promise.all([
        loadJson<Op[]>(KEYS.outbox),
        loadJson<Pick<CloudSnapshot, 'patientId' | 'lastSyncAt' | 'events' | 'syncDemoEvents'>>(KEYS.cloudState),
      ]);
      if (Array.isArray(ops)) outbox = ops.filter((o) => o && typeof o.key === 'string');
      if (saved) set({ patientId: saved.patientId ?? null, lastSyncAt: saved.lastSyncAt ?? null, events: saved.events ?? {}, syncDemoEvents: !!saved.syncDemoEvents });
      else set({});
      if (!supabase) return;
      supabase.auth.onAuthStateChange((event, s) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') void attach(s);
        else session = s; // token refresh
      });
      AppState.addEventListener('change', (st) => {
        if (st === 'active') {
          void flush();
          void pull();
        }
      });
    })();
    return loaded;
  },

  async signIn(email: string, password: string): Promise<string | null> {
    if (!supabase) return 'LYRA Cloud is not configured in this build.';
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return error ? error.message : null;
  },

  /** Emails a reset link; the link opens the Care Dashboard, where the new password is set. */
  async resetPassword(email: string): Promise<string | null> {
    if (!supabase) return 'LYRA Cloud is not configured in this build.';
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: 'https://lyra-care.vercel.app/' });
    return error ? error.message : null;
  },

  /** Patient account (the phone app is the patient's). Returns a message for the person, or null when signed in. */
  async signUp(email: string, password: string, displayName: string): Promise<string | null> {
    if (!supabase) return 'LYRA Cloud is not configured in this build.';
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password, options: { data: { role: 'patient', display_name: displayName.trim() } },
    });
    if (error) return error.message;
    return data.session ? null : 'Check your email to confirm the account, then sign in.';
  },

  /**
   * Permanently deletes this LYRA Cloud account. For a patient account that removes the patient record and
   * everything uploaded under it; care-team access ends. Records on this phone stay; the upload queue is cleared so
   * nothing is re-uploaded to another account.
   */
  async deleteAccount(): Promise<string | null> {
    if (!supabase || !session) return 'Not signed in.';
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return error.message;
    outbox = [];
    set({ patientId: null, events: {}, lastSyncAt: null, error: null });
    persist();
    await unsubscribe();
    await supabase.auth.signOut({ scope: 'local' });
    return null;
  },

  /** Demo accounts only: resets the demo patient's LYRA Cloud record to the fixed sample history. */
  isDemo: () => DEMO_EMAILS.includes((snap.email ?? '').toLowerCase()),
  async resetDemo(): Promise<string | null> {
    outbox = outbox.filter((o) => o.kind === 'device' || o.kind === 'checkIn');
    set({ events: {} });
    persist();
    if (!supabase || !session || !cloud.isDemo()) return null;
    const { error } = await supabase.rpc('reset_demo_data');
    return error?.message ?? null;
  },

  /** Records still queued stay on this phone and upload after the next sign-in. */
  async signOut() {
    await unsubscribe();
    await supabase?.auth.signOut();
  },

  /** A new or changed alert-flow event. Bundled samples (no uuid) never sync; demo alerts only when switched on. */
  queueEvent(e: PossibleEvent) {
    if (!e.uuid || e.origin === 'demo_sample') return;
    if (e.origin === 'simulated_alert' && !snap.syncDemoEvents) return;
    if (!snap.events[e.uuid]) setEvent(e.uuid, { sync: 'pending' });
    enqueue({ key: `event:${e.uuid}`, kind: 'event', payload: eventPayload(e, Date.now()) });
  },

  queueObservation(e: PossibleEvent, o: Observation) {
    if (!e.uuid || !snap.events[e.uuid]) return; // only for events that are (being) synced
    const { reporter, complete, ...data } = o;
    enqueue({
      key: `observation:${e.uuid}`, kind: 'observation',
      payload: { id: e.uuid, event_id: e.uuid, reporter, complete, data, client_updated_at: iso(Date.now()) },
    });
  },

  queueCheckIn(c: DailyCheckIn) {
    if (c.sample) return;
    const day = `${c.date.slice(0, 4)}-${c.date.slice(4, 6)}-${c.date.slice(6, 8)}`;
    const { date: _d, sample: _s, ...data } = c;
    enqueue({ key: `checkIn:${day}`, kind: 'checkIn', payload: { day, data, client_updated_at: iso(Date.now()) } });
  },

  /** Delivery history (SIM SMS, composer, local notification). Recorded only for what really happened. */
  logActivity(eventUuid: string | undefined, id: string, kind: string, detail: Record<string, unknown> = {}) {
    if (!eventUuid || !snap.events[eventUuid]) return;
    enqueue({ key: `activity:${id}`, kind: 'activity', payload: { id, event_id: eventUuid, kind, detail, at: iso(Date.now()) } });
  },

  reportDevice(d: { hardwareId: string; name: string; firmware: string | null; connection: string; batteryPercent: number | null }) {
    if (snap.state === 'not_configured' || snap.state === 'signed_out' || snap.state === 'not_patient') return;
    const now = iso(Date.now());
    enqueue({
      key: `device:${d.hardwareId}`, kind: 'device',
      payload: { hardware_id: d.hardwareId, name: d.name, firmware: d.firmware, connection: d.connection,
        battery_percent: d.batteryPercent, last_seen_at: now, phone_last_sync_at: now },
    });
  },

  /** True once the event is stored in LYRA Cloud, false if that has not happened within `timeoutMs`. */
  waitForSync(uuid: string, timeoutMs: number): Promise<boolean> {
    if (snap.events[uuid]?.sync === 'synced') return Promise.resolve(true);
    if (!session || !snap.patientId) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (v: boolean) => {
        clearTimeout(t);
        off();
        resolve(v);
      };
      const t = setTimeout(() => done(false), timeoutMs);
      const off = cloud.subscribe(() => {
        const s = snap.events[uuid]?.sync;
        if (s === 'synced') done(true);
        else if (s === 'failed') done(false);
      });
    });
  },

  /** Sends refused records again (e.g. after an app update fixed them). */
  retryRejected() {
    outbox = outbox.map((o) => ({ ...o, rejected: false }));
    persist();
    void flush();
  },

  syncNow: () => flush(),

  setSyncDemoEvents(v: boolean) {
    set({ syncDemoEvents: v });
    persist();
  },

  async careTeam(): Promise<CareMember[]> {
    if (!supabase || !snap.patientId) return [];
    const { data } = await supabase.from('care_team').select('id,invited_email,role,status,created_at')
      .eq('patient_id', snap.patientId).order('created_at');
    return (data ?? []) as CareMember[];
  },

  async invite(email: string, role: CareMember['role']): Promise<string | null> {
    if (!supabase || !session || !snap.patientId) return 'Sign in to LYRA Cloud first.';
    const { error } = await supabase.from('care_team').insert({
      patient_id: snap.patientId, invited_email: email.trim().toLowerCase(), role, invited_by: session.user.id,
    });
    return error ? (error.code === '23505' ? 'That address is already on your care team.' : error.message) : null;
  },

  async revoke(id: string): Promise<string | null> {
    if (!supabase) return 'LYRA Cloud is not configured.';
    const { error } = await supabase.from('care_team').update({ status: 'revoked', revoked_at: new Date().toISOString() }).eq('id', id);
    return error?.message ?? null;
  },
};

export const useCloud = (): CloudSnapshot => useSyncExternalStore(cloud.subscribe, cloud.get, cloud.get);

export const CLOUD_STATE_LABEL: Record<CloudState, string> = {
  not_configured: 'Not set up in this build',
  signed_out: 'Signed out',
  not_patient: 'Not a patient account',
  offline: 'Offline, records queued',
  syncing: 'Syncing',
  synced: 'Up to date',
  error: 'Some records were refused',
};
