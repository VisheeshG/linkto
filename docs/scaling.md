# Scaling: clicks and reports

The requirement: one link gets 1,000 clicks in a minute, and 100,000 in a day, without
losing or double counting a click, and the dashboards stay fast on such a link.

This page explains how a click is recorded and how a report is computed, what was measured
and how, where the limits are, how to roll the database changes out, and what to watch.

All numbers below come from a sandbox container (4 cores, 15 GB RAM, PostgreSQL 16 on the
same machine, a local stand-in for Supabase's REST API, `next start` on one Node process).
That is not Vercel plus Supabase: there the network adds a few milliseconds to every
database call, the database has its own CPU and connection limits, and the app runs on many
small instances. Treat the numbers as "the code and the SQL are not the bottleneck at this
volume", not as a promise about production latency.

## The click path

```
visitor ──GET /{brand}/{project}/{code}/{creator}[/sub]──▶ route handler (app/[projectSlug]/[...path]/route.ts)
  1. note the arrival time (this becomes clicked_at)
  2. resolve the link (lib/link-resolution.ts)
       in-memory cache per instance: found 30 s, not found 10 s;
       concurrent requests for the same uncached link share one lookup (single-flight)
  3. answer 307 to the destination at once (or the mobile deep-link / message page)
  4. after the response is sent (next/server after()):  lib/tracking-redirect.ts recordClick
       a. location: lib/geo.ts
            per-instance cache by IP (20,000 entries; 6 h, failures 10 min), single-flight,
            ip-api.com (quota headers honoured, circuit breaker, at most 20 requests in flight,
            1.5 s timeout) → ipapi.co → platform headers (Vercel x-vercel-ip-*)
            skipped (headers only) when more than 500 recordings are in flight on the instance
       b. bot / datacenter classification (lib/bot-detection.ts)
       c. ONE database call: record_click(p_click jsonb)
            - burst rule (5+ human clicks by one visitor in 60 s → "suspicious")
            - INSERT INTO link_clicks ... ON CONFLICT (click_id) DO NOTHING
              (the click id is generated per request, so a retry can never double count)
            - statement-level triggers add the click to link_click_stats
              in the same transaction (the rollup is never behind the raw rows)
          retried once after 150-400 ms on network errors, timeouts and 5xx;
          never on constraint errors. If record_click does not exist (older database)
          the old two-step path is used and the function is probed again after 5 minutes.
```

The visitor only waits for steps 1 to 3. On a warm instance that is an in-memory lookup;
steps 4a to 4c cost the instance time but not the visitor.

`link_click_stats` holds, per link, per calendar day (in Asia/Kolkata, see
`linkto_stats_time_zone()`) and per traffic type, one counter per value of each dimension:
`all`, `total`, `creator`, `place` (city/state/country), `client` (device/browser/os),
`referrer` (host), `submission`, `reason`, and since migration 20261202000000 `combo`
(all the shown columns of a click at once, for filtered reports). One click upserts about
ten rollup rows. A busy link has few distinct values per day, so the rollup stays small:
141,756 rows for 1,060,000 clicks before `combo`, plus 188,983 `combo` rows for the
1,000,000-click link.

## The report path

```
dashboard / shared report ──▶ lib/click-report.ts ──rpc──▶ click_report(link_ids, start, end, time zone, human_only, filters)
                                                             returns the whole analytics page as one JSON document
```

- Whole days in the stats time zone, no filter: summed from the rollup's per-dimension rows.
- Whole days with a filter (creator, country, device, ...): summed from the matching `combo`
  rows. A day holding a click whose values are too long for a combo row (`combo_overflow`)
  sends that range back to raw rows.
- Partial edge days (a report in another time zone, or "today" in a range whose days do not
  line up) are read from raw `link_clicks` rows of those hours, grouped before they are
  expanded.
- Unique visitors are counted from the raw index `idx_link_clicks_link_visitor_time`: exact up
  to 300,000 clicks in the range; above that, estimated from a 1/16 (1/256, ...) sample of the
  visitor-hash space and returned with `uniqueVisitorsApprox: true`, which the UI shows as
  approximate. Every other number is exact.
- `link_click_stats_summary`, `click_counts_per_link` and `click_counts_per_creator` (list
  pages, KPI rows, creator leaderboards) read only the rollup.
- Signed-in users call it as role `authenticated` through row level security (Supabase
  statement timeout 8 s). The public shared report calls it with the service role from
  `/api/public/projects/[slug]/report`.

## What was measured

### Click path, end to end

Setup: production build (`npm run build && npx next start -p 3311`), the dev stack's REST
stand-in (`shim.mjs`, a pool of 20 Postgres connections) on database `linkto_load`
(seed.sql plus seed-viral.sql: a link with 1,000,000 clicks over 10 days, so every insert
maintains full-size indexes), `IP_API_URL` pointing at a local ip-api stand-in that answers
after 80 ms, and `--ip-pool public` so every new visitor IP really goes through the geo
lookup. All traffic on ONE link (`/viral-test/viral`), 50 creators with 30% on one, 20% of
requests from returning visitors. Each run was checked with `--verify-db` (see below).

| Run | Sent | 307 | Errors | p50 | p95 | p99 | max | Stored = sent | Rollup = raw | Postgres connections (max / running) | Lock waits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| 1,000/min for 5 min (the requirement) | 5,000 | 5,000 | 0 | 2.3 ms | 3.6 ms | 6.4 ms | 38 ms | yes, 5,000 / 5,000 click ids | yes | 13 / 9 | 8 of 1,500 samples, longest 476 ms |
| 1,000/min for 5 min, re-run on the final build | 5,000 | 5,000 | 0 | 2.1 ms | 2.9 ms | 5.2 ms | 32 ms | yes, 5,000 / 5,000 | yes (1,251,344 clicks on the link) | 5 / 3 | none |
| Burst: 1,000 clicks in 10 s (6,000/min) | 1,000 | 1,000 | 0 | 1.5 ms | 2.1 ms | 4.3 ms | 13 ms | yes | yes | 6 / 3 | none |
| Burst, re-run on the final build | 1,000 | 1,000 | 0 | 1.3 ms | 1.9 ms | 4.6 ms | 50 ms | yes | yes | 7 / 3 | none |
| 100K-day shape compressed: 6,000/min for 3 min | 18,000 | 18,000 | 0 | 1.3 ms | 1.8 ms | 3.2 ms | 92 ms | yes (both stages: 38,000 / 38,000) | yes | 23 / 20 (both stages) | 24 of 1,205 samples, longest 560 ms (both stages) |
| ... then 20,000/min for 1 min | 20,000 | 20,000 | 0 | 1.3 ms | 4.3 ms | 18.6 ms | 473 ms | | | | |
| Step up: 30,000/min for 1 min | 29,511 | 29,036 | 475 timeouts (1.6%) | 89 ms | 407 ms | 7.5 s | 9.9 s | yes: 29,504 rows, every 307 plus 468 requests that timed out on the client after the server had recorded them; no double counts | yes | 24 / 20 | 88 of 314 samples, longest 26 ms |
| Step up: 40,000/min, then 80,000/min | 64,165 of 120,000 | 59,883 | 4,282 timeouts | 141 to 172 ms | 200 to 248 ms | 0.4 to 1.3 s | 16 s | yes: 61,088 rows (59,883 + 1,205 timed out on the client), one per click id | yes | 24 / 20 | longest 49 ms |

Latency is the redirect as the visitor sees it, measured from the scheduled send time (open
loop, so a slow server cannot hide by slowing the test down). "Stored = sent" means the run's
rows in `link_clicks` equal the number of 307 responses, with one row per click id; "rollup =
raw" means `link_click_stats` for the run's creators per traffic type, and every dimension of
the link (1,000,000+ clicks), add up exactly to the raw rows, read in one snapshot. Lock waits
are sampled every 200 ms from `pg_locks`; they are inserts of the same link queueing for its
few hot rollup rows (every click of a link updates its `all` and `total` rows) while another
insert commits. The long ones (around 0.5 s) line up with slow WAL flushes of the sandbox's
disk (a single session's commit sometimes took over 2 s in the benchmark below). They happen
after the visitor has been redirected and never failed a write.

100,000 clicks a day is 69 a minute on average. The requirement is 1,000 a minute; the
compressed day ran at 6 to 20 times that with no errors.

### The database alone

`scripts/sql/bench-record-click.mjs`: N sessions call `record_click()` back to back (closed
loop) on ONE link and ONE creator, the worst case for the hot rollup rows. Database
`linkto_load` (1,000,000+ clicks on that link), 10 s per level.

| Sessions | `synchronous_commit = on` (default): calls/s | p50 | p99 | `off`: calls/s | p50 | p99 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 232 | 1.2 ms | 73 ms | 1,534 | 0.6 ms | 1.1 ms |
| 8 | 664 | 2.9 ms | 119 ms | 4,116 | 1.6 ms | 5.4 ms |
| 32 | 1,673 | 8.7 ms | 158 ms | 2,562 | 6.9 ms | 87 ms |
| 64 | 1,656 | 24 ms | 224 ms | 2,985 | 13 ms | 122 ms |

So the database takes about 1,650 clicks a second (99,000 a minute) on a single link with
the default settings, about 100 times the requirement, before the app is involved. The
sandbox's disk makes single commits slow (one session: 232 a second, waiting on the WAL
flush); more sessions share flushes. `off` would roughly double the ceiling (see Settings).
The sandbox's disk is noisy: the same single-session benchmark gave 232 and 763 calls a
second in two runs a few minutes apart.

The extra `combo` rollup row of 20261202000000 costs about 0.2 ms per click: on a scratch
copy, the same benchmark with and without it (the previous `linkto_click_dims()` swapped
back in) gave 763 vs 931 calls a second for one session (p50 1.2 vs 1.0 ms) and 1,770 vs
1,914 for eight; at 32 sessions the difference was lost in the noise.

**What broke first, end to end:** at 30,000 clicks a minute (500 a second) the single
`next start` process sat at 90 to 99% of one CPU core while the machine still had 20 to 30%
idle and Postgres ran at most 20 statements at once with lock waits under 30 ms. Requests
queued in Node, the load test's 500-socket cap filled up and 1.6% of requests timed out after
10 s. So the ceiling of ONE Node.js process here is between 20,000 a minute (clean) and
30,000 a minute; the database was not the limit. On Vercel requests are spread over many
instances, so this ceiling is per instance, not per deployment. Even when overloaded no
click was lost or counted twice: every redirect was stored, and so were the requests that
timed out on the client side after the server had already recorded them.

### Reports on a link with 1,000,000 clicks

`click_report()` as role `authenticated` (through row level security, as the dashboard calls
it), link `viral` with 1,001,400 clicks over 10 days, time zone Asia/Kolkata, p50 of 5 runs
(`scripts/sql/time-report.sh linkto_load 5`):

| Report | Before 20261202000000 | After | After, re-run on 1,246,344 clicks |
| --- | ---: | ---: | ---: |
| all time, no filter | 48 ms | 57 ms | 63 ms |
| all time, creator = top creator | 8.7 s | 0.97 s | 0.90 s |
| all time, country = India | 26 s | 0.89 s | 1.11 s |
| all time, device = mobile | 30 s | 0.91 s | 1.12 s |
| all time, creator, human only | | 0.93 s | 0.82 s |
| last 30 days, no filter | | 0.13 s | 0.07 s |
| last 30 days, creator | | 0.92 s | 0.94 s |
| last 30 days, country | | 0.85 s | 1.07 s |
| last 30 days, device | | 0.87 s | 1.14 s |
| all time, country, America/New_York (edge hours from raw rows) | | 1.13 s | 1.51 s (slowest of 5 runs: 1.68 s) |

The re-run was after the load tests had added 245,000 clicks to the link, almost all of them
in the last day (so "today" is a big partial day read from raw rows).

The "before" times are the migration's own measurement on the same data (the issue was first
reported as about 9 s); Supabase stops a signed-in user's statement at 8 s, so those filtered
reports failed. The click counts of a filtered report now come from a few thousand rollup
rows; the remaining time is spent on what still reads raw rows: the unique visitors of the
filtered clicks (on a 1/16 sample above 300,000 clicks) and partial edge days.

