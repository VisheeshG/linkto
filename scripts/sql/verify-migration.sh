#!/usr/bin/env bash
# verify-migration.sh -- migration safety of supabase/migrations/20261126000000_click_scale.sql
#
#   scripts/sql/verify-migration.sh <seeded database> [output directory]
#
# <seeded database> must hold every EARLIER migration plus data (the dev stack's seed.sql and
# seed-viral.sql, at least 1M clicks for a meaningful lock time) and must NOT have this
# migration yet. It is only used as a template; nothing in it is changed. No session may be
# connected to it while the script runs.
#
# What it does (databases <seeded>_vm_empty and <seeded>_vm are dropped and recreated):
#   1. empty database: bootstrap + all earlier migrations, then the migration, twice
#   2. seeded copy: RLS check before, the migration with per-statement timing while two probes
#      record for how long writers (ROW EXCLUSIVE) and readers (ACCESS SHARE) cannot get at
#      link_clicks, then the migration a second time
#   3. after: rollup = brute force, RLS check again (behaviour lines must be identical),
#      and the old app's statements (legacy-paths.sql)
#
# Environment: PGHOST (127.0.0.1), PGPORT (54322), PGUSER (postgres), DEVSTACK (directory with
# bootstrap.sql; default: the dev stack next to this checkout's scratchpad, see below).
set -euo pipefail

SRC="${1:?usage: verify-migration.sh <seeded database> [output directory]}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
OUT="${2:-$PWD/verify-migration-out}"
DEVSTACK="${DEVSTACK:?set DEVSTACK to the directory that contains bootstrap.sql}"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-54322}" PGUSER="${PGUSER:-postgres}"
MIGRATION="$REPO/supabase/migrations/20261126000000_click_scale.sql"
EMPTY="${SRC}_vm_empty"
COPY="${SRC}_vm"
mkdir -p "$OUT"

q() { psql -X -v ON_ERROR_STOP=1 -At "$@"; }
now() { date +%s.%N; }
elapsed() { awk -v a="$1" -v b="$2" 'BEGIN { printf "%.2f", b - a }'; }
apply() { # database, file
  PGOPTIONS="-c client_min_messages=warning" psql -X -v ON_ERROR_STOP=1 -q --single-transaction -d "$1" -f "$2" >/dev/null
}
fail() { echo "FAIL: $*"; exit 1; }

