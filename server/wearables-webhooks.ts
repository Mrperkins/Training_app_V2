/**
 * server/wearables-webhooks.ts
 *
 * Real-time push ingestion for Withings Notify, Strava push subscriptions and
 * Fitbit subscriber API (task #456). The 6-hourly poller in
 * wearables-service.ts still acts as the safety net; this layer cuts
 * latency from "next poll" to seconds for the three providers that publish
 * webhooks.
 *
 * Per task spec the verification model differs by provider:
 *  - Withings: per-user nonce baked into the callback URL path. Withings
 *    sends `userid` in the form-encoded POST body so we cross-check the
 *    nonce against the connection's stored userId.
 *  - Strava: a verify_token round-trip when subscribing. The push
 *    subscription is app-wide (not per-user); incoming events carry
 *    `owner_id` (Strava athlete id) which maps to externalUserId.
 *  - Fitbit: an `X-Fitbit-Subscriber-Id` header on every event POST that
 *    must match the configured FITBIT_SUBSCRIBER_ID.
 */

import crypto from "crypto";
import { storage } from "./storage";
import { WEARABLES_ENABLED } from "@shared/features";
import type { WearableConnection, WearableProvider } from "@shared/schema";

type PushProvider = "withings" | "strava" | "fitbit";

function log(msg: string): void {
  console.log(`[wearables-webhooks] ${msg}`);
}

/**
 * Resolve the publicly-reachable origin for webhook callback URLs. Webhook
 * providers can't hit the request `req.protocol://req.get('host')` value
 * because subscription is created in a separate request flow (no incoming
 * request at the time we register). Falls back to the request origin when
 * env vars are unset, which is fine for local/preview where the user is
 * the one triggering the connect.
 */
export function webhookCallbackBase(reqOrigin?: string | null): string | null {
  return process.env.PUBLIC_APP_URL
    || process.env.APP_URL
    || reqOrigin
    || null;
}

/**
 * Per-user nonce for Withings callback URL. Derived from a server secret +
 * userId so it's stable across restarts (no schema column needed) and a
 * leaked URL can't be reused for another account. SESSION_SECRET is
 * already required for express sessions; we reuse it here.
 */
function withingsNonce(userId: string): string {
  const secret = process.env.SESSION_SECRET || process.env.WITHINGS_CLIENT_SECRET || "volt-webhooks";
  return crypto.createHmac("sha256", secret).update(`withings:${userId}`).digest("hex").slice(0, 24);
}

/**
 * Strava verify_token. App-wide value Strava echoes back during the
 * subscribe handshake; we compare on the incoming GET. Static so a single
 * value covers the one push subscription we hold.
 */
function stravaVerifyToken(): string {
  if (process.env.STRAVA_VERIFY_TOKEN) return process.env.STRAVA_VERIFY_TOKEN;
  const secret = process.env.SESSION_SECRET || process.env.STRAVA_CLIENT_SECRET || "volt-webhooks";
  return crypto.createHmac("sha256", secret).update("strava:verify").digest("hex").slice(0, 24);
}

function callbackUrlFor(provider: PushProvider, base: string, userId?: string): string {
  switch (provider) {
    case "withings":
      if (!userId) throw new Error("withings callback URL requires userId");
      return `${base.replace(/\/$/, "")}/api/wearables/webhooks/withings/${withingsNonce(userId)}`;
    case "strava":
      return `${base.replace(/\/$/, "")}/api/wearables/webhooks/strava`;
    case "fitbit":
      return `${base.replace(/\/$/, "")}/api/wearables/webhooks/fitbit`;
  }
}

// ── Withings Notify ─────────────────────────────────────────────────────────
// Subscribe one row per `appli` (data-type code). 1=weight, 4=BP, 16=activity,
// 44=sleep events, 50=sleep summary. Each is a separate POST to
// /notify?action=subscribe.
const WITHINGS_APPLIS = [1, 4, 16, 44, 50] as const;

