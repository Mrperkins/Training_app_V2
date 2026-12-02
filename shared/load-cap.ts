/**
 * Load caps: one place that decides how much of an athlete's normal working
 * load they are told to use today, and how a capped day is kept out of the
 * baseline for later prescriptions.
 *
 * Caps come from several deterministic sources (Daily Synthesis directive,
 * an active pain report's reduce_load plan, a rehab phase, a forced-deload
 * window, a wedding-prep post-event Transition). They never multiply: the
 * single most restrictive cap applies.
 *
 * Every set logged under a cap records that cap (`set_logs.load_cap_pct`).
 * Progression then builds from the most recent *uncapped* sessions, so a
 * lighter day is never mistaken for the athlete's new normal — consecutive
 * caution days don't shrink the load, and full loading comes back as soon
 * as the cap lifts.
 */

export type LoadCapSource = "readiness" | "pain" | "rehab" | "forced_deload" | "event_transition";

export interface LoadCap {
  source: LoadCapSource;
  /** Fraction of normal working load, 0 < capPct < 1. */
  capPct: number;
}

/** Most restrictive cap, or 1 when nothing caps today. Values outside (0, 1) are ignored. */
export function combineLoadCaps(caps: Array<number | null | undefined>): number {
  const valid = caps.filter((c): c is number => typeof c === "number" && Number.isFinite(c) && c > 0 && c < 1);
  return valid.length ? Math.min(...valid) : 1;
}

/**
 * Pain cap for one exercise: an active reduce_load plan cuts working weight
 * on the affected muscle groups. Groups the plan says to avoid are swapped,
 * not loaded lighter, so they get no cap here.
 */
export function painLoadCap(
  muscleGroup: string | null | undefined,
  mods: { reduceLoadMuscleGroups: string[]; avoidMuscleGroups: string[]; loadReductionPct: number } | null | undefined,
): number {
  if (!mods || !muscleGroup) return 1;
  const mg = muscleGroup.toLowerCase();
  if (mods.avoidMuscleGroups.some(m => m.toLowerCase() === mg)) return 1;
  if (!mods.reduceLoadMuscleGroups.some(m => m.toLowerCase() === mg)) return 1;
  const pct = Math.max(0, Math.min(100, mods.loadReductionPct || 0));
  return pct > 0 ? 1 - pct / 100 : 1;
}

/**
 * Wedding-prep post-event Transition: a maintenance load (intensityMultiplier,
 * 0.85) until the athlete picks a new pathway. It is a cap like the others:
 * recorded on the sets done under it, so a maintenance session is never the
 * next session's baseline (otherwise 100 → 85 → 72 → … every session).
 * Realization keeps load (volume only), so it is not a cap.
 */
export function eventTransitionLoadCap(block: { block: string; intensityMultiplier: number } | null | undefined): number {
  if (!block || block.block !== "Transition") return 1;
  const m = block.intensityMultiplier;
  return Number.isFinite(m) && m > 0 && m < 1 ? m : 1;
}

export interface CappedSession {
  /** Smallest cap recorded on the session's sets; 1 (or null) means uncapped. */
  loadCap: number | null;
}

/** A session's cap from its sets' recorded caps (legacy rows without a cap count as uncapped). */
export function sessionLoadCap(setCaps: Array<number | null | undefined>): number {
  return combineLoadCaps(setCaps);
}

/**
 * Picks the sessions progression should build from (newest first in, newest
 * first out). Uncapped sessions when there are any; otherwise all sessions,
 * with `baselineCap` saying how far below normal they were.
 */
export function progressionBaseline<T extends CappedSession>(sessionsNewestFirst: T[]): { sessions: T[]; baselineCap: number; skippedCapped: number } {
  const uncapped = sessionsNewestFirst.filter(s => s.loadCap == null || s.loadCap >= 1);
  if (uncapped.length > 0) {
    return { sessions: uncapped, baselineCap: 1, skippedCapped: sessionsNewestFirst.length - uncapped.length };
  }
  const newest = sessionsNewestFirst[0];
  return { sessions: sessionsNewestFirst, baselineCap: newest?.loadCap ?? 1, skippedCapped: 0 };
}

/**
 * The multiplier to apply to a weight that was derived from the baseline.
 * Normal ≈ baseline / baselineCap, so today's target is
 * todayCap × baseline / baselineCap. Never above 1: when the only history is
 * a capped day we hold that weight rather than jumping back up on an
 * estimate.
 */
export function effectiveLoadCap(todayCap: number, baselineCap: number): number {
  const today = todayCap > 0 && todayCap < 1 ? todayCap : 1;
  const base = baselineCap > 0 && baselineCap < 1 ? baselineCap : 1;
  return Math.min(1, today / base);
}
