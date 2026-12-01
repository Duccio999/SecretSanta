select (
  not exists (select 1 from public.events)
  and not exists (select 1 from public.participants)
  and not exists (select 1 from public.wishes)
  and not exists (select 1 from public.assignments)
  and not exists (select 1 from public.exclusions)
  and not exists (select 1 from public.action_limits)
  and not exists (select 1 from auth.users)
  and not exists (select 1 from auth.sessions)
  and not exists (select 1 from auth.refresh_tokens)
  and not exists (select 1 from auth.identities)
  and not exists (select 1 from auth.one_time_tokens)
  and not exists (select 1 from auth.mfa_factors)
  and not exists (select 1 from storage.objects)) as is_empty

\gset
\if :is_empty
\else
  do $$ begin raise exception 'RESET_RESIDUAL_DATA'; end $$;
\endif
