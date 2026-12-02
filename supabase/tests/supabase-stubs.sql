-- Minimal stand-ins for the parts of a Supabase database the LYRA migration uses, so RLS can be tested in PGlite
-- (no Docker, no network). Matches Supabase's names and default grants; not a full emulation.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema extensions;
create schema realtime;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'sub', '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table realtime.messages (
  id bigserial primary key, topic text not null, extension text not null, event text, payload jsonb,
  private boolean, inserted_at timestamptz not null default now());
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
  language sql as $$ insert into realtime.messages (topic, extension, event, payload, private) values (topic, 'broadcast', event, payload, private) $$;
grant usage on schema auth, extensions, realtime, public to anon, authenticated;
grant select on realtime.messages to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
