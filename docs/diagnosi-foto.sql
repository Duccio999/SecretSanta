-- Controllo in sola lettura per Supabase SQL Editor. Non mostra dati utente.
with expected_tables(name) as (
  values ('events'), ('participants'), ('assignments'), ('wishes'), ('exclusions'), ('action_limits')
), expected_rpc(signature) as (
  values ('public.create_event(text,text,date,numeric,text,text,text)'),
    ('public.join_event(text,text,text)'), ('public.draw_event(uuid)'),
    ('public.get_my_wishes(uuid)'), ('public.my_recipient(uuid)'),
    ('public.group_members(uuid)'), ('public.set_photo(uuid)'),
    ('public.manage_event(uuid,text,jsonb)')
), expected_revision(signature, marker) as (
  values ('public.my_recipient(uuid)', 'for share'),
    ('public.group_members(uuid)', 'p.user_id = auth.uid() or'),
    ('public.set_photo(uuid)', 'photo_path = set_photo.event_id::text'),
    ('public.manage_event(uuid,text,jsonb)', 'pg_catalog.gen_random_uuid()')
), checks(pass) as (
  select count(*) = 6
    and bool_and(coalesce(c.relrowsecurity, false))
  from expected_tables t
  left join pg_class c on c.oid = to_regclass('public.' || t.name)
), revision as (
  select count(*) filter (
    where strpos(lower(regexp_replace(coalesce(pg_get_functiondef(to_regprocedure(signature)), ''), '[[:space:]]+', ' ', 'g')), marker) > 0
  ) as matches
  from expected_revision
)
select * from (
  select 1 as ordine, '202611290001 · schema e funzioni' as controllo,
    case when (select pass from checks)
      and not exists (select 1 from expected_rpc where to_regprocedure(signature) is null)
      and exists (
        select 1 from information_schema.columns
        where table_schema='public' and table_name='participants' and column_name='photo_path'
      )
    then 'OK' else 'DA VERIFICARE' end as esito
  union all
  select 2, '202611290002 · Storage privato',
    case when exists (
      select 1 from storage.buckets
      where id='avatars' and not public
        and file_size_limit=2097152 and allowed_mime_types=array['image/jpeg']
    ) and 3 = (
      select count(*) from pg_policies where schemaname='storage' and tablename='objects'
        and policyname in ('avatar_read','avatar_insert','avatar_update')
    ) then 'OK' else 'DA VERIFICARE' end
  union all
  select 3, '202611300001 · correzioni redesign',
    case matches when 4 then 'OK' when 0 then 'MANCANTE' else 'PARZIALE' end
  from revision
  union all
  select 4, 'Lettura diretta degli abbinamenti',
    case when to_regclass('public.assignments') is not null
      and not has_table_privilege('anon', to_regclass('public.assignments'), 'SELECT')
      and not has_table_privilege('authenticated', to_regclass('public.assignments'), 'SELECT')
    then 'NEGATA · OK' else 'DA VERIFICARE' end
) results
order by ordine;

-- Individua in modo esplicito la variante della funzione di collegamento.
with definition as (
  select pg_get_functiondef(to_regprocedure('public.set_photo(uuid)')) as body
)
select case
  when body is null then 'ASSENTE'
  when body like '%photo_path = set_photo.event_id::text%' then 'CORRETTA'
  when body ~ 'photo_path[[:space:]]*=[[:space:]]*event_id::text' then 'VECCHIA: event_id ambiguo'
  else 'PERSONALIZZATA: da verificare'
end as set_photo from definition;

select policyname, cmd, roles
from pg_policies
where schemaname='storage' and tablename='objects'
  and policyname in ('avatar_read','avatar_insert','avatar_update')
order by policyname;

-- Mostra soltanto conteggi, senza nomi, URL o indirizzi.
select count(*) as foto_nel_bucket,
  count(*) filter (where p.photo_path=o.name) as foto_collegate,
  count(*) filter (where p.photo_path is distinct from o.name) as foto_non_collegate
from storage.objects o
left join public.participants p on o.name = p.event_id::text || '/' || p.user_id::text || '.jpg'
where o.bucket_id='avatars';
