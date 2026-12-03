#!/usr/bin/env bash
# click-scale-prepare.sh -- does the slow part of migration 20261126000000_click_scale.sql
# ahead of time, without stopping click writes, so that applying the migration afterwards
# only holds its locks for a fraction of a second.
#
#   scripts/sql/click-scale-prepare.sh <postgres connection URL> [--apply]
#
# Use the DIRECT connection (Supabase: db.<ref>.supabase.co:5432, or the session pooler on
# 5432), not the transaction pooler on 6543: CREATE INDEX CONCURRENTLY and the multi-statement
# transactions below need one session. Run it as the "postgres" role. Needs psql.
#
# Applied as is, the migration stops click inserts while it builds two indexes and backfills
# the rollup under LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE (measured: 7.0 s for
# 1M clicks on a 4-core sandbox; it grows linearly with the table). This script:
#
#   1. builds the two new indexes with CREATE INDEX CONCURRENTLY (no write lock; an invalid
#      leftover of an interrupted earlier attempt is dropped and rebuilt);
#   2. runs sections 1-3 of the migration file itself (helper functions, the link_click_stats
#      table and its policy, the trigger functions, rebuild_link_click_stats()): quick DDL;
#   3. backfills the rollup in two parts:
#        a. every click older than a cutoff (now - 10 minutes), with NO lock on link_clicks
#           beyond what a reader takes: the long part;
#        b. under LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE (click inserts wait):
#           the clicks from the cutoff on (an index range scan of a few minutes of clicks),
#           then the four rollup triggers are created; commit. This is the only write pause.
#      Clicks are stored with the time the request arrived and written within seconds, so no
#      click older than the cutoff can still arrive after part a has read the table;
#   4. checks, in one snapshot and without locks, that link_click_stats equals a full
#      recomputation from the raw rows (rows, counts and last-click times).
#
# Afterwards apply the migration. It finds the indexes and the triggers in place, so it skips
# the index builds and the backfill; what remains holds its locks for a fraction of a second.
# Do NOT apply it with a plain `supabase db push` while clicks are coming in: once the
# triggers exist, a click insert locks link_clicks and then link_click_stats, while the
# migration alters link_click_stats before it locks link_clicks, so the two can deadlock
# (measured: Postgres waits deadlock_timeout, 1 s, then aborts one of them; once it was a
# click). With --apply this script applies the migration itself, in one transaction that
# first takes LOCK TABLE link_clicks IN ACCESS EXCLUSIVE MODE, so nothing can deadlock with
# a click; then record it as applied:
#
#   supabase migration repair --status applied 20261126000000
#
# (and `supabase db push` applies 20261202000000 and later as usual). Measured write pause
# of --apply and of the whole rollout: docs/scaling.md.
#
# While this runs, do not update or delete individual clicks (the bot reclassification script
# scripts/backfill-bot-classification.ts is the only thing in the app that does): a change to
# an old click between parts a and b would be missed. Deleting whole links or projects is fine.
# Step 4 catches any difference; fix one with SELECT rebuild_link_click_stats(ARRAY[...]).
#
# Safe to run more than once: it stops when the rollup triggers already exist.
set -euo pipefail

URL="${1:?usage: click-scale-prepare.sh <postgres connection URL> [--apply]}"
APPLY="${2:-}"
[ -z "$APPLY" ] || [ "$APPLY" = "--apply" ] || { echo "unknown option: $APPLY" >&2; exit 2; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATION="$HERE/../../supabase/migrations/20261126000000_click_scale.sql"
CUTOFF_MINUTES="${CUTOFF_MINUTES:-10}"
LOCK_TIMEOUT="${LOCK_TIMEOUT:-5s}"

q() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -At "$URL" "$@"; }
now() { date +%s.%N; }
took() { awk -v a="$1" -v b="$(now)" 'BEGIN { printf "%.2f s", b - a }'; }

[ -f "$MIGRATION" ] || { echo "migration file not found: $MIGRATION" >&2; exit 2; }

apply_migration() {
  echo "== 5. apply $(basename "$MIGRATION") (one transaction; click writes wait from LOCK TABLE to COMMIT)"
  local t0; t0=$(now)
  PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 --single-transaction "$URL" \
    -c "SET LOCAL lock_timeout = '$LOCK_TIMEOUT'" \
    -c "LOCK TABLE public.link_clicks IN ACCESS EXCLUSIVE MODE" \
    -f "$MIGRATION" >/dev/null
  echo "   applied: $(took "$t0") (including connection setup)"
  echo "APPLIED: now run  supabase migration repair --status applied 20261126000000"
}

