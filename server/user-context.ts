/**
 * server/user-context.ts
 *
 * Builds a unified UserContext for a given userId. All engines (readiness,
 * progression, coach alerts, AI prompts) should accept a pre-built context
 * rather than independently querying storage, eliminating redundant round-
 * trips and the N+1 per-workout set-log fetch pattern.
 *
 * The builder runs two parallel waves:
 *   Wave 1 — sixteen independent storage calls fired with Promise.all.
 *   Wave 2 — depends on Wave 1: cycle phase derivation, set-log pre-fetch,
 *            and readiness computation.
 */

import { storage } from "./storage";
import { computeReadinessForUser } from "./readiness-engine";
import { computeCyclePhase } from "@shared/cycle-phase";
import type { UserContext, UserContextOpts } from "@shared/types/user-context";
import type { SetLog } from "@shared/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number, from: Date): Date {
  return new Date(from.getTime() - days * DAY_MS);
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Maps a ReadinessVerdict to a 0-100 numeric score for display. */
function verdictToScore(verdict: string | undefined): number | null {
  if (verdict === "green") return 85;
  if (verdict === "caution") return 55;
  if (verdict === "stop") return 25;
  return null;
}

/**
 * Assembles all user data into a single UserContext. Callers should pass the
 * built object to every engine and AI prompt builder within the same
 * request/sweep so storage is queried only once per user.
 *
 * Caching: no internal TTL cache — pass the object between calls. Within a
 * scheduler sweep, build once per user and reuse across all engine calls for
 * that user.
 */
