-- Apply to a NEW dedicated Supabase project only.
create extension if not exists pgcrypto;
create table public.events (
 id uuid primary key default gen_random_uuid(), organizer_id uuid not null references auth.users(id),
 name text not null check(length(name) between 1 and 100), exchange_date date not null,
 budget numeric not null check(budget between 1 and 10000), location text not null default '' check(length(location)<=200),
 description text not null default '' check(length(description)<=1000), rules text not null default '' check(length(rules)<=2000),
 invite_code text unique not null default upper(encode(gen_random_bytes(12),'hex')),
 status text not null default 'open' check(status in ('open','closed','drawn')),created_at timestamptz not null default now()
);
create table public.participants(event_id uuid references public.events on delete cascade,user_id uuid references auth.users on delete cascade,name text not null check(length(name) between 1 and 60),avatar text not null default '🎁' check(avatar in ('🎄','🦊','⭐','🧣','🍊','🎁','☃️','🦌')),viewed boolean not null default false,primary key(event_id,user_id));
create table public.wishes(event_id uuid,user_id uuid,content text not null check(length(content)<=3000),primary key(event_id,user_id),foreign key(event_id,user_id) references public.participants on delete cascade);
create table public.exclusions(event_id uuid,giver uuid,recipient uuid,primary key(event_id,giver,recipient),foreign key(event_id,giver) references public.participants(event_id,user_id) on delete cascade,foreign key(event_id,recipient) references public.participants(event_id,user_id) on delete cascade,check(giver<>recipient));
create table public.assignments(event_id uuid,giver uuid,recipient uuid,primary key(event_id,giver),unique(event_id,recipient),foreign key(event_id,giver) references public.participants(event_id,user_id) on delete cascade,foreign key(event_id,recipient) references public.participants(event_id,user_id) on delete cascade,check(giver<>recipient));
create table public.action_limits(user_id uuid references auth.users on delete cascade,action text,window_start timestamptz not null,hits int not null,primary key(user_id,action));
alter table public.events enable row level security;
alter table public.participants enable row level security;
alter table public.wishes enable row level security;
alter table public.exclusions enable row level security;
alter table public.assignments enable row level security;
alter table public.action_limits enable row level security;
-- No direct writes. Even organizers cannot query assignment rows.
revoke all on public.events,public.participants,public.wishes,public.exclusions,public.assignments,public.action_limits from anon,authenticated;
grant select on public.events to authenticated;
create policy event_member on public.events for select to authenticated using(exists(select 1 from public.participants p where p.event_id=id and p.user_id=auth.uid()));
-- Policy uses a definer helper to avoid exposing participants.
create function public.is_member(e uuid) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from participants where event_id=e and user_id=auth.uid()) $$;
drop policy event_member on public.events;
create policy event_member on public.events for select to authenticated using(public.is_member(id));
create function public.throttle(a text,maximum int) returns void language plpgsql security definer set search_path=public as $$
declare h int;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
 insert into action_limits values(auth.uid(),a,now(),1) on conflict(user_id,action) do update set hits=case when action_limits.window_start<now()-interval '1 hour' then 1 else action_limits.hits+1 end,window_start=case when action_limits.window_start<now()-interval '1 hour' then now() else action_limits.window_start end returning hits into h;
 if h>maximum then raise exception 'Troppe richieste. Riprova più tardi.'; end if;
end $$;
create function public.create_event(event_name text,member_name text,event_date date,event_budget numeric,event_location text default '',event_description text default '',event_rules text default '') returns public.events language plpgsql security definer set search_path=public as $$
declare e events;
begin
 perform throttle('create',20);
 if event_date<current_date then raise exception 'Scegli una data futura'; end if;
 insert into events(organizer_id,name,exchange_date,budget,location,description,rules) values(auth.uid(),trim(event_name),event_date,event_budget,coalesce(event_location,''),coalesce(event_description,''),coalesce(event_rules,'')) returning * into e;
 insert into participants(event_id,user_id,name) values(e.id,auth.uid(),trim(member_name));
 return e;
