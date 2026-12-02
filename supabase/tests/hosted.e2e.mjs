// Hosted end-to-end check against a real LYRA Supabase project: auth, RLS, RPCs, private Realtime delivery.
//   SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node supabase/tests/hosted.e2e.mjs
// The service-role key is used ONLY to create and delete three confirmed throwaway users; every check runs as those
// users with the publishable key. Never commit the service-role key.
import { createClient } from '@supabase/supabase-js';

const SB_URL = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !PUB || !SECRET) {
  console.error('Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(2);
}
const admin = createClient(SB_URL, SECRET, { auth: { persistSession: false } });
const pw = () => `T${Math.random().toString(36).slice(2)}!${Date.now()}`;
const results = [];
const check = (ok, what) => { results.push(`${ok ? 'PASS' : 'FAIL'} ${what}`); };

const users = {};
async function mk(key, role) {
  const email = `lyra-e2e-${key}-${Date.now()}@example.com`;
  const password = pw();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { role, display_name: `E2E ${key}` } });
  if (error) throw error;
  const c = createClient(SB_URL, PUB, { auth: { persistSession: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  users[key] = { id: data.user.id, email, c };
}

function listen(c, topic, sink) {
  return new Promise(async (resolve) => {
    await c.realtime.setAuth();
    const ch = c.channel(topic, { config: { private: true } })
      .on('broadcast', { event: '*' }, (m) => sink.push({ at: Date.now(), event: m.event, payload: m.payload }))
      .subscribe((status) => { if (status !== 'CLOSED') resolve({ ch, status }); });
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  await mk('patient', 'patient');
  await mk('caregiver', 'caregiver');
  await mk('stranger', 'caregiver');
  const P = users.patient.c, C = users.caregiver.c, S = users.stranger.c;

  const { data: prof } = await P.from('profiles').select('role').single();
  check(prof?.role === 'patient', 'sign-up trigger made a patient profile');
  const { data: pat, error: pe } = await P.from('patients').insert({ owner_id: users.patient.id, display_name: 'E2E Patient' }).select('id').single();
  check(!pe && pat?.id, `patient record created ${pe?.message ?? ''}`);
  const topic = `patient:${pat.id}`;

  // Stranger tries to join the private topic: must not get access.
  const strangerMsgs = [];
  const st = await listen(S, topic, strangerMsgs);
  check(st.status !== 'SUBSCRIBED', `stranger cannot join the private topic (status ${st.status})`);

  // Invite + accept.
  const { data: inv } = await P.from('care_team').insert({ patient_id: pat.id, invited_email: users.caregiver.email, role: 'caregiver', invited_by: users.patient.id }).select('id').single();
  const acc = await C.rpc('accept_care_invite', { invite: inv.id });
  check(!acc.error, `caregiver accepted ${acc.error?.message ?? ''}`);

  const cgMsgs = [], patMsgs = [];
  const ct = await listen(C, topic, cgMsgs);
  check(ct.status === 'SUBSCRIBED', `caregiver joined private topic (status ${ct.status})`);
  const pt = await listen(P, topic, patMsgs);
  check(pt.status === 'SUBSCRIBED', `patient joined private topic (status ${pt.status})`);
  await wait(1500);

  const eid = crypto.randomUUID();
  const ev = { id: eid, patient_id: pat.id, local_ref: 'EVT-E2E-001', occurred_at: new Date().toISOString(), recorded_at: new Date().toISOString(),
    origin: 'simulated_alert', outcome: 'notification_simulated', review: 'needs_review', client_updated_at: new Date().toISOString(), sensor_summary: {} };
  const t0 = Date.now();
  const s1 = await P.rpc('sync_event', { e: ev });
  const s2 = await P.rpc('sync_event', { e: ev });
  check(!s1.error && !s2.error, `sync_event twice ${s1.error?.message ?? ''}`);
  const { count } = await C.from('events').select('id', { count: 'exact', head: true }).eq('id', eid);
  check(count === 1, `idempotent: one row after two uploads (count ${count})`);
  for (let i = 0; i < 40 && !cgMsgs.some((m) => m.event === 'events:insert'); i++) await wait(250);
  const got = cgMsgs.find((m) => m.event === 'events:insert');
  check(!!got, `caregiver received events:insert via Realtime${got ? ` in ${got.at - t0} ms` : ''}`);
  check(got && Object.keys(got.payload).sort().join() === 'event_id,id,op,status,table', 'payload has ids only');
  check(strangerMsgs.length === 0, 'stranger received nothing');
  const { data: sEv } = await S.from('events').select('id');
  check((sEv ?? []).length === 0, 'stranger reads no events (RLS)');

  const t1 = Date.now();
  const ack = await C.rpc('set_event_status', { event: eid, next: 'acknowledged', note: 'E2E: on my way' });
  check(!ack.error, `caregiver acknowledged ${ack.error?.message ?? ''}`);
  for (let i = 0; i < 40 && !patMsgs.some((m) => m.event === 'events:update'); i++) await wait(250);
  const up = patMsgs.find((m) => m.event === 'events:update');
  check(!!up && up.payload.status === 'acknowledged', `patient received events:update (acknowledged)${up ? ` in ${up.at - t1} ms` : ''}`);
  const { data: acts } = await P.from('event_activity').select('kind').eq('event_id', eid);
  check(acts?.length === 1 && acts[0].kind === 'acknowledged', 'one acknowledgment in history');

  const direct = await C.from('events').update({ status: 'resolved' }).eq('id', eid);
  check(!!direct.error, `direct status write refused (${direct.error?.code ?? 'no error'})`);

  await P.from('care_team').update({ status: 'revoked', revoked_at: new Date().toISOString() }).eq('id', inv.id);
  const { data: after } = await C.from('events').select('id');
  check((after ?? []).length === 0, 'revoked caregiver reads nothing');
  const anon = createClient(SB_URL, PUB, { auth: { persistSession: false } });
  const an = await anon.from('patients').select('id');
  check(!!an.error || (an.data ?? []).length === 0, `anon reads nothing (${an.error?.code ?? an.data?.length})`);

  for (const u of [P, C, S]) await u.removeAllChannels();
} catch (e) {
  results.push(`ERROR ${e.message ?? e}`);
} finally {
  for (const u of Object.values(users)) await admin.auth.admin.deleteUser(u.id).catch(() => undefined);
  console.log(results.join('\n'));
  process.exit(results.every((r) => r.startsWith('PASS')) ? 0 : 1);
}
