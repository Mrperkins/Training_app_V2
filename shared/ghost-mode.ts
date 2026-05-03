// Task #412 — Ghost Mode adherence configuration.
//
// "Ghost Mode" reclassifies an otherwise-missed training day as an
// `unstructured_high_output` day when connected wearables show a
// meaningful training stimulus. Thresholds are pathway-aware:
// rehab/postpartum athletes use a more conservative bar so true rest
// days aren't masked by light NEAT.
//
// The config is data, not logic — pathway plugins can extend the
// table without touching the qualification engine.

import type { PathwayKey } from "./pathways";

export type GhostModeStatus = "unstructured_high_output";

export interface GhostModeThresholds {
  // Minimum minutes spent at HR Zone 2+ (≈ moderate-intensity) for the
  // day to count. Mapped from Garmin "moderateIntensityDuration" +
  // "vigorousIntensityDuration" or equivalent provider metric.
  minZone2PlusMinutes: number;
  // Minimum active kilocalories burned beyond resting metabolic rate.
  // Most providers expose this as `activeKilocalories` / `active_calories`.
  minActiveKcal: number;
  // Strength-style sessions logged on the wearable bypass the cardio
  // thresholds — a logged lift counts as a high-output day even when
  // zone time is low.
  acceptStrengthSession: boolean;
}

const DEFAULT_THRESHOLDS: GhostModeThresholds = {
  minZone2PlusMinutes: 45,
  minActiveKcal: 350,
  acceptStrengthSession: true,
};

// Conservative thresholds for clinical pathways. These pathways often
// have meaningful "rest is the work" days — masking those with a soft
// NEAT bump would harm recovery and erode the coach's signal.
const CONSERVATIVE_THRESHOLDS: GhostModeThresholds = {
  minZone2PlusMinutes: 60,
  minActiveKcal: 500,
  acceptStrengthSession: true,
};

const PATHWAY_THRESHOLDS: Partial<Record<PathwayKey, GhostModeThresholds>> = {
  rehab: CONSERVATIVE_THRESHOLDS,
  postpartum: CONSERVATIVE_THRESHOLDS,
};

export function thresholdsForPathway(
  pathway: PathwayKey | string | null | undefined,
): GhostModeThresholds {
  if (!pathway) return DEFAULT_THRESHOLDS;
  return PATHWAY_THRESHOLDS[pathway as PathwayKey] ?? DEFAULT_THRESHOLDS;
}

export interface WearableActivitySummary {
  // Minutes at moderate-intensity or higher (Zone 2+).
  zone2PlusMinutes: number | null;
  // Active kilocalories (excludes BMR).
  activeKcal: number | null;
  // True when the wearable logged a strength-style workout that day.
  strengthSessionLogged: boolean;
  // Optional human-readable label for the dominant logged activity.
  primaryActivity: string | null;
  // Provider that supplied the dominant signal (used in evidence payload).
  source: string | null;
  // Total session duration in minutes if a discrete workout was logged
  // (cardio or strength). Surfaced in the UI even when zone time is
  // missing.
  sessionDurationMinutes: number | null;
}

export const EMPTY_ACTIVITY_SUMMARY: WearableActivitySummary = {
  zone2PlusMinutes: null,
  activeKcal: null,
  strengthSessionLogged: false,
  primaryActivity: null,
  source: null,
  sessionDurationMinutes: null,
};

