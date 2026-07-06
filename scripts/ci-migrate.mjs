/**
 * scripts/ci-migrate.mjs
 *
 * Applies committed migration files (migrations/*.sql) to the database,
 * replacing the old `drizzle-kit push --force` CI step. Only SQL that was
 * reviewed in a PR ever runs against prod; drizzle's migrator is
 * non-interactive, so nothing can hang or prompt in CI.
 *
 * Accepts DATABASE_URL in either form:
 *   - host form:    postgresql://USER:PASS@HOST:PORT/DB       (the prod secret)
 *   - socket form:  postgresql://USER:PASS@/DB?host=/cloudsql/INSTANCE
 * Only the credentials and database name are taken from the URL. The host is
 * PGHOST_OVERRIDE when set (CI points it at the Cloud SQL proxy on
 * 127.0.0.1), otherwise the URL's own host.
 *
 * Baseline: the prod DB was built with `drizzle-kit push` before migration
 * files existed. If the DB already has the app schema but no recorded
 * migrations, the first migration (0000_init) is marked applied WITHOUT
 * executing it, and only later migrations run. Fresh/empty databases get
 * every migration from 0000.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

const MIGRATIONS_FOLDER = "migrations";
const SENTINEL_TABLE = "users"; // exists on any previously-deployed DB

function parseDatabaseUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    // Socket form (empty host with credentials) is rejected by WHATWG URL;
    // give it a placeholder host so it parses.
    try {
      url = new URL(raw.replace("@/", "@__socket__/"));
    } catch {
      // Never rethrow the parser's own error: it embeds the raw URL
      // (credentials included) and would print it into CI logs.
      throw new Error("DATABASE_URL is not a parseable postgres URL");
    }
  }
  const database = url.pathname.replace(/^\//, "");
  if (!url.username || !database) {
    throw new Error(
      "DATABASE_URL must be postgresql://USER:PASS@HOST/DB or postgresql://USER:PASS@/DB?host=/cloudsql/INSTANCE",
    );
  }
  return {
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    host: url.hostname === "__socket__" ? "" : url.hostname,
    port: url.port ? Number(url.port) : 5432,
  };
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}
const creds = parseDatabaseUrl(rawUrl);
const host = process.env.PGHOST_OVERRIDE || creds.host;
const port = Number(process.env.PGPORT_OVERRIDE || creds.port);
if (!host) {
  console.error(
    "ERROR: no reachable host (socket-form DATABASE_URL needs PGHOST_OVERRIDE pointing at a TCP proxy)",
  );
  process.exit(1);
}

const journal = JSON.parse(
  fs.readFileSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`, "utf8"),
);
const baselineEntry = journal.entries[0];
const baselineSql = fs.readFileSync(
  `${MIGRATIONS_FOLDER}/${baselineEntry.tag}.sql`,
  "utf8",
);
const baselineHash = crypto.createHash("sha256").update(baselineSql).digest("hex");

const pool = new pg.Pool({
  user: creds.user,
  password: creds.password,
  database: creds.database,
  host,
  port,
  max: 1,
});

try {
  const client = await pool.connect();
  try {
    const { rows: [state] } = await client.query(
      `SELECT
         to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS has_migrations_table,
         to_regclass('public.${SENTINEL_TABLE}') IS NOT NULL AS has_app_schema`,
    );
    const applied = state.has_migrations_table
      ? (await client.query("SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations")).rows[0].n
      : 0;

    if (applied === 0 && state.has_app_schema) {
      console.log(
        `Existing schema with no recorded migrations — baselining ${baselineEntry.tag} without executing it`,
      );
      await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
      await client.query(
        `CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
           id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)`,
      );
      await client.query(
        "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
        [baselineHash, baselineEntry.when],
      );
    }
  } finally {
    client.release();
  }

  const db = drizzle(pool);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  const { rows: [{ n }] } = await pool.query(
    "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations",
  );
  console.log(`Migrations up to date (${n}/${journal.entries.length} recorded)`);
} finally {
  await pool.end();
}
