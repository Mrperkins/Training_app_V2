/**
 * server/wearables-service.ts
 *
 * Wearable-integration adapter (Garmin / Whoop / Oura / Apple Health). Periodic poller normalizes incoming data into the wearable_metrics table.
 */

import { storage } from "./storage";
import { log } from "./index";
import { db } from "./db";
import { sql } from "drizzle-orm";
import { syncFailure } from "./http-errors";
import type { WearableProvider, InsertBiometric, InsertBodyComposition, WearableConnection } from "@shared/schema";

/**
 * One day's normalized payload from a remote provider. Most providers only
 * fill `biometrics`. Withings adds `bodyComposition` rows (weight + BP +
 * lean/fat mass for the body-comp page) and Strava adds `workouts`
 * (one row per activity that lands in the activity feed via workout_logs).
 */
export interface ProviderPayload {
  biometrics: Array<Partial<InsertBiometric>>;
  bodyComposition?: Array<Partial<InsertBodyComposition> & { recordedAt: Date; externalId?: string }>;
  workouts?: Array<{
    externalId: string;          // provider activity id, used for dedup
    completedAt: Date;
    duration: number | null;     // minutes
    notes: string;               // human-readable summary
    sessionType?: string;
  }>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Refresh tokens this many ms before they actually expire so a sync that
// straddles the boundary doesn't hit a mid-flight 401.
const REFRESH_LEEWAY_MS = 60 * 1000;
export interface ProviderConfig {
  id: WearableProvider;
  label: string;
  configured: boolean;
  authorizeUrl: (state: string, redirectUri: string) => string | null;
}

function envFlag(name: string): boolean {
  return !!process.env[name];
}
export const WEARABLE_PROVIDER_CONFIGS: Record<WearableProvider, ProviderConfig> = {
  garmin: {
    id: "garmin",
    label: "Garmin",
    configured: envFlag("GARMIN_CLIENT_ID") && envFlag("GARMIN_CLIENT_SECRET"),
    authorizeUrl: (state, redirectUri) => {
      const id = process.env.GARMIN_CLIENT_ID;
      if (!id) return null;
      const params = new URLSearchParams({
        response_type: "code",
        client_id: id,
        redirect_uri: redirectUri,
        scope: "read",
        state,
      });
      return `https://connect.garmin.com/oauthConfirm?${params.toString()}`;
    },
  },
  whoop: {
    id: "whoop",
    label: "WHOOP",
    configured: envFlag("WHOOP_CLIENT_ID") && envFlag("WHOOP_CLIENT_SECRET"),
    authorizeUrl: (state, redirectUri) => {
      const id = process.env.WHOOP_CLIENT_ID;
      if (!id) return null;
      const params = new URLSearchParams({
        response_type: "code",
        client_id: id,
        redirect_uri: redirectUri,
        scope: "read:recovery read:sleep read:profile",
        state,
      });
      return `https://api.prod.whoop.com/oauth/oauth2/auth?${params.toString()}`;
    },
  },
  oura: {
    id: "oura",
    label: "Oura",
    configured: envFlag("OURA_CLIENT_ID") && envFlag("OURA_CLIENT_SECRET"),
    authorizeUrl: (state, redirectUri) => {
      const id = process.env.OURA_CLIENT_ID;
      if (!id) return null;
      // Oura v2 scopes — `personal` for profile, `daily` covers
      // daily_sleep / daily_readiness / daily_activity, `heartrate` for
      // RHR. Anything else (workout, tag, session, spo2Daily,
      // ringConfiguration) is out of scope for this integration.
      const params = new URLSearchParams({
        response_type: "code",
        client_id: id,
        redirect_uri: redirectUri,
        scope: "personal daily heartrate",
        state,
      });
      return `https://cloud.ouraring.com/oauth/authorize?${params.toString()}`;
    },
  },
  withings: {
    id: "withings",
    label: "Withings",
    configured: envFlag("WITHINGS_CLIENT_ID") && envFlag("WITHINGS_CLIENT_SECRET"),
    authorizeUrl: (state, redirectUri) => {
      const id = process.env.WITHINGS_CLIENT_ID;
      if (!id) return null;
      // user.metrics covers weight + body-composition + BP measurements;
      // user.sleepevents covers nightly total sleep time. ECG / temperature /
      // activity workouts are intentionally out of scope (per task #454).
      const params = new URLSearchParams({
        response_type: "code",
        client_id: id,
        redirect_uri: redirectUri,
        scope: "user.metrics,user.sleepevents",
        state,
      });
      return `https://account.withings.com/oauth2_user/authorize2?${params.toString()}`;
    },
  },
  strava: {
    id: "strava",
    label: "Strava",
    configured: envFlag("STRAVA_CLIENT_ID") && envFlag("STRAVA_CLIENT_SECRET"),
    authorizeUrl: (state, redirectUri) => {
      const id = process.env.STRAVA_CLIENT_ID;
      if (!id) return null;
      // read = profile basics; activity:read = the workout feed (the only
      // Strava data we map). Segment / leaderboard scopes are out of scope.
      const params = new URLSearchParams({
        response_type: "code",
        client_id: id,
        redirect_uri: redirectUri,
        scope: "read,activity:read",
        approval_prompt: "auto",
        state,
      });
      return `https://www.strava.com/oauth/authorize?${params.toString()}`;
    },
  },
  fitbit: {
    id: "fitbit",
    label: "Fitbit",
    configured: envFlag("FITBIT_CLIENT_ID") && envFlag("FITBIT_CLIENT_SECRET"),
    authorizeUrl: (state, redirectUri) => {
      const id = process.env.FITBIT_CLIENT_ID;
      if (!id) return null;
      // Fitbit Web API scopes — activity (steps), heartrate (RHR + HRV),
      // sleep (duration + stages), profile (basics). Premium-only metrics
      // like Daily Readiness are intentionally out of scope.
      const params = new URLSearchParams({
        response_type: "code",
        client_id: id,
        redirect_uri: redirectUri,
        scope: "activity heartrate sleep profile",
        state,
      });
      return `https://www.fitbit.com/oauth2/authorize?${params.toString()}`;
    },
  },
  healthkit: {
    id: "healthkit",
    label: "Apple Health",
    configured: true, // HealthKit uses on-device push, no creds needed
    authorizeUrl: () => null, // bridge pushes via /api/wearables/manual
  },
  manual: {
    id: "manual",
    label: "Manual entry",
    configured: true,
    authorizeUrl: () => null,
  },
};

type OAuthProvider = "garmin" | "whoop" | "oura" | "withings" | "strava" | "fitbit";

const PROVIDER_TOKEN_URL: Record<OAuthProvider, string> = {
  garmin: "https://diauth.garmin.com/di-oauth2-service/oauth/token",
  whoop: "https://api.prod.whoop.com/oauth/oauth2/token",
  oura: "https://api.ouraring.com/oauth/token",
  // Withings uses a single token endpoint for both code-exchange and
  // refresh; the action discriminator (action=requesttoken) goes in the
  // POST body and is set in postTokenRequest.
  withings: "https://wbsapi.withings.net/v2/oauth2",
  strava: "https://www.strava.com/oauth/token",
  // Fitbit requires Basic-auth on the token endpoint (Authorization
  // header, not body params); the header is added in postTokenRequest.
  fitbit: "https://api.fitbit.com/oauth2/token",
};

const PROVIDER_CRED_ENV: Record<OAuthProvider, { id: string; secret: string }> = {
  garmin: { id: "GARMIN_CLIENT_ID", secret: "GARMIN_CLIENT_SECRET" },
  whoop: { id: "WHOOP_CLIENT_ID", secret: "WHOOP_CLIENT_SECRET" },
  oura: { id: "OURA_CLIENT_ID", secret: "OURA_CLIENT_SECRET" },
  withings: { id: "WITHINGS_CLIENT_ID", secret: "WITHINGS_CLIENT_SECRET" },
  strava: { id: "STRAVA_CLIENT_ID", secret: "STRAVA_CLIENT_SECRET" },
  fitbit: { id: "FITBIT_CLIENT_ID", secret: "FITBIT_CLIENT_SECRET" },
};

function isOAuthProvider(p: WearableProvider): p is OAuthProvider {
  return p === "garmin" || p === "whoop" || p === "oura"
    || p === "withings" || p === "strava" || p === "fitbit";
}

interface TokenResponse {
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: Date | null;
  // Provider-side user identifier surfaced from the token response.
  // Withings = `userid`, Strava = `athlete.id`, Fitbit = `user_id`. Stored
  // on the connection so webhook callbacks can locate the local user
  // (Strava `owner_id`, Fitbit `ownerId`, Withings `userid` body field).
  externalUserId?: string | null;
}

function providerCreds(provider: OAuthProvider): { id: string; secret: string } | null {
  const env = PROVIDER_CRED_ENV[provider];
  const id = process.env[env.id];
  const secret = process.env[env.secret];
  if (!id || !secret) return null;
  return { id, secret };
}

async function postTokenRequest(
  provider: OAuthProvider,
  body: URLSearchParams,
): Promise<TokenResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };

  // Provider-specific token-endpoint quirks. Keep this branch local to the
  // request — the rest of the OAuth dance (state, redirect, refresh leeway)
  // is identical across providers.
  if (provider === "withings") {
    // Withings exposes one token endpoint and uses the `action` form param
    // (always `requesttoken`) to mark this as an OAuth token call. The
    // grant_type discriminates code-exchange vs refresh, same as everyone
    // else.
    if (!body.has("action")) body.set("action", "requesttoken");
  } else if (provider === "fitbit") {
    // Fitbit requires HTTP Basic auth on the token endpoint and refuses
    // client_id/client_secret in the body.
    const creds = providerCreds("fitbit");
    if (creds) {
      headers["Authorization"] = `Basic ${Buffer.from(`${creds.id}:${creds.secret}`).toString("base64")}`;
    }
    body.delete("client_secret");
  }
  const resp = await fetch(PROVIDER_TOKEN_URL[provider], {
    method: "POST",
    headers,
    body,
  });
  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`${provider} token endpoint ${resp.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
  }
  const raw = await resp.json() as Record<string, any>;
  // Withings nests the actual token payload under `body` and surfaces
  // errors via a non-zero `status` field; unwrap before reading.
  if (provider === "withings") {
    if (raw.status !== 0) {
      throw new Error(`withings token error status=${raw.status} ${raw.error || ""}`.trim());
    }
    const j = raw.body || {};
    return {
      accessToken: j.access_token,
      refreshToken: j.refresh_token,
      expiresAt: j.expires_in ? new Date(Date.now() + j.expires_in * 1000) : null,
      externalUserId: j.userid != null ? String(j.userid) : null,
    };
  }
  // Strava returns absolute `expires_at` (unix seconds) instead of
  // expires_in; honor either. Code-exchange responses also embed an
  // `athlete` object whose `id` is the value Strava sends in webhook
  // `owner_id`.
  if (provider === "strava") {
    const expiresAt = typeof raw.expires_at === "number"
      ? new Date(raw.expires_at * 1000)
      : (raw.expires_in ? new Date(Date.now() + raw.expires_in * 1000) : null);
    return {
      accessToken: raw.access_token,
      refreshToken: raw.refresh_token,
      expiresAt,
      externalUserId: raw.athlete?.id != null ? String(raw.athlete.id) : null,
    };
  }
  if (provider === "fitbit") {
    return {
      accessToken: raw.access_token,
      refreshToken: raw.refresh_token,
      expiresAt: raw.expires_in ? new Date(Date.now() + raw.expires_in * 1000) : null,
      externalUserId: raw.user_id != null ? String(raw.user_id) : null,
    };
  }
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: raw.expires_in ? new Date(Date.now() + raw.expires_in * 1000) : null,
  };
}

/**
 * Exchange an OAuth authorization code for access/refresh tokens.
 */
export async function exchangeOAuthCode(
  provider: WearableProvider,
  code: string,
  redirectUri: string,
): Promise<TokenResponse> {
  if (!isOAuthProvider(provider)) return {};
  const creds = providerCreds(provider);
  if (!creds) return {};
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: creds.id,
    client_secret: creds.secret,
    redirect_uri: redirectUri,
  });
  return postTokenRequest(provider, body);
}

/**
 * Use a stored refresh token to mint a fresh access token. Throws on failure.
 */
async function refreshAccessToken(
  provider: OAuthProvider,
  refreshToken: string,
): Promise<TokenResponse> {
  const creds = providerCreds(provider);
  if (!creds) throw new Error(`${provider} client credentials missing`);
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: creds.id,
    client_secret: creds.secret,
  });
  return postTokenRequest(provider, body);
}

/**
 * Ensure the connection has a non-expired access token, refreshing in place
 * (and persisting the new tokens) if it's about to expire.
 * Returns the connection with up-to-date credentials.
 */
async function ensureFreshToken(conn: WearableConnection): Promise<WearableConnection> {
  if (!isOAuthProvider(conn.provider as WearableProvider)) return conn;
  if (!conn.accessToken) return conn;
  const exp = conn.expiresAt ? new Date(conn.expiresAt).getTime() : null;
  if (exp && exp - Date.now() > REFRESH_LEEWAY_MS) return conn;
  if (!conn.refreshToken) return conn; // can't refresh; let the call fail and surface error
  const fresh = await refreshAccessToken(conn.provider as OAuthProvider, conn.refreshToken);
  const updated: WearableConnection = {
    ...conn,
    accessToken: fresh.accessToken ?? conn.accessToken,
    refreshToken: fresh.refreshToken ?? conn.refreshToken,
    expiresAt: fresh.expiresAt ?? conn.expiresAt,
  };
  await storage.upsertWearableConnection({
    userId: updated.userId,
    provider: updated.provider,
    status: updated.status,
    accessToken: updated.accessToken,
    refreshToken: updated.refreshToken,
    expiresAt: updated.expiresAt,
    externalUserId: updated.externalUserId,
    lastSyncAt: updated.lastSyncAt,
    lastError: updated.lastError,
  });
  return updated;
}
export function getProviderStatus() {
  return Object.values(WEARABLE_PROVIDER_CONFIGS).map(p => ({
    id: p.id,
    label: p.label,
    configured: p.configured,
    requiresOAuth: isOAuthProvider(p.id),
  }));
}

/**
 * Pulls the last 24h of biometrics for one connection from the live provider
 * API. One row is written per (date, source) pair via upsert. When the
 * provider isn't configured (no client keys, or user never finished OAuth) we
 * fall back to a single demo sample so the UI/alert engine has data to work
 * with in dev environments.
 */
export async function syncConnectionData(userId: string, provider: WearableProvider): Promise<number> {
  const conn = await storage.getWearableConnection(userId, provider);
  if (!conn || conn.status !== "connected") return 0;
  if (!isOAuthProvider(provider)) return 0;

  const cfg = WEARABLE_PROVIDER_CONFIGS[provider];
  if (!cfg.configured) {
    // Never write synthetic biometrics for a real athlete.
    if (process.env.NODE_ENV === "production") return 0;
    // Provider keys not configured at all — emit a demo sample so dev
    // environments still exercise the alert engine and UI.
    await storage.upsertWearableConnection({
      ...conn,
      lastSyncAt: new Date(),
      lastError: "Provider keys not configured — using demo sample",
    });
    await writeDemoBiometric(userId, provider);
    return 1;
  }
  if (!conn.accessToken) {
    // Provider is configured but we never captured a token (OAuth callback
    // failed or was abandoned). Surface this explicitly rather than
    // masking it with synthetic data.
    await storage.upsertWearableConnection({
      ...conn,
      lastSyncAt: new Date(),
      lastError: "No access token on connection — re-authorize required",
    });
    return 0;
  }

  let active = conn;
  try {
    active = await ensureFreshToken(conn);
  } catch (e) {
    log(`wearables: token refresh failed (${provider}): ${(e as Error).message}`, "wearables");
    await storage.upsertWearableConnection({ ...conn, lastSyncAt: new Date(), lastError: syncFailure(WEARABLE_PROVIDER_CONFIGS[provider]?.label ?? "the provider", e, "refresh") });
    return 0;
  }

  const since = new Date(Date.now() - DAY_MS);
  const fetcher = pickFetcher(provider);

  let payload: ProviderPayload;
  try {
    payload = await fetcher(active.accessToken!, since);
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 401 && active.refreshToken) {
      // Access token rejected mid-window — try one forced refresh + retry.
      try {
        const refreshed = await refreshAccessToken(provider, active.refreshToken);
        active = {
          ...active,
          accessToken: refreshed.accessToken ?? active.accessToken,
          refreshToken: refreshed.refreshToken ?? active.refreshToken,
          expiresAt: refreshed.expiresAt ?? active.expiresAt,
        };
        await storage.upsertWearableConnection({
          userId: active.userId,
          provider: active.provider,
          status: active.status,
          accessToken: active.accessToken,
          refreshToken: active.refreshToken,
          expiresAt: active.expiresAt,
          externalUserId: active.externalUserId,
          lastSyncAt: active.lastSyncAt,
          lastError: active.lastError,
        });
        payload = await fetcher(active.accessToken!, since);
      } catch (retryErr) {
        log(`wearables: live fetch retry failed (${provider}): ${(retryErr as Error).message}`, "wearables");
        await storage.upsertWearableConnection({ ...active, lastSyncAt: new Date(), lastError: syncFailure(WEARABLE_PROVIDER_CONFIGS[provider]?.label ?? "the provider", retryErr, "fetch") });
        return 0;
      }
    } else {
      log(`wearables: live fetch failed (${provider}): ${(e as Error).message}`, "wearables");
      await storage.upsertWearableConnection({ ...active, lastSyncAt: new Date(), lastError: syncFailure(WEARABLE_PROVIDER_CONFIGS[provider]?.label ?? "the provider", e, "fetch") });
      return 0;
    }
  }

  const written = await writeProviderPayload(userId, provider, payload);

  const now = new Date();
  await storage.upsertWearableConnection({
    userId: active.userId,
    provider: active.provider,
    status: active.status,
    accessToken: active.accessToken,
    refreshToken: active.refreshToken,
    expiresAt: active.expiresAt,
    externalUserId: active.externalUserId,
    lastSyncAt: now,
    lastSuccessfulSyncAt: now,
    lastError: null,
    deviceLabel: active.deviceLabel ?? null,
    backfillStatus: active.backfillStatus ?? null,
    backfillRequestedAt: active.backfillRequestedAt ?? null,
    backfillCompletedAt: active.backfillCompletedAt ?? null,
  });
  return written;
}

/**
 * Persist a normalized provider payload — biometrics (one row per
 * date, upserted), body-comp rows (deduped by source + recorded date)
 * and freeform workout logs (deduped by [provider:externalId] tag in
 * notes). Returns the count of new biometrics rows written so the
 * caller can report sync size.
 */
async function writeProviderPayload(
  userId: string,
  provider: WearableProvider,
  payload: ProviderPayload,
): Promise<number> {
  // Merge per-date biometric samples (e.g. WHOOP returns separate recovery
  // + sleep records, Fitbit returns separate steps/HRV/sleep) so we end up
  // with one row per (date, source) and don't clobber fields written from
  // a different endpoint in the same window.
  const byDate = new Map<string, Partial<InsertBiometric>>();
  for (const s of payload.biometrics ?? []) {
    if (!s.recordedDate) continue;
    const prev = byDate.get(s.recordedDate) || {};
    byDate.set(s.recordedDate, mergeSample(prev, s));
  }
  const sleepDates: string[] = [];
  for (const [date, s] of Array.from(byDate.entries())) {
    await storage.upsertBiometric({
      userId,
      source: provider,
      recordedDate: date,
      hrvMs: s.hrvMs ?? null,
      restingHrBpm: s.restingHrBpm ?? null,
      sleepHours: s.sleepHours ?? null,
      recoveryScore: s.recoveryScore ?? null,
      steps: s.steps ?? null,
      raw: (s.raw as Record<string, unknown>) ?? null,
    });
    if (s.sleepHours != null) sleepDates.push(date);
  }
  await syncSleepLogsForDates(userId, sleepDates);

  // Body composition — Withings writes weight (lb) / body-fat / lean /
  // fat mass and BP into this table so the body-comp page picks them up
  // alongside DEXA scans. We bypass the InsertBodyComposition zod schema
  // (which omits recordedAt) and insert directly so the row carries the
  // measurement's actual timestamp, not now(). Dedup by the exact
  // (source, recordedAt-millisecond) so a same-day BP reading and scale
  // step are kept as separate rows (Withings emits one measuregrp per
  // device event, each with its own unix timestamp).
  if (payload.bodyComposition && payload.bodyComposition.length > 0) {
    const { db } = await import("./db");
    const { bodyComposition } = await import("@shared/schema");
    const existing = await storage.getBodyCompositionEntries(userId);
    const seen = new Set(
      existing
        .filter(e => e.source === provider && e.recordedAt)
        .map(e => `${provider}:${new Date(e.recordedAt!).getTime()}`),
    );
    for (const bc of payload.bodyComposition) {
      const key = `${provider}:${bc.recordedAt.getTime()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await db.insert(bodyComposition).values({
        userId,
        recordedAt: bc.recordedAt,
        // body_composition.weight is stored in pounds; Withings is the
        // first source to populate fatMassLb/leanMassLb in this column
        // family alongside the existing DEXA writer.
        weight: (bc as { weight?: number | null }).weight ?? null,
        bodyFatPercent: bc.bodyFatPercent ?? null,
        fatMassLb: bc.fatMassLb ?? null,
        leanMassLb: bc.leanMassLb ?? null,
        systolicBp: bc.systolicBp ?? null,
        diastolicBp: bc.diastolicBp ?? null,
        source: provider,
      });
    }
  }

  // Workouts — Strava activities land in workout_logs as freeform
  // sessions (userProgramId NULL) so the activity feed picks them up.
  // Dedup by a `[strava:<activity_id>]` tag stamped into notes. Direct
  // db.insert keeps the activity's actual completedAt instead of now().
  if (payload.workouts && payload.workouts.length > 0) {
    const { db } = await import("./db");
    const { workoutLogs } = await import("@shared/schema");
    const { eq, and, isNull, gte } = await import("drizzle-orm");
    const cutoff = new Date(Date.now() - 30 * DAY_MS);
    const recent = await db
      .select({ notes: workoutLogs.notes })
      .from(workoutLogs)
      .where(and(eq(workoutLogs.userId, userId), isNull(workoutLogs.userProgramId), gte(workoutLogs.completedAt, cutoff)));
    const tagPrefix = `[${provider}:`;
    const seen = new Set<string>();
    for (const r of recent) {
      if (!r.notes) continue;
      const idx = r.notes.indexOf("]");
      if (r.notes.startsWith(tagPrefix) && idx > 0) {
        seen.add(r.notes.slice(tagPrefix.length, idx));
      }
    }
    for (const w of payload.workouts) {
      if (seen.has(w.externalId)) continue;
      seen.add(w.externalId);
      await db.insert(workoutLogs).values({
        userId,
        userProgramId: null,
        programWorkoutId: null,
        completedAt: w.completedAt,
        duration: w.duration,
        notes: `${tagPrefix}${w.externalId}] ${w.notes}`,
        sessionType: w.sessionType ?? "cardio",
        isFinished: true,
      });
    }
  }

  return byDate.size;
}