installed=$(q -c "SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.link_clicks'::regclass AND NOT tgisinternal AND tgname IN ('link_click_stats_insert', 'link_click_stats_update', 'link_click_stats_delete', 'link_click_stats_truncate')")
if [ "$installed" = "4" ]; then
  if [ "$APPLY" = "--apply" ]; then
    echo "the rollup triggers already exist: nothing to prepare"
    apply_migration
  else
    echo "the rollup triggers already exist: nothing to prepare (apply the migration with --apply, or it is applied already)"
  fi
  exit 0
fi
echo "link_clicks: $(q -c "SELECT count(*) FROM link_clicks") rows"

echo "== 1. indexes (CREATE INDEX CONCURRENTLY; click writes continue)"
build_index() { # name, definition
  local valid
  valid=$(q -c "SELECT i.indisvalid FROM pg_index i WHERE i.indexrelid = to_regclass('public.$1')")
  if [ "$valid" = "f" ]; then
    echo "   $1 is an invalid leftover of an interrupted build: dropping it"
    q -c "DROP INDEX CONCURRENTLY IF EXISTS public.$1"
  fi
  local t0; t0=$(now)
  q -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS $1 ON public.link_clicks $2"
  echo "   $1: $(took "$t0")"
}
build_index idx_link_clicks_link_time_type "(link_id, clicked_at DESC) INCLUDE (traffic_type)"
build_index idx_link_clicks_link_visitor_time "(link_id, visitor_hash, clicked_at DESC) INCLUDE (traffic_type)"

echo "== 2. functions, rollup table, trigger functions (sections 1-3 of the migration)"
t0=$(now)
awk '/^-- 1\. Shared helpers/ { on = 1 } /^-- 4\. New indexes/ { exit } on' "$MIGRATION" \
  | sed '$d' >"${TMPDIR:-/tmp}/click-scale-sections-1-3.$$.sql"
lines=$(wc -l <"${TMPDIR:-/tmp}/click-scale-sections-1-3.$$.sql")
[ "$lines" -gt 400 ] || { echo "could not extract sections 1-3 from $MIGRATION ($lines lines)" >&2; exit 1; }
PGOPTIONS="-c client_min_messages=warning -c lock_timeout=$LOCK_TIMEOUT" \
  psql -X -q -v ON_ERROR_STOP=1 --single-transaction "$URL" -f "${TMPDIR:-/tmp}/click-scale-sections-1-3.$$.sql" >/dev/null
rm -f "${TMPDIR:-/tmp}/click-scale-sections-1-3.$$.sql"
echo "   done: $(took "$t0")"

[ "$(q -c "SELECT count(*) FROM link_click_stats")" = "0" ] \
  || { echo "link_click_stats is not empty but the triggers do not exist: an earlier run stopped half way. Empty it (TRUNCATE link_click_stats) and run this again." >&2; exit 1; }

DIMS_SELECT="SELECT c.link_id, d.dim, d.day, c.traffic_type, d.value,
         count(*) AS clicks, max(coalesce(c.clicked_at, '-infinity')) AS last_click_at
  FROM link_clicks c
  JOIN links l ON l.id = c.link_id
  CROSS JOIN LATERAL linkto_click_dims(
    c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
    c.country, c.state, c.city, c.device_type, c.browser, c.os,
    c.referrer, c.bot_reason) d"
cutoff=$(q -c "SELECT (now() - interval '$CUTOFF_MINUTES minutes')::text")

echo "== 3a. backfill of the clicks before $cutoff (no write lock)"
t0=$(now)
q <<SQL
SET work_mem = '64MB';
BEGIN;
CREATE TEMP TABLE click_scale_backfill ON COMMIT DROP AS
$DIMS_SELECT
  WHERE c.clicked_at < '$cutoff'::timestamptz
  GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value;