// Pull a normalized activity summary out of the heterogeneous biometric
// `raw` JSON. Each provider stores its payload under a different shape;
// this is best-effort — when nothing matches we return the empty summary
// and the day cannot qualify.
export function extractWearableActivitySummary(
  raw: unknown,
  source: string | null,
): WearableActivitySummary {
  if (!raw || typeof raw !== "object") return EMPTY_ACTIVITY_SUMMARY;
  const r = raw as Record<string, unknown>;
  const out: WearableActivitySummary = { ...EMPTY_ACTIVITY_SUMMARY, source };

  // Garmin Health "dailies" — seconds-based intensity duration fields.
  const moderateSec = numField(r, [
    "moderateIntensityDurationInSeconds",
    "moderate_intensity_duration_in_seconds",
  ]);
  const vigorousSec = numField(r, [
    "vigorousIntensityDurationInSeconds",
    "vigorous_intensity_duration_in_seconds",
  ]);
  if (moderateSec != null || vigorousSec != null) {
    out.zone2PlusMinutes = Math.round(((moderateSec ?? 0) + (vigorousSec ?? 0)) / 60);
  }
  // Already-aggregated minute fields (HealthKit bridge / manual upload).
  const zMin = numField(r, ["zone2PlusMinutes", "zoneMinutes", "moderateMinutes"]);
  if (out.zone2PlusMinutes == null && zMin != null) out.zone2PlusMinutes = Math.round(zMin);

  const kcal = numField(r, [
    "activeKilocalories",
    "active_kilocalories",
    "activeKcal",
    "active_calories",
    "caloriesBurned",
  ]);
  if (kcal != null) out.activeKcal = Math.round(kcal);

  const sessionMin = numField(r, ["sessionDurationMinutes", "workoutDurationMinutes"]);
  const sessionSec = numField(r, ["sessionDurationInSeconds", "durationInSeconds"]);
  if (sessionMin != null) out.sessionDurationMinutes = Math.round(sessionMin);
  else if (sessionSec != null) out.sessionDurationMinutes = Math.round(sessionSec / 60);

  const activityType = strField(r, ["activityType", "workoutType", "primaryActivity"]);
  if (activityType) out.primaryActivity = activityType;
  if (activityType && /strength|lifting|weight/i.test(activityType)) {
    out.strengthSessionLogged = true;
  }
  if (boolField(r, ["strengthSessionLogged", "strengthLogged"])) {
    out.strengthSessionLogged = true;
  }

  // WHOOP wraps payloads in { recovery: {...}, sleep: {...} } — look for
  // a workout entry under either branch.
  const whoopWorkout = (r.workout as Record<string, unknown> | undefined)
    ?? (r.recovery as Record<string, unknown> | undefined)?.workout as Record<string, unknown> | undefined;
  if (whoopWorkout) {
    const strain = numField(whoopWorkout, ["strain", "score.strain"]);
    if (strain != null && strain >= 10) out.activeKcal = Math.max(out.activeKcal ?? 0, 400);
    const wType = strField(whoopWorkout, ["sport_id", "type", "name"]);
    if (wType && !out.primaryActivity) out.primaryActivity = String(wType);
  }
  return out;
}

function numField(r: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  }
  return null;
}
function strField(r: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === "string" && v.trim() !== "") return v;
  }
  return null;
}
function boolField(r: Record<string, unknown>, keys: string[]): boolean {
  for (const k of keys) if (r[k] === true) return true;
  return false;
}

export interface QualificationResult {
  qualifies: boolean;
  reason: string;
  thresholds: GhostModeThresholds;
  summary: WearableActivitySummary;
}

export function evaluateQualification(
  summary: WearableActivitySummary,
  pathway: PathwayKey | string | null | undefined,
): QualificationResult {
  const thresholds = thresholdsForPathway(pathway);
  if (thresholds.acceptStrengthSession && summary.strengthSessionLogged) {
    return {
      qualifies: true,
      reason: `Wearable logged a strength session${summary.sessionDurationMinutes ? ` (${summary.sessionDurationMinutes} min)` : ""}`,
      thresholds, summary,
    };
  }
  const zone = summary.zone2PlusMinutes ?? 0;
  const kcal = summary.activeKcal ?? 0;
  if (zone >= thresholds.minZone2PlusMinutes && kcal >= thresholds.minActiveKcal) {
    return {
      qualifies: true,
      reason: `${zone} min in HR Zone 2+ with ${kcal} active kcal`,
      thresholds, summary,
    };
  }
  return {
    qualifies: false,
    reason: zone === 0 && kcal === 0
      ? "No qualifying wearable activity recorded"
      : `Below threshold (${zone}/${thresholds.minZone2PlusMinutes} min, ${kcal}/${thresholds.minActiveKcal} kcal)`,
    thresholds, summary,
  };
}

// Evidence payload stored alongside each auto-resolved day. Kept thin so
// the UI can render the chips without joining back to biometrics.
export interface GhostDayEvidence {
  zone2PlusMinutes: number | null;
  activeKcal: number | null;
  sessionDurationMinutes: number | null;
  strengthSessionLogged: boolean;
  primaryActivity: string | null;
  source: string | null;
  pathway: string | null;
  thresholds: GhostModeThresholds;
  reason: string;
}
