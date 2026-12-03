/*
  # Click scale: one link at 1,000 clicks a minute, dashboards that stay fast

  Until now every click cost two round trips (count the visitor's recent
  clicks, then insert), every analytics screen downloaded all click rows of a
  link and added them up in the browser, dashboards ran count(*) over
  link_clicks on every page view, row level security ran a correlated EXISTS
  for every click row, and each insert maintained 13 indexes.

  This migration moves the counting into the database:

  1. Indexes on link_clicks: 13 -> 5. Two new covering indexes
     (link + time, link + visitor + time) replace ten that no query needs.

  2. Row level security checked once per query (a hashed list of the owner's
     links) instead of once per row. Same rules, same policy names.

  3. link_click_stats: a small rollup table (clicks per link, day, traffic
     type and dimension value) kept up to date by triggers in the same
     transaction as the click, so it is always exact. Days are calendar days
     in linkto_stats_time_zone() (Asia/Kolkata).
     rebuild_link_click_stats() recomputes it from the raw rows.

  4. record_click(): burst check + insert in one round trip, safe to retry.

  5. Read functions that answer from the rollup: click_counts_per_link,
     click_counts_per_creator (same signatures as before),
     link_click_stats_summary and click_report (a whole analytics page as
     one JSON document).

  ## Running it on a large table

  The file is one transaction. It never rewrites link_clicks, but while it
  runs new clicks wait (they are not lost unless the wait exceeds the
  caller's statement timeout): two index builds, then the rollup backfill
  under LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE so no click can
  slip between the backfill and the triggers. Readers keep working until the
  last step (dropping the old indexes and swapping the policies), which is
  instant. To shorten the write pause on a table with many millions of rows,
  build the two indexes beforehand, outside a transaction; the migration then
  skips them:

    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_link_clicks_link_time_type
      ON link_clicks (link_id, clicked_at DESC) INCLUDE (traffic_type);
    CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_link_clicks_link_visitor_time
      ON link_clicks (link_id, visitor_hash, clicked_at DESC) INCLUDE (traffic_type);

  Afterwards `VACUUM (ANALYZE) link_clicks;` makes index-only scans effective
  immediately (autovacuum gets there on its own otherwise).

  Safe to run more than once: the second run changes nothing and does not
  repeat the backfill.
*/

-- ---------------------------------------------------------------------------
-- 1. Shared helpers
-- ---------------------------------------------------------------------------

-- The time zone whose calendar days the rollup is keyed by. The product is
-- India-first, so viewers in this zone never touch raw click rows.
-- Changing it requires: SELECT rebuild_link_click_stats();
CREATE OR REPLACE FUNCTION linkto_stats_time_zone()
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$ SELECT 'Asia/Kolkata'::text $$;

