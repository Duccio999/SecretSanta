\set ON_ERROR_STOP on
begin;
set local lock_timeout = '4s';
set local statement_timeout = '20s';
lock table auth.users, auth.sessions, auth.refresh_tokens,
  public.events, public.participants, public.wishes, public.assignments,
  public.exclusions, public.action_limits in share row exclusive mode;

do $guard$
declare
  pending_uploads boolean;
begin
  if exists (select 1 from storage.objects) then
    raise exception 'RESET_STORAGE_NOT_EMPTY';
  end if;
  if (select count(*) from storage.buckets) <> 1
    or not exists (select 1 from storage.buckets where id = 'avatars' and public = false) then
    raise exception 'RESET_STORAGE_SCOPE_CHANGED';
  end if;
  if to_regclass('storage.s3_multipart_uploads') is not null then
    execute 'select exists (select 1 from storage.s3_multipart_uploads)' into pending_uploads;
    if pending_uploads then raise exception 'RESET_STORAGE_NOT_EMPTY'; end if;
  end if;
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
      and table_name not in ('events', 'participants', 'wishes', 'assignments', 'exclusions', 'action_limits')
  ) then
    raise exception 'RESET_DATABASE_SCOPE_CHANGED';
  end if;

end;
$guard$;

\ir database-fingerprint.sql
select :'database_fingerprint' = :'approved_database_fingerprint' as scope_matches \gset
\if :scope_matches
\else
  do $$ begin raise exception 'RESET_DATABASE_SCOPE_CHANGED'; end $$;
\endif

delete from public.events;
delete from auth.refresh_tokens;
delete from auth.sessions;
delete from auth.users;

\ir reset-assert.sql
commit;
\echo ::notice::Azzeramento confermato. Storage vuoto prima del reset e controlli a zero dopo il reset.
