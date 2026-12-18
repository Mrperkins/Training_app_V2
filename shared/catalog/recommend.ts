/**
 * shared/catalog/recommend.ts
 *
 * Picks the program template to recommend after onboarding (and again
 * whenever her goal, kit or schedule changes). A plan the athlete can't run
 * with their equipment is worse than no plan, so equipment fit is a hard
 * filter (when any template fits); her goal, schedule and experience rank
 * what's left.
 *
 * The goal is the canonical training goal (`shared/training-goals.ts`), not
 * the calorie bucket: "Get stronger" and "Athletic performance" are both
 * stored as goalType gain_muscle, so ranking by goalType handed a strength
 * athlete a hypertrophy split and an athlete a bodybuilding plan.
 */
import { PROGRAM_META } from "./programs";
import { hasEquipment, tokensFromLabels } from "../equipment";
import { goalOfProfile, normalizeGoal, type TrainingGoalKey } from "../training-goals";

export interface RecommendableProgram {
  id: number;
  name: string;
  type: string;
  pathway: string | null;
  daysPerWeek: number;
}

export interface RecommendInput {
  /** Canonical goal (user_profiles.training_goal). Wins over goalType; a clinical pathway wins over both. */
  trainingGoal?: string | null;
  /** Legacy calorie bucket (lose_fat | gain_muscle | recomp | maintain), used when no canonical goal is known. */
  goalType?: string | null;
  pathway?: string | null;
  daysPerWeek?: number | null;
  equipment?: readonly string[] | null; // onboarding labels or tokens
  experience?: string | null;       // beginner | intermediate | advanced
}

/**
 * Templates that serve each goal, best first. Return to activity has none:
 * every catalog template is written for healthy trainees, and her plan has
 * to be set by tolerance and her pathway's limits, so Aithos recommends no
 * template rather than a barbell split (a rehab athlete was offered
 * Fundamentals Full Body with one-tap start).
 */
export const GOAL_TEMPLATES: Record<TrainingGoalKey, readonly string[]> = {
  maximal_strength: ["powerbuilding", "fundamentals_upper_lower", "express", "fundamentals_fullbody", "athletic", "home_dumbbell", "kettlebell"],
  hypertrophy: ["home_dumbbell", "fundamentals_upper_lower", "ppl", "powerbuilding", "glute_focus", "fundamentals_bodypart"],
  athletic_performance: ["athletic", "powerbuilding", "kettlebell", "fundamentals_upper_lower", "bodyweight"],
  power: ["athletic", "kettlebell", "powerbuilding", "bodyweight"],
  endurance: ["metcon", "kettlebell", "bodyweight", "fundamentals_fullbody", "express"],
  // Task #274 — fat loss keeps a resistance-first bias (lean-mass retention).
  fat_loss: ["fundamentals_fullbody", "home_dumbbell", "metcon", "fundamentals_upper_lower", "kettlebell", "bodyweight"],
  recomp: ["fundamentals_upper_lower", "home_dumbbell", "express", "fundamentals_fullbody", "powerbuilding"],
  general_fitness: ["fundamentals_fullbody", "express", "home_dumbbell", "bodyweight", "kettlebell"],
  healthspan: ["fundamentals_fullbody", "kettlebell", "express", "home_dumbbell", "bodyweight", "metcon"],
  return_to_activity: [],
};

/** The goal a recommendation is made for (same precedence as everywhere else: clinical pathway, stored goal, legacy fields). */
export function recommendationGoal(input: Pick<RecommendInput, "trainingGoal" | "goalType" | "pathway">): TrainingGoalKey {
  return goalOfProfile({ trainingGoal: input.trainingGoal ?? null, goalType: input.goalType ?? null, pathway: input.pathway ?? null });
}

/** Recommendation inputs from a stored (or about-to-be-stored) profile. */
export function recommendInputOf(p: {
  trainingGoal?: string | null; goalType?: string | null; pathway?: string | null;
  daysPerWeek?: number | null; equipment?: readonly string[] | null; trainingExperience?: string | null;
}): RecommendInput {
  return {
    trainingGoal: p.trainingGoal ?? null, goalType: p.goalType ?? null, pathway: p.pathway ?? null,
    daysPerWeek: p.daysPerWeek ?? null, equipment: p.equipment ?? null, experience: p.trainingExperience ?? null,
  };
}

export function recommendProgram<P extends RecommendableProgram>(programs: readonly P[], input: RecommendInput): P | null {
  if (!programs.length) return null;
  const goal = recommendationGoal(input);
  const preferred = GOAL_TEMPLATES[goal];
  if (!preferred.length) return null;
  const kit = new Set<string>(tokensFromLabels(input.equipment ?? []));
  const hasKitInfo = (input.equipment?.length ?? 0) > 0;
  // A template tagged with her pathway only earns the pathway bonus when
  // that pathway means her goal: "hypertrophy" is also the pathway stored
  // for strength and performance athletes.
  const pathwayMatchesGoal = !!input.pathway && normalizeGoal(null, input.pathway) === goal;

  const fits = (p: P) => {
    const meta = PROGRAM_META[p.type];
    if (!meta || !hasKitInfo) return true; // custom/imported programs and unknown kits aren't filtered
    return hasEquipment(kit, meta.needs);
  };
  const pool = programs.some(fits) ? programs.filter(fits) : [...programs];

  const score = (p: P) => {
    let s = 0;
    const rank = preferred.indexOf(p.type);
    if (rank >= 0) s += 20 - rank * 2;
    if (pathwayMatchesGoal && p.pathway === input.pathway) s += 6;
    if (input.daysPerWeek) s -= Math.abs(p.daysPerWeek - input.daysPerWeek) * 3;
    const level = PROGRAM_META[p.type]?.level.toLowerCase() ?? "";
    if (input.experience === "beginner" && /advanced/.test(level) && !/beginner|all/.test(level)) s -= 8;
    if (input.experience === "beginner" && /beginner|all/.test(level)) s += 2;
    // Prefer templates that make full use of the kit (a gym-goer shouldn't
    // be steered to the bodyweight plan just because it fits).
    if (hasKitInfo) s += Math.min(9, 3 * (PROGRAM_META[p.type]?.needs.filter(n => n !== "bodyweight").length ?? 0));
    return s;
  };
  return [...pool].sort((a, b) => score(b) - score(a))[0] ?? null;
}
