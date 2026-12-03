/*
  # Filtered click reports fast enough for links with millions of clicks

  click_report() with a filter (creator, country, device, ...) read every raw
  click of the range, exploded each one into about ten (dimension, value)
  rows (calling the referrer-host regular expression once per click) and
  counted unique visitors exactly in the same aggregate. On a link with
  1,000,000 clicks an all-time report took 8.7 s filtered by its top
  creator, 26 s by country and 30 s by device: over Supabase's 8 s statement
  timeout for signed-in users, and it grows with every click.

  1. The rollup gets one more row per click and day: 'combo', all the
     columns a report shows at once (creator, place, client, referrer host,
     submission, reason). A filtered report adds up the matching combo rows
     of its whole days, like the unfiltered report adds up the per-dimension
     rows; only the partial edge days come from raw rows. Clicks a combo
     cannot hold exactly (over-long or control-character values) are counted
     as 'combo_overflow' and send that range back to raw rows. The triggers
     and rebuild_link_click_stats() pick the new row up through
     linkto_click_dims(), so it stays exact in the same transaction as every
     click.
  2. Combo rows for the existing clicks are written in two steps so click
     writes only wait for the last ten minutes of clicks (see section 2).
  3. click_report(): same signature, same JSON. Raw rows (edges, or the
     whole range when needed) are grouped by the shown columns before they
     are exploded. Unique visitors are counted in a separate statement with
     the rule the unfiltered report already had: exact up to 300,000 clicks
     in the range, above that estimated from a 1/16 (1/256, ...) hash-prefix
     sample of idx_link_clicks_link_visitor_time and flagged with
     uniqueVisitorsApprox = true. Every other number stays exact.

  Cost: one more rollup row upserted per click (measured in
  docs/scaling.md). Safe to run more than once: the second run replaces the
  functions with themselves and skips the backfill.
*/

-- ---------------------------------------------------------------------------
-- 1. 'combo' rows in the rollup
-- ---------------------------------------------------------------------------
-- Same function as in 20261126000000_click_scale.sql (still THE definition
-- of how a click is counted; the triggers and rebuild_link_click_stats() use
-- it), with one more row per click:
--
--   combo           every shown column of the click at once, joined with
--                   chr(31): creator, city, state, country, device, browser,
--                   os, referrer host, submission, reason ('' for humans).
--                   A filtered report adds up the matching combo rows of
--                   its whole days instead of reading every raw click.
--   combo_overflow  (value '') instead, for a click a combo row cannot hold
--                   exactly: a value longer than its dimension keeps
--                   (creator 160, place parts 80, client parts 40,
--                   submission 40 characters), a chr(30)/chr(31) inside a
--                   value, or more than 2,000 bytes in all. A filtered
--                   report whose range has such a day reads raw rows.
--
-- One busy link has far fewer combos than clicks (measured: 188,983 combo
-- rows for 1,000,000 seeded clicks over 10 days).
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
    UNION ALL
    SELECT CASE WHEN q.ok THEN 'combo' ELSE 'combo_overflow' END,
           linkto_stats_day(p_clicked_at),
           CASE WHEN q.ok THEN q.v ELSE '' END
    FROM (
      SELECT x.v,
             length(coalesce(p_creator_username, '')) <= 160
             AND length(coalesce(p_city, '')) <= 80
             AND length(coalesce(p_state, '')) <= 80
             AND length(coalesce(p_country, '')) <= 80
             AND length(coalesce(p_device_type, '')) <= 40
             AND length(coalesce(p_browser, '')) <= 40
             AND length(coalesce(p_os, '')) <= 40
             AND length(coalesce(p_submission_number, '')) <= 40
             AND octet_length(x.v) <= 2000
             AND strpos(x.v, chr(30)) = 0
             AND length(x.v) - length(replace(x.v, chr(31), '')) = 9 AS ok
      FROM (
        SELECT concat_ws(chr(31),
                 coalesce(p_creator_username, ''),
                 coalesce(p_city, ''),
                 coalesce(p_state, ''),
                 coalesce(p_country, ''),
                 coalesce(p_device_type, ''),
                 coalesce(p_browser, ''),
                 coalesce(p_os, ''),
                 left(linkto_referrer_host(p_referrer), 120),
                 coalesce(p_submission_number, ''),
                 CASE WHEN p_traffic_type <> 'human'
                      THEN left(coalesce(p_bot_reason, ''), 160) ELSE '' END) AS v
        OFFSET 0  -- computed once per click, not once per use below
      ) x
      OFFSET 0
    ) q
  ) v
  WHERE (v.dim = 'all' OR p_clicked_at IS NOT NULL)
    AND (v.dim <> 'reason' OR p_traffic_type <> 'human')
