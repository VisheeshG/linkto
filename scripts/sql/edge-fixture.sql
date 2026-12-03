-- edge-fixture.sql -- awkward clicks for verify-equivalence.mjs (which runs this file itself).
--
-- Adds a project "Edge cases" with two links to the demo user and about 4,700 clicks built to
-- hit every special case of the rollup and the report: missing / empty / over-long / non-ASCII
-- values, odd referrers, clicks without a visitor hash or without a timestamp, non-human
-- clicks without a reason, and clicks exactly on (and one microsecond around) midnight of
-- five time zones on daylight-saving change days. Inserted with plain INSERTs, so the rows
-- reach link_click_stats through the triggers like real traffic. Re-runnable: the project is
-- deleted (cascade) and recreated.
--
--   psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 54322 -U postgres -d <database> \
--        -v owner=00000000-0000-4000-8000-0000000000a1 -f scripts/sql/edge-fixture.sql
\if :{?owner}
\else
  \set owner 00000000-0000-4000-8000-0000000000a1
\endif

BEGIN;

DELETE FROM projects WHERE id = '00000000-0000-4000-8000-00000000ed01';

INSERT INTO projects (id, user_id, name, slug)
VALUES ('00000000-0000-4000-8000-00000000ed01', :'owner', 'Edge cases', 'edge-cases-fixture');

INSERT INTO links (id, project_id, destination_url, short_code, platform, link_title)
VALUES ('00000000-0000-4000-8000-00000000ed11', '00000000-0000-4000-8000-00000000ed01',
        'https://example.test/edge-1', 'edge-1', 'Instagram', 'Edge cases 1'),
       ('00000000-0000-4000-8000-00000000ed12', '00000000-0000-4000-8000-00000000ed01',
        'https://example.test/edge-2', 'edge-2', 'YouTube', 'Edge cases 2');

CREATE TEMP TABLE _edge_values ON COMMIT DROP AS
SELECT
  ARRAY[NULL, '', 'asha', 'Asha', 'ravi kumar', repeat('x', 160) || 'A', repeat('x', 160) || 'B',
        'émoji😀creator', 'a/b?c&d', ' lead-space', repeat('y', 300), 'zoë']::text[] AS creators,
  ARRAY[NULL, '', 'sub1', '2', repeat('9', 45), repeat('9', 40) || 'x']::text[] AS submissions,
  ARRAY[NULL, 'India', 'India', 'India', 'India', NULL, 'United States', '', 'United States',
        'United States', 'Nepal', repeat('C', 90), '日本', 'New Zealand']::text[] AS countries,
  ARRAY[NULL, 'Maharashtra', 'Karnataka', NULL, '', 'Maharashtra', 'California', '', 'Illinois',
        'Missouri', 'Bagmati', repeat('S', 85), '東京都', 'Auckland']::text[] AS states,
  ARRAY[NULL, 'Mumbai', 'Bengaluru', 'Mumbai', '', NULL, 'San Francisco', 'Springfield', 'Springfield',
        'Springfield', 'Kathmandu', repeat('T', 81), '渋谷区', 'Auckland']::text[] AS cities,
  ARRAY[NULL, 'mobile', 'mobile', 'desktop', 'desktop', '', 'tablet']::text[] AS devices,
  ARRAY[NULL, 'Chrome', 'Safari', 'Chrome', '', 'Firefox', repeat('B', 45)]::text[] AS browsers,
  ARRAY[NULL, 'Android', 'iOS', 'Windows', 'macOS', NULL, repeat('O', 41)]::text[] AS oses,
  ARRAY[NULL, '', 'https://www.instagram.com/p/abc/?x=1', 'https://Instagram.com',
        'http://WWW.YouTube.com:8080/watch?v=1', 'android-app://com.instagram.android/',
        'https://user:pass@www.example.co.in:8443/path#frag',
        'https://l.instagram.com/?u=https%3A%2F%2Fexample.com', 'instagram.com/no-scheme',
        'not a url', 'mailto:someone@example.com', 'http://[2001:db8::1]:3000/x', 'https://www.',
        '  https://t.co/abc  ', 'https://m.facebook.com', 'ftp://files.example.org/a',
        'https://' || repeat('h', 60) || '.' || repeat('i', 60) || '.' || repeat('j', 20) || '.com/',
        'about:blank', 'https://example.com?q=1', 'https://example.com#x', 'HTTPS://EXAMPLE.COM/UP',
        'localhost:3000/path', 'https://www.www.example.org/', 'https://xn--mnchen-3ya.de/a']::text[] AS referrers,
  ARRAY['human', 'human', 'bot', 'bot', 'bot', 'datacenter', 'suspicious', 'suspicious', 'bot',
        'bot', 'bot', 'datacenter', 'bot', 'human', 'human', 'human', 'human']::text[] AS types,
  ARRAY[NULL, 'stray reason on a human click', 'Googlebot', NULL, '', 'Amazon AWS network (AS16509)',
        'Missing Accept-Language header', 'Burst: 5 clicks in 60s', repeat('r', 170), 'curl',
        'Slack link preview', 'Hosting network: Example', 'HEAD request', NULL, NULL, NULL, NULL]::text[] AS reasons;

