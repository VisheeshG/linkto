-- rls-check.sql -- row level security: plan, timing and behaviour, as role authenticated.
--
-- Run it against a database BEFORE and AFTER 20261126000000_click_scale.sql and compare:
-- the lines starting with "BEHAVIOUR" must be identical, the plan and the timings differ.
-- verify-migration.sh does exactly that. Stand-alone:
--
--   psql -X -h 127.0.0.1 -p 54322 -U postgres -d <database> \
--        -v owner=00000000-0000-4000-8000-0000000000a1 \
--        -v other=00000000-0000-4000-8000-0000000000a2 -f scripts/sql/rls-check.sql
--
-- :owner must own projects with clicks, :other must be another existing user. Everything
-- runs in transactions that are rolled back; the database is not changed.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
\pset pager off
\if :{?owner}
\else
  \set owner 00000000-0000-4000-8000-0000000000a1
\endif
\if :{?other}
\else
  \set other 00000000-0000-4000-8000-0000000000a2
\endif

-- Runs a statement and reports "ok rows=N" or "error SQLSTATE" without aborting.
CREATE FUNCTION pg_temp.try(p_sql text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  n bigint;
BEGIN
  EXECUTE p_sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN 'ok rows=' || n;
EXCEPTION WHEN OTHERS THEN
  RETURN 'error ' || SQLSTATE;
END $$;

-- the owner's link with the most clicks
SELECT c.link_id AS busiest
FROM link_clicks c JOIN links l ON l.id = c.link_id JOIN projects p ON p.id = l.project_id
WHERE p.user_id = :'owner'
GROUP BY c.link_id ORDER BY count(*) DESC LIMIT 1 \gset

\echo '== plan: SELECT count(*) FROM link_clicks as the owner (authenticated, through RLS)'
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true) IS NOT NULL;
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) SELECT count(*) FROM link_clicks;
\echo '== timing: the same count, three runs (ms)'
\timing on
SELECT 'rows visible to owner', count(*) FROM link_clicks;
SELECT 'rows visible to owner', count(*) FROM link_clicks;
SELECT 'rows visible to owner', count(*) FROM link_clicks;
\timing off
\echo '== plan: one 1,000-row page of the busiest link, newest first, at OFFSET 100000'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT id, link_id, creator_username, clicked_at FROM link_clicks
WHERE link_id = :'busiest' ORDER BY clicked_at DESC OFFSET 100000 LIMIT 1000;
\echo '== plan: head count of human clicks of the busiest link (the dashboard count query)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*) FROM link_clicks WHERE link_id IN (:'busiest') AND traffic_type = 'human';
ROLLBACK;

\echo '== behaviour (must be identical before and after the migration)'
BEGIN;
-- a project, link, brand and click that belong to the OTHER user
INSERT INTO brands (id, user_id, name, slug)
VALUES ('00000000-0000-4000-8000-00000000fb01', :'other', 'Other brand', 'other-brand');
INSERT INTO projects (id, user_id, name, slug)
VALUES ('00000000-0000-4000-8000-00000000fc01', :'other', 'Other project', 'rls-check-other-project');
INSERT INTO links (id, project_id, destination_url, short_code, platform, link_title)
VALUES ('00000000-0000-4000-8000-00000000fd01', '00000000-0000-4000-8000-00000000fc01',
        'https://example.test', 'rls-check', 'Instagram', 'Other link');
INSERT INTO link_clicks (id, link_id, creator_username)
VALUES ('00000000-0000-4000-8000-00000000fe01', '00000000-0000-4000-8000-00000000fd01', 'x');
-- one project / link / click of the owner to act on
CREATE TEMP TABLE _own ON COMMIT DROP AS
SELECT p.id AS project_id, l.id AS link_id,
       (SELECT c.id FROM link_clicks c WHERE c.link_id = l.id ORDER BY c.id LIMIT 1) AS click_id
FROM projects p JOIN links l ON l.project_id = p.id
WHERE p.user_id = :'owner'
  AND EXISTS (SELECT 1 FROM link_clicks c WHERE c.link_id = l.id)
