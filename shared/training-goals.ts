/**
 * shared/training-goals.ts
 *
 * Canonical goal identity (founder decision 2026-12-01: distinct goal
 * pathways on shared infrastructure). One key per goal, one profile per key
 * holding every lever that goal must move, and one normaliser that maps the
 * ~15 legacy goal strings scattered across onboarding, profile, AI prompts
 * and the coach view onto those keys. Downstream engines read the profile;
 * they never branch on raw goal strings.
 *
 * Numbers are evidence-informed coaching DEFAULTS, not clinical rules, and
 * need coach review before commercial activation (DECISION_LOG "Awaiting
 * founder" #3). They are deliberately expressed as ranges so the existing
 * progression and readiness engines keep their authority inside them.
 *
 * Pure and dependency-free: used by server and client alike.
 */

export const TRAINING_GOAL_KEYS = [
  "maximal_strength",
  "hypertrophy",
  "athletic_performance",
  "power",
  "endurance",
  "fat_loss",
  "recomp",
  "general_fitness",
  "healthspan",
  "return_to_activity",
] as const;
export type TrainingGoalKey = (typeof TRAINING_GOAL_KEYS)[number];

type Range = readonly [number, number];

export type Periodization = "linear" | "block" | "undulating" | "conjugate_lite" | "polarized" | "autoregulated";
export type ProgressMetric =
  | "e1rm" | "top_set_load" | "weekly_hard_sets" | "lean_mass" | "body_fat" | "waist" | "body_weight_trend"
  | "jump_height" | "sprint_time" | "bar_velocity" | "vo2max" | "pace" | "resting_hr" | "session_adherence"
  | "pain_free_range" | "function_score" | "step_count";

export interface GoalProfile {
  key: TrainingGoalKey;
  label: string;
  /** One line the athlete sees: what this goal optimises. */
  promise: string;
  training: {
    /** Sessions per week the plan aims for (clamped to the athlete's availability). */
    frequency: Range;
    /** Working reps per set on the main lifts. */
    mainReps: Range;
    /** Working reps per set on accessories. */
    accessoryReps: Range;
    /** Typical intensity on main lifts, % of 1RM. */
    intensityPct: Range;
    /** Proximity to failure on main lifts, reps in reserve. */
    rir: Range;
    /** Rest between main-lift sets, seconds. */
    restSec: Range;
    /** Weekly hard sets per major muscle group. */
    weeklySetsPerMuscle: Range;
    /** Share of session time on conditioning (0–1). */
    conditioningShare: Range;
    /** Movement families to prioritise in exercise selection. */
    selectionBias: string[];
    progression: "load_first" | "reps_then_load" | "volume_then_load" | "velocity" | "duration_then_intensity" | "tolerance_based";
    periodization: Periodization;
    /** Weeks between planned deloads. */
    deloadEveryWeeks: Range;
  };
  recovery: {
    /** What the readiness engine should protect first for this goal. */
    priorities: string[];
  };
  nutrition: {
    /** Energy stance relative to maintenance. */
    energy: "surplus" | "maintenance" | "deficit" | "slight_deficit" | "fuel_for_work";
    /** Protein, g per kg body weight per day. */
    proteinGPerKg: Range;
    /** Carbohydrate emphasis around training. */
    carbEmphasis: "low" | "moderate" | "high";
  };
  /** Baseline and re-test assessments. */
  assessments: string[];
  /** What Progress leads with for this goal. */
  progressMetrics: ProgressMetric[];
}

