-- LYRA shared backend: accounts, patients, care team, synchronized records, audit log, Realtime broadcasts.
-- docs/SUPABASE.md explains the model. Every table has RLS on; nothing is readable by `anon`.
-- Access to a patient is never implied by role: it needs an accepted, unrevoked care_team row (or ownership).

create extension if not exists citext with schema extensions;

-- ---------- Types ----------
create type public.account_role as enum ('patient', 'caregiver', 'clinician', 'admin');
create type public.care_role as enum ('caregiver', 'clinician');
create type public.care_status as enum ('pending', 'active', 'revoked');
-- recorded < acknowledged < resolved; it never goes back.
create type public.event_status as enum ('recorded', 'acknowledged', 'resolved');

-- ---------- Accounts ----------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  kind text not null default 'hospital' check (kind in ('hospital', 'clinic', 'other')),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email extensions.citext not null,
  display_name text not null default '' check (length(display_name) <= 120),
  role public.account_role not null default 'caregiver',
  -- What the person asked for at sign-up. clinician/admin are only granted by an administrator.
  requested_role public.account_role not null default 'caregiver',
  organization_id uuid references public.organizations (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One patient record per patient account. The patient is the data owner.
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Explicit, per-patient access. Created by the patient as an invitation to an email address; becomes active only
-- when that account accepts. Revoked rows are kept for the audit trail.
create table public.care_team (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  invited_email extensions.citext not null,
  grantee_id uuid references auth.users (id) on delete cascade,
  role public.care_role not null,
  status public.care_status not null default 'pending',
  can_add_notes boolean not null default true,
  invited_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  unique (patient_id, invited_email)
);
create index care_team_grantee on public.care_team (grantee_id) where status = 'active';

-- ---------- Synchronized records ----------
-- Ids of phone-created rows are generated on the phone (UUID v4) so a retried upload can never create a duplicate.

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  hardware_id text not null check (length(hardware_id) between 1 and 64), -- pod device id, not the BLE address
  name text not null default 'LYRA Pod',
  firmware text,
  connection text not null default 'unknown' check (connection in ('connected', 'disconnected', 'reconnecting', 'unknown')),
  battery_percent smallint check (battery_percent between 0 and 100), -- null = no gauge reading
  last_seen_at timestamptz,
  phone_last_sync_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (patient_id, hardware_id)
);

create table public.events (
  id uuid primary key,
  patient_id uuid not null references public.patients (id) on delete cascade,
  local_ref text not null check (length(local_ref) <= 40), -- the phone's EVT-YYYYMMDD-NNN label
  occurred_at timestamptz not null,
  recorded_at timestamptz not null, -- when the phone stored it (offline events sync later)
  synced_at timestamptz not null default now(),
  origin text not null check (origin in ('pod_hardware', 'simulated_alert')),
  outcome text not null check (outcome in ('cancelled', 'notification_simulated', 'caregiver_alert')),
  pattern text check (pattern in ('adl', 'tonic', 'clonic', 'tonic_clonic')),
  duration_sec integer check (duration_sec between 0 and 86400),
  -- Small, non-identifying sensor summary (e.g. peak motion). Raw signals never leave the phone.
  sensor_summary jsonb not null default '{}'::jsonb check (pg_column_size(sensor_summary) <= 2048),
  review text not null default 'needs_review' check (review in ('needs_review', 'reviewed')),
  status public.event_status not null default 'recorded',
  acknowledged_by uuid references auth.users (id),
  acknowledged_at timestamptz,
  resolved_by uuid references auth.users (id),
  resolved_at timestamptz,
  -- Last change made on the phone (phone clock). Older phone writes never overwrite newer ones.
  client_updated_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index events_patient_time on public.events (patient_id, occurred_at desc);

-- Observations of an event (patient, witness or caregiver). What was seen, never a diagnosis.
create table public.observations (
  id uuid primary key,
  event_id uuid not null references public.events (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  author_id uuid not null references auth.users (id),
  reporter text not null check (reporter in ('self', 'witness', 'caregiver')),
  complete boolean not null default false,
  data jsonb not null check (pg_column_size(data) <= 16384),
  client_updated_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index observations_event on public.observations (event_id);

-- Caregiver and clinician notes. Append-only: corrections are new notes, so there is nothing to conflict.
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  author_id uuid not null references auth.users (id),
  author_role text not null, -- owner / caregiver / clinician, set by trigger
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index notes_patient on public.notes (patient_id, created_at desc);

-- Daily check-ins (calendar entries): sleep, medication, stress, illness. Self-reported.
create table public.check_ins (
  patient_id uuid not null references public.patients (id) on delete cascade,
  day date not null,
  data jsonb not null check (pg_column_size(data) <= 2048),
  client_updated_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (patient_id, day)
);

-- Event and notification history: sync, acknowledgment, resolution, offline SIM SMS, composer, local notifications.
-- Rows are never updated. A delivery or acknowledgment is recorded only when it really happened.
create table public.event_activity (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  actor_id uuid references auth.users (id),
  kind text not null check (kind in (
    'acknowledged', 'resolved',
    'sim_sms_sent', 'sim_sms_delivered', 'sim_sms_failed', 'sms_composer_opened', 'local_notification_shown'
  )),
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) <= 2048),
  at timestamptz not null default now()
);
create index event_activity_event on public.event_activity (event_id, at);

-- Summaries shown with their source: 'simulated' (rule-based text) or 'local_model' (on-device model).
create table public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  source text not null check (source in ('simulated', 'local_model')),
  model text,
  period_start date,
  period_end date,
  body text not null check (length(body) between 1 and 8000),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  table_name text not null,
  row_id text,
  patient_id uuid
);
create index audit_log_patient on public.audit_log (patient_id, at desc);

