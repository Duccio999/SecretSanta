select encode(sha256(convert_to(jsonb_build_object(
  'tables', (
    select jsonb_agg(jsonb_build_array(relname, relrowsecurity, relforcerowsecurity, relacl) order by relname)
    from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
  ),
  'columns', (
    select jsonb_agg(to_jsonb(column_row) order by table_name, ordinal_position)
    from information_schema.columns column_row where table_schema = 'public'
  ),
  'functions', (
    select jsonb_agg(jsonb_build_array(oid::regprocedure::text, pg_get_functiondef(oid), proacl) order by oid::regprocedure::text)
    from pg_proc where pronamespace = 'public'::regnamespace and prokind in ('f', 'p')
  ),
  'policies', (
    select jsonb_agg(to_jsonb(policy_row) order by schemaname, tablename, policyname)
    from pg_policies policy_row where schemaname in ('public', 'storage', 'auth')
  ),
  'buckets', (
    select jsonb_agg(to_jsonb(bucket) order by id) from storage.buckets bucket
  )
)::text, 'UTF8')), 'hex');
