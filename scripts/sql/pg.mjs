// pg.mjs -- shared by the verify-*.mjs scripts: loads the "pg" package from the dev stack
// (the app itself has no direct Postgres dependency) and builds connection settings from the
// usual PG* environment variables.
//
//   DEVSTACK=/path/to/devstack   directory whose node_modules contains "pg" (required)
//   PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGDATABASE=<database>
import { createRequire } from "node:module";
import path from "node:path";

const devstack = process.env.DEVSTACK;
if (!devstack) {
  console.error("Set DEVSTACK to the dev stack directory (its node_modules provides pg).");
  process.exit(2);
}
const load = createRequire(path.join(path.resolve(devstack), "package.json"));
const pg = load("pg");

// Counts, epochs and sums fit in a double; read them as numbers.
pg.types.setTypeParser(20, (v) => Number(v)); // int8
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric

export const connection = {
  host: process.env.PGHOST ?? "127.0.0.1",
  port: Number(process.env.PGPORT ?? 54322),
  user: process.env.PGUSER ?? "postgres",
  password: process.env.PGPASSWORD,
  database: process.env.PGDATABASE,
};

export function requireDatabase() {
  if (!connection.database) {
    console.error("Set PGDATABASE to the database to check.");
    process.exit(2);
  }
  return connection.database;
}

export const { Client, Pool } = pg;