-- Instants: local midnight of five zones on daylight-saving change days (and ordinary days),
-- exactly, one microsecond before and one after; plus pseudo-random times since 2024.
CREATE TEMP TABLE _edge_times ON COMMIT DROP AS
SELECT row_number() OVER (ORDER BY t) AS n, t
FROM (
  SELECT (d::timestamp AT TIME ZONE z) + o AS t
  FROM unnest(ARRAY['2024-02-29', '2025-12-31', '2026-01-01', '2026-03-08', '2026-03-09',
                    '2026-04-05', '2026-04-06', '2026-09-27', '2026-09-28', '2026-11-01',
                    '2026-11-02']::date[]
              || ARRAY[(now() AT TIME ZONE 'UTC')::date - 8, (now() AT TIME ZONE 'UTC')::date - 7,
                       (now() AT TIME ZONE 'UTC')::date - 1, (now() AT TIME ZONE 'UTC')::date,
                       (now() AT TIME ZONE 'UTC')::date + 1]) AS d
  CROSS JOIN unnest(ARRAY['Asia/Kolkata', 'UTC', 'America/New_York', 'Asia/Kathmandu', 'Pacific/Auckland']) AS z
  CROSS JOIN unnest(ARRAY['-1 microsecond', '0', '1 microsecond', '1 hour', '-1 hour', '90 minutes']::interval[]) AS o
  UNION ALL
  SELECT now() - (((g * 7919) % 1000003) / 1000003.0) * (now() - timestamptz '2024-01-01 00:00:00+00')
  FROM generate_series(1, 3000) AS g
  UNION ALL
  SELECT now() - make_interval(secs => 120 + ((g * 104729) % 600000))
  FROM generate_series(1, 1200) AS g
) x
WHERE t <= now() - interval '2 minutes';

INSERT INTO link_clicks (link_id, platform_name, creator_username, submission_number, user_agent,
  ip_address, referrer, country, state, city, device_type, browser, os, visitor_hash,
  traffic_type, bot_reason, clicked_at)
SELECT CASE WHEN n % 3 = 0 THEN '00000000-0000-4000-8000-00000000ed12'::uuid
            ELSE '00000000-0000-4000-8000-00000000ed11'::uuid END,
       'Instagram',
       v.creators[1 + (n * 7) % 12],
       v.submissions[1 + (n * 5) % 6],
       'Mozilla/5.0 (edge fixture)',
       '203.0.113.' || (n % 250),
       v.referrers[1 + (n * 11) % 24],
       v.countries[1 + (n * 3) % 14], v.states[1 + (n * 3) % 14], v.cities[1 + (n * 3) % 14],
       v.devices[1 + (n * 13) % 7], v.browsers[1 + (n * 13) % 7], v.oses[1 + (n * 13) % 7],
       CASE WHEN n % 17 = 0 THEN NULL WHEN n % 19 = 0 THEN ''
            ELSE md5('edge-visitor-' || (n * 31) % 700) END,
       v.types[1 + (n * 5) % 17],
       v.reasons[1 + (n * 5) % 17],
       t.t
FROM _edge_times t CROSS JOIN _edge_values v;

-- clicks without a timestamp: counted in the lifetime total only
INSERT INTO link_clicks (link_id, creator_username, traffic_type, bot_reason, visitor_hash, clicked_at)
SELECT '00000000-0000-4000-8000-00000000ed11', 'asha',
       CASE WHEN g % 2 = 0 THEN 'human' ELSE 'bot' END,
       CASE WHEN g % 2 = 0 THEN NULL ELSE 'Googlebot' END,
       md5('edge-null-time-' || g), NULL
FROM generate_series(1, 6) g;

COMMIT;