$$;

-- ---------------------------------------------------------------------------
-- 2. Combo rows for the clicks stored before this migration
-- ---------------------------------------------------------------------------
-- Clicks written after this transaction commits get their combo row from
-- the triggers (which call linkto_click_dims()). For the clicks already
-- there, without stopping click writes for long:
--   a. every click older than ten minutes, with no lock on link_clicks
--      (clicks are stored with their arrival time within seconds, so no
--      click that old can still be on its way);
--   b. then, under LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE (click
--      inserts wait until commit), the clicks of the last ten minutes:
--      an index range scan of a few thousand rows.
-- Measured on 1,000,000 clicks: (a) 4.6 s with writes going on, (b) the
-- write pause, 0.1 s (see docs/scaling.md). Do not reclassify or delete
-- single clicks while it runs; rebuild_link_click_stats() repairs any
-- difference. Skipped when combo rows exist already (a second run).
DO $$
DECLARE
  v_cutoff timestamptz := now() - interval '10 minutes';
BEGIN
  IF EXISTS (SELECT 1 FROM link_click_stats WHERE dim IN ('combo', 'combo_overflow')) THEN
    RETURN;
  END IF;

  SET LOCAL work_mem = '64MB';

  INSERT INTO link_click_stats AS s (link_id, dim, day, traffic_type, value, clicks, last_click_at)
  SELECT c.link_id, d.dim, d.day, c.traffic_type, d.value,
         count(*), max(c.clicked_at)
  FROM link_clicks c
  JOIN links l ON l.id = c.link_id
  CROSS JOIN LATERAL linkto_click_dims(
    c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
    c.country, c.state, c.city, c.device_type, c.browser, c.os,
    c.referrer, c.bot_reason) d
  WHERE c.clicked_at < v_cutoff
    AND d.dim IN ('combo', 'combo_overflow')
  GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value
  ORDER BY c.link_id, d.dim, d.day, c.traffic_type, d.value
  ON CONFLICT (link_id, dim, day, traffic_type, value) DO UPDATE
    SET clicks = s.clicks + EXCLUDED.clicks,
        last_click_at = greatest(s.last_click_at, EXCLUDED.last_click_at);

  LOCK TABLE link_clicks IN SHARE ROW EXCLUSIVE MODE;

  INSERT INTO link_click_stats AS s (link_id, dim, day, traffic_type, value, clicks, last_click_at)
  SELECT c.link_id, d.dim, d.day, c.traffic_type, d.value,
         count(*), max(c.clicked_at)
  FROM links l
  -- One index range scan of idx_link_clicks_link_time_type per link.
  JOIN link_clicks c ON c.link_id = l.id AND c.clicked_at >= v_cutoff
  CROSS JOIN LATERAL linkto_click_dims(
    c.clicked_at, c.traffic_type, c.creator_username, c.submission_number,
    c.country, c.state, c.city, c.device_type, c.browser, c.os,
    c.referrer, c.bot_reason) d
  WHERE d.dim IN ('combo', 'combo_overflow')
  GROUP BY c.link_id, d.dim, d.day, c.traffic_type, d.value
  ORDER BY c.link_id, d.dim, d.day, c.traffic_type, d.value
  ON CONFLICT (link_id, dim, day, traffic_type, value) DO UPDATE
    SET clicks = s.clicks + EXCLUDED.clicks,
        last_click_at = greatest(s.last_click_at, EXCLUDED.last_click_at);
END $$;

ANALYZE link_click_stats;

-- ---------------------------------------------------------------------------
-- 3. click_report
-- ---------------------------------------------------------------------------

