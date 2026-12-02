// RLS, RPC and Realtime-authorization tests for supabase/migrations, run in PGlite (in-process Postgres).
// `npm run test:db`. Supabase's auth/realtime schemas are stubbed (supabase-stubs.sql); everything else is the real
// migration. This proves the policies, not the hosted services: see docs/SUPABASE.md for the hosted checks.
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';

const dir = new URL('../', import.meta.url);
const db = new PGlite({ extensions: { citext } });

const U = {
  patient: '00000000-0000-4000-8000-000000000001',
  caregiver: '00000000-0000-4000-8000-000000000002',
  stranger: '00000000-0000-4000-8000-000000000003',
  clinician: '00000000-0000-4000-8000-000000000004',
  admin: '00000000-0000-4000-8000-000000000005',
};
const email = (k) => `${k}@lyra.test`;
const EVENT = '10000000-0000-4000-8000-000000000001';
let PATIENT;

/** Runs SQL as one signed-in user (role authenticated + JWT claims), or as anon. */
async function as(who, sql, params = []) {
  return db.transaction(async (tx) => {
    if (who === 'anon') await tx.exec(`set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);`);
    else {
      await tx.exec('set local role authenticated');
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U[who], email: email(who), role: 'authenticated' })]);
    }
    return (await tx.query(sql, params)).rows;
  });
}
const fails = (p, re) => assert.rejects(p, re);
const topicRows = (who, topic) => db.transaction(async (tx) => {
  await tx.exec('set local role authenticated');
  await tx.query(`select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)`,
    [JSON.stringify({ sub: U[who], email: email(who) }), topic]);
  return (await tx.query('select event, payload from realtime.messages')).rows;
});
const event = (patch = {}) => ({
  id: EVENT, patient_id: PATIENT, local_ref: 'EVT-20261202-001', occurred_at: '2026-12-02T08:00:00Z',
  recorded_at: '2026-12-02T08:00:10Z', origin: 'pod_hardware', outcome: 'caregiver_alert', review: 'needs_review',
  client_updated_at: '2026-12-02T08:00:10Z', sensor_summary: { peakMotionG: 2.4 }, ...patch,
});

before(async () => {
  await db.exec(readFileSync(new URL('tests/supabase-stubs.sql', dir), 'utf8'));
  for (const f of readdirSync(new URL('migrations/', dir)).sort())
    await db.exec(readFileSync(new URL(`migrations/${f}`, dir), 'utf8'));
  const roles = { patient: 'patient', caregiver: 'caregiver', stranger: 'caregiver', clinician: 'clinician', admin: 'admin' };
  for (const [k, role] of Object.entries(roles))
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [U[k], email(k), { role, display_name: k }]);
  await db.query(`update public.profiles set role = 'admin' where id = $1`, [U.admin]); // bootstrap, as in docs/SUPABASE.md
});

describe('accounts', () => {
  test('sign-up never self-grants clinician or admin', async () => {
    const rows = await db.query('select id, role, requested_role from public.profiles order by email');
    const byId = Object.fromEntries(rows.rows.map((r) => [r.id, r]));
    assert.equal(byId[U.patient].role, 'patient');
    assert.equal(byId[U.clinician].role, 'caregiver');
    assert.equal(byId[U.clinician].requested_role, 'clinician');
  });
  test('a user cannot change their own role', async () => {
    await fails(as('caregiver', `update public.profiles set role = 'admin' where id = $1`, [U.caregiver]), /permission denied/);
  });
  test('only a patient account creates a patient record, once', async () => {
    await fails(as('caregiver', 'insert into public.patients (owner_id, display_name) values ($1, $2)', [U.caregiver, 'x']), /row-level security/);
    [{ id: PATIENT }] = await as('patient', 'insert into public.patients (owner_id, display_name) values ($1, $2) returning id', [U.patient, 'Pat']);
    await fails(as('patient', 'insert into public.patients (owner_id, display_name) values ($1, $2)', [U.patient, 'again']), /duplicate key/);
  });
  test('anon sees nothing', async () => {
    await fails(as('anon', 'select * from public.patients'), /permission denied/);
  });
});

