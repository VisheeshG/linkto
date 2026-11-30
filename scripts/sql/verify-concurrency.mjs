#!/usr/bin/env node
// verify-concurrency.mjs -- link_click_stats must stay exact under concurrent writers.
//
//   DEVSTACK=<dev stack dir> PGDATABASE=<scratch database with the click-scale migration> \
//     node scripts/sql/verify-concurrency.mjs [--writers 24] [--seconds 35]
//                                             [--stats-cascade-first] [--without-ordering-trigger]
//
// Use a scratch database (for example one created from an empty, migrated template): the
// script creates its own user, project and links and writes for --seconds seconds with
// --writers connections, each sending one statement per transaction like the app does:
//
//   * record_click() single rows on a few hot links and creators (bursts from a small pool of
//     visitors, retries of click ids that other writers are sending at the same moment)
//   * multi-row INSERTs with the rows in random order, spread over several days
//   * UPDATEs of traffic_type / bot_reason, creator, clicked_at (across midnight), link_id and
//     of a column the rollup does not count; single rows and small batches
//   * DELETEs, single rows and small batches
//   * in the middle of the run: DELETE of a link (cascade) that is still being written to
//
// Expected errors: only foreign-key violations (23503) of statements that arrive for the
// deleted link after it is gone. Anything else, in particular a deadlock (40P01), fails.
//
// Afterwards the script copies link_click_stats, runs rebuild_link_click_stats() and compares
// both ways: every key and click count must be identical. last_click_at is allowed to be
// LATER in the maintained table than in the rebuilt one (it is a high-water mark after
// deletes and reclassifications, by design) but never earlier.
//
// --stats-cascade-first recreates the foreign key of link_clicks so that Postgres would run
// the rollup's cascade before the clicks' cascade (the unlucky order; see the comment on
// links_delete_clicks_first() in the migration). --without-ordering-trigger additionally
// drops the trigger that makes the order irrelevant: with both flags deadlocks are expected,
// which demonstrates why the trigger exists.
import { Client, connection, requireDatabase } from "./pg.mjs";

requireDatabase();
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : Number(process.argv[i + 1]);
};
const WRITERS = arg("--writers", 24);
const SECONDS = arg("--seconds", 35);
const STATS_FIRST = process.argv.includes("--stats-cascade-first");
const NO_ORDERING = process.argv.includes("--without-ordering-trigger");

const USER = "00000000-0000-4000-8000-0000000cc0a1";
const PROJECT = "00000000-0000-4000-8000-0000000cc0c1";
const link = (n) => `00000000-0000-4000-8000-0000000cc1${String(n).padStart(2, "0")}`;
const HOT_LINKS = [link(1), link(2), link(3)];
const OTHER_LINKS = [link(4), link(5), link(6), link(7)];
const DOOMED = link(99);
const CREATORS = ["asha", "ravi", "meera", null, "", "a-very-popular-creator", "zoë"];
const PLACES = [["Mumbai", "Maharashtra", "India"], ["Pune", "Maharashtra", "India"], ["Delhi", "Delhi", "India"],
  ["Kathmandu", "Bagmati", "Nepal"], [null, null, null], ["Austin", "Texas", "United States"]];