-- ---------- Access helpers (security definer: they read tables the caller may not see) ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin');
$$;

-- 'owner', 'caregiver', 'clinician' or null (no access).
create function public.patient_role(pid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.patients where id = pid and owner_id = (select auth.uid())) then 'owner'
    else (select role::text from public.care_team
          where patient_id = pid and grantee_id = (select auth.uid()) and status = 'active' limit 1)
  end;
$$;

create function public.can_read_patient(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.patient_role(pid) is not null;
$$;

create function public.is_owner(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.patients where id = pid and owner_id = (select auth.uid()));
$$;

-- Owner and caregivers record observations and acknowledge events. Clinicians read and write notes.
create function public.can_care(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.patient_role(pid) in ('owner', 'caregiver'), false); -- null (no access) must read as false
$$;

create function public.can_note(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_owner(pid) or exists (
    select 1 from public.care_team where patient_id = pid and grantee_id = (select auth.uid())
      and status = 'active' and can_add_notes);
$$;

-- Profiles visible to the caller: their own, and people on a care team they share.
create function public.shares_patient(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.patients p
    where (p.owner_id = (select auth.uid()) or exists (select 1 from public.care_team t where t.patient_id = p.id
             and t.grantee_id = (select auth.uid()) and t.status = 'active'))
      and (p.owner_id = other or exists (select 1 from public.care_team t where t.patient_id = p.id
             and t.grantee_id = other and t.status = 'active')));
$$;

-- ---------- Triggers ----------
create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Last writer wins by the phone's change time: an older (late-arriving) write leaves the row as it is.
create function public.keep_newer() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.client_updated_at < old.client_updated_at then return old; end if;
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger patients_touch before update on public.patients for each row execute function public.touch_updated_at();
create trigger devices_touch before update on public.devices for each row execute function public.touch_updated_at();
create trigger observations_lww before update on public.observations for each row execute function public.keep_newer();
create trigger check_ins_lww before update on public.check_ins for each row execute function public.keep_newer();

create function public.set_note_author() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.author_id := auth.uid();
  new.author_role := coalesce(public.patient_role(new.patient_id), 'none');
  new.created_at := now();
  return new;
end $$;
create trigger notes_author before insert on public.notes for each row execute function public.set_note_author();

-- New account -> profile. Only patient or caregiver can be self-selected; clinician/admin are requests.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  wanted text := coalesce(new.raw_user_meta_data ->> 'role', 'caregiver');
begin
  insert into public.profiles (id, email, display_name, role, requested_role)
  values (
    new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 120),
    case when wanted = 'patient' then 'patient'::public.account_role else 'caregiver'::public.account_role end,
    case when wanted in ('patient', 'caregiver', 'clinician') then wanted::public.account_role
         else 'caregiver'::public.account_role end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_log (actor_id, action, table_name, row_id, patient_id)
  values (auth.uid(), lower(tg_op), tg_table_name, coalesce(r ->> 'id', r ->> 'day'),
          case when tg_table_name = 'patients' then (r ->> 'id')::uuid else (r ->> 'patient_id')::uuid end);
  return null;
end $$;
create trigger audit_patients after insert or update or delete on public.patients for each row execute function public.audit();
create trigger audit_care_team after insert or update or delete on public.care_team for each row execute function public.audit();
create trigger audit_events after insert or update or delete on public.events for each row execute function public.audit();
create trigger audit_observations after insert or update or delete on public.observations for each row execute function public.audit();
create trigger audit_notes after insert or delete on public.notes for each row execute function public.audit();
create trigger audit_event_activity after insert on public.event_activity for each row execute function public.audit();

-- Realtime: a minimal message on the patient's private topic. No health data in the payload; clients refetch the
-- row through RLS. The database stays the source of truth: a missed message is recovered by the next fetch.
create function public.broadcast_patient_change() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  pid text := case when tg_table_name = 'patients' then r ->> 'id' else r ->> 'patient_id' end;
begin
  perform realtime.send(
    jsonb_build_object('table', tg_table_name, 'op', lower(tg_op), 'id', coalesce(r ->> 'id', r ->> 'day'),
                       'event_id', r ->> 'event_id', 'status', r ->> 'status'),
    tg_table_name || ':' || lower(tg_op),
    'patient:' || pid,
    true);
  return null;
exception when others then
  -- A failed broadcast must never roll back the write itself.
  raise warning 'LYRA realtime broadcast failed: %', sqlerrm;
  return null;
end $$;
create trigger rt_events after insert or update on public.events for each row execute function public.broadcast_patient_change();
create trigger rt_observations after insert or update on public.observations for each row execute function public.broadcast_patient_change();
create trigger rt_notes after insert on public.notes for each row execute function public.broadcast_patient_change();
create trigger rt_devices after insert or update on public.devices for each row execute function public.broadcast_patient_change();
create trigger rt_event_activity after insert on public.event_activity for each row execute function public.broadcast_patient_change();
create trigger rt_check_ins after insert or update on public.check_ins for each row execute function public.broadcast_patient_change();
create trigger rt_care_team after insert or update on public.care_team for each row execute function public.broadcast_patient_change();

-- ---------- RPCs ----------
-- Phone upload of one event. Idempotent on id. Detection fields are fixed at first upload; review/outcome follow
-- the newest phone change. Status and acknowledgment are server-owned and returned to the phone.
create function public.sync_event(e jsonb) returns public.events
language plpgsql security definer set search_path = '' as $$
declare
  pid uuid := (e ->> 'patient_id')::uuid;
  row public.events;
begin
  if not public.is_owner(pid) then raise exception 'not the patient owner' using errcode = '42501'; end if;
  insert into public.events (id, patient_id, local_ref, occurred_at, recorded_at, origin, outcome, pattern,
                             duration_sec, sensor_summary, review, client_updated_at)
  values ((e ->> 'id')::uuid, pid, e ->> 'local_ref', (e ->> 'occurred_at')::timestamptz,
          (e ->> 'recorded_at')::timestamptz, e ->> 'origin', e ->> 'outcome', e ->> 'pattern',
          (e ->> 'duration_sec')::integer, coalesce(e -> 'sensor_summary', '{}'::jsonb),
          coalesce(e ->> 'review', 'needs_review'), (e ->> 'client_updated_at')::timestamptz)
  on conflict (id) do update set
    review = excluded.review,
    outcome = excluded.outcome,
    client_updated_at = excluded.client_updated_at,
    updated_at = now()
  where events.patient_id = excluded.patient_id and excluded.client_updated_at > events.client_updated_at;
  select * into row from public.events where id = (e ->> 'id')::uuid and patient_id = pid;
  if row.id is null then raise exception 'event id belongs to another patient' using errcode = '42501'; end if;
  return row;
end $$;

-- Owner or caregiver acknowledges ("I have seen this") or resolves an event. Status only moves forward.
create function public.set_event_status(event uuid, next public.event_status, note text default null)
returns public.events language plpgsql security definer set search_path = '' as $$
declare
  row public.events;
begin
  select * into row from public.events where id = event for update;
  if row.id is null or not public.can_care(row.patient_id) then
    raise exception 'no access to this event' using errcode = '42501';
  end if;
  if next = 'recorded' or next <= row.status then return row; end if; -- already there: idempotent
  update public.events set
    status = next,
    acknowledged_by = coalesce(acknowledged_by, auth.uid()),
    acknowledged_at = coalesce(acknowledged_at, now()),
    resolved_by = case when next = 'resolved' then auth.uid() else resolved_by end,
    resolved_at = case when next = 'resolved' then now() else resolved_at end,
    updated_at = now()
  where id = event returning * into row;
  insert into public.event_activity (event_id, patient_id, actor_id, kind, detail)
  values (event, row.patient_id, auth.uid(), next::text,
          case when note is null then '{}'::jsonb else jsonb_build_object('note', left(note, 500)) end);
  if note is not null and length(trim(note)) > 0 then
    insert into public.notes (patient_id, event_id, author_id, author_role, body) values (row.patient_id, event, auth.uid(), '', note);
  end if;
  return row;
end $$;

-- The invited account accepts. Clinician access needs an account an administrator has made a clinician.
create function public.accept_care_invite(invite uuid) returns public.care_team
language plpgsql security definer set search_path = '' as $$
declare
  row public.care_team;
begin
  select * into row from public.care_team where id = invite for update;
  if row.id is null or row.status <> 'pending' or row.invited_email <> (auth.jwt() ->> 'email')::extensions.citext then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;
  if row.role = 'clinician' and not exists (select 1 from public.profiles where id = auth.uid() and role = 'clinician') then
    raise exception 'clinician access needs a verified clinician account' using errcode = '42501';
  end if;
  update public.care_team set status = 'active', grantee_id = auth.uid(), accepted_at = now()
  where id = invite returning * into row;
  return row;
end $$;

create function public.admin_set_role(target uuid, new_role public.account_role, org uuid default null)
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare
  row public.profiles;
begin
  if not public.is_admin() then raise exception 'administrators only' using errcode = '42501'; end if;
  update public.profiles set role = new_role, organization_id = coalesce(org, organization_id)
  where id = target returning * into row;
  insert into public.audit_log (actor_id, action, table_name, row_id) values (auth.uid(), 'set_role:' || new_role, 'profiles', target::text);
  return row;
end $$;

-- ---------- Privileges ----------
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;
grant execute on function public.is_admin, public.patient_role, public.can_read_patient, public.can_care, public.can_note,
  public.is_owner, public.shares_patient, public.sync_event, public.set_event_status, public.accept_care_invite,
  public.admin_set_role to authenticated;

-- Server-owned columns are not writable directly.
revoke insert, update on public.events from authenticated; -- only through sync_event / set_event_status
revoke update on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
revoke update on public.care_team from authenticated;
grant update (status, can_add_notes, revoked_at) on public.care_team to authenticated;
revoke update, delete on public.notes, public.event_activity, public.audit_log from authenticated;
revoke insert on public.audit_log from authenticated;

-- ---------- Row Level Security ----------
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.care_team enable row level security;
alter table public.devices enable row level security;
alter table public.events enable row level security;
alter table public.observations enable row level security;
alter table public.notes enable row level security;
alter table public.check_ins enable row level security;
alter table public.event_activity enable row level security;
alter table public.ai_summaries enable row level security;
alter table public.audit_log enable row level security;

create policy org_read on public.organizations for select to authenticated
  using (public.is_admin() or id = (select organization_id from public.profiles where id = (select auth.uid())));
create policy org_admin on public.organizations for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy profile_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin() or public.shares_patient(id));
create policy profile_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- owner_id first: a security-definer lookup cannot see the row an INSERT ... RETURNING is still writing.
create policy patient_read on public.patients for select to authenticated
  using (owner_id = (select auth.uid()) or public.can_read_patient(id));
create policy patient_create on public.patients for insert to authenticated
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'patient'));
create policy patient_update on public.patients for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Care team: the patient sees and manages theirs; members see their own row; invitees see invitations to them.
create policy care_read on public.care_team for select to authenticated using (
  public.is_owner(patient_id) or grantee_id = (select auth.uid())
  or (status = 'pending' and invited_email = ((select auth.jwt()) ->> 'email')::extensions.citext));
