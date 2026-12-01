\set ON_ERROR_STOP on
begin transaction isolation level repeatable read read only;
set local statement_timeout = '20s';
set local lock_timeout = '3s';

with storage_inventory as (
  select id, bucket_id, name,
    bucket_id = 'avatars'
      or coalesce(metadata->>'mimetype', '') ilike 'image/%'
      or name ~* '[.](jpe?g|png|gif|webp|heic|heif|avif|bmp|tiff?)$' as is_photo
  from storage.objects
),
deletion_keys(kind, record_key) as (
  select 'user', id::text from auth.users
  union all select 'session', id::text from auth.sessions
  union all select 'refresh_token', id::text from auth.refresh_tokens
  union all select 'group', id::text from public.events
  union all select 'invite', invite_code from public.events where invite_code is not null and invite_code <> ''
  union all select 'participant', event_id::text || '/' || user_id::text from public.participants
  union all select 'wish', event_id::text || '/' || user_id::text from public.wishes
  union all select 'assignment', event_id::text || '/' || giver::text || '/' || recipient::text from public.assignments
  union all select 'exclusion', event_id::text || '/' || giver::text || '/' || recipient::text from public.exclusions
  union all select 'action_limit', user_id::text || '/' || action from public.action_limits
  union all select 'photo', id::text from storage_inventory where is_photo
)
select jsonb_build_object(
  'snapshot_at', current_timestamp,
  'counts', (
    select jsonb_object_agg(kind, total)
    from (
      select expected.kind, count(deletion_keys.record_key) as total
      from unnest(array[
        'user', 'session', 'refresh_token', 'group', 'invite', 'participant',
        'wish', 'assignment', 'exclusion', 'action_limit', 'photo'
      ]) as expected(kind)
      left join deletion_keys using (kind)
      group by expected.kind
    ) as counts_by_kind
  ),
  'buckets', (
    select coalesce(jsonb_agg(to_jsonb(bucket_counts) order by id), '[]'::jsonb)
    from (
      select buckets.id, count(objects.id) as objects,
        count(objects.id) filter (where objects.is_photo) as photos
      from storage.buckets buckets
      left join storage_inventory objects on objects.bucket_id = buckets.id
      group by buckets.id
    ) as bucket_counts
  ),
  'storage_placeholders', (
    select count(*) from storage_inventory where name ~ '(^|/)\.emptyFolderPlaceholder$'
  ),
  'orphans', jsonb_build_object(
    'photo_objects_without_participant_reference', (
      select count(*) from storage_inventory object
      where object.bucket_id = 'avatars' and object.is_photo
        and not exists (select 1 from public.participants participant where participant.photo_path = object.name)
    ),
    'participant_photo_references_without_object', (
      select count(*) from public.participants participant
      where nullif(participant.photo_path, '') is not null
        and not exists (
          select 1 from storage_inventory object
          where object.bucket_id = 'avatars' and object.name = participant.photo_path
        )
    ),
    'storage_objects_without_bucket', (
      select count(*) from storage_inventory object
      where not exists (select 1 from storage.buckets bucket where bucket.id = object.bucket_id)
    ),
    'sessions_without_user', (
      select count(*) from auth.sessions session_row
      where not exists (select 1 from auth.users app_user where app_user.id = session_row.user_id)
    )
  ),
  'other_public_tables', (
    select coalesce(jsonb_agg(table_name order by table_name), '[]'::jsonb)
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
      and table_name not in ('events', 'participants', 'wishes', 'assignments', 'exclusions', 'action_limits')
  ),
  'scope_fingerprint', (
    select encode(sha256(convert_to(coalesce(string_agg(kind || ':' || record_key, chr(10) order by kind, record_key), ''), 'UTF8')), 'hex')
    from deletion_keys
  ),
  'database_fingerprint', (
    select encode(sha256(convert_to(coalesce(string_agg(kind || ':' || record_key, chr(10) order by kind, record_key), ''), 'UTF8')), 'hex')
    from deletion_keys where kind <> 'photo'
  )
);
commit;