/**
 * Pull the trailing 7-day window for a freshly-connected wearable so the
 * athlete's recovery/HRV/sleep charts have history to display from day one.
 * Runs in the background; mutates the connection's `backfillStatus` so the
 * UI can show a "backfilling your last week" banner and the coach can see
 * that the connection is hydrating, not silently empty.
 */
export async function backfillConnectionWindow(
  userId: string,
  provider: WearableProvider,
  windowDays?: number,
): Promise<number> {
  const conn = await storage.getWearableConnection(userId, provider);
  if (!conn) return 0;
  // Pick the per-provider default when the caller doesn't override.
  // Withings/Strava/Fitbit get the extended 90-day window from task #457;
  // legacy Garmin/Whoop/Oura keep the trailing-week behavior.
  const effectiveWindow = windowDays ?? (
    isOAuthProvider(provider) ? DEFAULT_BACKFILL_DAYS[provider] : 7
  );
  if (!isOAuthProvider(provider)) {
    // HealthKit / manual don't pull from a remote API — mark complete so the
    // banner clears immediately and let real samples flow in via push.
    await storage.upsertWearableConnection({
      ...conn,
      backfillStatus: "complete",
      backfillCompletedAt: new Date(),
    });
    return 0;
  }
  const cfg = WEARABLE_PROVIDER_CONFIGS[provider];
  if (!cfg.configured || !conn.accessToken) {
    // Demo / no-creds — mark complete; the demo sample emitted on connect is
    // the only data we can show without real API access.
    await storage.upsertWearableConnection({
      ...conn,
      backfillStatus: "complete",
      backfillCompletedAt: new Date(),
    });
    return 0;
  }

  const since = new Date(Date.now() - effectiveWindow * DAY_MS);
  const fetcher = pickFetcher(provider);
  let active = conn;
  // Throttled progress writer — the connections page polls every few
  // seconds, so writing the row on every onProgress tick (which can fire
  // many times per fetcher) would just spam the DB. Coalesce to at most
  // one write every 1.5 s and only when the percentage actually moves.
  let lastPctWritten = -1;
  let lastWriteAt = 0;
  // Track in-flight progress writes so the final "complete" upsert
  // can await them before flipping the row, preventing a stale
  // "running:NN" write from clobbering the terminal status. Also gate
  // any new writes once we've started finalizing.
  let pendingWrite: Promise<unknown> = Promise.resolve();
  let finalizing = false;
  const writeProgress = (pct: number): void => {
    if (finalizing) return;
    const clamped = Math.max(0, Math.min(99, Math.round(pct)));
    const now = Date.now();
    if (clamped === lastPctWritten) return;
    if (now - lastWriteAt < 1500 && clamped < 99) return;
    lastPctWritten = clamped;
    lastWriteAt = now;
    // Encode as "running:NN" so the existing column stays a single
    // text field. The frontend treats `startsWith("running")` as
    // in-flight and parses the suffix for the percent. Chain on the
    // previous write so we serialize updates per backfill.
    pendingWrite = pendingWrite
      .then(() => {
        if (finalizing) return;
        return storage.upsertWearableConnection({
          ...active,
          backfillStatus: `running:${clamped}`,
        });
      })
      .catch((e: Error) => {
        log(`wearables: backfill progress write failed: ${e.message}`, "wearables");
      });
  };
  try {
    active = await ensureFreshToken(conn);
    const payload = await fetcher(active.accessToken!, since, writeProgress);
    const written = await writeProviderPayload(userId, provider, payload);
    // Stop accepting progress writes and drain any in-flight ones so
    // the terminal "complete" upsert below is the last write to win.
    finalizing = true;
    await pendingWrite.catch(() => {});
    const now = new Date();
    await storage.upsertWearableConnection({
      ...active,
      lastSyncAt: now,
      lastSuccessfulSyncAt: now,
      lastError: null,
      backfillStatus: "complete",
      backfillCompletedAt: now,
    });
    log(`wearables: backfilled ${written} day(s) for ${provider}/${userId} (${effectiveWindow}d window)`, "wearables");
    return written;
  } catch (e) {
    log(`wearables: backfill failed (${provider}/${userId}): ${(e as Error).message}`, "wearables");
    // Drain any in-flight progress writes (mirrors the success path)
    // so a late "running:NN" can't overwrite the "failed" status below.
    finalizing = true;
    await pendingWrite.catch(() => {});
    await storage.upsertWearableConnection({
      ...active,
      lastSyncAt: new Date(),
      lastError: syncFailure(WEARABLE_PROVIDER_CONFIGS[provider]?.label ?? "the provider", e, "backfill"),
      backfillStatus: "failed",
      backfillCompletedAt: new Date(),
    });
    return 0;
  }
}

