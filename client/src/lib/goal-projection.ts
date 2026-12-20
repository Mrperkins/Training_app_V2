// Aithos.Fit Goal-projection engine (pure utility — no side effects).
// Used by GoalSliders.tsx (onboarding) and dashboard Goals widget.

export type GoalSubType =
  | "lose_weight"
  | "lose_fat_percent"
  | "gain_muscle"
  | "recomp"
  | "maintain";

// ─── Caloric offsets per aggressiveness level (1-5) ───────────────────────────
// Task #274 — Fat Loss aggressiveness now lives in the 500–1000 kcal/day band
// (linear interpolation: 1→500, 2→625, 3→750, 4→875, 5→1000). This matches
// the server's `FAT_LOSS_DEFICIT_MIN/MAX_KCAL` constants and the engine
// `computeFatLossTarget` used by /api/profile/calculate-macros and
// /api/nutrition/targets, so onboarding projections never promise an
// out-of-band deficit the backend will silently clamp.
export const FAT_LOSS_OFFSETS = [-500, -625, -750, -875, -1000] as const;
export const MUSCLE_GAIN_OFFSETS = [100, 200, 300, 400, 500] as const;

// Lean-mass monthly gain ceiling by aggressiveness (lbs/month, realistic natty)
const LEAN_CEILING_MONTHLY = [0.25, 0.5, 0.75, 1.0, 1.25] as const;

// Aggressiveness human labels + caloric offset description
export const AGGRESSIVENESS_META: { label: string; description: string }[] = [
  { label: "Gradual",     description: "−500 kcal/day deficit · slowest, easiest to sustain" },
  { label: "Sustainable", description: "−625 kcal/day deficit · steady weekly progress" },
  { label: "Moderate",    description: "−750 kcal/day deficit · recommended for most people" },
  { label: "Challenging", description: "−875 kcal/day deficit · faster results, some hunger" },
  { label: "Aggressive",  description: "−1000 kcal/day deficit · maximum sustainable rate" },
];
export const AGGRESSIVENESS_LABELS = AGGRESSIVENESS_META.map(m => m.label);

export function describeAggressiveness(level: number): { label: string; description: string } {
  const idx = Math.max(0, Math.min(4, level - 1));
  return AGGRESSIVENESS_META[idx];
}

// ─── Projection point ─────────────────────────────────────────────────────────
export interface ProjectionPoint {
  week: number;
  date: Date;
  weightLb: number;
  leanMassLb: number;
  fatMassLb: number;
}

export interface ProjectionInput {
  goalSubType: GoalSubType;
  aggressiveness: number;         // 1–5
  startingWeightLb: number;
  startingBodyFatPercent?: number | null; // used for BF% goal and lean mass derivation
  targetValue: number;            // lbs to lose/gain, or target BF%; ignored for recomp/maintain
  targetDate?: Date | null;
  // tdee is accepted for future use (e.g. showing "eating X kcal/day" labels).
  // Projection weekly-change math uses only the aggressiveness-mapped offsets since those
  // already encode the kcal delta from TDEE; TDEE alone does not change rate of loss/gain.
  tdee?: number | null;
  weeksOverride?: number;         // for display when targetDate not set
}

export interface ProjectionResult {
  points: ProjectionPoint[];
  weeksNeeded: number;
  estimatedArrivalDate: Date | null;
  weeklyWeightChange: number;
  weeklyLeanChange: number;
  isAchievable: boolean;
  warningMsg: string | null;
}