export const GOAL_PROFILES: Record<TrainingGoalKey, GoalProfile> = {
  maximal_strength: {
    key: "maximal_strength", label: "Maximal strength", promise: "Lift heavier on the lifts that matter.",
    training: {
      frequency: [3, 5], mainReps: [1, 6], accessoryReps: [6, 12], intensityPct: [75, 92], rir: [1, 3],
      restSec: [180, 300], weeklySetsPerMuscle: [8, 14], conditioningShare: [0, 0.1],
      selectionBias: ["squat", "hinge", "h_push", "v_push", "h_pull"], progression: "load_first",
      periodization: "block", deloadEveryWeeks: [4, 6],
    },
    recovery: { priorities: ["sleep", "neural_fatigue", "joint_load"] },
    nutrition: { energy: "maintenance", proteinGPerKg: [1.6, 2.2], carbEmphasis: "moderate" },
    assessments: ["e1rm_main_lifts", "bodyweight"],
    progressMetrics: ["e1rm", "top_set_load", "session_adherence"],
  },
  hypertrophy: {
    key: "hypertrophy", label: "Hypertrophy", promise: "Build muscle with productive, recoverable volume.",
    training: {
      frequency: [3, 6], mainReps: [6, 12], accessoryReps: [8, 20], intensityPct: [60, 80], rir: [0, 3],
      restSec: [90, 180], weeklySetsPerMuscle: [10, 20], conditioningShare: [0, 0.1],
      selectionBias: ["h_push", "v_pull", "squat", "hinge", "isolation"], progression: "reps_then_load",
      periodization: "undulating", deloadEveryWeeks: [5, 8],
    },
    recovery: { priorities: ["sleep", "local_soreness", "energy_intake"] },
    nutrition: { energy: "surplus", proteinGPerKg: [1.6, 2.2], carbEmphasis: "moderate" },
    assessments: ["girths", "bodyweight", "body_composition"],
    progressMetrics: ["weekly_hard_sets", "lean_mass", "e1rm"],
  },
  athletic_performance: {
    key: "athletic_performance", label: "Athletic performance", promise: "Move faster, jump higher, last longer in your sport.",
    training: {
      frequency: [3, 5], mainReps: [3, 6], accessoryReps: [6, 10], intensityPct: [70, 88], rir: [2, 3],
      restSec: [120, 240], weeklySetsPerMuscle: [8, 14], conditioningShare: [0.15, 0.35],
      selectionBias: ["plyometric", "squat", "hinge", "lunge", "carry", "rotation"], progression: "load_first",
      periodization: "block", deloadEveryWeeks: [3, 5],
    },
    recovery: { priorities: ["sleep", "acwr", "tissue_load"] },
    nutrition: { energy: "fuel_for_work", proteinGPerKg: [1.6, 2.0], carbEmphasis: "high" },
    assessments: ["countermovement_jump", "sprint_10m", "e1rm_main_lifts", "aerobic_test"],
    progressMetrics: ["jump_height", "sprint_time", "e1rm"],
  },
  power: {
    key: "power", label: "Power", promise: "Produce force fast.",
    training: {
      frequency: [2, 4], mainReps: [1, 5], accessoryReps: [5, 8], intensityPct: [30, 85], rir: [3, 5],
      restSec: [150, 300], weeklySetsPerMuscle: [6, 12], conditioningShare: [0, 0.1],
      selectionBias: ["plyometric", "olympic", "ballistic", "squat", "hinge"], progression: "velocity",
      periodization: "block", deloadEveryWeeks: [3, 5],
    },
    recovery: { priorities: ["neural_fatigue", "sleep"] },
    nutrition: { energy: "maintenance", proteinGPerKg: [1.6, 2.0], carbEmphasis: "moderate" },
    assessments: ["countermovement_jump", "bar_velocity"],
    progressMetrics: ["jump_height", "bar_velocity", "e1rm"],
  },
  endurance: {
    key: "endurance", label: "Endurance", promise: "Go further and faster with a stronger engine.",
    training: {
      frequency: [3, 6], mainReps: [8, 15], accessoryReps: [12, 20], intensityPct: [50, 75], rir: [2, 4],
      restSec: [60, 120], weeklySetsPerMuscle: [4, 10], conditioningShare: [0.6, 0.85],
      selectionBias: ["single_leg", "hinge", "core", "calf"], progression: "duration_then_intensity",
      periodization: "polarized", deloadEveryWeeks: [3, 4],
    },
    recovery: { priorities: ["acwr", "sleep", "energy_intake", "hrv"] },
    nutrition: { energy: "fuel_for_work", proteinGPerKg: [1.4, 1.8], carbEmphasis: "high" },
    assessments: ["aerobic_test", "resting_hr"],
    progressMetrics: ["pace", "vo2max", "resting_hr"],
  },
  fat_loss: {
    key: "fat_loss", label: "Body-fat reduction", promise: "Lose fat and keep the muscle you have.",
    training: {
      frequency: [3, 5], mainReps: [5, 12], accessoryReps: [10, 15], intensityPct: [65, 82], rir: [1, 3],
      restSec: [60, 150], weeklySetsPerMuscle: [8, 14], conditioningShare: [0.15, 0.35],
      selectionBias: ["squat", "hinge", "h_push", "h_pull", "carry"], progression: "reps_then_load",
      periodization: "linear", deloadEveryWeeks: [5, 7],
    },
    recovery: { priorities: ["sleep", "energy_availability", "hunger"] },
    nutrition: { energy: "deficit", proteinGPerKg: [1.8, 2.4], carbEmphasis: "moderate" },
    assessments: ["bodyweight", "waist", "body_composition"],
    progressMetrics: ["body_weight_trend", "waist", "body_fat"],
  },
  recomp: {
    key: "recomp", label: "Recomposition", promise: "Build muscle and lose fat at a steady weight.",
    training: {
      frequency: [3, 5], mainReps: [5, 12], accessoryReps: [8, 15], intensityPct: [65, 82], rir: [1, 3],
      restSec: [90, 180], weeklySetsPerMuscle: [10, 16], conditioningShare: [0.05, 0.2],
      selectionBias: ["squat", "hinge", "h_push", "v_pull"], progression: "reps_then_load",
      periodization: "undulating", deloadEveryWeeks: [5, 7],
    },
    recovery: { priorities: ["sleep", "energy_availability"] },
    nutrition: { energy: "slight_deficit", proteinGPerKg: [1.8, 2.4], carbEmphasis: "moderate" },
    assessments: ["body_composition", "waist", "e1rm_main_lifts"],
    progressMetrics: ["lean_mass", "body_fat", "e1rm"],
  },
  general_fitness: {
    key: "general_fitness", label: "General fitness", promise: "Stronger, fitter, more consistent.",
    training: {
      frequency: [2, 4], mainReps: [6, 12], accessoryReps: [10, 15], intensityPct: [60, 78], rir: [2, 4],
      restSec: [60, 150], weeklySetsPerMuscle: [6, 12], conditioningShare: [0.2, 0.4],
      selectionBias: ["squat", "hinge", "h_push", "h_pull", "carry", "core"], progression: "reps_then_load",
      periodization: "linear", deloadEveryWeeks: [6, 8],
    },
    recovery: { priorities: ["sleep", "consistency"] },
    nutrition: { energy: "maintenance", proteinGPerKg: [1.2, 1.8], carbEmphasis: "moderate" },
    assessments: ["bodyweight", "pushups", "aerobic_test"],
    progressMetrics: ["session_adherence", "e1rm", "resting_hr"],
  },
  healthspan: {
    key: "healthspan", label: "Healthspan", promise: "Strength, fitness and mobility that last decades.",
    training: {
      frequency: [3, 5], mainReps: [6, 12], accessoryReps: [10, 15], intensityPct: [60, 80], rir: [2, 4],
      restSec: [90, 180], weeklySetsPerMuscle: [6, 12], conditioningShare: [0.3, 0.5],
      selectionBias: ["hinge", "squat", "carry", "single_leg", "balance", "v_pull"], progression: "reps_then_load",
      periodization: "polarized", deloadEveryWeeks: [6, 8],
    },
    recovery: { priorities: ["sleep", "joint_load", "hrv"] },
    nutrition: { energy: "maintenance", proteinGPerKg: [1.2, 1.6], carbEmphasis: "moderate" },
    assessments: ["grip", "aerobic_test", "single_leg_balance", "sit_to_stand"],
    progressMetrics: ["vo2max", "e1rm", "resting_hr"],
  },
  return_to_activity: {
    key: "return_to_activity", label: "Return to activity", promise: "Rebuild capacity safely after time off or injury.",
    training: {
      frequency: [2, 4], mainReps: [8, 15], accessoryReps: [10, 20], intensityPct: [40, 65], rir: [3, 5],
      restSec: [60, 120], weeklySetsPerMuscle: [4, 10], conditioningShare: [0.1, 0.3],
      selectionBias: ["isometric", "tempo", "single_leg", "core"], progression: "tolerance_based",
      periodization: "autoregulated", deloadEveryWeeks: [3, 4],
    },
    // Pain triage and clinical red flags stay authoritative over this profile.
    recovery: { priorities: ["pain_response", "tissue_load", "sleep"] },
    nutrition: { energy: "maintenance", proteinGPerKg: [1.6, 2.0], carbEmphasis: "moderate" },
    assessments: ["pain_free_range", "function_score"],
    progressMetrics: ["pain_free_range", "function_score", "session_adherence"],
  },
};

