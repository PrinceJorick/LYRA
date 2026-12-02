// Demo accounts for showing LYRA: a patient (phone app), a caregiver and a verified clinician (dashboard), with the
// app's own sample dataset (src/data/sampleData.ts, Nov 26 – Dec 3, 2026). Every record is labelled as demo:
// events have origin 'simulated_alert' and the patient is "Demo Patient (sample data)". Re-running resets the demo.
//
//   TZ=Asia/Manila SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… DEMO_PASSWORD=… \
//     bun supabase/seed/demo.ts
//
// The service-role key is used only to create/reset the three accounts and to mark the clinician as verified.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sampleCheckIns, sampleEvents } from '../../src/data/sampleData';

const { SUPABASE_URL: URL_, SUPABASE_PUBLISHABLE_KEY: PUB, SUPABASE_SERVICE_ROLE_KEY: SECRET, DEMO_PASSWORD: PASSWORD } = process.env;
if (!URL_ || !PUB || !SECRET || !PASSWORD) throw new Error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY, DEMO_PASSWORD');

const ACCOUNTS = {
  patient: { email: 'demo.patient@example.com', role: 'patient', name: 'Demo Patient (sample data)' },
  caregiver: { email: 'demo.caregiver@example.com', role: 'caregiver', name: 'Demo Caregiver' },
  clinician: { email: 'demo.clinician@example.com', role: 'clinician', name: 'Dr. Demo Clinician' },
} as const;
type Key = keyof typeof ACCOUNTS;

const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });
const iso = (ms: number) => new Date(ms).toISOString();
const must = <T>(r: { data: T; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

// Reset: delete the old demo users (their patient record and everything under it goes with them).
const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
for (const u of list.users) if (Object.values(ACCOUNTS).some((a) => a.email === u.email)) await admin.auth.admin.deleteUser(u.id);

const users = {} as Record<Key, { id: string; c: SupabaseClient }>;
for (const [k, a] of Object.entries(ACCOUNTS) as [Key, (typeof ACCOUNTS)[Key]][]) {
  const created = must(await admin.auth.admin.createUser({
    email: a.email, password: PASSWORD, email_confirm: true, user_metadata: { role: a.role, display_name: a.name },
  }), `create ${k}`);
  const c = createClient(URL_, PUB, { auth: { persistSession: false } });
  must(await c.auth.signInWithPassword({ email: a.email, password: PASSWORD }), `sign in ${k}`);
  users[k] = { id: created.user!.id, c };
}
// Clinician verification is an administrator step; the seed does it directly.
must(await admin.from('profiles').update({ role: 'clinician' }).eq('id', users.clinician.id), 'verify clinician');

const P = users.patient.c;
const patient = must(await P.from('patients').insert({ owner_id: users.patient.id, display_name: ACCOUNTS.patient.name }).select('id').single(), 'patient');
for (const k of ['caregiver', 'clinician'] as const) {
  const inv = must(await P.from('care_team').insert({
    patient_id: patient.id, invited_email: ACCOUNTS[k].email, role: k, invited_by: users.patient.id,
  }).select('id').single(), `invite ${k}`);
  must(await users[k].c.rpc('accept_care_invite', { invite: inv.id }), `accept ${k}`);
}

const ids = new Map<string, string>();
for (const e of [...sampleEvents()].reverse()) {
  const id = crypto.randomUUID();
  ids.set(e.id, id);
  must(await P.rpc('sync_event', { e: {
    id, patient_id: patient.id, local_ref: e.id, occurred_at: iso(e.timestamp), recorded_at: iso(e.timestamp + 10_000),
    origin: 'simulated_alert', outcome: e.outcome === 'cancelled' ? 'cancelled' : 'caregiver_alert',
    pattern: e.pattern ?? null, duration_sec: e.durationSec ?? null,
    sensor_summary: e.sensorNote ? { note: e.sensorNote } : {}, review: e.review, client_updated_at: iso(e.timestamp),
  } }), `event ${e.id}`);
  // As if the phone had been online: uploaded seconds after recording (the seed runs days later).
  must(await admin.from('events').update({ synced_at: iso(e.timestamp + 14_000) }).eq('id', id), `synced_at ${e.id}`);
  if (e.observation) {
    const { reporter, complete, ...data } = e.observation;
    must(await P.from('observations').insert({
      id: crypto.randomUUID(), event_id: id, patient_id: patient.id, author_id: users.patient.id, reporter, complete, data,
      client_updated_at: iso(e.observation.recordedAt),
    }), `observation ${e.id}`);
  }
}

// Care-team activity on the older events; the newest stays open so the dashboard shows a live-looking alert.
const C = users.caregiver.c;
const ack = async (ref: string, next: 'acknowledged' | 'resolved', note?: string) =>
  must(await C.rpc('set_event_status', { event: ids.get(ref), next, note: note ?? null }), `${next} ${ref}`);
await ack('EVT-20261127-001', 'acknowledged', 'Sample note: stayed with them until they were fully awake.');
await ack('EVT-20261127-001', 'resolved');
await ack('EVT-20261128-001', 'acknowledged', 'Sample note: called, they were tired but fine.');
await ack('EVT-20261128-001', 'resolved');
await ack('EVT-20261201-001', 'acknowledged');
must(await users.clinician.c.from('notes').insert({
  patient_id: patient.id, event_id: ids.get('EVT-20261127-001'), author_id: users.clinician.id, author_role: '',
  body: 'Sample clinician note: reviewed the witness account and the sensor record at the clinic visit on Nov 30.',
}), 'clinician note');

for (const c of sampleCheckIns()) {
  const { date, sample: _s, ...data } = c;
  must(await P.from('check_ins').insert({
    patient_id: patient.id, day: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, data,
    client_updated_at: iso(Date.now()),
  }), `check-in ${date}`);
}
must(await P.from('devices').insert({
  patient_id: patient.id, hardware_id: 'LYRA-DEMO0001', name: 'LYRA Pod (demo)', firmware: '0.2.0', connection: 'disconnected',
  battery_percent: null, last_seen_at: iso(Date.now() - 3600_000), phone_last_sync_at: iso(Date.now() - 3600_000),
}), 'device');

console.log(`Demo ready. Patient record ${patient.id}. Accounts: ${Object.values(ACCOUNTS).map((a) => a.email).join(', ')}`);
process.exit(0);
