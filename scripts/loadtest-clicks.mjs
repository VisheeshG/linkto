#!/usr/bin/env node
// Load test for the click redirect. Dependency-free, Node 22.
//
//   npm run loadtest -- --url http://127.0.0.1:3000/acme/summer-shred/yt-shred \
//     --stage 1000/min:5m --stage 6000/min:3m --stage 20000/min:1m \
//     --verify-db postgres://postgres:postgres@127.0.0.1:54322/postgres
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
//   --verify-db <postgres url>  after the run, wait for background recording
//                             to drain, then check that the rows stored for the
//                             run equal the number of 307 responses and, when
//                             the table link_click_stats exists, that its
//                             totals for the run's creators match the raw rows.
//                             Needs the "pg" module to be resolvable; without
//                             it the check falls back to --verify.
//   --verify                  the same check through the Supabase REST API,
//                             using NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL)
//                             and SUPABASE_SERVICE_ROLE_KEY from the
//                             environment or ./.env.local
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

/** Columns a link_click_stats table might keep its click total in. */
const STATS_COUNT_COLUMNS = ["total_clicks", "clicks", "click_count", "total", "count"];
const escapeLike = (text) => text.replace(/[\\%_]/g, "\\$&");

function sumStats(rows) {
  if (rows.length === 0) return { total: 0, column: null };
  const column = STATS_COUNT_COLUMNS.find((name) => name in rows[0]);
  if (!column) return null;
  return { total: rows.reduce((sum, row) => sum + Number(row[column] ?? 0), 0), column };
}

async function pgVerifier(url) {
  let pg;
  try {
    const require = createRequire(`${process.cwd()}/`);
    pg = await import(require.resolve("pg"));
  } catch {
    return null;
  }
  const Client = pg.Client ?? pg.default?.Client;
  const client = new Client({ connectionString: url });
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
    async statsTotal(prefix) {
      const exists = await client.query("select to_regclass('public.link_click_stats') as t");
      if (!exists.rows[0].t) return { exists: false };
      const { rows } = await client.query(
        "select * from link_click_stats where creator_username like $1",
        [`${escapeLike(prefix)}%`]
      );
      return { exists: true, sum: sumStats(rows) };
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
  const like = (prefix) => encodeURIComponent(`like.${escapeLike(prefix)}*`);
  return {
    name: "supabase rest",
    async countRows(prefix) {
      const response = await fetch(
        `${base}/rest/v1/link_clicks?select=id&creator_username=${like(prefix)}`,
        { method: "HEAD", headers: { ...headers, prefer: "count=exact" } }
      );
      if (!response.ok) throw new Error(`counting link_clicks failed: HTTP ${response.status}`);
      const total = Number((response.headers.get("content-range") ?? "").split("/")[1]);
      if (!Number.isFinite(total)) throw new Error("counting link_clicks failed: no content-range");
      return { rows: total, distinctClickIds: null };
    },
    async statsTotal(prefix) {
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const response = await fetch(
          `${base}/rest/v1/link_click_stats?select=*&creator_username=${like(prefix)}`,
          { headers: { ...headers, range: `${from}-${from + 999}` } }
        );
        if (response.status === 404) return { exists: false };
        if (!response.ok) {
          const body = await response.text();
          if (/PGRST205|42P01/.test(body)) return { exists: false };
          throw new Error(`reading link_click_stats failed: HTTP ${response.status} ${body.slice(0, 200)}`);
        }
        const page = await response.json();
        rows.push(...page);
        if (page.length < 1000) break;
      }
      return { exists: true, sum: sumStats(rows) };
    },
    close: async () => {},
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function verify(options, prefix, expected) {
  let verifier = null;
  if (options.verifyDb) {
    verifier = await pgVerifier(options.verifyDb);
    if (!verifier) console.error('the "pg" module cannot be resolved: verifying through the Supabase REST API instead');
  }
  verifier ??= restVerifier();

  try {
    // Recording happens after each response is sent: wait until the count
    // reaches the number of 307s, or stops moving, or the time is up.
    const deadline = Date.now() + options.drainTimeout;
    let counted = await verifier.countRows(prefix);
    let lastChange = Date.now();
    while (counted.rows < expected && Date.now() < deadline) {
      await sleep(1000);
      const again = await verifier.countRows(prefix);
      if (again.rows !== counted.rows) lastChange = Date.now();
      counted = again;
    }
    // A late duplicate would arrive after the count first matched.
    if (counted.rows === expected) {
      await sleep(Math.min(2000, Math.max(0, deadline - Date.now())));
      counted = await verifier.countRows(prefix);
    }

    const result = {
      via: verifier.name,
      expectedRows: expected,
      storedRows: counted.rows,
      missing: Math.max(0, expected - counted.rows),
      extra: Math.max(0, counted.rows - expected),
      distinctClickIds: counted.distinctClickIds,
      quietForMs: Date.now() - lastChange,
      stats: "link_click_stats does not exist: not checked",
      ok: counted.rows === expected,
    };
    if (counted.distinctClickIds !== null && counted.distinctClickIds !== counted.rows) {
      result.ok = false;
    }

    const stats = await verifier.statsTotal(prefix);
    if (stats.exists) {
      if (!stats.sum) {
        result.stats = `link_click_stats has none of the columns ${STATS_COUNT_COLUMNS.join(", ")}: not checked`;
      } else {
        result.statsTotal = stats.sum.total;
        result.stats =
          stats.sum.total === counted.rows
            ? `link_click_stats matches the raw rows (${stats.sum.total})`
            : `link_click_stats says ${stats.sum.total}, link_clicks has ${counted.rows}`;
        if (stats.sum.total !== counted.rows) result.ok = false;
      }
    }
    return result;
  } finally {
    await verifier.close();
  }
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
        (v.extra ? `, ${v.extra} EXTRA (double counted)` : "") +
        (v.distinctClickIds !== null ? `, ${v.distinctClickIds} distinct click ids` : "")
    );
    console.log(`verify: ${v.stats}`);
    console.log(v.ok ? "verify: OK" : "verify: FAILED");
  }
}

const options = parseArgs(process.argv.slice(2));
const run = await runStages(options);
const report = {
  runId: options.runId,
  creatorPrefix: run.prefix,
  creators: options.creators,
  stages: run.stages,
  verification: null,
};
if (options.verifyDb || options.verify) {
  const expected = run.stages.reduce((sum, stage) => sum + stage.redirects307, 0);
  try {
    report.verification = await verify(options, run.prefix, expected);
  } catch (error) {
    report.verification = {
      via: "none",
      expectedRows: expected,
      storedRows: null,
      missing: 0,
      extra: 0,
      distinctClickIds: null,
      stats: `could not verify: ${error instanceof Error ? error.message : error}`,
      ok: false,
    };
  }
}
printReport(report);
if (options.json) console.log(JSON.stringify(report));
process.exit(report.verification && !report.verification.ok ? 1 : 0);
