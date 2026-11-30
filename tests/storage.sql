\set ON_ERROR_STOP on
-- Disposable PostgreSQL only. Simulate the Storage catalog and path helpers
-- while applying the real policy migration verbatim.
begin;
create schema storage;
create table storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (bucket_id text, name text, primary key (bucket_id, name));
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/'))-1]
$$;
create function storage.filename(name text) returns text language sql immutable as $$
  select reverse(split_part(reverse(name), '/', 1))
$$;
grant usage on schema storage to authenticated, anon;
grant select, insert, update on storage.objects to authenticated, anon;
\i /tmp/sottolalbero-qa-storage-migration.sql
select set_config('test.storage_event', (select id::text from public.events where name = 'Test'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
insert into storage.objects values('avatars', current_setting('test.storage_event') || '/00000000-0000-0000-0000-000000000002.jpg');
do $$
begin
  begin
    insert into storage.objects values('avatars', current_setting('test.storage_event') || '/00000000-0000-0000-0000-000000000003.jpg');
    raise exception 'another participant photo was accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',true);
do $$ begin
  if (select count(*) from storage.objects where bucket_id = 'avatars') <> 1 then
    raise exception 'group member cannot read the photo';
  end if;
  update storage.objects set name = name where bucket_id = 'avatars';
  if found then raise exception 'group member could overwrite another photo'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
do $$ begin
  if exists(select 1 from storage.objects) then raise exception 'photo visible to non-member'; end if;
end $$;
set local role anon;
do $$ begin
  if exists(select 1 from storage.objects) then raise exception 'photo visible without login'; end if;
end $$;
reset role;
rollback;
select 'STORAGE POLICY CHECKS PASSED' as result;