/**
 * Map any legacy goal string (onboarding goalType, AI-programme goal, coach
 * labels) and/or pathway to a canonical goal key. Pathway wins for the
 * clinical/life-stage pathways; otherwise the explicit goal string wins, so
 * "Get stronger" is maximal strength — not hypertrophy relabelled.
 */
export function normalizeGoal(goal: string | null | undefined, pathway?: string | null): TrainingGoalKey {
  const p = (pathway ?? "").trim();
  if (p === "rehab" || p === "postpartum" || p === "intrapartum") return "return_to_activity";
  if (p === "healthspan") return "healthspan";

  const g = (goal ?? "").toLowerCase().replace(/[\s-]+/g, "_").trim();
  if ((TRAINING_GOAL_KEYS as readonly string[]).includes(g)) return g as TrainingGoalKey;
  const table: Array<[RegExp, TrainingGoalKey]> = [
    [/^(get_)?strong(er)?$|^strength$|^max(imal)?_?strength$|powerlift/, "maximal_strength"],
    [/^(gain_)?muscle(_gain)?$|^build_muscle$|^hypertrophy$|^bulk$|^size$/, "hypertrophy"],
    [/athlet|sport|perform/, "athletic_performance"],
    [/^power$|explosive|jump/, "power"],
    [/endurance|cardio|run|marathon|triathlon|cycl/, "endurance"],
    [/^(lose_)?(fat|weight)(_loss)?$|^lose_(fat|weight)$|^cut$|^lean(_out)?$/, "fat_loss"],
    [/recomp/, "recomp"],
    [/longevity|healthspan|age_well/, "healthspan"],
    [/rehab|return|injur|recover_from/, "return_to_activity"],
    [/general|fitness|maintain|tone|health(y)?$/, "general_fitness"],
  ];
  for (const [re, key] of table) if (re.test(g)) return key;

  // No usable goal string: fall back to the non-clinical pathway's intent.
  if (p === "fatLoss" || p === "wedding") return "fat_loss";
  if (p === "hypertrophy") return "hypertrophy";
  if (p === "recomp") return "recomp";
  return "general_fitness";
}