Correctness: `scripts/sql/verify-equivalence.mjs` compares 1,124 report variants (all links,
four time zones, eight date ranges, human only or not, single and combined filters, edge
fixtures with empty, NULL, over-long and odd values) against an independent aggregation of
the raw rows in JavaScript: 0 mismatches; 710 reports were answered from the rollup and 302
from raw rows; 113 unique-visitor counts were approximate, the worst off by 1.07% (the check
allows 3%).

### Migrations on a table with 1,060,000 clicks

Measured with a probe that writes 20 clicks per second the way the app does, on a copy of
`linkto_load` taken before the migrations (`linkto_load_pre`):

| How | Clicks blocked for | Notes |
| --- | --- | --- |
| 20261126000000 applied as is (`supabase db push` / psql) | 7.0 s | two index builds (0.7 + 1.3 s) and the rollup backfill (4.8 s) under a lock that stops inserts |
| click-scale-prepare.sh, then the migration with a plain psql / `supabase db push` | 1.1 s, and one click write failed with "deadlock detected" | see "Why not a plain db push after preparing" |
| click-scale-prepare.sh --apply (the procedure below) | no click failed; the slowest single write took 0.36 s (p99 83 ms; the same 80 ms spikes occur before the rollout starts, from the sandbox's disk) | prepare: indexes built concurrently (0.96 s and 1.65 s), backfill without a write lock (4.8 s), triggers installed under a 0.04 s lock, check 4.0 s; apply: 0.28 s in all |
| 20261202000000 (combo rows) | no click failed; the slowest write during it took 83 ms (an earlier run with the old procedure: 0.63 s) | 11.2 s in all, almost all of it without a write lock; only the last ten minutes of clicks are added under the lock |

A click that waits is not lost: the insert just takes longer, in the background after the
visitor was redirected. It is only lost if the wait exceeds the 6 s database timeout of
`recordClick` and its retry.

`CREATE INDEX CONCURRENTLY` of the two new indexes took 0.96 s and 1.65 to 1.76 s on
1,060,000 rows here; it grows linearly with the table (roughly 3 s per million rows for
both, on this machine).

## Limits: what breaks first

In the order they would bite as traffic grows:

1. **ip-api free tier: 45 lookups a minute per server IP.** At 1,000 clicks a minute most
   visitors are new IPs, so the free endpoint is exhausted in seconds. The code never sends
   past the quota (it reads `X-Rl` / `X-Ttl`), opens a circuit breaker on 429s and falls back
   to ipapi.co and then to the platform headers, so clicks are still recorded, but location
   then comes only from `x-vercel-ip-country` / `-country-region` / `-city` (country, state and
   city; no ISP / ASN, so fewer datacenter detections). For full data above ~45 new
   visitors a minute set `IP_API_KEY` (ip-api Pro, unlimited) or rely on Vercel's headers.
   On Vercel every instance has its own cache and its own outbound IPs; the 45/min quota is
   per IP, so how much of it each instance gets is not under our control.
2. **Supabase connections.** Every click is one REST call; PostgREST holds a connection from
   its own pool for the length of the call (a few ms). At 20,000 clicks a minute the stand-in
   (pool of 20) used at most 23 Postgres connections, 20 of them busy. On Supabase the
   PostgREST pool size and the connection limit depend on the compute size (the smallest
   ones allow 60 direct connections); the REST pool, not Postgres, is the first queue. Watch
   for PostgREST connection timeouts (they come back as 5xx; `recordClick` retries once).
3. **The hot rollup rows of one link.** Every click of a link updates the same `all` and
   `total` rows, so inserts for one link are serialized on those rows for the length of a
   commit. See the database-alone benchmark for the ceiling on this machine; on Supabase the
   commit (WAL flush) is slower than here, so expect a lower ceiling.
   `synchronous_commit = off` for the click writes would raise it (measured above) at the
   cost of losing the last few hundred milliseconds of clicks if the database crashes; it is
   not enabled.
4. **Vercel function CPU, concurrency and duration.** One Node.js process handled 20,000
   clicks a minute cleanly here and fell over at 30,000 (CPU bound, see above); Vercel runs
   as many instances as traffic needs, so the per-instance ceiling matters only for cost and
   cold starts. `after()` keeps the invocation alive until the click is recorded: geo lookup
   (up to 1.5 s per provider on a miss, usually a cache hit, or skipped) plus one database
   call (6 s timeout, one retry). Each click therefore holds an invocation for tens of
   milliseconds, at worst about 13 s; the default function timeout is above that. 1,000
   clicks a minute is 17 a second, far below Vercel's concurrency limits. Each new instance
   starts with an empty link and geo cache.
5. **Reports.** Filtered reports on a link with 1,000,000 to 1,250,000 clicks take 0.8 to
   1.5 s here. Their click counts come from the rollup; the unique-visitor count of a
   filtered report reads table rows for a hash-prefix sample that `click_report()` keeps to
   about 100,000 rows (1/16 of the visitors, 1/256 above 1,600,000 clicks, ...), so that part
   should not grow much with the link's size; this was not measured above 1.3 M clicks.
   What does grow: partial edge days read from raw rows (a report in a time zone other than
   Asia/Kolkata, or a very busy "today": 1.1 to 1.5 s above). If those get slow, the next
   step is an hourly rollup or a per-day unique-visitor sketch (HyperLogLog). The public
   shared report runs as the service role, which has no statement timeout and no rate limit
   of its own.
6. **Storage.** `link_clicks` takes about 830 bytes per click here (554 MB of rows and 484 MB of
   indexes for 1,310,000 clicks; real user agents and referrers are a large part of a row).
   100,000 clicks a day is about 83 MB a day, 2.5 GB a month. The rollup grows with the
   number of distinct values per day, not with clicks: about 19,000 combo rows and a few
   thousand other rows per 100,000 clicks of one busy link, a few MB a day. Supabase's free
   plan (500 MB database) would be full within a week at that rate; Pro includes 8 GB and
   grows the disk automatically, so plan on Pro plus a retention policy (or monthly
   partitions of `link_clicks` that can be dropped) once the table passes some tens of GB.


## Run it yourself

The dev stack (`devstack/README.md`) provides Postgres on 127.0.0.1:54322, the REST
stand-in and the seed files. Never load test the database other people use.

```bash
# 1. a database of your own with 1,000,000 clicks on one link
cd <devstack>
./migrate.sh --db linkto_load
psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54322 -U postgres -d linkto_load -f seed.sql
psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54322 -U postgres -d linkto_load -v clicks=1000000 -v days=10 -f seed-viral.sql
SHIM_PORT=54331 PGDATABASE=linkto_load SHIM_INSTANCE=load node shim.mjs &

# 2. the app, built for production, pointing at that stand-in (.env.local:
#    NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54331, keys from ./write-env.sh)
#    and at a local ip-api stand-in so no lookup leaves the machine
IP_API_URL=http://127.0.0.1:54399 npm run build
IP_API_URL=http://127.0.0.1:54399 npx next start -p 3311 &
#    any HTTP server answering GET /json/<ip> with ip-api's JSON will do; without
#    IP_API_URL use the default --ip-pool private (10.x addresses are never looked up)

# 3. the load test, with the database check
NODE_PATH=<devstack>/node_modules npm run loadtest -- \
  --url http://127.0.0.1:3311/viral-test/viral \
  --stage 1000/min:5m --ip-pool public \
  --verify-db postgres://postgres@127.0.0.1:54322/linkto_load
#   burst:            --stage 6000/min:10s
#   compressed day:   --stage 6000/min:3m --stage 20000/min:1m
#   find the ceiling: --stage 40000/min:1m --stage 60000/min:1m ...
#   remove its rows afterwards: delete from link_clicks where creator_username like 'lt<run id>-%';
```

`--verify-db` needs the `pg` package, which the app does not depend on; `NODE_PATH` points
it at the dev stack's. While the test runs it samples connections, running statements and
lock waits every 200 ms; afterwards it waits for the background recording to drain, then
checks in one snapshot that the run's stored rows equal its 307s (one row per click id, a
request that timed out on the client may still be stored and is listed separately) and that
the rollup equals the raw rows. Exit code 1 if anything is off. `--json` adds a JSON line.