-- Mirrors referrerLabel() in lib/click-aggregation.ts: hostname of the URL,
-- lower-cased, without a leading "www."; '' when missing or not a URL.
-- Handles any scheme (android-app://com.instagram.android/), credentials,
-- ports and bracketed IPv6 hosts.
CREATE OR REPLACE FUNCTION linkto_referrer_host(p_referrer text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT coalesce(
    regexp_replace(
      lower(substring(
        btrim(p_referrer, E' \t\n\r\f')
        FROM '^[A-Za-z][A-Za-z0-9+.-]*://(?:[^/?#\\]*@)?(\[[^]]*\]|[^:/?#\\]*)'
      )),
      '^www\.', ''),
    '')
$$;

-- Timestamps in JSON: the same text PostgREST sends for a timestamptz column
-- ("2026-11-26T09:30:00.123456+00:00"), always in UTC.
CREATE OR REPLACE FUNCTION linkto_iso(p_at timestamptz)
RETURNS text
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$ SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"+00:00"') $$;

-- The rollup day a click belongs to.
CREATE OR REPLACE FUNCTION linkto_stats_day(p_at timestamptz)
RETURNS date
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$ SELECT (p_at AT TIME ZONE linkto_stats_time_zone())::date $$;

-- THE definition of how one click is counted in the rollup: one row per
-- dimension it belongs to. The triggers, the rebuild and the raw-row parts of
-- the read functions all go through this function, so they cannot disagree.
--
--   all        lifetime counter of the link (day 0001-01-01)
--   total      clicks per day
--   creator    creator_username
--   place      city, state, country joined with chr(31)
--   client     device_type, browser, os joined with chr(31)
--   referrer   linkto_referrer_host(referrer)
--   submission submission_number
--   reason     bot_reason (only for clicks that are not human)
--
-- Values are truncated so that a hostile URL path segment can never exceed
-- the btree row limit and make the click insert fail. A click without a
-- timestamp only counts towards 'all' (it belongs to no day).
--
-- Written as UNION ALL branches with the conditions outside (not as VALUES,
-- not with a WHERE per branch) on purpose: Postgres inlines this form into
-- the calling query, drops the branches a caller filters out
-- (dim = 'creator' keeps one), runs it about twice as fast as the VALUES form
-- and can still use parallel workers for the rebuild.
CREATE OR REPLACE FUNCTION linkto_click_dims(
  p_clicked_at timestamptz,
  p_traffic_type text,
  p_creator_username text,
  p_submission_number text,
  p_country text,
  p_state text,
  p_city text,
  p_device_type text,
  p_browser text,
  p_os text,
  p_referrer text,
  p_bot_reason text
)
RETURNS TABLE (dim text, day date, value text)
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT v.dim, v.day, v.value
  FROM (
    SELECT 'all'::text AS dim, DATE '0001-01-01' AS day, ''::text AS value
    UNION ALL
    SELECT 'total', linkto_stats_day(p_clicked_at), ''
    UNION ALL
    SELECT 'creator', linkto_stats_day(p_clicked_at), left(coalesce(p_creator_username, ''), 160)
    UNION ALL
    SELECT 'place', linkto_stats_day(p_clicked_at),
           left(coalesce(p_city, ''), 80) || chr(31) ||
           left(coalesce(p_state, ''), 80) || chr(31) ||
           left(coalesce(p_country, ''), 80)
    UNION ALL
    SELECT 'client', linkto_stats_day(p_clicked_at),
           left(coalesce(p_device_type, ''), 40) || chr(31) ||
           left(coalesce(p_browser, ''), 40) || chr(31) ||
           left(coalesce(p_os, ''), 40)
    UNION ALL
    SELECT 'referrer', linkto_stats_day(p_clicked_at), left(linkto_referrer_host(p_referrer), 120)
    UNION ALL
    SELECT 'submission', linkto_stats_day(p_clicked_at), left(coalesce(p_submission_number, ''), 40)
    UNION ALL
    SELECT 'reason', linkto_stats_day(p_clicked_at), left(coalesce(p_bot_reason, ''), 160)
  ) v
  WHERE (v.dim = 'all' OR p_clicked_at IS NOT NULL)
    AND (v.dim <> 'reason' OR p_traffic_type <> 'human')
$$;

-- Splits [p_from, p_to) into the whole stats-zone days it contains (answered
-- from the rollup) and at most two partial edge intervals (answered from raw
-- rows). NULL bounds are open. day_from is NULL when no whole day fits; then
-- a_* is the whole interval.
--
-- When p_to is more than a minute in the future, today counts as a whole
-- day: nothing has been clicked after now. (A click stamped further in the
-- future than that is only counted once its time has come.)
CREATE OR REPLACE FUNCTION linkto_stats_split(
  p_from timestamptz,
  p_to timestamptz,
  OUT day_from date,
  OUT day_to date,
  OUT a_from timestamptz,
  OUT a_to timestamptz,
  OUT b_from timestamptz,
  OUT b_to timestamptz
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_zone text := linkto_stats_time_zone();
  v_open_end boolean := p_to IS NULL OR p_to >= now() + interval '1 minute';
  v_day date;
  v_start timestamptz;
BEGIN
  IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from >= p_to THEN
    RETURN;
  END IF;

  IF p_from IS NULL THEN
    day_from := '-infinity';
  ELSE
    v_day := (p_from AT TIME ZONE v_zone)::date;
    v_start := v_day::timestamp AT TIME ZONE v_zone;
    day_from := CASE WHEN v_start = p_from THEN v_day ELSE v_day + 1 END;
  END IF;

  IF p_to IS NULL THEN
    day_to := 'infinity';
  ELSIF v_open_end THEN
    day_to := (now() AT TIME ZONE v_zone)::date;
  ELSE
    day_to := (p_to AT TIME ZONE v_zone)::date - 1;
  END IF;

  IF day_from > day_to THEN
    day_from := NULL;
    day_to := NULL;
    a_from := p_from;
    a_to := p_to;
    RETURN;
  END IF;

  IF p_from IS NOT NULL THEN
    v_start := day_from::timestamp AT TIME ZONE v_zone;
    IF p_from < v_start THEN
      a_from := p_from;
      a_to := v_start;
    END IF;
  END IF;

  IF NOT v_open_end THEN
    v_start := (day_to + 1)::timestamp AT TIME ZONE v_zone;
    IF v_start < p_to THEN
      b_from := v_start;
      b_to := p_to;
    END IF;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Rollup table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS link_click_stats (
  link_id uuid NOT NULL REFERENCES links(id) ON DELETE CASCADE,
  dim text NOT NULL,          -- 'all' | 'total' | 'creator' | 'place' | 'client' | 'referrer' | 'submission' | 'reason'
  day date NOT NULL,          -- calendar day in linkto_stats_time_zone(); DATE '0001-01-01' for dim 'all'
  traffic_type text NOT NULL, -- human | bot | datacenter | suspicious
  value text NOT NULL DEFAULT '',
  clicks bigint NOT NULL,
  last_click_at timestamptz NOT NULL,
  PRIMARY KEY (link_id, dim, day, traffic_type, value)
);

COMMENT ON TABLE link_click_stats IS
  'Exact click counts per link, day (in linkto_stats_time_zone()), traffic type and dimension value. Maintained by triggers on link_clicks; rebuild with rebuild_link_click_stats().';
COMMENT ON COLUMN link_click_stats.last_click_at IS
  'Time of the newest click counted in this row. After clicks are deleted or reclassified it can stay at the removed click''s time (high-water mark) until rebuild_link_click_stats() runs. -infinity when the only clicks have no timestamp.';

-- The same few rows of a busy link are updated for every click: leave room on
-- each page so those updates stay on the page (HOT), and vacuum early.
ALTER TABLE link_click_stats SET (
  fillfactor = 80,
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_analyze_scale_factor = 0.02
);

ALTER TABLE link_click_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view click stats of own links" ON link_click_stats;
CREATE POLICY "Users can view click stats of own links"
  ON link_click_stats FOR SELECT
  TO authenticated
  USING (
    link_id IN (
      SELECT l.id
      FROM links l
      JOIN projects p ON p.id = l.project_id
      WHERE p.user_id = (SELECT auth.uid())
    )
  );

REVOKE ALL ON link_click_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT ON link_click_stats TO authenticated;
GRANT ALL ON link_click_stats TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Triggers that keep the rollup exact
-- ---------------------------------------------------------------------------
-- Statement-level triggers with transition tables: one upsert per statement,
-- however many rows it touched. Rows are written in primary-key order, so
-- every transaction takes its row locks in the same order and concurrent
-- multi-row statements cannot deadlock on the rollup.
--
-- SECURITY DEFINER: the roles that write clicks have no write access to
-- link_click_stats.

CREATE OR REPLACE FUNCTION link_click_stats_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO link_click_stats AS s (link_id, dim, day, traffic_type, value, clicks, last_click_at)
  SELECT n.link_id, d.dim, d.day, n.traffic_type, d.value,
         count(*), max(coalesce(n.clicked_at, '-infinity'))
  FROM new_rows n
  CROSS JOIN LATERAL linkto_click_dims(
    n.clicked_at, n.traffic_type, n.creator_username, n.submission_number,
    n.country, n.state, n.city, n.device_type, n.browser, n.os,
    n.referrer, n.bot_reason) d
  -- A click whose link is gone has no rollup row to count into (the rollup's
  -- link_id is a foreign key); such orphan clicks exist in databases whose
  -- link_clicks lost its own foreign key.
  WHERE EXISTS (SELECT 1 FROM links l WHERE l.id = n.link_id)
  GROUP BY n.link_id, d.dim, d.day, n.traffic_type, d.value
  ORDER BY n.link_id, d.dim, d.day, n.traffic_type, d.value
  ON CONFLICT (link_id, dim, day, traffic_type, value) DO UPDATE
    SET clicks = s.clicks + EXCLUDED.clicks,
        last_click_at = greatest(s.last_click_at, EXCLUDED.last_click_at);
  RETURN NULL;
END;
$$;

-- Applies the difference between the old and the new version of the rows
-- whose counted columns changed (old negative, new positive, netted per key);
-- rows that reach zero are removed. Costs O(changed rows): an update that
-- touches no counted column does no rollup work beyond comparing the rows.
-- last_click_at is only ever raised here (see the column comment).
CREATE OR REPLACE FUNCTION link_click_stats_on_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_links uuid[];
  v_dims text[];
  v_days date[];
  v_types text[];
  v_values text[];
BEGIN
  WITH applied AS (
    INSERT INTO link_click_stats AS s (link_id, dim, day, traffic_type, value, clicks, last_click_at)
    SELECT x.link_id, d.dim, d.day, x.traffic_type, d.value,
           sum(x.sign),
           coalesce(max(x.clicked_at) FILTER (WHERE x.sign > 0), '-infinity')
    FROM old_rows o
    FULL JOIN new_rows n ON n.id = o.id
    CROSS JOIN LATERAL (VALUES
      (-1, o.id IS NOT NULL, o.link_id, o.clicked_at, o.traffic_type, o.creator_username,
       o.submission_number, o.country, o.state, o.city, o.device_type, o.browser, o.os,
       o.referrer, o.bot_reason),
      (1, n.id IS NOT NULL, n.link_id, n.clicked_at, n.traffic_type, n.creator_username,
       n.submission_number, n.country, n.state, n.city, n.device_type, n.browser, n.os,
       n.referrer, n.bot_reason)
    ) AS x(sign, present, link_id, clicked_at, traffic_type, creator_username,
           submission_number, country, state, city, device_type, browser, os,
           referrer, bot_reason)
    CROSS JOIN LATERAL linkto_click_dims(
      x.clicked_at, x.traffic_type, x.creator_username, x.submission_number,
      x.country, x.state, x.city, x.device_type, x.browser, x.os,
      x.referrer, x.bot_reason) d
    WHERE x.present
      AND EXISTS (SELECT 1 FROM links l WHERE l.id = x.link_id)
      AND (o.id IS NULL OR n.id IS NULL
           OR ROW(o.link_id, o.clicked_at, o.traffic_type, o.creator_username,
                  o.submission_number, o.country, o.state, o.city, o.device_type,
                  o.browser, o.os, o.referrer, o.bot_reason)
              IS DISTINCT FROM
              ROW(n.link_id, n.clicked_at, n.traffic_type, n.creator_username,
                  n.submission_number, n.country, n.state, n.city, n.device_type,
                  n.browser, n.os, n.referrer, n.bot_reason))
    GROUP BY x.link_id, d.dim, d.day, x.traffic_type, d.value
    HAVING sum(x.sign) <> 0 OR bool_or(x.sign > 0)
    ORDER BY x.link_id, d.dim, d.day, x.traffic_type, d.value
    ON CONFLICT (link_id, dim, day, traffic_type, value) DO UPDATE
      SET clicks = s.clicks + EXCLUDED.clicks,
          last_click_at = greatest(s.last_click_at, EXCLUDED.last_click_at)
    RETURNING s.link_id, s.dim, s.day, s.traffic_type, s.value, s.clicks
  )
  SELECT array_agg(a.link_id), array_agg(a.dim), array_agg(a.day),
         array_agg(a.traffic_type), array_agg(a.value)
  INTO v_links, v_dims, v_days, v_types, v_values
  FROM applied a
  WHERE a.clicks <= 0;

  IF v_links IS NOT NULL THEN
    DELETE FROM link_click_stats s
    USING unnest(v_links, v_dims, v_days, v_types, v_values)
          AS z(link_id, dim, day, traffic_type, value)
    WHERE s.link_id = z.link_id AND s.dim = z.dim AND s.day = z.day
      AND s.traffic_type = z.traffic_type AND s.value = z.value
      AND s.clicks <= 0;
  END IF;
  RETURN NULL;
END;
$$;

-- Subtracts deleted clicks. Clicks whose link no longer exists are skipped:
-- when a link (or a project) is deleted, its clicks and its rollup rows both
-- cascade away, so a link with millions of clicks costs no rollup work.
CREATE OR REPLACE FUNCTION link_click_stats_on_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_live uuid[];
  v_links uuid[];
  v_dims text[];
  v_days date[];
  v_types text[];
  v_values text[];
BEGIN
  SELECT array_agg(l.id) INTO v_live
  FROM links l
  WHERE l.id IN (SELECT DISTINCT o.link_id FROM old_rows o);

  IF v_live IS NULL THEN
    RETURN NULL;
  END IF;

  WITH applied AS (
    INSERT INTO link_click_stats AS s (link_id, dim, day, traffic_type, value, clicks, last_click_at)
    SELECT o.link_id, d.dim, d.day, o.traffic_type, d.value, -count(*), '-infinity'
    FROM old_rows o
    CROSS JOIN LATERAL linkto_click_dims(
      o.clicked_at, o.traffic_type, o.creator_username, o.submission_number,
      o.country, o.state, o.city, o.device_type, o.browser, o.os,
      o.referrer, o.bot_reason) d
    WHERE o.link_id = ANY (v_live)
    GROUP BY o.link_id, d.dim, d.day, o.traffic_type, d.value
    ORDER BY o.link_id, d.dim, d.day, o.traffic_type, d.value
    ON CONFLICT (link_id, dim, day, traffic_type, value) DO UPDATE
      SET clicks = s.clicks + EXCLUDED.clicks
    RETURNING s.link_id, s.dim, s.day, s.traffic_type, s.value, s.clicks
  )
  SELECT array_agg(a.link_id), array_agg(a.dim), array_agg(a.day),
         array_agg(a.traffic_type), array_agg(a.value)
  INTO v_links, v_dims, v_days, v_types, v_values
  FROM applied a
  WHERE a.clicks <= 0;

  IF v_links IS NOT NULL THEN
    DELETE FROM link_click_stats s
    USING unnest(v_links, v_dims, v_days, v_types, v_values)
          AS z(link_id, dim, day, traffic_type, value)
    WHERE s.link_id = z.link_id AND s.dim = z.dim AND s.day = z.day
      AND s.traffic_type = z.traffic_type AND s.value = z.value
      AND s.clicks <= 0;
  END IF;
  RETURN NULL;
END;
$$;

-- TRUNCATE link_clicks empties the rollup too.
CREATE OR REPLACE FUNCTION link_click_stats_on_truncate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  TRUNCATE link_click_stats;
  RETURN NULL;
END;
$$;

-- Deleting a link removes its clicks and its rollup rows through two
-- ON DELETE CASCADE constraints, and Postgres runs those in the order of
-- their internal trigger names, which differs from database to database. If
-- the rollup rows went first, a click of that link being updated or deleted
-- at the same moment would wait for them while the link delete waits for the
-- click: a deadlock. This trigger sorts before every cascade and removes the
-- clicks first, so the order is always clicks, then rollup rows.
CREATE OR REPLACE FUNCTION links_delete_clicks_first()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM link_clicks WHERE link_id = OLD.id;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER "00_delete_clicks_first"
  AFTER DELETE ON links
  FOR EACH ROW EXECUTE FUNCTION links_delete_clicks_first();

REVOKE ALL ON FUNCTION links_delete_clicks_first() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION link_click_stats_on_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION link_click_stats_on_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION link_click_stats_on_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION link_click_stats_on_truncate() FROM PUBLIC, anon, authenticated;

-- Exact recompute of the rollup from the raw rows, for the given links or for
-- all of them. Click writes wait while it runs (reads do not). Returns the
-- number of rollup rows written. Run it after changing
-- linkto_stats_time_zone(), after reclassifying or deleting clicks (to make
-- last_click_at exact again), or whenever the rollup is in doubt.
--
-- The counts are computed into a temporary table first: Postgres runs a
-- CREATE TABLE AS on several cores, an INSERT ... SELECT on one.
CREATE OR REPLACE FUNCTION rebuild_link_click_stats(p_link_ids uuid[] DEFAULT NULL)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET work_mem = '64MB'
AS $$
DECLARE
  v_rows bigint;
BEGIN
  LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE;

  DROP TABLE IF EXISTS pg_temp.link_click_stats_rebuild;

  IF p_link_ids IS NULL THEN
    CREATE TEMP TABLE link_click_stats_rebuild ON COMMIT DROP AS
    SELECT c.link_id, d.dim, d.day, c.traffic_type, d.value,
           count(*) AS clicks, max(coalesce(c.clicked_at, '-infinity')) AS last_click_at
    FROM link_clicks c
    -- Only clicks of existing links: see link_click_stats_on_insert().
    JOIN links l ON l.id = c.link_id
    CROSS JOIN LATERAL linkto_click_dims(
      c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
      c.country, c.state, c.city, c.device_type, c.browser, c.os,
      c.referrer, c.bot_reason) d
    GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value;

    DELETE FROM link_click_stats;
  ELSE
    CREATE TEMP TABLE link_click_stats_rebuild ON COMMIT DROP AS
    SELECT c.link_id, d.dim, d.day, c.traffic_type, d.value,
           count(*) AS clicks, max(coalesce(c.clicked_at, '-infinity')) AS last_click_at
    FROM link_clicks c
    -- Only clicks of existing links: see link_click_stats_on_insert().
    JOIN links l ON l.id = c.link_id
    CROSS JOIN LATERAL linkto_click_dims(
      c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
      c.country, c.state, c.city, c.device_type, c.browser, c.os,
      c.referrer, c.bot_reason) d
    WHERE c.link_id = ANY (p_link_ids)
    GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value;

    DELETE FROM link_click_stats s WHERE s.link_id = ANY (p_link_ids);
  END IF;

  INSERT INTO link_click_stats (link_id, dim, day, traffic_type, value, clicks, last_click_at)
  SELECT r.link_id, r.dim, r.day, r.traffic_type, r.value, r.clicks, r.last_click_at
  FROM pg_temp.link_click_stats_rebuild r
  ORDER BY r.link_id, r.dim, r.day, r.traffic_type, r.value;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  DROP TABLE pg_temp.link_click_stats_rebuild;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION rebuild_link_click_stats(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rebuild_link_click_stats(uuid[]) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. New indexes on link_clicks
-- ---------------------------------------------------------------------------

-- Range scans by link and time; index-only daily series in any time zone.
CREATE INDEX IF NOT EXISTS idx_link_clicks_link_time_type
  ON link_clicks (link_id, clicked_at DESC) INCLUDE (traffic_type);

-- The burst check, and ordered index-only unique-visitor counting with
-- hash-prefix sampling.
CREATE INDEX IF NOT EXISTS idx_link_clicks_link_visitor_time
  ON link_clicks (link_id, visitor_hash, clicked_at DESC) INCLUDE (traffic_type);

-- ---------------------------------------------------------------------------
-- 5. Install the triggers and backfill the rollup
-- ---------------------------------------------------------------------------
-- One statement, so that even without a surrounding transaction no click can
-- slip between the backfill and the triggers. The backfill only runs when the
-- triggers were not installed before.

DO $$
DECLARE
  v_installed integer;
BEGIN
  LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE;

  SELECT count(*) INTO v_installed
  FROM pg_trigger t
  WHERE t.tgrelid = 'public.link_clicks'::regclass
    AND NOT t.tgisinternal
    AND t.tgname IN ('link_click_stats_insert', 'link_click_stats_update',
                     'link_click_stats_delete', 'link_click_stats_truncate');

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

  IF v_installed < 4 THEN
    PERFORM rebuild_link_click_stats();
  END IF;
END $$;

ANALYZE link_click_stats;

-- ---------------------------------------------------------------------------
-- 6. record_click: burst check + insert in one round trip
-- ---------------------------------------------------------------------------
-- p_click has link_clicks column names as keys; unknown keys are ignored so
-- the payload can grow without a new signature.
--
-- A click the app classified as human is stored as 'suspicious' when the
-- same visitor already clicked the same link p_burst_threshold times or more
-- in the last p_burst_window_seconds: the burst rule of classifyClick() in
-- lib/bot-detection.ts, which comes last there (bot, datacenter, missing
-- Accept-Language, burst).
--
-- Safe to retry: a click_id that is already stored is not inserted again and
-- does not raise; the stored row's traffic_type is returned.
CREATE OR REPLACE FUNCTION record_click(
  p_click jsonb,
  p_burst_window_seconds integer DEFAULT 60,
  p_burst_threshold integer DEFAULT 5
)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_link_id uuid := (p_click ->> 'link_id')::uuid;
  v_visitor text := nullif(p_click ->> 'visitor_hash', '');
  v_click_id text := nullif(p_click ->> 'click_id', '');
  v_type text := coalesce(nullif(p_click ->> 'traffic_type', ''), 'human');
  v_reason text := p_click ->> 'bot_reason';
  v_recent integer;
  v_stored text;
BEGIN
  IF v_type = 'human' AND v_visitor IS NOT NULL THEN
    SELECT count(*) INTO v_recent
    FROM link_clicks c
    WHERE c.link_id = v_link_id
      AND c.visitor_hash = v_visitor
      AND c.clicked_at >= now() - make_interval(secs => p_burst_window_seconds);

    IF v_recent >= p_burst_threshold THEN
      v_type := 'suspicious';
      v_reason := format('Burst: %s clicks in %ss', v_recent, p_burst_window_seconds);
    END IF;
  END IF;

  INSERT INTO link_clicks (
    link_id, platform_name, creator_username, submission_number, user_agent,
    ip_address, referrer, country, state, city, device_type, browser, os,
    asn, isp, is_hosting, visitor_hash, traffic_type, bot_reason, clicked_at,
    click_id
  )
  VALUES (
    v_link_id,
    p_click ->> 'platform_name',
    p_click ->> 'creator_username',
    p_click ->> 'submission_number',
    p_click ->> 'user_agent',
    p_click ->> 'ip_address',
    p_click ->> 'referrer',
    p_click ->> 'country',
    p_click ->> 'state',
    p_click ->> 'city',
    p_click ->> 'device_type',
    p_click ->> 'browser',
    p_click ->> 'os',
    p_click ->> 'asn',
    p_click ->> 'isp',
    (p_click ->> 'is_hosting')::boolean,
    v_visitor,
    v_type,
    v_reason,
    coalesce((p_click ->> 'clicked_at')::timestamptz, now()),
    v_click_id
  )
  ON CONFLICT (click_id) WHERE click_id IS NOT NULL DO NOTHING
  RETURNING traffic_type INTO v_stored;

  IF v_stored IS NULL AND v_click_id IS NOT NULL THEN
    SELECT c.traffic_type INTO v_stored FROM link_clicks c WHERE c.click_id = v_click_id;
  END IF;

  RETURN coalesce(v_stored, v_type);
END;
$$;

REVOKE ALL ON FUNCTION record_click(jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_click(jsonb, integer, integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 7. Read functions
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER: row level security applies to signed-in users. Shared
-- reports call them with the service role after checking the project
-- password.

-- Lifetime click count per link, from the rollup. Links without clicks are
-- not returned (as before).
CREATE OR REPLACE FUNCTION click_counts_per_link(
  p_link_ids uuid[],
  p_human_only boolean DEFAULT false
)
RETURNS TABLE (link_id uuid, clicks bigint)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT s.link_id, sum(s.clicks)::bigint AS clicks
  FROM link_click_stats s
  WHERE s.link_id = ANY (p_link_ids)
    AND s.dim = 'all'
    AND s.day = DATE '0001-01-01'
    AND (NOT coalesce(p_human_only, false) OR s.traffic_type = 'human')
  GROUP BY s.link_id
  ORDER BY s.link_id;
$$;

-- Totals, last click and a zero-filled daily trend per link, from the rollup.
-- One row per requested link that has at least one click. The trend arrays
-- have exactly p_trend_days elements (clamped to 1..90), oldest to newest,
-- for the stats-zone days ending today; trend_start is the first of them.
CREATE OR REPLACE FUNCTION link_click_stats_summary(
  p_link_ids uuid[],
  p_trend_days integer DEFAULT 14
)
RETURNS TABLE (
  link_id uuid,
  clicks bigint,
  human_clicks bigint,
  last_click_at timestamptz,
  last_human_click_at timestamptz,
  trend_start date,
  trend bigint[],
  human_trend bigint[]
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH cfg AS (
    SELECT least(greatest(coalesce(p_trend_days, 14), 1), 90) AS n,
           (now() AT TIME ZONE linkto_stats_time_zone())::date AS today
  ),
  tot AS (
    SELECT s.link_id,
           sum(s.clicks)::bigint AS clicks,
           coalesce(sum(s.clicks) FILTER (WHERE s.traffic_type = 'human'), 0)::bigint AS human_clicks,
           max(nullif(s.last_click_at, '-infinity')) AS last_click_at,
           max(nullif(s.last_click_at, '-infinity'))
             FILTER (WHERE s.traffic_type = 'human') AS last_human_click_at
    FROM link_click_stats s
    WHERE s.link_id = ANY (p_link_ids)
      AND s.dim = 'all'
      AND s.day = DATE '0001-01-01'
    GROUP BY s.link_id
  ),
  daily AS (
    SELECT s.link_id, s.day,
           sum(s.clicks)::bigint AS clicks,
           coalesce(sum(s.clicks) FILTER (WHERE s.traffic_type = 'human'), 0)::bigint AS human_clicks
    FROM link_click_stats s
    CROSS JOIN cfg
    WHERE s.link_id = ANY (p_link_ids)
      AND s.dim = 'total'
      AND s.day > cfg.today - cfg.n
      AND s.day <= cfg.today
    GROUP BY s.link_id, s.day
  ),
  grid AS (
    SELECT t.link_id, g.i, cfg.today - (cfg.n - 1) + g.i AS day
    FROM tot t
    CROSS JOIN cfg
    CROSS JOIN LATERAL generate_series(0, cfg.n - 1) AS g(i)
  ),
  trends AS (
    SELECT g.link_id,
           array_agg(coalesce(d.clicks, 0) ORDER BY g.i) AS trend,
           array_agg(coalesce(d.human_clicks, 0) ORDER BY g.i) AS human_trend
    FROM grid g
    LEFT JOIN daily d ON d.link_id = g.link_id AND d.day = g.day
    GROUP BY g.link_id
  )
  SELECT t.link_id, t.clicks, t.human_clicks, t.last_click_at, t.last_human_click_at,
         cfg.today - (cfg.n - 1) AS trend_start, tr.trend, tr.human_trend
  FROM tot t
  CROSS JOIN cfg
  JOIN trends tr ON tr.link_id = t.link_id
  ORDER BY t.link_id;
$$;

-- Clicks per creator ('' = no creator in the URL), ordered by creator.
-- Whole stats-zone days inside [p_from, p_to) come from the rollup, only the
-- partial edge intervals from raw rows; all time is pure rollup.
CREATE OR REPLACE FUNCTION click_counts_per_creator(
  p_link_ids uuid[],
  p_human_only boolean DEFAULT false,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL
)
RETURNS TABLE (creator_username text, clicks bigint)
LANGUAGE plpgsql
STABLE
SET search_path = public
SET plan_cache_mode = force_custom_plan
AS $$
#variable_conflict use_column
DECLARE
  v_human boolean := coalesce(p_human_only, false);
  v_day_from date;
  v_day_to date;
  v_a_from timestamptz;
  v_a_to timestamptz;
  v_b_from timestamptz;
  v_b_to timestamptz;
BEGIN
  SELECT r.day_from, r.day_to, r.a_from, r.a_to, r.b_from, r.b_to
  INTO v_day_from, v_day_to, v_a_from, v_a_to, v_b_from, v_b_to
  FROM linkto_stats_split(p_from, p_to) r;

  RETURN QUERY
  SELECT x.value, sum(x.clicks)::bigint
  FROM (
    SELECT s.value, s.clicks
    FROM link_click_stats s
    WHERE s.link_id = ANY (p_link_ids)
      AND s.dim = 'creator'
      AND s.day >= v_day_from AND s.day <= v_day_to
      AND (NOT v_human OR s.traffic_type = 'human')
    UNION ALL
    SELECT d.value, 1::bigint
    FROM link_clicks c
    CROSS JOIN LATERAL linkto_click_dims(
      c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
      c.country, c.state, c.city, c.device_type, c.browser, c.os,
      c.referrer, c.bot_reason) d
    WHERE c.link_id = ANY (p_link_ids)
      AND d.dim = 'creator'
      AND ((c.clicked_at >= v_a_from AND c.clicked_at < v_a_to)
           OR (c.clicked_at >= v_b_from AND c.clicked_at < v_b_to))
      AND (NOT v_human OR c.traffic_type = 'human')
  ) x
  GROUP BY x.value
  ORDER BY x.value;
END;
$$;

-- The whole analytics page in one call. Returns exactly:
--
--   range      { startDate, endDate, timeZone }   the range actually used
--   totals     { clicks, uniqueVisitors, uniqueVisitorsApprox, firstClickAt, lastClickAt }
--   traffic    { total, human, bot, datacenter, suspicious, reasons: [{ label, clicks }] }
--   previous   { clicks } | null
--   series     [{ date, clicks }]                 days in p_tz that have clicks
--   creators   [{ creator, clicks, lastClickAt }] top 2,000
--   creatorCount, links [{ linkId, clicks }], countries, states (top 500),
--   cities (top 1,000), cityCount, devices, browsers, operatingSystems,
--   referrers (top 200), submissions
--   allTime    { clicks, firstClickAt, lastClickAt }
--   meta       { source: "rollup" | "raw" }
--
-- Every list is sorted by clicks descending, then label ascending (byte
-- order). A non-human click without a stored reason is listed under
-- "Unclassified", as the app always did.
--
-- Without a dimension filter the stats-zone days that lie fully inside the
-- range come from link_click_stats and only the partial edge intervals from
-- raw rows. With a filter the raw rows of the range are aggregated in one
-- pass. Unique visitors are exact up to 300,000 clicks in the range; above
-- that (unfiltered) they are estimated from a hash-prefix sample.
CREATE OR REPLACE FUNCTION click_report(
  p_link_ids uuid[],
  p_start date,
  p_end date,
  p_tz text,
  p_human_only boolean DEFAULT false,
  p_filters jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
SET plan_cache_mode = force_custom_plan
AS $$
DECLARE
  c_all_day CONSTANT date := DATE '0001-01-01';
  c_exact_visitors CONSTANT bigint := 300000;

  v_ids uuid[] := coalesce(p_link_ids, '{}'::uuid[]);
  v_human boolean := coalesce(p_human_only, false);
  v_filters jsonb := coalesce(p_filters, '{}'::jsonb);
  v_tz text := coalesce(nullif(btrim(p_tz), ''), 'UTC');
  v_stats_tz text := linkto_stats_time_zone();
  v_bad text;

  f_creator text;
  f_submission text;
  f_country text;
  f_state text;
  f_city text;
  f_device text;
  f_browser text;
  v_filtered boolean;

  v_all_clicks bigint;
  v_all_first timestamptz;
  v_all_last timestamptz;
  v_min_day date;

  v_today date;
  v_start date;
  v_end date;
  v_from timestamptz;
  v_to timestamptz;
  v_aligned boolean;

  v_day_from date;
  v_day_to date;
  v_a_from timestamptz;
  v_a_to timestamptz;
  v_b_from timestamptz;
  v_b_to timestamptz;
  v_source text;

  v_clicks bigint;
  v_first timestamptz;
  v_last timestamptz;
  v_traffic jsonb;
  v_lists jsonb;
  v_creator_count bigint;
  v_city_count bigint;
  v_series jsonb;
  v_unique bigint := 0;
  v_no_hash bigint := 0;
  v_approx boolean := false;
  v_prefix_len integer;
  v_prefix text;

  v_prev_from timestamptz;
  v_prev bigint;
BEGIN
  -- An unknown time zone name falls back to UTC.
  BEGIN
    PERFORM now() AT TIME ZONE v_tz;
  EXCEPTION WHEN invalid_parameter_value THEN
    v_tz := 'UTC';
  END;

  -- Filters: exact matches; "" means "empty / missing".
  IF jsonb_typeof(v_filters) <> 'object' THEN
    RAISE EXCEPTION 'click_report: p_filters must be a JSON object'
      USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(k, ', ' ORDER BY k) INTO v_bad
  FROM jsonb_object_keys(v_filters) k
  WHERE k NOT IN ('creator', 'submission', 'country', 'state', 'city', 'device', 'browser');
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'click_report: unknown filter key(s): %', v_bad
      USING ERRCODE = '22023';
  END IF;
  SELECT string_agg(e.key, ', ' ORDER BY e.key) INTO v_bad
  FROM jsonb_each(v_filters) e
  WHERE jsonb_typeof(e.value) NOT IN ('string', 'number', 'null');
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'click_report: filter value must be text: %', v_bad
      USING ERRCODE = '22023';
  END IF;
  f_creator := v_filters ->> 'creator';
  f_submission := v_filters ->> 'submission';
  f_country := v_filters ->> 'country';
  f_state := v_filters ->> 'state';
  f_city := v_filters ->> 'city';
  f_device := v_filters ->> 'device';
  f_browser := v_filters ->> 'browser';
  v_filtered := f_creator IS NOT NULL OR f_submission IS NOT NULL OR f_country IS NOT NULL
             OR f_state IS NOT NULL OR f_city IS NOT NULL OR f_device IS NOT NULL
             OR f_browser IS NOT NULL;

  -- All time: lifetime counters, and the first click found with one indexed
  -- lookup per link that has clicks on the earliest rollup day.
  SELECT coalesce(sum(s.clicks), 0)::bigint, max(nullif(s.last_click_at, '-infinity'))
  INTO v_all_clicks, v_all_last
  FROM link_click_stats s
  WHERE s.link_id = ANY (v_ids) AND s.dim = 'all' AND s.day = c_all_day;

  SELECT min(s.day) INTO v_min_day
  FROM link_click_stats s
  WHERE s.link_id = ANY (v_ids) AND s.dim = 'total';

  IF v_min_day IS NOT NULL THEN
    SELECT min(f.clicked_at) INTO v_all_first
    FROM (
      SELECT DISTINCT s.link_id
      FROM link_click_stats s
      WHERE s.link_id = ANY (v_ids) AND s.dim = 'total' AND s.day = v_min_day
    ) x
    CROSS JOIN LATERAL (
      SELECT c.clicked_at
      FROM link_clicks c
      WHERE c.link_id = x.link_id AND c.clicked_at IS NOT NULL
      ORDER BY c.clicked_at ASC
      LIMIT 1
    ) f;
  END IF;

  -- The range actually used.
  v_today := (now() AT TIME ZONE v_tz)::date;
  v_end := coalesce(p_end, v_today);
  v_start := coalesce(p_start, (v_all_first AT TIME ZONE v_tz)::date, v_today);
  IF p_start IS NULL AND v_start > v_end THEN
    v_start := v_end;
  END IF;
  v_from := v_start::timestamp AT TIME ZONE v_tz;
  v_to := (v_end + 1)::timestamp AT TIME ZONE v_tz;

  -- Do the calendar days of p_tz coincide with the stats-zone days for the
  -- whole range? Then the daily series can come from the rollup.
  v_aligned := v_tz = v_stats_tz
    OR (v_end - v_start BETWEEN 0 AND 4000
        AND NOT EXISTS (
          SELECT 1
          FROM generate_series(0, v_end - v_start + 1) AS g(i)
          WHERE ((v_start + g.i)::timestamp AT TIME ZONE v_tz)
             <> ((v_start + g.i)::timestamp AT TIME ZONE v_stats_tz)));

  IF v_filtered THEN
    v_a_from := v_from;
    v_a_to := v_to;
    v_source := 'raw';
  ELSE
    SELECT r.day_from, r.day_to, r.a_from, r.a_to, r.b_from, r.b_to
    INTO v_day_from, v_day_to, v_a_from, v_a_to, v_b_from, v_b_to
    FROM linkto_stats_split(v_from, v_to) r;
    v_source := CASE WHEN v_day_from IS NOT NULL THEN 'rollup' ELSE 'raw' END;
  END IF;

  -- Everything that is a count per dimension value, in one statement:
  -- rollup rows of the whole days plus the raw rows of the edges (or of the
  -- whole range when filtered), exploded by linkto_click_dims().
  WITH src AS (
    SELECT s.dim, s.value,
           CASE WHEN s.dim = 'total' THEN s.link_id END AS link_id,
           CASE WHEN s.dim = 'total' THEN s.traffic_type END AS traffic_type,
           s.clicks,
           s.last_click_at AS at
    FROM link_click_stats s
    WHERE s.link_id = ANY (v_ids)
      AND s.dim IN ('total', 'creator', 'place', 'client', 'referrer', 'submission', 'reason')
      AND s.day >= v_day_from AND s.day <= v_day_to
      AND (NOT v_human OR s.traffic_type = 'human' OR s.dim IN ('total', 'reason'))
    UNION ALL
    SELECT k.dim, k.value,
           CASE WHEN k.dim = 'total' THEN c.link_id END,
           CASE WHEN k.dim = 'total' THEN c.traffic_type END,
           1::bigint,
           c.clicked_at
    FROM link_clicks c
    CROSS JOIN LATERAL (
      SELECT d.dim, d.value
      FROM linkto_click_dims(
        c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
        c.country, c.state, c.city, c.device_type, c.browser, c.os,
        c.referrer, c.bot_reason) d
      WHERE d.dim <> 'all'
      UNION ALL
      SELECT 'series', to_char((c.clicked_at AT TIME ZONE v_tz)::date, 'YYYY-MM-DD')
      WHERE v_filtered
      UNION ALL
      SELECT 'visitor', coalesce(c.visitor_hash, '')
      WHERE v_filtered
    ) k
    WHERE c.link_id = ANY (v_ids)
      AND ((c.clicked_at >= v_a_from AND c.clicked_at < v_a_to)
           OR (c.clicked_at >= v_b_from AND c.clicked_at < v_b_to))
      AND (f_creator IS NULL
           OR CASE WHEN f_creator = '' THEN c.creator_username IS NULL OR c.creator_username = ''
                   ELSE c.creator_username = f_creator END)
      AND (f_submission IS NULL
           OR CASE WHEN f_submission = '' THEN c.submission_number IS NULL OR c.submission_number = ''
                   ELSE c.submission_number = f_submission END)
      AND (f_country IS NULL
           OR CASE WHEN f_country = '' THEN c.country IS NULL OR c.country = ''
                   ELSE c.country = f_country END)
      AND (f_state IS NULL
           OR CASE WHEN f_state = '' THEN c.state IS NULL OR c.state = ''
                   ELSE c.state = f_state END)
      AND (f_city IS NULL
           OR CASE WHEN f_city = '' THEN c.city IS NULL OR c.city = ''
                   ELSE c.city = f_city END)
      AND (f_device IS NULL
           OR CASE WHEN f_device = '' THEN c.device_type IS NULL OR c.device_type = ''
                   ELSE c.device_type = f_device END)
      AND (f_browser IS NULL
           OR CASE WHEN f_browser = '' THEN c.browser IS NULL OR c.browser = ''
                   ELSE c.browser = f_browser END)
      AND (NOT v_human OR c.traffic_type = 'human' OR k.dim IN ('total', 'reason'))
  ),
  agg AS MATERIALIZED (
    SELECT s.dim, s.value, s.link_id, s.traffic_type,
           sum(s.clicks)::bigint AS clicks,
           min(s.at) AS first_at,
           max(s.at) AS last_at
    FROM src s
    GROUP BY s.dim, s.value, s.link_id, s.traffic_type
  ),
  place AS (
    SELECT split_part(a.value, chr(31), 1) AS city,
           split_part(a.value, chr(31), 2) AS state,
           split_part(a.value, chr(31), 3) AS country,
           a.clicks
    FROM agg a
    WHERE a.dim = 'place'
  ),
  client AS (
    SELECT split_part(a.value, chr(31), 1) AS device,
           split_part(a.value, chr(31), 2) AS browser,
           split_part(a.value, chr(31), 3) AS os,
           a.clicks
    FROM agg a
    WHERE a.dim = 'client'
  ),
  -- kind, up to three label parts, clicks, newest click, how many to keep
  items(kind, l1, l2, l3, clicks, last_at, keep) AS (
    SELECT 'creators', a.value, '', '', a.clicks, a.last_at, 2000
    FROM agg a WHERE a.dim = 'creator'
    UNION ALL
    SELECT 'links', a.link_id::text, '', '', sum(a.clicks)::bigint, NULL::timestamptz, 2147483647
    FROM agg a
    WHERE a.dim = 'total' AND (NOT v_human OR a.traffic_type = 'human')
    GROUP BY a.link_id
    UNION ALL
    SELECT 'countries', p.country, '', '', sum(p.clicks)::bigint, NULL, 2147483647
    FROM place p WHERE p.country <> '' GROUP BY p.country
    UNION ALL
    SELECT 'states', p.state, p.country, '', sum(p.clicks)::bigint, NULL, 500
    FROM place p WHERE p.state <> '' GROUP BY p.state, p.country
    UNION ALL
    SELECT 'cities', p.city, p.state, p.country, sum(p.clicks)::bigint, NULL, 1000
    FROM place p WHERE p.city <> '' GROUP BY p.city, p.state, p.country
    UNION ALL
    SELECT 'devices', c.device, '', '', sum(c.clicks)::bigint, NULL, 2147483647
    FROM client c WHERE c.device <> '' GROUP BY c.device
    UNION ALL
    SELECT 'browsers', c.browser, '', '', sum(c.clicks)::bigint, NULL, 2147483647
    FROM client c WHERE c.browser <> '' GROUP BY c.browser
    UNION ALL
    SELECT 'operatingSystems', c.os, '', '', sum(c.clicks)::bigint, NULL, 2147483647
    FROM client c WHERE c.os <> '' GROUP BY c.os
    UNION ALL
    SELECT 'referrers', a.value, '', '', a.clicks, NULL, 200
    FROM agg a WHERE a.dim = 'referrer'
    UNION ALL
    SELECT 'submissions', a.value, '', '', a.clicks, NULL, 2147483647
    FROM agg a WHERE a.dim = 'submission' AND a.value <> ''
    UNION ALL
    SELECT 'reasons', r.label, '', '', sum(r.clicks)::bigint, NULL, 6
    FROM (
      SELECT CASE WHEN a.value = '' THEN 'Unclassified' ELSE a.value END AS label, a.clicks
      FROM agg a WHERE a.dim = 'reason'
    ) r
    GROUP BY r.label
    UNION ALL
    SELECT 'series', a.value, '', '', a.clicks, NULL, 2147483647
    FROM agg a WHERE a.dim = 'series'
  ),
  ranked AS (
    SELECT i.*,
           row_number() OVER (
             PARTITION BY i.kind
             ORDER BY CASE WHEN i.kind = 'series' THEN 0 ELSE -i.clicks END,
                      i.l1 COLLATE "C", i.l2 COLLATE "C", i.l3 COLLATE "C"
           ) AS rn
    FROM items i
  ),
  lists AS (
    SELECT r.kind,
           jsonb_agg(
             CASE r.kind
               WHEN 'creators' THEN jsonb_build_object(
                 'creator', r.l1, 'clicks', r.clicks, 'lastClickAt', linkto_iso(r.last_at))
               WHEN 'links' THEN jsonb_build_object('linkId', r.l1, 'clicks', r.clicks)
               WHEN 'states' THEN jsonb_build_object(
                 'state', r.l1, 'country', r.l2, 'clicks', r.clicks)
               WHEN 'cities' THEN jsonb_build_object(
                 'city', r.l1, 'state', r.l2, 'country', r.l3, 'clicks', r.clicks)
               WHEN 'series' THEN jsonb_build_object('date', r.l1, 'clicks', r.clicks)
               ELSE jsonb_build_object('label', r.l1, 'clicks', r.clicks)
             END
             ORDER BY r.rn
           ) AS list
    FROM ranked r
    WHERE r.rn <= r.keep
    GROUP BY r.kind
  )
  SELECT
    (SELECT coalesce(sum(a.clicks), 0)::bigint FROM agg a
      WHERE a.dim = 'total' AND (NOT v_human OR a.traffic_type = 'human')),
    (SELECT min(a.first_at) FROM agg a
      WHERE a.dim = 'total' AND (NOT v_human OR a.traffic_type = 'human')),
    (SELECT max(a.last_at) FROM agg a
      WHERE a.dim = 'total' AND (NOT v_human OR a.traffic_type = 'human')),
    (SELECT jsonb_build_object(
              'total', coalesce(sum(a.clicks), 0),
              'human', coalesce(sum(a.clicks) FILTER (WHERE a.traffic_type = 'human'), 0),
              'bot', coalesce(sum(a.clicks) FILTER (WHERE a.traffic_type = 'bot'), 0),
              'datacenter', coalesce(sum(a.clicks) FILTER (WHERE a.traffic_type = 'datacenter'), 0),
              'suspicious', coalesce(sum(a.clicks) FILTER (WHERE a.traffic_type = 'suspicious'), 0))
       FROM agg a WHERE a.dim = 'total'),
    (SELECT coalesce(jsonb_object_agg(l.kind, l.list), '{}'::jsonb) FROM lists l),
    (SELECT count(*) FROM agg a WHERE a.dim = 'creator' AND a.value <> ''),
    (SELECT count(*) FROM (
       SELECT 1 FROM place p WHERE p.city <> '' GROUP BY p.city, p.state, p.country) q),
    (SELECT count(*) FROM agg a WHERE a.dim = 'visitor' AND a.value <> ''),
    (SELECT coalesce(sum(a.clicks), 0)::bigint FROM agg a WHERE a.dim = 'visitor' AND a.value = '')
  INTO v_clicks, v_first, v_last, v_traffic, v_lists, v_creator_count, v_city_count,
       v_unique, v_no_hash;

  IF v_filtered THEN
    v_series := coalesce(v_lists -> 'series', '[]'::jsonb);
    v_unique := v_unique + v_no_hash;
  ELSE
    -- Daily series in p_tz: from the rollup when its days are the same days,
    -- otherwise an index-only scan of idx_link_clicks_link_time_type.
    IF v_aligned THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'date', to_char(q.day, 'YYYY-MM-DD'), 'clicks', q.clicks) ORDER BY q.day), '[]'::jsonb)
      INTO v_series
      FROM (
        SELECT s.day, sum(s.clicks)::bigint AS clicks
        FROM link_click_stats s
        WHERE s.link_id = ANY (v_ids) AND s.dim = 'total'
          AND s.day >= v_start AND s.day <= v_end
          AND (NOT v_human OR s.traffic_type = 'human')
        GROUP BY s.day
      ) q;
    ELSE
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'date', to_char(q.day, 'YYYY-MM-DD'), 'clicks', q.clicks) ORDER BY q.day), '[]'::jsonb)
      INTO v_series
      FROM (
        SELECT (c.clicked_at AT TIME ZONE v_tz)::date AS day, count(*) AS clicks
        FROM link_clicks c
        WHERE c.link_id = ANY (v_ids)
          AND c.clicked_at >= v_from AND c.clicked_at < v_to
          AND (NOT v_human OR c.traffic_type = 'human')
        GROUP BY 1
      ) q;
    END IF;

    -- First and last click in the range: two indexed lookups per link.
    v_first := NULL;
    v_last := NULL;
    IF v_clicks > 0 THEN
      SELECT min(f.clicked_at), max(l.clicked_at)
      INTO v_first, v_last
      FROM unnest(v_ids) AS x(link_id)
      LEFT JOIN LATERAL (
        SELECT c.clicked_at
        FROM link_clicks c
        WHERE c.link_id = x.link_id
          AND c.clicked_at >= v_from AND c.clicked_at < v_to
          AND (NOT v_human OR c.traffic_type = 'human')
        ORDER BY c.clicked_at ASC
        LIMIT 1
      ) f ON true
      LEFT JOIN LATERAL (
        SELECT c.clicked_at
        FROM link_clicks c
        WHERE c.link_id = x.link_id
          AND c.clicked_at >= v_from AND c.clicked_at < v_to
          AND (NOT v_human OR c.traffic_type = 'human')
        ORDER BY c.clicked_at DESC
        LIMIT 1
      ) l ON true;
    END IF;

    -- Unique visitors: distinct visitor hashes, plus one per click without a
    -- hash (clicks recorded before visitor hashing existed).
    IF v_clicks = 0 THEN
      v_unique := 0;
    ELSIF v_clicks <= c_exact_visitors THEN
      SELECT count(*) FILTER (WHERE g.visitor_hash <> ''),
             coalesce(sum(g.n) FILTER (WHERE g.visitor_hash IS NULL OR g.visitor_hash = ''), 0)
      INTO v_unique, v_no_hash
      FROM (
        SELECT c.visitor_hash, count(*) AS n
        FROM link_clicks c
        WHERE c.link_id = ANY (v_ids)
          AND c.clicked_at >= v_from AND c.clicked_at < v_to
          AND (NOT v_human OR c.traffic_type = 'human')
        GROUP BY c.visitor_hash
      ) g;
      v_unique := v_unique + v_no_hash;
    ELSE
      -- Too many clicks to count every visitor inside the time budget: count
      -- the visitors whose hash starts with '0' (1/16 of the hash space),
      -- '00' (1/256) ... and scale up. The prefix is a range condition on
      -- idx_link_clicks_link_visitor_time, so only that slice is scanned.
      v_prefix_len := 1;
      WHILE v_prefix_len < 6 AND v_clicks / (16 ^ v_prefix_len) > c_exact_visitors LOOP
        v_prefix_len := v_prefix_len + 1;
      END LOOP;
      v_prefix := repeat('0', v_prefix_len - 1) || '1';

      SELECT count(*) INTO v_unique
      FROM (
        SELECT 1
        FROM link_clicks c
        WHERE c.link_id = ANY (v_ids)
          AND c.visitor_hash > '' AND c.visitor_hash < v_prefix
          AND c.clicked_at >= v_from AND c.clicked_at < v_to
          AND (NOT v_human OR c.traffic_type = 'human')
        GROUP BY c.visitor_hash
      ) g;

      SELECT (SELECT count(*)
              FROM link_clicks c
              WHERE c.link_id = ANY (v_ids)
                AND c.visitor_hash IS NULL
                AND c.clicked_at >= v_from AND c.clicked_at < v_to
                AND (NOT v_human OR c.traffic_type = 'human'))
           + (SELECT count(*)
              FROM link_clicks c
              WHERE c.link_id = ANY (v_ids)
                AND c.visitor_hash = ''
                AND c.clicked_at >= v_from AND c.clicked_at < v_to
                AND (NOT v_human OR c.traffic_type = 'human'))
      INTO v_no_hash;

      v_unique := v_unique * (16 ^ v_prefix_len)::bigint + v_no_hash;
      v_approx := true;
    END IF;
  END IF;

  -- Same-length window immediately before the range (not for all time).
  IF p_start IS NOT NULL THEN
    v_prev_from := (v_start - (v_end - v_start + 1))::timestamp AT TIME ZONE v_tz;
    v_day_from := NULL;
    v_day_to := NULL;
    v_a_from := v_prev_from;
    v_a_to := v_from;
    v_b_from := NULL;
    v_b_to := NULL;
    IF NOT v_filtered THEN
      SELECT r.day_from, r.day_to, r.a_from, r.a_to, r.b_from, r.b_to
      INTO v_day_from, v_day_to, v_a_from, v_a_to, v_b_from, v_b_to
      FROM linkto_stats_split(v_prev_from, v_from) r;
    END IF;

    SELECT (SELECT coalesce(sum(s.clicks), 0)::bigint
            FROM link_click_stats s
            WHERE s.link_id = ANY (v_ids) AND s.dim = 'total'
              AND s.day >= v_day_from AND s.day <= v_day_to
              AND (NOT v_human OR s.traffic_type = 'human'))
         + (SELECT count(*)
            FROM link_clicks c
            WHERE c.link_id = ANY (v_ids)
              AND ((c.clicked_at >= v_a_from AND c.clicked_at < v_a_to)
                   OR (c.clicked_at >= v_b_from AND c.clicked_at < v_b_to))
              AND (NOT v_human OR c.traffic_type = 'human')
              AND (f_creator IS NULL
                   OR CASE WHEN f_creator = '' THEN c.creator_username IS NULL OR c.creator_username = ''
                           ELSE c.creator_username = f_creator END)
              AND (f_submission IS NULL
                   OR CASE WHEN f_submission = '' THEN c.submission_number IS NULL OR c.submission_number = ''
                           ELSE c.submission_number = f_submission END)
              AND (f_country IS NULL
                   OR CASE WHEN f_country = '' THEN c.country IS NULL OR c.country = ''
                           ELSE c.country = f_country END)
              AND (f_state IS NULL
                   OR CASE WHEN f_state = '' THEN c.state IS NULL OR c.state = ''
                           ELSE c.state = f_state END)
              AND (f_city IS NULL
                   OR CASE WHEN f_city = '' THEN c.city IS NULL OR c.city = ''
                           ELSE c.city = f_city END)
              AND (f_device IS NULL
                   OR CASE WHEN f_device = '' THEN c.device_type IS NULL OR c.device_type = ''
                           ELSE c.device_type = f_device END)
              AND (f_browser IS NULL
                   OR CASE WHEN f_browser = '' THEN c.browser IS NULL OR c.browser = ''
                           ELSE c.browser = f_browser END))
    INTO v_prev;
  END IF;

  RETURN jsonb_build_object(
    'range', jsonb_build_object(
      'startDate', to_char(v_start, 'YYYY-MM-DD'),
      'endDate', to_char(v_end, 'YYYY-MM-DD'),
      'timeZone', v_tz),
    'totals', jsonb_build_object(
      'clicks', v_clicks,
      'uniqueVisitors', v_unique,
      'uniqueVisitorsApprox', v_approx,
      'firstClickAt', linkto_iso(v_first),
      'lastClickAt', linkto_iso(v_last)),
    'traffic', v_traffic || jsonb_build_object(
      'reasons', coalesce(v_lists -> 'reasons', '[]'::jsonb)),
    'previous', CASE WHEN p_start IS NULL THEN 'null'::jsonb
                     ELSE jsonb_build_object('clicks', v_prev) END,
    'series', v_series,
    'creators', coalesce(v_lists -> 'creators', '[]'::jsonb),
    'creatorCount', v_creator_count,
    'links', coalesce(v_lists -> 'links', '[]'::jsonb),
    'countries', coalesce(v_lists -> 'countries', '[]'::jsonb),
    'states', coalesce(v_lists -> 'states', '[]'::jsonb),
    'cities', coalesce(v_lists -> 'cities', '[]'::jsonb),
    'cityCount', v_city_count,
    'devices', coalesce(v_lists -> 'devices', '[]'::jsonb),
    'browsers', coalesce(v_lists -> 'browsers', '[]'::jsonb),
    'operatingSystems', coalesce(v_lists -> 'operatingSystems', '[]'::jsonb),
    'referrers', coalesce(v_lists -> 'referrers', '[]'::jsonb),
    'submissions', coalesce(v_lists -> 'submissions', '[]'::jsonb),
    'allTime', jsonb_build_object(
      'clicks', v_all_clicks,
      'firstClickAt', linkto_iso(v_all_first),
      'lastClickAt', linkto_iso(v_all_last)),
    'meta', jsonb_build_object('source', v_source)
  );
END;
$$;

REVOKE ALL ON FUNCTION linkto_stats_time_zone() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION linkto_referrer_host(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION linkto_stats_day(timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION linkto_iso(timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION linkto_click_dims(timestamptz, text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION linkto_stats_split(timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION click_counts_per_link(uuid[], boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION link_click_stats_summary(uuid[], integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION click_counts_per_creator(uuid[], boolean, timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION click_report(uuid[], date, date, text, boolean, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION linkto_stats_time_zone() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION linkto_referrer_host(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION linkto_stats_day(timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION linkto_iso(timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION linkto_click_dims(timestamptz, text, text, text, text, text, text, text, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION linkto_stats_split(timestamptz, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION click_counts_per_link(uuid[], boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION link_click_stats_summary(uuid[], integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION click_counts_per_creator(uuid[], boolean, timestamptz, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION click_report(uuid[], date, date, text, boolean, jsonb) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Drop the indexes nothing uses
-- ---------------------------------------------------------------------------
-- From here on the migration needs link_clicks exclusively, for an instant.
--
-- Kept: the primary key, idx_link_clicks_link_creator_date (creator pages and
-- creator filters) and idx_link_clicks_click_id (conversion attribution,
-- retry-safe inserts). Three indexes still lead with link_id, which is what
-- the ON DELETE CASCADE from links needs.
--
-- Dropped: single-column indexes no query filters on alone, and (link_id, x)
-- indexes whose lookups idx_link_clicks_link_time_type now covers.

DROP INDEX IF EXISTS idx_link_clicks_link_visitor_date;   -- replaced by idx_link_clicks_link_visitor_time
DROP INDEX IF EXISTS idx_link_clicks_recent;              -- strict prefix of idx_link_clicks_link_time_type
DROP INDEX IF EXISTS idx_link_clicks_link_id;             -- strict prefix of every (link_id, ...) index
DROP INDEX IF EXISTS idx_link_clicks_clicked_at;          -- no query reads clicks across all links by time
DROP INDEX IF EXISTS idx_link_clicks_platform;            -- no query filters by platform_name
DROP INDEX IF EXISTS idx_link_clicks_creator;             -- creators are always looked up within a link
DROP INDEX IF EXISTS idx_link_clicks_link_submission_date; -- no query filters by submission inside the database
DROP INDEX IF EXISTS idx_link_clicks_link_country;        -- breakdowns come from the rollup
DROP INDEX IF EXISTS idx_link_clicks_link_device;         -- breakdowns come from the rollup
DROP INDEX IF EXISTS idx_link_clicks_link_traffic;        -- traffic_type is INCLUDEd in the new indexes

-- Insert-heavy table: vacuum after 2% new rows so the visibility map stays
-- current and index-only scans stay index-only; analyze as often.
ALTER TABLE link_clicks SET (
  autovacuum_vacuum_insert_scale_factor = 0.02,
  autovacuum_vacuum_insert_threshold = 10000,
  autovacuum_analyze_scale_factor = 0.02
);

-- ---------------------------------------------------------------------------
-- 9. Row level security evaluated once per query
-- ---------------------------------------------------------------------------
-- Same rules as before. "x IN (SELECT ...)" with (SELECT auth.uid()) lets
-- Postgres compute the owner's projects / links once and probe a hash table
-- per row, instead of running a correlated EXISTS (and auth.uid()) for every
-- row.

DROP POLICY IF EXISTS "Users can view clicks on own links" ON link_clicks;
CREATE POLICY "Users can view clicks on own links"
  ON link_clicks FOR SELECT
  TO authenticated
  USING (
    link_id IN (
      SELECT l.id
      FROM links l
      JOIN projects p ON p.id = l.project_id
      WHERE p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete clicks on own links" ON link_clicks;
CREATE POLICY "Users can delete clicks on own links"
  ON link_clicks FOR DELETE
  TO authenticated
  USING (
    link_id IN (
      SELECT l.id
      FROM links l
      JOIN projects p ON p.id = l.project_id
      WHERE p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can view own project links" ON links;
CREATE POLICY "Users can view own project links"
  ON links FOR SELECT
  TO authenticated
  USING (project_id IN (SELECT p.id FROM projects p WHERE p.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Users can create links in own projects" ON links;
CREATE POLICY "Users can create links in own projects"
  ON links FOR INSERT
  TO authenticated
  WITH CHECK (project_id IN (SELECT p.id FROM projects p WHERE p.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Users can update own project links" ON links;
CREATE POLICY "Users can update own project links"
  ON links FOR UPDATE
  TO authenticated
  USING (project_id IN (SELECT p.id FROM projects p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK (project_id IN (SELECT p.id FROM projects p WHERE p.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Users can delete own project links" ON links;
CREATE POLICY "Users can delete own project links"
  ON links FOR DELETE
  TO authenticated
  USING (project_id IN (SELECT p.id FROM projects p WHERE p.user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Users can view own projects" ON projects;
CREATE POLICY "Users can view own projects"
  ON projects FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can create own projects" ON projects;
CREATE POLICY "Users can create own projects"
  ON projects FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own projects" ON projects;
CREATE POLICY "Users can update own projects"
  ON projects FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (
      brand_id IS NULL
      OR EXISTS (
        SELECT 1 FROM brands b
        WHERE b.id = projects.brand_id AND b.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own projects" ON projects;
CREATE POLICY "Users can delete own projects"
  ON projects FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can view own brands" ON brands;
CREATE POLICY "Users can view own brands"
  ON brands FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can create own brands" ON brands;
CREATE POLICY "Users can create own brands"
  ON brands FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own brands" ON brands;
CREATE POLICY "Users can update own brands"
  ON brands FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own brands" ON brands;
CREATE POLICY "Users can delete own brands"
  ON brands FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can view own conversion events" ON conversion_events;
CREATE POLICY "Users can view own conversion events"
  ON conversion_events FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = owner_id);

DROP POLICY IF EXISTS "Users can view own tracking sites" ON tracking_sites;
CREATE POLICY "Users can view own tracking sites"
  ON tracking_sites FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own tracking sites" ON tracking_sites;
CREATE POLICY "Users can update own tracking sites"
  ON tracking_sites FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own tracking sites" ON tracking_sites;
CREATE POLICY "Users can delete own tracking sites"
  ON tracking_sites FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

NOTIFY pgrst, 'reload schema';