/** Pathways whose clinical / life-stage constraints outrank any stored goal. */
const CLINICAL_PATHWAYS = new Set(["rehab", "postpartum", "intrapartum"]);

export function isClinicalPathway(pathway: string | null | undefined): boolean {
  return !!pathway && CLINICAL_PATHWAYS.has(pathway);
}

/**
 * Goals an athlete can pick for herself (Profile goal picker). Return to
 * activity is not one of them: it is what a clinical pathway (rehab,
 * postpartum, intrapartum) sets while it lasts, after that pathway's intake.
 */
export const PICKABLE_TRAINING_GOALS: readonly TrainingGoalKey[] = TRAINING_GOAL_KEYS.filter(k => k !== "return_to_activity");

/**
 * The athlete's goal: the stored canonical key, else derived from legacy
 * fields. A clinical pathway always wins (as in normalizeGoal): changing
 * pathway keeps the stored goal, so an athlete whose goal was "power" and
 * who moved to postpartum or rehab must still read as return to activity —
 * otherwise a goal-driven session hands her jumps and 3–5 rep barbell work
 * (cold review, 2026-12-15).
 */
export function goalOfProfile(p: { trainingGoal?: string | null; goalType?: string | null; pathway?: string | null } | null | undefined): TrainingGoalKey {
  if (p?.pathway && CLINICAL_PATHWAYS.has(p.pathway)) return "return_to_activity";
  const stored = p?.trainingGoal;
  if (stored && (TRAINING_GOAL_KEYS as readonly string[]).includes(stored)) return stored as TrainingGoalKey;
  return normalizeGoal(p?.goalType, p?.pathway);
}

/**
 * Goals each legacy field can stand for. The calorie bucket (goalType) and
 * the pathway are coarser than the canonical goal: onboarding stores "Get
 * stronger" and "Athletic performance" as goalType gain_muscle with pathway
 * hypertrophy. A write that re-sends one of these coarse values must not
 * overwrite a goal it can stand for.
 */
const GOAL_TYPE_ADMITS: Record<string, readonly TrainingGoalKey[]> = {
  gain_muscle: ["hypertrophy", "maximal_strength", "athletic_performance", "power"],
  lose_fat: ["fat_loss"],
  recomp: ["recomp", "return_to_activity"],
  maintain: ["general_fitness", "healthspan", "endurance", "return_to_activity"],
};
const PATHWAY_ADMITS: Record<string, readonly TrainingGoalKey[]> = {
  hypertrophy: ["hypertrophy", "maximal_strength", "athletic_performance", "power"],
  fatLoss: ["fat_loss"],
  wedding: ["fat_loss"],
  recomp: ["recomp"],
  healthspan: ["healthspan"],
};