Other checks (all take `DEVSTACK=<devstack dir> PGDATABASE=<your database>`):

| Script | What it proves |
| --- | --- |
| `node scripts/sql/bench-record-click.mjs --concurrency 1,8,32,64 --seconds 10 [--synchronous-commit off]` | the database's own ceiling for click writes on one hot link |
| `node scripts/sql/verify-equivalence.mjs [--quick]` | every report = an independent aggregation of the raw rows (needs seed-viral) |
| `node scripts/sql/verify-concurrency.mjs` | the rollup stays exact under concurrent writers, deletes and reclassification (use a scratch database: `scripts/sql/new-database.sh`) |
| `scripts/sql/verify-migration.sh <seeded db without the migration>` | the migration on an empty and on a seeded database, twice, with lock probes |
| `psql ... -c "select rebuild_link_click_stats()"` then compare | rebuilds the rollup from the raw rows (writes wait while it runs: ~5 s per million clicks) |

`scripts/sql/time-report.sh <database> [runs]` times ten report variants. One by hand, as
role `authenticated` with the demo user's claims:

```sql
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
\timing on
SELECT length(click_report('{00000000-0000-4000-8000-0000000d9901}'::uuid[], null, null, 'Asia/Kolkata', false, '{"country":"India"}')::text);
ROLLBACK;
```

