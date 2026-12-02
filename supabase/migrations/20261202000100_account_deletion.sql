-- Deleting an account must work (right to erasure). A deleted patient account removes the patient record and
-- everything under it (cascade from patients). A deleted caregiver/clinician account removes their access, and keeps
-- the patient's records they touched with the author/actor set to null ("deleted account").

alter table public.care_team alter column invited_by drop not null,
  drop constraint care_team_invited_by_fkey,
  add constraint care_team_invited_by_fkey foreign key (invited_by) references auth.users (id) on delete set null;

alter table public.events
  drop constraint events_acknowledged_by_fkey,
  add constraint events_acknowledged_by_fkey foreign key (acknowledged_by) references auth.users (id) on delete set null,
  drop constraint events_resolved_by_fkey,
  add constraint events_resolved_by_fkey foreign key (resolved_by) references auth.users (id) on delete set null;

alter table public.observations alter column author_id drop not null,
  drop constraint observations_author_id_fkey,
  add constraint observations_author_id_fkey foreign key (author_id) references auth.users (id) on delete set null;

alter table public.notes alter column author_id drop not null,
  drop constraint notes_author_id_fkey,
  add constraint notes_author_id_fkey foreign key (author_id) references auth.users (id) on delete set null;

alter table public.event_activity
  drop constraint event_activity_actor_id_fkey,
  add constraint event_activity_actor_id_fkey foreign key (actor_id) references auth.users (id) on delete set null;

alter table public.ai_summaries alter column created_by drop not null,
  drop constraint ai_summaries_created_by_fkey,
  add constraint ai_summaries_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
