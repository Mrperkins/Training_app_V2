/**
 * server/coach-churn-risk.ts
 *
 * Daily churn-risk scorer for a coach's client roster. Combines adherence, mood, and missed-session signals into a 0–1 risk score.
 */

import { storage } from "./storage";
import { log } from "./index";
import type {
  InsertChurnRiskSnapshot,
  ChurnRiskLevel,
  ChurnSignal,
  ChurnSignalKey,
  ChurnSignalSeverity,
} from "@shared/schema";

// ──────────────────────────────────────────────────────────────────────────────
// Task #273 — Per-client churn risk scoring (rule-based, no ML)
// ──────────────────────────────────────────────────────────────────────────────
// Compares each client's recent rolling adherence (last 14 days) against the
// median of their own four prior 14-day windows (days 14..70 ago) for four
// behavioural signals: workouts logged, meals logged, wearable syncs, and
// session feedback responses (daily check-ins). Each signal scores 0/1/2pts
// (mild / moderate / severe drop) and the total maps to Low / Medium / High.
//
// This is deliberately surface-level — no ML, no automated outreach. The
// snapshot is persisted by the scheduled scanner so the badge / triage list /
// drill-down panel never recomputes on every render.

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_WINDOW_DAYS = 14;
const HISTORY_WINDOWS = 4; // 4 × 14d = 56d of history → days 14..70 ago
const MIN_TENURE_DAYS = 28; // need ≥ 2 complete windows of history to score

// Severity thresholds on the proportional drop (recent vs historical median).
const SEVERE_DROP = -0.6;
const MODERATE_DROP = -0.3;
export type SignalKey = ChurnSignalKey;
export type SignalSeverity = ChurnSignalSeverity;
export type { ChurnSignal };
export interface ChurnRiskResult {
  riskLevel: ChurnRiskLevel;
  score: number;
  insufficientData: boolean;
  signals: ChurnSignal[];
}

const SIGNAL_LABELS: Record<SignalKey, string> = {
  workouts: "Workouts logged",
  meals: "Meals logged",
  wearables: "Wearable syncs",
  checkins: "Session feedback",
};

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Bucket an array of timestamps into RECENT_WINDOW_DAYS-wide windows starting
 * from `now`. Window 0 = last 14d, window 1 = days 14..28, etc. Returns count
 * per window for windows 0..HISTORY_WINDOWS (inclusive — index 0 is "recent").
 */
function bucketByWindows(timestamps: number[], now: number): number[] {
  const windowMs = RECENT_WINDOW_DAYS * DAY_MS;
  const buckets = new Array(HISTORY_WINDOWS + 1).fill(0);
  for (const ts of timestamps) {
    const ageMs = now - ts;
    if (ageMs < 0) continue; // future timestamps (clock skew) — skip
    const idx = Math.floor(ageMs / windowMs);
    if (idx >= 0 && idx <= HISTORY_WINDOWS) {
      buckets[idx] += 1;
    }
  }
  return buckets;
}

function classify(recent: number, historicalMedian: number): {
  severity: SignalSeverity;
  deltaPct: number;
} {
  // No baseline → can't classify (insufficient_data path covers this).
  if (historicalMedian <= 0) {
    return { severity: "none", deltaPct: 0 };
  }
  const deltaPct = (recent - historicalMedian) / historicalMedian;
  if (deltaPct <= SEVERE_DROP) return { severity: "severe", deltaPct };
  if (deltaPct <= MODERATE_DROP) return { severity: "moderate", deltaPct };
  return { severity: "none", deltaPct };
}

function severityPoints(s: SignalSeverity): number {
  return s === "severe" ? 2 : s === "moderate" ? 1 : 0;
}

function levelFromScore(score: number): ChurnRiskLevel {
  if (score >= 4) return "high";
  if (score >= 2) return "medium";
  return "low";
}

function describeSignal(s: ChurnSignal): string {
  if (s.historicalMedian <= 0) {
    return `No prior baseline for ${s.label.toLowerCase()}`;
  }
  if (s.severity === "none") {
    if (s.deltaPct >= 0) {
      return `${s.label} steady or up vs typical (${s.recentCount} this 14d)`;
    }
    return `${s.label} ${Math.round(Math.abs(s.deltaPct) * 100)}% below typical (${s.recentCount} vs median ${s.historicalMedian.toFixed(0)})`;
  }
  const dropPct = Math.round(Math.abs(s.deltaPct) * 100);
  return `${s.label} ${dropPct}% below typical (${s.recentCount} this 14d vs median ${s.historicalMedian.toFixed(0)})`;
}

/**
 * Compute the latest churn-risk score for a single client using their own
 * historical median as the baseline. Pure function — does NOT persist; the
 * caller (scanner / API) writes the snapshot.
 */
