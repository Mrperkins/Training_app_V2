// Daily Synthesis service — gathers every domain signal for one athlete and
// runs the pure `synthesize()` fusion, then persists the result.
//
// This is the I/O wrapper around `shared/daily-synthesis.ts`. It deliberately
// reuses the same unified user context and downstream engines as the rest of
// the app so readiness, sleep, cycle, pain, recovery, and training decisions
// cannot drift into separate feature islands. Idempotent: one row per
// (user, local date), upserted.

import { storage } from "./storage";
import { db } from "./db";
import { buildUserContext } from "./user-context";
import { labelForLocation } from "./pain-triage";
import { clearancePending } from "./training-clearance";
import { isCheckInForDate, mergeReadiness, subjectiveWellness } from "@shared/subjective-wellness";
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
 * Best-effort on secondary signals — a failure in any one optional domain
 * degrades that signal to null rather than blocking the whole synthesis.
 *
 * The unified UserContext is the canonical source for profile, readiness,
 * sleep, cycle, check-in/circadian state, and forced-deload state. This keeps
 * the synthesis aligned with progression, coach alerts, and AI prompt builders.
 */
export async function computeDailySynthesisForUser(
  userId: string,
  today: Date = new Date(),
): Promise<DailySynthesis> {
  const date = localDateKey(today);
  const ctx = await buildUserContext(userId, { asOf: today });
  const profile = ctx.profile;

  // ── Readiness (canonical unified-context result) ───────────────────────
  // Today's check-in is the athlete's own report of how they slept and
  // feel. It feeds readiness alongside HRV/ACWR (worse verdict wins), so a
  // rough morning changes the plan even without a wearable.
  const objectiveVerdict: DailySynthesisSignals["readinessVerdict"] =
    ctx.readiness?.verdict ?? "unknown";
  const todaysCheckIn = isCheckInForDate(ctx.latestCheckIn?.recordedAt, date, localDateKey) ? ctx.latestCheckIn : null;
  const wellness = subjectiveWellness(todaysCheckIn);
  const readinessVerdict = mergeReadiness(objectiveVerdict, wellness.verdict);
  const readinessReasons: string[] = [
    ...(ctx.readiness?.reasons ?? []),
    ...(wellness.verdict === "caution" || wellness.verdict === "stop" ? [`Check-in: ${wellness.reasons.join(", ")}`] : []),
  ];
  const acwr: number | null = ctx.readiness?.acwr ?? null;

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
  // Keep the full active-report query here because UserContext intentionally
  // bounds recentPainReports to a lookback window, while an older unresolved
  // pain report may still need to affect today's synthesis.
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

  // ── Sleep / cycle / circadian from canonical UserContext ──────────────
  const sleepScore: number | null = ctx.latestSleepLog?.score ?? null;
  const cyclePhase: DailySynthesisSignals["cyclePhase"] = ctx.cyclePhase;

  let circadianSeverity: CircadianSeverity | null = null;
  const sev = ctx.latestCheckIn?.circadianSeverity;
  if (sev === "none" || sev === "mild" || sev === "severe") circadianSeverity = sev;

  // ── Forced-deload window from canonical UserContext ───────────────────
  const forcedDeloadActive = ctx.inForcedDeload;

  // ── Days since last completed workout ─────────────────────────────────
  // Preserve the unbounded lookup so long lapses (> UserContext's normal
  // workload window) still produce an accurate days-since-last-workout value.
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

  // ── Flagged health screen nobody has cleared ──────────────────────────
  // Not best-effort: if this can't be read, the plan must not say "train".
  const medicalClearancePending = await clearancePending(userId);

  const signals: DailySynthesisSignals = {
    medicalClearancePending,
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

  const result: DailySynthesis = {
    ...synthesize(signals, date),
    inputs: { checkedInToday: !!todaysCheckIn, objectiveReadiness: objectiveVerdict !== "unknown" },
  };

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