end $$;
create function public.join_event(code text,member_name text,member_avatar text default '🎁') returns public.events language plpgsql security definer set search_path=public as $$
declare e events;
begin
 perform throttle('join',50);
 select * into e from events where invite_code=upper(trim(code)) for update;
 if e.id is null then return null; end if;
 if exists(select 1 from participants where event_id=e.id and user_id=auth.uid()) then return e; end if;
 if e.status<>'open' then raise exception 'Iscrizioni chiuse'; end if;
 if (select count(*) from participants where event_id=e.id)>=100 then raise exception 'Gruppo al completo (massimo 100 persone)'; end if;
 insert into participants(event_id,user_id,name,avatar) values(e.id,auth.uid(),trim(member_name),member_avatar);
 return e;
end $$;
create function public.group_members(event_id uuid) returns table(user_id uuid,name text,avatar text,viewed boolean) language plpgsql security definer set search_path=public as $$
begin
 if not is_member(event_id) then raise exception 'Accesso negato'; end if;
 return query select p.user_id,p.name,p.avatar,case when e.organizer_id=auth.uid() then p.viewed else false end from participants p join events e on e.id=p.event_id where p.event_id=group_members.event_id order by p.name;
end $$;
create function public.save_wishes(event_id uuid,content text) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_member(event_id) then raise exception 'Accesso negato'; end if;
 insert into wishes values(event_id,auth.uid(),content) on conflict on constraint wishes_pkey do update set content=excluded.content;
end $$;
create function public.add_exclusion(event_id uuid,giver uuid,recipient uuid) returns void language plpgsql security definer set search_path=public as $$
declare e events;
begin
 select * into e from events where id=event_id for update;
 if e.organizer_id is distinct from auth.uid() or e.status<>'open' then raise exception 'Operazione non consentita'; end if;
 insert into exclusions values(event_id,giver,recipient) on conflict do nothing;
