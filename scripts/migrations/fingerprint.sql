-- Compare in the same repeatable-read transaction. Never print fingerprints or data.
-- Statements are bounded by the transaction statement timeout.
select md5(concat_ws('|',
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from auth.users t),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from public.events t),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from public.participants t),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from public.wishes t),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from public.assignments t),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from public.exclusions t),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from storage.objects t where bucket_id='avatars'),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from storage.buckets t where id='avatars'),
  (select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from pg_policies t where schemaname in ('public','storage'))
)) as protected_fingerprint
\gset
