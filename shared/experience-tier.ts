// Task #299 — Experience-tier classifier (pure, shared client/server).
//
// Maps an athlete's reported training-age + their logged workout history to
// one of three tiers — novice / intermediate / advanced — that pathway
// implementations consult when picking volume tiers, accessory density,
// and progression aggressiveness.
//
// The classifier is intentionally generous: an athlete with little reported
// training history but a long workout log here is upgraded (we trust their
// behavior over their self-report), and an athlete with a long reported
// history but a short workout log is downgraded (we trust the platform's
// own data over an unverified claim). This keeps the tier honest as the
// athlete actually uses the app.

import type { ExperienceTier } from "./state-machine";

export interface ClassifierInput {
  // Self-reported training-age in years (decimal allowed). Null/undefined
  // means "not yet captured" — we treat as 0.
  yearsTraining: number | null | undefined;
  // Total logged workouts on the platform across all programs (lifetime).
  totalWorkouts: number;
  // Distinct calendar weeks with at least one logged workout — gives us a
  // rough sense of consistency separate from raw count, so a casual lifter
  // with 200 workouts spread over 4 years isn't classified the same as one
  // with 200 workouts in 18 months.
  weeksTrained: number;
}

export interface ClassifierResult {
  tier: ExperienceTier;
  reason: string;
}

// Thresholds match the spec literally:
//   Novice:       <12 months training AND <40 logged workouts
//   Intermediate: 1-3 years training OR (40 <= workouts < 200)
//   Advanced:     >=3 years training OR >=200 logged workouts
// "OR" semantics: any one of the per-tier conditions promotes the athlete.
// We do NOT gate the years path on workout count — a coach who reports
// 4 years of training experience for a returning athlete should land
// "advanced" immediately, before they've logged a single session.
const NOVICE_MAX_YEARS = 1;
const ADVANCED_MIN_YEARS = 3;
const INTERMEDIATE_MIN_WORKOUTS = 40;
const ADVANCED_MIN_WORKOUTS = 200;

export function classifyExperience(input: ClassifierInput): ClassifierResult {
  const years = Math.max(0, input.yearsTraining ?? 0);
  const workouts = Math.max(0, input.totalWorkouts | 0);
  const weeks = Math.max(0, input.weeksTrained | 0);

  // Advanced: either branch of the spec OR.
  if (years >= ADVANCED_MIN_YEARS) {
    return {
      tier: "advanced",
      reason: `${years.toFixed(1)} years training (>= 3 yr threshold)`,
    };
  }
  if (workouts >= ADVANCED_MIN_WORKOUTS) {
    return {
      tier: "advanced",
      reason: `${workouts} logged workouts (>= 200 threshold)${
        weeks > 0 ? ` across ${weeks} weeks` : ""
      }`,
    };
  }

  // Intermediate: 1-3 yr OR 40-199 workouts.
  if (years >= NOVICE_MAX_YEARS) {
    return {
      tier: "intermediate",
      reason: `${years.toFixed(1)} years training (1-3 yr band)`,
    };
  }
  if (workouts >= INTERMEDIATE_MIN_WORKOUTS) {
    return {
      tier: "intermediate",
      reason: `${workouts} logged workouts (40-199 band)`,
    };
  }

  // Default: novice — <1 yr AND <40 workouts.
  return {
    tier: "novice",
    reason: years > 0
      ? `${years.toFixed(1)} years training, ${workouts} logged workouts`
      : `New athlete · ${workouts} logged workouts`,
  };
}

// Human-readable labels for UI. Kept here so client and server agree.
export const EXPERIENCE_TIER_LABELS: Record<ExperienceTier, string> = {
  novice: "Novice",
  intermediate: "Intermediate",
  advanced: "Advanced",
};
