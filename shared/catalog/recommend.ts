/**
 * shared/catalog/recommend.ts
 *
 * Picks the program template to recommend after onboarding. A plan the
 * athlete can't run with their equipment is worse than no plan, so
 * equipment fit is a hard filter (when any template fits); goal, schedule
 * and experience rank what's left.
 */
import { PROGRAM_META } from "./programs";
import { hasEquipment, tokensFromLabels } from "../equipment";

export interface RecommendableProgram {
  id: number;
  name: string;
  type: string;
  pathway: string | null;
  daysPerWeek: number;
}

export interface RecommendInput {
  goalType: string;                 // lose_fat | gain_muscle | recomp | maintain | strength | performance …
  pathway?: string | null;
  daysPerWeek?: number | null;
  equipment?: readonly string[] | null; // onboarding labels or tokens
  experience?: string | null;       // beginner | intermediate | advanced
}

const GOAL_TYPES: Record<string, string[]> = {
  gain_muscle: ["home_dumbbell", "fundamentals_upper_lower", "ppl", "powerbuilding", "glute_focus", "fundamentals_bodypart"],
  // Task #274 — fat loss keeps a resistance-first bias (lean-mass retention).
  lose_fat: ["fundamentals_fullbody", "home_dumbbell", "metcon", "fundamentals_upper_lower", "kettlebell", "bodyweight"],
  recomp: ["fundamentals_upper_lower", "home_dumbbell", "express", "fundamentals_fullbody", "powerbuilding"],
  strength: ["powerbuilding", "express", "athletic", "fundamentals_upper_lower"],
  performance: ["athletic", "powerbuilding", "kettlebell"],
  maintain: ["fundamentals_fullbody", "express", "home_dumbbell", "bodyweight", "kettlebell"],
};

export function recommendProgram<P extends RecommendableProgram>(programs: readonly P[], input: RecommendInput): P | null {
  if (!programs.length) return null;
  const kit = new Set<string>(tokensFromLabels(input.equipment ?? []));
  const hasKitInfo = (input.equipment?.length ?? 0) > 0;
  const preferred = GOAL_TYPES[input.goalType] ?? GOAL_TYPES.maintain;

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
    if (input.pathway && p.pathway === input.pathway) s += 6;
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
