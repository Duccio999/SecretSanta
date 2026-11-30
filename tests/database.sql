\set ON_ERROR_STOP on
do $$ begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon;end if;if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated;end if;end $$;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
                  nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
\i /tmp/migration.sql
insert into auth.users select ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,5)i;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select (public.create_event('Test','Uno','2027-12-24',25)).id as eid \gset
select set_config('test.event', :'eid',false);
select invite_code as code from events where id=:'eid' \gset
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select public.join_event(:'code','Due');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
select public.join_event(:'code','Tre');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.add_exclusion(:'eid','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002');
select public.draw_event(:'eid');
do $$ declare e uuid:=current_setting('test.event')::uuid;begin
 if (select count(*) from assignments where event_id=e)<>3 then raise exception 'wrong assignment count';end if;
 if exists(select 1 from assignments where giver=recipient) then raise exception 'self assignment';end if;
 if exists(select 1 from assignments a join exclusions x using(event_id,giver,recipient)) then raise exception 'excluded assignment';end if;
 begin perform draw_event(e);raise exception 'duplicate allowed';exception when raise_exception then if sqlerrm='duplicate allowed' then raise;end if;end;
end $$;
set role authenticated;
select public.my_recipient(:'eid');
do $$ begin
 begin perform * from assignments;raise exception 'assignments leaked';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
do $$ declare e uuid:=current_setting('test.event')::uuid;begin
 if exists(select 1 from events where id=e) then raise exception 'group leak';end if;
 begin perform my_recipient(e);raise exception 'recipient leak';exception when raise_exception then if sqlerrm='recipient leak' then raise;end if;end;
 begin perform draw_event(e);raise exception 'unauthorized draw';exception when raise_exception then if sqlerrm='unauthorized draw' then raise;end if;end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select (public.create_event('Impossible','Uno','2027-12-24',25)).id as impossible \gset
select set_config('test.impossible',:'impossible',false);
insert into participants(event_id,user_id,name) values(:'impossible','00000000-0000-0000-0000-000000000002','Due'),(:'impossible','00000000-0000-0000-0000-000000000003','Tre');
insert into exclusions values(:'impossible','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002'),(:'impossible','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003');
do $$ declare e uuid:=current_setting('test.impossible')::uuid;begin
 begin perform draw_event(e);raise exception 'impossible allowed';exception when raise_exception then if sqlerrm not like 'Nessuna combinazione%' then raise;end if;end;
 if exists(select 1 from assignments where event_id=e) or (select status from events where id=e)<>'open' then raise exception 'partial transaction';end if;
end $$;
select 'DATABASE SECURITY CHECKS PASSED' as result;
select public.save_wishes(:'eid','Un libro');
select public.save_wishes(:'eid','Due libri');
select * from public.group_members(:'eid');
select public.manage_event(:'impossible','clear_exclusions');
select public.draw_event(:'impossible');
select 'EXTENDED CHECKS PASSED' as result;
