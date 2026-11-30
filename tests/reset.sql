\set ON_ERROR_STOP on
-- Disposable SQL fixture. No changes survive this transaction.
begin;
create schema fixture_extensions;
alter extension pgcrypto set schema fixture_extensions;
select set_config('test.reset_event', (select id::text from events where name = 'Test'), true);
select set_config('test.reset_invite', (select invite_code from events where name = 'Test'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
begin
  begin
    perform public.manage_event(current_setting('test.reset_event')::uuid, 'reset', '{"confirmation":"RESET"}');
    raise exception 'participant reset a group';
  exception when raise_exception then
    if sqlerrm <> 'Accesso negato' then raise; end if;
  end;
end;
$$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
select public.manage_event(current_setting('test.reset_event')::uuid, 'reset', '{"confirmation":"RESET"}');
reset role;
do $$
declare
  group_id uuid := current_setting('test.reset_event')::uuid;
begin
  if exists(select 1 from assignments where event_id = group_id) then
    raise exception 'assignments survived the reset';
  end if;
  if not exists(select 1 from events where id=group_id and status='open' and invite_code<>current_setting('test.reset_invite')) then
    raise exception 'reset did not reopen the group with a new invite';
  end if;
  if exists(select 1 from participants where event_id=group_id and viewed) then
    raise exception 'viewed state survived the reset';
  end if;
end;
$$;
rollback;
select 'RESET POLICY CHECKS PASSED' as result;
