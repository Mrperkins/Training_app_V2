/**
 * server/wearables-service.ts
 *
 * Wearable-integration adapter (Garmin / Whoop / Oura / Apple Health). Periodic poller normalizes incoming data into the wearable_metrics table.
 */

import { storage } from "./storage";
import { log } from "./index";
import { db } from "./db";
import { sql } from "drizzle-orm";
import type { WearableProvider, InsertBiometric, WearableConnection } from "@shared/schema";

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
      // user.metrics covers weight + body composition + BP; user.sleepevents
      // covers sleep summaries. ECG / temperature / activity workouts are
      // intentionally out of scope (see task spec).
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
    };
  }
  // Strava returns absolute `expires_at` (unix seconds) instead of
  // expires_in; honor either.
  if (provider === "strava" && typeof raw.expires_at === "number") {
    return {
      accessToken: raw.access_token,
      refreshToken: raw.refresh_token,
      expiresAt: new Date(raw.expires_at * 1000),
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
    const err = `token refresh failed: ${(e as Error).message}`;
    log(`wearables: ${err}`, "wearables");
    await storage.upsertWearableConnection({ ...conn, lastSyncAt: new Date(), lastError: err });
    return 0;
  }

  const since = new Date(Date.now() - DAY_MS);
  const fetcher = pickFetcher(provider);

  let samples: Array<Partial<InsertBiometric>>;
  try {
    samples = await fetcher(active.accessToken!, since, userId);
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
        samples = await fetcher(active.accessToken!, since, userId);
      } catch (retryErr) {
        const err = (retryErr as Error).message;
        log(`wearables: live fetch retry failed (${provider}): ${err}`, "wearables");
        await storage.upsertWearableConnection({ ...active, lastSyncAt: new Date(), lastError: err });
        return 0;
      }
    } else {
      const err = (e as Error).message;
      log(`wearables: live fetch failed (${provider}): ${err}`, "wearables");
      await storage.upsertWearableConnection({ ...active, lastSyncAt: new Date(), lastError: err });
      return 0;
    }
  }

  // Merge per-date samples (e.g. WHOOP returns separate recovery + sleep
  // records) so we end up with one row per (date, source) and don't clobber
  // fields written from a different endpoint in the same window.
  const byDate = new Map<string, Partial<InsertBiometric>>();
  for (const s of samples) {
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
      bpSystolic: s.bpSystolic ?? null,
      bpDiastolic: s.bpDiastolic ?? null,
      weightLb: s.weightLb ?? null,
      bodyFatPercent: s.bodyFatPercent ?? null,
      steps: s.steps ?? null,
      raw: (s.raw as Record<string, unknown>) ?? null,
    });
    if (s.sleepHours != null) sleepDates.push(date);
  }
  // Task #398 — refresh derived sleep_logs rows for any dates that came back
  // with sleep data so the Sleep Hub reflects last night without delay.
  await syncSleepLogsForDates(userId, sleepDates);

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
  windowDays: number = 7,
): Promise<number> {
  const conn = await storage.getWearableConnection(userId, provider);
  if (!conn) return 0;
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

  const since = new Date(Date.now() - windowDays * DAY_MS);
  const fetcher = pickFetcher(provider);
  let active = conn;
  try {
    active = await ensureFreshToken(conn);
    const samples = await fetcher(active.accessToken!, since, userId);
    const byDate = new Map<string, Partial<InsertBiometric>>();
    for (const s of samples) {
      if (!s.recordedDate) continue;
      const prev = byDate.get(s.recordedDate) || {};
      byDate.set(s.recordedDate, mergeSample(prev, s));
    }
    for (const [date, s] of Array.from(byDate.entries())) {
      await storage.upsertBiometric({
        userId,
        source: provider,
        recordedDate: date,
        hrvMs: s.hrvMs ?? null,
        restingHrBpm: s.restingHrBpm ?? null,
        sleepHours: s.sleepHours ?? null,
        recoveryScore: s.recoveryScore ?? null,
        bpSystolic: s.bpSystolic ?? null,
        bpDiastolic: s.bpDiastolic ?? null,
        weightLb: s.weightLb ?? null,
        bodyFatPercent: s.bodyFatPercent ?? null,
        steps: s.steps ?? null,
        raw: (s.raw as Record<string, unknown>) ?? null,
      });
    }
    const now = new Date();
    await storage.upsertWearableConnection({
      ...active,
      lastSyncAt: now,
      lastSuccessfulSyncAt: now,
      lastError: null,
      backfillStatus: "complete",
      backfillCompletedAt: now,
    });
    log(`wearables: backfilled ${byDate.size} day(s) for ${provider}/${userId}`, "wearables");
    return byDate.size;
  } catch (e) {
    const err = (e as Error).message;
    log(`wearables: backfill failed (${provider}/${userId}): ${err}`, "wearables");
    await storage.upsertWearableConnection({
      ...active,
      lastSyncAt: new Date(),
      lastError: err,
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
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) {
    const err = new Error(`${resp.status} ${resp.statusText}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return resp.json();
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

type WindowFetcher = (token: string, since: Date, userId: string) => Promise<Array<Partial<InsertBiometric>>>;
function pickFetcher(provider: OAuthProvider): WindowFetcher {
  switch (provider) {
    case "whoop": return fetchWhoopWindow;
    case "oura": return fetchOuraWindow;
    case "garmin": return fetchGarminWindow;
    case "withings": return fetchWithingsWindow;
    case "strava": return fetchStravaWindow;
    case "fitbit": return fetchFitbitWindow;
  }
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

/**
 * Withings Measure + Sleep API. Pulls weight + body composition + BP from
 * the measure endpoint and total sleep duration from the v2 sleep summary.
 * Body-comp readings are *also* written to body_composition (the page
 * reads from there); BP + sleep land on biometrics.
 */
async function fetchWithingsWindow(
  token: string,
  since: Date,
  userId: string,
): Promise<Array<Partial<InsertBiometric>>> {
  const startUnix = Math.floor(since.getTime() / 1000);
  const endUnix = Math.floor(Date.now() / 1000);
  const out: Array<Partial<InsertBiometric>> = [];

  // Withings measure types we care about (see Withings dev docs):
  //   1=weight kg, 4=height m, 5=fat-free mass kg, 6=fat-ratio %,
  //   8=fat-mass-weight kg, 9=diastolic mmHg, 10=systolic mmHg.
  const meastypes = "1,5,6,8,9,10";
  let measureBody: any = null;
  try {
    const resp = await fetch(
      `https://wbsapi.withings.net/measure?action=getmeas&meastypes=${meastypes}&category=1&startdate=${startUnix}&enddate=${endUnix}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!resp.ok) {
      const e = new Error(`withings measure ${resp.status}`) as Error & { status?: number };
      e.status = resp.status;
      throw e;
    }
    const j = await resp.json() as { status?: number; body?: any };
    if (j.status === 0) measureBody = j.body;
  } catch (e) {
    if ((e as Error & { status?: number }).status === 401) throw e;
    log(`wearables: withings measure failed: ${(e as Error).message}`, "wearables");
  }

  // Per-day aggregation: keep the most recent reading on each calendar
  // day so the dashboard reflects "this morning's weigh-in" rather than
  // an averaged blob.
  const dayBuckets = new Map<string, {
    weightKg?: number; fatFreeKg?: number; fatRatio?: number; fatMassKg?: number;
    sysMmHg?: number; diaMmHg?: number; ts: number;
  }>();
  for (const grp of measureBody?.measuregrps ?? []) {
    const ts = Number(grp.date) * 1000;
    if (!Number.isFinite(ts)) continue;
    const date = new Date(ts).toISOString().slice(0, 10);
    const bucket = dayBuckets.get(date) ?? { ts: 0 };
    if (ts < bucket.ts) continue; // keep the latest reading of the day
    bucket.ts = ts;
    for (const m of grp.measures ?? []) {
      const value = Number(m.value) * Math.pow(10, Number(m.unit ?? 0));
      switch (Number(m.type)) {
        case 1: bucket.weightKg = value; break;
        case 5: bucket.fatFreeKg = value; break;
        case 6: bucket.fatRatio = value; break;
        case 8: bucket.fatMassKg = value; break;
        case 9: bucket.diaMmHg = value; break;
        case 10: bucket.sysMmHg = value; break;
      }
    }
    dayBuckets.set(date, bucket);
  }

  const KG_TO_LB = 2.20462;
  for (const [date, b] of Array.from(dayBuckets.entries())) {
    const weightLb = b.weightKg != null ? b.weightKg * KG_TO_LB : undefined;
    const fatMassLb = b.fatMassKg != null ? b.fatMassKg * KG_TO_LB : undefined;
    const leanMassLb = b.fatFreeKg != null ? b.fatFreeKg * KG_TO_LB : undefined;
    out.push({
      recordedDate: date,
      weightLb: weightLb ?? null,
      bodyFatPercent: b.fatRatio ?? null,
      bpSystolic: b.sysMmHg ? Math.round(b.sysMmHg) : null,
      bpDiastolic: b.diaMmHg ? Math.round(b.diaMmHg) : null,
      raw: { withings_measure: b } as Record<string, unknown>,
    });

    // Side-effect: mirror the body-comp reading into body_composition so
    // the body-composition page picks it up. Skip when nothing body-comp
    // was captured (BP-only readings shouldn't create empty rows).
    if (weightLb != null || fatMassLb != null || leanMassLb != null || b.fatRatio != null) {
      try {
        // Dedupe by (user, source, calendar day) — sync windows overlap
        // (live: 24h, backfill: 7d) so without this guard each sync would
        // append a fresh body_composition row for the same morning weigh-in.
        // Stamp recorded_at with the actual measurement timestamp so
        // backfilled history doesn't all collapse to "now".
        const measuredAt = new Date(b.ts);
        const dupCheck = await db.execute(sql`
          SELECT 1 FROM body_composition
          WHERE user_id = ${userId}
            AND source = 'withings'
            AND date(recorded_at) = ${date}
          LIMIT 1
        `);
        if ((dupCheck as any).rows?.length || (dupCheck as any).length) {
          // already imported this day's reading — skip
        } else {
          await db.execute(sql`
            INSERT INTO body_composition
              (user_id, recorded_at, weight, body_fat_percent, fat_mass_lb, lean_mass_lb, source)
            VALUES (
              ${userId}, ${measuredAt.toISOString()},
              ${weightLb ?? null}, ${b.fatRatio ?? null},
              ${fatMassLb ?? null}, ${leanMassLb ?? null}, 'withings'
            )
          `);
        }
      } catch (err) {
        log(`wearables: withings body_composition write failed ${userId}/${date}: ${(err as Error).message}`, "wearables");
      }
    }
  }

  // Sleep summary v2 — total sleep duration in seconds per night.
  try {
    const startymd = since.toISOString().slice(0, 10);
    const endymd = new Date().toISOString().slice(0, 10);
    const resp = await fetch(
      `https://wbsapi.withings.net/v2/sleep?action=getsummary&startdateymd=${startymd}&enddateymd=${endymd}&data_fields=total_sleep_time,hr_average`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (resp.ok) {
      const j = await resp.json() as { status?: number; body?: any };
      for (const series of j.body?.series ?? []) {
        const date = String(series.date || "").slice(0, 10);
        if (!date) continue;
        const totalSec = Number(series.data?.total_sleep_time);
        const hrAvg = Number(series.data?.hr_average);
        out.push({
          recordedDate: date,
          sleepHours: Number.isFinite(totalSec) ? totalSec / 3600 : null,
          restingHrBpm: Number.isFinite(hrAvg) ? Math.round(hrAvg) : null,
          raw: { withings_sleep: series } as Record<string, unknown>,
        });
      }
    }
  } catch (e) {
    log(`wearables: withings sleep failed: ${(e as Error).message}`, "wearables");
  }

  return out;
}

/**
 * Strava activities — pulls the trailing window of athlete activities and
 * mirrors each into workout_logs so the activity feed picks them up. The
 * fetcher returns no biometric samples (Strava doesn't ship daily HRV /
 * RHR / sleep); workout-log writes happen as a side-effect.
 */
async function fetchStravaWindow(
  token: string,
  since: Date,
  userId: string,
): Promise<Array<Partial<InsertBiometric>>> {
  const after = Math.floor(since.getTime() / 1000);
  const list = await authedJson(
    `https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=50`,
    token,
  ) as Array<{
    id?: number;
    name?: string;
    type?: string;
    sport_type?: string;
    start_date?: string;
    elapsed_time?: number;
    moving_time?: number;
    distance?: number;
    average_heartrate?: number;
    max_heartrate?: number;
    suffer_score?: number;
  }>;

  for (const a of list ?? []) {
    if (!a.id || !a.start_date) continue;
    const durationMin = Math.max(0, Math.round((a.moving_time ?? a.elapsed_time ?? 0) / 60));
    const km = a.distance ? a.distance / 1000 : null;
    const sport = a.sport_type || a.type || "Activity";
    // Marker token in notes serves as a stable dedupe key — sync runs
    // overlap (live: 24h, backfill: 7d) and Strava activity IDs never
    // change, so a notes-LIKE check is enough to keep imports idempotent
    // without adding a new column.
    const stravaTag = `[strava:${a.id}]`;
    const noteParts = [
      `Imported from Strava: ${sport}`,
      a.name ? `"${a.name}"` : null,
      km != null ? `${km.toFixed(2)} km` : null,
      a.average_heartrate ? `avg HR ${Math.round(a.average_heartrate)} bpm` : null,
      a.suffer_score != null ? `TSS ≈ ${Math.round(a.suffer_score)}` : null,
      stravaTag,
    ].filter(Boolean).join(" · ");

    try {
      const existing = await db.execute(sql`
        SELECT 1 FROM workout_logs
        WHERE user_id = ${userId}
          AND session_type = 'imported_strava'
          AND notes LIKE ${'%' + stravaTag + '%'}
        LIMIT 1
      `);
      if ((existing as any).rows?.length || (existing as any).length) continue;

      await storage.createWorkoutLog({
        userId,
        userProgramId: null,
        programWorkoutId: null,
        completedAt: new Date(a.start_date),
        duration: durationMin,
        notes: noteParts,
        sessionType: "imported_strava",
        adaptedSessionType: `strava_${sport.toLowerCase()}`,
        startedAt: new Date(a.start_date),
        isFinished: true,
      } as any);
    } catch (err) {
      log(`wearables: strava workout_log write failed ${userId}/${a.id}: ${(err as Error).message}`, "wearables");
    }
  }

  return [];
}

/**
 * Fitbit Web API — daily summaries for steps, RHR, HRV, and sleep. One
 * request per metric per day; we walk the day window since `since` so
 * backfill covers a full week without hammering the API on the live path.
 */
async function fetchFitbitWindow(
  token: string,
  since: Date,
  _userId: string,
): Promise<Array<Partial<InsertBiometric>>> {
  const out: Array<Partial<InsertBiometric>> = [];
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const start = new Date(since); start.setUTCHours(0, 0, 0, 0);
  const days: string[] = [];
  for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  // Cap the per-call walk so a misconfigured `since` can't fan out into
  // hundreds of requests on the live sync path.
  const window = days.slice(-8);

  for (const date of window) {
    const sample: Partial<InsertBiometric> = { recordedDate: date };
    try {
      const summary = await authedJson(
        `https://api.fitbit.com/1/user/-/activities/date/${date}.json`,
        token,
      ) as { summary?: { steps?: number; restingHeartRate?: number } };
      if (summary.summary?.steps != null) sample.steps = summary.summary.steps;
      if (summary.summary?.restingHeartRate != null) {
        sample.restingHrBpm = summary.summary.restingHeartRate;
      }
      sample.raw = { ...(sample.raw || {}), fitbit_activity: summary } as Record<string, unknown>;
    } catch (e) {
      if ((e as Error & { status?: number }).status === 401) throw e;
    }

    try {
      const sleep = await authedJson(
        `https://api.fitbit.com/1.2/user/-/sleep/date/${date}.json`,
        token,
      ) as { summary?: { totalMinutesAsleep?: number; stages?: { deep?: number; light?: number; rem?: number; wake?: number } } };
      if (sleep.summary?.totalMinutesAsleep != null) {
        sample.sleepHours = sleep.summary.totalMinutesAsleep / 60;
      }
      sample.raw = { ...(sample.raw || {}), fitbit_sleep: sleep } as Record<string, unknown>;
    } catch (e) {
      if ((e as Error & { status?: number }).status === 401) throw e;
    }

    try {
      const hrv = await authedJson(
        `https://api.fitbit.com/1/user/-/hrv/date/${date}.json`,
        token,
      ) as { hrv?: Array<{ value?: { dailyRmssd?: number } }> };
      const rmssd = hrv.hrv?.[0]?.value?.dailyRmssd;
      if (rmssd != null) sample.hrvMs = rmssd;
      sample.raw = { ...(sample.raw || {}), fitbit_hrv: hrv } as Record<string, unknown>;
    } catch (e) {
      // 404 = HRV not available for this date (expected on older devices /
      // un-synced days). Silent skip; only re-throw on auth failure.
      if ((e as Error & { status?: number }).status === 401) throw e;
    }

    if (sample.steps != null || sample.restingHrBpm != null
        || sample.sleepHours != null || sample.hrvMs != null) {
      out.push(sample);
    }
  }

  return out;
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
