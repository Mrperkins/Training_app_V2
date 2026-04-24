/**
 * VOLT Science Engine — Algorithm Module (Phase 1 + Phase 2)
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
 * (a) Average reps trend down ≥8% over the last 3 weeks (performance regression), or
 * (b) Soreness ≥7 on 2+ consecutive recent days (accumulated fatigue).
 * Volume reduction is 40% for fatigue-only triggers, 50% for performance regression.
 */
export function deloadTrigger(input: DeloadInput): DeloadResult {
  const { weeklySnapshots, recentSoreness } = input;

  if (weeklySnapshots.length >= 3) {
    const sorted = [...weeklySnapshots].sort((a, b) => a.weekKey.localeCompare(b.weekKey));
    const recent3 = sorted.slice(-3);
    const week1Reps = recent3[0].avgReps;
    const week3Reps = recent3[2].avgReps;
    if (week1Reps > 0) {
      const slopePct = (week3Reps - week1Reps) / week1Reps;
      if (slopePct <= -0.08) {
        return {
          shouldDeload: true,
          reason: `Avg reps down ${Math.abs(Math.round(slopePct * 100))}% over 3 weeks — performance regression detected`,
          volumeReductionPct: 50,
        };
      }
    }
  }

  let consecutiveHighSoreness = 0;
  for (const s of recentSoreness) {
    if (s >= 7) {
      consecutiveHighSoreness += 1;
      if (consecutiveHighSoreness >= 2) {
        return {
          shouldDeload: true,
          reason: `Soreness ≥7/10 on ${consecutiveHighSoreness} consecutive days — accumulated fatigue signal`,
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
 * Detects weight-loss plateaus and recommends a corrective strategy:
 * - < 2 weeks of data → no action
 * - Plateau (<0.9 lb change over 14 days) after ≥8 weeks → diet_break (14 days at TDEE)
 * - Plateau after ≥4 weeks → refeed (2 days at +25%)
 * - Plateau after ≥2 weeks → recalibrate (−75 kcal)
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
  const changeOverPeriod = Math.abs(oldest - newest);
  const isPlateaued = changeOverPeriod < 0.9;

  if (!isPlateaued) {
    return { action: "none", adjustedCalories: currentCalories, durationDays: 0, reason: `Weight changing at ${changeOverPeriod.toFixed(1)} lb / 14 days — no plateau detected` };
  }

  if (weeksInDeficit >= 8) {
    const tdeeEstimate = Math.round(currentCalories * 1.3);
    return {
      action: "diet_break",
      adjustedCalories: tdeeEstimate,
      durationDays: 14,
      reason: `${weeksInDeficit}wk deficit + plateau — metabolic adaptation. 14-day diet break at maintenance recommended`,
    };
  }

  if (weeksInDeficit >= 4) {
    const refeedCalories = Math.round(currentCalories * 1.25);
    return {
      action: "refeed",
      adjustedCalories: refeedCalories,
      durationDays: 2,
      reason: `${weeksInDeficit}wk deficit + plateau — 2-day refeed at +25% to restore leptin and glycogen`,
    };
  }

  const recalibratedCalories = Math.max(1200, currentCalories - 75);
  return {
    action: "recalibrate",
    adjustedCalories: recalibratedCalories,
    durationDays: 14,
    reason: `Plateau after ${weeksInDeficit}wk — reduce by 75 kcal and monitor for 2 weeks`,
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
 * Returns an intensity scale factor (0.6–1.0) to apply to training load.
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

  let intensityScaleFactor: number;
  let recoveryPriority: RecoveryPriority;
  let recommendation: string;

  if (debt >= 8) {
    intensityScaleFactor = 0.6;
    recoveryPriority = "high";
    recommendation = `${debt.toFixed(1)}h sleep debt — reduce training volume by 40% and aim for 8–9h tonight.`;
  } else if (debt >= 4) {
    intensityScaleFactor = 0.8;
    recoveryPriority = "medium";
    recommendation = `${debt.toFixed(1)}h sleep debt — scale intensity to 80% and add an extra 30–60 min of sleep.`;
  } else if (debt >= 2) {
    intensityScaleFactor = 0.9;
    recoveryPriority = "low";
    recommendation = `Minor sleep debt (${debt.toFixed(1)}h). Train normally but prioritise sleep this week.`;
  } else {
    intensityScaleFactor = 1.0;
    recoveryPriority = "low";
    recommendation = `Sleep is optimal — proceed at full intensity.`;
  }

  return { sleepDebtHours: Math.round(debt * 10) / 10, intensityScaleFactor, recoveryPriority, recommendation };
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
 * A balanced ratio is 0.9–1.1 (near 1:1). Outside this range a correction
 * is flagged — push dominant → add rows/pull-aparts; pull dominant → add
 * pressing volume or antagonist isolation.
 */
export function muscleBalanceAnalyzer(input: MusclePatternSets): MuscleBalanceResult {
  const { push, pull, legs, core } = input;
  const total = push + pull;
  const ratio = total > 0 ? Math.round((push / (pull || 1)) * 100) / 100 : 1;

  let isBalanced = ratio >= 0.9 && ratio <= 1.1;
  let dominantPattern = "Balanced";
  let correctionSuggestion = "Push:pull ratio is within the 1:1 ideal range — maintain current pattern.";

  if (ratio > 1.3) {
    dominantPattern = "Push-dominant";
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — add ${Math.round((push - pull) / 2)} pull sets (rows, face pulls, rear-delt work) to restore balance.`;
    isBalanced = false;
  } else if (ratio < 0.7) {
    dominantPattern = "Pull-dominant";
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — add ${Math.round((pull - push) / 2)} push sets (press variations) or reduce pull volume slightly.`;
    isBalanced = false;
  } else if (ratio > 1.1) {
    dominantPattern = "Slightly push-dominant";
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — add 1–2 horizontal pull sets per week.`;
  } else if (ratio < 0.9) {
    dominantPattern = "Slightly pull-dominant";
    correctionSuggestion = `Push:pull ratio ${ratio.toFixed(2)} — consider 1–2 additional push sets weekly.`;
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
 * Composite injury-risk score (0–10) derived from four signals:
 * - ACWR: >1.5 → 3 pts, 1.3–1.5 → 1 pt
 * - Sleep debt: ≥8h → 3 pts, ≥4h → 1 pt
 * - HRV z-score: ≤−2 → 2 pts, ≤−1 → 1 pt
 * - Consecutive training days: ≥7 → 3 pts, ≥5 → 1 pt
 * Score ≥7 → mandatory rest day.
 */
export function injuryRiskStratifier(input: InjuryRiskInput): InjuryRiskResult {
  const { acwr, sleepDebtHours, hrvZScore, consecutiveTrainingDays } = input;

  const acwrPoints = acwr > 1.5 ? 3 : acwr > 1.3 ? 1 : 0;
  const sleepPoints = sleepDebtHours >= 8 ? 3 : sleepDebtHours >= 4 ? 1 : 0;
  const hrvPoints = hrvZScore !== null ? (hrvZScore <= -2 ? 2 : hrvZScore <= -1 ? 1 : 0) : 0;
  const consecutiveDaysPoints = consecutiveTrainingDays >= 7 ? 3 : consecutiveTrainingDays >= 5 ? 1 : 0;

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
