-- Self-service account deletion from the apps (Settings → Delete account). Deletes the caller's auth user; the
-- foreign keys from 20261202000100 then remove a patient's record, or detach a caregiver's/clinician's history.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into public.audit_log (actor_id, action, table_name, row_id) values (auth.uid(), 'delete_account', 'users', auth.uid()::text);
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account from public, anon;
grant execute on function public.delete_my_account to authenticated;
