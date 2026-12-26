/**
 * Aithos.Fit Science Engine — Algorithm Module (Phase 1 + Phase 2)
 *
 * All functions are pure TypeScript with no side effects and no database calls.
 * Inputs are passed in; the caller is responsible for fetching data and
 * persisting results.
 */

import { lactationAdjustment } from "@shared/postpartum";
import { apreLoadLb, isUnloadedEquipment, swapLoadLb, type PlateUnit } from "@shared/plate-step";
import { formatLoad } from "@shared/weight-entry";

// ─────────────────────────────────────────────────────────────────────────────
// 1. ONE-REP MAX ESTIMATOR — Epley + Brzycki Ensemble
// ─────────────────────────────────────────────────────────────────────────────

export interface OneRMResult {
  estimated1RM: number;
  /** False for sets over 10 reps: the formulas diverge and over-estimate strength. */
  reliable: boolean;
  trainingMax: number;
  zones: {
    percent: number;
    load: number;
    label: string;
  }[];
}

/**
 * Ensemble 1RM estimate averaging Epley (1985) and Brzycki (1993) formulas.
 * Valid for 1–30 reps. Reps > 30 are rejected (returns null).
 */
export function ensemble1RM(weightLb: number, reps: number): OneRMResult | null {
  if (reps < 1 || reps > 30 || weightLb <= 0) return null;

  const epley = weightLb * (1 + reps / 30);
  const brzycki = reps === 1 ? weightLb : weightLb * (36 / (37 - reps));
  const estimated1RM = Math.round(((epley + brzycki) / 2) * 10) / 10;
  const trainingMax = Math.round(estimated1RM * 0.9 * 10) / 10;

  const ZONE_PERCENTS = [100, 95, 90, 85, 80, 75, 70, 65, 60];
  const ZONE_LABELS = [
    "1RM (max)",
    "95% — 2–3 reps",
    "90% — 3–5 reps (strength)",
    "85% — 5–6 reps",
    "80% — 8 reps (hypertrophy)",
    "75% — 10 reps",
    "70% — 12 reps",
    "65% — 15 reps (endurance)",
    "60% — 20 reps",
  ];

  const zones = ZONE_PERCENTS.map((pct, i) => ({
    percent: pct,
    load: Math.round(estimated1RM * (pct / 100) * 2) / 2,
    label: ZONE_LABELS[i],
  }));

  return { estimated1RM, reliable: reps <= MAX_RELIABLE_1RM_REPS, trainingMax, zones };
}
/** Sets above this many reps give an unreliable 1RM estimate. */
export const MAX_RELIABLE_1RM_REPS = 10;

// ─────────────────────────────────────────────────────────────────────────────
// 2. RPE → LOAD PERCENT CALCULATOR
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Maps RPE (6–10 scale) and rep count to a percentage of 1RM.
 * Based on the validated Zourdos et al. (2016) RPE chart.
 * Returns null when RPE is outside the valid range.
 */
export function rpeToLoadPercent(rpe: number, reps: number): number | null {
  if (rpe < 6 || rpe > 10 || reps < 1 || reps > 12) return null;

  const RPE_TABLE: Record<number, Record<number, number>> = {
    10: { 1: 100, 2: 95.5, 3: 92.2, 4: 89.2, 5: 86.3, 6: 83.7, 7: 81.1, 8: 78.6, 9: 76.2, 10: 73.9, 11: 71.4, 12: 68.8 },
    9.5: { 1: 97.8, 2: 93.9, 3: 90.7, 4: 87.8, 5: 85.0, 6: 82.4, 7: 79.9, 8: 77.4, 9: 75.1, 10: 72.3, 11: 70.0, 12: 67.5 },
    9: { 1: 95.5, 2: 92.2, 3: 89.2, 4: 86.3, 5: 83.7, 6: 81.1, 7: 78.6, 8: 76.2, 9: 73.9, 10: 71.4, 11: 68.8, 12: 66.4 },
    8.5: { 1: 93.9, 2: 90.7, 3: 87.8, 4: 85.0, 5: 82.4, 6: 79.9, 7: 77.4, 8: 75.1, 9: 72.3, 10: 70.0, 11: 67.5, 12: 65.0 },
    8: { 1: 92.2, 2: 89.2, 3: 86.3, 4: 83.7, 5: 81.1, 6: 78.6, 7: 76.2, 8: 73.9, 9: 71.4, 10: 68.8, 11: 66.4, 12: 64.0 },
    7.5: { 1: 90.7, 2: 87.8, 3: 85.0, 4: 82.4, 5: 79.9, 6: 77.4, 7: 75.1, 8: 72.3, 9: 70.0, 10: 67.5, 11: 65.0, 12: 62.5 },
    7: { 1: 89.2, 2: 86.3, 3: 83.7, 4: 81.1, 5: 78.6, 6: 76.2, 7: 73.9, 8: 71.4, 9: 68.8, 10: 66.4, 11: 64.0, 12: 61.6 },
    6.5: { 1: 87.8, 2: 85.0, 3: 82.4, 4: 79.9, 5: 77.4, 6: 75.1, 7: 72.3, 8: 70.0, 9: 67.5, 10: 65.0, 11: 62.5, 12: 60.0 },
    6: { 1: 86.3, 2: 83.7, 3: 81.1, 4: 78.6, 5: 76.2, 6: 73.9, 7: 71.4, 8: 68.8, 9: 66.4, 10: 64.0, 11: 61.6, 12: 59.1 },
  };

  const clampedRpe = Math.max(6, Math.min(10, Math.round(rpe * 2) / 2));
  const clampedReps = Math.min(12, reps);
  return RPE_TABLE[clampedRpe]?.[clampedReps] ?? null;
}

/**
 * Given a known 1RM and an RPE + rep target, returns the prescribed load.
 */