function mergeSample(
  a: Partial<InsertBiometric>,
  b: Partial<InsertBiometric>,
): Partial<InsertBiometric> {
  return {
    recordedDate: b.recordedDate ?? a.recordedDate,
    hrvMs: b.hrvMs ?? a.hrvMs,
    restingHrBpm: b.restingHrBpm ?? a.restingHrBpm,
    sleepHours: b.sleepHours ?? a.sleepHours,
    recoveryScore: b.recoveryScore ?? a.recoveryScore,
    bpSystolic: b.bpSystolic ?? a.bpSystolic,
    bpDiastolic: b.bpDiastolic ?? a.bpDiastolic,
    weightLb: b.weightLb ?? a.weightLb,
    bodyFatPercent: b.bodyFatPercent ?? a.bodyFatPercent,
    steps: b.steps ?? a.steps,
    raw: { ...(a.raw as object || {}), ...(b.raw as object || {}) } as Record<string, unknown>,
  };
}

async function authedJson(url: string, token: string): Promise<any> {
  // Retry-aware fetch — on a 429 we honor the provider's `Retry-After`
  // header (or fall back to exponential backoff) up to 3 times so a
  // 90-day backfill can ride out a brief rate-limit hiccup without
  // failing the whole window. Other errors bubble immediately.
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; ; attempt++) {
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (resp.ok) return resp.json();
    if (resp.status === 429 && attempt < MAX_ATTEMPTS) {
      const retryAfter = Number(resp.headers.get("retry-after") || "0");
      const waitMs = retryAfter > 0
        ? Math.min(retryAfter * 1000, 60_000)
        : Math.min(1000 * Math.pow(2, attempt), 30_000);
      log(`wearables: 429 from ${new URL(url).host} — retry in ${Math.round(waitMs / 1000)}s (attempt ${attempt}/${MAX_ATTEMPTS - 1})`, "wearables");
      await new Promise(r => setTimeout(r, waitMs));
      continue;
    }
    const err = new Error(`${resp.status} ${resp.statusText}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
}

/**
 * WHOOP v1 — pulls recovery (HRV, RHR, recovery score) and sleep
 * (sleep_performance, total sleep time) for the trailing 24h window.
 */
async function fetchWhoopWindow(token: string, since: Date): Promise<Array<Partial<InsertBiometric>>> {
  const startIso = encodeURIComponent(since.toISOString());
  const out: Array<Partial<InsertBiometric>> = [];

  const recovery = await authedJson(
    `https://api.prod.whoop.com/developer/v1/recovery?start=${startIso}&limit=10`,
    token,
  ) as { records?: Array<{ created_at?: string; score?: { hrv_rmssd_milli?: number; resting_heart_rate?: number; recovery_score?: number } }> };
  for (const r of recovery.records ?? []) {
    const date = (r.created_at || new Date().toISOString()).slice(0, 10);
    out.push({
      recordedDate: date,
      hrvMs: r.score?.hrv_rmssd_milli ?? null,
      restingHrBpm: r.score?.resting_heart_rate ?? null,
      recoveryScore: r.score?.recovery_score ?? null,
      raw: { recovery: r } as Record<string, unknown>,
    });
  }

  // Sleep is a separate v1 collection on WHOOP.
  try {
    const sleep = await authedJson(
      `https://api.prod.whoop.com/developer/v1/activity/sleep?start=${startIso}&limit=10`,
      token,
    ) as { records?: Array<{ end?: string; score?: { stage_summary?: { total_in_bed_time_milli?: number; total_awake_time_milli?: number } } }> };
    for (const s of sleep.records ?? []) {
      const date = (s.end || new Date().toISOString()).slice(0, 10);
      const inBed = s.score?.stage_summary?.total_in_bed_time_milli ?? 0;
      const awake = s.score?.stage_summary?.total_awake_time_milli ?? 0;
      const sleepMs = Math.max(0, inBed - awake);
      out.push({
        recordedDate: date,
        sleepHours: sleepMs ? sleepMs / 3600000 : null,
        raw: { sleep: s } as Record<string, unknown>,
      });
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    // 403 = the user didn't grant the read:sleep scope; that's expected on
    // some accounts and shouldn't fail the whole sync. Anything else is a
    // real operational failure that the caller should see.
    if (status === 403) {
      log(`wearables: whoop sleep scope missing — skipping sleep`, "wearables");
    } else {
      throw e;
    }
  }

  return out;
}

/**
 * Oura v2 — daily_sleep + sleep + daily_readiness for the requested window.
 *  • sleep      → average_hrv (ms), lowest_heart_rate, total_sleep_duration
 *  • readiness  → 0–100 score (mapped onto recoveryScore for parity with WHOOP)
 * Other Oura fields (temperature_deviation, daily_activity contributors,
 * tags, workouts) are intentionally out of scope for this task — they
 * don't map cleanly onto the existing biometric columns.
 */
async function fetchOuraWindow(token: string, since: Date): Promise<Array<Partial<InsertBiometric>>> {
  const startDate = since.toISOString().slice(0, 10);
  const endDate = new Date().toISOString().slice(0, 10);
  const out: Array<Partial<InsertBiometric>> = [];

  // Sleep collection — one row per sleep period; `day` is the calendar
  // date the sleep is attributed to (typically the morning the user woke).
  try {
    const sleep = await authedJson(
      `https://api.ouraring.com/v2/usercollection/sleep?start_date=${startDate}&end_date=${endDate}`,
      token,
    ) as { data?: Array<{ day?: string; total_sleep_duration?: number; average_hrv?: number; lowest_heart_rate?: number; average_heart_rate?: number }> };
    for (const s of sleep.data ?? []) {
      if (!s.day) continue;
      out.push({
        recordedDate: s.day,
        hrvMs: s.average_hrv ?? null,
        restingHrBpm: s.lowest_heart_rate ?? s.average_heart_rate ?? null,
        sleepHours: s.total_sleep_duration != null ? s.total_sleep_duration / 3600 : null,
        raw: { sleep: s } as Record<string, unknown>,
      });
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    // 403 = the user didn't grant `daily` scope on connect. Skip rather
    // than fail the whole sync — readiness may still be available below.
    if (status === 403) {
      log(`wearables: oura sleep scope missing — skipping sleep`, "wearables");
    } else {
      throw e;
    }
  }

  // Daily readiness — Oura's analogue to WHOOP recovery_score (0–100).
  try {
    const readiness = await authedJson(
      `https://api.ouraring.com/v2/usercollection/daily_readiness?start_date=${startDate}&end_date=${endDate}`,
      token,
    ) as { data?: Array<{ day?: string; score?: number }> };
    for (const r of readiness.data ?? []) {
      if (!r.day) continue;
      out.push({
        recordedDate: r.day,
        recoveryScore: r.score ?? null,
        raw: { readiness: r } as Record<string, unknown>,
      });
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 403) {
      log(`wearables: oura readiness scope missing — skipping readiness`, "wearables");
    } else {
      throw e;
    }
  }

  // Daily activity — no direct biometric column maps to step counts /
  // calories, but stashing the raw payload lets downstream surfaces
  // (and future schema additions) read activity score / steps without
  // a second API round-trip. Merge by date so it lands on the same row
  // as that day's sleep + readiness sample.
  try {
    const activity = await authedJson(
      `https://api.ouraring.com/v2/usercollection/daily_activity?start_date=${startDate}&end_date=${endDate}`,
      token,
    ) as { data?: Array<{ day?: string }> };
    for (const a of activity.data ?? []) {
      if (!a.day) continue;
      out.push({
        recordedDate: a.day,
        raw: { activity: a } as Record<string, unknown>,
      });
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 403) {
      log(`wearables: oura activity scope missing — skipping activity`, "wearables");
    } else {
      throw e;
    }
  }

  return out;
}

/**
 * Best-effort Oura OAuth token revocation. Per Oura docs the revoke
 * endpoint accepts the access token via form body with client
 * credentials. Failures are logged but never thrown — the local
 * connection delete must still succeed so the user isn't stuck with
 * a stale row when Oura is down.
 */
export async function revokeOuraToken(accessToken: string): Promise<void> {
  const creds = providerCreds("oura");
  if (!creds || !accessToken) return;
  try {
    const body = new URLSearchParams({
      token: accessToken,
      client_id: creds.id,
      client_secret: creds.secret,
    });
    const resp = await fetch("https://api.ouraring.com/oauth/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!resp.ok) {
      log(`wearables: oura revoke ${resp.status} ${resp.statusText}`, "wearables");
    }
  } catch (e) {
    log(`wearables: oura revoke failed: ${(e as Error).message}`, "wearables");
  }
}

// Optional progress callback — called by long-running fetchers (Fitbit
// per-batch, Strava per-page) as 0..100 so the backfill driver can
// surface a "Day X of Y" hint on the connections page. Short fetchers
// (Garmin/Whoop/Oura/Withings) ignore it; the driver synthesizes a
// 0% → 100% transition around them so the UI still ticks forward.
type ProgressCallback = (pct: number) => void;
type WindowFetcher = (token: string, since: Date, onProgress?: ProgressCallback) => Promise<ProviderPayload>;
function pickFetcher(provider: OAuthProvider): WindowFetcher {
  switch (provider) {
    case "whoop": return wrap(fetchWhoopWindow);
    case "oura": return wrap(fetchOuraWindow);
    case "garmin": return wrap(fetchGarminWindow);
    case "withings": return fetchWithingsWindow;
    case "strava": return fetchStravaWindow;
    case "fitbit": return fetchFitbitWindow;
  }
}

// Per-provider default backfill window. The legacy providers only
// publish their core daily summaries reliably for the trailing week, so
// we keep them at 7 days. Withings (weight history), Strava (ride/run
// history) and Fitbit (sleep + activity history) all expose much
// deeper history and are the whole point of task #457 — extend their
// first-connect pull to 90 days. Honored by `backfillConnectionWindow`
// when no explicit windowDays is passed.
const DEFAULT_BACKFILL_DAYS: Record<OAuthProvider, number> = {
  garmin: 7,
  whoop: 7,
  oura: 7,
  withings: 90,
  strava: 90,
  fitbit: 90,
};

// Adapter for the legacy biometrics-only fetchers (whoop / oura / garmin)
// so the new provider payload pipeline can drive every provider through
// the same writer below.
function wrap(
  fn: (token: string, since: Date) => Promise<Array<Partial<InsertBiometric>>>,
): WindowFetcher {
  return async (token, since) => ({ biometrics: await fn(token, since) });
}

/**
 * Garmin Health API daily wellness summary for the trailing 24h window.
 */
async function fetchGarminWindow(token: string, since: Date): Promise<Array<Partial<InsertBiometric>>> {
  const start = Math.floor(since.getTime() / 1000);
  const end = Math.floor(Date.now() / 1000);
  const records = await authedJson(
    `https://apis.garmin.com/wellness-api/rest/dailies?uploadStartTimeInSeconds=${start}&uploadEndTimeInSeconds=${end}`,
    token,
  ) as Array<{
    calendarDate?: string;
    restingHeartRateInBeatsPerMinute?: number;
    sleepingTimeInSeconds?: number;
    averageHrvInMilliseconds?: number;
  }>;
  return (records ?? []).map(r => ({
    recordedDate: r.calendarDate || new Date().toISOString().slice(0, 10),
    hrvMs: r.averageHrvInMilliseconds ?? null,
    restingHrBpm: r.restingHeartRateInBeatsPerMinute ?? null,
    sleepHours: r.sleepingTimeInSeconds ? r.sleepingTimeInSeconds / 3600 : null,
    raw: r as Record<string, unknown>,
  }));
}

/**
 * Withings — pulls weight / body-fat / lean / fat mass / BP measurements
 * (Measure v2) into body_composition rows, and nightly total sleep into
 * biometrics. Withings publishes everything in metric; we normalize to
 * the units Aithos.Fit stores (lb, %, mmHg, hours).
 *
 * Measure types:
 *   1 = weight (kg), 5 = fat-free mass (kg), 6 = fat ratio (%),
 *   8 = fat mass (kg), 9 = diastolic (mmHg), 10 = systolic (mmHg).
 * Each measure has a `value` integer and a `unit` exponent — the real
 * value is `value * 10^unit` (Withings' fixed-point representation).
 */
async function fetchWithingsWindow(token: string, since: Date, onProgress?: ProgressCallback): Promise<ProviderPayload> {
  const startSec = Math.floor(since.getTime() / 1000);
  const out: ProviderPayload = { biometrics: [], bodyComposition: [] };
  onProgress?.(5);

  // Body measurements
  try {
    const measUrl = `https://wbsapi.withings.net/measure?action=getmeas&meastypes=1,5,6,8,9,10&startdate=${startSec}&category=1`;
    const measResp = await authedJson(measUrl, token) as {
      status?: number;
      body?: { measuregrps?: Array<{ date: number; measures: Array<{ value: number; type: number; unit: number }> }> };
    };
    if (measResp.status !== 0) throw new Error(`withings measure status=${measResp.status}`);
    for (const grp of measResp.body?.measuregrps ?? []) {
      const recordedAt = new Date(grp.date * 1000);
      const v = (type: number): number | null => {
        const m = grp.measures.find(x => x.type === type);
        return m ? m.value * Math.pow(10, m.unit) : null;
      };
      const weightKg = v(1);
      const fatPct = v(6);
      const fatMassKg = v(8);
      const leanMassKg = v(5);
      const diastolic = v(9);
      const systolic = v(10);
      // Skip empty groups (shouldn't happen, but guard against API drift).
      if (weightKg == null && fatPct == null && diastolic == null && systolic == null && fatMassKg == null && leanMassKg == null) continue;
      out.bodyComposition!.push({
        recordedAt,
        // body_composition.weight is stored in pounds.
        weight: weightKg != null ? weightKg * 2.20462 : null,
        bodyFatPercent: fatPct,
        fatMassLb: fatMassKg != null ? fatMassKg * 2.20462 : null,
        leanMassLb: leanMassKg != null ? leanMassKg * 2.20462 : null,
        systolicBp: systolic != null ? Math.round(systolic) : null,
        diastolicBp: diastolic != null ? Math.round(diastolic) : null,
      });
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 401) throw e;
    log(`wearables: withings measure failed: ${(e as Error).message}`, "wearables");
  }
  onProgress?.(50);

  // Sleep summary
  try {
    const startYmd = since.toISOString().slice(0, 10);
    const endYmd = new Date().toISOString().slice(0, 10);
    const sleepUrl = `https://wbsapi.withings.net/v2/sleep?action=getsummary&startdateymd=${startYmd}&enddateymd=${endYmd}&data_fields=total_sleep_time`;
    const sleepResp = await authedJson(sleepUrl, token) as {
      status?: number;
      body?: { series?: Array<{ date: string; data?: { total_sleep_time?: number } }> };
    };
    if (sleepResp.status === 0) {
      for (const s of sleepResp.body?.series ?? []) {
        const tst = s.data?.total_sleep_time;
        if (!s.date || !tst) continue;
        out.biometrics.push({
          recordedDate: s.date,
          sleepHours: tst / 3600,
          raw: { withingsSleep: s } as Record<string, unknown>,
        });
      }
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 401) throw e;
    log(`wearables: withings sleep failed: ${(e as Error).message}`, "wearables");
  }
  onProgress?.(100);

  return out;
}

/**
 * Strava — pulls the athlete's recent activities and emits one workout
 * per activity. Distance is converted to miles, moving time to minutes.
 * Avg HR is folded into the human-readable notes line so the activity
 * feed surfaces it without needing a new column.
 */
async function fetchStravaWindow(token: string, _since: Date, onProgress?: ProgressCallback): Promise<ProviderPayload> {
  const after = Math.floor(_since.getTime() / 1000);
  // Paginate the activities endpoint — Strava caps `per_page` at 200, and
  // an active cyclist can easily log 90+ activities in a 90-day window.
  // Without this loop the backfill would silently truncate after the
  // first page. Hard-cap the total page count so a misconfigured
  // `since` can't fan out into hundreds of requests.
  const PER_PAGE = 200;
  const MAX_PAGES = 5; // 1000 activities is more than any 90-day window
  type StravaActivity = {
    id: number;
    name?: string;
    type?: string;        // legacy
    sport_type?: string;  // canonical (Run, Ride, Swim, ...)
    start_date?: string;
    moving_time?: number; // seconds
    distance?: number;    // meters
    average_heartrate?: number;
    max_heartrate?: number;
    total_elevation_gain?: number;
    // Strava's "Relative Effort" — their TRIMP/TSS-equivalent. Only
    // populated when the athlete recorded HR. We prefer this over our
    // own approximation when present.
    suffer_score?: number;
  };
  const acts: StravaActivity[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=${PER_PAGE}&page=${page}`;
    const batch = await authedJson(url, token) as StravaActivity[];
    if (!batch || batch.length === 0) break;
    acts.push(...batch);
    // Coarse progress: assume ~1-2 pages typical, scale to 80% by the
    // last realistic page, leaving the final 20% for the per-activity
    // workout-write loop in writeProviderPayload.
    onProgress?.(Math.min(80, Math.round((page / MAX_PAGES) * 80)));
    if (batch.length < PER_PAGE) break;
  }
  const workouts: NonNullable<ProviderPayload["workouts"]> = [];
  for (const a of acts ?? []) {
    if (!a.id || !a.start_date) continue;
    const completedAt = new Date(a.start_date);
    const minutes = a.moving_time ? Math.round(a.moving_time / 60) : null;
    const sport = (a.sport_type || a.type || "Workout").toString();

    // TSS-equivalent. Two paths:
    //  1) Strava already computed Relative Effort (`suffer_score`) — use it.
    //  2) We have avg HR + duration — compute an hrTSS approximation
    //     using a Banister-style intensity factor relative to a default
    //     max HR of 190 (we don't have the user's true max from this
    //     endpoint). Formula: tss ≈ (duration_hr * (avgHR/maxHR)^2 * 100).
    //     This collapses to ~the published hrTSS scale and is good
    //     enough for trend-line ranking in the activity feed.
    let tss: number | null = null;
    let tssSource: "strava_relative_effort" | "approx_hr" | null = null;
    if (typeof a.suffer_score === "number" && a.suffer_score > 0) {
      tss = Math.round(a.suffer_score);
      tssSource = "strava_relative_effort";
    } else if (a.average_heartrate && a.moving_time) {
      const maxHr = a.max_heartrate && a.max_heartrate > a.average_heartrate ? a.max_heartrate : 190;
      const intensity = Math.min(1, a.average_heartrate / maxHr);
      tss = Math.round((a.moving_time / 3600) * intensity * intensity * 100);
      tssSource = "approx_hr";
    }

    const parts: string[] = [a.name || sport];
    if (minutes != null) parts.push(`${minutes} min`);
    if (a.distance && a.distance > 0) parts.push(`${(a.distance / 1609.344).toFixed(2)} mi`);
    if (a.average_heartrate) parts.push(`avg HR ${Math.round(a.average_heartrate)}`);
    if (tss != null) {
      parts.push(tssSource === "strava_relative_effort" ? `TSS ${tss}` : `TSS ~${tss}`);
    }
    workouts.push({
      externalId: String(a.id),
      completedAt,
      duration: minutes,
      notes: `Strava: ${parts.join(" · ")}`,
      sessionType: "cardio",
    });
  }
  onProgress?.(100);
  return { biometrics: [], workouts };
}

/**
 * Fitbit — pulls per-day steps + RHR (activities/date), nightly sleep
 * total + stage breakdown, and HRV (RMSSD). Each metric is a separate
 * endpoint that takes a single YYYY-MM-DD; we iterate from `since` to
 * today (capped at 7 to avoid blowing the rate limit during backfill).
 */
async function fetchFitbitWindow(token: string, since: Date, onProgress?: ProgressCallback): Promise<ProviderPayload> {
  const out: ProviderPayload = { biometrics: [] };
  const start = new Date(since);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  if (start.getTime() > end.getTime()) return out;
  const startYmd = start.toISOString().slice(0, 10);
  const endYmd = end.toISOString().slice(0, 10);

  // Per-date accumulator so steps / RHR / sleep / HRV from the four
  // separate range endpoints below merge into one biometric row per
  // calendar day before we hand off to writeProviderPayload.
  type FitbitRow = Partial<InsertBiometric> & { raw: Record<string, unknown> };
  const byDate = new Map<string, FitbitRow>();
  const touch = (date: string): FitbitRow => {
    let row = byDate.get(date);
    if (!row) { row = { recordedDate: date, raw: {} }; byDate.set(date, row); }
    return row;
  };

  // 1) Steps — single time-series request returns the whole window.
  // Fitbit doesn't cap activities/steps range length so 90 days is one call.
  try {
    const steps = await authedJson(`https://api.fitbit.com/1/user/-/activities/steps/date/${startYmd}/${endYmd}.json`, token) as {
      "activities-steps"?: Array<{ dateTime: string; value: string }>;
    };
    for (const s of steps["activities-steps"] ?? []) {
      const v = Number(s.value);
      if (!Number.isFinite(v) || v <= 0) continue;
      const row = touch(s.dateTime);
      row.steps = v;
      row.raw.steps = v;
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 401) throw e;
    log(`wearables: fitbit steps failed: ${(e as Error).message}`, "wearables");
  }
  onProgress?.(20);

  // 2) Resting HR — same shape as steps.
  try {
    const heart = await authedJson(`https://api.fitbit.com/1/user/-/activities/heart/date/${startYmd}/${endYmd}.json`, token) as {
      "activities-heart"?: Array<{ dateTime: string; value?: { restingHeartRate?: number } }>;
    };
    for (const h of heart["activities-heart"] ?? []) {
      const rhr = h.value?.restingHeartRate;
      if (rhr == null) continue;
      const row = touch(h.dateTime);
      row.restingHrBpm = rhr;
      row.raw.restingHr = rhr;
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 401) throw e;
    log(`wearables: fitbit heart failed: ${(e as Error).message}`, "wearables");
  }
  onProgress?.(45);

  // 3) Sleep — range endpoint returns one entry per night with a stage
  // breakdown. Use minutesAsleep (excludes wake/restless time) so the
  // hours number matches what the Fitbit app surfaces.
  try {
    const sleep = await authedJson(`https://api.fitbit.com/1.2/user/-/sleep/date/${startYmd}/${endYmd}.json`, token) as {
      sleep?: Array<{ dateOfSleep?: string; minutesAsleep?: number; levels?: { summary?: Record<string, { minutes?: number }> } }>;
    };
    for (const s of sleep.sleep ?? []) {
      if (!s.dateOfSleep || !s.minutesAsleep || s.minutesAsleep <= 0) continue;
      const row = touch(s.dateOfSleep);
      // Multiple sleep entries per night are possible (e.g. naps). Sum
      // them so the daily total reflects total sleep, matching the
      // single-day fetcher's previous behavior.
      row.sleepHours = (row.sleepHours ?? 0) + s.minutesAsleep / 60;
      if (s.levels?.summary) row.raw.sleepStages = s.levels.summary;
    }
  } catch (e) {
    const status = (e as Error & { status?: number }).status;
    if (status === 401) throw e;
    log(`wearables: fitbit sleep failed: ${(e as Error).message}`, "wearables");
  }
  onProgress?.(70);

  // 4) HRV — Fitbit caps the HRV range endpoint at 30 days per request,
  // so we walk the window in 30-day chunks. Older devices (pre Charge 5)
  // return 404; treat that as no-data, not an error.
  const HRV_CHUNK_MS = 30 * DAY_MS;
  const totalSpanMs = end.getTime() - start.getTime();
  let chunkIdx = 0;
  const totalChunks = Math.max(1, Math.ceil(totalSpanMs / HRV_CHUNK_MS));
  for (let chunkStart = start.getTime(); chunkStart <= end.getTime(); chunkStart += HRV_CHUNK_MS) {
    chunkIdx++;
    const chunkEnd = Math.min(chunkStart + HRV_CHUNK_MS - DAY_MS, end.getTime());
    const a = new Date(chunkStart).toISOString().slice(0, 10);
    const b = new Date(chunkEnd).toISOString().slice(0, 10);
    try {
      const hrv = await authedJson(`https://api.fitbit.com/1/user/-/hrv/date/${a}/${b}.json`, token) as {
        hrv?: Array<{ dateTime?: string; value?: { dailyRmssd?: number } }>;
      };
      for (const h of hrv.hrv ?? []) {
        const rmssd = h.value?.dailyRmssd;
        if (!h.dateTime || rmssd == null) continue;
        const row = touch(h.dateTime);
        row.hrvMs = rmssd;
        row.raw.hrv = rmssd;
      }
    } catch (e) {
      const status = (e as Error & { status?: number }).status;
      if (status === 401) throw e;
      // 404 = device doesn't report HRV; 429 already retried inside authedJson.
    }
    onProgress?.(70 + Math.round((chunkIdx / totalChunks) * 30));
  }

  for (const row of Array.from(byDate.values())) {
    if (row.steps != null || row.restingHrBpm != null || row.sleepHours != null || row.hrvMs != null) {
      out.biometrics.push(row);
    }
  }
  onProgress?.(100);
  return out;
}

// Task #398 — After biometrics land for the user, refresh sleep_logs rows
// for any dates whose biometrics carry sleep data so the Sleep Hub shows
// last-night metrics without waiting for an external trigger. Failures
// here are non-fatal — the wearables sync itself succeeded.
async function syncSleepLogsForDates(userId: string, dates: string[]): Promise<void> {
  if (dates.length === 0) return;
  try {
    const { syncSleepFromBiometrics } = await import("./sleep-service");
    for (const d of dates) {
      try { await syncSleepFromBiometrics(userId, d); }
      catch (e) { log(`wearables: sleep_logs sync failed ${userId}/${d}: ${(e as Error).message}`, "wearables"); }
    }
  } catch (e) {
    log(`wearables: sleep-service import failed: ${(e as Error).message}`, "wearables");
  }
}

async function writeDemoBiometric(userId: string, source: WearableProvider): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const seed = (userId.charCodeAt(0) + new Date().getDate()) % 30;
  const data: InsertBiometric = {
    userId,
    source,
    recordedDate: today,
    hrvMs: 55 + seed * 0.5,
    restingHrBpm: 56 + (seed % 6),
    sleepHours: 6.5 + (seed % 5) * 0.3,
    recoveryScore: 60 + (seed % 25),
    raw: { demo: true, generatedAt: new Date().toISOString() },
  };
  await storage.upsertBiometric(data);
}

