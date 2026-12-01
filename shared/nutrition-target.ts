/**
 * shared/nutrition-target.ts
 *
 * The ONE calculation of "what should I eat today" shared by the primary
 * Nutrition tab (client/src/aithos/data.tsx) and the nutrition tools page
 * (client/src/pages/nutrition.tsx). They used to diverge: the tools page
 * applied the Daily Synthesis kcal delta and the recomp training/rest-day
 * plan but ignored the fat-loss block; the primary tab used the fat-loss
 * block but ignored the synthesis delta and the recomp day plan — so the
 * same athlete saw two different targets.
 *
 * Precedence (safety first):
 *   1. postpartum (lactating) block when that mode is active
 *   2. recomp week plan → today's training/rest-day row
 *   3. fat-loss block (TDEE − deficit, with its own safety pause)
 *   4. standard targets (profile recommendations)
 * Then the Daily Synthesis kcal delta is applied to carbs (protein is a
 * floor, fat unchanged), never cutting a lactating athlete's calories and
 * never below 1,200 kcal.
 */

export interface MacroBlock { calories: number; proteinG: number | null; carbsG: number | null; fatG: number | null }

export interface NutritionTargetsResponse {
  mode?: string | null;
  standard?: Partial<MacroBlock> | null;
  fatLoss?: (Partial<MacroBlock> & { deficitPaused?: { reason: string } | null }) | null;
  postpartum?: Partial<MacroBlock> | null;
  recomp?: { weekPlan?: Array<Partial<MacroBlock> & { isTrainingDay?: boolean }> } | null;
  [k: string]: unknown;
}

export interface ResolvedNutritionTarget extends MacroBlock {
  source: "postpartum" | "recomp" | "fatLoss" | "standard";
  dayTypeLabel: string | null;
  /** Synthesis adjustment actually applied today (kcal), with its note. */
  shift: { delta: number; note: string } | null;
}

const valid = <T extends Partial<MacroBlock>>(b: T | null | undefined): b is T & MacroBlock =>
  !!b && typeof b.calories === "number" && b.calories > 0;

export function resolveNutritionTarget(
  targets: NutritionTargetsResponse | null | undefined,
  opts: { date?: Date; synthesis?: { nutrition?: { kcalDelta?: number; note?: string } } | null } = {},
): ResolvedNutritionTarget | null {
  if (!targets) return null;
  let base: MacroBlock | null = null;
  let source: ResolvedNutritionTarget["source"] = "standard";
  let dayTypeLabel: string | null = null;

  if (targets.mode === "postpartum_lactating" && valid(targets.postpartum)) {
    base = targets.postpartum; source = "postpartum";
  } else if (targets.mode === "recomp" && targets.recomp?.weekPlan?.length) {
    const d = opts.date ?? new Date();
    const row = targets.recomp.weekPlan[(d.getDay() + 6) % 7];
    if (valid(row)) {
      base = row; source = "recomp";
      dayTypeLabel = row.isTrainingDay ? "Training day" : "Rest day";
    }
  }
  if (!base && valid(targets.fatLoss)) { base = targets.fatLoss; source = "fatLoss"; }
  if (!base && valid(targets.standard)) { base = targets.standard; source = "standard"; }
  if (!base) return null;

  const out: ResolvedNutritionTarget = {
    calories: Math.round(base.calories),
    proteinG: base.proteinG ?? null,
    carbsG: base.carbsG ?? null,
    fatG: base.fatG ?? null,
    source, dayTypeLabel, shift: null,
  };

  let delta = opts.synthesis?.nutrition?.kcalDelta ?? 0;
  if (source === "postpartum" || targets.mode === "postpartum_lactating") delta = Math.max(0, delta);
  if (delta !== 0) {
    const carbs = out.carbsG ?? 0;
    const newCarbs = Math.max(0, carbs + Math.round(delta / 4));
    const applied = (newCarbs - carbs) * 4;
    const newCalories = Math.max(1200, out.calories + applied);
    const realApplied = newCalories - out.calories;
    if (realApplied !== 0) {
      // Keep carbs consistent with the calories actually applied (the
      // 1,200 floor can absorb part of a cut).
      out.carbsG = out.carbsG == null ? null : Math.max(0, carbs + Math.round(realApplied / 4));
      out.calories = newCalories;
      out.shift = { delta: realApplied, note: opts.synthesis?.nutrition?.note ?? "" };
    }
  }
  return out;
}