ORDER BY p.id, l.id LIMIT 1;
GRANT SELECT ON _own TO authenticated, anon;
SELECT 'BEHAVIOUR', 'clicks in the database', count(*) FROM link_clicks;
SELECT 'BEHAVIOUR', 'clicks of the owner (counted as superuser)', count(*)
FROM link_clicks c JOIN links l ON l.id = c.link_id JOIN projects p ON p.id = l.project_id
WHERE p.user_id = :'owner';

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true) IS NOT NULL;
SELECT 'BEHAVIOUR', 'owner sees clicks', count(*) FROM link_clicks;
SELECT 'BEHAVIOUR', 'owner sees the other user''s click', count(*) FROM link_clicks WHERE id = '00000000-0000-4000-8000-00000000fe01';
SELECT 'BEHAVIOUR', 'owner sees links', count(*) FROM links;
SELECT 'BEHAVIOUR', 'owner sees projects', count(*) FROM projects;
SELECT 'BEHAVIOUR', 'owner sees brands', count(*) FROM brands;
SELECT 'BEHAVIOUR', 'owner sees tracking sites', count(*) FROM tracking_sites;
SELECT 'BEHAVIOUR', 'owner sees conversion events', count(*) FROM conversion_events;
SELECT 'BEHAVIOUR', 'owner inserts a click', pg_temp.try(format('INSERT INTO link_clicks (link_id) VALUES (%L)', link_id)) FROM _own;
SELECT 'BEHAVIOUR', 'owner updates a click', pg_temp.try(format('UPDATE link_clicks SET creator_username = ''changed'' WHERE id = %L', click_id)) FROM _own;
SELECT 'BEHAVIOUR', 'owner deletes one own click', pg_temp.try(format('DELETE FROM link_clicks WHERE id = %L', click_id)) FROM _own;
SELECT 'BEHAVIOUR', 'owner deletes the other user''s click', pg_temp.try('DELETE FROM link_clicks WHERE id = ''00000000-0000-4000-8000-00000000fe01''');
SELECT 'BEHAVIOUR', 'owner creates a link in an own project', pg_temp.try(format('INSERT INTO links (id, project_id, destination_url, short_code, platform, link_title) VALUES (''00000000-0000-4000-8000-00000000fd02'', %L, ''https://example.test'', ''rls-new'', ''Instagram'', ''New'')', project_id)) FROM _own;
SELECT 'BEHAVIOUR', 'owner creates a link in the other user''s project', pg_temp.try('INSERT INTO links (project_id, destination_url, short_code, platform, link_title) VALUES (''00000000-0000-4000-8000-00000000fc01'', ''https://example.test'', ''rls-bad'', ''Instagram'', ''Bad'')');
SELECT 'BEHAVIOUR', 'owner updates an own link', pg_temp.try('UPDATE links SET link_title = ''Renamed'' WHERE id = ''00000000-0000-4000-8000-00000000fd02''');
SELECT 'BEHAVIOUR', 'owner moves an own link to the other user''s project', pg_temp.try('UPDATE links SET project_id = ''00000000-0000-4000-8000-00000000fc01'' WHERE id = ''00000000-0000-4000-8000-00000000fd02''');
SELECT 'BEHAVIOUR', 'owner updates the other user''s link', pg_temp.try('UPDATE links SET link_title = ''Hacked'' WHERE id = ''00000000-0000-4000-8000-00000000fd01''');
SELECT 'BEHAVIOUR', 'owner deletes an own link', pg_temp.try('DELETE FROM links WHERE id = ''00000000-0000-4000-8000-00000000fd02''');
SELECT 'BEHAVIOUR', 'owner deletes the other user''s link', pg_temp.try('DELETE FROM links WHERE id = ''00000000-0000-4000-8000-00000000fd01''');
SELECT 'BEHAVIOUR', 'owner creates an own project', pg_temp.try(format('INSERT INTO projects (id, user_id, name, slug) VALUES (''00000000-0000-4000-8000-00000000fc02'', %L, ''Mine'', ''rls-check-mine'')', :'owner'));
SELECT 'BEHAVIOUR', 'owner creates a project for the other user', pg_temp.try(format('INSERT INTO projects (user_id, name, slug) VALUES (%L, ''Theirs'', ''rls-check-theirs'')', :'other'));
SELECT 'BEHAVIOUR', 'owner updates an own project', pg_temp.try('UPDATE projects SET name = ''Mine 2'' WHERE id = ''00000000-0000-4000-8000-00000000fc02''');
SELECT 'BEHAVIOUR', 'owner attaches the other user''s brand to an own project', pg_temp.try('UPDATE projects SET brand_id = ''00000000-0000-4000-8000-00000000fb01'' WHERE id = ''00000000-0000-4000-8000-00000000fc02''');
SELECT 'BEHAVIOUR', 'owner gives an own project away', pg_temp.try(format('UPDATE projects SET user_id = %L WHERE id = ''00000000-0000-4000-8000-00000000fc02''', :'other'));
SELECT 'BEHAVIOUR', 'owner updates the other user''s project', pg_temp.try('UPDATE projects SET name = ''Hacked'' WHERE id = ''00000000-0000-4000-8000-00000000fc01''');
SELECT 'BEHAVIOUR', 'owner deletes an own project', pg_temp.try('DELETE FROM projects WHERE id = ''00000000-0000-4000-8000-00000000fc02''');
SELECT 'BEHAVIOUR', 'owner deletes the other user''s project', pg_temp.try('DELETE FROM projects WHERE id = ''00000000-0000-4000-8000-00000000fc01''');
SELECT 'BEHAVIOUR', 'owner creates an own brand', pg_temp.try(format('INSERT INTO brands (id, user_id, name, slug) VALUES (''00000000-0000-4000-8000-00000000fb02'', %L, ''Rls brand'', ''rls-brand'')', :'owner'));
SELECT 'BEHAVIOUR', 'owner creates a brand for the other user', pg_temp.try(format('INSERT INTO brands (user_id, name, slug) VALUES (%L, ''Rls brand 2'', ''rls-brand-2'')', :'other'));
SELECT 'BEHAVIOUR', 'owner updates an own brand', pg_temp.try('UPDATE brands SET description = ''x'' WHERE id = ''00000000-0000-4000-8000-00000000fb02''');
SELECT 'BEHAVIOUR', 'owner updates the other user''s brand', pg_temp.try('UPDATE brands SET description = ''x'' WHERE id = ''00000000-0000-4000-8000-00000000fb01''');
SELECT 'BEHAVIOUR', 'owner deletes an own brand', pg_temp.try('DELETE FROM brands WHERE id = ''00000000-0000-4000-8000-00000000fb02''');
SELECT 'BEHAVIOUR', 'owner deletes the other user''s brand', pg_temp.try('DELETE FROM brands WHERE id = ''00000000-0000-4000-8000-00000000fb01''');
SELECT 'BEHAVIOUR', 'owner updates own tracking sites', pg_temp.try('UPDATE tracking_sites SET name = name');
SELECT 'BEHAVIOUR', 'owner inserts a conversion event', pg_temp.try(format('INSERT INTO conversion_events (owner_id, project_id, link_id, click_id, event_type, dedupe_key) SELECT %L, project_id, link_id, ''x'', ''visit'', ''rls-check'' FROM _own', :'owner'));

