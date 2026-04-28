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

// Thresholds. These deliberately match the descriptions in task #299
// ("Novice 0-12 mo / Intermediate 1-3 yr / Advanced 3+ yr") but include
// log-history overrides so behavior on the platform can promote or demote.
const NOVICE_MAX_YEARS = 1;       // <12 months
const INTERMEDIATE_MAX_YEARS = 3; // 1-3 years
const ADVANCED_MIN_WORKOUTS = 200;
const INTERMEDIATE_MIN_WORKOUTS = 40;
const ADVANCED_MIN_WEEKS = 60;    // ~14 months of consistent training

export function classifyExperience(input: ClassifierInput): ClassifierResult {
  const years = Math.max(0, input.yearsTraining ?? 0);
  const workouts = Math.max(0, input.totalWorkouts | 0);
  const weeks = Math.max(0, input.weeksTrained | 0);

  // Behavior-first overrides: a long, consistent log promotes regardless of
  // the self-reported training age. We anchor on workouts AND weeks so a
  // 7-day binge doesn't promote a brand-new athlete to advanced.
  if (workouts >= ADVANCED_MIN_WORKOUTS && weeks >= ADVANCED_MIN_WEEKS) {
    return {
      tier: "advanced",
      reason: `${workouts} logged workouts across ${weeks} weeks of training`,
    };
  }

  // Self-report path: years_training drives the band, with a workout-count
  // floor so a self-reported "5 years" with 3 logged workouts doesn't
  // immediately credit the athlete as advanced.
  if (years >= INTERMEDIATE_MAX_YEARS) {
    if (workouts >= ADVANCED_MIN_WORKOUTS) {
      return {
        tier: "advanced",
        reason: `${years.toFixed(1)} years training + ${workouts} logged workouts`,
      };
    }
    // Reported 3+ years but light log → intermediate, not advanced.
    return {
      tier: "intermediate",
      reason: `${years.toFixed(1)} years training, log history still building`,
    };
  }

  if (years >= NOVICE_MAX_YEARS) {
    return {
      tier: "intermediate",
      reason: `${years.toFixed(1)} years training`,
    };
  }

  // Reported novice — but a strong workout count promotes anyway.
  if (workouts >= INTERMEDIATE_MIN_WORKOUTS) {
    return {
      tier: "intermediate",
      reason: `${workouts} logged workouts despite <12mo reported`,
    };
  }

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
