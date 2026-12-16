/**
 * server/progression-engine.ts
 *
 * Set-progression engine. Reads completed sets and proposes next-session weight/rep targets per exercise (linear / APRE / VBT modes).
 */

import { storage } from "./storage";
import { db } from "./db";
import { programExercises } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { SetLog, ProgressionSuggestion, InsertProgressionSuggestion, PainReport } from "@shared/schema";
import { doubleProgressionDecision, deloadTrigger, type DeloadWeekSnapshot } from "./algorithms";
import { computeEnergyAvailabilityForUser, recompVolumeCapForLowEa } from "./energy-availability-service";
import type { UserContext } from "@shared/types/user-context";

/** Maps pain body locations to exercise muscle group tokens for the pain gate. */
const PAIN_LOCATION_TO_MUSCLE: Record<string, string[]> = {
  shoulder_left:      ["shoulders", "arms", "chest"],
  shoulder_right:     ["shoulders", "arms", "chest"],
  elbow_left:         ["arms", "biceps", "triceps"],
  elbow_right:        ["arms", "biceps", "triceps"],
  wrist_hand_left:    ["arms", "biceps", "triceps"],
  wrist_hand_right:   ["arms", "biceps", "triceps"],
  lower_back:         ["back", "glutes", "core"],
  upper_back:         ["back", "shoulders"],
  hip_left:           ["glutes", "legs", "hip flexors"],
  hip_right:          ["glutes", "legs", "hip flexors"],
  knee_left:          ["legs", "quads", "hamstrings", "calves"],
  knee_right:         ["legs", "quads", "hamstrings", "calves"],
  ankle_foot_left:    ["legs", "calves"],
  ankle_foot_right:   ["legs", "calves"],
  chest:              ["chest", "shoulders"],
  neck:               ["shoulders", "upper_back"],
  abdomen:            ["core", "abs"],
};

function painBlocksMuscleGroup(painReports: PainReport[], muscleGroup: string): boolean {
  const mg = muscleGroup.toLowerCase();
  return painReports.some(p => {
    if (p.resolvedAt != null) return false;
    if ((p.severity ?? 0) < 6) return false;
    const mapped = PAIN_LOCATION_TO_MUSCLE[p.location] ?? [];
    return mapped.some(m => mg.includes(m) || m.includes(mg));
  });
}

function painBlocksAll(painReports: PainReport[]): boolean {
  return painReports.some(p => p.resolvedAt == null && (p.severity ?? 0) >= 8);
}

export type ProgressionCtxHint = Pick<UserContext,
  "readiness" | "cyclePhase" | "lutealSymptomSeverity" | "recentPainReports"
>;

// Task #276 — All progression suggestions emitted with weekly volume reduced
// for low Energy Availability are tagged with this prefix in the reasoning
// string. The marker enables (a) the coach UI to render a "Low EA volume
// cap" badge and (b) automatic recovery dismissal when EA returns to a
// safe band — see the recovery sweep in `evaluateClient` below.
const LOW_EA_CAP_REASONING_TAG = "[Low EA volume cap]";

const UPPER_BODY_GROUPS = new Set(["chest", "back", "shoulders", "arms", "biceps", "triceps"]);
const MIN_SESSIONS_REQUIRED = 3;

type SessionAggregate = {
  workoutLogId: number;
  completedAt: Date | null;
  sets: SetLog[];
  topWeight: number;
  avgRpe: number | null;
  hitAllReps: boolean;
  topReps: number;
};

function aggregateSessions(setsByWorkout: Map<number, SetLog[]>, completedAtByLog: Map<number, Date | null>, targetReps: number): SessionAggregate[] {
  const aggs: SessionAggregate[] = [];
  for (const [workoutLogId, sets] of Array.from(setsByWorkout.entries())) {
    const done = sets.filter(s => s.completed && s.weight && s.reps);
    if (done.length === 0) continue;
    const topWeight = Math.max(...done.map(s => s.weight!));
    // Evaluate completion + RPE across ALL completed work sets (not just top weight)
    // so back-off failure or fatigue blocks load increases as intended by the spec.
    const allReps = done.map(s => s.reps!);
    const allRpes = done.map(s => s.rpe).filter((r): r is number => r != null);
    const avgRpe = allRpes.length ? allRpes.reduce((a, b) => a + b, 0) / allRpes.length : null;
    const hitAllReps = allReps.every(r => r >= targetReps);
    aggs.push({
      workoutLogId,
      completedAt: completedAtByLog.get(workoutLogId) ?? null,
      sets: done,
      topWeight,
      avgRpe,
      hitAllReps,
      topReps: Math.max(...allReps),
    });
  }
  aggs.sort((a, b) => {
    const ta = a.completedAt?.getTime() ?? 0;
    const tb = b.completedAt?.getTime() ?? 0;
    return tb - ta;
  });
  return aggs;
}