export interface GoalWrite {
  trainingGoal?: string | null;
  goalType?: string | null;
  pathway?: string | null;
}

/**
 * The canonical goal a profile write leaves her with, or `undefined` to
 * leave the stored goal alone. Goal identity follows the latest *change*:
 *
 * 1. A trainingGoal that differs from the stored one is a new choice.
 * 2. Otherwise a goalType or pathway that differs from the stored value
 *    moves the goal — unless the stored goal is one the new value can stand
 *    for. A trainingGoal echoed back unchanged doesn't block this: the
 *    Profile goal sheet re-sends the whole profile, so changing "Build
 *    muscle" to "Lose fat" there kept her goal as hypertrophy.
 * 3. A move into a clinical pathway keeps the stored goal; `goalOfProfile`
 *    reads her as return to activity while the pathway lasts, and her own
 *    goal is still there when she leaves it.
 * 4. Re-sending the same goalType/pathway never changes the goal: the
 *    Profile macro recalculation sends goalType gain_muscle, which turned a
 *    stored maximal-strength goal into hypertrophy.
 */
export function resolveGoalWrite(
  existing: GoalWrite | null | undefined,
  write: GoalWrite,
): TrainingGoalKey | null | undefined {
  const stored = existing?.trainingGoal && (TRAINING_GOAL_KEYS as readonly string[]).includes(existing.trainingGoal)
    ? existing.trainingGoal as TrainingGoalKey
    : null;
  if (write.trainingGoal !== undefined && write.trainingGoal !== (existing?.trainingGoal ?? null)) {
    if (write.trainingGoal === null) return null;
    return (TRAINING_GOAL_KEYS as readonly string[]).includes(write.trainingGoal) ? write.trainingGoal as TrainingGoalKey : undefined;
  }
  const goalTypeChanged = write.goalType !== undefined && write.goalType !== (existing?.goalType ?? null);
  const pathwayChanged = write.pathway !== undefined && write.pathway !== (existing?.pathway ?? null);
  if (!goalTypeChanged && !pathwayChanged) return undefined;

  const goalType = write.goalType !== undefined ? write.goalType : existing?.goalType ?? null;
  const pathway = write.pathway !== undefined ? write.pathway : existing?.pathway ?? null;
  if (pathwayChanged && !goalTypeChanged) {
    if (pathway && CLINICAL_PATHWAYS.has(pathway)) return undefined;
    if (stored && (!pathway || !PATHWAY_ADMITS[pathway] || PATHWAY_ADMITS[pathway].includes(stored))) return undefined;
    return pathway && PATHWAY_ADMITS[pathway] ? normalizeGoal(null, pathway) : normalizeGoal(goalType, pathway);
  }
  if (pathway && CLINICAL_PATHWAYS.has(pathway)) return stored ? undefined : normalizeGoal(goalType, pathway);
  const admitsStored = (field: Record<string, readonly TrainingGoalKey[]>, v: string | null) =>
    !!stored && (!v || !field[v] || field[v].includes(stored));
  if (admitsStored(GOAL_TYPE_ADMITS, goalType) && admitsStored(PATHWAY_ADMITS, pathway)) return undefined;
  return normalizeGoal(goalType, pathway);
}

/** Onboarding goal ids → canonical keys (the onboarding picker is the richest source). */
export const ONBOARDING_GOAL_TO_TRAINING_GOAL: Record<string, TrainingGoalKey> = {
  lose_fat: "fat_loss", gain_muscle: "hypertrophy", recomp: "recomp", maintain: "general_fitness",
  strength: "maximal_strength", performance: "athletic_performance", wedding: "fat_loss",
  postpartum: "return_to_activity", prenatal: "return_to_activity", rehab: "return_to_activity",
  longevity: "healthspan",
};

export interface GoalPlanInput {
  primary: TrainingGoalKey;
  secondary?: TrainingGoalKey | null;
  /** Training days the athlete can actually give. */
  daysAvailable: number;
  /**
   * Her calorie goal as she sees it ("Lose fat"), when known. Nutrition sets
   * calories from it, never from her training goals, so an energy trade-off
   * names it (Session A, 2026-12-25).
   */
  calorieGoal?: string | null;
}