async function withingsNotify(
  action: "subscribe" | "revoke" | "list",
  conn: WearableConnection,
  appli: number,
  callbackUrl: string,
): Promise<void> {
  if (!conn.accessToken) return;
  const body = new URLSearchParams({ action, callbackurl: callbackUrl, appli: String(appli) });
  const resp = await fetch("https://wbsapi.withings.net/notify", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${conn.accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!resp.ok) throw new Error(`withings notify ${action} ${resp.status}`);
  const j = await resp.json().catch(() => ({})) as { status?: number; error?: string };
  // status 0 = ok, 343 = "no such subscription" (expected on revoke if it
  // wasn't there). Anything else is a real failure.
  if (j.status != null && j.status !== 0 && !(action === "revoke" && j.status === 343)) {
    throw new Error(`withings notify ${action} status=${j.status} ${j.error || ""}`.trim());
  }
}

// ── Strava push subscriptions ───────────────────────────────────────────────
// Strava only allows ONE active push subscription per app. We cache the
// subscription id at module scope after creating/discovering it so we don't
// hit the API on every connect.
let stravaSubscriptionId: number | null = null;

async function ensureStravaSubscription(callbackUrl: string): Promise<void> {
  const id = process.env.STRAVA_CLIENT_ID;
  const secret = process.env.STRAVA_CLIENT_SECRET;
  if (!id || !secret) return;
  if (stravaSubscriptionId != null) return;

  const listUrl = `https://www.strava.com/api/v3/push_subscriptions?client_id=${id}&client_secret=${secret}`;
  const list = await fetch(listUrl).then(r => r.ok ? r.json() : []) as Array<{ id: number; callback_url: string }>;
  const existing = Array.isArray(list)
    ? list.find(s => s.callback_url === callbackUrl)
    : undefined;
  if (existing) {
    stravaSubscriptionId = existing.id;
    return;
  }

  // Strava also rejects creating a second subscription if any exists, even
  // for a different callback URL. Delete stale ones first.
  if (Array.isArray(list)) {
    for (const s of list) {
      try {
        await fetch(`https://www.strava.com/api/v3/push_subscriptions/${s.id}?client_id=${id}&client_secret=${secret}`, {
          method: "DELETE",
        });
      } catch (e) {
        log(`strava delete stale subscription ${s.id} failed: ${(e as Error).message}`);
      }
    }
  }

  const body = new URLSearchParams({
    client_id: id,
    client_secret: secret,
    callback_url: callbackUrl,
    verify_token: stravaVerifyToken(),
  });
  const resp = await fetch("https://www.strava.com/api/v3/push_subscriptions", { method: "POST", body });
  if (!resp.ok) throw new Error(`strava subscribe ${resp.status} ${await resp.text().catch(() => "")}`);
  const j = await resp.json() as { id?: number };
  if (j.id) stravaSubscriptionId = j.id;
}

// ── Fitbit subscriber API ───────────────────────────────────────────────────
// Subscribe per-user, per-collection (activities, sleep, body). The
// subscription id can be any string; we use the local userId so a stale
// subscription is easy to identify in the Fitbit dev portal.
const FITBIT_COLLECTIONS = ["activities", "sleep", "body"] as const;

async function fitbitSubscribe(
  conn: WearableConnection,
  collection: typeof FITBIT_COLLECTIONS[number],
): Promise<void> {
  if (!conn.accessToken) return;
  const subId = encodeURIComponent(conn.userId);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${conn.accessToken}`,
    "Content-Length": "0",
  };
  if (process.env.FITBIT_SUBSCRIBER_ID) {
    headers["X-Fitbit-Subscriber-Id"] = process.env.FITBIT_SUBSCRIBER_ID;
  }
  const url = `https://api.fitbit.com/1/user/-/${collection}/apiSubscriptions/${subId}.json`;
  const resp = await fetch(url, { method: "POST", headers });
  // 200/201 = created, 409 = already exists. Both fine.
  if (!resp.ok && resp.status !== 409) {
    const text = await resp.text().catch(() => "");
    throw new Error(`fitbit subscribe ${collection} ${resp.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
}

async function fitbitUnsubscribe(
  conn: WearableConnection,
  collection: typeof FITBIT_COLLECTIONS[number],
): Promise<void> {
  if (!conn.accessToken) return;
  const subId = encodeURIComponent(conn.userId);
  const headers: Record<string, string> = { Authorization: `Bearer ${conn.accessToken}` };
  if (process.env.FITBIT_SUBSCRIBER_ID) {
    headers["X-Fitbit-Subscriber-Id"] = process.env.FITBIT_SUBSCRIBER_ID;
  }
  const url = `https://api.fitbit.com/1/user/-/${collection}/apiSubscriptions/${subId}.json`;
  const resp = await fetch(url, { method: "DELETE", headers });
  // 204 = deleted, 404 = wasn't subscribed. Both fine.
  if (!resp.ok && resp.status !== 404) {
    throw new Error(`fitbit unsubscribe ${collection} ${resp.status}`);
  }
}

/**
 * Public entry point — register webhooks for one freshly-connected
 * provider. Errors are logged and swallowed so a webhook-registration
 * failure can't block the user's connect flow (the 6-hourly poller is
 * still the safety net).
 */
export async function subscribeProviderWebhook(
  provider: WearableProvider,
  conn: WearableConnection,
  reqOrigin?: string | null,
): Promise<void> {
  if (provider !== "withings" && provider !== "strava" && provider !== "fitbit") return;
  const base = webhookCallbackBase(reqOrigin);
  if (!base) {
    log(`skip subscribe ${provider}: no public origin configured (set PUBLIC_APP_URL)`);
    return;
  }

  try {
    if (provider === "withings") {
      const callbackUrl = callbackUrlFor("withings", base, conn.userId);
      for (const appli of WITHINGS_APPLIS) {
        try { await withingsNotify("subscribe", conn, appli, callbackUrl); }
        catch (e) { log(`withings subscribe appli=${appli} failed: ${(e as Error).message}`); }
      }
    } else if (provider === "strava") {
      const callbackUrl = callbackUrlFor("strava", base);
      await ensureStravaSubscription(callbackUrl);
    } else if (provider === "fitbit") {
      for (const collection of FITBIT_COLLECTIONS) {
        try { await fitbitSubscribe(conn, collection); }
        catch (e) { log(`fitbit subscribe ${collection} failed: ${(e as Error).message}`); }
      }
    }
    log(`subscribed ${provider}/${conn.userId}`);
  } catch (e) {
    log(`subscribe ${provider}/${conn.userId} failed: ${(e as Error).message}`);
  }
}

/**
 * Public entry point — deregister webhooks before deleting the local
 * connection. Best-effort; failures don't block the disconnect.
 */
export async function unsubscribeProviderWebhook(
  provider: WearableProvider,
  conn: WearableConnection,
  reqOrigin?: string | null,
): Promise<void> {
  if (provider !== "withings" && provider !== "strava" && provider !== "fitbit") return;
  const base = webhookCallbackBase(reqOrigin);

  try {
    if (provider === "withings" && base) {
      const callbackUrl = callbackUrlFor("withings", base, conn.userId);
      for (const appli of WITHINGS_APPLIS) {
        try { await withingsNotify("revoke", conn, appli, callbackUrl); }
        catch (e) { log(`withings revoke appli=${appli} failed: ${(e as Error).message}`); }
      }
    } else if (provider === "fitbit") {
      for (const collection of FITBIT_COLLECTIONS) {
        try { await fitbitUnsubscribe(conn, collection); }
        catch (e) { log(`fitbit unsubscribe ${collection} failed: ${(e as Error).message}`); }
      }
    }
    // Strava: subscription is app-wide, leave it in place. See
    // deleteStravaSubscriptionIfUnused() comment.
    log(`unsubscribed ${provider}/${conn.userId}`);
  } catch (e) {
    log(`unsubscribe ${provider}/${conn.userId} failed: ${(e as Error).message}`);
  }
}

// ── Inbound webhook handlers ────────────────────────────────────────────────

/**
 * Schedule an immediate sync for a user/provider. We deliberately don't
 * await this — the webhook must respond within seconds (Strava times out
 * at 2s, Withings at 10s, Fitbit at 3s) or providers start backing off.
 */
export function fireSync(
  userId: string,
  provider: WearableProvider,
  opts: { enabled?: boolean; sync?: (userId: string, provider: WearableProvider) => Promise<number> } = {},
): boolean {
  // Wearables are switched off (shared/features.ts): a provider's push for a
  // connection made before the switch must not pull data in. The poller, the
  // connect flow and manual sync are already off; this was the one way left.
  if (!(opts.enabled ?? WEARABLES_ENABLED)) {
    log(`webhook sync ${provider}/${userId} skipped: wearables are off`);
    return false;
  }
  const sync = opts.sync ?? (async (u: string, p: WearableProvider) => (await import("./wearables-service")).syncConnectionData(u, p));
  void sync(userId, provider)
    .then(async (n) => {
      log(`webhook sync ${provider}/${userId} wrote ${n} sample(s)`);
      // Fold into the same event hooks the manual /sync route uses so the
      // alert engine reacts within the same minute.
      if (n > 0) {
        try {
          const { scheduleEvaluation } = await import("./state-machine/scheduler");
          scheduleEvaluation(userId);
        } catch { /* state machine optional in tests */ }
      }
    })
    .catch((e) => log(`webhook sync ${provider}/${userId} failed: ${e.message}`));
  return true;
}

/** Withings: form-encoded POST body with `userid`, `appli`, optional `startdate`/`enddate`. */
export async function handleWithingsWebhook(
  nonce: string,
  body: Record<string, any>,
): Promise<{ status: number; body?: string }> {
  // Withings calls the URL with an HTTP HEAD before subscribe to verify
  // reachability — that's handled by the route returning 200 for HEAD.
  // Empty POST bodies (Withings test ping) get a 200 with no work done.
  const externalUserId = body?.userid != null ? String(body.userid) : null;
  if (!externalUserId) return { status: 200 };
  const conn = await storage.getWearableConnectionByExternal("withings", externalUserId);
  if (!conn) {
    log(`withings webhook: no connection for userid=${externalUserId}`);
    return { status: 200 };
  }
  // Verify the per-user nonce in the URL matches what we'd issue for
  // this user — defense against an attacker who knows another user's
  // Withings userid trying to trigger syncs against an unrelated account.
  if (nonce !== withingsNonce(conn.userId)) {
    log(`withings webhook: nonce mismatch for user ${conn.userId}`);
    return { status: 403 };
  }
  fireSync(conn.userId, "withings");
  return { status: 200 };
}

/**
 * Strava webhook handshake (GET) — must echo `hub.challenge` when
 * `hub.verify_token` matches our configured value.
 */
export function handleStravaVerify(query: Record<string, any>): { status: number; body: any } {
  const mode = String(query["hub.mode"] || "");
  const token = String(query["hub.verify_token"] || "");
  const challenge = String(query["hub.challenge"] || "");
  if (mode === "subscribe" && token === stravaVerifyToken()) {
    return { status: 200, body: { "hub.challenge": challenge } };
  }
  return { status: 403, body: { error: "verify_token mismatch" } };
}

/** Strava: JSON POST with `owner_id`, `object_type`, `object_id`, `aspect_type`. */
export async function handleStravaWebhook(body: any): Promise<{ status: number }> {
  const ownerId = body?.owner_id != null ? String(body.owner_id) : null;
  if (!ownerId) return { status: 200 };
  const conn = await storage.getWearableConnectionByExternal("strava", ownerId);
  if (!conn) {
    log(`strava webhook: no connection for owner_id=${ownerId}`);
    return { status: 200 };
  }
  // We sync regardless of object_type — even an "update" or "delete"
  // event signals the user's activity feed has changed.
  fireSync(conn.userId, "strava");
  return { status: 200 };
}

/**
 * Fitbit verification handshake (GET) — Fitbit ships a `verify` query
 * param matching the dev-portal verification code. Must respond 204 for
 * matches, 404 otherwise.
 */
export function handleFitbitVerify(query: Record<string, any>): { status: number } {
  const code = String(query.verify || "");
  const expected = process.env.FITBIT_VERIFICATION_CODE || "";
  if (expected && code === expected) return { status: 204 };
  return { status: 404 };
}

/**
 * Fitbit: JSON-array POST. Each entry has `collectionType`, `date`,
 * `ownerId`, `ownerType`, `subscriptionId`. The `X-Fitbit-Subscriber-Id`
 * header must match our configured subscriber.
 */
export async function handleFitbitWebhook(
  headers: Record<string, any>,
  body: any,
): Promise<{ status: number }> {
  // Subscriber-id header — when configured, drop traffic that doesn't
  // claim to be from our subscriber. This is the per-task verification
  // requirement for Fitbit.
  const expectedSub = process.env.FITBIT_SUBSCRIBER_ID;
  if (expectedSub) {
    const incoming = headers["x-fitbit-subscriber-id"]
      || headers["X-Fitbit-Subscriber-Id"];
    if (!incoming || String(incoming) !== expectedSub) {
      log(`fitbit webhook: subscriber-id mismatch (${incoming})`);
      return { status: 404 };
    }
  }
  const items: any[] = Array.isArray(body) ? body : [];
  const userIds = new Set<string>();
  for (const it of items) {
    const ownerId = it?.ownerId != null ? String(it.ownerId) : null;
    if (!ownerId) continue;
    const conn = await storage.getWearableConnectionByExternal("fitbit", ownerId);
    if (conn) userIds.add(conn.userId);
  }
  for (const userId of userIds) fireSync(userId, "fitbit");
  return { status: 204 };
}
