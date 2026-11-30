\set QUIET on
\if :apply
  begin isolation level repeatable read;
\else
  begin isolation level repeatable read read only;
\endif
set local statement_timeout = '45s';
set local lock_timeout = '5s';

\if :apply
  select pg_try_advisory_xact_lock(20261130, 1) as migration_lock \gset
  \if :migration_lock
  \else
    do $$ begin raise exception 'Migrazione già in corso; riprova dopo la sua conclusione.'; end $$;
  \endif
\endif

select to_regclass('supabase_migrations.schema_migrations') is not null as has_cli_ledger \gset
\if :has_cli_ledger
  select version as registrata_nella_cli
  from supabase_migrations.schema_migrations
  where version in ('202611290001','202611290002','202611300001')
  order by version;
\else
  \echo Registro CLI assente. Verifico lo schema effettivo.
\endif
\ir catalog.sql
\if :apply
  \if :current_reveal
    \set migration_result 'già applicata; nessun aggiornamento dello schema'
  \else
    \ir fingerprint.sql
    \set before_protected :protected_fingerprint
    \ir ../../supabase/migrations/202611300001_reveal_state.sql
    \ir catalog.sql
    \if :current_reveal
    \else
      do $$ begin raise exception 'Verifica della migrazione fallita; rollback.'; end $$;
    \endif
    \ir fingerprint.sql
    select :'before_protected' = :'protected_fingerprint' as protected_unchanged \gset
    \if :protected_unchanged
    \else
      do $$ begin raise exception 'Dati o policy divergono dal controllo iniziale; rollback.'; end $$;
    \endif
    \set migration_result 'applicata; dati e policy verificati e invariati'
  \endif
  \ir smoke-photo.sql
\else
  \set migration_result 'controllo in sola lettura'
\endif
commit;
\echo ::notice::set_photo :photo_status | Migrazione 202611300001 :migration_result
\if :apply
  \echo ::notice::Prova foto sul database :photo_smoke
\endif
