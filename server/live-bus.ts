/**
 * server/live-bus.ts
 *
 * Near-instant live updates for Train With. Every server instance LISTENs
 * on one Postgres channel; publishing NOTIFYs it, so an event raised on one
 * instance reaches fans connected (Server-Sent Events) to any instance. If
 * the listener can't connect, events are delivered to this instance only.
 */
import { EventEmitter } from "events";
import pg from "pg";
import { pool } from "./db";

const CHANNEL = "aithos_live";
const bus = new EventEmitter();
bus.setMaxListeners(0);
let listening = false;
let starting: Promise<void> | null = null;

export type LiveEventKind = "start" | "end" | "set" | "join" | "update";
export interface LiveEvent { creatorId: number; kind: LiveEventKind; at: number }

async function ensureListener(): Promise<void> {
  if (listening || starting) return starting ?? undefined;
  starting = (async () => {
    try {
      const client = new pg.Client({ connectionString: process.env.DATABASE_URL, options: "-c TimeZone=UTC" } as any);
      if (process.env.CLOUD_SQL_INSTANCE_CONNECTION_NAME) {
        // Same socket the pool uses on Cloud Run.
        const cfg = (pool as any).options;
        Object.assign((client as any).connectionParameters, { host: cfg.host, user: cfg.user, password: cfg.password, database: cfg.database });
      }
      client.on("notification", (msg) => {
        try { const e = JSON.parse(msg.payload ?? "{}") as LiveEvent; bus.emit(`c:${e.creatorId}`, e); } catch { /* ignore */ }
      });
      client.on("error", () => { listening = false; starting = null; });
      client.on("end", () => { listening = false; starting = null; });
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
      listening = true;
    } catch (e) {
      console.error("[live-bus] listener unavailable, using in-process events:", (e as Error).message);
      listening = false;
    } finally {
      starting = null;
    }
  })();
  return starting;
}

export async function publishLive(creatorId: number, kind: LiveEventKind): Promise<void> {
  const e: LiveEvent = { creatorId, kind, at: Date.now() };
  await ensureListener();
  if (listening) {
    try { await pool.query("SELECT pg_notify($1, $2)", [CHANNEL, JSON.stringify(e)]); return; } catch { /* fall through */ }
  }
  bus.emit(`c:${creatorId}`, e);
}

export function subscribeLive(creatorId: number, fn: (e: LiveEvent) => void): () => void {
  void ensureListener();
  const key = `c:${creatorId}`;
  bus.on(key, fn);
  return () => bus.off(key, fn);
}