const CLIENTS = [["mobile", "Chrome", "Android"], ["mobile", "Safari", "iOS"], ["desktop", "Chrome", "Windows"], [null, null, null]];
const REFERRERS = ["https://www.instagram.com/", "https://youtube.com/watch?v=1", null, "android-app://com.instagram.android/", "https://t.co/x"];
const TYPES = [["human", null], ["human", null], ["human", null], ["bot", "Googlebot"], ["bot", null],
  ["datacenter", "Amazon AWS network (AS16509)"], ["suspicious", "Missing Accept-Language header"]];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const chance = (p) => Math.random() < p;
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const admin = new Client(connection);
await admin.connect();
await admin.query(`DELETE FROM projects WHERE id = $1`, [PROJECT]);
await admin.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'concurrency@linkto.test') ON CONFLICT (id) DO NOTHING`, [USER]);
await admin.query(`INSERT INTO projects (id, user_id, name, slug) VALUES ($1, $2, 'Concurrency', 'concurrency-check')`, [PROJECT, USER]);
for (const id of [...HOT_LINKS, ...OTHER_LINKS, DOOMED]) {
  await admin.query(
    `INSERT INTO links (id, project_id, destination_url, short_code, platform, link_title)
     VALUES ($1, $2, 'https://example.test', $3, 'Instagram', 'Concurrency ' || $3)`,
    [id, PROJECT, id.slice(-4)]
  );
}
if (STATS_FIRST) {
  // A foreign key created now gets a higher internal trigger number than the rollup's, so
  // its cascade runs after the rollup's (the order actually in effect is printed below).
  await admin.query(`ALTER TABLE link_clicks DROP CONSTRAINT link_clicks_link_id_fkey`);
  await admin.query(`ALTER TABLE link_clicks ADD CONSTRAINT link_clicks_link_id_fkey
                     FOREIGN KEY (link_id) REFERENCES links(id) ON DELETE CASCADE`);
}
if (NO_ORDERING) await admin.query(`DROP TRIGGER IF EXISTS "00_delete_clicks_first" ON links`);
const cascadeOrder = (
  await admin.query(
    `SELECT string_agg(coalesce(c.conrelid::regclass::text, t.tgname), ' -> ' ORDER BY t.tgname) AS o
     FROM pg_trigger t LEFT JOIN pg_constraint c ON c.oid = t.tgconstraint
     WHERE t.tgrelid = 'public.links'::regclass AND t.tgtype & 8 = 8 AND t.tgtype & 1 = 1
       AND (t.tgname = '00_delete_clicks_first'
            OR c.conrelid IN ('public.link_clicks'::regclass, 'public.link_click_stats'::regclass))`
  )
).rows[0].o;
console.log(`order of the delete actions on links: ${cascadeOrder}`);

// ---------------------------------------------------------------------------
// Writers
// ---------------------------------------------------------------------------

const ids = []; // ids of rows inserted by multi-row INSERTs (shared by all writers)
const clickIds = []; // click ids sent through record_click (shared)
let clickSerial = 0;
let doomedDeleted = false;
const stats = { statements: 0, record_click: 0, duplicates: 0, bursts: 0, inserted: 0, updated: 0, deleted: 0,
  expectedFk: 0, deadlocks: 0, errors: 0 };
const errorSamples = [];
const startedAt = Date.now();
const deadline = startedAt + SECONDS * 1000;

// 70% of the traffic goes to three hot links. The link that gets deleted receives little: a
// DELETE of a links row has to wait for a moment in which no click of that link is being
// inserted (Postgres lets new foreign-key checks pass a waiting delete), with or without the
// rollup, so saturating it would only postpone the delete to the end of the run.
const targetLink = () => (chance(0.7) ? pick(HOT_LINKS) : chance(0.94) ? pick(OTHER_LINKS) : DOOMED);
const someIds = (n) => [...new Set(Array.from({ length: n }, () => pick(ids)))].sort();

function clickPayload() {
  const [type, reason] = pick(TYPES);
  const [city, state, country] = pick(PLACES);
  const [device, browser, os] = pick(CLIENTS);
  return {
    link_id: targetLink(), platform_name: "Instagram", creator_username: pick(CREATORS),
    submission_number: chance(0.3) ? "sub1" : null, user_agent: "Mozilla/5.0", ip_address: "203.0.113.7",
    referrer: pick(REFERRERS), country, state, city, device_type: device, browser, os,
    visitor_hash: chance(0.9) ? `visitor-${Math.floor(Math.random() * 40)}` : null,
    traffic_type: type, bot_reason: reason,
  };
}

async function oneStatement(db) {
  const r = Math.random();
  if (r < 0.5 || ids.length < 50) {
    // record_click; one in six re-sends a click id that is (or was just) being sent
    const payload = clickPayload();
    if (clickIds.length > 5 && chance(0.17)) payload.click_id = pick(clickIds.slice(-30));
    else {
      payload.click_id = `conc-${++clickSerial}`;
      clickIds.push(payload.click_id);
    }
    const res = await db.query(`SELECT record_click($1::jsonb) AS stored`, [JSON.stringify(payload)]);
    stats.record_click++;
    if (payload.traffic_type === "human" && res.rows[0].stored === "suspicious") stats.bursts++;
    if (ids.length < 50 || chance(0.4)) {
      const found = await db.query(`SELECT id FROM link_clicks WHERE click_id = $1`, [payload.click_id]);
      if (found.rows[0]) ids.push(found.rows[0].id);
    }
  } else if (r < 0.65) {
    // multi-row insert, rows in random order, clicked_at spread over the last five days
    const rows = shuffle(Array.from({ length: 10 + Math.floor(Math.random() * 50) }, () => ({
      ...clickPayload(), clicked_at: new Date(Date.now() - Math.random() * 5 * 86_400_000).toISOString() })));
    const res = await db.query(
      `INSERT INTO link_clicks (link_id, creator_username, submission_number, referrer, country, state, city,
                                device_type, browser, os, visitor_hash, traffic_type, bot_reason, clicked_at)
       SELECT r.link_id, r.creator_username, r.submission_number, r.referrer, r.country, r.state, r.city,
              r.device_type, r.browser, r.os, r.visitor_hash, r.traffic_type, r.bot_reason, r.clicked_at
       FROM jsonb_to_recordset($1::jsonb) AS r(link_id uuid, creator_username text, submission_number text,
              referrer text, country text, state text, city text, device_type text, browser text, os text,
              visitor_hash text, traffic_type text, bot_reason text, clicked_at timestamptz)
       RETURNING id`,
      [JSON.stringify(rows)]
    );
    stats.inserted += res.rowCount;
    for (const row of res.rows) if (chance(0.5)) ids.push(row.id);
  } else if (r < 0.85) {
    // single-row update
    const id = pick(ids);
    const kind = Math.random();
    let res;
    if (kind < 0.3) {
      const [type, reason] = pick(TYPES);
      res = await db.query(`UPDATE link_clicks SET traffic_type = $2, bot_reason = $3, asn = 'unknown' WHERE id = $1`, [id, type, reason]);
    } else if (kind < 0.5) {
      res = await db.query(`UPDATE link_clicks SET creator_username = $2 WHERE id = $1`, [id, pick(CREATORS)]);
    } else if (kind < 0.7) {
      res = await db.query(`UPDATE link_clicks SET clicked_at = clicked_at + ($2 || ' minutes')::interval WHERE id = $1`,
        [id, String(Math.round((Math.random() - 0.5) * 1800))]);
    } else if (kind < 0.85) {
      res = await db.query(`UPDATE link_clicks SET link_id = $2 WHERE id = $1`, [id, targetLink()]);
    } else {
      res = await db.query(`UPDATE link_clicks SET isp = 'changed', user_agent = 'x' WHERE id = $1`, [id]);
    }
    stats.updated += res.rowCount;
  } else if (r < 0.9) {
    // multi-row update (row locks taken in id order, as any well-behaved batch job does)
    const [type, reason] = pick(TYPES);
    const res = await db.query(
      `WITH locked AS (SELECT id FROM link_clicks WHERE id = ANY ($1::uuid[]) ORDER BY id FOR UPDATE)
       UPDATE link_clicks c SET traffic_type = $2, bot_reason = $3, city = $4
       FROM locked WHERE c.id = locked.id`,
      [someIds(8), type, reason, pick(PLACES)[0]]
    );
    stats.updated += res.rowCount;
  } else if (r < 0.97) {
    const res = await db.query(`DELETE FROM link_clicks WHERE id = $1`, [pick(ids)]);
    stats.deleted += res.rowCount;
  } else {
    const res = await db.query(
      `WITH locked AS (SELECT id FROM link_clicks WHERE id = ANY ($1::uuid[]) ORDER BY id FOR UPDATE)
       DELETE FROM link_clicks c USING locked WHERE c.id = locked.id`,
      [someIds(6)]
    );
    stats.deleted += res.rowCount;
  }
}

async function writer(n) {
  const db = new Client(connection);
  await db.connect();
  await db.query(`SET ROLE service_role`);
  while (Date.now() < deadline) {
    try {
      // one writer deletes the doomed link once 40% of the time has passed
      if (n === 0 && !doomedDeleted && Date.now() - startedAt > SECONDS * 400) {
        doomedDeleted = true;
        const before = (await admin.query(`SELECT count(*) AS n FROM link_clicks WHERE link_id = $1`, [DOOMED])).rows[0].n;
        const asked = Date.now();
        await db.query(`DELETE FROM links WHERE id = $1`, [DOOMED]);
        console.log(`  link with about ${before} clicks deleted while it was being written to: asked after ` +
          `${((asked - startedAt) / 1000).toFixed(1)} s, done ${((Date.now() - asked) / 1000).toFixed(2)} s later`);
      } else {
        await oneStatement(db);
      }
      stats.statements++;
    } catch (error) {
      if (error.code === "23503" && doomedDeleted) stats.expectedFk++;
      else {
        if (error.code === "40P01") stats.deadlocks++;
        else stats.errors++;
        if (errorSamples.length < 8) errorSamples.push(`${error.code}: ${error.message}`);
      }
    }
  }
  await db.end();
}

console.log(`${WRITERS} writers for ${SECONDS} s ...`);
await Promise.all(Array.from({ length: WRITERS }, (_, n) => writer(n)));
const seconds = (Date.now() - startedAt) / 1000;
console.log(`  ${stats.statements} statements in ${seconds.toFixed(1)} s (${(stats.statements / seconds).toFixed(0)}/s): ` +
  `${stats.record_click} record_click (${stats.bursts} stored as burst), ${stats.inserted} rows by multi-row inserts, ` +
  `${stats.updated} rows updated, ${stats.deleted} rows deleted`);
console.log(`  errors: ${stats.deadlocks} deadlocks, ${stats.errors} other, ${stats.expectedFk} expected foreign-key rejections for the deleted link`);
for (const sample of errorSamples) console.log(`    ${sample}`);

// ---------------------------------------------------------------------------
// The rollup against a fresh rebuild
// ---------------------------------------------------------------------------

const own = `link_id IN (SELECT id FROM links WHERE project_id = '${PROJECT}')`;
const one = async (sql) => (await admin.query(sql)).rows[0].n;
const clicks = await one(`SELECT count(*) AS n FROM link_clicks WHERE ${own}`);
const duplicates = await one(`SELECT count(*) AS n FROM (SELECT click_id FROM link_clicks WHERE click_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1) d`);
const leftovers = await one(`SELECT (SELECT count(*) FROM link_clicks WHERE link_id = '${DOOMED}') + (SELECT count(*) FROM link_click_stats WHERE link_id = '${DOOMED}') AS n`);
await admin.query(`DROP TABLE IF EXISTS pg_temp.maintained`);
await admin.query(`CREATE TEMP TABLE maintained AS SELECT * FROM link_click_stats WHERE ${own}`);
const maintainedRows = await one(`SELECT count(*) AS n FROM maintained`);
const rebuilt = (await admin.query(`SELECT rebuild_link_click_stats(ARRAY(SELECT id FROM links WHERE project_id = '${PROJECT}')) AS n`)).rows[0].n;
const key = `link_id, dim, day, traffic_type, value, clicks`;
const onlyMaintained = await one(`SELECT count(*) AS n FROM (SELECT ${key} FROM maintained EXCEPT SELECT ${key} FROM link_click_stats WHERE ${own}) d`);
const onlyRebuilt = await one(`SELECT count(*) AS n FROM (SELECT ${key} FROM link_click_stats WHERE ${own} EXCEPT SELECT ${key} FROM maintained) d`);
const nonPositive = await one(`SELECT count(*) AS n FROM maintained WHERE clicks <= 0`);
const times = (
  await admin.query(
    `SELECT count(*) FILTER (WHERE m.last_click_at = s.last_click_at) AS same,
            count(*) FILTER (WHERE m.last_click_at > s.last_click_at) AS later,
            count(*) FILTER (WHERE m.last_click_at < s.last_click_at) AS earlier
     FROM maintained m JOIN link_click_stats s USING (link_id, dim, day, traffic_type, value)`
  )
).rows[0];
const lifetime = await one(`SELECT coalesce(sum(clicks), 0) AS n FROM link_click_stats WHERE ${own} AND dim = 'all'`);

console.log(`clicks left: ${clicks}; rollup rows maintained by the triggers: ${maintainedRows}, after the rebuild: ${rebuilt}`);
console.log(`rows only in the maintained rollup: ${onlyMaintained}; rows only in the rebuilt rollup: ${onlyRebuilt}; rows with clicks <= 0: ${nonPositive}`);
console.log(`last_click_at: ${times.same} identical, ${times.later} later than rebuilt (allowed high-water mark), ${times.earlier} earlier (never allowed)`);
console.log(`lifetime counters add up to ${lifetime} (clicks in the table: ${clicks}); duplicate click ids: ${duplicates}; rows left for the deleted link: ${leftovers}`);

// ---------------------------------------------------------------------------
// Deterministic race: a link is deleted while one statement is updating its clicks
// ---------------------------------------------------------------------------
// The batch UPDATE holds the click rows and reaches the rollup only at its end; the DELETE of
// the link starts in between. With the clicks removed first (links_delete_clicks_first) the
// delete simply waits for the update; in the other order the two would deadlock.
const BATCH_LINK = link(98);
await admin.query(
  `INSERT INTO links (id, project_id, destination_url, short_code, platform, link_title)
   VALUES ($1, $2, 'https://example.test', 'batch', 'Instagram', 'Batch race')`,
  [BATCH_LINK, PROJECT]
);
await admin.query(
  `INSERT INTO link_clicks (link_id, creator_username, country, visitor_hash, clicked_at)
   SELECT $1, 'creator-' || (g % 50), 'India', md5(g::text), now() - make_interval(secs => g)
   FROM generate_series(1, 80000) g`,
  [BATCH_LINK]
);
const batchWriter = new Client(connection);
const linkDeleter = new Client(connection);
await batchWriter.connect();
await linkDeleter.connect();
const outcome = (promise) => promise.then((res) => `ok (${res.rowCount} rows)`, (error) => `ERROR ${error.code}: ${error.message}`);
const batchStarted = Date.now();
const batchUpdate = outcome(batchWriter.query(
  `UPDATE link_clicks SET traffic_type = 'bot', bot_reason = 'Batch reclassification' WHERE link_id = $1`, [BATCH_LINK]));
await new Promise((resolve) => setTimeout(resolve, 150));
const linkDelete = outcome(linkDeleter.query(`DELETE FROM links WHERE id = $1`, [BATCH_LINK]));
const [updateResult, deleteResult] = await Promise.all([batchUpdate, linkDelete]);
await batchWriter.end();
await linkDeleter.end();
const batchLeft = await one(`SELECT (SELECT count(*) FROM link_clicks WHERE link_id = '${BATCH_LINK}') + (SELECT count(*) FROM link_click_stats WHERE link_id = '${BATCH_LINK}') AS n`);
console.log(`link deleted during a batch update of its 80000 clicks (${Date.now() - batchStarted} ms): update ${updateResult}; delete ${deleteResult}; rows left: ${batchLeft}`);
const raceFailed = updateResult.startsWith("ERROR") || deleteResult.startsWith("ERROR") || batchLeft > 0;
if (raceFailed) await admin.query(`DELETE FROM links WHERE id = $1`, [BATCH_LINK]);

const failed = raceFailed || stats.deadlocks > 0 || stats.errors > 0 || onlyMaintained > 0 || onlyRebuilt > 0 || nonPositive > 0 ||
  times.earlier > 0 || lifetime !== clicks || duplicates > 0 || leftovers > 0 || !doomedDeleted;
console.log(failed ? "CONCURRENCY CHECK FAILED" : "CONCURRENCY CHECK PASSED");
await admin.end();
process.exit(failed ? 1 : 0);
