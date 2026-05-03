// Task #412 — Ghost Mode adherence engine.
//
// For a window of recent days, find days that look "missed" (no logged
// workout, no adapted check-in) and check the day's biometrics for a
// qualifying training stimulus per pathway-aware thresholds. Qualifying
// days are upserted into `day_resolutions` so the streak preserver,
// the athlete badge, and the coach evidence card can read a single
// source of truth.
//
// The evaluator is intentionally idempotent and side-effect-free aside
// from the upsert — it can be called lazily from request handlers (we
// run it from /api/adherence and the dedicated /api/ghost-mode/recent
// endpoint) without scheduling concerns.

import { storage } from "./storage";
import {
  evaluateQualification,
  extractWearableActivitySummary,
  type GhostDayEvidence,
} from "@shared/ghost-mode";
import type { Biometric, DayResolution } from "@shared/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dateRange(days: number, endInclusive: Date = new Date()): string[] {
  const out: string[] = [];
  // Skip "today" — we want completed days only so the athlete has had
  // the full 24h window to either log a workout or accumulate the
  // wearable signal that earns ghost credit.
  for (let i = 1; i <= days; i++) {
    out.push(ymd(new Date(endInclusive.getTime() - i * DAY_MS)));
  }
  return out;
}

function pickBestBiometricForDate(rows: Biometric[]): Biometric | null {
  if (rows.length === 0) return null;
  // Prefer rows whose raw payload actually carries activity signal —
  // a HRV-only WHOOP recovery row will never qualify on its own.
  const hasActivity = rows.find(r => {
    const sum = extractWearableActivitySummary(r.raw, r.source);
    return sum.zone2PlusMinutes != null || sum.activeKcal != null || sum.strengthSessionLogged;
  });
  return hasActivity ?? rows[0];
}

export interface EvaluateResult {
  evaluatedDays: number;
  resolutionsCreated: number;
  resolutions: DayResolution[];
}

/**
 * Evaluate the trailing `days` window for `userId`. Days that look
 * missed and show qualifying wearable activity are upserted as
 * `unstructured_high_output` resolutions; coach-overridden rows are
 * left alone.
 */
export async function evaluateGhostModeWindow(
  userId: string,
  days: number = 14,
): Promise<EvaluateResult> {
  const since = ymd(new Date(Date.now() - (days + 1) * DAY_MS));
  const [logs, checkIns, biometrics, profile, existingResolutions] = await Promise.all([
    storage.getAllWorkoutLogs(userId),
    storage.getDailyCheckIns(userId),
    storage.getBiometricsForUser(userId, since),
    storage.getUserProfile(userId).catch(() => undefined),
    storage.getDayResolutions(userId, since),
  ]);

  const pathway = (profile as any)?.pathway ?? null;

  // Task #412 (review fix) — Only days that were *programmed* training
  // days qualify. A genuine rest day with a long Sunday hike must NOT
  // be reclassified as a covered session, otherwise the streak/alert
  // suppression masks legitimately missed work. We use the athlete's
  // weekly trainingDayPattern (Mon=0..Sun=6) as the schedule signal —
  // it's the same pattern the carb-cycler, supplement scheduler, and
  // /schedule UI use, so behavior stays consistent across the app.
  const rawPattern = (profile as any)?.trainingDayPattern;
  const trainingDayPattern: boolean[] = Array.isArray(rawPattern) && rawPattern.length === 7
    ? rawPattern as boolean[]
    : [true, true, true, true, false, true, false];
  const isProgrammedDay = (date: string): boolean => {
    const jsDay = new Date(date + "T12:00:00Z").getUTCDay(); // Sun=0..Sat=6
    const monIndex = (jsDay + 6) % 7;                         // Mon=0..Sun=6
    return trainingDayPattern[monIndex] === true;
  };

  const workoutDates = new Set(
    logs.filter(l => l.completedAt).map(l => ymd(new Date(l.completedAt!))),
  );
  const adaptedCheckInDates = new Set(
    checkIns
      .filter(c => c.recordedAt && c.adaptedSessionType
        && c.adaptedSessionType !== "proceed"
        && c.adaptedSessionType !== "planned")
      .map(c => ymd(new Date(c.recordedAt!))),
  );
  const overriddenDates = new Set(
    existingResolutions.filter(r => r.coachOverridden).map(r => r.resolutionDate),
  );

  const biometricsByDate = new Map<string, Biometric[]>();
  for (const b of biometrics) {
    const arr = biometricsByDate.get(b.recordedDate) ?? [];
    arr.push(b);
    biometricsByDate.set(b.recordedDate, arr);
  }

  const created: DayResolution[] = [];
  const candidateDates = dateRange(days);
  for (const date of candidateDates) {
    if (workoutDates.has(date)) continue;        // already trained
    if (adaptedCheckInDates.has(date)) continue; // Life-Happens covered
    if (overriddenDates.has(date)) continue;     // coach said missed
    if (!isProgrammedDay(date)) continue;        // not a scheduled training day → can't be "missed"
    const dayBio = biometricsByDate.get(date);
    if (!dayBio || dayBio.length === 0) continue;
    const best = pickBestBiometricForDate(dayBio);
    if (!best) continue;
    const summary = extractWearableActivitySummary(best.raw, best.source);
    const result = evaluateQualification(summary, pathway);
    if (!result.qualifies) continue;
    const evidence: GhostDayEvidence = {
      zone2PlusMinutes: summary.zone2PlusMinutes,
      activeKcal: summary.activeKcal,
      sessionDurationMinutes: summary.sessionDurationMinutes,
      strengthSessionLogged: summary.strengthSessionLogged,
      primaryActivity: summary.primaryActivity,
      source: best.source,
      pathway: pathway ? String(pathway) : null,
      thresholds: result.thresholds,
      reason: result.reason,
    };
    const row = await storage.upsertDayResolution({
      userId,
      resolutionDate: date,
      status: "unstructured_high_output",
      evidence,
      coachOverridden: false,
      coachOverriddenAt: null,
      coachOverriddenBy: null,
    });
    created.push(row);
  }

  return {
    evaluatedDays: candidateDates.length,
    resolutionsCreated: created.length,
    resolutions: created,
  };
}

/**
 * Streak helper — returns the set of YYYY-MM-DD dates within the
 * trailing window that have an active (non-overridden) ghost-mode
 * resolution. Callers add these to their workout-date set so weekly
 * adherence streak buckets see them as "active" weeks.
 */
export async function getActiveGhostDates(
  userId: string,
  sinceDate: string,
): Promise<string[]> {
  const rows = await storage.getDayResolutions(userId, sinceDate);
  return rows.filter(r => !r.coachOverridden).map(r => r.resolutionDate);
}
