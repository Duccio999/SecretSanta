\set ON_ERROR_STOP on
begin;
set local lock_timeout = '5s';
set local statement_timeout = '15s';
insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
values (gen_random_uuid(), :'email_owner', 'authenticated', 'authenticated', jsonb_build_object('qa_invito_run', :'marker'), now(), now())
returning id as owner_id \gset
insert into public.events (organizer_id, name, exchange_date, budget, status)
values (:'owner_id', 'Sottolalbero ' || :'marker', current_date + 30, 20, 'open')
returning id as group_id, invite_code \gset
insert into public.participants (event_id, user_id, name)
values (:'group_id', :'owner_id', 'Organizzatore QA');
commit;
select jsonb_build_object('id', :'group_id', 'invite_code', :'invite_code', 'ownerEmail', :'email_owner');