function increment(weight: number, isUpper: boolean): number {
  return weight + (isUpper ? 5 : 10);
}

function parseTargetReps(repsField: string | null | undefined): number {
  if (!repsField) return 8;
  const m = repsField.match(/(\d+)\s*[-–]?\s*(\d+)?/);
  if (!m) return 8;
  return parseInt(m[2] ?? m[1], 10);
}

function parseRepFloor(repsField: string | null | undefined): number {
  if (!repsField) return 6;
  const m = repsField.match(/(\d+)\s*[-–]?\s*(\d+)?/);
  if (!m) return 6;
  return parseInt(m[1], 10);
}

type Decision = {
  type: "load_increase" | "rep_pr" | "maintain";
  proposedWeight: number | null;
  proposedReps: number | null;
  proposedSets: number | null;
  reasoning: string;
  confidence: number;
};

function decide(
  aggs: SessionAggregate[],
  targetReps: number,
  targetSets: number,
  isUpper: boolean,
  repFloor: number
): Decision | null {
  if (aggs.length < MIN_SESSIONS_REQUIRED) return null;
  const recent = aggs.slice(0, 3);
  const last = recent[0];

  // ── RPE safety signals from recent sessions ──
  const rpes = recent.map(a => a.avgRpe).filter((r): r is number => r != null);
  const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;

  // Build input for double-progression algorithm (most recent session's sets)
  const recentSessionsInput = recent.map(a => ({
    weightLb: a.topWeight,
    repsPerSet: a.sets.map(s => s.reps ?? 0).filter(r => r > 0),
  }));

  // ── Safety override: high RPE + missed reps → always maintain ──
  if (last.avgRpe !== null && last.avgRpe >= 9.5 && !last.hitAllReps) {
    return {
      type: "maintain",
      proposedWeight: last.topWeight,
      proposedReps: targetReps,
      proposedSets: targetSets,
      reasoning: `Last session RPE ${last.avgRpe.toFixed(1)} with missed reps — hold the load and recover before progressing`,
      confidence: 82,
    };
  }

  // ── Safety override: consistently high RPE even hitting reps → maintain ──
  if (avgRpe !== null && avgRpe >= 8.5) {
    return {
      type: "maintain",
      proposedWeight: last.topWeight,
      proposedReps: targetReps,
      proposedSets: targetSets,
      reasoning: `Hitting reps but at sustained high RPE (${avgRpe.toFixed(1)}) — hold the load and consolidate before progressing`,
      confidence: 85,
    };
  }

  // ── Primary: Double Progression Model ──
  const dpd = doubleProgressionDecision(recentSessionsInput, repFloor, targetReps, isUpper);
  if (dpd) {
    // Map DPD action → internal Decision type
    if (dpd.action === "add_weight") {
      const conf = avgRpe !== null ? Math.min(95, Math.round(80 + (8 - Math.min(avgRpe, 8)) * 8)) : 82;
      return {
        type: "load_increase",
        proposedWeight: dpd.proposedWeight,
        proposedReps: dpd.proposedReps,
        proposedSets: targetSets,
        reasoning: dpd.reasoning + (avgRpe !== null ? ` Avg RPE: ${avgRpe.toFixed(1)}.` : ""),
        confidence: conf,
      };
    }
    if (dpd.action === "add_reps") {
      return {
        type: "rep_pr",
        proposedWeight: dpd.proposedWeight,
        proposedReps: dpd.proposedReps,
        proposedSets: targetSets,
        reasoning: dpd.reasoning + (avgRpe !== null ? ` Avg RPE: ${avgRpe.toFixed(1)}.` : ""),
        confidence: 75,
      };
    }
    return {
      type: "maintain",
      proposedWeight: dpd.proposedWeight,
      proposedReps: dpd.proposedReps,
      proposedSets: targetSets,
      reasoning: dpd.reasoning,
      confidence: 78,
    };
  }

  return null;
}
export async function evaluateClient(
  coachUserId: string,
  clientUserId: string,
  ctxHint?: ProgressionCtxHint,
): Promise<number> {
  const activeProgram = await storage.getActiveUserProgram(clientUserId);
  if (!activeProgram) return 0;
  const allLogs = await storage.getAllWorkoutLogs(clientUserId);
  if (allLogs.length < MIN_SESSIONS_REQUIRED) return 0;

  // Resolve readiness verdict from pre-built context or default to "green".
  const readinessVerdict = ctxHint?.readiness?.verdict ?? "green";
  const cyclePhase = ctxHint?.cyclePhase ?? null;
  const lutealSev = ctxHint?.lutealSymptomSeverity ?? null;
  const activePainReports = (ctxHint?.recentPainReports ?? []).filter(p => p.resolvedAt == null);

  // ── Task #276 — Low Energy Availability volume cap (Recomp pathway) ──
  //
  // 1. Compute EA + read pathway up front. `recompVolumeCapForLowEa`
  //    returns null unless pathway==="recomp" AND tier==="low_clinical".
  // 2. When the cap is active, every progression suggestion emitted in
  //    this scan has its proposedSets reduced by the cap pct (default
  //    25%, floored at 1) and is tagged with LOW_EA_CAP_REASONING_TAG so
  //    the coach UI can highlight it AND so we can find these rows again
  //    when EA recovers.
  // 3. When the cap is NOT active, we sweep any pending Low-EA-tagged
  //    suggestions for this client and dismiss them automatically — the
  //    rationale ("EA in clinical alert") no longer holds, so the coach
  //    shouldn't be asked to approve a stale volume reduction. New
  //    suggestions emitted afterwards use full prescribed sets.
  const profile = await storage.getUserProfile(clientUserId);
  let lowEaCap: ReturnType<typeof recompVolumeCapForLowEa> = null;
  let lowEaValue: number | null = null;
  try {
    const eaSnap = await computeEnergyAvailabilityForUser(clientUserId);
    lowEaValue = eaSnap.ea;
    lowEaCap = recompVolumeCapForLowEa(profile?.pathway, eaSnap.tier);
  } catch (err) {
    console.error("[progression] EA lookup failed for", clientUserId, err);
  }

  if (!lowEaCap) {
    // Recovery sweep: drop any open volume-cap suggestions still pending
    // for this client. They were issued under a low-EA prescription that
    // is no longer in force.
    try {
      const pending = await storage.getProgressionSuggestionsForCoach(coachUserId, {
        status: "pending",
        clientUserId,
      });
      for (const s of pending) {
        if (s.reasoning && s.reasoning.startsWith(LOW_EA_CAP_REASONING_TAG)) {
          await storage.updateProgressionSuggestion(s.id, coachUserId, {
            status: "dismissed",
            reasoning: `${s.reasoning}\n\nAuto-dismissed: Energy Availability has recovered above the clinical threshold; volume cap no longer applies.`,
          });
        }
      }
    } catch (err) {
      console.error("[progression] EA-cap recovery sweep failed for", clientUserId, err);
    }
  }

  // Pull a wide window so split programs (each lift hit ~once/week) still
  // accumulate the last 3 sessions per lift. We then per-lift down-select
  // to the most recent MIN_SESSIONS_REQUIRED below.
  const recentLogs = allLogs.slice(0, 30);
  const completedAtByLog = new Map<number, Date | null>(
    recentLogs.map(l => [l.id, l.completedAt ? new Date(l.completedAt) : null])
  );

  // Group sets by exercise → workout
  // Since 2026-12-15 a set done in a swapped slot is stored as the lift she
  // did (Goblet Squat) with the slot it was done in (the Back Squat slot).
  // The suggestion is keyed to a slot only when that slot prescribes this
  // exercise: an approved goblet-squat target must not become the back
  // squat slot's target (`client_program_targets` is keyed by slot), where
  // it would replace the back squat's own (2026-12-16).
  const byExercise = new Map<number, { slotIds: Set<number>; setsByWorkout: Map<number, SetLog[]> }>();
  for (const log of recentLogs) {
    const sets = await storage.getSetLogs(log.id);
    for (const s of sets) {
      if (!s.exerciseId || !s.completed) continue;
      let entry = byExercise.get(s.exerciseId);
      if (!entry) {
        entry = { slotIds: new Set(), setsByWorkout: new Map() };
        byExercise.set(s.exerciseId, entry);
      }
      if (s.programExerciseId != null) entry.slotIds.add(s.programExerciseId);
      let bucket = entry.setsByWorkout.get(log.id);
      if (!bucket) { bucket = []; entry.setsByWorkout.set(log.id, bucket); }
      bucket.push(s);
    }
  }

  // Task #278 — Resolve the wedding-prep peaking block ONCE per client
  // (outside the per-exercise loop). evaluateClient runs against many
  // exercises per pass, so doing this lookup per-iteration would be
  // straight N+1 against `user_profiles`. The block is a pure date
  // function, so a single resolution at the top of the pass is correct.
  let weddingBlockOnce: { volumeMultiplier: number; intensityMultiplier: number; daysToEvent: number; blockSummary: string; block: "Realization" | "Transition" } | null = null;
  try {
    const clientProfile = await storage.getUserProfile(clientUserId);
    if (clientProfile?.pathway === "wedding" && clientProfile.weddingEventDate) {
      const { computeWeddingPrepBlock } = await import("@shared/wedding-prep");
      const wp = computeWeddingPrepBlock({
        eventDateISO: clientProfile.weddingEventDate,
        today: new Date(),
      });
      if (wp && (wp.block === "Realization" || wp.block === "Transition")) {
        weddingBlockOnce = {
          volumeMultiplier: wp.volumeMultiplier,
          intensityMultiplier: wp.intensityMultiplier,
          daysToEvent: wp.daysToEvent,
          blockSummary: wp.blockSummary,
          block: wp.block,
        };
      }
    }
  } catch (wpErr) {
    console.error(`[progression/wedding-prep] resolve failed for ${clientUserId}:`, (wpErr as Error).message);
  }

  // ── Cycle-Synced Programming (Feature Pack) ──────────────────────────────
  // Resolve menstrual phase ONCE before the loop. When the athlete has opted
  // in to cycle tracking, we modulate progression suggestions by phase:
  //   • Follicular / Ovulatory — rising oestrogen supports neuromuscular
  //     recruitment; we bias toward load increases and extra sets.
  //   • Luteal — progesterone rise + pre-menstrual symptoms; hold load,
  //     reduce volume by ~20% to avoid accumulating fatigue.
  //   • Menstrual — energy and recovery typically lowest; prefer maintenance
  //     or slight volume reduction; note in reasoning.
  type CycleModifier = { volumeMultiplier: number; loadBias: "increase" | "hold" | "decrease"; phaseName: string } | null;
  let cycleModifierOnce: CycleModifier = null;
  try {
    const cycleProfile = await storage.getUserProfile(clientUserId);
    if (cycleProfile?.cycleTrackingOptIn && cycleProfile.sex !== "male") {
      const periodStart = await storage.getLatestMenstrualPeriodStart(clientUserId).catch(() => undefined);
      if (periodStart?.periodStartDate) {
        const { computeCyclePhase } = await import("@shared/cycle-phase");
        const phaseResult = computeCyclePhase({
          periodStartDate: periodStart.periodStartDate,
          cycleLengthDays: periodStart.cycleLengthDays,
        });
        if (phaseResult.phase === "follicular" || phaseResult.phase === "ovulatory") {
          cycleModifierOnce = { volumeMultiplier: 1.0, loadBias: "increase", phaseName: phaseResult.phase };
        } else if (phaseResult.phase === "luteal") {
          cycleModifierOnce = { volumeMultiplier: 0.80, loadBias: "hold", phaseName: "luteal" };
        } else if (phaseResult.phase === "menstrual") {
          cycleModifierOnce = { volumeMultiplier: 0.90, loadBias: "hold", phaseName: "menstrual" };
        }
      }
    }
  } catch (err) {
    console.error("[progression/cycle-sync] phase lookup failed for", clientUserId, err);
  }

  let emitted = 0;
  for (const [exerciseId, entry] of Array.from(byExercise.entries())) {
    const { setsByWorkout } = entry;
    if (setsByWorkout.size < MIN_SESSIONS_REQUIRED) continue;
    const exercise = await storage.getExercise(exerciseId);
    if (!exercise) continue;

    let targetReps = 8;
    let repFloor = 6;
    let targetSets = 3;
    let repsField: string | null = null;
    // The slot that prescribes this exercise owns the suggestion. A slot it
    // was only swapped into still sets the reps/sets she was asked for.
    let programExerciseId: number | null = null;
    let doseSlot: typeof programExercises.$inferSelect | undefined;
    for (const slotId of Array.from(entry.slotIds)) {
      try {
        const [pe] = await db.select().from(programExercises).where(eq(programExercises.id, slotId)).limit(1);
        if (!pe) continue;
        if (pe.exerciseId === exerciseId) { programExerciseId = pe.id; doseSlot = pe; break; }
        doseSlot ??= pe;
      } catch {
        // fall through with defaults
      }
    }
    if (doseSlot) {
      targetSets = doseSlot.sets ?? 3;
      repsField = doseSlot.reps;
      targetReps = parseTargetReps(repsField);
      repFloor = parseRepFloor(repsField);
    }

    const aggs = aggregateSessions(setsByWorkout, completedAtByLog, targetReps);
    const decision = decide(aggs, targetReps, targetSets, UPPER_BODY_GROUPS.has(exercise.muscleGroup.toLowerCase()), repFloor);
    if (!decision) continue;

    // ── Cycle-phase modifier (Feature Pack) ──────────────────────────────
    // Applied before the wedding-prep and Low-EA overrides so those
    // overrides can still further restrict load/volume if needed.
    if (cycleModifierOnce && decision) {
      const cm = cycleModifierOnce;
      if (cm.volumeMultiplier < 1.0 && decision.proposedSets != null) {
        const modSets = Math.max(1, Math.round(decision.proposedSets * cm.volumeMultiplier));
        decision.proposedSets = modSets;
        decision.reasoning = `[${cm.phaseName} phase — volume modulated] ${decision.reasoning}`;
      }
      if (cm.loadBias === "hold" && decision.type === "load_increase") {
        decision.type = "maintain";
        decision.proposedWeight = aggs[0]?.topWeight ?? decision.proposedWeight;
        decision.reasoning = `[${cm.phaseName} phase — load held] ${decision.reasoning}`;
      }
    }

    // Task #278 — Wedding Prep override. The per-client block was
    // resolved once before the loop (`weddingBlockOnce`) so this branch
    // is just an arithmetic override with no extra storage hits.
    //   • Realization (≤ 14 days before event): cut sets by 40–50%,
    //     hold the load — intensity is preserved per spec.
    //   • Transition (post-event): drop sets to ~60% and load to 85%
    //     so the athlete decompresses cleanly.
    if (weddingBlockOnce) {
      const wp = weddingBlockOnce;
      // Lower bound is 1, not 2: a target of 2 sets at 0.5× should
      // produce 1, not be silently floored at 2 — that would negate
      // the cut on low-set lifts and create cross-surface inconsistency
      // with the workout-screen clamp (which floors at 1).
      const cutSets = Math.max(1, Math.round(targetSets * wp.volumeMultiplier));
      if (wp.block === "Realization") {
        decision.type = "maintain";
        decision.proposedSets = cutSets;
        decision.proposedWeight = aggs[0]?.topWeight ?? decision.proposedWeight;
        decision.reasoning = `Peak week (${wp.daysToEvent}d to event) — volume cut to ${cutSets} sets, load held. ${wp.blockSummary}`;
        decision.confidence = Math.max(decision.confidence, 80);
      } else {
        const baseLoad = aggs[0]?.topWeight ?? decision.proposedWeight ?? 0;
        decision.type = "maintain";
        decision.proposedSets = cutSets;
        decision.proposedWeight = baseLoad
          ? Math.round(baseLoad * wp.intensityMultiplier * 2) / 2
          : decision.proposedWeight;
        decision.reasoning = `Post-event recovery — sets at ${cutSets}, load at ${Math.round(wp.intensityMultiplier * 100)}% of recent top. ${wp.blockSummary}`;
        decision.confidence = Math.max(decision.confidence, 80);
      }
    }
    // "maintain" decisions are persisted as informational suggestions (the
    // coach can still see "no change recommended" entries); they carry the
    // proposed values equal to current targets.

    // ── Context-aware gates (when ctxHint provided) ─────────────────────────

    // Readiness gate: block load increases when verdict is "stop".
    if (decision.type === "load_increase" && readinessVerdict === "stop") {
      decision.type = "maintain";
      decision.reasoning = `[readiness_gate] Readiness verdict is "stop" — holding load. ${decision.reasoning}`;
    }

    // Pain region gate: block load increases for exercises near active pain.
    if (decision.type === "load_increase" && activePainReports.length > 0) {
      if (painBlocksAll(activePainReports)) {
        decision.type = "maintain";
        decision.reasoning = `[pain_gate_severe] Active pain severity ≥8 — holding all loads. ${decision.reasoning}`;
      } else if (painBlocksMuscleGroup(activePainReports, exercise.muscleGroup)) {
        decision.type = "maintain";
        decision.reasoning = `[pain_gate_region] Active pain near ${exercise.muscleGroup} — holding load for this exercise. ${decision.reasoning}`;
      }
    }

    // Cycle phase volume modifier: reduce sets during high-severity luteal.
    if (cyclePhase === "luteal" && typeof lutealSev === "number" && lutealSev >= 3 && decision.proposedSets != null) {
      const reduced = Math.max(1, Math.round(decision.proposedSets * 0.875));
      if (reduced < decision.proposedSets) {
        decision.proposedSets = reduced;
        decision.reasoning = `[luteal_phase_volume_adj] Sets reduced by ~12% (luteal severity ${lutealSev}/5). ${decision.reasoning}`;
      }
    }

    // One open suggestion per client+exercise. The scan groups sets by
    // exercise, but the program-exercise row it picks changes between runs
    // (every freeform or re-built workout gets new rows), so matching on
    // programExerciseId let the same lift pile up in the coach's queue.
    const existing = await storage.findOpenSuggestion(coachUserId, clientUserId, null, exerciseId);
    // A coach who already edited the pending card owns it; leave it alone.
    if (existing?.edited) continue;
    // Honor the 7-day cooldown after a coach dismissal.
    const recentDismiss = await storage.findRecentDismissed(coachUserId, clientUserId, programExerciseId, exerciseId, new Date());
    if (recentDismiss) continue;

    const last = aggs[0];

    // Apply the Low-EA volume cap (Task #276) to the proposed prescription
    // before persistence. We reduce sets, never weight or reps — the goal
    // is to lower weekly tonnage during the energy crisis without
    // sacrificing the load skill the athlete already owns. Floor at 1 set
    // so the lift remains in the program and recovers naturally once EA
    // returns and the cap is lifted.
    let proposedSets = decision.proposedSets;
    let reasoning = decision.reasoning;
    let suggestionType: string = decision.type;
    if (lowEaCap && proposedSets != null) {
      const capped = Math.max(1, Math.floor(proposedSets * (1 - lowEaCap.pct / 100)));
      const eaText = lowEaValue != null ? `${lowEaValue.toFixed(1)} kcal/kg FFM/day` : "<30 kcal/kg FFM/day";
      reasoning = `${LOW_EA_CAP_REASONING_TAG} ${proposedSets} → ${capped} sets (−${lowEaCap.pct}%). EA ${eaText} (clinical alert) — protecting recovery while intake is restored.\n\n${decision.reasoning}`;
      proposedSets = capped;
      suggestionType = "volume_cap";
    }

    const payload: InsertProgressionSuggestion = {
      coachUserId,
      clientUserId,
      programExerciseId,
      exerciseId,
      liftLabel: exercise.name,
      suggestionType,
      currentWeight: last.topWeight,
      currentReps: targetReps,
      currentSets: targetSets,
      proposedWeight: decision.proposedWeight,
      proposedReps: decision.proposedReps,
      proposedSets,
      reasoning,
      confidence: decision.confidence,
      status: "pending",
      edited: false,
      reEvaluateAfter: null,
    };
    if (existing) {
      // Same lift already queued: refresh it with the newest numbers instead
      // of adding a second card. Skip the write when nothing changed.
      const same = existing.programExerciseId === payload.programExerciseId
        && existing.suggestionType === payload.suggestionType
        && existing.currentWeight === payload.currentWeight
        && existing.proposedWeight === payload.proposedWeight
        && existing.proposedReps === payload.proposedReps
        && existing.proposedSets === payload.proposedSets;
      if (!same) {
        const { status: _s, edited: _e, reEvaluateAfter: _r, coachUserId: _c, clientUserId: _u, ...fresh } = payload;
        try { await storage.updateProgressionSuggestion(existing.id, coachUserId, fresh as any); }
        catch (err: any) { if (!String(err?.code).startsWith("23")) throw err; }
      }
      continue;
    }
    try {
      await storage.createProgressionSuggestion(payload);
      emitted += 1;
    } catch (err: any) {
      // Unique-index race (another concurrent scan inserted) → safe to ignore
      if (!String(err?.code).startsWith("23")) throw err;
    }
  }
  return emitted;
}
export async function scanRoster(coachUserId: string): Promise<number> {
  const clients = await storage.getCoachClients(coachUserId);
  let emitted = 0;
  for (const c of clients) {
    try {
      // Build the shared context so the readiness/pain/cycle gates inside
      // evaluateClient actually fire; without it they default to "green"
      // and the safety gating is dead code. Context failure degrades to an
      // ungated evaluation rather than skipping the client.
      let ctxHint: ProgressionCtxHint | undefined;
      try {
        const { buildUserContext } = await import("./user-context");
        ctxHint = await buildUserContext(c.clientUserId);
      } catch (ctxErr) {
        console.warn(`[progression] context build failed for ${c.clientUserId}:`, (ctxErr as Error).message);
      }
      emitted += await evaluateClient(coachUserId, c.clientUserId, ctxHint);
    } catch (err) {
      console.error(`[progression] Failed for client ${c.clientUserId}:`, (err as Error).message);
    }
  }
  return emitted;
}

