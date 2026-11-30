\set ON_ERROR_STOP on
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';
create temporary table qa_invite_auth on commit drop as
select id from auth.users
where email in (:'email_one', :'email_two')
  and raw_user_meta_data->>'qa_invito_run' = :'marker'
  and created_at > current_timestamp - interval '1 hour';
create temporary table qa_invite_events on commit drop as
select e.id from public.events e join qa_invite_auth a on e.organizer_id = a.id
where e.name = 'Sottolalbero ' || :'marker'
  and e.created_at > current_timestamp - interval '1 hour';
do $guard$
begin
  if (select count(*) from qa_invite_auth) > 2 or (select count(*) from qa_invite_events) > 1
    or exists (select 1 from public.events e join qa_invite_auth a on e.organizer_id = a.id
      where e.id not in (select id from qa_invite_events))
    or exists (select 1 from public.participants p join qa_invite_auth a on p.user_id = a.id
      where p.event_id not in (select id from qa_invite_events))
    or exists (select 1 from public.participants p join qa_invite_events e on p.event_id = e.id
      where p.user_id not in (select id from qa_invite_auth)) then
    raise exception 'Fixture fuori perimetro';
  end if;
end;
$guard$;
with removed as (delete from public.events e using qa_invite_events q where e.id = q.id returning 1)
select count(*) as groups_removed from removed \gset
with removed as (delete from auth.users u using qa_invite_auth q where u.id = q.id returning 1)
select count(*) as accounts_removed from removed \gset
commit;
\echo ::notice::Fixture di questa esecuzione rimosse: gruppi :groups_removed | account :accounts_removed
