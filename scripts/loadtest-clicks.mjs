#!/usr/bin/env node
// Load test for the click redirect. Dependency-free, Node 22.
//
//   npm run loadtest -- --url http://127.0.0.1:3000/acme/summer-shred/yt-shred \
//     --stage 1000/min:5m --stage 6000/min:3m --stage 20000/min:1m \
//     --verify-db postgres://postgres@127.0.0.1:54322/linkto
//
// --verify-db needs the "pg" package, which the app does not depend on: run
// it from a checkout that has it, or point NODE_PATH at a node_modules that
// does (e.g. NODE_PATH=<dev stack>/node_modules). docs/scaling.md has the
// full procedure.
//
// --url is a tracking link WITHOUT the creator: <origin>/<brand>/<project>/<code>
// (or the legacy <origin>/<project>/<code>). Each request appends
// /<creator>[/<submission>].
//
// What it does
// - Open loop: every request has a send time fixed by the clock and the
//   target rate, whether or not earlier requests have returned, and latency
//   is measured from that scheduled time. A slow server therefore shows up as
//   latency and as open sockets instead of quietly lowering the request rate
//   (no coordinated omission).
// - Never follows redirects: the 307 is the answer being measured.
// - Sends browser-like headers (a mix of user agents, accept-language) and an
//   x-forwarded-for drawn from a pool of visitors, some of whom come back.
// - Spreads requests over N creators, with a configurable share on one "star"
//   creator. Every creator name starts with a prefix unique to the run, which
//   is how --verify finds the run's rows again.
// - Keeps at most --max-sockets requests open. A request whose send time
//   arrives while the cap is reached is NOT sent; it is counted as "not sent
//   on time" for its stage.
//
// Options
//   --url <link url>          required
//   --stage <rate>/<unit>:<duration>   repeatable; unit s|sec|min|m|h, duration
//                             like 30s, 5m, 1h. Default: 300/min:30s
//   --creators <n>            creators to spread over (default 50)
//   --star-share <0..1>       share of requests on the first creator (default 0.3)
//   --submission <segment>    appended after the creator, e.g. sub1 (default none)
//   --visitors <n>            size of the visitor IP pool (default 5000)
//   --repeat-share <0..1>     share of requests from 5% of the pool (default 0.2)
//   --ip-pool private|public  private (default): 10.x addresses, which the app
//                             never sends to a geolocation provider. public:
//                             routable-looking addresses; only use it with
//                             IP_API_URL pointing at a test double, or the real
//                             provider gets every lookup.
//   --max-sockets <n>         cap on concurrently open requests (default 500)
//   --timeout <ms>            per request (default 10000)
//   --run-id <id>             letters/digits; default is random
//   --verify-db <postgres url>  watch the database during the run (connections,
//                             statements running, lock waits; sampled every
//                             200 ms), then wait for background recording to
//                             drain and check, in one snapshot:
//                             - rows stored for the run >= number of 307s
//                               (nothing lost) and <= requests sent, one row
//                               per click id (nothing doubled). A request that
//                               timed out on the client may still be stored;
//                               it is reported separately;
//                             - link_click_stats (when it exists): the run's
//                               creators per traffic type = raw rows, and for
//                               every link the run touched, every dimension
//                               adds up to that link's raw rows.
//                             Without the "pg" module it falls back to --verify.
//   --verify                  a smaller check through the Supabase REST API
//                             (row count, rollup totals; no snapshot, no
//                             watch), using NEXT_PUBLIC_SUPABASE_URL (or
//                             SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY from
//                             the environment or ./.env.local
//   --drain-timeout <ms>      how long to wait for the rows (default 60000)
//   --json                    print the report as JSON on the last line
//
// Exit code: 0, or 1 when verification fails, 2 on a usage error.
//
// The rows of a run stay in link_clicks; remove them with
//   delete from link_clicks where creator_username like 'lt<run id>-%';

import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 13; Redmi Note 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 355.0.0.31.102",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
];
const LANGUAGES = [
  "en-IN,en;q=0.9,hi;q=0.8",
  "en-US,en;q=0.9",
  "hi-IN,hi;q=0.9,en;q=0.8",
  "en-GB,en;q=0.9",
  "ta-IN,ta;q=0.9,en;q=0.8",
];
const REFERRERS = [
  null,
  null,
  "https://www.youtube.com/",
  "https://www.instagram.com/",
  "https://t.co/",
];