export interface GoalPlan {
  primary: TrainingGoalKey;
  secondary: TrainingGoalKey | null;
  sessionsPerWeek: number;
  /** Weekly hard sets per muscle the plan targets for the primary goal. */
  weeklySetsPerMuscle: number;
  /** Share of weekly time given to conditioning. */
  conditioningShare: number;
  /** How the secondary goal is kept alive (if any). */
  secondaryDose: "none" | "maintenance" | "concurrent";
  nutritionEnergy: GoalProfile["nutrition"]["energy"];
  /** Trade-offs to explain to the athlete. */
  tradeoffs: string[];
}

const ENERGY_CONFLICT = new Set(["surplus|deficit", "deficit|surplus"]);

function calorieTradeoff(primaryLabel: string, secondaryLabel: string, calorieGoal?: string | null): string {
  const cg = calorieGoal?.trim();
  return `Eating for ${primaryLabel.toLowerCase()} and ${secondaryLabel.toLowerCase()} pull in opposite directions. `
    + `Your calories follow your calorie goal${cg ? ` (${cg.toLowerCase()})` : ""}, not your training goals.`;
}
const INTERFERENCE: Partial<Record<TrainingGoalKey, TrainingGoalKey[]>> = {
  maximal_strength: ["endurance"],
  power: ["endurance"],
  hypertrophy: ["endurance", "fat_loss"],
  endurance: ["maximal_strength", "power", "hypertrophy"],
};

/**
 * Resolve a primary + secondary goal into one weekly plan. The primary goal
 * owns the plan; the secondary gets a minimum effective dose. Conflicts
 * (energy direction, concurrent-training interference, too few days) are
 * resolved toward the primary and surfaced as plain-language trade-offs.
 */
export function planForGoals({ primary, secondary, daysAvailable, calorieGoal }: GoalPlanInput): GoalPlan {
  const P = GOAL_PROFILES[primary];
  const S = secondary && secondary !== primary ? GOAL_PROFILES[secondary] : null;
  const days = Math.max(1, Math.min(7, Math.round(daysAvailable)));
  const [fLo, fHi] = P.training.frequency;
  const sessionsPerWeek = Math.max(Math.min(days, fHi), Math.min(fLo, days));
  const tradeoffs: string[] = [];
  if (days < fLo) tradeoffs.push(`${P.label} usually needs ${fLo}+ sessions a week; with ${days}, progress will be slower and each session does more.`);

  const midSets = Math.round((P.training.weeklySetsPerMuscle[0] + P.training.weeklySetsPerMuscle[1]) / 2);
  let weeklySets = days < fLo ? P.training.weeklySetsPerMuscle[0] : midSets;
  let conditioningShare = (P.training.conditioningShare[0] + P.training.conditioningShare[1]) / 2;
  let secondaryDose: GoalPlan["secondaryDose"] = "none";
  let nutritionEnergy = P.nutrition.energy;

  if (S) {
    const interferes = INTERFERENCE[primary]?.includes(S.key) || INTERFERENCE[S.key]?.includes(primary);
    const roomForBoth = days >= fLo + 1;
    secondaryDose = interferes || !roomForBoth ? "maintenance" : "concurrent";
    if (secondaryDose === "maintenance") {
      tradeoffs.push(interferes
        ? `${S.label} is held at a maintenance dose so it doesn't blunt ${P.label.toLowerCase()} (concurrent-training interference).`
        : `Not enough days to push both; ${S.label.toLowerCase()} gets a minimum dose this phase and can lead the next one.`);
    }
    // Conditioning moves toward the secondary's need, more when concurrent.
    const sMid = (S.training.conditioningShare[0] + S.training.conditioningShare[1]) / 2;
    const w = secondaryDose === "concurrent" ? 0.4 : 0.2;
    conditioningShare = conditioningShare * (1 - w) + sMid * w;
    if (secondaryDose === "concurrent") weeklySets = Math.max(P.training.weeklySetsPerMuscle[0], weeklySets - 2);
    if (ENERGY_CONFLICT.has(`${P.nutrition.energy}|${S.nutrition.energy}`)) {
      // Calories come from her calorie goal (`goalType` → recommendedCalories),
      // which no training goal changes. This said "calories follow
      // hypertrophy this phase", which was false for an athlete whose calorie
      // goal is fat loss, and the AI builder told her so (2026-12-25).
      tradeoffs.push(calorieTradeoff(P.label, S.label, calorieGoal));
    }
  }
  return {
    primary, secondary: S ? S.key : null, sessionsPerWeek, weeklySetsPerMuscle: weeklySets,
    conditioningShare: Math.round(conditioningShare * 100) / 100, secondaryDose, nutritionEnergy, tradeoffs,
  };
}

