-- legacy-paths.sql -- the statements the app sent BEFORE the click-scale migration must keep
-- working after it (old deployments keep running while the database is migrated, and the new
-- code falls back to them): the two-step click insert, OFFSET pages, head counts, the bot
-- backfill, conversion attribution, the old RPC signatures and the link delete cascade.
--
--   psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54322 -U postgres -d <migrated database> \
--        -f scripts/sql/legacy-paths.sql
--
-- Prints one "LEGACY|<check>|<result>" line per check and the plan of each statement (no plan
-- may contain "Seq Scan on link_clicks"; verify-migration.sh greps for it). Every block is
-- rolled back; the database is not changed.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
\pset pager off
\if :{?owner}
\else
  \set owner 00000000-0000-4000-8000-0000000000a1
\endif

SELECT s.link_id AS busiest
FROM link_click_stats s JOIN links l ON l.id = s.link_id JOIN projects p ON p.id = l.project_id
WHERE p.user_id = :'owner' AND s.dim = 'all'
GROUP BY s.link_id ORDER BY sum(s.clicks) DESC LIMIT 1 \gset
SELECT c.visitor_hash AS visitor, c.creator_username AS creator, c.click_id AS some_click_id, c.id AS some_id
FROM link_clicks c
WHERE c.link_id = :'busiest' AND c.visitor_hash IS NOT NULL AND c.creator_username IS NOT NULL
ORDER BY c.clicked_at DESC LIMIT 1 \gset

\echo '== lib/tracking-redirect.ts (old): count the visitor''s recent clicks, then insert'
BEGIN;
SET LOCAL ROLE service_role;
EXPLAIN (COSTS OFF)
SELECT count(*) FROM link_clicks
WHERE link_id = :'busiest' AND visitor_hash = :'visitor' AND clicked_at >= now() - interval '60 seconds';
SELECT sum(clicks) AS all_before FROM link_click_stats WHERE link_id = :'busiest' AND dim = 'all' \gset
SELECT count(*) AS recent FROM link_clicks
WHERE link_id = :'busiest' AND visitor_hash = :'visitor' AND clicked_at >= now() - interval '60 seconds' \gset
INSERT INTO link_clicks (link_id, platform_name, creator_username, submission_number, user_agent,
  ip_address, referrer, country, state, city, device_type, browser, os, asn, isp, is_hosting,
  visitor_hash, traffic_type, bot_reason, clicked_at, click_id)
VALUES (:'busiest', 'Instagram', :'creator', NULL, 'Mozilla/5.0', '203.0.113.9',
  'https://www.instagram.com/', 'India', 'Maharashtra', 'Mumbai', 'mobile', 'Chrome', 'Android',
  'AS55836', 'Reliance Jio', false, :'visitor', 'human', NULL, now(), 'legacy-path-check-1');
SELECT 'LEGACY', 'two-step insert: rollup lifetime counter went up by',
       sum(clicks) - :all_before FROM link_click_stats WHERE link_id = :'busiest' AND dim = 'all';
SELECT 'LEGACY', 'two-step insert: today''s rollup rows that count the new click',
       count(*) FROM link_click_stats
WHERE link_id = :'busiest' AND day = (now() AT TIME ZONE 'Asia/Kolkata')::date AND traffic_type = 'human'
  AND (dim, value) IN (('total', ''), ('creator', :'creator'), ('referrer', 'instagram.com'),
                       ('place', 'Mumbai' || chr(31) || 'Maharashtra' || chr(31) || 'India'),
                       ('client', 'mobile' || chr(31) || 'Chrome' || chr(31) || 'Android'), ('submission', ''))
  AND last_click_at = now();
ROLLBACK;

\echo '== lib/supabase-pagination.ts (old): 1,000-row pages with OFFSET, head counts'
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true) IS NOT NULL;
EXPLAIN (COSTS OFF)
SELECT id, link_id, creator_username, submission_number, country, state, city, device_type, browser, os,
       referrer, clicked_at, traffic_type, bot_reason, visitor_hash
FROM link_clicks WHERE link_id IN (:'busiest') ORDER BY clicked_at DESC OFFSET 50000 LIMIT 1000;
SELECT 'LEGACY', 'page at OFFSET 50000: rows', count(*) FROM (
  SELECT id, link_id, creator_username, submission_number, country, state, city, device_type, browser, os,
         referrer, clicked_at, traffic_type, bot_reason, visitor_hash
  FROM link_clicks WHERE link_id IN (:'busiest') ORDER BY clicked_at DESC OFFSET 50000 LIMIT 1000) p;
SELECT 'LEGACY', 'page over all links of the owner at OFFSET 2000: rows', count(*) FROM (
  SELECT id, clicked_at FROM link_clicks
  WHERE link_id = ANY (ARRAY(SELECT id FROM links)) ORDER BY clicked_at DESC OFFSET 2000 LIMIT 1000) p;
EXPLAIN (COSTS OFF)
SELECT id, link_id, creator_username, clicked_at FROM link_clicks
WHERE link_id = :'busiest' AND creator_username = :'creator' ORDER BY clicked_at DESC OFFSET 0 LIMIT 1000;
SELECT 'LEGACY', 'creator page: rows', count(*) FROM (
  SELECT id FROM link_clicks WHERE link_id = :'busiest' AND creator_username = :'creator'
  ORDER BY clicked_at DESC OFFSET 0 LIMIT 1000) p;