function usage(message) {
  console.error(`loadtest-clicks: ${message}\nSee the top of scripts/loadtest-clicks.mjs for usage.`);
  process.exit(2);
}

function parseDuration(text) {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(text);
  if (!match) usage(`bad duration "${text}" (use 30s, 5m, 1h)`);
  return Number(match[1]) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[match[2]];
}

function parseStage(text) {
  const match = /^(\d+(?:\.\d+)?)\/(s|sec|m|min|h)(?::(.+))$/.exec(text);
  if (!match) usage(`bad stage "${text}" (use e.g. 1000/min:5m)`);
  const unitMs = { s: 1000, sec: 1000, m: 60_000, min: 60_000, h: 3_600_000 }[match[2]];
  const perMs = Number(match[1]) / unitMs;
  if (!(perMs > 0)) usage(`stage "${text}" has no rate`);
  return { label: text, perMs, durationMs: parseDuration(match[3]) };
}

function parseArgs(argv) {
  const options = {
    url: null,
    stages: [],
    creators: 50,
    starShare: 0.3,
    submission: null,
    visitors: 5000,
    repeatShare: 0.2,
    ipPool: "private",
    maxSockets: 500,
    timeout: 10_000,
    runId: randomBytes(4).toString("hex"),
    verifyDb: null,
    verify: false,
    drainTimeout: 60_000,
    json: false,
  };
  const number = (name, value, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) usage(`${name} must be between ${min} and ${max}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) usage(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === "--url") options.url = value();
    else if (arg === "--stage") options.stages.push(parseStage(value()));
    else if (arg === "--creators") options.creators = number(arg, value(), 1, 1_000_000);
    else if (arg === "--star-share") options.starShare = number(arg, value(), 0, 1);
    else if (arg === "--submission") options.submission = value();
    else if (arg === "--visitors") options.visitors = number(arg, value(), 1, 10_000_000);
    else if (arg === "--repeat-share") options.repeatShare = number(arg, value(), 0, 1);
    else if (arg === "--ip-pool") options.ipPool = value();
    else if (arg === "--max-sockets") options.maxSockets = number(arg, value(), 1, 60_000);
    else if (arg === "--timeout") options.timeout = number(arg, value(), 1, 600_000);
    else if (arg === "--run-id") options.runId = value();
    else if (arg === "--verify-db") options.verifyDb = value();
    else if (arg === "--verify") options.verify = true;
    else if (arg === "--drain-timeout") options.drainTimeout = number(arg, value(), 0, 3_600_000);
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") usage("usage");
    else usage(`unknown option ${arg}`);
  }
  if (!options.url) usage("--url is required");
  if (!/^[a-z0-9]{1,24}$/i.test(options.runId)) usage("--run-id must be 1 to 24 letters or digits");
  if (!["private", "public"].includes(options.ipPool)) usage("--ip-pool must be private or public");
  if (options.stages.length === 0) options.stages.push(parseStage("300/min:30s"));
  return options;
}

/** Visitor n of the pool as an IPv4 address. */
function visitorIp(n, pool) {
  const a = (n >> 16) & 0xff;
  const b = (n >> 8) & 0xff;
  const c = n & 0xff;
  // private: 10.0.0.0/8. public: spread over 11.x .. 99.x style addresses.
  return pool === "private" ? `10.${a}.${b}.${c || 1}` : `${11 + (a % 80)}.${b}.${c}.${(n % 253) + 1}`;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

const round = (n) => (n === null ? null : Math.round(n * 10) / 10);

function newStageStats(stage) {
  return {
    stage: stage.label,
    scheduled: 0,
    sent: 0,
    notSentOnTime: 0,
    redirects307: 0,
    otherStatuses: {},
    errors: {},
    latencies: [],
    maxOpen: 0,
    startedAt: 0,
    endedAt: 0,
  };
}

async function runStages(options) {
  const target = new URL(options.url);
  const basePath = target.pathname.replace(/\/+$/, "");
  const transport = target.protocol === "https:" ? https : http;
  const agent = new transport.Agent({ keepAlive: true, maxSockets: options.maxSockets });
  const prefix = `lt${options.runId}-`;
  const repeatPool = Math.max(1, Math.floor(options.visitors * 0.05));
  let open = 0;

  const send = (stats, scheduledAt) => {
    const creatorIndex =
      Math.random() < options.starShare ? 0 : Math.floor(Math.random() * options.creators);
    const visitor =
      Math.random() < options.repeatShare
        ? Math.floor(Math.random() * repeatPool)
        : Math.floor(Math.random() * options.visitors);
    // A visitor keeps one browser.
    const headers = {
      "user-agent": USER_AGENTS[visitor % USER_AGENTS.length],
      "accept-language": LANGUAGES[visitor % LANGUAGES.length],
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "accept-encoding": "gzip, deflate, br",
      "upgrade-insecure-requests": "1",
      "x-forwarded-for": visitorIp(visitor, options.ipPool),
    };
    const referrer = REFERRERS[Math.floor(Math.random() * REFERRERS.length)];
    if (referrer) headers.referer = referrer;

    const path = `${basePath}/${prefix}c${creatorIndex}${options.submission ? `/${options.submission}` : ""}`;

    return new Promise((resolve) => {
      open += 1;
      stats.sent += 1;
      if (open > stats.maxOpen) stats.maxOpen = open;
      let finished = false;
      const finish = (record) => {
        if (finished) return;
        finished = true;
        open -= 1;
        record();
        resolve();
      };
      const request = transport.request(
        {
          agent,
          method: "GET",
          hostname: target.hostname,
          port: target.port || (target.protocol === "https:" ? 443 : 80),
          path,
          headers,
          timeout: options.timeout,
        },
        (response) => {
          response.resume();
          response.on("end", () =>
            finish(() => {
              stats.latencies.push(performance.now() - scheduledAt);
              if (response.statusCode === 307) stats.redirects307 += 1;
              else stats.otherStatuses[response.statusCode] = (stats.otherStatuses[response.statusCode] ?? 0) + 1;
            })
          );
          response.on("error", (error) =>
            finish(() => {
              stats.errors[error.code ?? error.message] = (stats.errors[error.code ?? error.message] ?? 0) + 1;
            })
          );
        }
      );
      request.on("timeout", () => request.destroy(Object.assign(new Error("timeout"), { code: "TIMEOUT" })));
      request.on("error", (error) =>
        finish(() => {
          const key = error.code ?? error.message;
          stats.errors[key] = (stats.errors[key] ?? 0) + 1;
        })
      );
      request.end();
    });
  };

  const results = [];
  const outstanding = new Set();

  for (const stage of options.stages) {
    const stats = newStageStats(stage);
    results.push(stats);
    const total = Math.max(1, Math.round(stage.perMs * stage.durationMs));
    const start = performance.now();
    stats.startedAt = start;
    console.error(`stage ${stage.label}: ${total} requests`);

    await new Promise((stageDone) => {
      let next = 0;
      const tick = () => {
        const now = performance.now();
        // Everything whose send time has come, however late the timer fired.
        while (next < total && start + next / stage.perMs <= now) {
          const scheduledAt = start + next / stage.perMs;
          next += 1;
          stats.scheduled += 1;
          if (open >= options.maxSockets) {
            stats.notSentOnTime += 1;
            continue;
          }
          const pending = send(stats, scheduledAt);
          outstanding.add(pending);
          pending.then(() => outstanding.delete(pending));
        }
        if (next >= total) {
          // The stage lasts its full duration even when the last send is early.
          setTimeout(stageDone, Math.max(0, start + stage.durationMs - performance.now()));
          return;
        }
        const untilNext = start + next / stage.perMs - performance.now();
        if (untilNext > 1.5) setTimeout(tick, untilNext - 1);
        else setImmediate(tick);
      };
      tick();
    });
    stats.endedAt = performance.now();
  }

  // Answers still on their way belong to the stage that sent them.
  await Promise.all(outstanding);
  agent.destroy();

  return {
    prefix,
    stages: results.map((stats) => {
      const sorted = stats.latencies.sort((a, b) => a - b);
      const seconds = (stats.endedAt - stats.startedAt) / 1000;
      const errors = Object.values(stats.errors).reduce((sum, n) => sum + n, 0);
      const other = Object.values(stats.otherStatuses).reduce((sum, n) => sum + n, 0);
      return {
        stage: stats.stage,
        scheduled: stats.scheduled,
        sent: stats.sent,
        notSentOnTime: stats.notSentOnTime,
        redirects307: stats.redirects307,
        otherStatuses: other,
        otherStatusBreakdown: stats.otherStatuses,
        errors,
        errorBreakdown: stats.errors,
        achievedPerMinute: round((stats.sent / seconds) * 60),
        maxOpenSockets: stats.maxOpen,
        latencyMs: {
          p50: round(percentile(sorted, 50)),
          p95: round(percentile(sorted, 95)),
          p99: round(percentile(sorted, 99)),
          max: round(sorted.length ? sorted[sorted.length - 1] : null),
        },
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

const escapeLike = (text) => text.replace(/[\\%_]/g, "\\$&");

/**
 * The "pg" module, resolved from this checkout or from NODE_PATH (the app
 * itself does not depend on it), or null.
 */
function loadPg() {
  try {
    return createRequire(`${process.cwd()}/`)("pg");
  } catch {
    return null;
  }
}

/**
 * link_click_stats dimensions: every click is counted once in each ('reason'
 * only when not human; 'combo' -- with 'combo_overflow' -- only once that
 * migration is applied).
 */
const ROLLUP_DIMS = ["all", "total", "creator", "place", "client", "referrer", "submission", "reason"];

async function pgVerifier(pg, url) {
  const client = new pg.Client({ connectionString: url, application_name: "loadtest-verify" });
  await client.connect();
  return {
    name: "postgres",
    async countRows(prefix) {
      const { rows } = await client.query(
        "select count(*)::int as n, count(distinct click_id)::int as ids from link_clicks where creator_username like $1",
        [`${escapeLike(prefix)}%`]
      );
      return { rows: rows[0].n, distinctClickIds: rows[0].ids };
    },
    /**
     * In one snapshot: the rollup rows of the run's creators against the raw
     * rows, per creator and traffic type; and for every link the run touched,
     * each dimension's total against the link's raw rows (all of them, not
     * only this run's).
     */
    async checkRollup(prefix) {
      await client.query("begin isolation level repeatable read read only");
      try {
        const exists = await client.query("select to_regclass('public.link_click_stats') is not null as t");
        if (!exists.rows[0].t) return { exists: false };
        const like = `${escapeLike(prefix)}%`;
        const combos = await client.query(
          `select exists (
             select 1 from linkto_click_dims(now(), 'human', null, null, null, null, null, null, null, null, null, null)
             where dim like 'combo%') as t`
        );
        const dims = combos.rows[0].t ? [...ROLLUP_DIMS, "combo"] : ROLLUP_DIMS;
        const creators = await client.query(
          `with raw as (
             select creator_username as value, traffic_type, count(*)::int as n
             from link_clicks where creator_username like $1 and clicked_at is not null group by 1, 2
           ), rolled as (
             select value, traffic_type, sum(clicks)::int as n
             from link_click_stats where dim = 'creator' and value like $1 group by 1, 2
           )
           select coalesce(sum(rolled.n), 0)::int as rolled,
                  coalesce(sum(raw.n), 0)::int as raw,
                  count(*) filter (where raw.n is distinct from rolled.n)::int as mismatches
           from raw full join rolled using (value, traffic_type)`,
          [like]
        );
        const links = await client.query(
          `with l as (
             select distinct link_id from link_clicks where creator_username like $1
           ), raw as (
             select c.link_id, c.traffic_type, count(*)::int as n_all,
                    count(*) filter (where c.clicked_at is not null)::int as n_dated
             from link_clicks c where c.link_id in (select link_id from l) group by 1, 2
           ), expected as (
             select r.link_id, d.dim, r.traffic_type,
                    case when d.dim = 'all' then r.n_all else r.n_dated end as n
             from raw r cross join unnest($2::text[]) as d(dim)
             where d.dim <> 'reason' or r.traffic_type <> 'human'
           ), got as (
             select s.link_id, case when s.dim like 'combo%' then 'combo' else s.dim end as dim,
                    s.traffic_type, sum(s.clicks)::int as n
             from link_click_stats s where s.link_id in (select link_id from l) group by 1, 2, 3
           )
           select (select count(*)::int from l) as links,
                  (select coalesce(sum(n_all), 0)::int from raw) as raw_clicks,
                  (select coalesce(sum(n), 0)::int from got where dim = 'all') as rolled_clicks,
                  (select count(*)::int from expected e full join got g using (link_id, dim, traffic_type)
                   where e.n is distinct from g.n) as mismatches`,
          [like, dims]
        );
        const c = creators.rows[0];
        const k = links.rows[0];
        return {
          exists: true,
          ok: c.mismatches === 0 && k.mismatches === 0,
          text:
            `run creators: rollup ${c.rolled} = raw ${c.raw}` +
            (c.mismatches ? ` (${c.mismatches} creator/traffic-type rows DIFFER)` : " per creator and traffic type") +
            `; ${k.links} link(s): rollup ${k.rolled_clicks} = raw ${k.raw_clicks}` +
            (k.mismatches ? ` (${k.mismatches} link/dimension/traffic-type sums DIFFER)` : " in every dimension"),
        };
      } finally {
        await client.query("commit");
      }
    },
    close: () => client.end(),
  };
}

function readEnvFile(path) {
  try {
    const values = {};
    for (const line of readFileSync(path, "utf8").split("\n")) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
    }
    return values;
  } catch {
    return {};
  }
}

function restVerifier() {
  const file = readEnvFile(".env.local");
  const pick = (name) => process.env[name] || file[name];
  const base = (pick("NEXT_PUBLIC_SUPABASE_URL") || pick("SUPABASE_URL") || "").replace(/\/+$/, "");
  const key = pick("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) {
    throw new Error(
      "verification needs NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in the environment or .env.local"
    );
  }
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  const like = (prefix) => encodeURIComponent(`like.${prefix}*`);
  const count = async (query) => {
    const response = await fetch(`${base}/rest/v1/link_clicks?select=id&${query}`, {
      method: "HEAD",
      headers: { ...headers, prefer: "count=exact" },
    });
    if (!response.ok) throw new Error(`counting link_clicks failed: HTTP ${response.status}`);
    const total = Number((response.headers.get("content-range") ?? "").split("/")[1]);
    if (!Number.isFinite(total)) throw new Error("counting link_clicks failed: no content-range");
    return total;
  };
  /** Sum of link_click_stats.clicks for a filter; null when the table does not exist. */
  const sumStats = async (query) => {
    let total = 0;
    for (let from = 0; ; from += 1000) {
      const response = await fetch(`${base}/rest/v1/link_click_stats?select=clicks&${query}`, {
        headers: { ...headers, range: `${from}-${from + 999}` },
      });
      if (!response.ok) {
        const body = await response.text();
        if (response.status === 404 || /PGRST205|42P01/.test(body)) return null;
        throw new Error(`reading link_click_stats failed: HTTP ${response.status} ${body.slice(0, 200)}`);
      }
      const page = await response.json();
      total += page.reduce((sum, row) => sum + Number(row.clicks), 0);
      if (page.length < 1000) return total;
    }
  };
  return {
    name: "supabase rest",
    async countRows(prefix) {
      return { rows: await count(`creator_username=${like(prefix)}`), distinctClickIds: null };
    },
    async checkRollup(prefix) {
      const rolled = await sumStats(`dim=eq.creator&value=${like(prefix)}`);
      if (rolled === null) return { exists: false };
      const raw = await count(`creator_username=${like(prefix)}`);
      const response = await fetch(
        `${base}/rest/v1/link_clicks?select=link_id&creator_username=${like(prefix)}&limit=1`,
        { headers }
      );
      const [first] = response.ok ? await response.json() : [];
      let linkText = "";
      let linkOk = true;
      if (first?.link_id) {
        const linkRaw = await count(`link_id=eq.${first.link_id}`);
        const linkRolled = await sumStats(`dim=eq.all&link_id=eq.${first.link_id}`);
        linkOk = linkRaw === linkRolled;
        linkText = `; link total: rollup ${linkRolled} ${linkOk ? "=" : "DIFFERS from"} raw ${linkRaw}`;
      }
      return {
        exists: true,
        ok: rolled === raw && linkOk,
        text: `run creators: rollup ${rolled} ${rolled === raw ? "=" : "DIFFERS from"} raw ${raw}${linkText} (REST: totals only, not one snapshot)`,
      };
    },
    close: async () => {},
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * expected = 307 responses; sent = requests sent. A request that timed out or
 * lost its connection on the client side may still have been recorded by the
 * server, so between expected and sent rows is correct; more than sent, or
 * fewer distinct click ids than rows, is double counting.
 */
async function verify(verifier, options, prefix, expected, sent) {
  // Recording happens after each response is sent: wait until the count
  // reaches the number of 307s, or the time is up.
  const started = Date.now();
  const deadline = started + options.drainTimeout;
  let counted = await verifier.countRows(prefix);
  while (counted.rows < expected && Date.now() < deadline) {
    await sleep(500);
    counted = await verifier.countRows(prefix);
  }
  const drainedAfterMs = Date.now() - started;
  // A late duplicate (or a click whose response timed out) would arrive
  // after the count first matched.
  if (counted.rows >= expected) {
    await sleep(Math.min(2000, Math.max(0, deadline - Date.now())));
    counted = await verifier.countRows(prefix);
  }

  const result = {
    via: verifier.name,
    expectedRows: expected,
    storedRows: counted.rows,
    sentRequests: sent,
    missing: Math.max(0, expected - counted.rows),
    unansweredButStored: Math.max(0, Math.min(counted.rows, sent) - expected),
    extra: Math.max(0, counted.rows - sent),
    distinctClickIds: counted.distinctClickIds,
    drainedAfterMs,
    stats: "link_click_stats does not exist: not checked",
    ok: counted.rows >= expected && counted.rows <= sent,
  };
  if (counted.distinctClickIds !== null && counted.distinctClickIds !== counted.rows) {
    result.ok = false;
  }

  const rollup = await verifier.checkRollup(prefix);
  if (rollup.exists) {
    result.stats = rollup.text;
    if (!rollup.ok) result.ok = false;
  }
  return result;
}

/**
 * Samples the database every intervalMs while the test runs: connections to
 * it, how many are running a statement, and lock waits (pg_locks.waitstart).
 * A wait shorter than the interval can fall between two samples.
 */
async function startDbWatch(pg, url, intervalMs = 200) {
  const client = new pg.Client({ connectionString: url, application_name: "loadtest-watch" });
  await client.connect();
  const seen = {
    intervalMs,
    samples: 0,
    maxConnections: 0,
    maxActive: 0,
    samplesWithLockWaits: 0,
    maxWaiting: 0,
    longestLockWaitMs: 0,
  };
  let stopped = false;
  const loop = (async () => {
    while (!stopped) {
      try {
        const { rows } = await client.query(
          `with a as (
             select pid, state from pg_stat_activity
             where datname = current_database() and pid <> pg_backend_pid()
           ), w as (
             select l.pid, l.waitstart from pg_locks l join a using (pid) where not l.granted
           )
           select (select count(*) from a)::int as connections,
                  (select count(*) from a where state = 'active')::int as active,
                  (select count(distinct pid) from w)::int as waiting,
                  (select coalesce(max(extract(epoch from clock_timestamp() - waitstart)) * 1000, 0) from w)::float8 as longest`
        );
        const r = rows[0];
        seen.samples += 1;
        seen.maxConnections = Math.max(seen.maxConnections, r.connections);
        seen.maxActive = Math.max(seen.maxActive, r.active);
        if (r.waiting > 0) seen.samplesWithLockWaits += 1;
        seen.maxWaiting = Math.max(seen.maxWaiting, r.waiting);
        seen.longestLockWaitMs = Math.max(seen.longestLockWaitMs, Math.round(r.longest));
      } catch (error) {
        seen.error = error instanceof Error ? error.message : String(error);
        return;
      }
      await sleep(intervalMs);
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
      await client.end();
      return seen;
    },
  };
}

// ---------------------------------------------------------------------------

function printReport(report) {
  const columns = [
    ["stage", (s) => s.stage],
    ["sent", (s) => s.sent],
    ["307", (s) => s.redirects307],
    ["other", (s) => s.otherStatuses],
    ["errors", (s) => s.errors],
    ["late", (s) => s.notSentOnTime],
    ["rate/min", (s) => s.achievedPerMinute],
    ["p50 ms", (s) => s.latencyMs.p50 ?? "-"],
    ["p95 ms", (s) => s.latencyMs.p95 ?? "-"],
    ["p99 ms", (s) => s.latencyMs.p99 ?? "-"],
    ["max ms", (s) => s.latencyMs.max ?? "-"],
    ["sockets", (s) => s.maxOpenSockets],
  ];
  const table = [columns.map(([name]) => name), ...report.stages.map((s) => columns.map(([, get]) => String(get(s))))];
  const widths = columns.map((_, i) => Math.max(...table.map((row) => row[i].length)));
  console.log(`run ${report.runId}: creators ${report.creatorPrefix}c0 .. c${report.creators - 1}`);
  for (const row of table) console.log(row.map((cell, i) => cell.padStart(widths[i])).join("  "));
  for (const s of report.stages) {
    if (s.otherStatuses) console.log(`  ${s.stage} other statuses: ${JSON.stringify(s.otherStatusBreakdown)}`);
    if (s.errors) console.log(`  ${s.stage} errors: ${JSON.stringify(s.errorBreakdown)}`);
  }
  console.log('("late" = not sent because the socket cap was reached at the send time; latency is measured from the scheduled send time)');
  if (report.verification) {
    const v = report.verification;
    console.log(
      `verify (${v.via}): ${v.storedRows} rows stored for ${v.expectedRows} redirects` +
        (v.missing ? `, ${v.missing} MISSING` : "") +
        (v.unansweredButStored
          ? `, plus ${v.unansweredButStored} for requests whose response the client never got (timeout / reset; recorded once, not lost)`
          : "") +
        (v.extra ? `, ${v.extra} EXTRA (more rows than requests sent: double counted)` : "") +
        (v.distinctClickIds !== null ? `, ${v.distinctClickIds} distinct click ids` : "")
    );
    if (v.drainedAfterMs !== undefined) console.log(`verify: all rows were there ${v.drainedAfterMs} ms after the last response`);
    console.log(`verify: ${v.stats}`);
    console.log(v.ok ? "verify: OK" : "verify: FAILED");
  }
  if (report.database) {
    const d = report.database;
    console.log(
      `database (sampled every ${d.intervalMs} ms, ${d.samples} samples): at most ${d.maxConnections} connections, ${d.maxActive} running a statement; ` +
        (d.samplesWithLockWaits
          ? `lock waits in ${d.samplesWithLockWaits} samples (at most ${d.maxWaiting} sessions waiting, longest ${d.longestLockWaitMs} ms)`
          : "no lock waits seen") +
        (d.error ? ` [watch stopped: ${d.error}]` : "")
    );
  }
}

const options = parseArgs(process.argv.slice(2));

let pg = null;
if (options.verifyDb) {
  pg = loadPg();
  if (!pg) {
    console.error(
      'the "pg" module cannot be resolved (install it, or set NODE_PATH to a node_modules that has it): ' +
        "verifying through the Supabase REST API instead, without the database watch"
    );
  }
}
const watch = pg ? await startDbWatch(pg, options.verifyDb) : null;

const run = await runStages(options);
const report = {
  runId: options.runId,
  creatorPrefix: run.prefix,
  creators: options.creators,
  stages: run.stages,
  verification: null,
  database: null,
};
if (options.verifyDb || options.verify) {
  const expected = run.stages.reduce((sum, stage) => sum + stage.redirects307, 0);
  const sent = run.stages.reduce((sum, stage) => sum + stage.sent, 0);
  let verifier = null;
  try {
    verifier = pg ? await pgVerifier(pg, options.verifyDb) : restVerifier();
    report.verification = await verify(verifier, options, run.prefix, expected, sent);
  } catch (error) {
    report.verification = {
      via: verifier?.name ?? "none",
      expectedRows: expected,
      sentRequests: sent,
      storedRows: null,
      missing: 0,
      unansweredButStored: 0,
      extra: 0,
      distinctClickIds: null,
      stats: `could not verify: ${error instanceof Error ? error.message : error}`,
      ok: false,
    };
  } finally {
    await verifier?.close().catch(() => {});
  }
}
// The watch covers the run and the wait for background recording to finish.
if (watch) report.database = await watch.stop();
printReport(report);
if (options.json) console.log(JSON.stringify(report));
process.exit(report.verification && !report.verification.ok ? 1 : 0);