end $$;
-- Randomized augmenting paths find a perfect bipartite matching, or prove impossible.
-- All generation stays inside this transaction. No client receives the mapping.
create function public.draw_event(event_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare e events; ids uuid[]; n int; owners int[]; parent int[]; seen boolean[]; queue int[]; root int; g int; r int; head int; found int; old_r int; shuffled int[];
begin
 perform throttle('draw',30);
 select * into e from events where id=event_id for update;
 if e.organizer_id is distinct from auth.uid() then raise exception 'Solo l’organizzatore può estrarre'; end if;
 if e.status='drawn' then raise exception 'Estrazione già effettuata'; end if;
 select array_agg(user_id order by gen_random_uuid()) into ids from participants where participants.event_id=draw_event.event_id;
 n:=coalesce(array_length(ids,1),0);
 if n<3 then raise exception 'Servono almeno 3 partecipanti'; end if;
 owners:=array_fill(0,array[n]);
 for root in 1..n loop
  parent:=array_fill(0,array[n]); seen:=array_fill(false,array[n]);queue:=array[root];head:=1;found:=0;
  while head<=coalesce(array_length(queue,1),0) and found=0 loop
   g:=queue[head];head:=head+1;
   select array_agg(i order by gen_random_uuid()) into shuffled from generate_series(1,n) i;
   foreach r in array shuffled loop
    if not seen[r] and g<>r and not exists(select 1 from exclusions x where x.event_id=draw_event.event_id and x.giver=ids[g] and x.recipient=ids[r]) then
     seen[r]:=true;parent[r]:=g;
     if owners[r]=0 then found:=r;exit; end if;
     queue:=array_append(queue,owners[r]);
    end if;
   end loop;
  end loop;
  if found=0 then raise exception 'Nessuna combinazione valida. Modifica le esclusioni.'; end if;
  r:=found;
  loop
   g:=parent[r];old_r:=array_position(owners,g);owners[r]:=g;
   exit when old_r is null;
   r:=old_r;
  end loop;
 end loop;
 for r in 1..n loop insert into assignments values(event_id,ids[owners[r]],ids[r]);end loop;
 update events set status='drawn' where id=event_id;
end $$;
create function public.my_recipient(event_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
 select jsonb_build_object('name',p.name,'avatar',p.avatar,'wishes',coalesce(w.content,'')) into result from assignments a join participants p on p.event_id=a.event_id and p.user_id=a.recipient left join wishes w on w.event_id=a.event_id and w.user_id=a.recipient where a.event_id=my_recipient.event_id and a.giver=auth.uid();
 if result is null then raise exception 'Risultato non disponibile'; end if;
 update participants set viewed=true where participants.event_id=my_recipient.event_id and user_id=auth.uid();
 return result;
end $$;
revoke execute on all functions in schema public from public,anon,authenticated;
grant execute on function public.is_member(uuid),public.create_event(text,text,date,numeric,text,text,text),public.join_event(text,text,text),public.group_members(uuid),public.save_wishes(uuid,text),public.add_exclusion(uuid,uuid,uuid),public.draw_event(uuid),public.my_recipient(uuid) to authenticated;
create function public.manage_event(event_id uuid,operation text,payload jsonb default '{}') returns void language plpgsql security definer set search_path=public as $$
declare e events;
begin
 select * into e from events where id=event_id for update;
 if e.organizer_id is distinct from auth.uid() then raise exception 'Accesso negato';end if;
 if operation='close' and e.status='open' then update events set status='closed' where id=event_id;
 elsif operation='reopen' and e.status='closed' then update events set status='open' where id=event_id;
 elsif operation='delete' then delete from events where id=event_id;
 elsif operation='remove' and e.status='open' then
  if (payload->>'user_id')::uuid=e.organizer_id then raise exception 'Non puoi rimuovere te stesso';end if;
  delete from participants where participants.event_id=manage_event.event_id and user_id=(payload->>'user_id')::uuid;
 elsif operation='edit' then
  update events set name=payload->>'name',exchange_date=(payload->>'exchange_date')::date,budget=(payload->>'budget')::numeric,location=coalesce(payload->>'location',''),description=coalesce(payload->>'description',''),rules=coalesce(payload->>'rules','') where id=event_id;
 elsif operation='reset' and payload->>'confirmation'='RESET' then
  delete from assignments where assignments.event_id=manage_event.event_id;
  update participants set viewed=false where participants.event_id=manage_event.event_id;
  update events set status='open',invite_code=upper(encode(gen_random_bytes(12),'hex')) where id=event_id;
 elsif operation='clear_exclusions' and e.status='open' then delete from exclusions where exclusions.event_id=manage_event.event_id;
 else raise exception 'Operazione non consentita';end if;
end $$;
revoke execute on function public.manage_event(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_event(uuid,text,jsonb) to authenticated;
alter table public.participants add column photo_path text;
drop function public.group_members(uuid);
create function public.group_members(event_id uuid) returns table(user_id uuid,name text,avatar text,viewed boolean,photo_path text) language plpgsql security definer set search_path=public as $$
begin
 if not is_member(event_id) then raise exception 'Accesso negato'; end if;
 return query select p.user_id,p.name,p.avatar,case when e.organizer_id=auth.uid() then p.viewed else false end,p.photo_path from participants p join events e on e.id=p.event_id where p.event_id=group_members.event_id order by p.name;
end $$;
create or replace function public.my_recipient(event_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
 select jsonb_build_object('name',p.name,'avatar',p.avatar,'photo_path',p.photo_path,'wishes',coalesce(w.content,'')) into result from assignments a join participants p on p.event_id=a.event_id and p.user_id=a.recipient left join wishes w on w.event_id=a.event_id and w.user_id=a.recipient where a.event_id=my_recipient.event_id and a.giver=auth.uid();
 if result is null then raise exception 'Risultato non disponibile'; end if;
 update participants set viewed=true where participants.event_id=my_recipient.event_id and user_id=auth.uid();return result;
end $$;
create function public.set_photo(event_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if not is_member(event_id) then raise exception 'Accesso negato';end if;
 update participants set photo_path=event_id::text||'/'||auth.uid()::text||'.jpg' where participants.event_id=set_photo.event_id and user_id=auth.uid();
end $$;
revoke execute on function public.group_members(uuid),public.set_photo(uuid) from public,anon;
grant execute on function public.group_members(uuid),public.set_photo(uuid) to authenticated;
create function public.get_my_wishes(event_id uuid) returns text language plpgsql security definer set search_path=public as $$
begin
 if not is_member(event_id) then raise exception 'Accesso negato';end if;
 return(select content from wishes w where w.event_id=get_my_wishes.event_id and w.user_id=auth.uid());
end $$;
revoke execute on function public.get_my_wishes(uuid) from public,anon;
grant execute on function public.get_my_wishes(uuid) to authenticated;
