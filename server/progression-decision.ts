/**
 * server/progression-decision.ts
 *
 * The coach progression scan's per-lift decision (pure: no storage). Split
 * out of `progression-engine.ts` on 2026-12-17 so the unit-aware increase can
 * be tested without a database.
 */

import type { SetLog } from "@shared/schema";
import { doubleProgressionDecision } from "./algorithms";
import { steppedIncreaseLb, type PlateUnit } from "@shared/plate-step";
import { formatLoad, LB_PER_KG } from "@shared/weight-entry";

export const MIN_SESSIONS_REQUIRED = 3;

export type SessionAggregate = {
  workoutLogId: number;
  completedAt: Date | null;
  sets: SetLog[];
  topWeight: number;
  avgRpe: number | null;
  hitAllReps: boolean;
  topReps: number;
};

export function aggregateSessions(setsByWorkout: Map<number, SetLog[]>, completedAtByLog: Map<number, Date | null>, targetReps: number): SessionAggregate[] {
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

export function parseTargetReps(repsField: string | null | undefined): number {
  if (!repsField) return 8;
  const m = repsField.match(/(\d+)\s*[-–]?\s*(\d+)?/);
  if (!m) return 8;
  return parseInt(m[2] ?? m[1], 10);
}

export function parseRepFloor(repsField: string | null | undefined): number {
  if (!repsField) return 6;
  const m = repsField.match(/(\d+)\s*[-–]?\s*(\d+)?/);
  if (!m) return 6;
  return parseInt(m[1], 10);
}

export type Decision = {
  type: "load_increase" | "rep_pr" | "maintain";
  proposedWeight: number | null;
  proposedReps: number | null;
  proposedSets: number | null;
  reasoning: string;
  confidence: number;
};

/**
 * The scan's decision for one lift. Loads are pounds; `unit` and `equipment`
 * put an increase on her plates (`steppedIncreaseLb`) and word the reason in
 * her unit. Before 2026-12-17 a kg athlete's increase added pounds (22.5 kg
 * goblet squat → 27.04 kg) and read "add 10 lb".
 */
export function decide(
  aggs: SessionAggregate[],
  targetReps: number,
  targetSets: number,
  isUpper: boolean,
  repFloor: number,
  equipment: string | null = null,
  unit: PlateUnit = "lb",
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
      const lastLb = recentSessionsInput[0].weightLb;
      const proposedWeight = steppedIncreaseLb(lastLb, dpd.weightIncrement, equipment, unit);
      let reason = dpd.reasoning;
      if (unit === "kg") {
        const addKg = Math.round((proposedWeight - lastLb) / LB_PER_KG * 10) / 10;
        reason = `All sets reached ${targetReps} reps — add ${addKg} kg (to ${formatLoad(proposedWeight, "kg")} kg) and reset to ${dpd.proposedReps} reps.`;
      }
      return {
        type: "load_increase",
        proposedWeight,
        proposedReps: dpd.proposedReps,
        proposedSets: targetSets,
        reasoning: reason + (avgRpe !== null ? ` Avg RPE: ${avgRpe.toFixed(1)}.` : ""),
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

/**
 * An increase held back by a gate (readiness "stop", pain, a cycle-phase
 * hold): her last load, with a reason that says so in her unit. Before
 * 2026-12-17 a held card kept the engine's reason, so the coach read
 * "holding load. All sets reached 10 reps — add 10 lb and reset to 8 reps."
 * next to 135 → 135 lb (Session B). The reps stay the engine's (its reset
 * rep target at the same load), so the card never asks for more work.
 */
export function heldIncrease(d: Decision, lastLb: number | null, targetReps: number, unit: PlateUnit): Decision {
  const load = lastLb ?? d.proposedWeight;
  const at = load == null ? "her current load" : `${formatLoad(load, unit)} ${unit}`;
  const reps = d.proposedReps ?? targetReps;
  return {
    ...d,
    type: "maintain",
    proposedWeight: load,
    reasoning: `Holding at ${at} for ${reps} reps: all sets reached ${targetReps} reps, and the increase waits.`,
  };
}