EXPLAIN (COSTS OFF)
SELECT count(*) FROM link_clicks WHERE link_id IN (:'busiest') AND traffic_type = 'human';
SELECT 'LEGACY', 'head count (human) = rollup',
       (SELECT count(*) FROM link_clicks WHERE link_id IN (:'busiest') AND traffic_type = 'human')
     = (SELECT clicks FROM click_counts_per_link(ARRAY[:'busiest'::uuid], true));
SELECT 'LEGACY', 'click_counts_per_link (old signature) = raw count',
       (SELECT count(*) FROM link_clicks WHERE link_id = :'busiest')
     = (SELECT clicks FROM click_counts_per_link(ARRAY[:'busiest'::uuid]));
SELECT 'LEGACY', 'click_counts_per_creator (old signature, all time): differing rows', count(*) FROM (
  (SELECT coalesce(creator_username, '') AS creator_username, count(*) AS clicks FROM link_clicks WHERE link_id = :'busiest' GROUP BY 1
   EXCEPT SELECT * FROM click_counts_per_creator(ARRAY[:'busiest'::uuid]))
  UNION ALL
  (SELECT * FROM click_counts_per_creator(ARRAY[:'busiest'::uuid])
   EXCEPT SELECT coalesce(creator_username, ''), count(*) FROM link_clicks WHERE link_id = :'busiest' GROUP BY 1)) d;
SELECT 'LEGACY', 'click_counts_per_creator (old signature, human, 52 hour window): differing rows', count(*) FROM (
  (SELECT coalesce(creator_username, '') AS creator_username, count(*) AS clicks FROM link_clicks
   WHERE link_id = :'busiest' AND traffic_type = 'human'
     AND clicked_at >= now() - interval '55 hours' AND clicked_at < now() - interval '3 hours' GROUP BY 1
   EXCEPT SELECT * FROM click_counts_per_creator(ARRAY[:'busiest'::uuid], true, now() - interval '55 hours', now() - interval '3 hours'))
  UNION ALL
  (SELECT * FROM click_counts_per_creator(ARRAY[:'busiest'::uuid], true, now() - interval '55 hours', now() - interval '3 hours')
   EXCEPT SELECT coalesce(creator_username, ''), count(*) FROM link_clicks
   WHERE link_id = :'busiest' AND traffic_type = 'human'
     AND clicked_at >= now() - interval '55 hours' AND clicked_at < now() - interval '3 hours' GROUP BY 1)) d;
ROLLBACK;

\echo '== scripts/backfill-bot-classification.ts: keyset page, then one UPDATE per click'
BEGIN;
SET LOCAL ROLE service_role;
EXPLAIN (COSTS OFF)
SELECT id, ip_address, user_agent, traffic_type, visitor_hash FROM link_clicks
WHERE asn IS NULL AND id > '00000000-0000-0000-0000-000000000000' ORDER BY id LIMIT 500;
EXPLAIN (COSTS OFF)
UPDATE link_clicks SET traffic_type = 'bot', bot_reason = 'Reclassified', asn = 'unknown', isp = NULL,
       is_hosting = NULL, visitor_hash = 'x' WHERE id = :'some_id';
SELECT traffic_type AS type_before FROM link_clicks WHERE id = :'some_id' \gset
SELECT coalesce(sum(clicks), 0) AS bots_before FROM link_click_stats
WHERE link_id = :'busiest' AND dim = 'all' AND traffic_type = 'bot' \gset
UPDATE link_clicks SET traffic_type = 'bot', bot_reason = 'Reclassified', asn = 'unknown', isp = NULL,
       is_hosting = NULL, visitor_hash = 'x' WHERE id = :'some_id';
SELECT 'LEGACY', 'reclassifying one ' || :'type_before' || ' click as bot: rollup bot counter went up by',
       sum(clicks) - :bots_before FROM link_click_stats
WHERE link_id = :'busiest' AND dim = 'all' AND traffic_type = 'bot';
SELECT 'LEGACY', 'reclassified click appears under its reason', clicks FROM link_click_stats
WHERE link_id = :'busiest' AND dim = 'reason' AND value = 'Reclassified';
ROLLBACK;

\echo '== record_conversion_event: click looked up by click_id'
EXPLAIN (COSTS OFF)
SELECT c.link_id, c.creator_username, c.clicked_at FROM link_clicks c WHERE c.click_id = :'some_click_id';

\echo '== deleting a link: the cascade finds its clicks by index and does no rollup work'
BEGIN;
PREPARE cascade(uuid) AS DELETE FROM ONLY link_clicks WHERE link_id = $1;
SET LOCAL plan_cache_mode = force_generic_plan;
EXPLAIN (COSTS OFF) EXECUTE cascade(:'busiest');
SELECT clock_timestamp() AS t0 \gset
DELETE FROM links WHERE id = :'busiest';
SELECT 'LEGACY', 'deleting the busiest link (ms, includes deleting its clicks)',
       round(extract(epoch FROM clock_timestamp() - :'t0'::timestamptz) * 1000);
SELECT 'LEGACY', 'clicks / rollup rows left for the deleted link',
       (SELECT count(*) FROM link_clicks WHERE link_id = :'busiest') || ' / ' ||
       (SELECT count(*) FROM link_click_stats WHERE link_id = :'busiest');
SELECT 'LEGACY', 'rollup of the other links still equals their raw rows',
       NOT EXISTS (
         SELECT 1 FROM (SELECT link_id, count(*) AS n FROM link_clicks GROUP BY 1) r
         FULL JOIN (SELECT link_id, sum(clicks) AS n FROM link_click_stats WHERE dim = 'all' GROUP BY 1) s USING (link_id)
         WHERE r.n IS DISTINCT FROM s.n);
ROLLBACK;