describe('events', () => {
  test('the phone uploads an event idempotently', async () => {
    await as('patient', 'select public.sync_event($1)', [event()]);
    await as('patient', 'select public.sync_event($1)', [event()]); // retry after a lost reply
    const rows = await as('patient', 'select id, status from public.events');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'recorded');
  });
  test('an older phone write never overwrites a newer one', async () => {
    await as('patient', 'select public.sync_event($1)', [event({ review: 'reviewed', client_updated_at: '2026-12-02T09:00:00Z' })]);
    await as('patient', 'select public.sync_event($1)', [event({ review: 'needs_review', client_updated_at: '2026-12-02T08:30:00Z' })]);
    const [row] = await as('patient', 'select review, occurred_at from public.events');
    assert.equal(row.review, 'reviewed');
  });
  test('detection fields are fixed at first upload', async () => {
    await as('patient', 'select public.sync_event($1)', [event({ occurred_at: '2020-01-01T00:00:00Z', client_updated_at: '2026-12-02T10:00:00Z' })]);
    const [row] = await as('patient', 'select occurred_at from public.events');
    assert.equal(new Date(row.occurred_at).toISOString(), '2026-12-02T08:00:00.000Z');
  });
  test('nobody writes events directly', async () => {
    await fails(as('patient', `update public.events set status = 'resolved'`), /permission denied/);
  });
  test('strangers and uninvited caregivers see no events', async () => {
    assert.equal((await as('stranger', 'select * from public.events')).length, 0);
    assert.equal((await as('caregiver', 'select * from public.events')).length, 0);
    await fails(as('caregiver', 'select public.sync_event($1)', [event()]), /not the patient owner/);
    await fails(as('stranger', 'select public.set_event_status($1, $2)', [EVENT, 'acknowledged']), /no access/);
  });
  test('an event id cannot be reused across patients', async () => {
    await fails(as('caregiver', 'select public.sync_event($1)', [event({ patient_id: '20000000-0000-4000-8000-000000000000' })]), /not the patient owner/);
  });
});

describe('care team', () => {
  let invite;
  test('the patient invites a caregiver by email', async () => {
    [{ id: invite }] = await as('patient',
      `insert into public.care_team (patient_id, invited_email, role, invited_by) values ($1, $2, 'caregiver', $3) returning id`,
      [PATIENT, email('caregiver'), U.patient]);
    assert.equal((await as('caregiver', 'select id from public.care_team')).length, 1);
    assert.equal((await as('stranger', 'select id from public.care_team')).length, 0);
  });
  test('only the invited account can accept', async () => {
    await fails(as('stranger', 'select public.accept_care_invite($1)', [invite]), /invitation not found/);
    await fails(as('patient', `update public.care_team set status = 'active' where id = $1`, [invite]), /row-level security/);
    await as('caregiver', 'select public.accept_care_invite($1)', [invite]);
    assert.equal((await as('caregiver', 'select id from public.events')).length, 1);
  });
  test('a caregiver acknowledges; status only moves forward', async () => {
    await as('caregiver', `select public.set_event_status($1, 'acknowledged', 'On my way')`, [EVENT]);
    await as('caregiver', `select public.set_event_status($1, 'acknowledged')`, [EVENT]); // repeat: no second activity row
    const [row] = await as('patient', 'select status, acknowledged_by from public.events');
    assert.equal(row.status, 'acknowledged');
    assert.equal(row.acknowledged_by, U.caregiver);
    const acts = await as('patient', 'select kind, actor_id from public.event_activity');
    assert.deepEqual(acts.map((a) => a.kind), ['acknowledged']);
    const notes = await as('patient', 'select body, author_role from public.notes');
    assert.deepEqual(notes, [{ body: 'On my way', author_role: 'caregiver' }]);
  });
  test('a later phone sync keeps the acknowledgment', async () => {
    const [{ sync_event: r }] = await as('patient', 'select public.sync_event($1)', [event({ client_updated_at: '2026-12-02T11:00:00Z' })]);
    assert.match(String(r), /acknowledged/);
  });
  test('caregivers cannot record delivery records or fake acknowledgments', async () => {
    await fails(as('caregiver', `insert into public.event_activity (event_id, patient_id, actor_id, kind) values ($1, $2, $3, 'acknowledged')`,
      [EVENT, PATIENT, U.caregiver]), /row-level security/);
  });
  test('notes are append-only', async () => {
    await fails(as('caregiver', `update public.notes set body = 'changed'`), /permission denied/);
  });
  test('a clinician invite needs a verified clinician account', async () => {
    const [{ id }] = await as('patient',
      `insert into public.care_team (patient_id, invited_email, role, invited_by) values ($1, $2, 'clinician', $3) returning id`,
      [PATIENT, email('clinician'), U.patient]);
    await fails(as('clinician', 'select public.accept_care_invite($1)', [id]), /verified clinician/);
    await fails(as('patient', `select public.admin_set_role($1, 'clinician')`, [U.clinician]), /administrators only/);
    await as('admin', `select public.admin_set_role($1, 'clinician')`, [U.clinician]);
    assert.equal((await as('admin', 'select * from public.events')).length, 0, 'admin role gives no patient access');
    await as('clinician', 'select public.accept_care_invite($1)', [id]);
    assert.equal((await as('clinician', 'select id from public.events')).length, 1);
    await fails(as('clinician', `select public.set_event_status($1, 'resolved')`, [EVENT]), /no access/);
    await as('clinician', `insert into public.notes (patient_id, event_id, author_id, author_role, body) values ($1, $2, $3, '', 'Reviewed at clinic')`,
      [PATIENT, EVENT, U.clinician]);
    const [n] = await as('patient', `select author_role from public.notes where body = 'Reviewed at clinic'`);
    assert.equal(n.author_role, 'clinician');
  });
  test('profiles are visible only to people sharing a patient', async () => {
    assert.equal((await as('caregiver', 'select id from public.profiles')).length, 3);
    assert.equal((await as('stranger', 'select id from public.profiles')).length, 1);
  });
  test('observations: author-only edits, last phone write wins', async () => {
    const obs = '30000000-0000-4000-8000-000000000001';
    const put = (who, at, notes) => as(who,
      `insert into public.observations (id, event_id, patient_id, author_id, reporter, data, client_updated_at)
       values ($1, $2, $3, $4, 'caregiver', $5, $6)
       on conflict (id) do update set data = excluded.data, client_updated_at = excluded.client_updated_at`,
      [obs, EVENT, PATIENT, U[who], { notes }, at]);
    await put('caregiver', '2026-12-02T12:00:00Z', 'new');
    await put('caregiver', '2026-12-02T11:00:00Z', 'old');
    const [o] = await as('patient', 'select data from public.observations');
    assert.equal(o.data.notes, 'new');
    await fails(put('clinician', '2026-12-02T13:00:00Z', 'x'), /row-level security/);
  });
  test('revoking access removes it immediately', async () => {
    await as('patient', `update public.care_team set status = 'revoked', revoked_at = now() where id = $1`, [invite]);
    assert.equal((await as('caregiver', 'select id from public.events')).length, 0);
    await fails(as('caregiver', `select public.set_event_status($1, 'resolved')`, [EVENT]), /no access/);
  });
});

