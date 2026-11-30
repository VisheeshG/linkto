#!/usr/bin/env bash
# new-database.sh -- (re)creates an empty scratch database with the dev stack's bootstrap and
# every migration of this checkout, each file in one transaction. Used for the concurrency
# check and for ad-hoc experiments.
#
#   DEVSTACK=<dev stack dir> scripts/sql/new-database.sh <database name>
#
# Environment: PGHOST (127.0.0.1), PGPORT (54322), PGUSER (postgres). The database is dropped
# first if it exists; refuses the names "linkto" and "postgres".
set -euo pipefail
DB="${1:?usage: new-database.sh <database name>}"
case "$DB" in linkto|postgres|template0|template1) echo "refusing to recreate $DB" >&2; exit 2 ;; esac
DEVSTACK="${DEVSTACK:?set DEVSTACK to the directory that contains bootstrap.sql}"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-postgres}"
export PGOPTIONS="-c client_min_messages=warning"
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)" \
  -c "CREATE DATABASE \"$DB\" TEMPLATE template0 ENCODING 'UTF8'"
psql -X -q -v ON_ERROR_STOP=1 --single-transaction -d "$DB" -f "$DEVSTACK/bootstrap.sql" >/dev/null
for f in "$REPO"/supabase/migrations/*.sql; do
  psql -X -q -v ON_ERROR_STOP=1 --single-transaction -d "$DB" -f "$f" >/dev/null
done
echo "$DB: $(ls "$REPO"/supabase/migrations/*.sql | wc -l) migrations applied"