create policy care_invite on public.care_team for insert to authenticated with check (
  public.is_owner(patient_id) and invited_by = (select auth.uid()) and status = 'pending' and grantee_id is null);
-- Only the patient changes a row (revoke, note permission). A row becomes active only through accept_care_invite.
create policy care_update on public.care_team for update to authenticated
  using (public.is_owner(patient_id))
  with check (public.is_owner(patient_id) and (status = 'revoked' or grantee_id is not null));
create policy care_delete_pending on public.care_team for delete to authenticated
  using (public.is_owner(patient_id) and status = 'pending');

create policy device_read on public.devices for select to authenticated using (public.can_read_patient(patient_id));
create policy device_write on public.devices for insert to authenticated with check (public.is_owner(patient_id));
create policy device_update on public.devices for update to authenticated
  using (public.is_owner(patient_id)) with check (public.is_owner(patient_id));
create policy device_delete on public.devices for delete to authenticated using (public.is_owner(patient_id));

create policy event_read on public.events for select to authenticated using (public.can_read_patient(patient_id));

create policy obs_read on public.observations for select to authenticated using (public.can_read_patient(patient_id));
create policy obs_insert on public.observations for insert to authenticated with check (
  author_id = (select auth.uid()) and public.can_care(patient_id)
  and exists (select 1 from public.events e where e.id = event_id and e.patient_id = observations.patient_id));