## Rolling the migrations out

Two migrations change the click tables: `20261126000000_click_scale.sql` (rollup, triggers,
`record_click`, report functions, index changes, policies) and
`20261202000000_faster_filtered_reports.sql` (combo rows, faster filtered reports). The app
works against a database with neither, one or both: it detects a missing function and falls
back, and probes again after five minutes, so the database and the deploy can go in either
order.

How long `link_clicks` writes pause depends on the table size. Count first:
`select count(*) from link_clicks;`

**Small table (under ~100,000 clicks):** `supabase db push`. The first migration stops
inserts for about 0.7 s per 100,000 clicks (7 s per million here); clicks wait, they are not
lost. Done.

**Large table:** do it at a quiet hour, from a machine with `psql`, against the direct
connection (`db.<ref>.supabase.co:5432` or the session pooler on 5432, not the transaction
pooler on 6543), as the `postgres` role:

1. `scripts/sql/click-scale-prepare.sh "$DATABASE_URL" --apply`
   - builds the two new indexes with `CREATE INDEX CONCURRENTLY` (no write lock; about 3 s
     per million clicks here);
   - creates the rollup table, its functions and the trigger functions;
   - backfills the rollup from every click older than ten minutes without a write lock
     (about 5 s per million clicks), then, under a short lock, the last ten minutes, and
     installs the triggers (0.04 s pause here);
   - checks that the rollup equals a recomputation from the raw rows (no lock; stops with
     the differing links if not);
   - applies `20261126000000_click_scale.sql` in one transaction that first takes
     `LOCK TABLE link_clicks IN ACCESS EXCLUSIVE MODE` (0.28 s here: the migration finds
     the indexes, the triggers and the backfill done and skips them).
   Do not reclassify or delete single clicks while it runs (`npm run backfill:bots` is the
   only thing that does). If the apply step stops with a lock timeout (default 5 s,
   `LOCK_TIMEOUT=...` to change) or a deadlock with a long report, nothing of the migration
   was applied (one transaction): run the script again with `--apply`; it sees the triggers
   and goes straight to the apply. If an earlier step stops, it says what to do.
