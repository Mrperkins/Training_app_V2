// Daily Synthesis service — gathers every domain signal for one athlete and
// runs the pure `synthesize()` fusion, then persists the result.
//
// This is the I/O wrapper around `shared/daily-synthesis.ts`. It deliberately
// reuses the SAME engines the rest of the app uses (readiness, energy
// availability, pain triage output, sleep score, cycle phase, circadian) so
// the synthesis can never disagree with the individual cards — it's the same
// numbers, fused. Idempotent: one row per (user, local date), upserted.

import { storage } from "./storage";
import { db } from "./db";
import { computeReadinessForUser } from "./readiness-engine";
import { labelForLocation } from "./pain-triage";
import { computeCyclePhase } from "@shared/cycle-phase";
import {
  synthesize,
  type DailySynthesis,
  type DailySynthesisSignals,
  type EATier,
  type PainOutcome,
  type CircadianSeverity,
} from "@shared/daily-synthesis";

function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const PAIN_SEVERITY_RANK: Record<PainOutcome, number> = {
  train_around: 0,
  reduce_load: 1,
  rest: 2,
  see_professional: 3,
};

/**
 * Gather all signals for the user, fuse them, and upsert today's synthesis row.
 * Best-effort on every signal — a failure in any one engine degrades that
 * signal to null rather than blocking the whole synthesis.
 */
