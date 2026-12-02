// Self-check for the LYRA Cloud outbox with a fake Supabase client: offline queueing, retry when the connection
// returns, idempotent uploads, ordering, refused records kept (never dropped), demo/sample filtering, waitForSync.
// Run: bun src/services/cloud/cloud.check.ts
// @ts-ignore bun-only module, not part of the app's type environment
import { mock } from 'bun:test';
import type { PossibleEvent } from '../../types';

let online = false;
let refuse = false;
const server = { events: new Map<string, Record<string, unknown>>(), observations: [] as string[], calls: [] as string[] };
let authCb: ((ev: string, s: unknown) => void) | null = null;
const session = { user: { id: 'user-1', email: 'pat@lyra.test' } };

const offlineErr = { message: 'Network request failed' };
function table(name: string) {
  let op = 'select';
  let payload: Record<string, unknown> = {};
  const b = {
    select: () => b, eq: () => b, in: () => b, order: () => b,
    insert: (p: Record<string, unknown>) => ((op = 'insert'), (payload = p), b),
    upsert: (p: Record<string, unknown>) => ((op = 'upsert'), (payload = p), b),
    update: () => ((op = 'update'), b),
    single: () => b, maybeSingle: () => b,
    then(res: (v: unknown) => void) {
      if (name === 'profiles') return res({ data: { role: 'patient', display_name: 'Pat', email: 'pat@lyra.test' }, error: null });
      if (name === 'patients') return res({ data: op === 'insert' ? { id: 'patient-1' } : null, error: null });
      if (!online) return res({ data: null, error: offlineErr });
      if (name === 'observations' && op === 'upsert') {
        server.calls.push(`observation:${payload.event_id}`);
        if (!server.events.has(String(payload.event_id))) return res({ data: null, error: { code: '23503', message: 'fk' } });
        server.observations.push(String(payload.id));
      }
      if (name === 'events') return res({ data: [...server.events.values()], error: null });
      return res({ data: null, error: null });
    },
  };
  return b;
}
const fakeClient = {
  auth: {
    onAuthStateChange: (cb: typeof authCb) => void (authCb = cb),
    signInWithPassword: async () => (authCb?.('SIGNED_IN', session), { error: null }),
  },
  from: table,
  rpc: async (_fn: string, { e }: { e: Record<string, unknown> }) => {
    server.calls.push(`event:${e.id}`);
    if (!online) return { data: null, error: offlineErr };
    if (refuse) return { data: null, error: { code: '42501', message: 'not the patient owner' } };
    const row = { id: e.id, status: 'recorded', synced_at: new Date().toISOString(), acknowledged_at: null, acknowledged_by: null, resolved_at: null };
    if (!server.events.has(String(e.id))) server.events.set(String(e.id), row);
    return { data: server.events.get(String(e.id)), error: null };
  },
  realtime: { setAuth: async () => undefined },
  channel: () => ({ on() { return this; }, subscribe(cb: (s: string) => void) { cb('SUBSCRIBED'); return this; } }),
  removeChannel: async () => undefined,
};

mock.module('react-native', () => ({ AppState: { addEventListener: () => undefined }, Platform: { OS: 'android' } }));
mock.module('./client', () => ({ supabase: fakeClient }));
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void, ms?: number) => realSetTimeout(f, Math.min(ms ?? 0, 40))) as typeof setTimeout;
const settle = (ms = 30) => new Promise((r) => realSetTimeout(r, ms));
const { cloud } = await import('./index');

const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(`FAILED: ${what} (snapshot ${JSON.stringify({ ...cloud.get(), events: undefined })})`);
};
const ev = (id: string, origin: PossibleEvent['origin'] = 'pod_hardware'): PossibleEvent => ({
  id, uuid: `uuid-${id}`, timestamp: Date.UTC(2026, 11, 2, 8), origin, outcome: 'caregiver_alert', review: 'needs_review',
  reportStatus: 'not_started', detectionSource: 'ml_model', signalSeed: 1,
});

await cloud.load();
await cloud.signIn('pat@lyra.test', 'password1');
await settle();
ok(cloud.get().patientId === 'patient-1', 'patient record created on first sign-in');

// Offline: recorded and queued, not synced.
cloud.queueEvent(ev('EVT-1'));
await settle(10);
ok(cloud.get().pending === 1 && cloud.get().state === 'offline', 'offline event stays queued');
ok(cloud.get().events['uuid-EVT-1'].sync === 'pending', 'event marked pending');
cloud.queueEvent({ ...ev('EVT-1'), review: 'reviewed' });
ok(cloud.get().pending === 1, 'a newer change replaces the queued one (one op per record)');
cloud.queueObservation(ev('EVT-1'), { reporter: 'self', complete: true, recordedAt: 0, startNote: '', durationApprox: '', activityBefore: '', firstChange: '', features: [], phases: '', recoveryTime: '', recovery: '', notes: '' });
ok(cloud.get().pending === 2, 'observation queued behind its event');

// Connection back: the retry timer uploads in order.
online = true;
await settle(150);
ok(cloud.get().pending === 0 && cloud.get().state === 'synced', 'queue drained after reconnect');
ok(server.calls.filter((c) => c.startsWith('observation')).length === 1 && server.observations.length === 1, 'observation uploaded after the event (FK satisfied)');
ok(cloud.get().events['uuid-EVT-1'].sync === 'synced', 'event marked synced');

// Idempotent: the same event again does not create a second row.
cloud.queueEvent(ev('EVT-1'));
await settle();
ok(server.events.size === 1, 'retried upload is idempotent');
ok(await cloud.waitForSync('uuid-EVT-1', 100), 'waitForSync true for a synced event');

// Refused by the server: kept, marked, not retried in a loop; retryRejected sends it again.
refuse = true;
cloud.queueEvent(ev('EVT-2'));
await settle();
ok(cloud.get().rejected === 1 && cloud.get().events['uuid-EVT-2'].sync === 'failed', 'refused record kept and flagged');
ok(!(await cloud.waitForSync('uuid-EVT-2', 50)), 'waitForSync false for a refused event');
refuse = false;
cloud.retryRejected();
await settle();
ok(cloud.get().rejected === 0 && server.events.has('uuid-EVT-2'), 'refused record uploaded on retry');

// Never uploaded: bundled samples; demo alerts unless switched on.
const before = server.calls.length;
cloud.queueEvent(ev('SAMPLE', 'demo_sample'));
cloud.queueEvent(ev('DEMO', 'simulated_alert'));
cloud.queueEvent({ ...ev('NOUUID'), uuid: undefined });
await settle();
ok(server.calls.length === before, 'samples, demo alerts (default) and events without a cloud id are not uploaded');
cloud.setSyncDemoEvents(true);
cloud.queueEvent(ev('DEMO', 'simulated_alert'));
await settle();
ok(server.events.has('uuid-DEMO'), 'demo alert uploaded when demo uploads are on');

// Offline timeout: waitForSync gives up so the alert fallback can start.
online = false;
cloud.queueEvent(ev('EVT-3'));
ok(!(await cloud.waitForSync('uuid-EVT-3', 60)), 'waitForSync false while offline (fallback starts)');
ok(cloud.get().pending >= 1, 'offline event still queued after the fallback started');

console.log('cloud.check: all checks passed');
process.exit(0);
