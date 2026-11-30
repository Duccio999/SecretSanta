#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
mode="${1:-check}"
case "$mode" in check|apply) ;; *) echo "Modalità ammessa: check o apply." >&2; exit 2 ;; esac

diff -u <(awk '{print $2}' scripts/migrations/approved.sha256 | sort) \
  <(find supabase/migrations -maxdepth 1 -name '*.sql' -print | sort) || {
  echo "Elenco migrazioni diverso da quello collaudato. Serve una revisione esplicita." >&2
  exit 1
}
sha256sum --check --strict scripts/migrations/approved.sha256
psql -X --no-password --set=ON_ERROR_STOP=1 --set="apply=$([[ "$mode" == apply ]] && echo true || echo false)" \
  --file=scripts/migrations/release.sql
