\set ON_ERROR_STOP on
\set VERBOSITY sqlstate
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';

create temporary table qa_event on commit drop as
select e.id, e.organizer_id, e.created_at
from public.events e
join auth.users u on u.id = e.organizer_id
where e.name = 'Sottolalbero invito-qa-46531659988-1'
  and e.created_at >= '2026-11-30 22:55:45+00' and e.created_at < '2026-11-30 22:57:10+00'
  and u.raw_user_meta_data->>'qa_invito_run' = 'invito-qa-46531659988-1'
  and u.email ~ '^santa-qa-[a-f0-9]{24}@example[.]test$'
  and u.email_confirmed_at is null
  and exists (
    select 1 from public.participants p
    where p.event_id = e.id and p.user_id = u.id and p.name = 'Organizzatore QA'
  );

create temporary table qa_users on commit drop as
select a.organizer_id as id, true as marker_matches from qa_event a
union all
select u.id, coalesce(u.raw_user_meta_data->>'qa_invito_run' = 'invito-qa-46531659988-1', false)
from qa_event a
join public.participants p on p.event_id = a.id and p.user_id <> a.organizer_id
join auth.users u on u.id = p.user_id
where p.name = 'Partecipante QA'
  and u.email ~ '^santa-qa-[a-f0-9]{24}@[a-z0-9.-]+[.][a-z]{2,}$'
  and u.created_at >= a.created_at and u.created_at < '2026-11-30 22:57:10+00'
  and u.email_confirmed_at >= u.created_at and u.email_confirmed_at < '2026-11-30 22:57:10+00';

do $guard$
begin
  if (select count(*) from qa_event) > 1 or (select count(*) from qa_users) > 2
    or exists (select 1 from public.events e join qa_users a on e.organizer_id = a.id where e.id not in (select id from qa_event))
    or exists (select 1 from public.participants p join qa_users a on p.user_id = a.id where p.event_id not in (select id from qa_event))
    or exists (select 1 from public.participants p join qa_event e on p.event_id = e.id where p.user_id not in (select id from qa_users))
    or exists (select 1 from public.wishes w join qa_event e on w.event_id = e.id)
    or exists (select 1 from public.assignments a join qa_event e on a.event_id = e.id) then
    raise exception 'Fixture fuori perimetro' using errcode = 'P0001';
  end if;
end;
$guard$;
select count(*) filter (where not marker_matches) as missing_markers from qa_users \gset
with removed as (delete from public.events e using qa_event q where e.id = q.id returning 1)
select count(*) as groups_removed from removed \gset
with removed as (delete from auth.users u using qa_users q where u.id = q.id returning 1)
select count(*) as accounts_removed from removed \gset
commit;
\echo ::notice::Ripristino fixture 46531659988: gruppi :groups_removed | account :accounts_removed | marcatori assenti :missing_markers