echo "== 1. empty database ($EMPTY)"
q -d postgres -c "DROP DATABASE IF EXISTS \"$EMPTY\" WITH (FORCE)" -c "CREATE DATABASE \"$EMPTY\" TEMPLATE template0 ENCODING 'UTF8'" >/dev/null
apply "$EMPTY" "$DEVSTACK/bootstrap.sql"
for f in "$REPO"/supabase/migrations/*.sql; do
  [ "$f" = "$MIGRATION" ] && continue
  apply "$EMPTY" "$f"
done
t0=$(now); apply "$EMPTY" "$MIGRATION"; t1=$(now)
echo "first run on the empty database: $(elapsed "$t0" "$t1") s"
t0=$(now); apply "$EMPTY" "$MIGRATION"; t1=$(now)
echo "second run on the empty database: $(elapsed "$t0" "$t1") s"
[ "$(q -d "$EMPTY" -c "SELECT count(*) FROM link_click_stats")" = "0" ] || fail "rollup not empty on an empty database"
echo "indexes on link_clicks: $(q -d "$EMPTY" -c "SELECT string_agg(indexname, ', ' ORDER BY indexname) FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'link_clicks'")"
echo "triggers on link_clicks: $(q -d "$EMPTY" -c "SELECT string_agg(tgname, ', ' ORDER BY tgname) FROM pg_trigger WHERE tgrelid = 'public.link_clicks'::regclass AND NOT tgisinternal")"

echo
echo "== 2. seeded copy ($COPY, from template $SRC)"
q -d postgres -c "DROP DATABASE IF EXISTS \"$COPY\" WITH (FORCE)" -c "CREATE DATABASE \"$COPY\" TEMPLATE \"$SRC\"" >/dev/null
[ "$(q -d "$COPY" -c "SELECT to_regclass('public.link_click_stats') IS NULL")" = "t" ] || fail "$SRC already has the migration"
echo "link_clicks rows: $(q -d "$COPY" -c "SELECT count(*) FROM link_clicks"), size with indexes: $(q -d "$COPY" -c "SELECT pg_size_pretty(pg_total_relation_size('link_clicks'))"), indexes: $(q -d "$COPY" -c "SELECT count(*) FROM pg_indexes WHERE tablename = 'link_clicks'")"

psql -X -d "$COPY" -f "$HERE/rls-check.sql" >"$OUT/rls-before.txt" 2>&1

# Probes: every ~50 ms try to take the lock a click insert / a dashboard query needs, without
# waiting. "blocked" lines between the first and the last failure = how long that kind of
# statement would have had to wait.
probe() { # mode, file
  while [ ! -e "$OUT/stop-probes" ]; do
    t=$(now)
    if psql -X -q -d "$COPY" -c "BEGIN; LOCK TABLE link_clicks IN $1 MODE NOWAIT; COMMIT;" >/dev/null 2>&1; then
      echo "$t free" >>"$2"
    else
      echo "$t blocked" >>"$2"
    fi
    sleep 0.03
  done
}
rm -f "$OUT/stop-probes" "$OUT/probe-writers.log" "$OUT/probe-readers.log"
probe "ROW EXCLUSIVE" "$OUT/probe-writers.log" &
probe "ACCESS SHARE" "$OUT/probe-readers.log" &
sleep 1

t0=$(now)
PGOPTIONS="-c client_min_messages=warning" psql -X -v ON_ERROR_STOP=1 --single-transaction -d "$COPY" \
  -c '\timing on' -f "$MIGRATION" >"$OUT/migration-first-run.log" 2>&1
t1=$(now)
sleep 1
touch "$OUT/stop-probes"; wait
window() { # probe log -> seconds between first and last "blocked" (plus one probe interval)
  awk '$2 == "blocked" { if (!n) first = $1; last = $1; n++ }
       END { if (n) printf "%.2f s (%d failed probes)", last - first + 0.05, n; else printf "0 s (never blocked)" }' "$1"
}
echo "first run on the seeded copy: $(elapsed "$t0" "$t1") s in one transaction"
echo "click writes had to wait for: $(window "$OUT/probe-writers.log")"
echo "reads had to wait for:        $(window "$OUT/probe-readers.log")"
echo "slowest statements of the migration (ms):"
grep -B1 '^Time:' "$OUT/migration-first-run.log" | awk '
  /^Time:/ { if ($2 + 0 >= 100) printf "  %10.0f  %s\n", $2, prev; next } { prev = $0 }' | sort -rn | head -8

before_rows=$(q -d "$COPY" -c "SELECT count(*) || ' rows, newest xmin ' || max(xmin::text::bigint) FROM link_click_stats")
t0=$(now); apply "$COPY" "$MIGRATION"; t1=$(now)
after_rows=$(q -d "$COPY" -c "SELECT count(*) || ' rows, newest xmin ' || max(xmin::text::bigint) FROM link_click_stats")
echo "second run on the seeded copy: $(elapsed "$t0" "$t1") s"
[ "$before_rows" = "$after_rows" ] || fail "the second run rewrote the rollup ($before_rows -> $after_rows)"
echo "rollup untouched by the second run: $after_rows"
echo "indexes on link_clicks: $(q -d "$COPY" -c "SELECT string_agg(indexname, ', ' ORDER BY indexname) FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'link_clicks'")"
echo "link_clicks size with indexes: $(q -d "$COPY" -c "SELECT pg_size_pretty(pg_total_relation_size('link_clicks'))"); rollup: $(q -d "$COPY" -c "SELECT pg_size_pretty(pg_total_relation_size('link_click_stats'))")"

echo
echo "== 3. after the migration"
# The backfilled rollup against a plain GROUP BY of the raw rows, per link, day and traffic type.
mismatch=$(q -d "$COPY" <<'SQL'
WITH raw AS (
  SELECT link_id, (clicked_at AT TIME ZONE 'Asia/Kolkata')::date AS day, traffic_type,
         count(*) AS clicks, max(clicked_at) AS last_click_at
  FROM link_clicks GROUP BY 1, 2, 3
), rolled AS (
  SELECT link_id, day, traffic_type, clicks, last_click_at FROM link_click_stats WHERE dim = 'total'
)
SELECT (SELECT count(*) FROM (TABLE raw EXCEPT TABLE rolled) a)
     + (SELECT count(*) FROM (TABLE rolled EXCEPT TABLE raw) b);
SQL
)
[ "$mismatch" = "0" ] || fail "backfilled daily totals differ from the raw rows in $mismatch rows"
echo "backfilled daily totals = GROUP BY of the raw rows (0 differing rows)"
per_dim=$(q -d "$COPY" -c "SELECT count(*) FROM (SELECT link_id, dim, sum(clicks) AS n FROM link_click_stats WHERE dim <> 'reason' GROUP BY 1, 2) s JOIN (SELECT link_id, count(*) AS n FROM link_clicks GROUP BY 1) r USING (link_id) WHERE s.n <> r.n")
[ "$per_dim" = "0" ] || fail "$per_dim (link, dimension) pairs do not add up to the link's clicks"
echo "every dimension of every link adds up to the link's click count"

psql -X -d "$COPY" -f "$HERE/rls-check.sql" >"$OUT/rls-after.txt" 2>&1
if diff <(grep '^BEHAVIOUR' "$OUT/rls-before.txt") <(grep '^BEHAVIOUR' "$OUT/rls-after.txt") >"$OUT/rls-behaviour.diff"; then
  echo "RLS behaviour: $(grep -c '^BEHAVIOUR' "$OUT/rls-after.txt") checks, identical before and after"
else
  cat "$OUT/rls-behaviour.diff"; fail "RLS behaviour changed"
fi
echo "after-only checks:"; grep '^AFTER' "$OUT/rls-after.txt" | sed 's/^/  /'
for f in before after; do
  echo "count(*) as authenticated, $f (ms): $(awk '/^Time:/ { printf "%s ", $2 }' "$OUT/rls-$f.txt")"
  echo "  plan: $(grep -m1 -E 'Filter: |Index Cond: .*SubPlan' "$OUT/rls-$f.txt" | sed 's/^ *//')$(grep -q 'InitPlan' "$OUT/rls-$f.txt" && echo ' + InitPlan (auth.uid() once)')"
done

psql -X -v ON_ERROR_STOP=1 -d "$COPY" -f "$HERE/legacy-paths.sql" >"$OUT/legacy-paths.txt" 2>&1 || { tail -20 "$OUT/legacy-paths.txt"; fail "legacy statements"; }
grep '^LEGACY' "$OUT/legacy-paths.txt" | sed 's/^/  /'
if grep -q 'Seq Scan on link_clicks' "$OUT/legacy-paths.txt"; then
  fail "an old app statement now scans link_clicks sequentially (see $OUT/legacy-paths.txt)"
fi
echo "no old app statement scans link_clicks sequentially"
echo
echo "ALL MIGRATION CHECKS PASSED (details in $OUT)"
