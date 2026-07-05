/**
 * shared/types/user-context.ts
 *
 * Isomorphic UserContext type — the canonical per-user data aggregate. Built
 * server-side by `server/user-context.ts:buildUserContext` and consumed by
 * engines (readiness, progression, coach alerts) and AI prompt builders.
 * Lives in shared/ so client code can reference the same type shape for typed
 * API response contracts without importing server-only modules.
 */

import type {
  UserProfile,
  DailyCheckIn,
  BodyComposition,
  Biometric,
  SleepLog,
  WorkoutLog,
  SetLog,
  NutritionLog,
  UserSupplement,
  SupplementLog,
  MenstrualCycleLog,
  PainReport,
  LabReport,
  BiomarkerPanel,
  CardioProfile,
} from "@shared/schema";
import type { ReadinessResult } from "@shared/hrv-readiness";
import type { CyclePhase } from "@shared/cycle-phase";

export type { CyclePhase };

// ── Options ───────────────────────────────────────────────────────────────────

export interface UserContextWindows {
  /** HRV / biometrics lookback in days (default: 30) */
  biometricsLookbackDays?: number;
  /** Workload / ACWR lookback in days (default: 35) */
  workloadLookbackDays?: number;
  /** Nutrition logs lookback in days (default: 7) */
  nutritionLookbackDays?: number;
  /** Check-in lookback in days (default: 14) */
  checkInLookbackDays?: number;
  /** Supplement logs lookback in days (default: 7) */
  supplementLookbackDays?: number;
  /** Sleep logs lookback in days (default: 30) */
  sleepLookbackDays?: number;
  /** Compute and include readiness score (default: true) */
  includeReadiness?: boolean;
}

export interface UserContextOpts {
  windows?: UserContextWindows;
  /**
   * Skip all computed/derived fields (readiness). Useful for batch roster
   * scans where each user's raw state is needed without per-user scoring cost.
   */
  rawOnly?: boolean;
  /**
   * Consistent "today" anchor for batch scans so all users in the same sweep
   * are evaluated against the same point in time.
   */
  asOf?: Date;
}

// ── Context shape ──────────────────────────────────────────────────────────────

export interface UserContext {
  userId: string;
  /** Anchor timestamp used for all lookback windows */
  asOf: Date;

  // ── Static profile ────────────────────────────────────────────────────────
  profile: UserProfile | null;

  // ── Daily signals ─────────────────────────────────────────────────────────
  latestCheckIn: DailyCheckIn | null;
  recentCheckIns: DailyCheckIn[];

  // ── Body composition ──────────────────────────────────────────────────────
  latestBodyComp: BodyComposition | null;
  recentBodyComp: BodyComposition[];

  // ── Biometrics (wearable or manual) ───────────────────────────────────────
  latestBiometric: Biometric | null;
  recentBiometrics: Biometric[];

  // ── Sleep ─────────────────────────────────────────────────────────────────
  latestSleepLog: SleepLog | null;
  recentSleepLogs: SleepLog[];

  // ── Training ──────────────────────────────────────────────────────────────
  recentWorkoutLogs: WorkoutLog[];
  /**
   * Set logs pre-fetched for recentWorkoutLogs, keyed by workoutLogId.
   * Engines should read from this map instead of calling storage.getSetLogs()
   * to eliminate the N+1 per-workout query.
   */
  setLogsByWorkout: Map<number, SetLog[]>;

  // ── Nutrition ─────────────────────────────────────────────────────────────
  recentNutritionLogs: NutritionLog[];

  // ── Supplements ───────────────────────────────────────────────────────────
  activeSupplements: UserSupplement[];
  recentSupplementLogs: SupplementLog[];

  // ── Menstrual cycle (opt-in only) ─────────────────────────────────────────
  /** null when cycle tracking is not opted in or phase cannot be computed */
  cyclePhase: CyclePhase | null;
  latestCycleLog: MenstrualCycleLog | null;
  /** Self-reported luteal symptom severity (1-5), null when not in luteal phase */
  lutealSymptomSeverity: number | null;

  // ── Pain ──────────────────────────────────────────────────────────────────
  recentPainReports: PainReport[];
  latestCheckInPainLocation: string | null;

  // ── Lab reports ───────────────────────────────────────────────────────────
  latestLabReport: LabReport | null;
  latestBiomarkerPanel: BiomarkerPanel | null;

  // ── Cardio ────────────────────────────────────────────────────────────────
  cardioProfile: CardioProfile | null;

  // ── Computed / derived (omitted when rawOnly:true) ────────────────────────
  /** null when includeReadiness:false, rawOnly:true, or insufficient data */
  readiness: ReadinessResult | null;
  /** Numeric 0-100 for display; null when readiness is unavailable */
  readinessScore: number | null;
  /** Whether a forced deload is currently in effect */
  inForcedDeload: boolean;
  /** Whether a forced rest window is currently in effect */
  inForcedRest: boolean;
}