2. `supabase migration repair --status applied 20261126000000` so the CLI does not run it
   again (it would be a no-op anyway: the migration is idempotent).
3. `supabase db push` for `20261202000000_faster_filtered_reports.sql` and anything after it.
   It writes the combo rows of old clicks without a write lock and the last ten minutes
   under a short one (about 11 s in all per million clicks, writes paused well under a
   second here).
4. Check: `select sum(clicks) from link_click_stats where dim = 'all'` equals
   `select count(*) from link_clicks`; open a busy link's analytics with a filter.
5. Deploy the app if it is not already deployed.

**Why not a plain `db push` after preparing:** once the triggers exist, a click insert locks
`link_clicks` and then `link_click_stats`. The migration alters `link_click_stats` (table
options, row level security, policy) before it touches `link_clicks`. A click in between
and the migration wait for each other; Postgres detects it after `deadlock_timeout` (1 s)
and aborts one of them. In the measurement it aborted a click write (the app retries a
transient error once, so the click would usually still be stored, but not always).
`--apply` takes the `link_clicks` lock first, so no click insert can be half way through
when the migration touches `link_click_stats`, which removes the cycle. A report that reads
both tables can still meet the migration in a deadlock; then Postgres aborts one of the two
and, if it was the migration, you run it again.

**Undo:** the migrations only add things and drop indexes nothing uses. To stop using the
new path without a database change, nothing is needed: the app falls back if
`record_click` / `click_report` are removed. Dropping the triggers
(`drop trigger link_click_stats_insert on link_clicks` and the three others) stops rollup
maintenance; rebuild with `select rebuild_link_click_stats()` before re-creating them.

