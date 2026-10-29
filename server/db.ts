/**
 * server/db.ts
 *
 * Database client + connection pool. Wraps Drizzle's neon-serverless adapter and exports the singleton `db` used everywhere else in the server.
 */

import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Cloud SQL via Cloud Run unix socket support (task #439).
//
// When running on Cloud Run with the Cloud SQL Auth Proxy sidecar / built-in
// connection, the platform exposes the instance as a unix socket at
// /cloudsql/<INSTANCE_CONNECTION_NAME>. Setting CLOUD_SQL_INSTANCE_CONNECTION_NAME
// switches the pool to that socket so we don't need an IP-routable connection
// string. The username / password / database still come from DATABASE_URL
// (parsed once below) so local dev keeps working without any extra env vars —
// only the prod Cloud Run revision sets CLOUD_SQL_INSTANCE_CONNECTION_NAME.
// Columns like workout_logs.completed_at are "timestamp without time zone"
// with DEFAULT now(). now() renders in the session time zone, so a database
// whose default zone isn't UTC stored local wall-clock times that the app
// then read as UTC (a 5-hour workout timer in US Central). Pin every
// session to UTC so stored values mean the same thing everywhere.
const UTC_SESSION = "-c TimeZone=UTC";

function buildPool(): pg.Pool {
  const cloudSqlInstance = process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME;
  if (cloudSqlInstance) {
    const url = new URL(process.env.DATABASE_URL!);
    return new Pool({
      host: `/cloudsql/${cloudSqlInstance}`,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.replace(/^\//, ""),
      max: Number.parseInt(process.env.PG_POOL_MAX || "10", 10),
      options: UTC_SESSION,
    });
  }
  return new Pool({ connectionString: process.env.DATABASE_URL, options: UTC_SESSION });
}

export const pool = buildPool();
export const db = drizzle(pool, { schema });
