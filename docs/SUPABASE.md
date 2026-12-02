# LYRA Cloud (Supabase): setup, schema, access, Realtime

Migration: [`supabase/migrations/20261202000000_lyra_core.sql`](../supabase/migrations/20261202000000_lyra_core.sql).
Policy tests: `npm run test:db` (26 tests, in-process Postgres via PGlite; Supabase's `auth` and `realtime` schemas are
stubbed by [`supabase/tests/supabase-stubs.sql`](../supabase/tests/supabase-stubs.sql)).

## Setup

1. Create a Supabase project (free tier: 2 active projects per account).
2. Apply the migration:
   ```bash
   supabase link --project-ref <ref>
   supabase db push            # asks for the database password
   ```
3. Dashboard → Realtime → Settings: turn **off** "Allow public access", so only private channels work.
4. Dashboard → Authentication → URL configuration: set the Site URL to the deployed dashboard (confirmation emails
   link there). Email confirmation can stay on.
5. First administrator: in the SQL editor, `update public.profiles set role = 'admin' where email = 'you@example.org';`
   (only possible with database access; the app cannot do it).
6. Keys for the clients (Project Settings → API keys): the project URL and the **publishable** key
   (`sb_publishable_…`, or the legacy anon key). Never ship the secret / service_role key.

