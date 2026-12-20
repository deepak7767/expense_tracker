#!/usr/bin/env bash
# Runs supabase-schema.sql and the habits tests against plain local Postgres (no Supabase needed).
# Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run-habits-tests.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="habits_test_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
export PGDATABASE="$DB" PGOPTIONS="-c client_min_messages=notice"
PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -f supabase/tests/stubs.sql
PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -f supabase-schema.sql
PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -f supabase-schema.sql   # re-running must be safe
psql -q -t -A -o /dev/null -v ON_ERROR_STOP=1 -f supabase/tests/habits_test.sql