let pollHandle: NodeJS.Timeout | null = null;
export function startWearablePoller(intervalMs: number = 6 * 60 * 60 * 1000): void {
  if (pollHandle) return;
  if (process.env.NODE_ENV === "test") return;
  log(`wearables: poller scheduling every ${Math.round(intervalMs / 60000)}m`, "wearables");
  setTimeout(() => pollAll().catch(e => log(`wearables: initial poll failed ${e.message}`, "wearables")), 60 * 1000);
  pollHandle = setInterval(() => {
    pollAll().catch(e => log(`wearables: poll failed ${e.message}`, "wearables"));
  }, intervalMs);
}

async function pollAll(): Promise<void> {
  const { db } = await import("./db");
  const { wearableConnections } = await import("@shared/schema");
  const conns = await db.select().from(wearableConnections);
  let synced = 0;
  for (const c of conns) {
    if (c.status !== "connected") continue;
    if (c.lastSyncAt && Date.now() - new Date(c.lastSyncAt).getTime() < DAY_MS / 4) continue;
    try {
      synced += await syncConnectionData(c.userId, c.provider as WearableProvider);
    } catch (e) {
      log(`wearables: sync error ${c.provider}/${c.userId}: ${(e as Error).message}`, "wearables");
    }
  }
  if (synced > 0) log(`wearables: synced ${synced} samples across ${conns.length} connections`, "wearables");
}
