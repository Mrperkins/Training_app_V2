// Task #270 — Server-side readiness orchestrator.
//
// Pulls the trailing 30 days of biometrics (for HRV) and 35 days of completed
// workout logs (for ACWR), composes them into the pure `computeReadiness()`
// in `shared/hrv-readiness.ts`, and exposes one helper that emits the
// "Stop"-verdict deload through the existing coach approvals queue.
//
// The pattern intentionally mirrors `progression-engine.ts:scanDeloadsForClient`
// — same `progressionSuggestions` table, same conflict-on-pending unique
// constraint — so the coach inbox treats the row identically. The only thing
// that changes is `suggestionType: "hrv_acwr_deload"` (vs the existing
// "deload"), which the coach UI inspects for a distinct chip.

import { storage } from "./storage";
import {
  computeReadiness,
  type HrvSample,
  type ReadinessResult,
  type WorkloadSample,
} from "@shared/hrv-readiness";

const DAY_MS = 24 * 60 * 60 * 1000;

function isoDay(d: Date): string {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    .toISOString().slice(0, 10);
}

/** Fetches HRV + workload samples and runs the readiness model for one user. */
export async function computeReadinessForUser(userId: string, today: Date = new Date()): Promise<ReadinessResult> {
  // Trailing 30 days for HRV (need today + 7-day baseline).
  const hrvSince = isoDay(new Date(today.getTime() - 30 * DAY_MS));
  const biometrics = await storage.getBiometricsForUser(userId, hrvSince);

  // We collapse multiple wearable readings on the same date by taking the
  // most recent (the storage method already orders by date desc — so the
  // first one we see for each date wins).
  const seen = new Set<string>();
  const hrvSamples: HrvSample[] = [];
  for (const row of biometrics) {
    if (!row.hrvMs || !row.recordedDate) continue;
    if (seen.has(row.recordedDate)) continue;
    seen.add(row.recordedDate);
    hrvSamples.push({ date: row.recordedDate, hrvMs: row.hrvMs });
  }

  // Trailing 35 days of completed workout logs → daily sum(sets * reps).
  const workloadSince = today.getTime() - 35 * DAY_MS;
  const allLogs = await storage.getAllWorkoutLogs(userId);
  const recentLogs = allLogs.filter(l => l.completedAt && l.completedAt.getTime() >= workloadSince);
  const dayLoads = new Map<string, number>();
  for (const log of recentLogs) {
    const sets = await storage.getSetLogs(log.id);
    const day = isoDay(log.completedAt!);
    let dayLoad = 0;
    for (const s of sets) {
      if (!s.completed || !s.reps) continue;
      // sets * reps per completed set = 1 * reps (each set log row IS one set).
      dayLoad += s.reps;
    }
    dayLoads.set(day, (dayLoads.get(day) ?? 0) + dayLoad);
  }
  const workloadSamples: WorkloadSample[] = Array.from(dayLoads.entries()).map(([date, load]) => ({ date, load }));

  return computeReadiness({ hrvSamples, workloadSamples, today });
}

/**
 * Emits a "hrv_acwr_deload" progression suggestion for every exercise the
 * client trained in the last 6 sessions, scaled down by `volumeReductionPct`.
 * Mirrors `scanDeloadsForClient` in progression-engine. Returns the number of
 * suggestions actually inserted (skipping any that would violate the
 * pending-unique constraint).
 *
 * The note attributes the recommendation to the platform AI — never to the
 * cycle. This is the "by design by the AI" framing the coach surfaces.
 */
export async function emitReadinessDeload(opts: {
  coachUserId: string;
  clientUserId: string;
  triggeredBy: string;     // userId of whoever clicked "recommend deload"
  readiness: ReadinessResult;
  volumeReductionPct?: number;
}): Promise<{ suggestionsCreated: number; alertCreated: boolean }> {
  const { coachUserId, clientUserId, readiness, triggeredBy } = opts;
  const reduction = Math.max(10, Math.min(50, opts.volumeReductionPct ?? 25));

  // 1) Coach alert (idempotent on open alerts of the same type)
  let alertCreated = false;
  try {
    const existing = await storage.findOpenAlertByTypeClient(coachUserId, clientUserId, "hrv_acwr_deload");
    if (!existing) {
      await storage.createCoachAlert({
        coachUserId,
        clientUserId,
        type: "hrv_acwr_deload",
        severity: readiness.verdict === "stop" ? "high" : "medium",
        message: `AI deload recommended (manual): ${readiness.coachSummary}`,
        suggestedAction: `Reduce training volume by ${reduction}% for 5–7 days`,
        payload: {
          verdict: readiness.verdict,
          lnRmssdZ: readiness.lnRmssdZ,
          acwr: readiness.acwr,
          reasons: readiness.reasons,
          triggeredBy,
        },
        resolved: false,
      });
      alertCreated = true;
    }
  } catch (err) {
    console.error("[readiness/deload] coach alert insert failed:", (err as Error).message);
  }

  // 2) Per-exercise reduced-volume suggestions
  const allLogs = await storage.getAllWorkoutLogs(clientUserId);
  const completedLogs = allLogs.filter(l => l.completedAt).slice(0, 6);
  const allExercises = await storage.getExercises();
  const exMap = new Map(allExercises.map(e => [e.id, e]));
  const exerciseSets = new Map<number, { count: number; name: string }>();
  for (const log of completedLogs) {
    const sets = await storage.getSetLogs(log.id);
    for (const s of sets) {
      if (!s.completed) continue;
      const ex = exMap.get(s.exerciseId);
      if (!ex) continue;
      const cur = exerciseSets.get(s.exerciseId) ?? { count: 0, name: ex.name };
      exerciseSets.set(s.exerciseId, { count: cur.count + 1, name: cur.name });
    }
  }

  // Coach-neutral reasoning. Never references cycle or HRV details — just AI.
  const reasoning = `AI-recommended deload: ${readiness.coachSummary} Sets reduced by ${reduction}% — keep all weights identical.`;
  let suggestionsCreated = 0;
  for (const [exerciseId, { count, name }] of exerciseSets.entries()) {
    const sessions = Math.min(6, completedLogs.length) || 1;
    const avgSetsPerSession = Math.max(1, Math.round(count / sessions));
    const proposedSets = Math.max(1, Math.round(avgSetsPerSession * (1 - reduction / 100)));
    try {
      await storage.createProgressionSuggestion({
        coachUserId,
        clientUserId,
        programExerciseId: null,
        exerciseId,
        liftLabel: name,
        suggestionType: "hrv_acwr_deload",
        currentWeight: null,
        currentReps: null,
        currentSets: avgSetsPerSession,
        proposedWeight: null,
        proposedReps: null,
        proposedSets,
        reasoning,
        confidence: 85,
        status: "pending",
        edited: false,
        reEvaluateAfter: new Date(Date.now() + 7 * DAY_MS),
      });
      suggestionsCreated++;
    } catch (err: any) {
      // 23xxx == Postgres unique-violation; an open suggestion already exists.
      if (!String(err?.code).startsWith("23")) {
        console.error("[readiness/deload] progression suggestion insert failed:", err?.message);
      }
    }
  }

  return { suggestionsCreated, alertCreated };
}
