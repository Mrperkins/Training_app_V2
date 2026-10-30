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
import { db } from "./db";
import {
  computeReadiness,
  type HrvSample,
  type ReadinessResult,
  type WorkloadSample,
} from "@shared/hrv-readiness";
import type { CyclePhase, UserContext } from "@shared/types/user-context";
import type { PainReport, SupplementLog } from "@shared/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Keys of known stimulant supplements for the annotation check. */
const STIMULANT_KEYS = new Set(["caffeine", "pre_workout", "pre-workout", "ephedrine", "guarana"]);
/** Categories that flag a supplement as a stimulant. */
const STIMULANT_CATEGORIES = new Set(["stimulant", "pre-workout"]);

function isStimulantSupplement(key: string | null | undefined, category?: string | null): boolean {
  if (key && STIMULANT_KEYS.has(key.toLowerCase().replace(/-/g, "_"))) return true;
  if (category && STIMULANT_CATEGORIES.has(category.toLowerCase())) return true;
  return false;
}

function isoDay(d: Date): string {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    .toISOString().slice(0, 10);
}

/** Optional pre-fetched context to avoid re-querying when called from an engine. */
export type ReadinessCtxHint = Pick<UserContext,
  "recentPainReports" | "cyclePhase" | "recentSupplementLogs" | "lutealSymptomSeverity" | "activeSupplements"
>;