-- Rows of links deleted in the meantime are left out (their rollup would cascade away).
INSERT INTO link_click_stats (link_id, dim, day, traffic_type, value, clicks, last_click_at)
SELECT b.link_id, b.dim, b.day, b.traffic_type, b.value, b.clicks, b.last_click_at
FROM click_scale_backfill b
WHERE EXISTS (SELECT 1 FROM links l WHERE l.id = b.link_id)
ORDER BY b.link_id, b.dim, b.day, b.traffic_type, b.value;
COMMIT;
SQL
echo "   $(q -c "SELECT count(*) FROM link_click_stats") rollup rows: $(took "$t0")"

echo "== 3b. the last $CUTOFF_MINUTES minutes and the triggers (click writes wait)"
t0=$(now)
q <<SQL
BEGIN;
SET LOCAL lock_timeout = '$LOCK_TIMEOUT';
LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO link_click_stats AS s (link_id, dim, day, traffic_type, value, clicks, last_click_at)
$DIMS_SELECT
  WHERE c.clicked_at >= '$cutoff'::timestamptz OR c.clicked_at IS NULL
  GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value
  ORDER BY c.link_id, d.dim, d.day, c.traffic_type, d.value
ON CONFLICT (link_id, dim, day, traffic_type, value) DO UPDATE
  SET clicks = s.clicks + EXCLUDED.clicks,
      last_click_at = greatest(s.last_click_at, EXCLUDED.last_click_at);
-- The same four statements as section 5 of the migration.
CREATE OR REPLACE TRIGGER link_click_stats_insert
  AFTER INSERT ON link_clicks
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION link_click_stats_on_insert();
CREATE OR REPLACE TRIGGER link_click_stats_update
  AFTER UPDATE ON link_clicks
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION link_click_stats_on_update();
CREATE OR REPLACE TRIGGER link_click_stats_delete
  AFTER DELETE ON link_clicks
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION link_click_stats_on_delete();
CREATE OR REPLACE TRIGGER link_click_stats_truncate
  AFTER TRUNCATE ON link_clicks
  FOR EACH STATEMENT EXECUTE FUNCTION link_click_stats_on_truncate();
COMMIT;
SQL
echo "   triggers installed; write pause: $(took "$t0") (including connection setup)"
q -c "ANALYZE link_click_stats"

echo "== 4. check: link_click_stats = recomputation from the raw rows (one snapshot, no locks)"
t0=$(now)
diff=$(q <<SQL
SET work_mem = '64MB';
BEGIN ISOLATION LEVEL REPEATABLE READ;
CREATE TEMP TABLE click_scale_check ON COMMIT DROP AS
$DIMS_SELECT
  GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value;
SELECT (SELECT count(*) FROM (SELECT link_id, dim, day, traffic_type, value, clicks, last_click_at FROM click_scale_check
                              EXCEPT ALL
                              SELECT link_id, dim, day, traffic_type, value, clicks, last_click_at FROM link_click_stats) a)
       || ' ' ||
       (SELECT count(*) FROM (SELECT link_id, dim, day, traffic_type, value, clicks, last_click_at FROM link_click_stats
                              EXCEPT ALL
                              SELECT link_id, dim, day, traffic_type, value, clicks, last_click_at FROM click_scale_check) b)
       || ' ' ||
       coalesce((SELECT string_agg(DISTINCT x.link_id::text, ',') FROM (
          (SELECT link_id, dim, day, traffic_type, value, clicks FROM click_scale_check
           EXCEPT SELECT link_id, dim, day, traffic_type, value, clicks FROM link_click_stats)
          UNION
          (SELECT link_id, dim, day, traffic_type, value, clicks FROM link_click_stats
           EXCEPT SELECT link_id, dim, day, traffic_type, value, clicks FROM click_scale_check)) x), '-');
COMMIT;
SQL
)
read -r missing extra links <<<"$(echo "$diff" | tail -1)"
echo "   $(took "$t0"): $missing rows missing from the rollup, $extra rows it should not have"
if [ "$missing" != "0" ] || [ "$extra" != "0" ]; then
  echo "   links whose counts differ: $links"
  echo "   fix with: SELECT rebuild_link_click_stats('{$links}'::uuid[]);  (a link whose only difference is last_click_at needs it too)"
  exit 1
fi
if [ "$APPLY" = "--apply" ]; then
  apply_migration
else
  echo "PREPARED: apply the migration now with this script and --apply (it skips the index builds and the backfill)."
fi