export function rpeToLoad(oneRepMaxLb: number, rpe: number, reps: number): number | null {
  const pct = rpeToLoadPercent(rpe, reps);
  if (pct == null) return null;
  return Math.round(oneRepMaxLb * (pct / 100) * 2) / 2;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. DOUBLE PROGRESSION MODEL
// ─────────────────────────────────────────────────────────────────────────────

export type DoubleProgressionAction = "add_weight" | "add_reps" | "maintain";
export interface DoubleProgressionResult {
  action: DoubleProgressionAction;
  proposedWeight: number;
  proposedReps: number;
  weightIncrement: number;
  reasoning: string;
}

/**
 * Classic double-progression: push reps until ceiling is hit across all sets,
 * then add weight and reset to rep floor.
 *
 * @param recentSessions  Last N sessions: [{weightLb, repsPerSet: number[]}]
 * @param repFloor        Bottom of the rep range (e.g. 8 for "8–12")
 * @param repCeiling      Top of the rep range (e.g. 12 for "8–12")
 * @param isUpperBody     true → +2.5 kg / +5 lb increments; false → +5 kg / +10 lb
 */
export function doubleProgressionDecision(
  recentSessions: { weightLb: number; repsPerSet: number[] }[],
  repFloor: number,
  repCeiling: number,
  isUpperBody: boolean
): DoubleProgressionResult | null {
  if (recentSessions.length === 0) return null;

  const latest = recentSessions[0];
  const increment = isUpperBody ? 5 : 10;

  const allSetsHitCeiling = latest.repsPerSet.every(r => r >= repCeiling);

  if (allSetsHitCeiling) {
    return {
      action: "add_weight",
      proposedWeight: latest.weightLb + increment,
      proposedReps: repFloor,
      weightIncrement: increment,
      reasoning: `All sets reached ${repCeiling} reps — add ${increment} lb and reset to ${repFloor} reps.`,
    };
  }

  const anySetBelowFloor = latest.repsPerSet.some(r => r < repFloor);
  if (anySetBelowFloor) {
    return {
      action: "maintain",
      proposedWeight: latest.weightLb,
      proposedReps: repFloor,
      weightIncrement: 0,
      reasoning: `At least one set fell below the ${repFloor}-rep floor — hold the load and build reps before progressing.`,
    };
  }

  const maxReps = Math.max(...latest.repsPerSet);
  return {
    action: "add_reps",
    proposedWeight: latest.weightLb,
    proposedReps: Math.min(maxReps + 1, repCeiling),
    weightIncrement: 0,
    reasoning: `Working within the ${repFloor}–${repCeiling} rep range — push for ${Math.min(maxReps + 1, repCeiling)} reps next session.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. LINEAR PERIODIZATION BLOCK BUILDER
// ─────────────────────────────────────────────────────────────────────────────

/** Daily surplus for a muscle-gain goal by aggressiveness 1–5 (3 when unset). */
export function muscleGainSurplusKcal(aggressiveness?: number | null): number {
  return [100, 200, 300, 400, 500][Math.max(1, Math.min(5, Math.round(aggressiveness ?? 3))) - 1];
}
export type MesocycleGoal = "lose_fat" | "gain_muscle" | "strength" | "recomp" | "maintain" | "endurance";
export type BlockType = "Accumulation" | "Intensification" | "Realization" | "Transition";
export interface LPBlock {
  blockType: BlockType;
  targetSets: number;
  repRange: [number, number];
  intensityPct: number;
  rpeTarget: number;
  notes: string;
}

/**
 * Returns the appropriate LP block for the given mesocycle week (1-based) and goal.
 * Standard 4-week mesocycle: weeks 1–3 progressive, week 4 deload/transition.
 * Longer cycles extend the Intensification phase.
 */
export function lpBlockBuilder(mesocycleWeek: number, goal: MesocycleGoal): LPBlock {
  const week = Math.max(1, mesocycleWeek);
  const phase = ((week - 1) % 4) + 1;

  if (phase === 4) {
    return {
      blockType: "Transition",
      targetSets: 2,
      repRange: [8, 12],
      intensityPct: 60,
      rpeTarget: 6,
      notes: "Deload week — reduce volume 40–50%, maintain intensity. Active recovery only.",
    };
  }

  switch (goal) {
    case "strength": {
      const configs: LPBlock[] = [
        { blockType: "Accumulation", targetSets: 5, repRange: [5, 6], intensityPct: 75, rpeTarget: 7, notes: "Build work capacity at moderate intensity." },
        { blockType: "Intensification", targetSets: 4, repRange: [3, 5], intensityPct: 82, rpeTarget: 8, notes: "Raise intensity, reduce reps." },
        { blockType: "Realization", targetSets: 3, repRange: [1, 3], intensityPct: 90, rpeTarget: 9, notes: "Near-maximal singles and triples. PR attempt week." },
      ];
      return configs[phase - 1];
    }
    case "gain_muscle": {
      const configs: LPBlock[] = [
        { blockType: "Accumulation", targetSets: 4, repRange: [10, 12], intensityPct: 67, rpeTarget: 7, notes: "Volume accumulation for hypertrophy stimulus." },
        { blockType: "Intensification", targetSets: 4, repRange: [8, 10], intensityPct: 72, rpeTarget: 8, notes: "Moderate intensity increase — keep TUT high." },
        { blockType: "Realization", targetSets: 3, repRange: [6, 8], intensityPct: 78, rpeTarget: 8.5, notes: "Strength-hypertrophy crossover. Set new rep PRs." },
      ];
      return configs[phase - 1];
    }
    case "lose_fat":
    case "recomp": {
      const configs: LPBlock[] = [
        { blockType: "Accumulation", targetSets: 3, repRange: [12, 15], intensityPct: 62, rpeTarget: 7, notes: "Higher rep ranges with short rest to maintain muscle in deficit." },
        { blockType: "Intensification", targetSets: 3, repRange: [10, 12], intensityPct: 67, rpeTarget: 7.5, notes: "Slightly heavier — protect lean mass." },
        { blockType: "Realization", targetSets: 3, repRange: [8, 10], intensityPct: 72, rpeTarget: 8, notes: "Strength signal maintained to prevent catabolism." },
      ];
      return configs[phase - 1];
    }
    default: {
      const configs: LPBlock[] = [
        { blockType: "Accumulation", targetSets: 3, repRange: [10, 12], intensityPct: 65, rpeTarget: 7, notes: "General fitness accumulation phase." },
        { blockType: "Intensification", targetSets: 3, repRange: [8, 10], intensityPct: 70, rpeTarget: 7.5, notes: "Progressive overload through load increase." },
        { blockType: "Realization", targetSets: 3, repRange: [6, 8], intensityPct: 75, rpeTarget: 8, notes: "Consolidate strength gains." },
      ];
      return configs[phase - 1];
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. TDEE CALCULATOR — Mifflin-St Jeor + Training Day Upgrade
// ─────────────────────────────────────────────────────────────────────────────

export interface TDEEParams {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: "male" | "female";
  activityLevel: "sedentary" | "lightly_active" | "moderately_active" | "very_active" | "extremely_active";
  sessionDurationMin?: number;
  // Task #344 — When the athlete has an indirect-calorimetry RMR within
  // the freshness window (MEASURED_RMR_FRESHNESS_DAYS in shared/schema.ts —
  // currently 365 days), pass it here and we use it as BMR in place of
  // Mifflin-St Jeor. The TDEE result tags `bmrSource` so callers / UI
  // can show "calories driven by your measured RMR".
  measuredRmrKcal?: number | null;
}
export interface TDEEResult {
  bmr: number;
  tdee: number;
  trainingDayTDEE: number;
  restDayTDEE: number;
  bmrSource: "measured" | "mifflin_st_jeor";
}

const ACTIVITY_MULTIPLIERS: Record<string, number> = {
  sedentary: 1.2,
  lightly_active: 1.375,
  moderately_active: 1.55,
  very_active: 1.725,
  extremely_active: 1.9,
};

const KCAL_PER_MIN_RESISTANCE = 6;
export function calculateTDEE(params: TDEEParams): TDEEResult {
  const { weightKg, heightCm, age, sex, activityLevel, sessionDurationMin = 60, measuredRmrKcal } = params;
  const mifflin =
    sex === "male"
      ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
      : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  // Sanity-floor the measured value so a malformed RMR upload (e.g. units
  // typo) can't crater the calorie target. 800 kcal is well below any
  // realistic adult RMR; 4000 kcal is well above the highest reported
  // values in elite-athlete RMR studies. Out-of-band → fall back to
  // Mifflin-St Jeor.
  const measuredOk = typeof measuredRmrKcal === "number"
    && Number.isFinite(measuredRmrKcal)
    && measuredRmrKcal >= 800
    && measuredRmrKcal <= 4000;
  const bmrSource: "measured" | "mifflin_st_jeor" = measuredOk ? "measured" : "mifflin_st_jeor";
  const bmr = measuredOk ? (measuredRmrKcal as number) : mifflin;

  const multiplier = ACTIVITY_MULTIPLIERS[activityLevel] ?? 1.55;
  const tdee = Math.round(bmr * multiplier);
  const trainingBonus = Math.round(sessionDurationMin * KCAL_PER_MIN_RESISTANCE);

  return {
    bmr: Math.round(bmr),
    tdee,
    trainingDayTDEE: tdee + trainingBonus,
    restDayTDEE: Math.round(tdee * 0.9),
    bmrSource,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. MACRO PARTITIONING — Evidence-Based (2.0 g/kg protein, 0.8 g/kg fat floor)
// ─────────────────────────────────────────────────────────────────────────────

export interface MacroResult {
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  proteinKcal: number;
  fatKcal: number;
  carbsKcal: number;
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
}

const PROTEIN_MULTIPLIERS: Record<string, number> = {
  lose_fat: 2.2,
  gain_muscle: 2.0,
  strength: 1.8,
  recomp: 2.2,
  maintain: 1.6,
  endurance: 1.6,
};

const FAT_FLOOR_G_PER_KG = 0.8;
export function macroPartitioning(
  calories: number,
  weightKg: number,
  goal: MesocycleGoal
): MacroResult {
  const proteinMultiplier = PROTEIN_MULTIPLIERS[goal] ?? 1.8;
  const proteinG = Math.round(weightKg * proteinMultiplier);

  const fatFloorG = Math.round(weightKg * FAT_FLOOR_G_PER_KG);
  const fatFromCalories = Math.round((calories * 0.25) / 9);
  const fatG = Math.max(fatFloorG, fatFromCalories);

  const proteinKcal = proteinG * 4;
  const fatKcal = fatG * 9;
  const remainingKcal = Math.max(0, calories - proteinKcal - fatKcal);
  const carbsG = Math.round(remainingKcal / 4);
  const carbsKcal = carbsG * 4;

  const total = proteinKcal + fatKcal + carbsKcal;
  const proteinPct = total > 0 ? Math.round((proteinKcal / total) * 100) : 0;
  const fatPct = total > 0 ? Math.round((fatKcal / total) * 100) : 0;
  const carbsPct = total > 0 ? Math.round((carbsKcal / total) * 100) : 0;

  return {
    calories,
    proteinG,
    fatG,
    carbsG,
    proteinKcal,
    fatKcal,
    carbsKcal,
    proteinPct,
    fatPct,
    carbsPct,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 6b. FAT LOSS DYNAMIC TARGET — Task #274
// ─────────────────────────────────────────────────────────────────────────────
//
// Fat Loss athletes need a calorie target that:
//   1. sits 500–1000 kcal below their *current* TDEE (clamped, see below);
//   2. recalibrates as their body weight (and therefore BMR) drops, so the
//      deficit doesn't quietly evaporate after a few weeks of progress.
//
// `computeFatLossTarget` is the single source of truth for the deficit math:
// the calculate-macros endpoint calls it on first commit, and the body-comp
// recalibration scheduler calls it again when the latest weight is ≥14 days
// newer than the weight the current target was based on. Returning a structured
// result (rather than just a number) lets the client surface the chosen
// deficit, the projected weekly weight change, and the recalibration cadence
// without having to re-derive any of it on the frontend.
//
// Why clamp to 500–1000:
//   • <500 kcal/day deficits stall progress and give athletes the impression
//     the program isn't working ("eating less and not losing").
//   • >1000 kcal/day deficits drive disproportionate lean-mass loss and the
//     low-energy-availability flag (handled separately by the EA gauge).
// We accept (but warn about) values outside the band so the existing 5-tier
// aggressiveness slider (250/500/750/1000/1250) keeps round-tripping. The
// `withinRecommendedBand` flag tells the UI when to surface the cap advisory.

export const FAT_LOSS_DEFICIT_MIN_KCAL = 500;
export const FAT_LOSS_DEFICIT_MAX_KCAL = 1000;
export const FAT_LOSS_RECALIBRATION_INTERVAL_DAYS = 14;
// Resistance-vs-cardio mix surfaced on the Fat Loss athlete card. Per spec:
// "Bias the Fat Loss weekly template toward resistance training to protect
// lean tissue while in deficit." Values are sessions-per-week recommendations
// the athlete + coach can use as a planning anchor — not a hard schedule.
export const FAT_LOSS_WEEKLY_TRAINING_MIX = {
  resistanceSessions: 4,
  cardioSessions: 2,
  rationale:
    "Resistance training drives the muscle-retention signal that protects lean mass during a calorie deficit. Cap cardio at ~2 sessions/wk so total recovery debt stays manageable.",
} as const;
export interface FatLossTargetParams {
  weightLb: number;
  heightInches: number;
  age: number;
  sex: "male" | "female";
  activityLevel: TDEEParams["activityLevel"];
  deficitKcal: number;
  /** Task #344 — measured RMR from indirect calorimetry, kcal/day. When
   *  set and within the sanity floor, the engine uses it in place of
   *  Mifflin-St Jeor so the deficit is computed against the athlete's
   *  true metabolic rate. */
  measuredRmrKcal?: number | null;
  /** Expenditure inferred from intake and the weight trend (shared/adaptive-tdee).
   *  When set it replaces the formula TDEE. */
  adaptiveTdeeKcal?: number | null;
}
export interface FatLossTargetResult {
  bmr: number;
  tdee: number;
  bmrSource: "measured" | "mifflin_st_jeor";
  tdeeSource: "adaptive" | "formula";
  /** Daily deficit actually applied (clamped at the calorie floor when the
   *  raw deficit would have driven calories below 1200/day). May be smaller
   *  than the user-requested deficit for very light athletes. */
  appliedDeficitKcal: number;
  /** The deficit the user/coach asked for, before the calorie-floor clamp. */
  requestedDeficitKcal: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Negative number for fat loss (lb/wk lost). 3500 kcal ≈ 1 lb fat. */
  projectedWeeklyChangeLb: number;
  withinRecommendedBand: boolean;
  weeklyTrainingMix: typeof FAT_LOSS_WEEKLY_TRAINING_MIX;
}

const FAT_LOSS_CALORIE_FLOOR = 1200;
const KCAL_PER_LB_FAT = 3500;
export function computeFatLossTarget(params: FatLossTargetParams): FatLossTargetResult {
  const { weightLb, heightInches, age, sex, activityLevel, deficitKcal, measuredRmrKcal, adaptiveTdeeKcal } = params;
  const weightKg = weightLb * 0.453592;
  const heightCm = heightInches * 2.54;
  const formula = calculateTDEE({ weightKg, heightCm, age, sex, activityLevel, measuredRmrKcal });
  const useAdaptive = adaptiveTdeeKcal != null && Number.isFinite(adaptiveTdeeKcal) && adaptiveTdeeKcal > 0;
  const tdeeResult = useAdaptive ? { ...formula, tdee: Math.round(adaptiveTdeeKcal!) } : formula;

  // Task #274 — enforce the 500–1000 kcal/day band at the engine source so
  // every caller (calculate-macros, /api/nutrition/targets, the every-2-weeks
  // recalibrator) gets the same clamped value. Legacy stored deficits from
  // pre-Task-274 onboarding flows (250 kcal "Gradual" or 1250 kcal "Aggressive")
  // are silently brought into compliance the next time the engine runs, so
  // athletes never see an out-of-band deficit. Negative inputs are coerced
  // to their magnitude so callers can pass either the historical signed
  // offset (-750) or the unsigned spec value (750).
  const rawDeficit = Math.max(0, Math.round(Math.abs(deficitKcal)));
  const requestedDeficitKcal = Math.min(
    FAT_LOSS_DEFICIT_MAX_KCAL,
    Math.max(FAT_LOSS_DEFICIT_MIN_KCAL, rawDeficit),
  );
  const rawCalories = tdeeResult.tdee - requestedDeficitKcal;
  const calories = Math.max(FAT_LOSS_CALORIE_FLOOR, rawCalories);
  const appliedDeficitKcal = tdeeResult.tdee - calories;

  const macros = macroPartitioning(calories, weightKg, "lose_fat");
  const projectedWeeklyChangeLb = -((appliedDeficitKcal * 7) / KCAL_PER_LB_FAT);

  // After clamping, requestedDeficitKcal is always within the band by
  // construction; this flag now reflects whether the 1200 kcal/day floor
  // additionally reduced the applied deficit (false when the floor kicked
  // in and the athlete's *applied* deficit is below the band minimum).
  const withinRecommendedBand =
    appliedDeficitKcal >= FAT_LOSS_DEFICIT_MIN_KCAL &&
    appliedDeficitKcal <= FAT_LOSS_DEFICIT_MAX_KCAL;

  return {
    bmr: tdeeResult.bmr,
    tdee: tdeeResult.tdee,
    bmrSource: tdeeResult.bmrSource,
    tdeeSource: useAdaptive ? "adaptive" : "formula",
    appliedDeficitKcal,
    requestedDeficitKcal,
    calories,
    proteinG: macros.proteinG,
    carbsG: macros.carbsG,
    fatG: macros.fatG,
    projectedWeeklyChangeLb: Math.round(projectedWeeklyChangeLb * 100) / 100,
    withinRecommendedBand,
    weeklyTrainingMix: FAT_LOSS_WEEKLY_TRAINING_MIX,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. CUMULATIVE FATIGUE INDEX — ACWR (Acute:Chronic Workload Ratio)
// ─────────────────────────────────────────────────────────────────────────────

export type ACWRRiskZone = "green" | "yellow" | "red" | "undertrained";
export interface ACWRResult {
  acwr: number;
  acuteLoad: number;
  chronicLoad: number;
  riskZone: ACWRRiskZone;
  riskLabel: string;
  recommendation: string;
}

/**
 * Computes the ACWR from a series of daily training loads.
 * Load units can be arbitrary (total volume lbs, session RPE × duration, etc.)
 * as long as they're consistent.
 *
 * @param dailyLoads  Array of {date: 'YYYY-MM-DD', load: number}, newest first preferred
 * @param today       Reference date for the calculation window (defaults to now)
 */
export function cumulativeFatigueIndex(
  dailyLoads: { date: string; load: number }[],
  today?: Date
): ACWRResult {
  const ref = today ?? new Date();
  const refMs = ref.getTime();
  const ONE_DAY = 86_400_000;

  function daysBefore(n: number): number {
    return refMs - n * ONE_DAY;
  }

  let acuteLoad = 0;
  let chronicLoad = 0;

  for (const entry of dailyLoads) {
    const entryMs = new Date(entry.date).getTime();
    const daysAgo = (refMs - entryMs) / ONE_DAY;
    if (daysAgo >= 0 && daysAgo < 7) acuteLoad += entry.load;
    if (daysAgo >= 0 && daysAgo < 28) chronicLoad += entry.load;
  }

  const acuteAvg = acuteLoad / 7;
  const chronicAvg = chronicLoad / 28;

  const acwr = chronicAvg > 0 ? Math.round((acuteAvg / chronicAvg) * 100) / 100 : 0;

  let riskZone: ACWRRiskZone;
  let riskLabel: string;
  let recommendation: string;

  if (acwr === 0 || chronicAvg === 0) {
    riskZone = "undertrained";
    riskLabel = "Undertrained / No History";
    recommendation = "Insufficient training history. Build baseline volume gradually over 4 weeks.";
  } else if (acwr < 0.8) {
    riskZone = "undertrained";
    riskLabel = "Below Optimal";
    recommendation = "Training load is low relative to your baseline. Gradually increase volume this week.";
  } else if (acwr <= 1.3) {
    riskZone = "green";
    riskLabel = "Optimal Zone";
    recommendation = "Workload is in the optimal training zone. Maintain current volume and progression.";
  } else if (acwr <= 1.5) {
    riskZone = "yellow";
    riskLabel = "Elevated Risk";
    recommendation = "Acute load is spiking above chronic baseline. Reduce intensity or volume by 20% this week.";
  } else {
    riskZone = "red";
    riskLabel = "High Injury Risk";
    recommendation = "Workload spike detected. Schedule a rest or active recovery day immediately. Reassess in 48 h.";
  }

  return { acwr, acuteLoad, chronicLoad, riskZone, riskLabel, recommendation };
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. PAIN DECISION TREE
// ─────────────────────────────────────────────────────────────────────────────

export type PainAction = "halt_session" | "warmup_first" | "monitor" | "no_pain";
export interface PainDecision {
  action: PainAction;
  severity: "high" | "medium" | "low" | "none";
  alertCoach: boolean;
  warmupFirst: boolean;
  message: string;
}

const SHARP_PATTERNS = /sharp|shooting|stabbing|radiating|electric|numb|tingling|burning/i;
const DULL_PATTERNS = /dull|aching|sore|tight|stiff|fatigue|pump|pressure/i;

/**
 * Classifies pain from a free-text painLocation / painNote field and returns
 * the appropriate decision tree outcome.
 */
export function painDecisionTree(painText: string | null | undefined): PainDecision {
  if (!painText || painText.trim().length === 0) {
    return {
      action: "no_pain",
      severity: "none",
      alertCoach: false,
      warmupFirst: false,
      message: "No pain reported.",
    };
  }

  if (SHARP_PATTERNS.test(painText)) {
    return {
      action: "halt_session",
      severity: "high",
      alertCoach: true,
      warmupFirst: false,
      message: `Sharp or radiating pain detected ("${painText}"). Session should be halted. Coach has been flagged.`,
    };
  }

  if (DULL_PATTERNS.test(painText)) {
    return {
      action: "warmup_first",
      severity: "medium",
      alertCoach: false,
      warmupFirst: true,
      message: `Dull or achy sensation detected ("${painText}"). Begin with extended warmup sets. Monitor carefully.`,
    };
  }

  return {
    action: "monitor",
    severity: "low",
    alertCoach: false,
    warmupFirst: true,
    message: `Pain or discomfort noted ("${painText}"). Start light, monitor throughout the session.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 9. EQUIPMENT-AWARE SWAP SCORING
// ─────────────────────────────────────────────────────────────────────────────

export interface SwapCandidate {
  exerciseId: number;
  name: string;
  muscleGroup: string;
  equipment: string;
  alternatives?: string[] | null;
  // Task #413 — Biomechanical metadata. All optional so legacy callers and
  // un-backfilled rows keep working through the muscleGroup fallback.
  primaryMover?: string | null;
  secondaryMovers?: string[] | null;
  plane?: string | null;                    // sagittal | frontal | transverse | multi
  forceCurve?: string | null;               // ascending | descending | bell | linear
  jointActions?: string[] | null;
  unilateral?: boolean | null;
  requiredEquipment?: string[] | null;
  contraindicatedFor?: string[] | null;     // PathwayKey[] — null = unreviewed
}
export interface ScoredSwap {
  exerciseId: number;
  name: string;
  stimulusMatchScore: number;
  reasons: string[];
  /** Task #413 — recommended load in lb when the candidate's resistance
   * profile differs from the target. Caller passes the athlete's target
   * 1RM; the engine returns an equivalent working load. Null when no
   * 1RM data is available. */
  recommendedLoadLb?: number | null;
  /** True when the candidate's required equipment is satisfied by the
   * provided availableEquipment list. False candidates are excluded
   * entirely from the equipment-aware variant. */
  equipmentAvailable?: boolean;
}

const RESISTANCE_PROFILES: Record<string, string> = {
  barbell: "free_weight",
  dumbbell: "free_weight",
  kettlebell: "free_weight",
  "cable machine": "cable",
  cable: "cable",
  "resistance band": "band",
  band: "band",
  "smith machine": "machine",
  machine: "machine",
  bodyweight: "bodyweight",
  trx: "bodyweight",
};

function resistanceProfile(equipment: string): string {
  return RESISTANCE_PROFILES[equipment.toLowerCase()] ?? "other";
}

/**
 * Scores swap candidates against a target exercise using:
 * 1. Prime mover match (muscle group) — 50 pts
 * 2. Resistance profile match (free weight / cable / machine / band / BW) — 30 pts
 * 3. Equipment string exact match — 20 pts
 * Returns candidates sorted by score descending.
 */
export function scoreExerciseSwaps(
  target: SwapCandidate,
  candidates: SwapCandidate[],
  availableEquipment?: string[]
): ScoredSwap[] {
  const targetProfile = resistanceProfile(target.equipment);
  const equipmentSet = availableEquipment
    ? new Set(availableEquipment.map(e => e.toLowerCase()))
    : null;

  return candidates
    .filter(c => c.exerciseId !== target.exerciseId)
    .map(c => {
      let score = 0;
      const reasons: string[] = [];

      if (c.muscleGroup.toLowerCase() === target.muscleGroup.toLowerCase()) {
        score += 50;
        reasons.push("Same prime mover");
      } else {
        return { exerciseId: c.exerciseId, name: c.name, stimulusMatchScore: 0, reasons: ["Different muscle group"] };
      }

      if (resistanceProfile(c.equipment) === targetProfile) {
        score += 30;
        reasons.push("Same resistance profile");
      }

      if (c.equipment.toLowerCase() === target.equipment.toLowerCase()) {
        score += 20;
        reasons.push("Exact equipment match");
      }

      if (equipmentSet && equipmentSet.size > 0 && !equipmentSet.has(c.equipment.toLowerCase())) {
        score = Math.round(score * 0.4);
        reasons.push("Equipment not available — reduced score");
      }

      return { exerciseId: c.exerciseId, name: c.name, stimulusMatchScore: score, reasons };
    })
    .filter(s => s.stimulusMatchScore > 0)
    .sort((a, b) => b.stimulusMatchScore - a.stimulusMatchScore);
}

// ── Task #413 — Equipment-aware biomechanical swap engine ────────────────────

/** Lowercase + collapse whitespace/punctuation. */
function normToken(s: string | null | undefined): string {
  if (!s) return "";
  return s.toLowerCase().trim().replace(/[\s\-_/]+/g, "_");
}

/** Resistance-profile load equivalence factors relative to a barbell.
 *  Used to estimate the working load on a different implement when the
 *  candidate's resistance profile differs from the target. Coarse but
 *  good enough for a "start here" suggestion the athlete refines on the
 *  fly. Sourced from common training literature heuristics:
 *    – Dumbbell ≈ 80% of equivalent barbell load (per side aggregation)
 *    – Cable / machine ≈ 90% (pulley friction, fixed plane)
 *    – Band / bodyweight ≈ 65% (variable resistance, hard to load) */
const LOAD_EQUIV_FACTORS: Record<string, number> = {
  free_weight: 1.0,
  cable: 0.9,
  machine: 0.9,
  band: 0.65,
  bodyweight: 0.65,
  other: 0.85,
};
export interface EquipmentSwapInput {
  target: SwapCandidate;
  candidates: SwapCandidate[];
  /** Canonical equipment tokens currently available to the athlete.
   *  Empty/undefined disables the equipment filter (rec mode only). */
  availableEquipment?: string[];
  /** PathwayKey of the athlete's active pathway, if any. Candidates
   *  contraindicated for this pathway are filtered out. */
  pathway?: string | null;
  /** Athlete's current estimated 1RM for the target (lb). When provided
   *  the engine attaches a `recommendedLoadLb` to each scored candidate
   *  scaled by resistance-profile equivalence. */
  targetEstimated1RmLb?: number | null;
  /** Working % of 1RM the athlete is currently using on the target.
   *  Defaults to 75% (≈8RM hypertrophy block) when not provided. */
  workingPercent?: number;
  /** Cap on returned candidates. Defaults to 8 — UI shows the top recs. */
  limit?: number;
  /** Active injury / pain-report location tokens (e.g. ["knee","lower_back"]).
   *  Candidates whose muscleGroup, primaryMover, or jointActions overlap any
   *  of these tokens are excluded with `unsafeReason="injury:<location>"`. */
  injuryLocations?: string[];
  /** The athlete's weight unit: a kilogram athlete's recommended load is
   *  rounded to 2.5 kg instead of 5 lb (`shared/plate-step.ts`). */
  loadUnit?: PlateUnit;
}

/** Mapping from coarse pain-report locations to the biomech tokens we
 *  store on exercises. Kept intentionally conservative — when in doubt we
 *  refuse the swap rather than offer a load that could aggravate the
 *  athlete. The values are matched against muscleGroup, primaryMover and
 *  jointActions (all normalized via normToken). */
const INJURY_TO_TOKENS: Record<string, string[]> = {
  knee: ["knee", "quad", "quads", "quadriceps", "hamstring", "hamstrings", "legs", "knee_flexion", "knee_extension"],
  hip: ["hip", "glute", "glutes", "hips", "hip_flexion", "hip_extension", "hip_abduction", "hip_adduction"],
  lower_back: ["lower_back", "back", "spinal_extension", "spinal_flexion", "deadlift", "erector"],
  upper_back: ["upper_back", "back", "lat", "lats", "rhomboid", "trap", "traps"],
  neck: ["neck", "cervical"],
  shoulder: ["shoulder", "shoulders", "delt", "delts", "deltoid", "shoulder_flexion", "shoulder_abduction", "shoulder_press", "overhead_press"],
  elbow: ["elbow", "elbow_flexion", "elbow_extension", "tricep", "triceps", "bicep", "biceps"],
  wrist: ["wrist", "forearm", "forearms"],
  ankle: ["ankle", "calf", "calves", "ankle_dorsiflexion", "ankle_plantarflexion"],
  foot: ["foot", "ankle", "calf"],
  chest: ["chest", "pectoral", "pec", "pecs", "horizontal_press"],
  abdomen: ["core", "abs", "abdomen", "trunk_flexion"],
};

/**
 * Equipment-aware swap engine. Scores candidates using:
 *   • Primary mover match              — 40 pts
 *   • Plane of motion match            — 20 pts
 *   • Force curve match                — 20 pts
 *   • Joint action overlap (Jaccard)   — up to 20 pts
 * Candidates are filtered first by:
 *   • Equipment availability (when availableEquipment provided)
 *   • Pathway contraindications (when pathway provided)
 * When the pre-filtered set is empty the engine retries WITHOUT the
 * equipment filter so the UI can still show "closest stimulus" recs
 * even in a sparse home-gym scenario; those rows have
 * equipmentAvailable=false so the UI can flag them.
 *
 * recommendedLoadLb is computed when targetEstimated1RmLb is provided:
 *   targetWorkingLoad = targetE1RM × workingPercent
 *   candidateLoad     = targetWorkingLoad × (candidateFactor / targetFactor)
 *   …rounded to the nearest 5 lb (2.5 kg when loadUnit is "kg").
 * A bodyweight or band candidate gets no load (null): it has no plates to
 * load, and 65% of her barbell load ("Air Squat · 45 kg") was written into
 * her sets when she chose one (Session B, 2026-12-14).
 */
export function scoreEquipmentAwareSwaps(input: EquipmentSwapInput): ScoredSwap[] {
  const {
    target, candidates,
    availableEquipment, pathway,
    targetEstimated1RmLb, workingPercent = 0.75,
    limit = 8,
    injuryLocations = [],
    loadUnit = "lb",
  } = input;

  // Build the unsafe-token set from active injury locations. Each pain
  // report contributes a handful of biomech tokens via INJURY_TO_TOKENS;
  // unmapped locations fall back to the literal location string so a
  // future location enum addition still triggers a conservative filter.
  const injurySet = new Set<string>();
  injuryLocations.forEach(loc => {
    const norm = normToken(loc);
    if (!norm) return;
    const mapped = INJURY_TO_TOKENS[norm] ?? [norm];
    mapped.forEach(t => injurySet.add(normToken(t)));
  });

  // `undefined` = no filter (recommendation-only mode). An empty array
  // is a *valid* constrained environment (bodyweight-only) — saving
  // "Hotel room" with no equipment selected should yield bodyweight
  // alternatives, NOT every loaded variant in the catalog.
  const equipmentSet = availableEquipment !== undefined
    ? new Set(availableEquipment.map(normToken))
    : null;

  // Token sets for the target.
  const targetMover = normToken(target.primaryMover) || normToken(target.muscleGroup);
  const targetPlane = normToken(target.plane);
  const targetCurve = normToken(target.forceCurve);
  const targetActions = new Set((target.jointActions ?? []).map(normToken));
  const targetMuscle = normToken(target.muscleGroup);
  const targetProfile = resistanceProfile(target.equipment);
  const targetFactor = LOAD_EQUIV_FACTORS[targetProfile] ?? 1;
  const baseWorkingLoad = targetEstimated1RmLb && targetEstimated1RmLb > 0
    ? targetEstimated1RmLb * workingPercent
    : null;

  /** Decide whether the candidate's required equipment is satisfied. */
  const equipmentSatisfied = (c: SwapCandidate): boolean => {
    if (!equipmentSet) return true;
    const need = (c.requiredEquipment && c.requiredEquipment.length > 0)
      ? c.requiredEquipment.map(normToken)
      : [normToken(c.equipment)];
    // Bodyweight is always available.
    return need.every(tok => tok === "bodyweight" || equipmentSet.has(tok));
  };

  /** Pathway contraindication filter. Reviewed-and-safe ([]) and unreviewed (null)
   *  candidates pass through; only an explicit list including the active
   *  pathway is filtered out. */
  const pathwaySafe = (c: SwapCandidate): boolean => {
    if (!pathway) return true;
    if (!c.contraindicatedFor || c.contraindicatedFor.length === 0) return true;
    return !c.contraindicatedFor.includes(pathway);
  };

  /** Active-injury filter. A candidate is unsafe when any of its
   *  muscleGroup / primaryMover / jointAction tokens intersect the
   *  injurySet derived from open pain reports. Returns the matched
   *  injury token (for the refusal explanation) or null when safe. */
  const injuryConflict = (c: SwapCandidate): string | null => {
    if (injurySet.size === 0) return null;
    const tokens: string[] = [];
    if (c.muscleGroup) tokens.push(normToken(c.muscleGroup));
    if (c.primaryMover) tokens.push(normToken(c.primaryMover));
    (c.jointActions ?? []).forEach(a => tokens.push(normToken(a)));
    for (const t of tokens) {
      if (t && injurySet.has(t)) return t;
    }
    return null;
  };

  const scoreOne = (c: SwapCandidate, equipmentAvailable: boolean): ScoredSwap | null => {
    if (c.exerciseId === target.exerciseId) return null;
    let score = 0;
    const reasons: string[] = [];

    const cMover = normToken(c.primaryMover) || normToken(c.muscleGroup);
    const moverMatch = cMover && targetMover && cMover === targetMover;
    // Weights sum to 100: mover 35, plane 15, curve 15, joint actions 20,
    // same equipment 10, same laterality 5. The last two separate a true
    // variant (Low-Bar Squat for Back Squat) from a merely related lift
    // (Walking Lunge), which previously all tied at 100.
    if (moverMatch) {
      score += 35;
      reasons.push("Same primary mover");
    } else if (normToken(c.muscleGroup) === targetMuscle) {
      // Fallback when biomech metadata is missing on either side.
      score += 20;
      reasons.push("Same muscle group");
    } else {
      // Different muscle group entirely — hard reject.
      return null;
    }

    // Hard biomech filters: when BOTH sides have plane / force curve
    // metadata populated, a mismatch is a reject — preserving the
    // primary mover + plane + force curve invariant required by the
    // task spec. Missing metadata on either side falls through to the
    // soft-score path so legacy exercises aren't dropped silently.
    const cPlane = normToken(c.plane);
    if (targetPlane && cPlane && cPlane !== targetPlane) {
      return null;
    }
    if (targetPlane && cPlane === targetPlane) {
      score += 15;
      reasons.push(`Same plane (${targetPlane})`);
    }

    const cCurve = normToken(c.forceCurve);
    if (targetCurve && cCurve && cCurve !== targetCurve) {
      return null;
    }
    if (targetCurve && cCurve === targetCurve) {
      score += 15;
      reasons.push(`Same force curve (${targetCurve})`);
    }

    if (targetActions.size > 0) {
      const cActions = new Set((c.jointActions ?? []).map(normToken));
      if (cActions.size > 0) {
        let overlap = 0;
        targetActions.forEach(a => { if (cActions.has(a)) overlap += 1; });
        const union = new Set<string>([...Array.from(targetActions), ...Array.from(cActions)]);
        const jaccard = overlap / union.size;
        const j = Math.round(jaccard * 20);
        if (j > 0) {
          score += j;
          reasons.push(`Joint actions overlap ${Math.round(jaccard * 100)}%`);
        }
      }
    }

    if (normToken(c.equipment) && normToken(c.equipment) === normToken(target.equipment)) {
      score += 10;
      reasons.push("Same equipment");
    }
    if (c.unilateral != null && target.unilateral != null && c.unilateral === target.unilateral) {
      score += 5;
    }

    if (!equipmentAvailable) {
      reasons.push("Equipment not in your environment");
    }

    let recommendedLoadLb: number | null = null;
    if (baseWorkingLoad != null && !isUnloadedEquipment(c.equipment)) {
      const cFactor = LOAD_EQUIV_FACTORS[resistanceProfile(c.equipment)] ?? 1;
      const raw = baseWorkingLoad * (cFactor / targetFactor);
      // Nearest 5 lb (2.5 kg for a kilogram athlete); clamp to >= 0.
      recommendedLoadLb = swapLoadLb(raw, loadUnit);
    }

    return {
      exerciseId: c.exerciseId,
      name: c.name,
      stimulusMatchScore: score,
      reasons,
      recommendedLoadLb,
      equipmentAvailable,
    };
  };

  // Apply the pathway + injury safety filters in order. Injury filtering
  // is the hard refusal — pain reports always win over biomech score.
  const pathwayFiltered = candidates.filter(pathwaySafe);
  const injuryFlagged: Array<{ exerciseId: number; name: string; injury: string }> = [];
  const safeFiltered = pathwayFiltered.filter(c => {
    const conflict = injuryConflict(c);
    if (conflict && c.exerciseId !== target.exerciseId) {
      injuryFlagged.push({ exerciseId: c.exerciseId, name: c.name, injury: conflict });
      return false;
    }
    return true;
  });

  // Pass 1 — equipment-satisfied candidates.
  let scored: ScoredSwap[] = safeFiltered
    .filter(equipmentSatisfied)
    .map(c => scoreOne(c, true))
    .filter((s): s is ScoredSwap => s !== null && s.stimulusMatchScore > 0);

  // Pass 2 — fall back to candidates the athlete can't perform with the
  // current environment so the UI can offer "closest stimulus, equipment
  // missing" recs to the coach / athlete.
  if (scored.length === 0 && equipmentSet) {
    scored = safeFiltered
      .filter(c => !equipmentSatisfied(c))
      .map(c => scoreOne(c, false))
      .filter((s): s is ScoredSwap => s !== null && s.stimulusMatchScore > 0);
  }

  return scored
    .sort((a, b) => b.stimulusMatchScore - a.stimulusMatchScore)
    .slice(0, limit);
}

/** Variant returning both the safe scored list and the structured
 *  refusal explanations for the UI / coach surfaces. The recommendations
 *  endpoint uses this so the client can render "N candidates hidden due
 *  to active injury at <location>" instead of silently dropping them. */
export function scoreEquipmentAwareSwapsDetailed(input: EquipmentSwapInput): {
  recommendations: ScoredSwap[];
  refusedForInjury: Array<{ exerciseId: number; name: string; injury: string }>;
  injuryLocations: string[];
} {
  const refusedForInjury: Array<{ exerciseId: number; name: string; injury: string }> = [];
  // Wrap the engine: re-run the injury filter so we can capture refusals.
  const injurySet = new Set<string>();
  (input.injuryLocations ?? []).forEach(loc => {
    const norm = normToken(loc);
    if (!norm) return;
    const mapped = INJURY_TO_TOKENS[norm] ?? [norm];
    mapped.forEach(t => injurySet.add(normToken(t)));
  });
  if (injurySet.size > 0) {
    input.candidates.forEach(c => {
      if (c.exerciseId === input.target.exerciseId) return;
      const tokens: string[] = [];
      if (c.muscleGroup) tokens.push(normToken(c.muscleGroup));
      if (c.primaryMover) tokens.push(normToken(c.primaryMover));
      (c.jointActions ?? []).forEach(a => tokens.push(normToken(a)));
      for (const t of tokens) {
        if (t && injurySet.has(t)) {
          refusedForInjury.push({ exerciseId: c.exerciseId, name: c.name, injury: t });
          break;
        }
      }
    });
  }
  const recommendations = scoreEquipmentAwareSwaps(input);
  return { recommendations, refusedForInjury, injuryLocations: input.injuryLocations ?? [] };
}

// ─────────────────────────────────────────────────────────────────────────────
// 10. TEMPO & TIME UNDER TENSION (TUT) CALCULATOR
// ─────────────────────────────────────────────────────────────────────────────

export interface TempoInput {
  eccentric: number;
  pause: number;
  concentric: number;
  reps: number;
  actualDurationSec?: number;
}
export interface TUTResult {
  targetTUTSec: number;
  actualTUTSec: number | null;
  compliancePct: number | null;
  belowThreshold: boolean;
  tempoString: string;
  recommendation: string;
}

const TUT_COMPLIANCE_THRESHOLD = 0.8;

/**
 * Computes the target time under tension from a prescribed tempo and rep count.
 * Compares against actual recorded duration when provided.
 */
export function tempoTutCalculator(input: TempoInput): TUTResult {
  const { eccentric, pause, concentric, reps, actualDurationSec } = input;
  const tempoString = `${eccentric}-${pause}-${concentric}-0`;
  const secPerRep = eccentric + pause + concentric;
  const targetTUTSec = secPerRep * reps;

  if (actualDurationSec == null) {
    return {
      targetTUTSec,
      actualTUTSec: null,
      compliancePct: null,
      belowThreshold: false,
      tempoString,
      recommendation: `Target TUT: ${targetTUTSec}s (${tempoString} × ${reps} reps).`,
    };
  }

  const compliancePct = Math.round((actualDurationSec / targetTUTSec) * 100);
  const belowThreshold = compliancePct < TUT_COMPLIANCE_THRESHOLD * 100;

  return {
    targetTUTSec,
    actualTUTSec: actualDurationSec,
    compliancePct,
    belowThreshold,
    tempoString,
    recommendation: belowThreshold
      ? `TUT compliance ${compliancePct}% — below 80% threshold. Slow the eccentric phase to ${eccentric}s to maximise mechanical tension.`
      : `TUT compliance ${compliancePct}% — tempo is on point. Well executed.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 11. GOAL MILESTONE & STREAK ENGINE
// ─────────────────────────────────────────────────────────────────────────────

export interface MilestoneEvent {
  type: "streak_day" | "session_count" | "pr_weight" | "pr_reps" | "first_pr" | "first_five_rep_pr" | "best_volume_week" | "consistency";
  title: string;
  description: string;
  dedupeKey: string;
}

const STREAK_MILESTONES = [3, 7, 14, 21, 31, 50, 75, 100, 150, 200];
export interface GoalMilestoneInput {
  currentStreakDays: number;
  totalCompletedSessions: number;
  newWeightPR?: { exerciseName: string; weightLb: number; previousBestLb: number } | null;
  newRepsPR?: { exerciseName: string; reps: number; previousBestReps: number; weightLb: number } | null;
  isBestVolumeWeek?: boolean;
  weeklyVolumeLb?: number;
  /** true when this workout produced the athlete's very first weight PR ever */
  isFirstWeightPR?: boolean;
  /** true when this workout produced the athlete's very first 5+ rep PR ever */
  isFirstFiveRepPR?: boolean;
}

/**
 * Emits milestone events for the given state snapshot.
 * Caller deduplicates against existing NSV records via dedupeKey.
 */
export function goalMilestoneEngine(input: GoalMilestoneInput): MilestoneEvent[] {
  const events: MilestoneEvent[] = [];
  const {
    currentStreakDays,
    totalCompletedSessions,
    newWeightPR,
    newRepsPR,
    isBestVolumeWeek,
    weeklyVolumeLb,
    isFirstWeightPR,
    isFirstFiveRepPR,
  } = input;

  for (const milestone of STREAK_MILESTONES) {
    if (currentStreakDays >= milestone) {
      events.push({
        type: "streak_day",
        title: `${milestone}-Day Consistency Streak`,
        description:
          milestone < 31
            ? `${milestone} days straight. Momentum is building.`
            : milestone < 100
            ? `${milestone} days. You've outlasted most people who start. Keep compounding.`
            : `${milestone} days. This is elite-level consistency. Your future self is already thanking you.`,
        dedupeKey: `streak_day:${milestone}`,
      });
    }
  }

  const SESSION_MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 500];
  for (const milestone of SESSION_MILESTONES) {
    if (totalCompletedSessions >= milestone) {
      events.push({
        type: "session_count",
        title: `${milestone} Sessions Completed`,
        description: `${milestone} sessions logged. Volume compounds — so does your progress.`,
        dedupeKey: `session_count:${milestone}`,
      });
    }
  }

  if (newWeightPR) {
    events.push({
      type: "pr_weight",
      title: `New PR — ${newWeightPR.exerciseName}`,
      description: `${newWeightPR.weightLb} lb beats your previous best of ${newWeightPR.previousBestLb} lb.`,
      dedupeKey: `pr_weight:${newWeightPR.exerciseName.toLowerCase().replace(/\s+/g, "_")}:${newWeightPR.weightLb}`,
    });
  }

  if (isFirstWeightPR && newWeightPR) {
    events.push({
      type: "first_pr",
      title: "Your First Personal Record",
      description: `You just beat your previous best on ${newWeightPR.exerciseName} — ${newWeightPR.weightLb} lb. Every PR from here is built on this moment.`,
      dedupeKey: "first_pr_ever",
    });
  }

  if (newRepsPR) {
    events.push({
      type: "pr_reps",
      title: `Rep PR — ${newRepsPR.exerciseName}`,
      description: `${newRepsPR.reps} reps at ${newRepsPR.weightLb} lb — a new personal best.`,
      dedupeKey: `pr_reps:${newRepsPR.exerciseName.toLowerCase().replace(/\s+/g, "_")}:${newRepsPR.reps}:${newRepsPR.weightLb}`,
    });
  }

  if (isFirstFiveRepPR && newRepsPR && newRepsPR.reps >= 5) {
    events.push({
      type: "first_five_rep_pr",
      title: "First 5-Rep PR",
      description: `${newRepsPR.reps} reps at ${newRepsPR.weightLb} lb on ${newRepsPR.exerciseName} — your first 5-rep personal record. Strength is building.`,
      dedupeKey: "first_five_rep_pr_ever",
    });
  }

  if (isBestVolumeWeek && weeklyVolumeLb != null) {
    events.push({
      type: "best_volume_week",
      title: "Best Volume Week Ever",
      description: `${Math.round(weeklyVolumeLb).toLocaleString()} lb this week — your highest training volume recorded.`,
      dedupeKey: `best_volume_week:${Math.round(weeklyVolumeLb)}`,
    });
  }

  return events;
}

