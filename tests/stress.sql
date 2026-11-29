\set ON_ERROR_STOP on
-- Test many group sizes and matching validity on real PostgreSQL.
do $$ declare k int; e uuid; u uuid; cnt int;begin
 for k in 3..40 loop
  u:=gen_random_uuid();insert into auth.users values(u);perform set_config('request.jwt.claim.sub',u::text,true);
  insert into events(organizer_id,name,exchange_date,budget) values(u,'Stress','2027-12-24',25) returning id into e;
  insert into participants(event_id,user_id,name) values(e,u,'Owner');
  for cnt in 2..k loop u:=gen_random_uuid();insert into auth.users values(u);insert into participants(event_id,user_id,name) values(e,u,'Member');end loop;
  select organizer_id into u from events where id=e;perform set_config('request.jwt.claim.sub',u::text,true);
  -- Restrict to a guaranteed valid cycle, requiring paths to find it.
  with ranked as(select user_id,row_number() over(order by user_id) rn from participants where event_id=e)
  insert into exclusions select e,a.user_id,b.user_id from ranked a cross join ranked b where a.user_id<>b.user_id and b.rn<>a.rn%k+1;
  perform draw_event(e);
  if (select count(*) from assignments where event_id=e)<>k then raise exception 'Bad matching for %',k;end if;
  if exists(select 1 from assignments a join exclusions x using(event_id,giver,recipient) where a.event_id=e) then raise exception 'Exclusion violated';end if;
 end loop;
end $$;
select '38 CONSTRAINED GROUPS PASSED' as result;
