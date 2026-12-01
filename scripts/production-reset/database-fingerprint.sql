with deletion_keys(kind, record_key) as (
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
)
select encode(sha256(convert_to(coalesce(string_agg(kind || ':' || record_key, chr(10) order by kind, record_key), ''), 'UTF8')), 'hex') as database_fingerprint
from deletion_keys
\gset