-- the other user: sees only the fixture rows created above
SELECT set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true) IS NOT NULL;
SELECT 'BEHAVIOUR', 'other user sees clicks', count(*) FROM link_clicks;
SELECT 'BEHAVIOUR', 'other user sees clicks of an owner link', count(*) FROM link_clicks WHERE link_id = (SELECT link_id FROM _own);
SELECT 'BEHAVIOUR', 'other user sees links', count(*) FROM links;
SELECT 'BEHAVIOUR', 'other user sees projects', count(*) FROM projects;
SELECT 'BEHAVIOUR', 'other user sees brands', count(*) FROM brands;
SELECT 'BEHAVIOUR', 'other user sees tracking sites', count(*) FROM tracking_sites;
SELECT 'BEHAVIOUR', 'other user sees conversion events', count(*) FROM conversion_events;
SELECT 'BEHAVIOUR', 'other user deletes clicks of an owner link', pg_temp.try(format('DELETE FROM link_clicks WHERE link_id = %L', link_id)) FROM _own;
SELECT 'BEHAVIOUR', 'other user updates an owner link', pg_temp.try(format('UPDATE links SET link_title = ''Hacked'' WHERE id = %L', link_id)) FROM _own;
SELECT 'BEHAVIOUR', 'other user deletes an owner project', pg_temp.try(format('DELETE FROM projects WHERE id = %L', project_id)) FROM _own;
SELECT 'BEHAVIOUR', 'other user counts through click_counts_per_link', coalesce(sum(clicks), 0) FROM click_counts_per_link(ARRAY(SELECT link_id FROM _own));
SELECT 'BEHAVIOUR', 'other user counts through click_counts_per_creator', coalesce(sum(clicks), 0) FROM click_counts_per_creator(ARRAY(SELECT link_id FROM _own));