create policy obs_update on public.observations for update to authenticated
  using (author_id = (select auth.uid()) and public.can_care(patient_id))
  with check (author_id = (select auth.uid()) and public.can_care(patient_id));

create policy note_read on public.notes for select to authenticated using (public.can_read_patient(patient_id));
create policy note_insert on public.notes for insert to authenticated with check (
  public.can_note(patient_id)
  and (event_id is null or exists (select 1 from public.events e where e.id = event_id and e.patient_id = notes.patient_id)));

create policy checkin_read on public.check_ins for select to authenticated using (public.can_read_patient(patient_id));
create policy checkin_insert on public.check_ins for insert to authenticated with check (public.is_owner(patient_id));
create policy checkin_update on public.check_ins for update to authenticated
  using (public.is_owner(patient_id)) with check (public.is_owner(patient_id));

create policy activity_read on public.event_activity for select to authenticated using (public.can_read_patient(patient_id));
-- Direct inserts: delivery records from the patient's phone only. Acknowledgments go through set_event_status.
create policy activity_insert on public.event_activity for insert to authenticated with check (
  public.is_owner(patient_id) and actor_id = (select auth.uid())
  and kind in ('sim_sms_sent', 'sim_sms_delivered', 'sim_sms_failed', 'sms_composer_opened', 'local_notification_shown')
  and exists (select 1 from public.events e where e.id = event_id and e.patient_id = event_activity.patient_id));

create policy summary_read on public.ai_summaries for select to authenticated using (public.can_read_patient(patient_id));
create policy summary_insert on public.ai_summaries for insert to authenticated
  with check (created_by = (select auth.uid()) and public.can_read_patient(patient_id));

-- The patient sees who changed their records; administrators see everything (no health data is stored here).
create policy audit_read on public.audit_log for select to authenticated
  using (public.is_admin() or (patient_id is not null and public.is_owner(patient_id)));

-- ---------- Realtime authorization (private channels) ----------
-- Topic 'patient:<uuid>': only accounts with access to that patient receive its broadcasts. Clients cannot send.
create function public.can_read_topic(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select topic ~ '^patient:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and public.can_read_patient(substr(topic, 9)::uuid);
$$;
grant execute on function public.can_read_topic to authenticated;

create policy lyra_patient_topic_read on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.can_read_topic((select realtime.topic())));
