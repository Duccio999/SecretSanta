-- Keep the existing API signatures and return shape.
-- Serialize a reveal with organizer reset/delete. The organizer RPC already
-- locks this same event row before changing its assignments.
create or replace function public.my_recipient(event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  result jsonb;
begin
  if current_user_id is null then
    raise exception 'Accesso richiesto';
  end if;

  perform 1
  from events e
  where e.id = my_recipient.event_id
    and e.status = 'drawn'
    and is_member(e.id)
  for share;

  if not found then
    raise exception 'Risultato non disponibile';
  end if;

  select jsonb_build_object(
    'name', p.name, 'avatar', p.avatar, 'photo_path', p.photo_path,
    'wishes', coalesce(w.content, '')
  )
  into result
  from assignments a
  join participants p on p.event_id = a.event_id and p.user_id = a.recipient
  left join wishes w on w.event_id = p.event_id and w.user_id = p.user_id
  where a.event_id = my_recipient.event_id and a.giver = current_user_id;

  if result is null then
    raise exception 'Risultato non disponibile';
  end if;

  update participants p
  set viewed = true
  where p.event_id = my_recipient.event_id and p.user_id = current_user_id;
  return result;
end;
$$;

-- The viewer's own state lets the UI skip the animation after switching device.
-- Other participants' state remains visible only to the organizer.
create or replace function public.group_members(event_id uuid)
returns table(user_id uuid, name text, avatar text, viewed boolean, photo_path text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not is_member(event_id) then
    raise exception 'Accesso negato';
  end if;

  return query
    select p.user_id, p.name, p.avatar,
           case when p.user_id = auth.uid() or e.organizer_id = auth.uid()
                then p.viewed else false end,
           p.photo_path
    from participants p
    join events e on e.id = p.event_id
    where p.event_id = group_members.event_id
    order by p.name;
end;
$$;

revoke execute on function public.my_recipient(uuid), public.group_members(uuid) from public, anon;
grant execute on function public.my_recipient(uuid), public.group_members(uuid) to authenticated;

-- Disambiguate the parameter from participants.event_id on existing installs.
create or replace function public.set_photo(event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if not is_member(set_photo.event_id) then
    raise exception 'Accesso negato';
  end if;

  update participants p
  set photo_path = set_photo.event_id::text || '/' || current_user_id::text || '.jpg'
  where p.event_id = set_photo.event_id and p.user_id = current_user_id;
end;
$$;

revoke execute on function public.set_photo(uuid) from public, anon;
grant execute on function public.set_photo(uuid) to authenticated;

-- Supabase can place pgcrypto outside public. Use the built-in UUID generator
-- for replacement invite codes without taking a dependency on its schema.
create or replace function public.manage_event(event_id uuid, operation text, payload jsonb default '{}')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_event events;
  target_user uuid;
begin
  select * into current_event from events where id = event_id for update;
  if not found or current_event.organizer_id is distinct from auth.uid() then
    raise exception 'Accesso negato';
  end if;

  if operation = 'close' and current_event.status = 'open' then
    update events set status = 'closed' where id = event_id;
  elsif operation = 'reopen' and current_event.status = 'closed' then
    update events set status = 'open' where id = event_id;
  elsif operation = 'delete' then
    delete from events where id = event_id;
  elsif operation = 'remove' and current_event.status = 'open' then
    target_user := (payload->>'user_id')::uuid;
    if target_user = current_event.organizer_id then
      raise exception 'Non puoi rimuovere te stesso';
    end if;
    delete from participants p where p.event_id = manage_event.event_id and p.user_id = target_user;
  elsif operation = 'edit' then
    update events
    set name = payload->>'name',
        exchange_date = (payload->>'exchange_date')::date,
        budget = (payload->>'budget')::numeric,
        location = coalesce(payload->>'location', ''),
        description = coalesce(payload->>'description', ''),
        rules = coalesce(payload->>'rules', '')
    where id = event_id;
  elsif operation = 'reset' and payload->>'confirmation' = 'RESET' then
    delete from assignments a where a.event_id = manage_event.event_id;
    update participants p set viewed = false where p.event_id = manage_event.event_id;
    update events set status = 'open',
      invite_code = upper(replace(pg_catalog.gen_random_uuid()::text, '-', ''))
    where id = event_id;
  elsif operation = 'clear_exclusions' and current_event.status = 'open' then
    delete from exclusions x where x.event_id = manage_event.event_id;
  else
    raise exception 'Operazione non consentita';
  end if;
end;
$$;

revoke execute on function public.manage_event(uuid,text,jsonb) from public, anon;
grant execute on function public.manage_event(uuid,text,jsonb) to authenticated;