export async function computeDailySynthesisForUser(
  userId: string,
  today: Date = new Date(),
): Promise<DailySynthesis> {
  const date = localDateKey(today);
  const profile = await storage.getUserProfile(userId);

  // ── Readiness (HRV × ACWR) ────────────────────────────────────────────
  let readinessVerdict: DailySynthesisSignals["readinessVerdict"] = "unknown";
  let readinessReasons: string[] = [];
  let acwr: number | null = null;
  try {
    const r = await computeReadinessForUser(userId, today);
    readinessVerdict = r.verdict;
    readinessReasons = r.reasons;
    acwr = r.acwr;
  } catch (err) {
    console.error("[synthesis] readiness failed for", userId, err);
  }

  // ── Energy availability (latest persisted snapshot) ───────────────────
  let eaTier: EATier | null = null;
  try {
    const snap = await storage.getLatestEnergyAvailabilitySnapshot(userId);
    if (snap && snap.tier && snap.tier !== "insufficient_data") {
      eaTier = snap.tier as EATier;
    }
  } catch (err) {
    console.error("[synthesis] EA snapshot failed for", userId, err);
  }

  // ── Active pain (most severe outcome wins) ────────────────────────────
  let painOutcome: PainOutcome | null = null;
  let painLocationLabel: string | null = null;
  let painAlternativeModalities: string[] = [];
  try {
    const active = await storage.getActivePainReports(userId);
    for (const rep of active) {
      const out = rep.outcome as PainOutcome;
      if (painOutcome == null || PAIN_SEVERITY_RANK[out] > PAIN_SEVERITY_RANK[painOutcome]) {
        painOutcome = out;
        painLocationLabel = labelForLocation(rep.location);
        painAlternativeModalities = rep.modificationsApplied?.alternativeModalities ?? [];
      }
    }
  } catch (err) {
    console.error("[synthesis] pain reports failed for", userId, err);
  }

  // ── Sleep (latest composite score) ────────────────────────────────────
  let sleepScore: number | null = null;
  try {
    const latest = await storage.getLatestSleepLog(userId);
    if (latest && latest.score != null) sleepScore = latest.score;
  } catch (err) {
    console.error("[synthesis] sleep failed for", userId, err);
  }

  // ── Cycle phase (only when opted in) ──────────────────────────────────
  let cyclePhase: DailySynthesisSignals["cyclePhase"] = null;
  try {
    if (profile?.cycleTrackingOptIn && profile.sex === "female") {
      const log = await storage.getLatestMenstrualCycleLog(userId);
      const periodStartDate = log?.periodStartDate ?? log?.logDate ?? null;
      if (periodStartDate) {
        const res = computeCyclePhase({
          periodStartDate,
          cycleLengthDays: log?.cycleLengthDays ?? null,
          today,
        });
        cyclePhase = res.phase;
      }
    }
  } catch (err) {
    console.error("[synthesis] cycle phase failed for", userId, err);
  }

  // ── Circadian severity (recorded on the latest daily check-in) ────────
  let circadianSeverity: CircadianSeverity | null = null;
  try {
    const latestCheckIn = await storage.getLatestCheckIn(userId);
    const sev = latestCheckIn?.circadianSeverity;
    if (sev === "none" || sev === "mild" || sev === "severe") circadianSeverity = sev;
  } catch (err) {
    console.error("[synthesis] circadian failed for", userId, err);
  }

  // ── Forced-deload window ──────────────────────────────────────────────
  const forcedDeloadActive = !!(
    profile?.forcedDeloadUntil && new Date(profile.forcedDeloadUntil).getTime() >= today.getTime()
  );

  // ── Days since last completed workout ─────────────────────────────────
  let daysSinceLastWorkout: number | null = null;
  try {
    const logs = await storage.getAllWorkoutLogs(userId);
    const completed = logs
      .filter(l => l.completedAt)
      .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime());
    if (completed.length) {
      const ms = today.getTime() - completed[0].completedAt!.getTime();
      daysSinceLastWorkout = Math.max(0, Math.floor(ms / (24 * 60 * 60 * 1000)));
    }
  } catch (err) {
    console.error("[synthesis] workout recency failed for", userId, err);
  }

  // ── Hydration vs goal (mirrors the /api/hydration goal heuristic) ─────
  let hydrationPct: number | null = null;
  try {
    const entries = await storage.getHydrationLogsForDate(userId, date);
    if (entries.length) {
      const totalMl = entries.reduce((s, e) => s + e.amountMl, 0);
      const weightLb = profile?.currentWeightLb ?? null;
      let goalMl = weightLb ? Math.round((weightLb * 0.453592 * 35) / 50) * 50 : 2500;
      goalMl = Math.max(2000, goalMl);
      hydrationPct = Math.round((totalMl / goalMl) * 100) / 100;
    }
  } catch (err) {
    console.error("[synthesis] hydration failed for", userId, err);
  }

  const signals: DailySynthesisSignals = {
    readinessVerdict,
    readinessReasons,
    acwr,
    eaTier,
    pathway: profile?.pathway ?? null,
    painOutcome,
    painLocationLabel,
    painAlternativeModalities,
    cyclePhase,
    circadianSeverity,
    sleepScore,
    daysSinceLastWorkout,
    forcedDeloadActive,
    hydrationPct,
  };

  const result = synthesize(signals, date);

  try {
    await storage.upsertDailySynthesis({
      userId,
      synthesisDate: date,
      headline: result.headline,
      priority: result.priority,
      payload: result,
    });
  } catch (err) {
    console.error("[synthesis] persist failed for", userId, err);
  }

  return result;
}

/**
 * Daily scheduler — precompute synthesis for every athlete so the coach roster
 * and athlete dashboard read a warm row. Mirrors the readiness auto-deload
 * scan cadence. Best-effort per user.
 */
export async function scanAllAthletesForSynthesis(today: Date = new Date()): Promise<number> {
  let count = 0;
  try {
    // Mirror the readiness auto-deload scan: walk onboarded profiles (a
    // pathway being set is the "has onboarded" heuristic). Pure perf filter.
    const { userProfiles } = await import("@shared/schema");
    const all = await db.select().from(userProfiles);
    for (const profile of all) {
      if (!profile?.userId) continue;
      try {
        await computeDailySynthesisForUser(profile.userId, today);
        count++;
      } catch (err) {
        console.error("[synthesis] scan failed for", profile.userId, err);
      }
    }
  } catch (err) {
    console.error("[synthesis] scan bootstrap failed:", err);
  }
  return count;
}

export function startDailySynthesisScheduler(intervalMs: number = 24 * 60 * 60 * 1000): void {
  // Kick once shortly after boot, then on the daily cadence.
  setTimeout(() => { void scanAllAthletesForSynthesis(); }, 90_000);
  setInterval(() => { void scanAllAthletesForSynthesis(); }, intervalMs);
}