export function computeProjection(input: ProjectionInput): ProjectionResult {
  const {
    goalSubType, aggressiveness,
    startingWeightLb, startingBodyFatPercent,
    targetValue, targetDate, weeksOverride,
  } = input;

  const lvl = Math.max(1, Math.min(5, aggressiveness)) - 1; // 0-indexed

  // Derive starting body composition
  const startBfPct = startingBodyFatPercent ?? 20;
  const startLeanLb = startingWeightLb * (1 - startBfPct / 100);
  const startFatLb  = startingWeightLb - startLeanLb;

  // Daily kcal offset → weekly weight change (fat only, 3500 kcal/lb).
  // FAT_LOSS_OFFSETS / MUSCLE_GAIN_OFFSETS are documented as kcal/DAY, so we
  // multiply by 7 to get the weekly kcal delta before converting to lbs.
  const fatOffsetKcalDaily = FAT_LOSS_OFFSETS[lvl];    // negative (deficit, kcal/day)
  const muscleOffsetKcalDaily = MUSCLE_GAIN_OFFSETS[lvl]; // positive (surplus, kcal/day)
  const weeklyFatLoss = (-fatOffsetKcalDaily * 7) / 3500;       // lbs/wk (positive = fat lost)
  const weeklyFatGain = (muscleOffsetKcalDaily * 7) / 3500 * 0.3; // ~30% of surplus → fat on bulk

  // Lean mass weekly gain ceiling (based on aggressiveness)
  const leanCeilingMonthly = LEAN_CEILING_MONTHLY[lvl];
  const leanCeilingWeekly  = leanCeilingMonthly / 4.33;

  let weeksNeeded = 0;
  let isAchievable = true;
  let warningMsg: string | null = null;

  // Compute target and weeks needed
  if (goalSubType === "lose_weight") {
    weeksNeeded = Math.ceil(targetValue / weeklyFatLoss);
    if (weeksNeeded > 104) { warningMsg = "This would take over 2 years. Raise aggressiveness or lower your target."; weeksNeeded = 104; }
  } else if (goalSubType === "lose_fat_percent") {
    // Target lbs of fat to lose to reach target BF%
    // leanLb stays constant; fatLb must drop so fat/(fat+lean) = targetBfPct/100
    const targetBfPct = targetValue;
    const targetFatLb = (targetBfPct / (100 - targetBfPct)) * startLeanLb;
    const fatToLose = Math.max(0, startFatLb - targetFatLb);
    weeksNeeded = Math.ceil(fatToLose / weeklyFatLoss);
    if (weeksNeeded > 104) { warningMsg = "This would take over 2 years. Raise aggressiveness or lower your target."; weeksNeeded = 104; }
  } else if (goalSubType === "gain_muscle") {
    weeksNeeded = Math.ceil(targetValue / leanCeilingWeekly);
    if (weeksNeeded > 156) { warningMsg = "This would take over 3 years. Raise aggressiveness or lower your target."; weeksNeeded = 156; }
  } else {
    // recomp / maintain — 12-week default or until target date
    weeksNeeded = weeksOverride ?? 12;
  }

  // If there's a deadline override
  if (targetDate) {
    const weeksUntilDate = Math.max(1, Math.ceil((targetDate.getTime() - Date.now()) / (7 * 24 * 3600 * 1000)));
    if (weeksUntilDate < weeksNeeded) {
      warningMsg = `At this pace you'll need ~${weeksNeeded} weeks — your deadline is only ${weeksUntilDate} weeks away. Raise aggressiveness or adjust your target.`;
      isAchievable = false;
    }
    weeksNeeded = weeksUntilDate;
  }

  // Cap at 52 weeks for display, build points
  const displayWeeks = Math.min(weeksNeeded, 52);
  const now = new Date();
  const points: ProjectionPoint[] = [];

  let wt = startingWeightLb;
  let lean = startLeanLb;
  let fat  = startFatLb;

  const step = Math.max(1, Math.floor(displayWeeks / 16));
  for (let w = 0; w <= displayWeeks; w += step) {
    if (w === 0) {
      points.push({ week: 0, date: now, weightLb: +wt.toFixed(1), leanMassLb: +lean.toFixed(1), fatMassLb: +fat.toFixed(1) });
      continue;
    }
    // Advance by `step` weeks at a time
    for (let s = 0; s < step; s++) {
      if (goalSubType === "lose_weight" || goalSubType === "lose_fat_percent") {
        fat  = Math.max(0, fat - weeklyFatLoss);
        wt   = lean + fat;
      } else if (goalSubType === "gain_muscle") {
        lean = lean + leanCeilingWeekly;
        fat  = fat + weeklyFatGain;
        wt   = lean + fat;
      } else {
        // recomp: very slight fat↓ lean↑ at moderate rate
        fat  = Math.max(0, fat - 0.05);
        lean = lean + 0.05;
      }
    }
    const d = new Date(now.getTime() + w * 7 * 24 * 3600 * 1000);
    points.push({ week: w, date: d, weightLb: +wt.toFixed(1), leanMassLb: +lean.toFixed(1), fatMassLb: +fat.toFixed(1) });
  }

  const estimatedArrivalDate = new Date(Date.now() + weeksNeeded * 7 * 24 * 3600 * 1000);

  return {
    points,
    weeksNeeded,
    estimatedArrivalDate,
    weeklyWeightChange: goalSubType === "gain_muscle" ? leanCeilingWeekly : -weeklyFatLoss,
    weeklyLeanChange: leanCeilingWeekly,
    isAchievable,
    warningMsg,
  };
}

// ─── Goal sub-type metadata ────────────────────────────────────────────────────
export const GOAL_SUB_TYPE_META: Record<GoalSubType, { label: string; baseGoalType: string; unit: string; icon: string; amountLabel: string }> = {
  lose_weight:      { label: "Lose Weight",    baseGoalType: "lose_fat",    unit: "lbs to lose",   icon: "drop",     amountLabel: "Pounds to lose" },
  lose_fat_percent: { label: "Lower Body Fat", baseGoalType: "lose_fat",    unit: "% target BF",   icon: "activity", amountLabel: "Target body fat %" },
  gain_muscle:      { label: "Gain Lean Muscle", baseGoalType: "gain_muscle", unit: "lbs to gain",  icon: "bolt",     amountLabel: "Lbs of lean mass to gain" },
  recomp:           { label: "Body Recomp",    baseGoalType: "recomp",      unit: "",              icon: "trend",    amountLabel: "" },
  maintain:         { label: "Maintain",       baseGoalType: "maintain",    unit: "",              icon: "bar",      amountLabel: "" },
};

/**
 * Her goal sub-type: the stored value when it is one of ours, else derived
 * from the calorie goal. `goal_sub_type` is a free text column and any client
 * can write it; an unknown value (e.g. "lean_bulk") crashed Profile on
 * `GOAL_SUB_TYPE_META[x].label` (2026-12-20).
 */
export function goalSubTypeOf(p: { goalSubType?: string | null; goalType?: string | null } | null | undefined): GoalSubType {
  const stored = p?.goalSubType;
  if (stored && stored in GOAL_SUB_TYPE_META) return stored as GoalSubType;
  const t = p?.goalType;
  return t === "lose_fat" ? "lose_weight" : t === "gain_muscle" ? "gain_muscle" : t === "recomp" ? "recomp" : "maintain";
}

