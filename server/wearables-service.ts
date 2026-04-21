import { storage } from "./storage";
import { log } from "./index";
import type { WearableProvider, InsertBiometric } from "@shared/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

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

/**
 * Exchange an OAuth authorization code for access/refresh tokens against the
 * provider's token endpoint. Returns empty object on any failure so the
 * caller can still record a connection in degraded mode.
 */
export async function exchangeOAuthCode(
  provider: WearableProvider,
  code: string,
  redirectUri: string,
): Promise<{ accessToken?: string; refreshToken?: string; expiresAt?: Date | null }> {
  if (provider === "garmin") {
    const id = process.env.GARMIN_CLIENT_ID;
    const secret = process.env.GARMIN_CLIENT_SECRET;
    if (!id || !secret) return {};
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: id,
      client_secret: secret,
      redirect_uri: redirectUri,
    });
    const resp = await fetch("https://diauth.garmin.com/di-oauth2-service/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!resp.ok) throw new Error(`garmin token exchange ${resp.status}`);
    const json = await resp.json() as { access_token: string; refresh_token?: string; expires_in?: number };
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: json.expires_in ? new Date(Date.now() + json.expires_in * 1000) : null,
    };
  }
  if (provider === "whoop") {
    const id = process.env.WHOOP_CLIENT_ID;
    const secret = process.env.WHOOP_CLIENT_SECRET;
    if (!id || !secret) return {};
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: id,
      client_secret: secret,
      redirect_uri: redirectUri,
    });
    const resp = await fetch("https://api.prod.whoop.com/oauth/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!resp.ok) throw new Error(`whoop token exchange ${resp.status}`);
    const json = await resp.json() as { access_token: string; refresh_token?: string; expires_in?: number };
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: json.expires_in ? new Date(Date.now() + json.expires_in * 1000) : null,
    };
  }
  return {};
}

export function getProviderStatus() {
  return Object.values(WEARABLE_PROVIDER_CONFIGS).map(p => ({
    id: p.id,
    label: p.label,
    configured: p.configured,
    requiresOAuth: p.id === "garmin" || p.id === "whoop",
  }));
}

/**
 * Polls provider APIs for fresh biometrics and writes to the `biometrics` table.
 * In dev / when creds are missing, writes lightweight synthetic samples for
 * connected providers so the alert engine and UI have something to display.
 */
export async function syncConnectionData(userId: string, provider: WearableProvider): Promise<number> {
  const conn = await storage.getWearableConnection(userId, provider);
  if (!conn || conn.status !== "connected") return 0;

  if (provider === "garmin" || provider === "whoop") {
    const cfg = WEARABLE_PROVIDER_CONFIGS[provider];
    // Demo mode only when truly unconfigured (no provider keys *or* no token
    // captured at OAuth time). Connected users still see a sample so the UI
    // can be exercised without live data.
    if (!cfg.configured || !conn.accessToken) {
      await storage.upsertWearableConnection({
        ...conn,
        lastSyncAt: new Date(),
        lastError: "Provider keys not configured — using demo sample",
      });
      await writeDemoBiometric(userId, provider);
      return 1;
    }
    try {
      const sample = provider === "whoop"
        ? await fetchWhoopLatest(conn.accessToken)
        : await fetchGarminLatest(conn.accessToken);
      if (sample) {
        await storage.upsertBiometric({ ...sample, userId, source: provider });
        await storage.upsertWearableConnection({ ...conn, lastSyncAt: new Date(), lastError: null });
        return 1;
      }
      // No data returned (e.g. user hasn't worn device today) — record sync
      // success without writing a biometric.
      await storage.upsertWearableConnection({ ...conn, lastSyncAt: new Date(), lastError: null });
      return 0;
    } catch (e) {
      const err = (e as Error).message;
      log(`wearables: live fetch failed (${provider}): ${err}`, "wearables");
      await storage.upsertWearableConnection({ ...conn, lastSyncAt: new Date(), lastError: err });
      return 0;
    }
  }
  return 0;
}

/**
 * WHOOP v1 cycles endpoint returns the most recent recovery + sleep cycle.
 * We pluck HRV, resting HR, sleep hours, and a recovery score (0-100).
 */
async function fetchWhoopLatest(token: string): Promise<Partial<InsertBiometric> | null> {
  const resp = await fetch("https://api.prod.whoop.com/developer/v1/recovery?limit=1", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) throw new Error(`whoop ${resp.status}`);
  const json = await resp.json() as { records?: Array<{ score?: { hrv_rmssd_milli?: number; resting_heart_rate?: number; recovery_score?: number }; created_at?: string }> };
  const r = json.records?.[0];
  if (!r) return null;
  return {
    recordedDate: (r.created_at || new Date().toISOString()).slice(0, 10),
    hrvMs: r.score?.hrv_rmssd_milli ?? null,
    restingHrBpm: r.score?.resting_heart_rate ?? null,
    recoveryScore: r.score?.recovery_score ?? null,
    raw: r as Record<string, unknown>,
  };
}

/**
 * Garmin Health API daily wellness summary. Endpoint shape varies by partner
 * agreement; we read HRV + sleep + RHR from the standard wellness payload.
 */
async function fetchGarminLatest(token: string): Promise<Partial<InsertBiometric> | null> {
  const today = new Date();
  const start = Math.floor(today.setHours(0, 0, 0, 0) / 1000);
  const end = Math.floor(Date.now() / 1000);
  const resp = await fetch(`https://apis.garmin.com/wellness-api/rest/dailies?uploadStartTimeInSeconds=${start}&uploadEndTimeInSeconds=${end}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) throw new Error(`garmin ${resp.status}`);
  const records = await resp.json() as Array<{ calendarDate?: string; restingHeartRateInBeatsPerMinute?: number; sleepingTimeInSeconds?: number; averageHrvInMilliseconds?: number; steps?: number }>;
  const r = records?.[0];
  if (!r) return null;
  return {
    recordedDate: r.calendarDate || new Date().toISOString().slice(0, 10),
    hrvMs: r.averageHrvInMilliseconds ?? null,
    restingHrBpm: r.restingHeartRateInBeatsPerMinute ?? null,
    sleepHours: r.sleepingTimeInSeconds ? r.sleepingTimeInSeconds / 3600 : null,
    raw: r as Record<string, unknown>,
  };
}

async function writeDemoBiometric(userId: string, source: WearableProvider): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  // Deterministic-ish sample so the UI feels alive without being misleading.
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