export async function buildUserContext(
  userId: string,
  opts: UserContextOpts = {},
): Promise<UserContext> {
  const asOf = opts.asOf ?? new Date();
  const w = opts.windows ?? {};

  const biometricsLookback = w.biometricsLookbackDays ?? 30;
  const workloadLookback = w.workloadLookbackDays ?? 35;
  const nutritionLookback = w.nutritionLookbackDays ?? 7;
  const checkInLookback = w.checkInLookbackDays ?? 14;
  const supplementLookback = w.supplementLookbackDays ?? 7;
  const sleepLookback = w.sleepLookbackDays ?? 30;
  const includeReadiness = (w.includeReadiness ?? true) && !opts.rawOnly;

  const biometricsSince = isoDate(daysAgo(biometricsLookback, asOf));
  const sleepSince = isoDate(daysAgo(sleepLookback, asOf));
  const nutritionStart = isoDate(daysAgo(nutritionLookback, asOf));
  const supplementSince = isoDate(daysAgo(supplementLookback, asOf));
  const workloadSince = daysAgo(workloadLookback, asOf);
  const painSince = daysAgo(14, asOf);

  // ── Wave 1: independent storage calls ───────────────────────────────────
  const [
    profile,
    latestCheckIn,
    recentCheckIns,
    allBodyComp,
    latestBiometric,
    recentBiometrics,
    latestSleepLog,
    recentSleepLogs,
    recentWorkoutLogs,
    recentNutritionLogs,
    activeSupplements,
    recentSupplementLogs,
    latestCycleLog,
    periodStart,
    recentPainReports,
    latestBiomarkerPanel,
    cardioProfile,
    labReports,
  ] = await Promise.all([
    storage.getUserProfile(userId).catch(() => undefined),
    storage.getLatestCheckIn(userId).catch(() => undefined),
    storage.getRecentCheckIns(userId, checkInLookback).catch(() => []),
    storage.getBodyCompositionEntries(userId).catch(() => []),
    storage.getLatestBiometric(userId).catch(() => undefined),
    storage.getBiometricsForUser(userId, biometricsSince).catch(() => []),
    storage.getLatestSleepLog(userId).catch(() => undefined),
    storage.getSleepLogsSince(userId, sleepSince).catch(() => []),
    storage.getWorkoutLogsSince(userId, workloadSince).catch(() => []),
    storage.getNutritionLogsBetween(userId, nutritionStart, isoDate(asOf)).catch(() => []),
    storage.getUserSupplements(userId).catch(() => []),
    storage.getRecentSupplementLogs(userId, supplementSince).catch(() => []),
    storage.getLatestMenstrualCycleLog(userId).catch(() => undefined),
    storage.getLatestMenstrualPeriodStart(userId).catch(() => undefined),
    storage.getRecentPainReports(userId, painSince).catch(() => []),
    storage.getLatestBiomarkerPanel(userId).catch(() => undefined),
    storage.getCardioProfile(userId).catch(() => undefined),
    storage.getLabReports(userId).catch(() => []),
  ]);

  // ── Wave 2: depends on Wave 1 ────────────────────────────────────────────

  // Cycle phase (opt-in gate). Opt-in is the explicit user signal; exclude only
  // explicit male profiles so athletes with sex unset/other (e.g. non-binary or
  // trans athletes who menstruate) who opted in keep the feature. This inclusive
  // rule is applied uniformly across every cycle consumer.
  let cyclePhase: UserContext["cyclePhase"] = null;
  let lutealSymptomSeverity: number | null = null;
  if (profile?.cycleTrackingOptIn && profile?.sex !== "male" && periodStart?.periodStartDate) {
    const result = computeCyclePhase({
      periodStartDate: periodStart.periodStartDate,
      cycleLengthDays: periodStart.cycleLengthDays ?? null,
      today: asOf,
    });
    if (result.phase !== "unknown") {
      cyclePhase = result.phase;
    }
    if (cyclePhase === "luteal" && latestCycleLog?.lutealSymptomSeverity != null) {
      lutealSymptomSeverity = latestCycleLog.lutealSymptomSeverity;
    }
  }

  // Pre-fetch set logs for recent workouts to eliminate N+1 pattern
  const setLogArrays = await Promise.all(
    recentWorkoutLogs.map(log => storage.getSetLogs(log.id).catch(() => [] as SetLog[])),
  );
  const setLogsByWorkout = new Map<number, SetLog[]>(
    recentWorkoutLogs.map((log, i) => [log.id, setLogArrays[i]]),
  );

  // Readiness computation
  let readiness: UserContext["readiness"] = null;
  let readinessScore: number | null = null;
  if (includeReadiness) {
    try {
      // Pass the already-fetched context so the engine's pain/cycle/stimulant
      // modifiers fire (and it skips re-fetching what Wave 1 loaded).
      readiness = await computeReadinessForUser(userId, asOf, {
        recentPainReports,
        cyclePhase,
        lutealSymptomSeverity,
        recentSupplementLogs,
        activeSupplements,
      });
      readinessScore = verdictToScore(readiness.verdict);
    } catch {
      // leave null — insufficient data is expected for new users
    }
  }

  // Forced deload / rest flags from profile
  const now = asOf.getTime();
  const inForcedDeload = !!(profile?.forcedDeloadUntil && new Date(profile.forcedDeloadUntil).getTime() > now);
  const inForcedRest = !!(profile?.forcedRestUntil && new Date(profile.forcedRestUntil).getTime() > now);

  // Derived convenience fields
  const latestBodyComp = allBodyComp[0] ?? null;
  const latestCheckInPainLocation = latestCheckIn?.painLocation ?? null;
  const latestLabReport = labReports[0] ?? null;

  return {
    userId,
    asOf,
    profile: profile ?? null,
    latestCheckIn: latestCheckIn ?? null,
    recentCheckIns,
    latestBodyComp,
    recentBodyComp: allBodyComp,
    latestBiometric: latestBiometric ?? null,
    recentBiometrics,
    latestSleepLog: latestSleepLog ?? null,
    recentSleepLogs,
    recentWorkoutLogs,
    setLogsByWorkout,
    recentNutritionLogs,
    activeSupplements,
    recentSupplementLogs,
    cyclePhase,
    latestCycleLog: latestCycleLog ?? null,
    lutealSymptomSeverity,
    recentPainReports,
    latestCheckInPainLocation,
    latestLabReport,
    latestBiomarkerPanel: latestBiomarkerPanel ?? null,
    cardioProfile: cardioProfile ?? null,
    readiness,
    readinessScore,
    inForcedDeload,
    inForcedRest,
  };
}
