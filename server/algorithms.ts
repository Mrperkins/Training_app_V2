/**
 * VOLT Science Engine — MVP Algorithm Module
 *
 * All functions are pure TypeScript with no side effects and no database calls.
 * Inputs are passed in; the caller is responsible for fetching data and
 * persisting results.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 1. ONE-REP MAX ESTIMATOR — Epley + Brzycki Ensemble
// ─────────────────────────────────────────────────────────────────────────────

export interface OneRMResult {
  estimated1RM: number;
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

  return { estimated1RM, trainingMax, zones };
}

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
}

export interface TDEEResult {
  bmr: number;
  tdee: number;
  trainingDayTDEE: number;
  restDayTDEE: number;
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
  const { weightKg, heightCm, age, sex, activityLevel, sessionDurationMin = 60 } = params;
  const bmr =
    sex === "male"
      ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
      : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  const multiplier = ACTIVITY_MULTIPLIERS[activityLevel] ?? 1.55;
  const tdee = Math.round(bmr * multiplier);
  const trainingBonus = Math.round(sessionDurationMin * KCAL_PER_MIN_RESISTANCE);

  return {
    bmr: Math.round(bmr),
    tdee,
    trainingDayTDEE: tdee + trainingBonus,
    restDayTDEE: Math.round(tdee * 0.9),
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
}

export interface ScoredSwap {
  exerciseId: number;
  name: string;
  stimulusMatchScore: number;
  reasons: string[];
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