export async function computeChurnRiskForClient(
  clientUserId: string,
  joinedAt: Date | string | null,
): Promise<ChurnRiskResult> {
  const now = Date.now();

  // Tenure gate: < 28 days of relationship → not enough history to compare.
  const tenureMs = joinedAt ? now - new Date(joinedAt).getTime() : 0;
  const tenureDays = Math.floor(tenureMs / DAY_MS);

  // Pull each signal's event timestamps over the trailing 70d window.
  const sinceMs = now - (HISTORY_WINDOWS + 1) * RECENT_WINDOW_DAYS * DAY_MS;
  const sinceDate = new Date(sinceMs).toISOString().slice(0, 10);

  const [workouts, allMeals, allCheckins, biometrics] = await Promise.all([
    storage.getAllWorkoutLogs(clientUserId),
    storage.getAllNutritionLogs(clientUserId),
    storage.getDailyCheckIns(clientUserId),
    storage.getBiometricsForUser(clientUserId, sinceDate),
  ]);

  const workoutTs = workouts
    .map((w) => (w.completedAt ? new Date(w.completedAt).getTime() : 0))
    .filter((t) => t > 0 && t >= sinceMs);
  // Meals: use logDate (YYYY-MM-DD). Falls back to createdAt when present.
  const mealTs = allMeals
    .map((m) => {
      if (m.logDate) {
        const t = new Date(`${m.logDate}T12:00:00Z`).getTime();
        return Number.isFinite(t) ? t : 0;
      }
      const t = m.createdAt ? new Date(m.createdAt).getTime() : 0;
      return t;
    })
    .filter((t) => t > 0 && t >= sinceMs);
  const checkinTs = allCheckins
    .map((c) => (c.recordedAt ? new Date(c.recordedAt).getTime() : 0))
    .filter((t) => t > 0 && t >= sinceMs);
  const wearableTs = biometrics
    .map((b) => {
      if (b.recordedDate) {
        const t = new Date(`${b.recordedDate}T12:00:00Z`).getTime();
        return Number.isFinite(t) ? t : 0;
      }
      return 0;
    })
    .filter((t) => t > 0 && t >= sinceMs);

  function buildSignal(key: SignalKey, ts: number[]): ChurnSignal {
    const buckets = bucketByWindows(ts, now);
    const recent = buckets[0];
    const history = buckets.slice(1, HISTORY_WINDOWS + 1);
    const histMedian = median(history);
    const { severity, deltaPct } = classify(recent, histMedian);
    const sig: ChurnSignal = {
      key,
      label: SIGNAL_LABELS[key],
      recentCount: recent,
      historicalMedian: Math.round(histMedian * 10) / 10,
      deltaPct: Math.round(deltaPct * 100) / 100,
      severity,
      detail: "",
    };
    sig.detail = describeSignal(sig);
    return sig;
  }

  const signals: ChurnSignal[] = [
    buildSignal("workouts", workoutTs),
    buildSignal("meals", mealTs),
    buildSignal("wearables", wearableTs),
    buildSignal("checkins", checkinTs),
  ];

  // Insufficient data: still in onboarding window OR every signal lacks a
  // baseline. We surface "Low (insufficient data)" so coaches can tell new
  // clients apart from genuinely low-risk veterans.
  const allBaselinesEmpty = signals.every((s) => s.historicalMedian <= 0);
  const insufficientData = tenureDays < MIN_TENURE_DAYS || allBaselinesEmpty;

  if (insufficientData) {
    return { riskLevel: "low", score: 0, insufficientData: true, signals };
  }

  const score = signals.reduce((s, sig) => s + severityPoints(sig.severity), 0);
  const riskLevel = levelFromScore(score);
  return { riskLevel, score, insufficientData: false, signals };
}

/**
 * Refresh and persist churn-risk snapshots for every client of a single coach.
 * Returns the list of refreshed (clientUserId, level) pairs.
 */
export async function scanCoachChurnRisk(
  coachUserId: string,
): Promise<Array<{ clientUserId: string; riskLevel: ChurnRiskLevel; score: number }>> {
  const clients = await storage.getCoachClients(coachUserId);
  const results: Array<{ clientUserId: string; riskLevel: ChurnRiskLevel; score: number }> = [];
  for (const c of clients) {
    try {
      const res = await computeChurnRiskForClient(c.clientUserId, c.joinedAt);
      const insert: InsertChurnRiskSnapshot = {
        coachUserId,
        clientUserId: c.clientUserId,
        riskLevel: res.riskLevel,
        score: res.score,
        insufficientData: res.insufficientData,
        signals: res.signals,
      };
      await storage.upsertChurnRiskSnapshot(insert);
      results.push({ clientUserId: c.clientUserId, riskLevel: res.riskLevel, score: res.score });
    } catch (e) {
      log(`churn-risk: error scoring client ${c.clientUserId}: ${(e as Error).message}`, "churn-risk");
    }
  }
  return results;
}

/**
 * Refresh churn-risk snapshots across every coach's roster. Called on the
 * same 15-minute cadence as the alert engine so the badge/list never lag the
 * underlying behavioural signals by more than one cycle.
 */
export async function scanAllCoachesChurnRisk(): Promise<void> {
  const { db } = await import("./db");
  const { coachProfiles } = await import("@shared/schema");
  const coaches = await db.select().from(coachProfiles);
  let highCount = 0;
  let totalScored = 0;
  for (const coach of coaches) {
    try {
      const r = await scanCoachChurnRisk(coach.coachUserId);
      totalScored += r.length;
      highCount += r.filter((x) => x.riskLevel === "high").length;
    } catch (e) {
      log(`churn-risk: error scanning coach ${coach.coachUserId}: ${(e as Error).message}`, "churn-risk");
    }
  }
  log(`churn-risk: scored ${totalScored} clients across ${coaches.length} coaches; ${highCount} high-risk`, "churn-risk");
}
