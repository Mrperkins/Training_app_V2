/**
 * shared/subjective-wellness.ts
 *
 * Turns today's daily check-in (sleep hours + 1–5 stress, soreness, mood,
 * energy) into a readiness verdict, so athletes without an HRV wearable
 * still get an adjusted plan — and so a rough morning reported by the
 * athlete is never overruled by a stale "green" from yesterday's data.
 *
 * Scales (client/src/pages/recovery.tsx):
 *   stress   1 None … 5 Extreme      soreness 1 None … 5 Extreme
 *   mood     1 Terrible … 5 Great    energy   1 Drained … 5 Energized
 *
 * Point model (a simple, explainable Hooper-style index, not a clinical score):
 *   sleep < 5 h → 2, < 6 h → 1
 *   stress ≥ 4 → 1 (5 → 2)      soreness ≥ 4 → 1 (5 → 2)
 *   mood ≤ 2 → 1 (1 → 2)        energy ≤ 2 → 1 (1 → 2)
 *   ≥ 6 points → stop, ≥ 3 → caution, otherwise green.
 */
import type { ReadinessVerdict } from "./daily-synthesis";

export interface CheckInSignals {
  sleepHours?: number | null;
  stressLevel?: number | null;
  sorenessLevel?: number | null;
  mood?: number | null;
  energy?: number | null;
}

export interface WellnessResult {
  verdict: ReadinessVerdict;
  points: number;
  reasons: string[];
}

export function subjectiveWellness(ci: CheckInSignals | null | undefined): WellnessResult {
  if (!ci) return { verdict: "unknown", points: 0, reasons: [] };
  const answered = [ci.sleepHours, ci.stressLevel, ci.sorenessLevel, ci.mood, ci.energy].filter(v => v != null).length;
  if (answered === 0) return { verdict: "unknown", points: 0, reasons: [] };
  let points = 0;
  const reasons: string[] = [];
  if (ci.sleepHours != null) {
    if (ci.sleepHours < 5) { points += 2; reasons.push(`only ${ci.sleepHours}h sleep`); }
    else if (ci.sleepHours < 6) { points += 1; reasons.push(`short sleep (${ci.sleepHours}h)`); }
  }
  if (ci.stressLevel != null && ci.stressLevel >= 4) { points += ci.stressLevel >= 5 ? 2 : 1; reasons.push("high stress"); }
  if (ci.sorenessLevel != null && ci.sorenessLevel >= 4) { points += ci.sorenessLevel >= 5 ? 2 : 1; reasons.push("heavy soreness"); }
  if (ci.mood != null && ci.mood <= 2) { points += ci.mood <= 1 ? 2 : 1; reasons.push("low mood"); }
  if (ci.energy != null && ci.energy <= 2) { points += ci.energy <= 1 ? 2 : 1; reasons.push("low energy"); }
  const verdict: ReadinessVerdict = points >= 6 ? "stop" : points >= 3 ? "caution" : "green";
  return { verdict, points, reasons };
}

const RANK: Record<ReadinessVerdict, number> = { unknown: 0, green: 1, caution: 2, stop: 3 };

/**
 * Objective (HRV/ACWR) and subjective verdicts are merged conservatively:
 * the worse of the two wins, and either one beats "unknown".
 */
export function mergeReadiness(objective: ReadinessVerdict, subjective: ReadinessVerdict): ReadinessVerdict {
  return RANK[subjective] > RANK[objective] ? subjective : objective;
}

/** True when the check-in was recorded on the given local date key (YYYY-MM-DD). */
export function isCheckInForDate(recordedAt: Date | string | null | undefined, dateKey: string, toKey: (d: Date) => string): boolean {
  if (!recordedAt) return false;
  return toKey(new Date(recordedAt)) === dateKey;
}
