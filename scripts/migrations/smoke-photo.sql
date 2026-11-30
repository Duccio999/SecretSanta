-- Exercise the actual RPC and Storage SELECT policy with an existing object.
-- A nested transaction rolls back the link and the temporary caller identity.
do $smoke$
declare
  candidate record;
  visible boolean;
  linked boolean;
  previous_path text;
begin
  select p.event_id, p.user_id, p.photo_path, o.name
    into candidate
  from public.participants p
  join storage.objects o on o.bucket_id='avatars'
    and o.name=p.event_id::text || '/' || p.user_id::text || '.jpg'
  order by (p.photo_path is null) desc, p.event_id, p.user_id
  limit 1;
  if not found then
    perform set_config('secretsanta.photo_smoke', 'SALTATO: nessuna foto compatibile nel bucket', true);
    return;
  end if;
  begin
    perform set_config('request.jwt.claim.sub', candidate.user_id::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object(
      'sub', candidate.user_id, 'role', 'authenticated'
    )::text, true);
    execute 'set local role authenticated';
    select exists(select 1 from storage.objects where bucket_id='avatars' and name=candidate.name)
      into visible;
    if not visible then
      raise exception 'La policy Storage nega la foto al partecipante.';
    end if;
    perform public.set_photo(candidate.event_id);
    select exists(select 1 from public.group_members(candidate.event_id) member
      where member.user_id=candidate.user_id and member.photo_path=candidate.name)
      into linked;
    if not linked then
      raise exception 'set_photo non ha salvato il percorso atteso.';
    end if;
    execute 'reset role';
    raise sqlstate 'Z0001' using message = 'Rollback intenzionale del controllo foto';
  exception when sqlstate 'Z0001' then
    null;
  end;
  select p.photo_path into previous_path from public.participants p
    where p.event_id=candidate.event_id and p.user_id=candidate.user_id;
  if previous_path is distinct from candidate.photo_path then
    raise exception 'Il controllo foto non ha ripristinato il percorso originale.';
  end if;
  perform set_config('secretsanta.photo_smoke', 'OK: RPC e lettura privata verificate; collegamento di prova annullato', true);
end;
$smoke$;
select current_setting('secretsanta.photo_smoke') as photo_smoke \gset