describe('realtime', () => {
  test('broadcasts carry no health data', async () => {
    const [m] = (await db.query(`select payload from realtime.messages where event = 'events:insert'`)).rows;
    assert.deepEqual(Object.keys(m.payload).sort(), ['event_id', 'id', 'op', 'status', 'table']);
  });
  test('only accounts with access receive a patient topic', async () => {
    assert.ok((await topicRows('patient', `patient:${PATIENT}`)).length > 0);
    assert.ok((await topicRows('clinician', `patient:${PATIENT}`)).length > 0);
    assert.equal((await topicRows('stranger', `patient:${PATIENT}`)).length, 0);
    assert.equal((await topicRows('caregiver', `patient:${PATIENT}`)).length, 0, 'revoked caregiver');
    assert.equal((await topicRows('patient', `patient:not-a-uuid`)).length, 0);
  });
  test('clients cannot send on a patient topic', async () => {
    await fails(as('stranger', `insert into realtime.messages (topic, extension, event) values ($1, 'broadcast', 'x')`, [`patient:${PATIENT}`]), /permission denied/);
  });
});

describe('audit', () => {
  test('writes are logged; the patient reads their own log', async () => {
    const rows = await as('patient', 'select action, table_name from public.audit_log');
    assert.ok(rows.some((r) => r.table_name === 'care_team' && r.action === 'update'));
    assert.equal((await as('stranger', 'select * from public.audit_log')).length, 0);
  });
});

describe('account deletion', () => {
  test('a signed-in user deletes only their own account', async () => {
    await fails(as('anon', 'select public.delete_my_account()'), /permission denied/);
    await as('stranger', 'select public.delete_my_account()');
    const left = (await db.query('select id from auth.users')).rows.map((r) => r.id);
    assert.ok(!left.includes(U.stranger) && left.includes(U.patient));
  });
  test('deleting a caregiver keeps the patient records; deleting the patient removes them', async () => {
    await db.query('delete from auth.users where id = $1', [U.clinician]); // wrote a note on the patient's event
    const notes = await as('patient', `select author_id from public.notes where body = 'Reviewed at clinic'`);
    assert.deepEqual(notes, [{ author_id: null }]);
    await db.query('delete from auth.users where id = $1', [U.caregiver]); // acknowledged an event
    const [e] = await as('patient', 'select status, acknowledged_by from public.events');
    assert.deepEqual(e, { status: 'acknowledged', acknowledged_by: null });
    await db.query('delete from auth.users where id = $1', [U.patient]);
    assert.equal((await db.query('select count(*)::int as n from public.events')).rows[0].n, 0);
  });
});