// ── How AI surfaces name her goal (P3, 2026-12-20) ─────────────────────
//
// Every AI prompt and coach-facing summary names the same goal the plan is
// built around (goalOfProfile), not the pathway tag or the calorie bucket.
// Before this, the Recovery Coach read the pathway ("Training goal:
// Hypertrophy" for a strength athlete, "FatLoss", and "Hypertrophy" for an
// athlete with no pathway), and the coach report, Nutritionist, workout chat
// and coach briefing read goalType ("gain muscle" for a powerlifter).

const CLINICAL_PATHWAY_NAMES: Record<string, string> = {
  rehab: "rehab",
  postpartum: "postpartum",
  intrapartum: "prenatal",
};

type GoalFields = { trainingGoal?: string | null; secondaryGoal?: string | null; goalType?: string | null; pathway?: string | null };

/** Short label of her training goal for summaries ("Maximal strength"); "not set" with no profile. */
export function goalLabelOf(p: GoalFields | null | undefined): string {
  return p ? GOAL_PROFILES[goalOfProfile(p)].label : "not set";
}

/**
 * One line naming her training goal for an AI prompt: the canonical goal,
 * the secondary goal when one is stored, and — on a clinical pathway — that
 * the pathway set it and its limits come first.
 */
export function goalForAI(p: GoalFields | null | undefined): string {
  if (!p) return "not set";
  const goal = goalOfProfile(p);
  const label = GOAL_PROFILES[goal].label;
  if (isClinicalPathway(p.pathway)) {
    return `${label} (set by the ${CLINICAL_PATHWAY_NAMES[p.pathway!]} pathway; that pathway's limits come before any training goal)`;
  }
  // The secondary goal in force (secondaryGoalOf), so every AI prompt agrees
  // with Profile, coaching memory and her coach's view: none on top of
  // return to activity (Session B, 2026-12-24).
  const sec = secondaryGoalOf(p);
  return sec ? `${label}; secondary: ${GOAL_PROFILES[sec].label.toLowerCase()}` : label;
}

const RECOVERY_PRIORITY_LABELS: Record<string, string> = {
  sleep: "sleep",
  neural_fatigue: "neural fatigue",
  joint_load: "joint load",
  local_soreness: "local muscle soreness",
  energy_intake: "eating enough to recover",
  acwr: "sudden jumps in training load",
  tissue_load: "tissue load",
  hrv: "HRV trend",
  energy_availability: "energy availability",
  hunger: "hunger",
  consistency: "consistency",
  pain_response: "how pain responds to training",
};

/** What recovery should protect first for her goal, in plain words ("sleep, neural fatigue, joint load"). */
export function recoveryPrioritiesForAI(p: GoalFields | null | undefined): string | null {
  if (!p) return null;
  const pr = GOAL_PROFILES[goalOfProfile(p)].recovery.priorities;
  return pr.map(k => RECOVERY_PRIORITY_LABELS[k] ?? k.replace(/_/g, " ")).join(", ");
}

// ── Secondary goal (P3, 2026-12-24) ────────────────────────────────────
//
// `secondary_goal` has been stored since 2026-12-01 and read by the AI
// builder (`planForGoals`), every AI coach (`goalForAI`), coaching memory and
// the coach's client view, but nothing in the app let her set it.

const isGoalKey = (v: unknown): v is TrainingGoalKey =>
  typeof v === "string" && (TRAINING_GOAL_KEYS as readonly string[]).includes(v);

/** Goals she can add as a secondary goal: anything pickable except her main goal. */
export function secondaryGoalOptions(primary: TrainingGoalKey): TrainingGoalKey[] {
  return PICKABLE_TRAINING_GOALS.filter(k => k !== primary);
}

/**
 * The secondary goal that is in force: none on a clinical pathway (its limits
 * come first), none when it is her main goal, none for an unknown value.
 */
