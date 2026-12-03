#!/usr/bin/env node
// verify-equivalence.mjs -- click_report, link_click_stats_summary, click_counts_per_link and
// click_counts_per_creator against an independent brute-force aggregation of the raw rows.
//
//   DEVSTACK=<dev stack dir> PGDATABASE=<migrated, seeded database> \
//     node scripts/sql/verify-equivalence.mjs [--quick] [--no-fixture]
//
// The database needs the dev stack's seed.sql plus seed-viral.sql (a link with at least
// 200,000 clicks) and the click-scale migration. The script first runs edge-fixture.sql
// (through psql) to add awkward rows, then downloads every click of the demo user once and
// aggregates it IN JAVASCRIPT for each combination: calendar days come from Intl (ICU), not
// from Postgres; referrer hosts from the URL class, exactly like referrerLabel() in
// lib/click-aggregation.ts; unique visitors by the rule of countUniqueVisitors(). Nothing of
// the SQL under test is reused. The SQL side is called as role "authenticated" with the demo
// user's JWT claims, i.e. through row level security.
//
// Compared: every number, label, date and timestamp of the JSON (meta.source is only checked
// for plausibility). An approximate unique-visitor count must be flagged and within 3%.
// Exit code 0 only with zero mismatches.
//
// Combinations: 5 time zones (Asia/Kolkata, UTC, America/New_York, Asia/Kathmandu,
// Pacific/Auckland) x 14 ranges (today, yesterday, single days, last 7 / 30 days, a range
// ending in the future, a range before any data, all time, both daylight-saving changes of
// 2026, ...) x human-only / all x link sets (busiest link, another link, all links, the edge
// links, a link without clicks, no links); then every filter alone and several combined.
// --quick runs about a tenth of them. OWNER=<uuid> overrides the demo user.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, connection, requireDatabase } from "./pg.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OWNER = process.env.OWNER ?? "00000000-0000-4000-8000-0000000000a1";
const QUICK = process.argv.includes("--quick");
const ZONES = ["Asia/Kolkata", "UTC", "America/New_York", "Asia/Kathmandu", "Pacific/Auckland"];
const STATS_ZONE = "Asia/Kolkata";
const TYPES = ["human", "bot", "datacenter", "suspicious"];
const database = requireDatabase();

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** First n characters (code points), like SQL left(). */
function trunc(value, n) {
  if (value.length <= n) return value;
  const points = Array.from(value);
  return points.length <= n ? value : points.slice(0, n).join("");
}