| Variable | Used by | Value |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | phone app (EAS env var or `.env`) | `https://<ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | phone app | publishable key |
| `VITE_SUPABASE_URL` | dashboard (`dashboard/.env`) | same URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | dashboard | same key |

```bash
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <key> --visibility plaintext
```

These values are public by design: everything is protected by Row Level Security, not by hiding the key.

## Accounts and roles

| Role | How it is set | Can do |
|---|---|---|
| patient | Sign-up in the phone app | Owns one patient record; uploads events, observations, check-ins, pod status; invites and removes care-team members; acknowledges own events |
| caregiver | Default sign-up on the dashboard | With an accepted invitation: read the patient's records, acknowledge and resolve events, add observations and notes |
| clinician | Requested at sign-up, **granted by an administrator** | With an accepted clinician invitation: read records, add notes (if the patient allows); cannot acknowledge |
| admin | Set in SQL by someone with database access | Verify clinicians, change roles, manage organisations. **No access to any patient's records** |

Sign-up can only self-select patient or caregiver (`handle_new_user` trigger); `clinician` is stored as
`requested_role` until an administrator calls `admin_set_role`. Role changes are audited.

## Tables

| Table | Contents | Written by |
|---|---|---|
| `profiles` | name, email, role, requested role | trigger; name by the person; role by `admin_set_role` |
| `organizations` | hospitals / clinics | administrators |
| `patients` | one per patient account | the patient |
| `care_team` | invitation → access (pending / active / revoked), `can_add_notes` | patient invites/revokes; `accept_care_invite` activates |
| `events` | possible events: times, origin, outcome, pattern, duration, small sensor summary, review, **status** (recorded → acknowledged → resolved), who/when | phone via `sync_event`; status via `set_event_status` |
| `observations` | ILAE-informed account of what was seen (JSON), reporter, complete | patient or caregiver (author only edits) |
| `notes` | caregiver / clinician / patient notes; append-only | anyone with note permission |
| `check_ins` | daily sleep / medication / stress / illness | patient |
| `devices` | pod id, firmware, connection, battery (null = no gauge), last seen | patient's phone |
| `event_activity` | acknowledgment, resolution, offline SIM SMS sent/delivered/failed, composer opened, local notification | RPC / patient's phone; never updated |
| `ai_summaries` | summary text with `source` = `simulated` or `local_model` | anyone with access |
| `audit_log` | who changed what (no health data) | triggers; readable by the patient (own) and admins |

Raw sensor signals are never uploaded.

## Row Level Security

All tables have RLS; `anon` has no privileges. Helpers (security definer, `search_path = ''`):

- `patient_role(pid)` → `owner` / `caregiver` / `clinician` / null, from ownership or an **active** `care_team` row.
- `can_read_patient`, `can_care` (owner or caregiver), `can_note` (owner or member with `can_add_notes`), `is_owner`,
  `is_admin`, `shares_patient` (profiles visible only between people sharing a patient).

Server-owned columns are protected with column privileges: events cannot be inserted or updated directly (only the
RPCs), `profiles.role` cannot be updated by its owner, `care_team` cannot be activated directly, notes and activity
cannot be edited or deleted.

Covered by `supabase/tests/rls.test.mjs`: self-granted roles, duplicate patients, anon access, idempotent upload,
stale writes, direct event writes, strangers and un-invited caregivers, invitation acceptance by the wrong account,
acknowledgment and its history, clinician verification, administrator without patient access, author-only
observation edits, append-only notes, revocation, Realtime topic authorization, payload contents, audit log.

## RPCs

| Function | Purpose |
|---|---|
| `sync_event(e jsonb)` | Phone upload. Insert on `id` (UUID made on the phone) or update `review`/`outcome` if the phone change is newer. Detection fields never change after the first upload. Returns the row (with status) so the phone learns about acknowledgments |
| `set_event_status(event, next, note)` | Acknowledge / resolve. Only forward; repeating is a no-op. Writes `event_activity` and the optional note |
| `accept_care_invite(invite)` | Only the invited email; clinician invitations need a verified clinician account |
| `admin_set_role(target, role, org)` | Administrators only; audited |

## Realtime

- **Broadcast from the database, private channels.** Triggers on `events`, `observations`, `notes`, `devices`,
  `event_activity`, `check_ins`, `care_team` call `realtime.send(payload, '<table>:<op>', 'patient:<patient_id>', true)`.
- Payload: `{table, op, id, event_id, status}`. No names, times, observations or notes. Clients refetch the row
  through RLS.
- **Authorization:** policy `lyra_patient_topic_read` on `realtime.messages` lets an authenticated user receive a
  topic only if `can_read_topic(topic)`: the topic is `patient:<uuid>` and the user has access to that patient.
  There is no insert policy, so clients cannot send on patient topics.
- Clients call `supabase.realtime.setAuth()` and join with `{ config: { private: true } }`.
- Access is checked when joining (and when the token refreshes). After a revocation, an already-joined client keeps
  receiving id-only messages until it rejoins, but every refetch is refused by RLS.
- A failed broadcast never rolls back the write (the trigger catches errors).
- **Delivery limits.** Realtime reaches clients that are connected and subscribed. It does not wake a closed
  dashboard or phone and does not replay missed messages; clients refetch on every (re)subscribe. Free-plan limits
  (concurrent connections, messages per second) apply; see https://supabase.com/docs/guides/realtime/limits.

## Background notifications

Not implemented: Web Push (needs a service worker, VAPID keys and a sender, e.g. an Edge Function) and native push
(Expo push / FCM / APNs). The dashboard shows a browser notification only while it is open in a background tab.
Every event stays in the database, so a caregiver who opens the dashboard later sees it.

## Hosted verification

`supabase/tests/hosted.e2e.mjs` runs against a real project (18 checks: sign-up trigger, patient creation, a stranger
refused on the private channel, invitation acceptance, idempotent `sync_event`, Realtime `events:insert` to the
caregiver and `events:update` back to the patient, id-only payloads, RLS for strangers / revoked members / anon,
direct status writes refused). It creates three throwaway users and deletes them afterwards.

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node supabase/tests/hosted.e2e.mjs
```

Result on the LYRA project (2026-12-02): 18/18; Realtime delivery about 130 ms each way. Phone ↔ dashboard checklist:
[`SYNC.md`](SYNC.md#testing).

Migrations: `20261202000000_lyra_core.sql` (schema, RLS, RPCs, Realtime), `20261202000100_account_deletion.sql`
(deleting a user works, in Studio or the API: a deleted patient's record is removed; a deleted caregiver's
acknowledgments and notes stay with the author set to null) and `20261202000200_delete_my_account.sql`
(`delete_my_account()`: self-service deletion from the apps, audited). Policy tests: 26 (`npm run test:db`).

## Demo accounts

`supabase/seed/demo.ts` creates (or resets) a demo patient, caregiver and verified clinician and loads the app's sample
dataset (Nov 26 – Dec 3, 2026) as clearly labelled demo records. The password comes from `DEMO_PASSWORD`; it is not
stored in the repository.

```bash
TZ=Asia/Manila SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… SUPABASE_SERVICE_ROLE_KEY=… DEMO_PASSWORD=… bun supabase/seed/demo.ts
```