export function secondaryGoalOf(p: GoalFields | null | undefined): TrainingGoalKey | null {
  if (!p || isClinicalPathway(p.pathway)) return null;
  const sec = p.secondaryGoal;
  if (!isGoalKey(sec) || sec === "return_to_activity") return null;
  const primary = goalOfProfile(p);
  // Return to activity is tolerance-led: nothing is added on top of it.
  if (primary === "return_to_activity") return null;
  return sec === primary ? null : sec;
}

/**
 * What a profile write leaves in `secondary_goal`: `undefined` = unchanged.
 * A secondary equal to the main goal the write leaves her with is cleared,
 * whether it was sent now or stored before (moving her main goal to her
 * secondary goal used to leave both the same).
 */
export function secondaryGoalWrite(
  existing: { trainingGoal?: string | null; secondaryGoal?: string | null } | null | undefined,
  write: { trainingGoal?: string | null; secondaryGoal?: string | null },
): TrainingGoalKey | null | undefined {
  const primary = write.trainingGoal !== undefined ? write.trainingGoal : existing?.trainingGoal ?? null;
  if (write.secondaryGoal !== undefined) {
    if (write.secondaryGoal === null || write.secondaryGoal === "return_to_activity") return null;
    if (!isGoalKey(write.secondaryGoal)) return undefined;
    return write.secondaryGoal === primary ? null : write.secondaryGoal;
  }
  const stored = existing?.secondaryGoal ?? null;
  return stored && primary && stored === primary ? null : undefined;
}

/**
 * The calorie trade-off of adding this secondary goal, or null when eating
 * for both goals points the same way. Taken from `planForGoals`, so Profile
 * and the AI builder say the same thing (Session A, 2026-12-25).
 */
export function secondaryGoalCalorieNote(primary: TrainingGoalKey, secondary: TrainingGoalKey, calorieGoal?: string | null): string | null {
  if (primary === secondary) return null;
  const P = GOAL_PROFILES[primary].nutrition.energy;
  const S = GOAL_PROFILES[secondary].nutrition.energy;
  return ENERGY_CONFLICT.has(`${P}|${S}`) ? calorieTradeoff(GOAL_PROFILES[primary].label, GOAL_PROFILES[secondary].label, calorieGoal) : null;
}

/** One plain sentence on how her plan treats the secondary goal (for Profile). */
export function secondaryGoalSummary(primary: TrainingGoalKey, secondary: TrainingGoalKey, daysAvailable: number): string {
  const plan = planForGoals({ primary, secondary, daysAvailable });
  const S = GOAL_PROFILES[secondary].label.toLowerCase();
  const P = GOAL_PROFILES[primary].label.toLowerCase();
  return plan.secondaryDose === "concurrent"
    ? `Trained alongside ${P}, which gets a little less volume.`
    : `Kept at a maintenance dose; ${P} leads${plan.tradeoffs.some(t => t.includes("interference")) ? ` (${S} work can blunt it)` : ""}.`;
}

/**
 * Onboarding's secondary-goal step (P3, Session A 2026-12-26). The main goal
 * she picked in onboarding, as a canonical key, when it can take a secondary
 * goal; null when it can't: a clinical pathway (rehab, postpartum, prenatal)
 * is return to activity, which is tolerance-led, and an unknown or unpicked
 * goal has no main goal yet. The same rule `secondaryGoalOf` applies.
 */
export function onboardingSecondaryPrimary(onboardingGoal: string | null | undefined, pathway: string | null | undefined): TrainingGoalKey | null {
  if (!onboardingGoal || isClinicalPathway(pathway)) return null;
  const primary = ONBOARDING_GOAL_TO_TRAINING_GOAL[onboardingGoal];
  if (!primary || primary === "return_to_activity") return null;
  return primary;
}

/**
 * What onboarding posts as `secondaryGoal`: `undefined` = leave it out (the
 * step wasn't offered, so a stored value is left alone, as Profile does on a
 * clinical pathway), `null` = she chose none, else her pick. A pick that is
 * no longer an option (she went back and made it her main goal, say) is none.
 */
export function onboardingSecondaryGoalWrite(onboardingGoal: string | null | undefined, pathway: string | null | undefined, picked: string | null | undefined): TrainingGoalKey | null | undefined {
  const primary = onboardingSecondaryPrimary(onboardingGoal, pathway);
  if (!primary) return undefined;
  if (!picked || !isGoalKey(picked)) return null;
  return secondaryGoalOptions(primary).includes(picked) ? picked : null;
}