/** referrerLabel() of lib/click-aggregation.ts, with "" for direct / unknown. */
function referrerHost(referrer) {
  if (!referrer) return "";
  try {
    return new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

const dayFormatters = new Map();
const dayCaches = new Map();
/** Calendar day "YYYY-MM-DD" of an instant (microseconds) in a zone, by ICU. */
function dayKey(us, zone) {
  let cache = dayCaches.get(zone);
  if (!cache) {
    cache = new Map();
    dayCaches.set(zone, cache);
    dayFormatters.set(
      zone,
      new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" })
    );
  }
  // every offset and every daylight-saving change is a multiple of 15 minutes
  const bucket = Math.floor(us / 900_000_000);
  let key = cache.get(bucket);
  if (key === undefined) {
    key = dayFormatters.get(zone).format(new Date(bucket * 900_000));
    cache.set(bucket, key);
  }
  return key;
}

function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** What linkto_iso() prints: UTC with microseconds. */
function iso(us) {
  if (us === null) return null;
  const seconds = Math.floor(us / 1_000_000);
  const micros = us - seconds * 1_000_000;
  return `${new Date(seconds * 1000).toISOString().slice(0, 19)}.${String(micros).padStart(6, "0")}+00:00`;
}

function compareBytes(a, b) {
  return a === b ? 0 : Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}
/** clicks descending, then the label parts ascending in byte order. */
function rank(rows, ...labels) {
  return rows.sort((a, b) => {
    if (a.clicks !== b.clicks) return b.clicks - a.clicks;
    for (const label of labels) {
      const c = compareBytes(a[label], b[label]);
      if (c !== 0) return c;
    }
    return 0;
  });
}

class Interner {
  ids = new Map();
  values = [];
  id(value) {
    let id = this.ids.get(value);
    if (id === undefined) {
      id = this.values.length;
      this.ids.set(value, id);
      this.values.push(value);
    }
    return id;
  }
}

function bump(map, key, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

/** First differences between two JSON values, as "path: expected X, got Y". */
function differences(expected, actual, at = "", out = []) {
  if (out.length >= 5) return out;
  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual)) {
      out.push(`${at}: expected ${JSON.stringify(expected)?.slice(0, 120)}, got ${JSON.stringify(actual)?.slice(0, 120)}`);
      return out;
    }
    if (expected.length !== actual.length) out.push(`${at}: expected ${expected.length} items, got ${actual.length}`);
    for (let i = 0; i < Math.min(expected.length, actual.length); i++) differences(expected[i], actual[i], `${at}[${i}]`, out);
    return out;
  }
  if (expected && actual && typeof expected === "object" && typeof actual === "object") {
    for (const key of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      differences(expected[key], actual[key], at ? `${at}.${key}` : key, out);
    }
    return out;
  }
  if (expected !== actual) out.push(`${at}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return out;
}

// ---------------------------------------------------------------------------
// Load every click of the owner once
// ---------------------------------------------------------------------------

const admin = new Client(connection);
await admin.connect();

if (!process.argv.includes("--no-fixture")) {
  const run = spawnSync(
    "psql",
    ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-v", `owner=${OWNER}`, "-h", connection.host, "-p", String(connection.port),
      "-U", connection.user, "-d", database, "-f", path.join(HERE, "edge-fixture.sql")],
    { encoding: "utf8" }
  );
  if (run.status !== 0) {
    console.error(run.stderr || run.stdout);
    process.exit(2);
  }
}

const linkRows = (
  await admin.query(
    `SELECT l.id FROM links l JOIN projects p ON p.id = l.project_id WHERE p.user_id = $1 ORDER BY l.id`,
    [OWNER]
  )
).rows;
const linkIds = linkRows.map((r) => r.id);
const linkIndex = new Map(linkIds.map((id, i) => [id, i]));
const total = (await admin.query(`SELECT count(*) AS n FROM link_clicks WHERE link_id = ANY ($1)`, [linkIds])).rows[0].n;

const row = {
  link: new Int32Array(total),
  at: new Float64Array(total), // microseconds since 1970; NaN = no timestamp
  type: new Int8Array(total),
  creatorRaw: new Array(total),
  submissionRaw: new Array(total),
  countryRaw: new Array(total),
  stateRaw: new Array(total),
  cityRaw: new Array(total),
  deviceRaw: new Array(total),
  browserRaw: new Array(total),
  creator: new Int32Array(total),
  submission: new Int32Array(total),
  place: new Int32Array(total),
  client: new Int32Array(total),
  referrer: new Int32Array(total),
  reason: new Int32Array(total),
  visitor: new Int32Array(total), // 0 = no hash
};
const strings = new Interner(); // de-duplicates the raw strings in memory
const intern = (s) => (s === null ? null : strings.values[strings.id(s)]);
const creators = new Interner();
const submissions = new Interner();
const places = new Interner(); // JSON of [city, state, country], truncated
const clients = new Interner(); // JSON of [device, browser, os], truncated
const referrers = new Interner();
const reasons = new Interner();
const visitors = new Interner();
visitors.id(""); // id 0
const referrerCache = new Map();
const rowsOfLink = linkIds.map(() => []);

{
  const started = Date.now();
  let last = "00000000-0000-0000-0000-000000000000";
  let n = 0;
  for (;;) {
    const page = await admin.query({
      text: `SELECT c.id, c.link_id, c.creator_username, c.submission_number, c.country, c.state, c.city,
                    c.device_type, c.browser, c.os, c.referrer,
                    (extract(epoch FROM c.clicked_at) * 1000000)::bigint AS at,
                    c.traffic_type, c.bot_reason, c.visitor_hash
             FROM link_clicks c
             WHERE c.id > $1 AND c.link_id = ANY ($2)
             ORDER BY c.id LIMIT 100000`,
      values: [last, linkIds],
      rowMode: "array",
    });
    if (page.rows.length === 0) break;
    for (const r of page.rows) {
      const [, link, creator, submission, country, state, city, device, browser, os, referrer, at, type, reason, visitor] = r;
      const li = linkIndex.get(link);
      row.link[n] = li;
      rowsOfLink[li].push(n);
      row.at[n] = at === null ? NaN : at;
      row.type[n] = TYPES.indexOf(type);
      row.creatorRaw[n] = intern(creator);
      row.submissionRaw[n] = intern(submission);
      row.countryRaw[n] = intern(country);
      row.stateRaw[n] = intern(state);
      row.cityRaw[n] = intern(city);
      row.deviceRaw[n] = intern(device);
      row.browserRaw[n] = intern(browser);
      row.creator[n] = creators.id(trunc(creator ?? "", 160));
      row.submission[n] = submissions.id(trunc(submission ?? "", 40));
      row.place[n] = places.id(JSON.stringify([trunc(city ?? "", 80), trunc(state ?? "", 80), trunc(country ?? "", 80)]));
      row.client[n] = clients.id(JSON.stringify([trunc(device ?? "", 40), trunc(browser ?? "", 40), trunc(os ?? "", 40)]));
      let host = referrerCache.get(referrer);
      if (host === undefined) {
        host = trunc(referrerHost(referrer), 120);
        referrerCache.set(referrer, host);
      }
      row.referrer[n] = referrers.id(host);
      row.reason[n] = reasons.id(trunc(reason ?? "", 160) || "Unclassified");
      row.visitor[n] = visitor ? visitors.id(visitor) : 0;
      n++;
    }
    last = page.rows[page.rows.length - 1][0];
  }
  if (n !== total) throw new Error(`loaded ${n} rows, expected ${total} (is something writing to the database?)`);
  console.log(`loaded ${n} clicks of ${linkIds.length} links in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
const placeParts = places.values.map((v) => JSON.parse(v));
const clientParts = clients.values.map((v) => JSON.parse(v));

// ---------------------------------------------------------------------------
// Brute force
// ---------------------------------------------------------------------------

function matcher(filters) {
  const tests = [];
  const add = (raw, wanted) => {
    if (wanted === undefined || wanted === null) return;
    const text = String(wanted);
    tests.push(text === "" ? (i) => raw[i] === null || raw[i] === "" : (i) => raw[i] === text);
  };
  add(row.creatorRaw, filters.creator);
  add(row.submissionRaw, filters.submission);
  add(row.countryRaw, filters.country);
  add(row.stateRaw, filters.state);
  add(row.cityRaw, filters.city);
  add(row.deviceRaw, filters.device);
  add(row.browserRaw, filters.browser);
  return (i) => {
    for (const test of tests) if (!test(i)) return false;
    return true;
  };
}

function bruteReport(q, nowUs) {
  const zone = q.tz;
  const today = dayKey(nowUs, zone);
  const lists = q.links.map((id) => rowsOfLink[linkIndex.get(id)] ?? []);

  let allClicks = 0;
  let allFirst = null;
  let allLast = null;
  for (const list of lists) {
    allClicks += list.length;
    for (const i of list) {
      const at = row.at[i];
      if (Number.isNaN(at)) continue;
      if (allFirst === null || at < allFirst) allFirst = at;
      if (allLast === null || at > allLast) allLast = at;
    }
  }

  const endDate = q.end ?? today;
  let startDate = q.start ?? (allFirst !== null ? dayKey(allFirst, zone) : today);
  if (q.start === null && startDate > endDate) startDate = endDate;
  const previousStart = addDays(startDate, -(daysBetween(startDate, endDate) + 1));

  const matches = matcher(q.filters ?? {});
  const traffic = [0, 0, 0, 0];
  const reasonCounts = new Map();
  let clicks = 0;
  let first = null;
  let last = null;
  let previous = 0;
  let unhashed = 0;
  const seen = new Set();
  const series = new Map();
  const byCreator = new Map();
  const creatorLast = new Map();
  const byLink = new Map();
  const byPlace = new Map();
  const byClient = new Map();
  const byReferrer = new Map();
  const bySubmission = new Map();

  for (const list of lists) {
    for (const i of list) {
      const at = row.at[i];
      if (Number.isNaN(at)) continue; // belongs to no day
      const day = dayKey(at, zone);
      if (day > endDate || day < previousStart) continue;
      if (!matches(i)) continue;
      const type = row.type[i];
      if (day < startDate) {
        if (!q.humanOnly || type === 0) previous++;
        continue;
      }
      traffic[type]++;
      if (type !== 0) bump(reasonCounts, row.reason[i]);
      if (q.humanOnly && type !== 0) continue;
      clicks++;
      if (first === null || at < first) first = at;
      if (last === null || at > last) last = at;
      if (row.visitor[i] === 0) unhashed++;
      else seen.add(row.visitor[i]);
      bump(series, day);
      const creator = row.creator[i];
      bump(byCreator, creator);
      if (!(creatorLast.get(creator) >= at)) creatorLast.set(creator, at);
      bump(byLink, row.link[i]);
      bump(byPlace, row.place[i]);
      bump(byClient, row.client[i]);
      bump(byReferrer, row.referrer[i]);
      bump(bySubmission, row.submission[i]);
    }
  }

  const labelled = (map, values) => [...map].map(([id, n]) => ({ label: values[id], clicks: n }));
  const regroup = (map, parts, pick) => {
    const out = new Map();
    for (const [id, n] of map) {
      const key = pick(parts[id]);
      if (key !== null) bump(out, JSON.stringify(key), n);
    }
    return [...out].map(([key, n]) => ({ key: JSON.parse(key), clicks: n }));
  };

  const creatorRows = rank(
    [...byCreator].map(([id, n]) => ({ creator: creators.values[id], clicks: n, lastClickAt: iso(creatorLast.get(id)) })),
    "creator"
  );
  const cityRows = rank(
    regroup(byPlace, placeParts, (p) => (p[0] === "" ? null : p)).map(({ key, clicks: n }) => ({
      city: key[0], state: key[1], country: key[2], clicks: n })),
    "city", "state", "country"
  );
  const single = (map, parts, index) =>
    rank(
      regroup(map, parts, (p) => (p[index] === "" ? null : [p[index]])).map(({ key, clicks: n }) => ({ label: key[0], clicks: n })),
      "label"
    );

  return {
    range: { startDate, endDate, timeZone: zone },
    totals: {
      clicks,
      uniqueVisitors: seen.size + unhashed,
      firstClickAt: iso(first),
      lastClickAt: iso(last),
    },
    traffic: {
      total: traffic[0] + traffic[1] + traffic[2] + traffic[3],
      human: traffic[0],
      bot: traffic[1],
      datacenter: traffic[2],
      suspicious: traffic[3],
      reasons: rank(labelled(reasonCounts, reasons.values), "label").slice(0, 6),
    },
    previous: q.start === null ? null : { clicks: previous },
    series: [...series].map(([date, n]) => ({ date, clicks: n })).sort((a, b) => (a.date < b.date ? -1 : 1)),
    creators: creatorRows.slice(0, 2000),
    creatorCount: creatorRows.filter((r) => r.creator !== "").length,
    links: rank([...byLink].map(([li, n]) => ({ linkId: linkIds[li], clicks: n })), "linkId"),
    countries: single(byPlace, placeParts, 2),
    states: rank(
      regroup(byPlace, placeParts, (p) => (p[1] === "" ? null : [p[1], p[2]])).map(({ key, clicks: n }) => ({
        state: key[0], country: key[1], clicks: n })),
      "state", "country"
    ).slice(0, 500),
    cities: cityRows.slice(0, 1000),
    cityCount: cityRows.length,
    devices: single(byClient, clientParts, 0),
    browsers: single(byClient, clientParts, 1),
    operatingSystems: single(byClient, clientParts, 2),
    referrers: rank(labelled(byReferrer, referrers.values), "label").slice(0, 200),
    submissions: rank(labelled(bySubmission, submissions.values).filter((r) => r.label !== ""), "label"),
    allTime: { clicks: allClicks, firstClickAt: iso(allFirst), lastClickAt: iso(allLast) },
  };
}

// ---------------------------------------------------------------------------
// Run the comparisons through RLS
// ---------------------------------------------------------------------------

const user = new Client(connection);
await user.connect();
await user.query("SET ROLE authenticated");
await user.query("SELECT set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: OWNER, role: "authenticated" })]);

let checks = 0;
let mismatches = 0;
const failures = [];
function fail(name, details) {
  mismatches++;
  if (failures.length < 40) failures.push(`${name}\n    ${details.join("\n    ")}`);
}

const approx = { count: 0, worst: 0 };
const timings = { unfiltered: [], filtered: [] };
const sources = { rollup: 0, raw: 0 };

async function checkReport(name, q) {
  const started = performance.now();
  const res = await user.query(
    `SELECT click_report($1::uuid[], $2::date, $3::date, $4, $5, $6::jsonb) AS report,
            (extract(epoch FROM now()) * 1000000)::bigint AS now_us`,
    [q.links, q.start, q.end, q.tzArgument ?? q.tz, q.humanOnly, JSON.stringify(q.filters ?? {})]
  );
  const ms = performance.now() - started;
  const filtered = Object.values(q.filters ?? {}).some((v) => v !== null);
  timings[filtered ? "filtered" : "unfiltered"].push({ ms, name });
  const actual = res.rows[0].report;
  const expected = bruteReport(q, res.rows[0].now_us);
  checks++;

  const problems = [];
  const { uniqueVisitors: actualUnique, uniqueVisitorsApprox: flagged, ...actualTotals } = actual.totals ?? {};
  const { uniqueVisitors: expectedUnique, ...expectedTotals } = expected.totals;
  if (flagged === true) {
    approx.count++;
    const error = expectedUnique === 0 ? (actualUnique === 0 ? 0 : 1) : Math.abs(actualUnique - expectedUnique) / expectedUnique;
    approx.worst = Math.max(approx.worst, error);
    if (error > 0.03) problems.push(`totals.uniqueVisitors: estimate ${actualUnique} is ${(error * 100).toFixed(2)}% off ${expectedUnique}`);
  } else if (flagged !== false) {
    problems.push(`totals.uniqueVisitorsApprox: expected a boolean, got ${JSON.stringify(flagged)}`);
  } else if (actualUnique !== expectedUnique) {
    problems.push(`totals.uniqueVisitors: expected ${expectedUnique}, got ${actualUnique}`);
  }
  const { meta, ...rest } = actual;
  differences({ ...expected, totals: expectedTotals }, { ...rest, totals: actualTotals }, "", problems);
  if (meta?.source !== "rollup" && meta?.source !== "raw") problems.push(`meta.source: got ${JSON.stringify(meta)}`);
  else {
    sources[meta.source]++;
    // Since 20261202000000_faster_filtered_reports.sql a filtered report
    // also answers whole days from the rollup ('combo' rows); either source
    // is plausible, the numbers above are what is checked.
  }
  if (problems.length) fail(name, problems);
}

const nowUs = (await admin.query("SELECT (extract(epoch FROM now()) * 1000000)::bigint AS now_us")).rows[0].now_us;
const bySize = linkIds.map((id, i) => ({ id, n: rowsOfLink[i].length })).sort((a, b) => b.n - a.n);
const busiest = bySize[0].id;
const edgeLinks = linkIds.filter((id) => id.startsWith("00000000-0000-4000-8000-00000000ed1"));
const another = bySize.find((l) => l.id !== busiest && !edgeLinks.includes(l.id)).id;
const clickless = bySize.filter((l) => l.n === 0).map((l) => l.id).slice(0, 1);
console.log(`busiest link ${busiest}: ${bySize[0].n} clicks; edge links: ${edgeLinks.length}; links without clicks: ${bySize.filter((l) => l.n === 0).length}`);
if (bySize[0].n < 200_000) console.log("WARNING: the busiest link has fewer than 200,000 clicks (run seed-viral.sql)");

const linkSets = [
  ["busiest link", [busiest]],
  ["another link", [another]],
  ["all links", linkIds],
  ["edge links", edgeLinks],
];
const smallSets = [
  ["no links", []],
  ["link without clicks", clickless],
];

function ranges(zone) {
  const today = dayKey(nowUs, zone);
  return [
    ["today", today, today],
    ["today (end omitted)", today, null],
    ["yesterday", addDays(today, -1), addDays(today, -1)],
    ["one day", addDays(today, -9), addDays(today, -9)],
    ["last 7 days", addDays(today, -6), today],
    ["last 30 days", addDays(today, -29), today],
    ["ends in the future", addDays(today, -3), addDays(today, 10)],
    ["before any data", "2020-01-01", "2020-01-31"],
    ["all time", null, null],
    ["all time up to 5 days ago", null, addDays(today, -5)],
    ["autumn DST change", "2026-10-25", "2026-11-05"],
    ["spring DST change", "2026-03-01", "2026-03-15"],
    ["new year", "2025-12-30", "2026-01-02"],
    ["last 80 days", addDays(today, -79), today],
  ];
}

// most common values of the busiest link, for realistic filters
function mostCommon(raw) {
  const counts = new Map();
  for (const i of rowsOfLink[linkIndex.get(busiest)]) if (raw[i]) bump(counts, raw[i]);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "x";
}
const top = {
  creator: mostCommon(row.creatorRaw),
  submission: mostCommon(row.submissionRaw),
  country: mostCommon(row.countryRaw),
  state: mostCommon(row.stateRaw),
  city: mostCommon(row.cityRaw),
  device: mostCommon(row.deviceRaw),
  browser: mostCommon(row.browserRaw),
};
const filterSets = [
  { creator: top.creator },
  { creator: "" },
  { submission: top.submission },
  { country: top.country },
  { state: top.state },
  { city: top.city },
  { device: top.device },
  { browser: top.browser },
  { country: top.country, device: top.device },
  { creator: top.creator, city: top.city },
  { city: "" },
  { creator: "nobody-by-this-name" },
  { submission: 2 },
  { creator: `${"x".repeat(160)}A`, browser: null },
];
console.log(`filters use: ${JSON.stringify(top)}`);

let serial = 0;
const keep = () => !QUICK || serial++ % 10 === 0;

console.log("click_report without filters ...");
for (const zone of ZONES) {
  for (const [rangeName, start, end] of ranges(zone)) {
    for (const humanOnly of [false, true]) {
      for (const [setName, links] of linkSets) {
        if (!keep()) continue;
        await checkReport(`${setName} | ${zone} | ${rangeName} | ${humanOnly ? "human" : "all"}`, { links, start, end, tz: zone, humanOnly });
      }
    }
  }
  for (const [setName, links] of smallSets) {
    for (const [rangeName, start, end] of ranges(zone).filter((_, i) => [0, 4, 8].includes(i))) {
      if (!keep()) continue;
      await checkReport(`${setName} | ${zone} | ${rangeName} | all`, { links, start, end, tz: zone, humanOnly: false });
    }
  }
}
const unfilteredChecks = checks;
console.log(`  ${unfilteredChecks} reports compared, ${mismatches} mismatches so far`);

console.log("click_report with filters ...");
let rotation = 0;
for (const filters of filterSets) {
  for (const zone of ZONES) {
    for (const [rangeName, start, end] of ranges(zone).filter((_, i) => [0, 3, 4, 6, 8, 10].includes(i))) {
      const [setName, links] = linkSets[rotation % linkSets.length];
      const humanOnly = Math.floor(rotation / linkSets.length) % 2 === 1;
      rotation++;
      if (!keep()) continue;
      await checkReport(
        `${setName} | ${zone} | ${rangeName} | ${humanOnly ? "human" : "all"} | ${JSON.stringify(filters)}`,
        { links, start, end, tz: zone, humanOnly, filters }
      );
    }
  }
}
console.log(`  ${checks - unfilteredChecks} reports compared, ${mismatches} mismatches so far`);

// An unknown zone behaves exactly like UTC; an unknown filter key is error 22023.
await checkReport("unknown time zone falls back to UTC", { links: [busiest], start: null, end: null, tz: "UTC", tzArgument: "Mars/Olympus_Mons", humanOnly: false });
await checkReport("empty time zone falls back to UTC", { links: edgeLinks, start: "2026-11-01", end: "2026-11-02", tz: "UTC", tzArgument: "", humanOnly: true });
checks++;
try {
  await user.query(`SELECT click_report($1::uuid[], NULL, NULL, 'UTC', false, '{"os":"Android"}')`, [[busiest]]);
  fail("unknown filter key", ["expected SQLSTATE 22023, got a result"]);
} catch (error) {
  if (error.code !== "22023") fail("unknown filter key", [`expected SQLSTATE 22023, got ${error.code}: ${error.message}`]);
}

// ---------------------------------------------------------------------------
// The three smaller functions
// ---------------------------------------------------------------------------

console.log("click_counts_per_link, link_click_stats_summary, click_counts_per_creator ...");
for (const humanOnly of [false, true]) {
  const res = await user.query(`SELECT link_id, clicks FROM click_counts_per_link($1::uuid[], $2)`, [linkIds, humanOnly]);
  const expected = linkIds
    .map((id, i) => ({ link_id: id, clicks: rowsOfLink[i].filter((r) => !humanOnly || row.type[r] === 0).length }))
    .filter((r) => r.clicks > 0);
  checks++;
  const problems = differences(expected, res.rows);
  if (problems.length) fail(`click_counts_per_link human=${humanOnly}`, problems);
}

for (const [days, effective] of [[null, 14], [14, 14], [1, 1], [7, 7], [30, 30], [90, 90], [0, 1], [500, 90]]) {
  const res = await user.query(
    `SELECT link_id, clicks, human_clicks, (extract(epoch FROM last_click_at) * 1000000)::bigint AS last_us,
            (extract(epoch FROM last_human_click_at) * 1000000)::bigint AS last_human_us,
            to_char(trend_start, 'YYYY-MM-DD') AS trend_start, trend::float8[] AS trend, human_trend::float8[] AS human_trend,
            (extract(epoch FROM now()) * 1000000)::bigint AS now_us
     FROM link_click_stats_summary($1::uuid[], $2)`,
    [linkIds, days]
  );
  const today = dayKey(res.rows[0]?.now_us ?? nowUs, STATS_ZONE);
  const trendStart = addDays(today, -(effective - 1));
  const expected = [];
  linkIds.forEach((id, li) => {
    const list = rowsOfLink[li];
    if (list.length === 0) return;
    const out = { link_id: id, clicks: list.length, human_clicks: 0, last_us: null, last_human_us: null,
      trend_start: trendStart, trend: new Array(effective).fill(0), human_trend: new Array(effective).fill(0) };
    for (const i of list) {
      const human = row.type[i] === 0;
      if (human) out.human_clicks++;
      const at = row.at[i];
      if (Number.isNaN(at)) continue;
      if (out.last_us === null || at > out.last_us) out.last_us = at;
      if (human && (out.last_human_us === null || at > out.last_human_us)) out.last_human_us = at;
      const slot = daysBetween(trendStart, dayKey(at, STATS_ZONE));
      if (slot >= 0 && slot < effective) {
        out.trend[slot]++;
        if (human) out.human_trend[slot]++;
      }
    }
    expected.push(out);
  });
  checks++;
  // now_us is the server clock, not part of the summary: compare everything else.
  const rows = res.rows.map((row) => {
    const rest = { ...row };
    delete rest.now_us;
    return rest;
  });
  const problems = differences(expected, rows);
  if (problems.length) fail(`link_click_stats_summary days=${days}`, problems);
}

{
  const hour = 3_600_000_000;
  const kolkataMidnight = Math.floor((nowUs + 5.5 * hour) / (24 * hour)) * 24 * hour - 5.5 * hour;
  const windows = [
    ["all time", null, null],
    ["55 h ago to 3 h ago", nowUs - 55 * hour, nowUs - 3 * hour],
    ["3 whole stats days", kolkataMidnight - 72 * hour, kolkataMidnight],
    ["from 10 days ago, open end", nowUs - 240 * hour - 12345, null],
    ["open start, to 2 days ago", null, nowUs - 48 * hour + 777],
    ["to a future instant", nowUs - 100 * hour, nowUs + 500 * hour],
    ["inside one day", nowUs - 5 * hour, nowUs - 2 * hour],
    ["ends 30 seconds from now", kolkataMidnight - 24 * hour, nowUs + 30_000_000],
    ["empty window", nowUs - hour, nowUs - 2 * hour],
    ["UTC days", Date.UTC(2026, 10, 1) * 1000, Date.UTC(2026, 10, 9) * 1000],
  ];
  for (const [setName, links] of [...linkSets, ["no links", []]]) {
    for (const humanOnly of [false, true]) {
      for (const [windowName, from, to] of windows) {
        const res = await user.query(
          `SELECT creator_username, clicks FROM click_counts_per_creator($1::uuid[], $2,
                  timestamptz 'epoch' + $3::bigint * interval '1 microsecond',
                  timestamptz 'epoch' + $4::bigint * interval '1 microsecond')`,
          [links, humanOnly, from, to]
        );
        const counts = new Map();
        for (const id of links) {
          for (const i of rowsOfLink[linkIndex.get(id)]) {
            if (humanOnly && row.type[i] !== 0) continue;
            const at = row.at[i];
            if (Number.isNaN(at)) continue; // a click without a timestamp belongs to no day
            if (from !== null && !(at >= from)) continue;
            if (to !== null && !(at < to)) continue;
            bump(counts, row.creator[i]);
          }
        }
        const expected = [...counts]
          .map(([id, n]) => ({ creator_username: creators.values[id], clicks: n }))
          .sort((a, b) => compareBytes(a.creator_username, b.creator_username));
        const actual = [...res.rows].sort((a, b) => compareBytes(a.creator_username, b.creator_username));
        checks++;
        const problems = differences(expected, actual);
        if (problems.length) fail(`click_counts_per_creator | ${setName} | ${windowName} | human=${humanOnly}`, problems);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// linkto_referrer_host against the URL class
// ---------------------------------------------------------------------------

{
  const stored = (await admin.query(`SELECT DISTINCT referrer FROM link_clicks WHERE referrer IS NOT NULL`)).rows.map((r) => r.referrer);
  const exotic = [
    "https:example.com", "https:/example.com/x", "http:\\\\example.com\\x", "https://exa mple.com/",
    "https://münchen.de/", "https://EXAMPLE.com./", "https://example.com:99999/", "//example.com/x",
    "HTTPS://user@Example.COM", "https://%65xample.com/", "ws://www.socket.example/", "file:///etc/hosts",
    "https://1.2.3.4:8/", "https://0x7f.1/", "android-app://WWW.Example.app/", "https://a.b\tc.com/",
  ];
  const ask = async (list) =>
    (await admin.query(`SELECT r, linkto_referrer_host(r) AS host FROM unnest($1::text[]) AS r`, [list])).rows;
  let differing = 0;
  for (const { r, host } of await ask(stored)) {
    if (host !== referrerHost(r)) {
      differing++;
      if (differing <= 5) console.log(`  stored referrer ${JSON.stringify(r)}: SQL ${JSON.stringify(host)}, URL class ${JSON.stringify(referrerHost(r))}`);
    }
  }
  checks++;
  if (differing) fail("linkto_referrer_host on stored referrers", [`${differing} of ${stored.length} differ from the URL class`]);
  console.log(`linkto_referrer_host: ${stored.length} distinct stored referrers, ${differing} differ from the URL class`);
  const odd = (await ask(exotic)).filter(({ r, host }) => host !== referrerHost(r));
  console.log(`  malformed / exotic inputs no browser sends as Referer: ${odd.length} of ${exotic.length} differ (not counted as mismatches):`);
  for (const { r, host } of odd) console.log(`    ${JSON.stringify(r)}: SQL ${JSON.stringify(host)}, URL class ${JSON.stringify(referrerHost(r))}`);
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const describe = (list) => {
  if (list.length === 0) return "none";
  const sorted = [...list].sort((a, b) => a.ms - b.ms);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))].ms.toFixed(0);
  const slowest = sorted[sorted.length - 1];
  return `${list.length} calls, median ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${slowest.ms.toFixed(0)} ms (${slowest.name})`;
};
console.log();
console.log(`checks: ${checks}`);
console.log(`click_report sources: ${sources.rollup} rollup, ${sources.raw} raw`);
console.log(`approximate unique-visitor counts: ${approx.count}, worst error ${(approx.worst * 100).toFixed(2)}% (limit 3%)`);
console.log(`click_report as authenticated, unfiltered: ${describe(timings.unfiltered)}`);
console.log(`click_report as authenticated, filtered:   ${describe(timings.filtered)}`);
console.log(`MISMATCHES: ${mismatches}`);
for (const failure of failures) console.log(`  ${failure}`);
await user.end();
await admin.end();
process.exit(mismatches === 0 ? 0 : 1);