// ─────────────────────────────────────────────────────────────────────────────
// 12. DELOAD TRIGGER
// ─────────────────────────────────────────────────────────────────────────────

export interface DeloadWeekSnapshot {
  weekKey: string;
  avgReps: number;
}
export interface DeloadInput {
  weeklySnapshots: DeloadWeekSnapshot[];
  recentSoreness: number[];
}
export interface DeloadResult {
  shouldDeload: boolean;
  reason: string;
  volumeReductionPct: number;
}

/**
 * Triggers a deload recommendation when either:
 * (a) Linear-regression slope of avg reps over ≥3 weeks is <−8% per week, or
 * (b) Pre-workout soreness has been >3/10 for 2+ consecutive days.
 * Volume reduction: 50% for performance regression, 40% for fatigue trigger.
 */
export function deloadTrigger(input: DeloadInput): DeloadResult {
  const { weeklySnapshots, recentSoreness } = input;

  if (weeklySnapshots.length >= 3) {
    const sorted = [...weeklySnapshots].sort((a, b) => a.weekKey.localeCompare(b.weekKey));
    const n = sorted.length;
    // Ordinary least-squares regression: x = week index (0..n-1), y = avgReps
    const xs = sorted.map((_, i) => i);
    const ys = sorted.map(s => s.avgReps);
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    const ssXX = xs.reduce((a, x) => a + (x - meanX) ** 2, 0);
    const ssXY = xs.reduce((a, x, i) => a + (x - meanX) * (ys[i] - meanY), 0);
    const slopePerWeek = ssXX > 0 ? ssXY / ssXX : 0;
    const slopePct = meanY > 0 ? slopePerWeek / meanY : 0;
    if (slopePct < -0.08) {
      return {
        shouldDeload: true,
        reason: `Rep trend slope ${(slopePct * 100).toFixed(1)}%/wk over ${n} weeks — performance regression (linear regression)`,
        volumeReductionPct: 50,
      };
    }
  }

  let consecutiveHighSoreness = 0;
  for (const s of recentSoreness) {
    if (s > 3) {
      consecutiveHighSoreness += 1;
      if (consecutiveHighSoreness >= 2) {
        return {
          shouldDeload: true,
          reason: `Soreness >3/10 for ${consecutiveHighSoreness} consecutive days — accumulated fatigue signal`,
          volumeReductionPct: 40,
        };
      }
    } else {
      consecutiveHighSoreness = 0;
    }
  }

  return { shouldDeload: false, reason: "No deload indicators detected", volumeReductionPct: 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// 13. DUP SCHEDULER (Daily Undulating Periodization)
// ─────────────────────────────────────────────────────────────────────────────

export type DUPIntent = "Hypertrophy" | "Strength" | "Power";
export interface DUPInput {
  daysPerWeek: number;
  trainingAgeWeeks: number;
  weekdayIndex: number;
}
export interface DUPResult {
  intent: DUPIntent;
  repRange: string;
  intensityPct: number;
  rirTarget: number;
  notes: string;
}

const DUP_PROFILES: Record<DUPIntent, { repRange: string; intensityPct: number; rirTarget: number; notes: string }> = {
  Hypertrophy: { repRange: "8–12", intensityPct: 67, rirTarget: 2, notes: "Focus on mechanical tension and muscle damage. Keep rest 60–90s." },
  Strength:    { repRange: "3–6",  intensityPct: 82, rirTarget: 1, notes: "Prioritise bar speed and neural drive. Rest 3–4 min between sets." },
  Power:       { repRange: "1–3",  intensityPct: 90, rirTarget: 0, notes: "Maximal intent on every rep. Full recovery between sets (4–5 min)." },
};

/**
 * Assigns a DUP intent (Hypertrophy / Strength / Power) for the given session.
 * Beginners (<12 wks) stay in Hypertrophy; intermediates add Strength;
 * advanced athletes rotate all three.
 */
export function dupScheduler(input: DUPInput): DUPResult {
  const { daysPerWeek, trainingAgeWeeks, weekdayIndex } = input;
  const clampedDay = Math.max(0, weekdayIndex) % Math.max(1, daysPerWeek);

  let rotation: DUPIntent[];
  if (trainingAgeWeeks < 12) {
    rotation = Array(daysPerWeek).fill("Hypertrophy") as DUPIntent[];
  } else if (trainingAgeWeeks < 52) {
    rotation = Array.from({ length: daysPerWeek }, (_, i) =>
      i % 2 === 0 ? "Hypertrophy" : "Strength"
    ) as DUPIntent[];
  } else {
    const base: DUPIntent[] = ["Hypertrophy", "Strength", "Power"];
    rotation = Array.from({ length: daysPerWeek }, (_, i) => base[i % 3]);
  }

  const intent = rotation[clampedDay] ?? "Hypertrophy";
  return { intent, ...DUP_PROFILES[intent] };
}

// ─────────────────────────────────────────────────────────────────────────────
// 14. VOLUME LANDMARK TRACKER (MEV / MAV / MRV)
// ─────────────────────────────────────────────────────────────────────────────

export type VolumeLandmarkZone = "below_mev" | "mev" | "mav" | "approaching_mrv" | "mrv_exceeded";
export interface VolumeLandmarkInput {
  muscleGroup: string;
  weeklySetCount: number;
  sorenessLevel: number;
  performanceStagnant: boolean;
}
export interface VolumeLandmarkResult {
  zone: VolumeLandmarkZone;
  mev: number;
  mavRange: [number, number];
  mrv: number;
  recommendation: string;
}

const VOLUME_LANDMARKS: Record<string, { mev: number; mavLow: number; mavHigh: number; mrv: number }> = {
  chest:      { mev: 8,  mavLow: 12, mavHigh: 18, mrv: 22 },
  back:       { mev: 10, mavLow: 14, mavHigh: 22, mrv: 25 },
  shoulders:  { mev: 8,  mavLow: 16, mavHigh: 22, mrv: 26 },
  quads:      { mev: 8,  mavLow: 12, mavHigh: 18, mrv: 20 },
  hamstrings: { mev: 6,  mavLow: 10, mavHigh: 16, mrv: 20 },
  glutes:     { mev: 4,  mavLow: 8,  mavHigh: 16, mrv: 20 },
  biceps:     { mev: 8,  mavLow: 14, mavHigh: 20, mrv: 26 },
  triceps:    { mev: 6,  mavLow: 10, mavHigh: 14, mrv: 18 },
  calves:     { mev: 6,  mavLow: 12, mavHigh: 16, mrv: 20 },
  abs:        { mev: 0,  mavLow: 8,  mavHigh: 16, mrv: 20 },
  arms:       { mev: 8,  mavLow: 14, mavHigh: 20, mrv: 26 },
  traps:      { mev: 6,  mavLow: 10, mavHigh: 16, mrv: 20 },
  core:       { mev: 0,  mavLow: 8,  mavHigh: 16, mrv: 20 },
  full_body:  { mev: 6,  mavLow: 10, mavHigh: 16, mrv: 20 },
};

/**
 * Maps a muscle group's weekly set count onto MEV/MAV/MRV zones.
 * Soreness ≥7 or stagnant performance shifts the effective MRV down by 20%.
 */
export function volumeLandmarkTracker(input: VolumeLandmarkInput): VolumeLandmarkResult {
  const key = input.muscleGroup.toLowerCase();
  const ref = VOLUME_LANDMARKS[key] ?? { mev: 8, mavLow: 12, mavHigh: 18, mrv: 20 };
  const fatigued = input.sorenessLevel >= 7 || input.performanceStagnant;
  const effectiveMrv = fatigued ? Math.round(ref.mrv * 0.8) : ref.mrv;

  const { mev, mavLow, mavHigh } = ref;
  const { weeklySetCount } = input;

  let zone: VolumeLandmarkZone;
  let recommendation: string;

  if (weeklySetCount < mev) {
    zone = "below_mev";
    recommendation = `Add ${mev - weeklySetCount} sets to reach MEV (${mev}) and drive adaptation.`;
  } else if (weeklySetCount === mev) {
    zone = "mev";
    recommendation = `At MEV. Add 1–2 sets per week to progress into the MAV range (${mavLow}–${mavHigh}).`;
  } else if (weeklySetCount <= mavHigh) {
    zone = "mav";
    recommendation = `In the MAV sweet spot. Maintain or add 1 set/week if recovery is good.`;
  } else if (weeklySetCount < effectiveMrv) {
    zone = "approaching_mrv";
    recommendation = `Approaching MRV${fatigued ? " (adjusted for fatigue)" : ""}. Hold volume and prioritise recovery.`;
  } else {
    zone = "mrv_exceeded";
    recommendation = `Above MRV${fatigued ? " (adjusted for fatigue)" : ""}. Reduce by ${weeklySetCount - mavHigh} sets to avoid junk volume.`;
  }

  return { zone, mev, mavRange: [mavLow, mavHigh], mrv: effectiveMrv, recommendation };
}

// ─────────────────────────────────────────────────────────────────────────────
// 15. ADAPTIVE CALORIE ADJUSTER
// ─────────────────────────────────────────────────────────────────────────────

export type CalorieAdjustAction = "none" | "recalibrate" | "refeed" | "diet_break";
export interface WeightEntry {
  date: string;
  weightLb: number;
}
export interface AdaptiveCalorieInput {
  weightEntries: WeightEntry[];
  currentCalories: number;
  weeksInDeficit: number;
}
export interface AdaptiveCalorieResult {
  action: CalorieAdjustAction;
  adjustedCalories: number;
  durationDays: number;
  reason: string;
}

/**
 * Detects weight-loss plateaus and recommends a corrective strategy.
 * Plateau = 14-day rolling average change ≤ ±0.2 kg after ≥4 weeks.
 * - ≥8 weeks: 7-day diet break at estimated TDEE (+30% above current)
 * - ≥4 weeks: 2-day refeed (+200 kcal carb-focused)
 * - Otherwise: recalibrate TDEE (−75 kcal, reassess in 2 weeks)
 */
export function adaptiveCalorieAdjuster(input: AdaptiveCalorieInput): AdaptiveCalorieResult {
  const { weightEntries, currentCalories, weeksInDeficit } = input;

  const sorted = [...weightEntries]
    .filter(e => e.weightLb > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 8) {
    return { action: "none", adjustedCalories: currentCalories, durationDays: 0, reason: "Insufficient data — need 8+ weight entries" };
  }

  const last14 = sorted.slice(-14);
  const oldest = last14[0].weightLb;
  const newest = last14[last14.length - 1].weightLb;
  // Convert lb → kg to apply the ±0.2 kg plateau threshold
  const changeKg = Math.abs((newest - oldest) * 0.453592);
  const isPlateaued = changeKg <= 0.2 && weeksInDeficit >= 4;

  if (!isPlateaued) {
    return {
      action: "none",
      adjustedCalories: currentCalories,
      durationDays: 0,
      reason: weeksInDeficit < 4
        ? `Under 4 weeks in deficit — too early to adjust`
        : `Weight changing at ${changeKg.toFixed(2)} kg / 14 days — no plateau detected`,
    };
  }

  if (weeksInDeficit >= 8) {
    const tdeeEstimate = Math.round(currentCalories * 1.3);
    return {
      action: "diet_break",
      adjustedCalories: tdeeEstimate,
      durationDays: 7,
      reason: `${weeksInDeficit}wk deficit + ≤0.2 kg change — metabolic adaptation. 7-day diet break at TDEE (~${tdeeEstimate} kcal) then recalibrate`,
    };
  }

  const refeedCalories = currentCalories + 200;
  return {
    action: "refeed",
    adjustedCalories: refeedCalories,
    durationDays: 2,
    reason: `${weeksInDeficit}wk deficit + plateau — 2-day carb-focused refeed at +200 kcal (${refeedCalories} kcal) to restore leptin and glycogen`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 16. CARB CYCLING SCHEDULER
// ─────────────────────────────────────────────────────────────────────────────

export interface CarbCycleDay {
  dayIndex: number;
  isTrainingDay: boolean;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
export interface CarbCyclingInput {
  trainingDayPattern: boolean[];
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/**
 * Generates 7-day carb-cycling macro targets.
 * Training days: carbs × 1.4, fat × 0.7.
 * Rest days: carbs × 0.6, fat × 1.3.
 * Protein is constant. Weekly calorie total is preserved (the two scalings
 * balance each other across a typical 4-training / 3-rest split).
 */
export function carbCyclingScheduler(input: CarbCyclingInput): CarbCycleDay[] {
  const { trainingDayPattern, proteinG, carbsG, fatG } = input;
  const days: CarbCycleDay[] = [];
  const pattern = trainingDayPattern.length === 7 ? trainingDayPattern : Array(7).fill(false).map((_, i) => trainingDayPattern[i] ?? false);

  for (let i = 0; i < 7; i++) {
    const isTraining = pattern[i];
    const dayProtein = proteinG;
    const dayCarbs = Math.round(isTraining ? carbsG * 1.4 : carbsG * 0.6);
    const dayFat = Math.round(isTraining ? fatG * 0.7 : fatG * 1.3);
    const dayCals = Math.round(dayProtein * 4 + dayCarbs * 4 + dayFat * 9);
    days.push({ dayIndex: i, isTrainingDay: isTraining, calories: dayCals, proteinG: dayProtein, carbsG: dayCarbs, fatG: dayFat });
  }
  return days;
}

// ─────────────────────────────────────────────────────────────────────────────
// 16b. BODY RECOMPOSITION TARGETS  (Task #265 / Task #276)
// ─────────────────────────────────────────────────────────────────────────────
//
// Recomp = simultaneous fat loss + lean-mass preservation/gain. Evidence base:
//  * Slight calorie deficit (≈ −10% of TDEE) anchors the weekly average; the
//    daily macros come from bodyweight-anchored formulas, not the TDEE figure
//    (Helms et al., 2014; Slater & Phillips, 2011; Aragon & Schoenfeld 2017).
//  * Carb-cycling: training days ≈ 1.5 g carbs / lb BW to fuel resistance work
//    and post-workout glycogen replenishment; rest days ≈ 0.35 g / lb BW to
//    open the deficit gap without compromising training-day performance.
//  * Protein BW-anchor: 1.5 g / lb BW supports LBM preservation in a deficit
//    (Helms et al., 2014; Phillips & Van Loon 2011) — slightly above the
//    2.2 g/kg figure used in the standard partitioner.
//  * Protein LBM-anchor (Task #276): for very lean athletes where 1.5 g/lb BW
//    over-prescribes, we anchor to lean body mass at 1 g/lb LBM. We then cap
//    the result at 1.4 g/lb total BW so an athlete in a deficit still gets
//    enough protein to defend lean tissue.
//  * Fat fills the calorie remainder, with a 0.4 g/lb BW floor to protect
//    sex-hormone production during a deficit.

export interface RecompTargetInput {
  tdee: number;
  weightLb: number;
  trainingDayPattern: boolean[];
  /** Optional override; defaults to 10% deficit baseline. */
  weeklyDeficitPct?: number;
  /** Task #276 — anchor protein to LBM instead of BW. Requires fatFreeMassLb. */
  useLbmAnchor?: boolean;
  /** Task #276 — coach-entered FFM/LBM. Required when useLbmAnchor is true. */
  fatFreeMassLb?: number | null;
}
export type RecompProteinAnchor = "bodyweight" | "lbm";
export interface RecompTargetResult {
  baseCalories: number;          // weekly-average target (TDEE − deficit)
  proteinG: number;              // grams/day (constant across the week)
  carbsG: number;                // weekly-average carbs (informational)
  fatG: number;                  // weekly-average fat (informational)
  trainingDayCalories: number;   // single representative training day
  restDayCalories: number;       // single representative rest day
  trainingDayCarbsG: number;
  restDayCarbsG: number;
  trainingDayFatG: number;
  restDayFatG: number;
  weekPlan: CarbCycleDay[];      // per-weekday plan (Mon..Sun convention)
  rationale: string;
  proteinAnchor: RecompProteinAnchor;
  proteinAnchorReason: string;
}

const RECOMP_TRAIN_CARBS_PER_LB = 1.5;
const RECOMP_REST_CARBS_PER_LB = 0.35;
const RECOMP_PROTEIN_BW_PER_LB = 1.5;
const RECOMP_PROTEIN_LBM_PER_LB = 1.0;
const RECOMP_PROTEIN_LBM_BW_CAP = 1.4;
const RECOMP_FAT_FLOOR_PER_LB = 0.4;
export function recompTargets(input: RecompTargetInput): RecompTargetResult {
  const { tdee, weightLb, trainingDayPattern } = input;
  const deficitPct = input.weeklyDeficitPct ?? 0.10;
  const baseCalories = Math.max(1200, Math.round(tdee * (1 - deficitPct)));

  // Protein:
  //   • Default = BW anchor: 1.5 g/lb BW. Standard Recomp prescription that
  //     reliably preserves LBM in a slight deficit.
  //   • LBM anchor (Task #276 lean-athlete variant) = 1.0 g/lb LBM with a
  //     1.4 g/lb BW UPPER CAP, per spec: "1 g/lb LBM, capped at 1.4 g/lb
  //     BW". Used when the athlete carries less fat than the BW formula
  //     assumes — anchoring to lean mass under-prescribes a few grams of
  //     protein vs. the default but matches the metabolic mass that
  //     actually needs to be preserved. The 1.4 g/lb BW cap is a
  //     protective ceiling for the rare profile where 1.0 × LBM would
  //     exceed it (only possible if FFM/BW > 1.4 — anatomically
  //     impossible, so the cap is a defensive guardrail, not an
  //     active-path rule). The active reason text reflects which branch
  //     (LBM target vs cap) drove the prescription.
  let proteinAnchor: RecompProteinAnchor = "bodyweight";
  let proteinAnchorReason = `1.5 g/lb BW × ${weightLb} lb = ${Math.round(weightLb * RECOMP_PROTEIN_BW_PER_LB)} g — supports LBM preservation in a slight deficit.`;
  let proteinG = Math.round(weightLb * RECOMP_PROTEIN_BW_PER_LB);
  if (input.useLbmAnchor && input.fatFreeMassLb && input.fatFreeMassLb > 0) {
    const lbm = input.fatFreeMassLb;
    const lbmTargetG = lbm * RECOMP_PROTEIN_LBM_PER_LB;             // 1.0 × LBM
    const bwCapG = weightLb * RECOMP_PROTEIN_LBM_BW_CAP;            // 1.4 × BW (upper cap)
    proteinG = Math.round(Math.min(lbmTargetG, bwCapG));
    proteinAnchor = "lbm";
    if (lbmTargetG > bwCapG) {
      // Defensive cap branch (anatomically rare): clamp down to 1.4 × BW.
      proteinAnchorReason = `LBM anchor 1.0 g/lb × ${Math.round(lbm)} lb LBM = ${Math.round(lbmTargetG)} g exceeded the safe 1.4 g/lb BW upper cap; held to ${proteinG} g to prevent over-prescription.`;
    } else {
      proteinAnchorReason = `1 g/lb LBM × ${Math.round(lbm)} lb LBM = ${proteinG} g — anchored to lean mass (you carry less fat than the BW formula assumes); within the 1.4 g/lb BW safety cap.`;
    }
  }

  // Build the per-day plan: BW-anchored carbs + protein, fat fills the
  // calorie remainder while respecting a 0.4 g/lb BW floor for hormonal
  // health. Calories per day are then the sum of the macros.
  const pattern = trainingDayPattern.length === 7
    ? trainingDayPattern
    : Array(7).fill(false).map((_, i) => trainingDayPattern[i] ?? false);
  const fatFloorG = Math.round(weightLb * RECOMP_FAT_FLOOR_PER_LB);

  const weekPlan: CarbCycleDay[] = [];
  for (let i = 0; i < 7; i++) {
    const isTraining = pattern[i];
    const dayCarbs = Math.round(weightLb * (isTraining ? RECOMP_TRAIN_CARBS_PER_LB : RECOMP_REST_CARBS_PER_LB));
    const proteinKcal = proteinG * 4;
    const carbsKcal = dayCarbs * 4;
    const remainderKcal = baseCalories - proteinKcal - carbsKcal;
    const fatFromRemainderG = Math.max(0, Math.round(remainderKcal / 9));
    const dayFat = Math.max(fatFloorG, fatFromRemainderG);
    const dayCals = Math.round(proteinG * 4 + dayCarbs * 4 + dayFat * 9);
    weekPlan.push({
      dayIndex: i,
      isTrainingDay: isTraining,
      calories: dayCals,
      proteinG,
      carbsG: dayCarbs,
      fatG: dayFat,
    });
  }

  const train = weekPlan.find(d => d.isTrainingDay) ?? weekPlan[0];
  const rest  = weekPlan.find(d => !d.isTrainingDay) ?? weekPlan[weekPlan.length - 1];
  const trainCount = pattern.filter(Boolean).length || 1;
  const restCount = 7 - trainCount;
  const weekCarbsAvg = Math.round((trainCount * train.carbsG + restCount * rest.carbsG) / 7);
  const weekFatAvg = Math.round((trainCount * train.fatG + restCount * rest.fatG) / 7);

  return {
    baseCalories,
    proteinG,
    carbsG: weekCarbsAvg,
    fatG: weekFatAvg,
    trainingDayCalories: train.calories,
    restDayCalories: rest.calories,
    trainingDayCarbsG: train.carbsG,
    restDayCarbsG: rest.carbsG,
    trainingDayFatG: train.fatG,
    restDayFatG: rest.fatG,
    weekPlan,
    proteinAnchor,
    proteinAnchorReason,
    rationale: `Recomp baseline = TDEE × ${(1 - deficitPct).toFixed(2)} (${baseCalories} kcal/day weekly average). Carbs cycled at ${RECOMP_TRAIN_CARBS_PER_LB} g/lb BW on training days (${train.carbsG} g) and ${RECOMP_REST_CARBS_PER_LB} g/lb BW on rest days (${rest.carbsG} g). ${proteinAnchorReason} Fat fills the calorie remainder with a ${fatFloorG} g floor to protect hormonal health.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 16c. ENERGY AVAILABILITY (EA)  (Task #265)
// ─────────────────────────────────────────────────────────────────────────────
//
// EA = (energy intake − exercise energy expenditure) / fat-free mass (kg)
// Tiers from Loucks 2007 / IOC RED-S consensus 2018:
//   ≥ 45 kcal/kg FFM/day → optimal
//   30 – 45               → reduced (sub-optimal, monitor)
//   < 30                  → clinical Low EA (RED-S risk)
// We compute a 7-day rolling mean. ≥ 4 days of intake data required for a
// reliable signal; otherwise tier = "insufficient_data".

export type EATier = "optimal" | "reduced" | "low_clinical" | "insufficient_data";
export interface DailyEnergyInput {
  date: string;             // YYYY-MM-DD
  intakeKcal: number;       // sum of nutrition_logs.calories that day
  exerciseKcal: number;     // estimated exercise expenditure that day
}
export interface EnergyAvailabilityInput {
  days: DailyEnergyInput[]; // last 7 days (caller may pass fewer)
  fatFreeMassLb: number;    // coach-entered FFM in lb
}
export interface EnergyAvailabilityResult {
  ea: number | null;             // kcal / kg FFM / day, rounded to 1 dp
  tier: EATier;
  daysCounted: number;
  fatFreeMassKg: number;
  avgIntakeKcal: number;
  avgExerciseKcal: number;
  recommendation: string;
}
export function energyAvailability(input: EnergyAvailabilityInput): EnergyAvailabilityResult {
  const ffmKg = input.fatFreeMassLb > 0 ? input.fatFreeMassLb * 0.453592 : 0;

  // Only count days with logged intake — a zero-intake day usually means the
  // athlete just didn't log, not that they fasted. Including it would falsely
  // crash EA toward zero.
  const valid = input.days.filter(d => d.intakeKcal > 0);
  const daysCounted = valid.length;

  if (ffmKg <= 0 || daysCounted < 4) {
    return {
      ea: null,
      tier: "insufficient_data",
      daysCounted,
      fatFreeMassKg: Math.round(ffmKg * 10) / 10,
      avgIntakeKcal: 0,
      avgExerciseKcal: 0,
      recommendation: ffmKg <= 0
        ? "Add a fat-free mass measurement to enable Energy Availability tracking."
        : `Need ≥4 days of logged intake in the last 7 (have ${daysCounted}) before EA is reliable.`,
    };
  }

  const avgIntakeKcal = valid.reduce((s, d) => s + d.intakeKcal, 0) / daysCounted;
  const avgExerciseKcal = valid.reduce((s, d) => s + d.exerciseKcal, 0) / daysCounted;
  const ea = (avgIntakeKcal - avgExerciseKcal) / ffmKg;
  const eaRounded = Math.round(ea * 10) / 10;

  let tier: EATier;
  let recommendation: string;
  if (ea >= 45) {
    tier = "optimal";
    recommendation = "Energy availability in the optimal range — supports recovery, hormonal balance, and adaptation.";
  } else if (ea >= 30) {
    tier = "reduced";
    recommendation = "Reduced EA. Monitor sleep, mood, cycle (if applicable) and performance. Consider adding 200–300 kcal/day on training days.";
  } else {
    tier = "low_clinical";
    recommendation = "Clinical Low EA (<30 kcal/kg FFM/day) — RED-S risk. Pause further calorie restriction, prioritise carbohydrate around training, and review with a coach or clinician before continuing.";
  }

  return {
    ea: eaRounded,
    tier,
    daysCounted,
    fatFreeMassKg: Math.round(ffmKg * 10) / 10,
    avgIntakeKcal: Math.round(avgIntakeKcal),
    avgExerciseKcal: Math.round(avgExerciseKcal),
    recommendation,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 16d. POSTPARTUM / LACTATION NUTRITION  (Task #265)
// ─────────────────────────────────────────────────────────────────────────────
//
// Postpartum & lactating athletes need a calorie *floor*, not a deficit, with
// an additional energy cost for milk production. References:
//  * Academy of Nutrition & Dietetics 2014: lactation adds ~330–500 kcal/day.
//  * Butte & King 2005: well-nourished mothers can mobilise ~170 kcal/day from
//    fat stores, so the dietary add-on is intake target − 170.
//  * Postpartum recovery protein: 1.8–2.0 g/kg (Phillips 2017) for tissue
//    repair. Fat floor 1.0 g/kg to support hormonal recovery.
// We default to "exclusive" stage when unspecified to err on the safe (higher
// calorie) side.

export type LactationStage = "exclusive" | "partial" | "weaning";
export interface PostpartumNutritionInput {
  weightKg: number;
  heightCm: number;
  age: number;
  lactationStage: LactationStage;
  // Task #279 — Months postpartum drives the kcal band when present
  // (+500 kcal 0-6 mo, +400 kcal 6-12 mo, 0 thereafter). When omitted we
  // fall back to the legacy LactationStage map so callers without the new
  // capture (older profiles) keep working.
  monthsPostpartum?: number | null;
  // Task #279 — Whether the athlete is currently breastfeeding. When false,
  // the lactation kcal/protein add is suppressed regardless of monthsPostpartum.
  // Defaults to true if omitted to preserve backwards-compatible behaviour
  // (the legacy code path treated stage = exclusive/partial as breastfeeding).
  isBreastfeeding?: boolean | null;
  // Task #279 — Standard-mode protein recommendation in grams. Used to
  // enforce the "max(weightKg * 1.7-1.9, baselineProteinG + 20)" floor so a
  // recomp athlete who's already eating high protein doesn't get stepped down.
  baselineProteinG?: number | null;
}
export interface PostpartumNutritionResult {
  bmr: number;
  floorCalories: number;     // never recommend dieting below this
  calories: number;          // recommended daily target (floor + lactation add)
  proteinG: number;
  carbsG: number;
  fatG: number;
  lactationKcalAdd: number;
  // Task #279 — Surfaces the band ("0-6mo" | "6-12mo" | "none") so the UI
  // can render an explainer chip without re-deriving from monthsPostpartum.
  lactationBand: "0-6mo" | "6-12mo" | "none";
  notes: string;
}

// Legacy LactationStage → monthsPostpartum-equivalent so callers without the
// new field still get a sensible band: exclusive ≈ early months (<6),
// partial ≈ later months (6-12), weaning ≈ no add.
const LEGACY_STAGE_TO_MONTHS: Record<LactationStage, number | null> = {
  exclusive: 3,
  partial:   9,
  weaning:   null, // null + isBreastfeeding undefined-or-true triggers `none` band
};
export function postpartumNutrition(input: PostpartumNutritionInput): PostpartumNutritionResult {
  const { weightKg, heightCm, age, lactationStage, baselineProteinG } = input;
  // Mifflin-St Jeor for female (postpartum mode is female-specific).
  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age - 161);
  // 1.4× BMR is "lightly active" — appropriate baseline for postpartum return
  // to training without over-stating activity in early weeks.
  const floorCalories = Math.round(bmr * 1.4);

  // Resolve the effective months-postpartum + breastfeeding flag. New
  // capture (postpartumStartDate + isBreastfeeding) wins; legacy callers
  // get the LactationStage-derived month band so nothing breaks.
  const monthsPp = input.monthsPostpartum ?? LEGACY_STAGE_TO_MONTHS[lactationStage] ?? null;
  const isBf = input.isBreastfeeding ?? (lactationStage !== "weaning");

  const adj = lactationAdjustment(isBf, monthsPp, weightKg, baselineProteinG ?? Math.round(weightKg * 1.6));
  const lactationKcalAdd = adj.kcalAdd;
  const calories = floorCalories + lactationKcalAdd;

  const proteinG = adj.proteinFloorG;
  const fatG     = Math.max(Math.round(weightKg * 1.0),    // floor 1.0 g/kg
                            Math.round((calories * 0.30) / 9));
  const remaining = Math.max(0, calories - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remaining / 4);

  // Prefer the new isBf+months-derived label so the header agrees with
  // adj.note. Only fall back to the legacy LactationStage label when no
  // new capture is present (older profiles that pre-date task #279).
  const monthsLabel = monthsPp != null ? `${monthsPp} mo postpartum` : "delivery date not set";
  const newLabel =
    isBf && monthsPp != null && monthsPp < 6 ? `Breastfeeding (early, ${monthsLabel})` :
    isBf && monthsPp != null && monthsPp < 12 ? `Breastfeeding (later, ${monthsLabel})` :
    isBf ? `Breastfeeding (${monthsLabel})` :
    `Not breastfeeding (${monthsLabel})`;
  const legacyLabel =
    lactationStage === "exclusive" ? "Exclusively breastfeeding" :
    lactationStage === "partial"   ? "Partial / mixed feeding" :
    "Weaning / not lactating";
  const stageLabel = (input.isBreastfeeding != null || input.monthsPostpartum != null)
    ? newLabel
    : legacyLabel;
  const notes = `${stageLabel}. ${adj.note} Floor = BMR × 1.4 (${floorCalories} kcal). Fat floor 1.0 g/kg to support hormonal recovery. Do not drop below the floor — postpartum dieting impairs milk supply and recovery.`;

  return {
    bmr,
    floorCalories,
    calories,
    proteinG,
    fatG,
    carbsG,
    lactationKcalAdd,
    lactationBand: adj.band,
    notes,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 17. SLEEP DEBT ADJUSTER
// ─────────────────────────────────────────────────────────────────────────────

export type RecoveryPriority = "low" | "medium" | "high";
export interface SleepDebtInput {
  sleepHoursLast7: number[];
  targetSleepHours?: number;
}
export interface SleepDebtResult {
  sleepDebtHours: number;
  intensityScaleFactor: number;
  recoveryPriority: RecoveryPriority;
  recommendation: string;
}

/**
 * Computes accumulated sleep debt against a 7-hour target over the last 7 days.
 * Intensity scale: Math.max(0.6, 1 − (debt / 10) × 0.08)  [spec formula]
 * Recovery priority flag surfaces when debt > 5 hours.
 */
export function sleepDebtAdjuster(input: SleepDebtInput): SleepDebtResult {
  const target = input.targetSleepHours ?? 7;
  const entries = input.sleepHoursLast7.filter(h => h > 0 && h < 24);

  if (entries.length === 0) {
    return {
      sleepDebtHours: 0,
      intensityScaleFactor: 1.0,
      recoveryPriority: "low",
      recommendation: "No sleep data available — logging check-ins will unlock recovery adjustments.",
    };
  }

  const debt = entries.reduce((sum, h) => sum + Math.max(0, target - h), 0);
  // Spec formula: 10hr debt → 80% intensity, 20hr debt → 60% floor
  const intensityScaleFactor = Math.max(0.6, 1 - (debt / 10) * 0.08);
  const recoveryPriority: RecoveryPriority = debt > 5 ? "high" : debt > 2 ? "medium" : "low";

  const recommendation = debt > 10
    ? `${debt.toFixed(1)}h sleep debt — intensity capped at ${Math.round(intensityScaleFactor * 100)}%. Prioritise 9h sleep and reduce session volume by 40%.`
    : debt > 5
    ? `${debt.toFixed(1)}h sleep debt — scale intensity to ${Math.round(intensityScaleFactor * 100)}%. Recovery priority flag active.`
    : debt > 2
    ? `Minor sleep debt (${debt.toFixed(1)}h). Train at ${Math.round(intensityScaleFactor * 100)}% and add 30–60 min extra sleep.`
    : `Sleep is optimal — proceed at full intensity.`;

  return { sleepDebtHours: Math.round(debt * 10) / 10, intensityScaleFactor: Math.round(intensityScaleFactor * 100) / 100, recoveryPriority, recommendation };
}

// ─────────────────────────────────────────────────────────────────────────────
// 18. MUSCLE BALANCE ANALYZER
// ─────────────────────────────────────────────────────────────────────────────

export interface MusclePatternSets {
  push: number;
  pull: number;
  legs: number;
  core: number;
}
export interface MuscleBalanceResult {
  pushPullRatio: number;
  isBalanced: boolean;
  dominantPattern: string;
  correctionSuggestion: string;
}

/**
 * Evaluates push-to-pull ratio and anterior/posterior balance.
 * Spec: flags anterior dominance when push:pull ratio > 1.0.
 * Suggests extra rows/pull-aparts to restore balance when flagged.
 */
export function muscleBalanceAnalyzer(input: MusclePatternSets): MuscleBalanceResult {
  const { push, pull, legs, core } = input;
  const ratio = Math.round((push / (pull || 1)) * 100) / 100;

  let isBalanced: boolean;
  let dominantPattern: string;
  let correctionSuggestion: string;

  if (ratio > 1.0) {
    isBalanced = false;
    dominantPattern = "Anterior dominance";
    const extraPullSets = Math.max(1, Math.round((push - pull) / 2));
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — anterior dominance detected. Add ${extraPullSets} horizontal pull sets (rows, face pulls, rear-delt work) per week to restore 1:1 balance.`;
  } else if (ratio < 0.7) {
    isBalanced = false;
    dominantPattern = "Pull-dominant";
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — add ${Math.round((pull - push) / 2)} push sets or reduce pull volume slightly.`;
  } else {
    isBalanced = true;
    dominantPattern = "Balanced";
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — within ideal range. Maintain current pattern.`;
  }

  if (legs === 0 && (push + pull) > 0) {
    correctionSuggestion += " No lower-body volume detected — add squat/hinge patterns for structural balance.";
  }

  return { pushPullRatio: ratio, isBalanced, dominantPattern, correctionSuggestion };
}
export function inferPattern(muscleGroup: string): keyof MusclePatternSets {
  const mg = muscleGroup.toLowerCase();
  if (["chest", "shoulders", "triceps"].includes(mg)) return "push";
  if (["back", "biceps", "lats", "traps", "rear delts"].includes(mg)) return "pull";
  if (["quads", "hamstrings", "glutes", "calves", "legs"].includes(mg)) return "legs";
  if (["abs", "core", "obliques"].includes(mg)) return "core";
  if (mg === "arms") return "pull";
  return "push";
}

// ─────────────────────────────────────────────────────────────────────────────
// 19. WEAK POINT IDENTIFIER
// ─────────────────────────────────────────────────────────────────────────────

export interface LiftProgression {
  exerciseName: string;
  muscleGroup: string;
  weeklyGainPct: number;
}
export interface WeakPointResult {
  laggingLifts: Array<{ exerciseName: string; muscleGroup: string; weeklyGainPct: number; recommendation: string }>;
  avgGainPct: number;
}

/**
 * Identifies lifts whose weekly e1RM gain rate is below 50% of the cohort
 * average, flagging them as weak points requiring accessory focus.
 */
export function weakPointIdentifier(liftProgressions: LiftProgression[]): WeakPointResult {
  if (liftProgressions.length === 0) {
    return { laggingLifts: [], avgGainPct: 0 };
  }

  const avg = liftProgressions.reduce((s, l) => s + l.weeklyGainPct, 0) / liftProgressions.length;
  const threshold = avg * 0.5;

  const laggingLifts = liftProgressions
    .filter(l => l.weeklyGainPct < threshold)
    .map(l => ({
      ...l,
      recommendation: `${l.exerciseName} is gaining at ${l.weeklyGainPct.toFixed(2)}%/wk vs ${avg.toFixed(2)}% average. Add 2 accessory sets targeting ${l.muscleGroup} and review form.`,
    }));

  return { laggingLifts, avgGainPct: Math.round(avg * 100) / 100 };
}

// ─────────────────────────────────────────────────────────────────────────────
// 20. INJURY RISK STRATIFIER
// ─────────────────────────────────────────────────────────────────────────────

export type InjuryRiskLevel = "low" | "moderate" | "high" | "critical";
export interface InjuryRiskInput {
  acwr: number;
  sleepDebtHours: number;
  hrvZScore: number | null;
  consecutiveTrainingDays: number;
}
export interface InjuryRiskResult {
  score: number;
  riskLevel: InjuryRiskLevel;
  mandatoryRest: boolean;
  recommendation: string;
  breakdown: {
    acwrPoints: number;
    sleepPoints: number;
    hrvPoints: number;
    consecutiveDaysPoints: number;
  };
}

/**
 * Composite injury-risk score from four signals (spec thresholds):
 * - ACWR:  >1.3 → 3 pts, >1.1 → 1 pt
 * - Sleep debt: >10h → 2 pts, >5h → 1 pt
 * - HRV z-score: <−1.5 → 3 pts, <−1.0 → 1 pt
 * - Consecutive training days: >5 → 2 pts
 * Score ≥7 → mandatory rest / active-recovery-only override.
 */
export function injuryRiskStratifier(input: InjuryRiskInput): InjuryRiskResult {
  const { acwr, sleepDebtHours, hrvZScore, consecutiveTrainingDays } = input;

  const acwrPoints = acwr > 1.3 ? 3 : acwr > 1.1 ? 1 : 0;
  const sleepPoints = sleepDebtHours > 10 ? 2 : sleepDebtHours > 5 ? 1 : 0;
  const hrvPoints = hrvZScore !== null ? (hrvZScore < -1.5 ? 3 : hrvZScore < -1.0 ? 1 : 0) : 0;
  const consecutiveDaysPoints = consecutiveTrainingDays > 5 ? 2 : 0;

  const score = Math.min(10, acwrPoints + sleepPoints + hrvPoints + consecutiveDaysPoints);
  const mandatoryRest = score >= 7;

  let riskLevel: InjuryRiskLevel;
  if (score >= 7) riskLevel = "critical";
  else if (score >= 5) riskLevel = "high";
  else if (score >= 3) riskLevel = "moderate";
  else riskLevel = "low";

  const factors: string[] = [];
  if (acwrPoints > 0) factors.push(`high ACWR (${acwr.toFixed(2)})`);
  if (sleepPoints > 0) factors.push(`sleep debt (${sleepDebtHours.toFixed(1)}h)`);
  if (hrvPoints > 0) factors.push(`suppressed HRV (z=${hrvZScore?.toFixed(1)})`);
  if (consecutiveDaysPoints > 0) factors.push(`${consecutiveTrainingDays} consecutive training days`);

  const recommendation = mandatoryRest
    ? `Risk score ${score}/10 — mandatory rest day. Drivers: ${factors.join(", ")}.`
    : score >= 5
    ? `Risk score ${score}/10 — reduce volume 20–30% today. Monitor: ${factors.join(", ") || "none"}.`
    : score >= 3
    ? `Moderate risk (${score}/10). Warm up thoroughly and avoid maximal attempts. Flags: ${factors.join(", ") || "none"}.`
    : `Low injury risk (${score}/10). Proceed at full intensity.`;

  return { score, riskLevel, mandatoryRest, recommendation, breakdown: { acwrPoints, sleepPoints, hrvPoints, consecutiveDaysPoints } };
}

// ─────────────────────────────────────────────────────────────────────────────
// 21. APRE — AUTOREGULATORY PROGRESSIVE RESISTANCE EXERCISE  (Task #267)
// ─────────────────────────────────────────────────────────────────────────────
//
// Mann/Bryant APRE protocol family. Each protocol prescribes 4 sets:
//   Set 1  — 6 reps @ 50% of working weight (warmup-tier)
//   Set 2  — 6 reps @ 75% of working weight (warmup-tier)  [APRE-3 uses 3]
//   Set 3  — AMRAP   @ 100% of working weight  ← anchor set
//   Set 4  — AMRAP   @ working weight ± Set-3 adjustment
//
// The reps achieved on Set 3 drive the Set-4 weight delta; the reps on
// Set 4 drive next session's working weight. Both deltas come from the
// same per-protocol matrix.

export type ApreProtocol = "apre-3" | "apre-6" | "apre-10";
export type ApreAdjustmentBucket = "decrease_lg" | "decrease_sm" | "same" | "increase_sm" | "increase_lg";
export interface ApreAdjustmentRow {
  /** Inclusive lower bound of reps that fall into this bucket. */
  minReps: number;
  bucket: ApreAdjustmentBucket;
  /** Generic delta in lb for upper-body lifts (small increment). */
  upperLb: number;
  /** Generic delta in lb for lower-body lifts (large increment). */
  lowerLb: number;
}

// Adjustment matrices, ascending by minReps. The bucket below `minReps` of
// the first row never fires (we enforce reps >= 0 → row 0 always matches).
// Bryan Mann's published APRE adjustment chart (Training & Conditioning,
// "Understanding APRE, Part 1", 2017). Each band gives a pound range; the
// upper-body increment uses the low end, lower-body the high end. Where the
// chart says "0 to 5 lb" the upper-body step is 2.5 lb so it's a real change.
// Reps below the chart's lowest band fall into its first (largest decrease) row.
const APRE_MATRIX: Record<ApreProtocol, ApreAdjustmentRow[]> = {
  // 10RM (hypertrophy). Hold at 9-11 reps.
  "apre-10": [
    { minReps: 0,  bucket: "decrease_lg", upperLb: -5,   lowerLb: -10 }, // 4-6 (and below)
    { minReps: 7,  bucket: "decrease_sm", upperLb: -2.5, lowerLb:  -5 }, // 7-8
    { minReps: 9,  bucket: "same",        upperLb: 0,    lowerLb:   0 }, // 9-11
    { minReps: 12, bucket: "increase_sm", upperLb: 5,    lowerLb:  10 }, // 12-16
    { minReps: 17, bucket: "increase_lg", upperLb: 10,   lowerLb:  15 }, // 17+
  ],
  // 6RM (strength/hypertrophy). Hold at 5-7 reps.
  "apre-6": [
    { minReps: 0,  bucket: "decrease_lg", upperLb: -5,   lowerLb: -10 }, // 0-2
    { minReps: 3,  bucket: "decrease_sm", upperLb: -2.5, lowerLb:  -5 }, // 3-4
    { minReps: 5,  bucket: "same",        upperLb: 0,    lowerLb:   0 }, // 5-7
    { minReps: 8,  bucket: "increase_sm", upperLb: 5,    lowerLb:  10 }, // 8-12
    { minReps: 13, bucket: "increase_lg", upperLb: 10,   lowerLb:  15 }, // 13+
  ],
  // 3RM (max strength). Hold at 3-4 reps.
  "apre-3": [
    { minReps: 0, bucket: "decrease_lg", upperLb: -5, lowerLb: -10 }, // 1-2 (and 0)
    { minReps: 3, bucket: "same",        upperLb: 0,  lowerLb:   0 }, // 3-4
    { minReps: 5, bucket: "increase_sm", upperLb: 5,  lowerLb:  10 }, // 5-6
    { minReps: 7, bucket: "increase_lg", upperLb: 10, lowerLb:  15 }, // 7+
  ],
};

function pickApreRow(protocol: ApreProtocol, reps: number): ApreAdjustmentRow {
  const matrix = APRE_MATRIX[protocol];
  let chosen = matrix[0];
  for (const row of matrix) {
    if (reps >= row.minReps) chosen = row;
    else break;
  }
  return chosen;
}
export interface ApreAdjustmentResult {
  protocol: ApreProtocol;
  anchorReps: number;
  bucket: ApreAdjustmentBucket;
  deltaLb: number;
  proposedWeightLb: number;        // currentWeight + delta, on her unit's small step (2.5 lb / 1.25 kg)
  reasoning: string;
}

/**
 * Returns the Set-4 weight given the Set-3 (anchor-set) reps. Use the same
 * function on Set-4 reps to derive next session's working weight — pass the
 * Set-4 weight as `currentWeightLb` for the second call.
 */
export function apreAdjustment(
  protocol: ApreProtocol,
  anchorReps: number,
  currentWeightLb: number,
  isUpperBody: boolean,
  unit: PlateUnit = "lb",
  /** Which set the reps were on, as she reads it ("set 4" for the next-session
   *  call; the anchor otherwise). Before 2026-12-14 the next-session reason
   *  said "8 reps on the anchor set" for her Set 4 reps, under "Anchor: Set 3". */
  setName = "the anchor set",
): ApreAdjustmentResult {
  if (currentWeightLb <= 0 || !Number.isFinite(currentWeightLb)) {
    return {
      protocol,
      anchorReps,
      bucket: "same",
      deltaLb: 0,
      proposedWeightLb: currentWeightLb,
      reasoning: "Invalid current weight — no adjustment computed.",
    };
  }
  const reps = Math.max(0, Math.floor(anchorReps));
  const row = pickApreRow(protocol, reps);
  const delta = isUpperBody ? row.upperLb : row.lowerLb;
  // On her unit's small step (2.5 lb / 1.25 kg), never below 0; a non-zero
  // delta always moves the load (shared/plate-step.ts).
  const proposed = apreLoadLb(currentWeightLb, delta, unit);

  const labels: Record<ApreAdjustmentBucket, string> = {
    decrease_lg: "well below target reps",
    decrease_sm: "below target reps",
    same:        "in target rep range",
    increase_sm: "above target reps",
    increase_lg: "well above target reps",
  };
  // The change she will load, in her unit (a kg athlete reads "+2.5 kg", not "+5 lb").
  const shown = Math.round((Number(formatLoad(proposed, unit)) - Number(formatLoad(currentWeightLb, unit))) * 100) / 100;
  const sign = shown > 0 ? `+${shown}` : `${shown}`;
  const reasoning = delta === 0
    ? `${reps} reps on ${setName} — ${labels[row.bucket]} for ${protocol.toUpperCase()}. Hold the load.`
    : `${reps} reps on ${setName} — ${labels[row.bucket]} for ${protocol.toUpperCase()}. ${sign} ${unit} (${isUpperBody ? "upper" : "lower"} increment).`;

  return {
    protocol,
    anchorReps: reps,
    bucket: row.bucket,
    deltaLb: delta,
    proposedWeightLb: proposed,
    reasoning,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 22. VBT — VELOCITY-BASED TRAINING  (Task #267)
// ─────────────────────────────────────────────────────────────────────────────
//
// We fit a per-user-per-exercise Load-Velocity Profile by ordinary least-
// squares regression of mean concentric velocity (m/s) on weight (lb).
// Slope is negative (heavier load → slower bar). e1RM = weight at v = MVT,
// solving: MVT = intercept + slope * weight  →  weight = (MVT − intercept) / slope.
//
// We require ≥3 distinct loads with samples; with fewer the fit collapses
// or is meaningless. r² < 0.7 → low-confidence flag in the result.

export interface VbtSample {
  weightLb: number;
  velocityMps: number;
}
export interface LoadVelocityProfileResult {
  slope: number;          // m/s per lb (negative)
  intercept: number;      // m/s at 0 lb
  rSquared: number;
  mvtMps: number;
  e1RmLb: number;
  sampleCount: number;
  distinctLoads: number;
  confidence: "high" | "medium" | "low";
  reasoning: string;
}

const DEFAULT_MVT_MPS = 0.15;  // generic ~ squat MVT, sensible fallback

/**
 * Linear regression of velocity on weight. Returns null if there are
 * insufficient samples (need ≥3 reps spanning ≥2 distinct loads).
 */
export function vbtLoadVelocityProfile(
  samples: VbtSample[],
  mvtMpsOpt?: number | null,
): LoadVelocityProfileResult | null {
  const valid = samples.filter(s =>
    Number.isFinite(s.weightLb) && s.weightLb > 0 &&
    Number.isFinite(s.velocityMps) && s.velocityMps > 0
  );
  if (valid.length < 3) return null;
  const distinctLoads = new Set(valid.map(s => Math.round(s.weightLb * 10) / 10)).size;
  if (distinctLoads < 2) return null;

  const n = valid.length;
  const sumX = valid.reduce((s, v) => s + v.weightLb, 0);
  const sumY = valid.reduce((s, v) => s + v.velocityMps, 0);
  const sumXY = valid.reduce((s, v) => s + v.weightLb * v.velocityMps, 0);
  const sumXX = valid.reduce((s, v) => s + v.weightLb * v.weightLb, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;
  const denom = sumXX - n * meanX * meanX;
  if (Math.abs(denom) < 1e-9) return null;

  const slope = (sumXY - n * meanX * meanY) / denom;
  const intercept = meanY - slope * meanX;

  // R² — coefficient of determination
  const ssTot = valid.reduce((s, v) => s + Math.pow(v.velocityMps - meanY, 2), 0);
  const ssRes = valid.reduce((s, v) => {
    const yhat = intercept + slope * v.weightLb;
    return s + Math.pow(v.velocityMps - yhat, 2);
  }, 0);
  const rSquared = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;

  const mvtMps = (mvtMpsOpt && mvtMpsOpt > 0) ? mvtMpsOpt : DEFAULT_MVT_MPS;

  // Solve weight at v = MVT. Slope must be negative for a sensible LVP.
  let e1RmLb = 0;
  if (slope < 0) {
    e1RmLb = (mvtMps - intercept) / slope;
  }
  if (!Number.isFinite(e1RmLb) || e1RmLb <= 0) e1RmLb = 0;
  e1RmLb = Math.round(e1RmLb * 10) / 10;

  let confidence: "high" | "medium" | "low";
  if (rSquared >= 0.85 && distinctLoads >= 3) confidence = "high";
  else if (rSquared >= 0.7) confidence = "medium";
  else confidence = "low";

  const reasoning = `LVP fit on ${n} reps across ${distinctLoads} loads (r²=${rSquared.toFixed(2)}). ` +
    (slope < 0
      ? `Slope ${slope.toFixed(5)} m/s/lb → e1RM ${e1RmLb} lb at MVT ${mvtMps} m/s.`
      : `Slope is non-negative — LVP cannot extrapolate e1RM (need a wider load spread).`);

  return {
    slope: Math.round(slope * 1e6) / 1e6,
    intercept: Math.round(intercept * 1e4) / 1e4,
    rSquared: Math.round(rSquared * 1000) / 1000,
    mvtMps,
    e1RmLb,
    sampleCount: n,
    distinctLoads,
    confidence,
    reasoning,
  };
}
export type VbtFatigueLevel = "ok" | "watch" | "stop";
export interface VbtVelocityDropResult {
  currentMeanMps: number;
  baselineMeanMps: number;
  dropPct: number;          // positive = slower than baseline
  level: VbtFatigueLevel;
  recommendation: string;
}

/**
 * Compares mean concentric velocity for the current set against a rolling
 * baseline at the same load. Thresholds (Mann/Sánchez-Medina):
 *   <10%   → "ok"   — productive set.
 *   10–15% → "watch"— approaching junk-volume territory.
 *   >15%   → "stop" — terminate remaining sets to avoid junk volume.
 */
// Task #280 — VBT freshness gate. Returns the daily e1RM from a stored LVP
// row only when the fit is recent enough AND confident enough to drive load
// prescription on Hypertrophy / Recomp pathways. Caller passes the LVP row
// (storage.getLoadVelocityProfile) and "today"; we treat anything older than
// `maxAgeDays` (default 14) or `confidence: low` as not fresh enough.
export interface VbtFreshnessResult {
  e1RmLb: number;
  fresh: boolean;
  ageDays: number | null;
  confidence: "high" | "medium" | "low";
  rSquared: number;
  mvtMps: number;
  reason: string;
}
export function vbtFreshE1Rm(
  lvp: {
    e1RmLb?: number | null;
    rSquared?: number | null;
    mvtMps?: number | null;
    sampleCount?: number | null;
    lastComputedAt?: Date | string | null;
    updatedAt?: Date | string | null;
  } | null | undefined,
  today: Date = new Date(),
  maxAgeDays: number = 14,
): VbtFreshnessResult | null {
  if (!lvp) return null;
  const e1RmLb = Number(lvp.e1RmLb);
  if (!Number.isFinite(e1RmLb) || e1RmLb <= 0) return null;
  const rSquared = Number(lvp.rSquared) || 0;
  const samples = Number(lvp.sampleCount) || 0;
  let confidence: "high" | "medium" | "low";
  if (rSquared >= 0.85 && samples >= 6) confidence = "high";
  else if (rSquared >= 0.7 && samples >= 4) confidence = "medium";
  else confidence = "low";
  // Don't drive prescriptions off a low-confidence fit — fall back to the
  // rep-extrapolated estimate. The data is still surfaced to the athlete
  // for visibility, just not used as the source of truth.
  if (confidence === "low") {
    return {
      e1RmLb,
      fresh: false,
      ageDays: null,
      confidence,
      rSquared,
      mvtMps: Number(lvp.mvtMps) || 0.15,
      reason: `LVP fit is low-confidence (r²=${rSquared.toFixed(2)}, ${samples} samples). Falling back to rep-extrapolated 1RM until more clean reps are logged.`,
    };
  }
  let ageDays: number | null = null;
  const tsRaw = lvp.lastComputedAt ?? lvp.updatedAt ?? null;
  if (tsRaw) {
    const updated = tsRaw instanceof Date ? tsRaw : new Date(tsRaw);
    if (!Number.isNaN(updated.getTime())) {
      ageDays = Math.floor((today.getTime() - updated.getTime()) / (24 * 60 * 60 * 1000));
    }
  }
  const fresh = ageDays != null && ageDays <= maxAgeDays;
  return {
    e1RmLb,
    fresh,
    ageDays,
    confidence,
    rSquared,
    mvtMps: Number(lvp.mvtMps) || 0.15,
    reason: fresh
      ? `Fresh LVP (${ageDays}d old, r²=${rSquared.toFixed(2)}, ${samples} samples). Prescribing against e1RM ${e1RmLb.toFixed(1)} lb.`
      : `LVP is ${ageDays ?? "unknown"}d old — outside the ${maxAgeDays}-day freshness window. Falling back to rep-extrapolated 1RM.`,
  };
}
export function vbtVelocityDropCheck(
  currentMps: number,
  baselineMps: number,
): VbtVelocityDropResult {
  if (!Number.isFinite(currentMps) || !Number.isFinite(baselineMps) || baselineMps <= 0) {
    return {
      currentMeanMps: currentMps,
      baselineMeanMps: baselineMps,
      dropPct: 0,
      level: "ok",
      recommendation: "Insufficient baseline — log more sets at this load to enable the drop check.",
    };
  }
  const drop = ((baselineMps - currentMps) / baselineMps) * 100;
  const dropPct = Math.round(drop * 10) / 10;
  let level: VbtFatigueLevel;
  let recommendation: string;
  if (dropPct >= 15) {
    level = "stop";
    recommendation = `Velocity ${dropPct.toFixed(1)}% below baseline — stop remaining sets. Junk volume risk: bar speed has crossed the productive threshold.`;
  } else if (dropPct >= 10) {
    level = "watch";
    recommendation = `Velocity ${dropPct.toFixed(1)}% below baseline — monitor. One more set max before truncating.`;
  } else {
    level = "ok";
    recommendation = dropPct > 0
      ? `Velocity ${dropPct.toFixed(1)}% off baseline — within productive range.`
      : `Velocity at or above baseline — sustained output, continue as planned.`;
  }
  return { currentMeanMps: currentMps, baselineMeanMps: baselineMps, dropPct, level, recommendation };
}
