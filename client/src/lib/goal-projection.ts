// VOLT Goal-projection engine (pure utility — no side effects).
// Used by GoalSliders.tsx and the dashboard Goals widget.

export type GoalSubType =
  | "lose_weight"
  | "lose_fat_percent"
  | "gain_muscle"
  | "recomp"
  | "maintain";

// Weekly caloric offsets for each aggressiveness level 1-5.
const FAT_LOSS_OFFSETS = [-200, -350, -500, -750, -1000] as const;
const MUSCLE_GAIN_OFFSETS = [100, 200, 300, 400, 500] as const;

// lbs per week expected at each caloric offset (3500 kcal ≈ 1 lb fat).
function weeklyLbsChange(caloricOffset: number): number {
  return caloricOffset / 3500;
}

export interface ProjectionPoint {
  weekLabel: string;
  weight: number;
  bodyFatPct: number | null;
  leanMassLb: number | null;
}

export interface ProjectionInput {
  goalSubType: GoalSubType;
  aggressiveness: number; // 1-5
  currentWeightLb: number;
  targetValue: number;       // lbs OR body-fat % depending on goalSubType
  targetDate: Date | null;
  bodyFatPercent?: number | null;
}

export interface ProjectionResult {
  weeksNeeded: number;
  weeklyChange: number; // lbs / week (negative for loss)
  estimatedArrivalDate: Date | null;
  points: ProjectionPoint[];
  isAchievable: boolean;
  warningMsg: string | null;
}

export function computeProjection(input: ProjectionInput): ProjectionResult {
  const { goalSubType, aggressiveness, currentWeightLb, targetValue, targetDate, bodyFatPercent } = input;
  const lvl = Math.max(1, Math.min(5, aggressiveness)) - 1; // 0-indexed

  let weeklyWeightChange = 0;
  let weeksNeeded = 0;
  let warningMsg: string | null = null;

  if (goalSubType === "lose_weight") {
    const offset = FAT_LOSS_OFFSETS[lvl];
    weeklyWeightChange = weeklyLbsChange(offset);
    const lbsToLose = currentWeightLb - targetValue;
    if (lbsToLose <= 0) {
      return nullProjection(currentWeightLb, bodyFatPercent);
    }
    weeksNeeded = Math.ceil(Math.abs(lbsToLose / weeklyWeightChange));
    if (weeksNeeded > 104) {
      warningMsg = "This timeline exceeds 2 years. Consider adjusting your target.";
      weeksNeeded = 104;
    }

  } else if (goalSubType === "lose_fat_percent") {
    const offset = FAT_LOSS_OFFSETS[lvl];
    weeklyWeightChange = weeklyLbsChange(offset);
    if (!bodyFatPercent || targetValue <= 0) {
      return nullProjection(currentWeightLb, bodyFatPercent);
    }
    const bfDiff = bodyFatPercent - targetValue;
    const lbsToLose = currentWeightLb * (bfDiff / 100);
    if (lbsToLose <= 0) {
      return nullProjection(currentWeightLb, bodyFatPercent);
    }
    weeksNeeded = Math.ceil(Math.abs(lbsToLose / weeklyWeightChange));
    if (weeksNeeded > 104) {
      warningMsg = "This timeline exceeds 2 years. Consider adjusting your target.";
      weeksNeeded = 104;
    }

  } else if (goalSubType === "gain_muscle") {
    const offset = MUSCLE_GAIN_OFFSETS[lvl];
    weeklyWeightChange = weeklyLbsChange(offset);
    const lbsToGain = targetValue - currentWeightLb;
    if (lbsToGain <= 0) {
      return nullProjection(currentWeightLb, bodyFatPercent);
    }
    weeksNeeded = Math.ceil(Math.abs(lbsToGain / weeklyWeightChange));
    if (weeksNeeded > 156) {
      warningMsg = "This timeline exceeds 3 years. Consider adjusting your target.";
      weeksNeeded = 156;
    }

  } else {
    // recomp / maintain — flat line
    weeksNeeded = targetDate
      ? Math.max(4, Math.ceil((targetDate.getTime() - Date.now()) / (7 * 24 * 3600 * 1000)))
      : 12;
    weeklyWeightChange = 0;
  }

  // If there's a deadline, override weeksNeeded and warn if unachievable.
  let isAchievable = true;
  if (targetDate) {
    const weeksUntilDate = Math.max(1, Math.ceil((targetDate.getTime() - Date.now()) / (7 * 24 * 3600 * 1000)));
    if (weeksUntilDate < weeksNeeded) {
      warningMsg = `At this pace you'll need ~${weeksNeeded}w — your date is ${weeksUntilDate}w away. Raise aggressiveness or adjust target.`;
      isAchievable = false;
    }
    weeksNeeded = weeksUntilDate;
  }

  // Cap display at 52 weeks max.
  const displayWeeks = Math.min(weeksNeeded, 52);
  const step = Math.max(1, Math.floor(displayWeeks / 12));
  const points: ProjectionPoint[] = [];
  for (let w = 0; w <= displayWeeks; w += step) {
    const wt = +(currentWeightLb + weeklyWeightChange * w).toFixed(1);
    const bf = bodyFatPercent != null
      ? +Math.max(4, bodyFatPercent - (Math.abs(weeklyWeightChange) * w) / currentWeightLb * 100).toFixed(1)
      : null;
    const lean = (wt != null && bf != null) ? +(wt * (1 - bf / 100)).toFixed(1) : null;
    points.push({ weekLabel: w === 0 ? "Now" : `W${w}`, weight: wt, bodyFatPct: bf, leanMassLb: lean });
  }

  const estimatedArrivalDate = new Date(Date.now() + weeksNeeded * 7 * 24 * 3600 * 1000);

  return { weeksNeeded, weeklyChange: weeklyWeightChange, estimatedArrivalDate, points, isAchievable, warningMsg };
}

function nullProjection(weight: number, bf?: number | null): ProjectionResult {
  return {
    weeksNeeded: 0,
    weeklyChange: 0,
    estimatedArrivalDate: null,
    points: [{ weekLabel: "Now", weight, bodyFatPct: bf ?? null, leanMassLb: null }],
    isAchievable: true,
    warningMsg: null,
  };
}

export const GOAL_SUB_TYPE_META: Record<GoalSubType, { label: string; baseGoalType: string; unit: string; icon: string }> = {
  lose_weight:      { label: "Lose Weight",    baseGoalType: "lose_fat",     unit: "lb",  icon: "drop" },
  lose_fat_percent: { label: "Lower Body Fat", baseGoalType: "lose_fat",     unit: "% BF", icon: "activity" },
  gain_muscle:      { label: "Gain Muscle",    baseGoalType: "gain_muscle",  unit: "lb",  icon: "bolt" },
  recomp:           { label: "Body Recomp",    baseGoalType: "recomp",       unit: "",    icon: "trend" },
  maintain:         { label: "Maintain",       baseGoalType: "maintain",     unit: "",    icon: "bar" },
};

export const AGGRESSIVENESS_LABELS = ["Gradual", "Sustainable", "Moderate", "Challenging", "Aggressive"];