-- a visitor who is not signed in
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true) IS NOT NULL;
SELECT 'BEHAVIOUR', 'anon sees clicks', count(*) FROM link_clicks;
SELECT 'BEHAVIOUR', 'anon sees links', count(*) FROM links;
SELECT 'BEHAVIOUR', 'anon inserts a click', pg_temp.try(format('INSERT INTO link_clicks (link_id) VALUES (%L)', link_id)) FROM _own;
SELECT 'BEHAVIOUR', 'anon calls click_counts_per_link', pg_temp.try(format('SELECT * FROM click_counts_per_link(ARRAY[%L::uuid])', link_id)) FROM _own;
ROLLBACK;

-- Objects that only exist after the migration (skipped before it).
SELECT to_regclass('public.link_click_stats') IS NOT NULL AS migrated \gset
\if :migrated
\echo '== after the migration only: the rollup and the new functions through RLS'
BEGIN;
CREATE TEMP TABLE _own ON COMMIT DROP AS
SELECT ARRAY(SELECT l.id FROM links l JOIN projects p ON p.id = l.project_id WHERE p.user_id = :'owner') AS link_ids;
GRANT SELECT ON _own TO authenticated, anon;
SELECT 'AFTER', 'rollup rows of the owner (counted as superuser)', count(*) FROM link_click_stats WHERE link_id = ANY ((SELECT link_ids FROM _own)::uuid[]);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true) IS NOT NULL;
SELECT 'AFTER', 'owner sees rollup rows', count(*) FROM link_click_stats;
SELECT 'AFTER', 'owner writes the rollup', pg_temp.try('UPDATE link_click_stats SET clicks = 0');
SELECT 'AFTER', 'owner calls record_click', pg_temp.try(format('SELECT record_click(jsonb_build_object(''link_id'', %L))', link_ids[1])) FROM _own;
SELECT 'AFTER', 'owner calls rebuild_link_click_stats', pg_temp.try('SELECT rebuild_link_click_stats()');
SELECT 'AFTER', 'owner: click_report all-time clicks', click_report(link_ids, NULL, NULL, 'Asia/Kolkata') #> '{allTime,clicks}' FROM _own;
SELECT 'AFTER', 'owner: link_click_stats_summary clicks', sum(clicks) FROM link_click_stats_summary((SELECT link_ids FROM _own));
SELECT set_config('request.jwt.claims', json_build_object('sub', :'other', 'role', 'authenticated')::text, true) IS NOT NULL;
SELECT 'AFTER', 'other user sees rollup rows', count(*) FROM link_click_stats;
SELECT 'AFTER', 'other user: click_report all-time clicks of the owner links', click_report(link_ids, NULL, NULL, 'Asia/Kolkata') #> '{allTime,clicks}' FROM _own;
SELECT 'AFTER', 'other user: click_report filtered (raw path) clicks', click_report(link_ids, NULL, NULL, 'UTC', false, '{"country":"India"}') #> '{totals,clicks}' FROM _own;
SELECT 'AFTER', 'other user: link_click_stats_summary rows', count(*) FROM link_click_stats_summary((SELECT link_ids FROM _own));
SET LOCAL ROLE anon;
SELECT 'AFTER', 'anon reads the rollup', pg_temp.try('SELECT count(*) FROM link_click_stats');
SELECT 'AFTER', 'anon calls click_report', pg_temp.try(format('SELECT click_report(%L::uuid[], NULL, NULL, ''UTC'')', link_ids)) FROM _own;
SELECT 'AFTER', 'anon calls record_click', pg_temp.try(format('SELECT record_click(jsonb_build_object(''link_id'', %L))', link_ids[1])) FROM _own;
ROLLBACK;
\endif
