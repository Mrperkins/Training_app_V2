/**
 * shared/session-adjust.ts
 *
 * Turns a Daily Synthesis training directive into concrete, explainable
 * changes to today's prescribed session.
 *
 * Earlier versions multiplied *sets* by the directive's `loadPct`, which
 * confused two different levers: `loadPct` is an intensity target
 * (~85% / ~70% of normal load), and cutting a 3-set exercise to 2 is a
 * 33% volume cut for that exercise, not 15%. This module treats the
 * session as a whole and uses the right lever for each goal:
 *
 *   reduce (Caution readiness, reduce_load pain, severe circadian, …)
 *     • intensity: main lifts at ~85% load, target RPE −1 everywhere
 *       (stop 1–2 reps shy) — the load cap itself is applied by the
 *       progression endpoint so the suggested weight changes;
 *     • volume: a small trim taken from ACCESSORY work only — one set off
 *       the accessories that have 3+, capped at ~15% of session sets.
 *       Main lifts keep every set so the training stimulus survives.
 *     • low-volume sessions (nothing to trim) change intensity only.
 *
 *   deload (Stop readiness, forced-deload window)
 *     • intensity: ~70% load, RPE −2;
 *     • volume: ~⅓ fewer sets — accessories first, then main lifts down
 *       to 2 sets; never below 1 set per exercise.
 *
 *   full / rest → no change here (rest is enforced by the forced-rest gate).
 *
 * The result is stateless: it is always computed from the programme's
 * base prescription, so tomorrow's "full" day returns to normal with no
 * residue from today's adjustment.
 */

import { patternFor } from "./catalog/exercises";

export type SessionDirective = "full" | "reduce" | "deload" | "rest";
export type ExerciseRole = "main" | "accessory";

export interface AdjustableRow {
  id: number;
  sets: number | null;
  rpe?: number | null;
  orderIndex?: number | null;
  /** Optional hint; defaults to the first two exercises being main lifts. */
  role?: ExerciseRole;
}

export interface RowAdjustment {
  setsFrom: number;
  setsTo: number;
  rpeFrom: number | null;
  rpeTo: number | null;
  loadPct: number;
  role: ExerciseRole;
  /** Set when a stricter cap than the directive's sets this exercise's load (shared/load-cap.ts). */
  loadCapSource?: "pain";
}

export interface SessionAdjustmentSummary {
  directive: Exclude<SessionDirective, "full" | "rest">;
  reason: string;
  setsBefore: number;
  setsAfter: number;
  loadPct: number;
  rpeDelta: number;
  /** One-line, athlete-facing description of what changed. */
  headline: string;
}

export interface AdjustedSession<T> {
  rows: Array<T & { adjustment: RowAdjustment | null }>;
  summary: SessionAdjustmentSummary | null;
}

const RULES = {
  reduce: { loadPct: 85, rpeDelta: -1, maxCutFraction: 0.15 },
  deload: { loadPct: 70, rpeDelta: -2, maxCutFraction: 0.34 },
} as const;

function roleOf(row: AdjustableRow, index: number): ExerciseRole {
  return row.role ?? (index < 2 ? "main" : "accessory");
}

const COMPOUND = new Set(["squat", "hinge", "lunge", "h_push", "v_push", "h_pull", "v_pull"]);

/**
 * Classifies an exercise as a main lift (multi-joint pattern in the first
 * three slots of the session) or an accessory (isolation work, or anything
 * after the opening block). Used to protect the stimulus that matters most.
 */
export function roleForExercise(ex: { name: string; muscleGroup: string } | null | undefined, position: number): ExerciseRole {
  if (!ex) return position < 2 ? "main" : "accessory";
  return position < 3 && COMPOUND.has(patternFor(ex)) ? "main" : "accessory";
}

export function adjustSession<T extends AdjustableRow>(
  rows: readonly T[],
  directive: SessionDirective | null | undefined,
  reason = "",
): AdjustedSession<T> {
  const ordered = [...rows].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  const passthrough = { rows: rows.map(r => ({ ...r, adjustment: null })), summary: null };
  if (directive !== "reduce" && directive !== "deload") return passthrough;
  if (!rows.length) return passthrough;

  const rule = RULES[directive];
  const roles = new Map(ordered.map((r, i) => [r.id, roleOf(r, i)]));
  const sets = new Map(rows.map(r => [r.id, Math.max(0, r.sets ?? 0)]));
  const before = [...sets.values()].reduce((a, b) => a + b, 0);
  let budget = Math.round(before * rule.maxCutFraction);

  // Accessories first, latest first (they're the most expendable).
  const accessories = ordered.filter(r => roles.get(r.id) === "accessory").reverse();
  const mains = ordered.filter(r => roles.get(r.id) === "main").reverse();

  if (directive === "reduce") {
    for (const r of accessories) {
      if (budget <= 0) break;
      const s = sets.get(r.id)!;
      if (s >= 3) { sets.set(r.id, s - 1); budget--; }
    }
  } else {
    // Deload: take accessories down toward 2 (then 1), then main lifts toward 2.
    const passes: Array<[readonly T[], number]> = [[accessories, 2], [mains, 2], [accessories, 1]];
    for (const [group, floor] of passes) {
      let progressed = true;
      while (budget > 0 && progressed) {
        progressed = false;
        for (const r of group) {
          if (budget <= 0) break;
          const s = sets.get(r.id)!;
          if (s > floor) { sets.set(r.id, s - 1); budget--; progressed = true; }
        }
      }
    }
  }

  const out = rows.map(r => {
    const role = roles.get(r.id)!;
    const setsFrom = Math.max(0, r.sets ?? 0);
    const setsTo = sets.get(r.id)!;
    const rpeFrom = r.rpe ?? null;
    const rpeTo = rpeFrom == null ? null : Math.max(5, rpeFrom + rule.rpeDelta);
    return {
      ...r,
      sets: setsTo,
      rpe: rpeTo ?? r.rpe ?? null,
      adjustment: { setsFrom, setsTo, rpeFrom, rpeTo, loadPct: rule.loadPct, role },
    };
  });
  const after = [...sets.values()].reduce((a, b) => a + b, 0);
  const cut = before - after;
  const lighter = directive === "reduce" ? "~85% load, 1–2 reps in reserve" : "~70% load, an easy 3+ reps in reserve";
  const headline = cut > 0
    ? `${lighter}; ${cut} ${directive === "reduce" ? "accessory " : ""}set${cut === 1 ? "" : "s"} trimmed (${before} → ${after}).`
    : `${lighter}; every set kept.`;
  return {
    rows: out,
    summary: { directive, reason, setsBefore: before, setsAfter: after, loadPct: rule.loadPct, rpeDelta: rule.rpeDelta, headline },
  };
}

/** Load multiplier the progression endpoint applies for a synthesis directive (1 = none). */
export function synthesisLoadCap(directive: SessionDirective | null | undefined): number {
  if (directive === "reduce") return RULES.reduce.loadPct / 100;
  if (directive === "deload") return RULES.deload.loadPct / 100;
  return 1;
}
