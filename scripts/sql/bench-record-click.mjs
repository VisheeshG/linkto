// bench-record-click.mjs -- the database's own ceiling for click writes: N sessions call
// record_click() as fast as they can (closed loop) on ONE link and ONE creator, so every
// call updates the same few link_click_stats rows (the hot-row case of a viral link).
//
//   DEVSTACK=<dev stack dir> PGDATABASE=<database> node scripts/sql/bench-record-click.mjs \
//     [--link <uuid>] [--seconds 15] [--concurrency 1,4,16,32,64] [--synchronous-commit on|off]
//
// Reports calls per second and latency per concurrency level. Rows it writes have creator
// "bench-<run>" and can be removed with
//   delete from link_clicks where creator_username like 'bench-%';
// --synchronous-commit off only changes these benchmark sessions (SET, not the server).
// Never run it against a database other people are using.
import { randomBytes, randomUUID } from "node:crypto";
import { Client, connection, requireDatabase } from "./pg.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
requireDatabase();
const link = opt("link", "00000000-0000-4000-8000-0000000d9901");
const seconds = Number(opt("seconds", "15"));
const levels = opt("concurrency", "1,4,16,32,64").split(",").map(Number);
const syncCommit = opt("synchronous-commit", "on");
const run = randomBytes(3).toString("hex");

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] ?? 0;

console.log(`record_click on link ${link}, one creator, synchronous_commit=${syncCommit}, ${seconds} s per level`);
console.log("sessions  calls/s  p50 ms  p95 ms  p99 ms  max ms  errors");
for (const n of levels) {
  const clients = [];
  for (let i = 0; i < n; i++) {
    const client = new Client({ ...connection, application_name: "bench-record-click" });
    await client.connect();
    await client.query(`set synchronous_commit = ${syncCommit === "off" ? "off" : "on"}`);
    clients.push(client);
  }
  const latencies = [];
  let errors = 0;
  const end = performance.now() + seconds * 1000;
  await Promise.all(
    clients.map(async (client, i) => {
      let k = 0;
      while (performance.now() < end) {
        const payload = {
          link_id: link,
          creator_username: `bench-${run}`,
          visitor_hash: `${run}-${i}-${k++ % 50}`,
          traffic_type: "human",
          device_type: "mobile",
          browser: "Chrome",
          os: "Android",
          country: "India",
          referrer: "https://www.instagram.com/",
          click_id: randomUUID(),
        };
        const t = performance.now();
        try {
          await client.query("select record_click($1::jsonb)", [JSON.stringify(payload)]);
          latencies.push(performance.now() - t);
        } catch {
          errors += 1;
        }
      }
    })
  );
  await Promise.all(clients.map((c) => c.end()));
  latencies.sort((a, b) => a - b);
  const f = (v) => v.toFixed(1).padStart(6);
  console.log(
    `${String(n).padStart(8)}  ${String(Math.round(latencies.length / seconds)).padStart(7)}  ${f(pct(latencies, 0.5))}  ${f(pct(latencies, 0.95))}  ${f(pct(latencies, 0.99))}  ${f(latencies.at(-1) ?? 0)}  ${errors}`
  );
}