-- The whole analytics page in one call; contract and rules as documented in
-- 20261126000000_click_scale.sql. With a filter the raw rows of the range
-- are grouped by the shown columns, then each group is exploded. Unique
-- visitors are exact up to 300,000 clicks in the range (after the bot switch
-- and the filters); above that they are estimated from a hash-prefix sample
-- and uniqueVisitorsApprox is true.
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
-- The grouping of the raw rows is a hash aggregate of tens of thousands of
-- groups; with the default 4 MB it would sort on disk instead.
SET work_mem = '64MB'
-- Row estimates of the many small CTEs push the plan cost over
-- jit_above_cost; compiling then costs more (about 0.2 s) than it saves.
SET jit = off
AS $$
DECLARE
  c_all_day CONSTANT date := DATE '0001-01-01';
  c_exact_visitors CONSTANT bigint := 300000;
  c_sampled_rows CONSTANT bigint := 100000;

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

  v_combo_day_first date;
  v_combo_day_last date;
  v_edge_first timestamptz;
  v_edge_last timestamptz;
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

  -- Whole stats-zone days come from the rollup ('combo' rows when filtered),
  -- the partial edge intervals from raw rows. A filtered report reads raw
  -- rows for the whole range instead when a day in it has a click that
  -- could not be stored as a combo (an over-long or control-character value).
  SELECT r.day_from, r.day_to, r.a_from, r.a_to, r.b_from, r.b_to
  INTO v_day_from, v_day_to, v_a_from, v_a_to, v_b_from, v_b_to
  FROM linkto_stats_split(v_from, v_to) r;
  IF v_filtered AND v_day_from IS NOT NULL AND EXISTS (
       SELECT 1 FROM link_click_stats s
       WHERE s.link_id = ANY (v_ids) AND s.dim = 'combo_overflow'
         AND s.day >= v_day_from AND s.day <= v_day_to) THEN
    v_day_from := NULL;
    v_day_to := NULL;
    v_a_from := v_from;
    v_a_to := v_to;
    v_b_from := NULL;
    v_b_to := NULL;
  END IF;
  v_source := CASE WHEN v_day_from IS NOT NULL THEN 'rollup' ELSE 'raw' END;

  -- Everything that is a count per dimension value, in one statement:
  -- rollup rows of the whole days (per-dimension rows, or the matching
  -- 'combo' rows when filtered) plus the raw rows of the edges (or of the
  -- whole range when the rollup cannot be used). The raw rows are first
  -- grouped by the columns the report shows (one hash aggregate, no per-row
  -- function calls); only those groups are exploded by linkto_click_dims().
  WITH g AS MATERIALIZED (
    SELECT c.link_id, c.traffic_type, c.creator_username, c.submission_number,
           c.country, c.state, c.city, c.device_type, c.browser, c.os,
           c.referrer, c.bot_reason,
           count(*)::bigint AS n,
           min(c.clicked_at) AS first_at,
           max(c.clicked_at) AS last_at
    FROM link_clicks c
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
    GROUP BY c.link_id, c.traffic_type, c.creator_username, c.submission_number,
             c.country, c.state, c.city, c.device_type, c.browser, c.os,
             c.referrer, c.bot_reason
  ),
  -- Matching combo rows of the whole days ...
  cf AS (
    SELECT s.link_id, s.traffic_type, s.day, s.clicks, s.last_click_at,
           p[1] AS cr, p[2] AS ci, p[3] AS st, p[4] AS co, p[5] AS dv, p[6] AS br,
           p[7] AS os, p[8] AS rf, p[9] AS sb, p[10] AS rs
    FROM (
      SELECT s.*, string_to_array(s.value, chr(31)) AS p
      FROM link_click_stats s
      WHERE v_filtered
        AND s.link_id = ANY (v_ids) AND s.dim = 'combo'
        AND s.day >= v_day_from AND s.day <= v_day_to
        -- Cheap necessary conditions first (the fields are delimited by
        -- chr(31)); the exact per-field test follows after the split.
        AND (f_creator IS NULL OR left(s.value, length(f_creator) + 1) = f_creator || chr(31))
        AND (f_city IS NULL OR strpos(s.value, chr(31) || f_city || chr(31)) > 0)
        AND (f_state IS NULL OR strpos(s.value, chr(31) || f_state || chr(31)) > 0)
        AND (f_country IS NULL OR strpos(s.value, chr(31) || f_country || chr(31)) > 0)
        AND (f_device IS NULL OR strpos(s.value, chr(31) || f_device || chr(31)) > 0)
        AND (f_browser IS NULL OR strpos(s.value, chr(31) || f_browser || chr(31)) > 0)
        AND (f_submission IS NULL OR strpos(s.value, chr(31) || f_submission || chr(31)) > 0)
      OFFSET 0  -- split each value once
    ) s
    WHERE (f_creator IS NULL OR p[1] = f_creator)
      AND (f_city IS NULL OR p[2] = f_city)
      AND (f_state IS NULL OR p[3] = f_state)
      AND (f_country IS NULL OR p[4] = f_country)
      AND (f_device IS NULL OR p[5] = f_device)
      AND (f_browser IS NULL OR p[6] = f_browser)
      AND (f_submission IS NULL OR p[9] = f_submission)
  ),
  -- ... added up per dimension in one pass: a combo row stands for all its
  -- clicks in every dimension, with the values linkto_click_dims() gives
  -- each of them.
  cg AS MATERIALIZED (
    SELECT GROUPING(x.cr) AS g_cr, GROUPING(x.ci) AS g_place, GROUPING(x.dv) AS g_client,
           GROUPING(x.rf) AS g_ref, GROUPING(x.sb) AS g_sub, GROUPING(x.rs) AS g_reason,
           x.link_id, x.traffic_type, x.cr, x.ci, x.st, x.co, x.dv, x.br, x.os, x.rf, x.sb, x.rs,
           sum(x.clicks)::bigint AS n,
           max(x.last_click_at) AS last_at,
           min(x.day) AS first_day,
           max(x.day) AS last_day
    FROM cf x
    GROUP BY GROUPING SETS (
      (x.traffic_type, x.cr),
      (x.traffic_type, x.ci, x.st, x.co),
      (x.traffic_type, x.dv, x.br, x.os),
      (x.traffic_type, x.rf),
      (x.traffic_type, x.sb),
      (x.traffic_type, x.rs),
      (x.link_id, x.traffic_type))
  ),
  src AS (
    SELECT s.dim, s.value,
           CASE WHEN s.dim = 'total' THEN s.link_id END AS link_id,
           CASE WHEN s.dim = 'total' THEN s.traffic_type END AS traffic_type,
           s.clicks,
           s.last_click_at AS first_at,
           s.last_click_at AS last_at
    FROM link_click_stats s
    WHERE s.link_id = ANY (v_ids)
      AND s.dim IN ('total', 'creator', 'place', 'client', 'referrer', 'submission', 'reason')
      AND s.day >= v_day_from AND s.day <= v_day_to
      AND NOT v_filtered
      AND (NOT v_human OR s.traffic_type = 'human' OR s.dim IN ('total', 'reason'))
    UNION ALL
    SELECT k.dim,
           CASE k.dim
             WHEN 'creator' THEN x.cr
             WHEN 'place' THEN x.ci || chr(31) || x.st || chr(31) || x.co
             WHEN 'client' THEN x.dv || chr(31) || x.br || chr(31) || x.os
             WHEN 'referrer' THEN x.rf
             WHEN 'submission' THEN x.sb
             WHEN 'reason' THEN x.rs
             ELSE ''
           END,
           CASE WHEN k.dim = 'total' THEN x.link_id END,
           CASE WHEN k.dim = 'total' THEN x.traffic_type END,
           x.n,
           NULL::timestamptz,
           -- The first and last click of the range are looked up exactly
           -- afterwards; a combo row only knows a high-water mark.
           CASE WHEN k.dim = 'total' THEN NULL ELSE x.last_at END
    FROM cg x
    CROSS JOIN LATERAL (
      SELECT CASE
               WHEN x.g_cr = 0 THEN 'creator'
               WHEN x.g_place = 0 THEN 'place'
               WHEN x.g_client = 0 THEN 'client'
               WHEN x.g_ref = 0 THEN 'referrer'
               WHEN x.g_sub = 0 THEN 'submission'
               WHEN x.g_reason = 0 THEN 'reason'
               ELSE 'total'
             END AS dim
    ) k
    WHERE (k.dim <> 'reason' OR x.traffic_type <> 'human')
      AND (NOT v_human OR x.traffic_type = 'human' OR k.dim IN ('total', 'reason'))
    UNION ALL
    SELECT k.dim, k.value,
           CASE WHEN k.dim = 'total' THEN g.link_id END,
           CASE WHEN k.dim = 'total' THEN g.traffic_type END,
           g.n,
           g.first_at,
           g.last_at
    FROM g
    CROSS JOIN LATERAL (
      SELECT d.dim, d.value
      FROM linkto_click_dims(
        g.last_at, g.traffic_type, g.creator_username, g.submission_number,
        g.country, g.state, g.city, g.device_type, g.browser, g.os,
        g.referrer, g.bot_reason) d
      WHERE d.dim NOT IN ('all', 'combo', 'combo_overflow')
    ) k
    WHERE (NOT v_human OR g.traffic_type = 'human' OR k.dim IN ('total', 'reason'))
  ),
  agg AS MATERIALIZED (
    SELECT s.dim, s.value, s.link_id, s.traffic_type,
           sum(s.clicks)::bigint AS clicks,
           min(s.first_at) AS first_at,
           max(s.last_at) AS last_at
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
    (SELECT min(x.first_day) FROM cg x
      WHERE x.link_id IS NOT NULL AND (NOT v_human OR x.traffic_type = 'human')),
    (SELECT max(x.last_day) FROM cg x
      WHERE x.link_id IS NOT NULL AND (NOT v_human OR x.traffic_type = 'human'))
  INTO v_clicks, v_first, v_last, v_traffic, v_lists, v_creator_count, v_city_count,
       v_combo_day_first, v_combo_day_last;

  IF v_filtered THEN
    -- Daily series of the matching clicks, by calendar day in p_tz: whole
    -- days from the combo rows when p_tz has the stats zone's days, the
    -- rest from raw rows.
    IF v_day_from IS NOT NULL AND v_aligned THEN
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'date', to_char(q.day, 'YYYY-MM-DD'), 'clicks', q.clicks) ORDER BY q.day), '[]'::jsonb)
      INTO v_series
      FROM (
        SELECT u.day, sum(u.n)::bigint AS clicks
        FROM (
          SELECT s.day, s.clicks AS n
          FROM link_click_stats s
          CROSS JOIN LATERAL string_to_array(s.value, chr(31)) AS p
          WHERE s.link_id = ANY (v_ids) AND s.dim = 'combo'
            AND s.day >= v_day_from AND s.day <= v_day_to
            AND (NOT v_human OR s.traffic_type = 'human')
            AND (f_creator IS NULL OR p[1] = f_creator)
            AND (f_city IS NULL OR p[2] = f_city)
            AND (f_state IS NULL OR p[3] = f_state)
            AND (f_country IS NULL OR p[4] = f_country)
            AND (f_device IS NULL OR p[5] = f_device)
            AND (f_browser IS NULL OR p[6] = f_browser)
            AND (f_submission IS NULL OR p[9] = f_submission)
          UNION ALL
          SELECT (c.clicked_at AT TIME ZONE v_tz)::date, 1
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
                         ELSE c.browser = f_browser END)
        ) u
        GROUP BY u.day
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
        GROUP BY 1
      ) q;
    END IF;

    -- First and last matching click: the raw edges know theirs; for the
    -- combo days, look inside the first and the last day that has one.
    IF v_combo_day_first IS NOT NULL THEN
      v_edge_first := v_first;
      v_edge_last := v_last;
      SELECT min(f.clicked_at) INTO v_first
      FROM unnest(v_ids) AS x(link_id)
      CROSS JOIN LATERAL (
        SELECT c.clicked_at
        FROM link_clicks c
        WHERE c.link_id = x.link_id
          AND c.clicked_at >= greatest(v_from, v_combo_day_first::timestamp AT TIME ZONE v_stats_tz)
          AND c.clicked_at < least(v_to, (v_combo_day_first + 1)::timestamp AT TIME ZONE v_stats_tz)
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
                       ELSE c.browser = f_browser END)
        ORDER BY c.clicked_at ASC
        LIMIT 1
      ) f;
      SELECT max(l.clicked_at) INTO v_last
      FROM unnest(v_ids) AS x(link_id)
      CROSS JOIN LATERAL (
        SELECT c.clicked_at
        FROM link_clicks c
        WHERE c.link_id = x.link_id
          AND c.clicked_at >= greatest(v_from, v_combo_day_last::timestamp AT TIME ZONE v_stats_tz)
          AND c.clicked_at < least(v_to, (v_combo_day_last + 1)::timestamp AT TIME ZONE v_stats_tz)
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
                       ELSE c.browser = f_browser END)
        ORDER BY c.clicked_at DESC
        LIMIT 1
      ) l;
      v_first := least(v_first, v_edge_first);
      v_last := greatest(v_last, v_edge_last);
    END IF;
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

  END IF;

  -- Unique visitors: distinct visitor hashes, plus one per click without a
  -- hash (clicks recorded before visitor hashing existed). Exact up to
  -- c_exact_visitors clicks in the range (after the bot switch and the
  -- filters); above that estimated from a hash-prefix sample and flagged.
  IF v_clicks = 0 THEN
    v_unique := 0;
  ELSIF v_clicks <= c_exact_visitors THEN
    SELECT count(*) FILTER (WHERE q.visitor_hash <> ''),
           coalesce(sum(q.n) FILTER (WHERE q.visitor_hash IS NULL OR q.visitor_hash = ''), 0)
    INTO v_unique, v_no_hash
    FROM (
      SELECT c.visitor_hash, count(*) AS n
      FROM link_clicks c
      WHERE c.link_id = ANY (v_ids)
        AND c.clicked_at >= v_from AND c.clicked_at < v_to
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
                     ELSE c.browser = f_browser END)
      GROUP BY c.visitor_hash
    ) q;
    v_unique := v_unique + v_no_hash;
  ELSE
    -- Too many clicks to count every visitor inside the time budget: count
    -- the visitors whose hash starts with '0' (1/16 of the hash space),
    -- '00' (1/256) ... and scale up. The prefix is a range condition on
    -- idx_link_clicks_link_visitor_time, so only that slice is scanned (and,
    -- with a filter, only that slice's rows are read from the table).
    -- Unfiltered, the sample is an index-only scan: up to c_exact_visitors
    -- entries. Filtered, every sampled entry also reads its table row to
    -- test the filter, so the slice is kept to about c_sampled_rows entries
    -- of these links (v_all_clicks bounds the entries in the range).
    v_prefix_len := 1;
    WHILE v_prefix_len < 6
      AND (v_clicks / (16 ^ v_prefix_len) > c_exact_visitors
           OR (v_filtered AND v_all_clicks / (16 ^ v_prefix_len) > c_sampled_rows)) LOOP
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
      GROUP BY c.visitor_hash
    ) q;

    SELECT count(*) INTO v_no_hash
    FROM link_clicks c
    WHERE c.link_id = ANY (v_ids)
      AND (c.visitor_hash IS NULL OR c.visitor_hash = '')
      AND c.clicked_at >= v_from AND c.clicked_at < v_to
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
                   ELSE c.browser = f_browser END);

    v_unique := v_unique * (16 ^ v_prefix_len)::bigint + v_no_hash;
    v_approx := true;
  END IF;

  -- Same-length window immediately before the range (not for all time).
  IF p_start IS NOT NULL THEN
    v_prev_from := (v_start - (v_end - v_start + 1))::timestamp AT TIME ZONE v_tz;
    SELECT r.day_from, r.day_to, r.a_from, r.a_to, r.b_from, r.b_to
    INTO v_day_from, v_day_to, v_a_from, v_a_to, v_b_from, v_b_to
    FROM linkto_stats_split(v_prev_from, v_from) r;
    IF v_filtered AND v_day_from IS NOT NULL AND EXISTS (
         SELECT 1 FROM link_click_stats s
         WHERE s.link_id = ANY (v_ids) AND s.dim = 'combo_overflow'
           AND s.day >= v_day_from AND s.day <= v_day_to) THEN
      v_day_from := NULL;
      v_day_to := NULL;
      v_a_from := v_prev_from;
      v_a_to := v_from;
      v_b_from := NULL;
      v_b_to := NULL;
    END IF;

    SELECT (SELECT coalesce(sum(s.clicks), 0)::bigint
            FROM link_click_stats s
            WHERE s.link_id = ANY (v_ids) AND s.dim = 'total'
              AND s.day >= v_day_from AND s.day <= v_day_to
              AND NOT v_filtered
              AND (NOT v_human OR s.traffic_type = 'human'))
         + (SELECT coalesce(sum(s.clicks), 0)::bigint
            FROM link_click_stats s
            CROSS JOIN LATERAL string_to_array(s.value, chr(31)) AS p
            WHERE s.link_id = ANY (v_ids) AND s.dim = 'combo'
              AND s.day >= v_day_from AND s.day <= v_day_to
              AND v_filtered
              AND (NOT v_human OR s.traffic_type = 'human')
              AND (f_creator IS NULL OR p[1] = f_creator)
              AND (f_city IS NULL OR p[2] = f_city)
              AND (f_state IS NULL OR p[3] = f_state)
              AND (f_country IS NULL OR p[4] = f_country)
              AND (f_device IS NULL OR p[5] = f_device)
              AND (f_browser IS NULL OR p[6] = f_browser)
              AND (f_submission IS NULL OR p[9] = f_submission))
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

REVOKE ALL ON FUNCTION click_report(uuid[], date, date, text, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION click_report(uuid[], date, date, text, boolean, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