/**
 * Scans a client for deload triggers and posts a coach alert if one fires.
 * Returns true if a new alert was emitted.
 */
async function scanDeloadsForClient(coachUserId: string, clientUserId: string): Promise<boolean> {
  const [allLogs, checkIns] = await Promise.all([
    storage.getAllWorkoutLogs(clientUserId),
    storage.getDailyCheckIns(clientUserId),
  ]);

  const completedLogs = allLogs.filter(l => l.completedAt).slice(0, 18);

  function toWeekKey(d: Date): string {
    const yr = d.getUTCFullYear();
    const wk = Math.ceil(((d.getTime() - new Date(yr, 0, 1).getTime()) / 86400000 + 1) / 7);
    return `${yr}-W${String(wk).padStart(2, "0")}`;
  }

  // Build per-lift (per-exercise) weekly average-reps maps for linear regression
  // Map<exerciseId, Map<weekKey, {total, count}>>
  const perLiftWeekReps = new Map<number, Map<string, { total: number; count: number }>>();

  for (const log of completedLogs) {
    const weekKey = toWeekKey(new Date(log.completedAt!));
    const sets = await storage.getSetLogs(log.id);
    for (const s of sets) {
      if (!s.completed || !s.reps) continue;
      let liftMap = perLiftWeekReps.get(s.exerciseId);
      if (!liftMap) { liftMap = new Map(); perLiftWeekReps.set(s.exerciseId, liftMap); }
      const cur = liftMap.get(weekKey) ?? { total: 0, count: 0 };
      liftMap.set(weekKey, { total: cur.total + s.reps, count: cur.count + 1 });
    }
  }

  const recentSoreness = checkIns.slice(0, 7).map(c => c.sorenessLevel ?? 0);

  // Evaluate deload trigger for each lift individually; fire if any key lift regresses
  let result = deloadTrigger({ weeklySnapshots: [], recentSoreness }); // soreness-only pass first
  for (const liftMap of perLiftWeekReps.values()) {
    if (liftMap.size < 3) continue;
    const weeklySnapshots: DeloadWeekSnapshot[] = Array.from(liftMap.entries()).map(([weekKey, v]) => ({
      weekKey,
      avgReps: v.total / v.count,
    }));
    const liftResult = deloadTrigger({ weeklySnapshots, recentSoreness: [] }); // slope-only per lift
    if (liftResult.shouldDeload) { result = liftResult; break; }
  }
  // Soreness-only result is used if no per-lift regression fired


  if (!result.shouldDeload) return false;

  // Task #415 — Healthspan deload cadence override. The longevity
  // pathway prioritizes recovery + tissue resilience over peak
  // performance, so when a deload is triggered for a healthspan
  // athlete we add 10pp of extra volume reduction (capped at 60%) and
  // tag the alert so the coach knows the cadence was tightened for
  // longevity reasons. Trigger thresholds are unchanged — this only
  // affects the prescription once a deload has already fired.
  let healthspanReason = "";
  try {
    const profile = await storage.getUserProfile(clientUserId);
    if (profile?.pathway === "healthspan") {
      const bumped = Math.min(60, result.volumeReductionPct + 10);
      result = { ...result, volumeReductionPct: bumped };
      healthspanReason = " Healthspan pathway: cadence tightened (+10pp volume reduction) to prioritize tissue recovery.";
    }
  } catch (err) {
    console.error("[progression/deload] healthspan cadence lookup failed for", clientUserId, err);
  }

  const existing = await storage.findOpenAlertByTypeClient(coachUserId, clientUserId, "deload");
  if (existing) return false;

  await storage.createCoachAlert({
    coachUserId,
    clientUserId,
    type: "deload",
    severity: "medium",
    message: `Deload recommended: ${result.reason}.${healthspanReason}`,
    suggestedAction: `Reduce training volume by ${result.volumeReductionPct}% for 5–7 days`,
    payload: { deloadTrigger: result },
    resolved: false,
  });

  // ── Deload program adjustment ─────────────────────────────────────────────
  // Create reduced-volume progression suggestions for every exercise the
  // client trained in their last 6 sessions (proposedSets = current × (1 − reduction)).
  try {
    const allExercises = await storage.getExercises();
    const exMap = new Map(allExercises.map(e => [e.id, e]));
    // Aggregate current-sets-per-exercise from the last 6 sessions
    const exerciseSets = new Map<number, { count: number; name: string }>();
    for (const log of completedLogs.slice(0, 6)) {
      const sets = await storage.getSetLogs(log.id);
      for (const s of sets) {
        if (!s.completed) continue;
        const ex = exMap.get(s.exerciseId);
        if (!ex) continue;
        const cur = exerciseSets.get(s.exerciseId) ?? { count: 0, name: ex.name };
        exerciseSets.set(s.exerciseId, { count: cur.count + 1, name: cur.name });
      }
    }
    const deloadReasoning = `Deload week (auto): ${result.reason}. Sets reduced by ${result.volumeReductionPct}% — keep all weights identical.`;
    for (const [exerciseId, { count, name }] of exerciseSets.entries()) {
      const avgSetsPerSession = Math.round(count / Math.min(6, completedLogs.length) || 1);
      const proposedSets = Math.max(1, Math.round(avgSetsPerSession * (1 - result.volumeReductionPct / 100)));
      try {
        await storage.createProgressionSuggestion({
          coachUserId,
          clientUserId,
          programExerciseId: null,
          exerciseId,
          liftLabel: name,
          suggestionType: "deload",
          currentWeight: null,
          currentReps: null,
          currentSets: avgSetsPerSession,
          proposedWeight: null,
          proposedReps: null,
          proposedSets,
          reasoning: deloadReasoning,
          confidence: 90,
          status: "pending",
          edited: false,
          reEvaluateAfter: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
      } catch (err: any) {
        if (!String(err?.code).startsWith("23")) throw err;
        // Unique-constraint race or existing open suggestion → safe to skip
      }
    }
  } catch (err) {
    console.error("[progression/deload] Failed to create deload suggestions:", (err as Error).message);
  }

  return true;
}
export async function scanDeloadsForCoach(coachUserId: string): Promise<number> {
  const clients = await storage.getCoachClients(coachUserId);
  let emitted = 0;
  for (const c of clients) {
    try {
      const fired = await scanDeloadsForClient(coachUserId, c.clientUserId);
      if (fired) emitted += 1;
    } catch (err) {
      console.error(`[progression/deload] Failed for client ${c.clientUserId}:`, (err as Error).message);
    }
  }
  return emitted;
}
export async function scanAllCoaches(): Promise<void> {
  const { db } = await import("./db");
  const { coachProfiles } = await import("@shared/schema");
  const all = await db.select().from(coachProfiles);
  for (const c of all) {
    try {
      const n = await scanRoster(c.coachUserId);
      if (n > 0) console.log(`[progression] Coach ${c.coachUserId}: emitted ${n} suggestions`);
    } catch (err) {
      console.error(`[progression] Coach scan failed:`, (err as Error).message);
    }
    try {
      const d = await scanDeloadsForCoach(c.coachUserId);
      if (d > 0) console.log(`[progression/deload] Coach ${c.coachUserId}: emitted ${d} deload alerts`);
    } catch (err) {
      console.error(`[progression/deload] Deload scan failed for coach ${c.coachUserId}:`, (err as Error).message);
    }
  }
}

let intervalHandle: NodeJS.Timeout | null = null;
export function startProgressionEngineScheduler(intervalMs: number = 60 * 60 * 1000): void {
  if (process.env.NODE_ENV === "test") return;
  if (intervalHandle) return;
  setTimeout(() => { scanAllCoaches().catch(e => console.error("[progression] initial scan failed:", e.message)); }, 45_000);
  intervalHandle = setInterval(() => {
    scanAllCoaches().catch(e => console.error("[progression] scheduled scan failed:", e.message));
  }, intervalMs);
  console.log(`[progression] Scheduler started (every ${intervalMs / 60000} min)`);
}
