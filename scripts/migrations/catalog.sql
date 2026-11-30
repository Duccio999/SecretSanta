-- Catalogue probes only; the previous two migrations may have been applied in SQL Editor.
with expected_tables(name) as (
  values ('events'), ('participants'), ('assignments'), ('wishes'), ('exclusions'), ('action_limits')
), table_state as (
  select bool_and(coalesce(c.relrowsecurity, false)) as rls_ok
  from expected_tables t
  left join pg_class c on c.oid = to_regclass('public.' || t.name)
), expected_rpc(signature, old_hash, new_hash) as (
  values
    ('public.group_members(uuid)', '55e7ee0ad208439e518c4bb19270d055', '196003e62ab99e8bde05115a7963ed25'),
    ('public.manage_event(uuid,text,jsonb)', '856bf61517610d905a87f0f52ec677fe', '76fd9399ee98ea5d1560191a1b313950'),
    ('public.my_recipient(uuid)', '7842f2407cfd94023fe299267bd53c1b', 'ed88460e80b548fad5aca3bfb89b5a75'),
    ('public.set_photo(uuid)', '71010c5b17087d3ddc6d6552aa210216', 'a3146909229b5503cdd7dbac8272bcea')
), rpc_state as (
  select x.*,
    md5(regexp_replace(trim(p.prosrc), '[[:space:]]+', ' ', 'g')) as body_hash,
    coalesce(p.prosecdef and p.proconfig = array['search_path=public']
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE'), false) as acl_ok
  from expected_rpc x
  left join pg_proc p on p.oid = to_regprocedure(x.signature)
)
select
  (select rls_ok from table_state)
    and exists (select 1 from information_schema.columns
      where table_schema='public' and table_name='participants' and column_name='photo_path')
    and to_regprocedure('public.is_member(uuid)') is not null
    and to_regprocedure('public.create_event(text,text,date,numeric,text,text,text)') is not null
    and to_regprocedure('public.join_event(text,text,text)') is not null
    and to_regprocedure('public.get_my_wishes(uuid)') is not null
    and to_regprocedure('public.draw_event(uuid)') is not null as baseline_ok,
  exists (select 1 from storage.buckets
    where id='avatars' and not public and file_size_limit=2097152
      and allowed_mime_types=array['image/jpeg'])
    and exists (select 1 from pg_class where oid=to_regclass('storage.objects') and relrowsecurity)
    and 3 = (select count(*) from pg_policies
      where schemaname='storage' and tablename='objects'
        and (policyname,cmd) in (('avatar_read','SELECT'),('avatar_insert','INSERT'),('avatar_update','UPDATE'))
        and roles = array['authenticated']::name[]) as storage_ok,
  coalesce(not has_table_privilege('anon', to_regclass('public.assignments'), 'SELECT')
    and not has_table_privilege('authenticated', to_regclass('public.assignments'), 'SELECT'), false) as assignments_private,
  (select bool_and(acl_ok and coalesce(body_hash in (old_hash,new_hash), false)) from rpc_state) as recognized,
  (select bool_and(coalesce(body_hash = new_hash, false)) from rpc_state) as current_reveal,
  (select case when body_hash=new_hash then 'CORRETTA'
    when body_hash=old_hash then 'VECCHIA' else 'NON RICONOSCIUTA' end
    from rpc_state where signature='public.set_photo(uuid)') as photo_status
\gset

\echo Schema iniziale :baseline_ok | Storage privato :storage_ok | Abbinamenti riservati :assignments_private
\echo set_photo :photo_status | Migrazione 202611300001 completa :current_reveal

\if :baseline_ok
\else
  do $$ begin raise exception 'Schema iniziale non verificato; non rieseguire le migrazioni storiche.'; end $$;
\endif
\if :storage_ok
\else
  do $$ begin raise exception 'Configurazione Storage inattesa; accesso interrotto.'; end $$;
\endif
\if :assignments_private
\else
  do $$ begin raise exception 'Accesso diretto agli abbinamenti inatteso; accesso interrotto.'; end $$;
\endif
\if :recognized
\else
  do $$ begin raise exception 'Funzioni o permessi diversi dalle versioni collaudate; nessuna modifica.'; end $$;
\endif