## What to watch in production

- **Clicks stored vs redirects.** Vercel logs: `[redirect]` lines (resolution or config
  errors, answered 503) and `Tracking error:` lines (a click that could not be recorded
  after its retry). Every `Tracking error:` is a lost click.
- **Rollup drift.** Daily, or after any manual change to `link_clicks`:
  `select (select sum(clicks) from link_click_stats where dim = 'all') = (select count(*) from link_clicks);`
  If false: `select rebuild_link_click_stats(array[<link ids>])` (writes on those links
  wait while it runs).
- **Supabase dashboard:** connections in use (stay well under the plan's limit), CPU, and
  the API's 5xx rate. Query performance: `record_click` should stay in the low
  milliseconds; `click_report` under ~2 s.
- **Lock waits:** `select count(*) from pg_locks where not granted;` a steady non-zero value
  on a single busy link is the hot rollup rows (fine while writes stay fast); long waits
  during a migration mean someone ran it without the procedure above.
- **ip-api quota:** if most new clicks have no ISP / ASN, the free quota is exhausted and
  location comes from Vercel's headers: set `IP_API_KEY`.
- **Table size and vacuum:** `link_clicks` grows by about 83 MB (rows plus indexes) per 100,000 clicks;
  autovacuum is tuned per table (`autovacuum_vacuum_insert_scale_factor = 0.02` on
  `link_clicks`, `fillfactor = 80` and 2% thresholds on `link_click_stats`). Check
  `pg_stat_user_tables.last_autovacuum` for both. Past a few tens of millions of rows,
  partition `link_clicks` by month and decide a retention period.

## Settings

| Setting | Where | Effect |
| --- | --- | --- |
| `IP_API_KEY` | env | ip-api Pro over HTTPS, no quota logic (breaker and concurrency cap stay) |
| `IP_API_URL` | env | base URL of an ip-api-compatible endpoint (self-hosted, or a test double) |
| `TRUST_CLOUDFLARE_HEADERS=1` | env | read `cf-ipcountry`; only when the app is behind Cloudflare |
| `VERCEL` | set by Vercel | enables the `x-vercel-ip-*` headers |
| `linkto_stats_time_zone()` | SQL function | the calendar of the rollup (Asia/Kolkata); after changing it run `rebuild_link_click_stats()` |
| `synchronous_commit` | Postgres | `on` (default). `off` for the click role would raise the write ceiling; it risks the last moments of clicks on a crash. Not enabled |
| `RECORD_HIGH_WATER_MARK` (500), `DB_TIMEOUT_MS` (6 s) | lib/tracking-redirect.ts | background backlog at which geo lookups are skipped; database call timeout |
| `GEO_*` constants | lib/geo.ts | cache size and TTLs, provider timeout, in-flight cap, breaker back-off |
