/**
 * Limits on a logged set. The logger stored whatever was typed: -50 lb,
 * 99,999 lb, 9,999 reps and RPE 99 all saved, and one typo then became a
 * personal record and a leaderboard score. The client checks before it saves
 * and the server checks again, so an old client or a queued offline set can't
 * get round it.
 */
import type { EntryWeightUnit } from "./weight-entry";

/** Heavier than any raw or equipped lift on record; still catches an extra digit. */
export const MAX_SET_WEIGHT_LB = 1500;
export const MAX_SET_REPS = 200;
export const MAX_RPE = 10;

export interface SetValues {
  weight?: number | null;
  reps?: number | null;
  rpe?: number | null;
}

const given = (n: number | null | undefined): n is number => n != null;

/**
 * Why this set can't be saved, in words for the athlete, or null when it's
 * fine. Blanks are allowed here: whether a weight is needed depends on the
 * exercise (`needsWeight`).
 */
export function setValueProblem(v: SetValues, unit: EntryWeightUnit = "lb"): string | null {
  const maxWeight = unit === "kg" ? "680 kg" : "1,500 lb";
  if (given(v.weight) && (!Number.isFinite(v.weight) || v.weight < 0 || v.weight > MAX_SET_WEIGHT_LB)) {
    return `Check the weight. It should be between 0 and ${maxWeight}.`;
  }
  if (given(v.reps) && (!Number.isInteger(v.reps) || v.reps < 1 || v.reps > MAX_SET_REPS)) {
    return `Check the reps. They should be between 1 and ${MAX_SET_REPS}.`;
  }
  if (given(v.rpe) && (!Number.isFinite(v.rpe) || v.rpe < 1 || v.rpe > MAX_RPE)) {
    return `Check the effort (RPE). It should be between 1 and ${MAX_RPE}.`;
  }
  return null;
}

/** Barbell, dumbbell and other loaded moves need a weight; bodyweight, band and cardio moves don't. */
export function needsWeight(equipment: string | null | undefined): boolean {
  return /barbell|dumbbell|kettlebell|machine|cable|smith|trap.?bar|plate/i.test(equipment ?? "");
}
