#!/usr/bin/env bash
# time-report.sh -- p50 of click_report() variants on the seed-viral link (1,000,000 clicks), called
# as role "authenticated" with the demo user's JWT claims, i.e. the way the dashboard calls it.
#
#   scripts/sql/time-report.sh <database> [runs per variant, default 3] [function, default click_report]
#
# Needs the dev stack's seed.sql and seed-viral.sql in <database>; PGHOST/PGPORT/PGUSER default to
# the dev stack (127.0.0.1:54322, postgres). Read only.
DB=${1:?usage: time-report.sh <database> [runs] [function]}; RUNS=${2:-3}; FN=${3:-click_report}
L="'{00000000-0000-4000-8000-0000000d9901}'::uuid[]"
D30="((now() at time zone 'Asia/Kolkata')::date - 29)"
declare -a NAMES=(
 "all-time unfiltered" "all-time creator" "all-time country" "all-time device" "all-time creator+human"
 "30d unfiltered" "30d creator" "30d country" "30d device"
 "all-time country NY tz"
)
declare -a ARGS=(
 "$L, null, null, 'Asia/Kolkata', false, '{}'"
 "$L, null, null, 'Asia/Kolkata', false, '{\"creator\":\"brewwithbala\"}'"
 "$L, null, null, 'Asia/Kolkata', false, '{\"country\":\"India\"}'"
 "$L, null, null, 'Asia/Kolkata', false, '{\"device\":\"mobile\"}'"
 "$L, null, null, 'Asia/Kolkata', true, '{\"creator\":\"brewwithbala\"}'"
 "$L, $D30, null, 'Asia/Kolkata', false, '{}'"
 "$L, $D30, null, 'Asia/Kolkata', false, '{\"creator\":\"brewwithbala\"}'"
 "$L, $D30, null, 'Asia/Kolkata', false, '{\"country\":\"India\"}'"
 "$L, $D30, null, 'Asia/Kolkata', false, '{\"device\":\"mobile\"}'"
 "$L, null, null, 'America/New_York', false, '{\"country\":\"India\"}'"
)
for i in "${!NAMES[@]}"; do
  sql="BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claims', '{\"sub\":\"00000000-0000-4000-8000-0000000000a1\",\"role\":\"authenticated\"}', true); SET LOCAL statement_timeout = '60s';
SELECT 1;"
  for r in $(seq "$RUNS"); do sql="$sql
SELECT length($FN(${ARGS[$i]})::text);"; done
  sql="$sql
COMMIT;"
  times=$( (echo '\timing on'; echo "$sql") | psql -X -q -h "${PGHOST:-127.0.0.1}" -p "${PGPORT:-54322}" -U "${PGUSER:-postgres}" -d "$DB" 2>&1 | awk '/^Time:/ {print $2}' | tail -n "$((RUNS + 1))" | head -n "$RUNS" | sort -n | tr '\n' ' ')
  med=$(echo $times | awk '{print $(int((NF+1)/2))}')
  printf "%-26s p50 %8.0f ms   (runs: %s)\n" "${NAMES[$i]}" "$med" "$times"
done