/** Fetches HRV + workload samples and runs the readiness model for one user. */
export async function computeReadinessForUser(
  userId: string,
  today: Date = new Date(),
  ctxHint?: ReadinessCtxHint,
): Promise<ReadinessResult> {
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
  // Task #398 — Sleep Optimization Hub. The readiness model is HRV-driven,
  // but the spec requires the sleep SCORE itself to feed readiness so that
  // manual sleep logs (duration + hygiene + self-rated quality, often with
  // no HRV reading at all) can still nudge the verdict for athletes who
  // don't own a recovery-grade wearable.
  //
  // Approach: every sleep_log row is mapped to a same-day HRV sample.
  // - If the row carries a real hrvMs reading, use it verbatim (and let it
  //   take precedence over the biometrics row for that date — sleep_logs
  //   are the canonical per-night surface for this user).
  // - Otherwise, derive a sleep-score-anchored HRV proxy: anchor to the
  //   user's biometrics-only HRV mean (or 50 ms when none exists yet) and
  //   shift it by (score − 70) × 0.4 ms — a 30-pt sleep delta moves HRV
  //   ~12 ms, comparable to a healthy day-over-day swing. The proxy is
  //   gated to scores ≥ 30 (real signal) and bounded to [25, 120] ms so
  //   one bad night can't crash the baseline. This keeps the verdict
  //   honest while letting the Sleep Hub directly influence readiness.
  const sleepLogs = await storage.getSleepLogsSince(userId, hrvSince);
  const realHrvValues = hrvSamples.map(s => s.hrvMs);
  const hrvAnchor = realHrvValues.length
    ? realHrvValues.reduce((a, b) => a + b, 0) / realHrvValues.length
    : 50;
  for (const log of sleepLogs) {
    if (!log.date) continue;
    // sleep_logs always win for their date — they're the canonical surface
    // and a manual edit is the user's most recent statement of truth. We
    // remove any biometrics-derived sample we already pushed for the date
    // before adding the log-derived one.
    if (log.hrvMs) {
      if (seen.has(log.date)) {
        const idx = hrvSamples.findIndex(s => s.date === log.date);
        if (idx >= 0) hrvSamples.splice(idx, 1);
      }
      hrvSamples.push({ date: log.date, hrvMs: log.hrvMs });
      seen.add(log.date);
      continue;
    }
    if (log.score == null || log.score < 30) continue;
    if (seen.has(log.date)) continue; // don't override a real HRV reading
    const proxy = Math.max(25, Math.min(120, hrvAnchor + (log.score - 70) * 0.4));
    hrvSamples.push({ date: log.date, hrvMs: proxy });
    seen.add(log.date);
  }

  // Trailing 35 days of completed workout logs → daily sum(sets * reps).
  const workloadSince = today.getTime() - 56 * DAY_MS;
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

  const base = computeReadiness({ hrvSamples, workloadSamples, today });

  // ── Contextual modifiers (require ctxHint; skip when called standalone) ──

  // Pain gate: a severe active pain report overrides verdict to "stop".
  const painReports: PainReport[] = ctxHint?.recentPainReports ?? [];
  const seventyTwoHoursAgo = today.getTime() - 3 * DAY_MS;
  const severePain = painReports.find(p =>
    p.severity != null && p.severity >= 7 &&
    p.resolvedAt == null &&
    p.createdAt != null && new Date(p.createdAt).getTime() >= seventyTwoHoursAgo,
  );
  if (severePain && base.verdict !== "stop") {
    const reasons = [...(base.reasons ?? []), "severe_pain_gate"];
    return { ...base, verdict: "stop", reasons };
  }

  // Cycle phase modifier: luteal phase with high symptom severity lowers verdict.
  const cyclePhase: CyclePhase | null = ctxHint?.cyclePhase ?? null;
  const lutealSev = ctxHint?.lutealSymptomSeverity ?? null;
  if (cyclePhase === "luteal" && typeof lutealSev === "number" && lutealSev >= 3) {
    const reasons = [...(base.reasons ?? []), "cycle_phase_adjustment"];
    if (base.verdict === "green") return { ...base, verdict: "caution", reasons };
    if (base.verdict === "caution") return { ...base, verdict: "stop", reasons };
  }

  // Stimulant annotation: informational only, does not change verdict.
  // Join supplement logs to activeSupplements to resolve the supplementKey.
  const supplementLogs: SupplementLog[] = ctxHint?.recentSupplementLogs ?? [];
  const activeSupplementsMap = new Map(
    (ctxHint?.activeSupplements ?? []).map(s => [s.id, s]),
  );
  const sixHoursAgo = today.getTime() - 6 * 60 * 60 * 1000;
  const stimulantRecent = supplementLogs.some(s => {
    if (!s.takenAt) return false;
    const takenMs = new Date(s.takenAt).getTime();
    if (takenMs < sixHoursAgo) return false;
    const sup = activeSupplementsMap.get(s.userSupplementId);
    return isStimulantSupplement(sup?.supplementKey ?? null);
  });
  if (stimulantRecent && !(base.reasons ?? []).includes("stimulant_within_6h")) {
    const reasons = [...(base.reasons ?? []), "stimulant_within_6h"];
    return { ...base, reasons };
  }

  return base;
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

// ── Task #280 — Daily HRV × ACWR auto-deload scan ──────────────────────────
// Spec: "When low-HRV × high-ACWR co-occur, automatically schedule a deload
// week and notify the athlete." This is the autonomous trigger. The existing
// `emitReadinessDeload` is the manual coach path; here we re-use it whenever
// the verdict is "stop" AND the absolute ACWR is in the danger zone (>1.5,
// the canonical injury-spike threshold). Idempotency: skip athletes who
// already have a pending hrv_acwr_deload progression suggestion OR who got
// one in the last 7 days, so the scheduler is safe to re-run hourly/daily.

const AUTO_DELOAD_ACWR_THRESHOLD = 1.5;
// Co-occurrence requirement: low HRV (readiness.autonomic !== "ok") is the
// autonomic half of the trigger and MUST be checked alongside the load
// threshold, so a one-off load spike with normal HRV never force-deloads.
const AUTO_DELOAD_COOLDOWN_DAYS = 7;
const AUTO_DELOAD_NOTIFICATION_TYPE = "hrv_auto_deload";

/**
 * Returns true when this athlete already has either an open hrv_acwr_deload
 * suggestion OR a recent (≤7d) one — meaning we should NOT emit again.
 * Coachless athletes (no suggestions exist for them) always pass this gate;
 * cooldown for them is enforced via the client-notification side instead.
 */
async function hasRecentAutoDeload(clientUserId: string, today: Date): Promise<boolean> {
  // The progression-suggestion table has a unique constraint on
  // (clientUserId, exerciseId, status='pending') — so as long as a
  // pending hrv_acwr_deload row exists for any exercise, we treat the
  // athlete as already-deloaded and skip. We sample one coach link to
  // look up suggestions. If the athlete is coachless, fall through.
  const coachRel = await storage.getClientCoach(clientUserId);
  if (!coachRel) return false;
  const recent = await storage.getProgressionSuggestionsForCoach(coachRel.coachUserId, {
    clientUserId,
    limit: 50,
  });
  const cutoffMs = today.getTime() - AUTO_DELOAD_COOLDOWN_DAYS * DAY_MS;
  return recent.some(r => {
    if (r.suggestionType !== "hrv_acwr_deload") return false;
    if (r.status === "pending") return true;
    const created = r.createdAt ? new Date(r.createdAt).getTime() : 0;
    return created >= cutoffMs;
  });
}

/**
 * Notification cooldown for coachless athletes (and as a belt-and-braces
 * second layer for coached ones too). Looks at recent client_notifications
 * of type "hrv_auto_deload" and returns true if any was emitted in the last
 * AUTO_DELOAD_COOLDOWN_DAYS days.
 */
async function hasRecentAutoDeloadNotification(userId: string, today: Date): Promise<boolean> {
  try {
    const notifs = await storage.getClientNotifications(userId, { limit: 30 });
    const cutoffMs = today.getTime() - AUTO_DELOAD_COOLDOWN_DAYS * DAY_MS;
    return notifs.some(n => {
      if (n.type !== AUTO_DELOAD_NOTIFICATION_TYPE) return false;
      const created = n.createdAt ? new Date(n.createdAt).getTime() : 0;
      return created >= cutoffMs;
    });
  } catch {
    return false;
  }
}

/**
 * Scans every athlete profile, computes readiness, and triggers an auto
 * deload + athlete notification when the low-HRV × high-ACWR co-occurrence
 * threshold is hit. Returns the count of athletes processed and triggered.
 * Designed to be called from a daily scheduler — must be idempotent.
 */
export async function scanAllAthletesForAutoDeload(today: Date = new Date()): Promise<{
  scanned: number;
  triggered: number;
}> {
  const { userProfiles } = await import("@shared/schema");
  // Only scan profiles that have actually onboarded (heuristic: a pathway
  // is set). HRV-vacuum profiles get null verdicts anyway, so this is a
  // pure perf filter — never a correctness one.
  const all = await db.select().from(userProfiles);
  let scanned = 0;
  let triggered = 0;
  for (const profile of all) {
    if (!profile?.userId) continue;
    scanned++;
    try {
      const readiness = await computeReadinessForUser(profile.userId, today);
      // Explicit co-occurrence gate per spec: low HRV AND high ACWR.
      // We do NOT rely on `verdict === "stop"` here because that verdict
      // can be reached by ACWR alone (severe spike >1.8) or by HRV alone
      // (≥2σ drop) — neither of which is the co-occurrence the auto-
      // deload trigger is meant to catch. Both signals must be present
      // for this scheduler to take an action against the athlete's plan.
      // Autonomic half: the HRV flag from computeReadiness (SWC on the
      // 7-day average once a baseline exists; provisional z-score before).
      if (readiness.autonomic === "ok") continue;
      if (readiness.acwr == null || readiness.acwr <= AUTO_DELOAD_ACWR_THRESHOLD) continue;

      // Idempotency gates — both must clear.
      if (await hasRecentAutoDeload(profile.userId, today)) {
        continue;
      }
      if (await hasRecentAutoDeloadNotification(profile.userId, today)) {
        continue;
      }

      // Mandatory deload window — written FIRST so even if downstream
      // coach-suggestion or notification writes fail, the athlete's
      // workout prescription endpoint will still cap their next 7 days
      // of prescribed weight (see /api/exercises/:id/progression). This
      // is the "actually enforced" half of the trigger.
      const { eq: eqOp } = await import("drizzle-orm");
      const { userProfiles: profilesTbl } = await import("@shared/schema");
      const deloadUntil = new Date(today.getTime() + AUTO_DELOAD_COOLDOWN_DAYS * DAY_MS);
      try {
        await db.update(profilesTbl)
          .set({ forcedDeloadUntil: deloadUntil })
          .where(eqOp(profilesTbl.userId, profile.userId));
      } catch (forcedErr) {
        console.error(`[readiness/auto-deload] forced-deload write failed for ${profile.userId}:`, (forcedErr as Error).message);
        // If we can't write the forced-deload window we have no real
        // enforcement, so skip the rest of the side-effects and let the
        // next scan retry. This keeps the "we scheduled a deload" copy
        // truthful.
        continue;
      }
      void import("./plan-change-log").then(({ logPlanChange }) => logPlanChange({
        userId: profile.userId!, domain: "recovery", rule: "hrv_load_auto_deload",
        change: `Forced deload until ${deloadUntil.toISOString().slice(0, 10)} (volume -30%)`,
        trigger: {
          autonomic: readiness.autonomic, hrvMethod: readiness.hrvMethod, lnRmssd7dAvg: readiness.lnRmssd7dAvg,
          swcLower: readiness.swcLower, loadRatio: readiness.acwr, loadMethod: readiness.loadMethod,
          rule: "low HRV (below SWC band) AND load ratio > 1.5",
        },
      }));

      // Coach side-effects only when the athlete actually has a coach.
      // Coachless athletes still get the client notification + the forced
      // deload window above; the coach suggestion is just skipped (no
      // coach FK to attach to).
      const coachRel = await storage.getClientCoach(profile.userId);
      let coachDeloadScheduled = false;
      if (coachRel) {
        try {
          await emitReadinessDeload({
            coachUserId: coachRel.coachUserId,
            clientUserId: profile.userId,
            triggeredBy: profile.userId,  // self-attributed to the athlete (system actor)
            readiness,
            volumeReductionPct: 30,
          });
          coachDeloadScheduled = true;
        } catch (deloadErr) {
          console.error(`[readiness/auto-deload] coach-suggestion emit failed for ${profile.userId}:`, (deloadErr as Error).message);
          // The coach-side write failed but the forced-deload window is
          // already in place, so the workout prescription will still be
          // capped. Fall through and notify the athlete with the
          // "recommend / drop volume" copy so they understand what's
          // happening on their side.
        }
      }

      // Athlete-facing notification. Copy is always truthful: the forced
      // deload window has been written above, so the athlete's prescribed
      // loads will actually be capped for the next 7 days regardless of
      // whether the coach-side suggestion landed.
      try {
        const acwrFmt = readiness.acwr != null ? readiness.acwr.toFixed(2) : "n/a";
        const message = coachDeloadScheduled
          ? `Recovery is trending low while training load is spiking (ACWR ${acwrFmt}). We've scheduled a deload week — your prescribed loads will be capped at ~70% to help you recover.`
          : `Recovery is trending low while training load is spiking (ACWR ${acwrFmt}). We've capped your prescribed loads at ~70% for the next 7 days so you can recover safely.`;
        const payload: Record<string, unknown> = {
          verdict: readiness.verdict,
          acwr: readiness.acwr,
          lnRmssdZ: readiness.lnRmssdZ,
          reasons: readiness.reasons,
          coached: !!coachRel,
          coachDeloadScheduled,
          forcedDeloadUntil: deloadUntil.toISOString(),
        };
        await storage.createClientNotification({
          userId: profile.userId,
          type: AUTO_DELOAD_NOTIFICATION_TYPE,
          message,
          link: "/recovery-score",
          payload,
        });
        triggered++;
        console.log(`[readiness/auto-deload] triggered for ${profile.userId} (acwr=${acwrFmt}, coached=${!!coachRel}, scheduled=${coachDeloadScheduled})`);
      } catch (notifErr) {
        console.error(`[readiness/auto-deload] notification failed for ${profile.userId}:`, (notifErr as Error).message);
      }
    } catch (err) {
      console.error(`[readiness/auto-deload] scan failed for ${profile.userId}:`, (err as Error).message);
    }
  }
  return { scanned, triggered };
}

let autoDeloadIntervalHandle: NodeJS.Timeout | null = null;

/**
 * Boots the daily scan. Skipped under NODE_ENV=test. Initial run is delayed
 * 60s to let the rest of the server warm up; subsequent runs follow
 * `intervalMs` (default 24h).
 */
export function startReadinessAutoDeloadScheduler(intervalMs: number = 24 * 60 * 60 * 1000): void {
  if (process.env.NODE_ENV === "test") return;
  if (autoDeloadIntervalHandle) return;
  setTimeout(() => {
    scanAllAthletesForAutoDeload()
      .then(r => console.log(`[readiness/auto-deload] initial scan: ${r.triggered}/${r.scanned} triggered`))
      .catch(e => console.error("[readiness/auto-deload] initial scan failed:", (e as Error).message));
  }, 60_000);
  autoDeloadIntervalHandle = setInterval(() => {
    scanAllAthletesForAutoDeload()
      .then(r => console.log(`[readiness/auto-deload] scheduled scan: ${r.triggered}/${r.scanned} triggered`))
      .catch(e => console.error("[readiness/auto-deload] scheduled scan failed:", (e as Error).message));
  }, intervalMs);
  console.log(`[readiness/auto-deload] Scheduler started (every ${Math.round(intervalMs / 3600000)}h)`);
}
