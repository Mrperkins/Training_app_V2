/**
 * Prenatal (intrapartum) pathway: Aithos never sets a calorie deficit.
 *
 * Session B 2026-12-20. The fat-loss engine engaged on the calorie goal
 * ("lose_fat") whatever the pathway, so a fat-loss athlete who switched to
 * the prenatal pathway kept a 500–1000 kcal/day deficit. This is a
 * deterministic guard, not a pregnancy nutrition engine: it removes the
 * deficit and leaves calories at estimated maintenance, the same pause the
 * sustained-low-EA safety layer already applies. How much more to eat in
 * pregnancy is for her midwife or obstetrician (and a professional-review
 * decision for Aithos); nothing here prescribes it.
 */

/** Pathways on which no calorie deficit is ever applied. */
export function deficitBlockedByPathway(pathway: string | null | undefined): boolean {
  return pathway === "intrapartum";
}

export const PRENATAL_NO_DEFICIT_REASON =
  "You're on the prenatal pathway, so Aithos doesn't set a calorie deficit. Calories are at your estimated maintenance. Ask your midwife or obstetrician how much to eat as your pregnancy progresses.";

/** Note for AI prompts (the Nutritionist) so the model never suggests one either. */
export const PRENATAL_NO_DEFICIT_NOTE =
  "Prenatal pathway: no calorie deficit is set and you must not recommend one or any weight-loss target. Calories shown are estimated maintenance; for how much to eat in pregnancy, refer her to her midwife or obstetrician.";

type DeficitBlock = { calories: number; carbsG: number; appliedDeficitKcal: number; projectedWeeklyChangeLb: number };

/** The same targets with the applied deficit added back as carbohydrate (calories = estimated TDEE). */
export function withoutDeficit<T extends DeficitBlock>(r: T): T {
  const add = Math.max(0, r.appliedDeficitKcal);
  return {
    ...r,
    calories: r.calories + add,
    carbsG: r.carbsG + Math.round(add / 4),
    appliedDeficitKcal: 0,
    projectedWeeklyChangeLb: 0,
  };
}
