/**
 * server/storage.ts
 *
 * Single source of truth for database access. Implements the `IStorage` interface with Drizzle queries; every route + service goes through it so schema changes have one chokepoint.
 */

import { randomBytes } from "crypto";
import { db } from "./db";
import { nextProgramDay } from "@shared/program-day";
import { deficitBlockedByPathway } from "@shared/prenatal-nutrition";
import { canReadProgram, isChannelSessions, isLibraryProgram } from "@shared/program-access";
import { LIVE_FOLLOW_STATUSES } from "@shared/train-with";
import { eq, and, desc, asc, inArray, notInArray, isNotNull, isNull, sql, or, gte, lte, like, ilike } from "drizzle-orm";
import {
  exercises, programs, programWorkouts, programExercises,
  userPrograms, workoutLogs, setLogs, bodyComposition, dailyCheckIns,
  cardioProfiles, vo2TestResults, cardioPlans, creatineLogs, userProfiles, menstrualCycleLogs,
  labReports,
  type LabReport, type InsertLabReport,
  progressPhotos, recompSnapshots, nutritionLogs, exerciseSwaps, trainingRescheduleOverrides, dayResolutions,
  hydrationLogs, type HydrationLog, type InsertHydrationLog,
  foodCache, type FoodCache, type InsertFoodCache,
  athleticTests, type AthleticTest, type InsertAthleticTest,
  externalLoadSessions, type ExternalLoadSession, type InsertExternalLoadSession,
  userRehabProtocols, type UserRehabProtocol, type InsertUserRehabProtocol,
  coachAgentMessages, type CoachAgentMessage, type InsertCoachAgentMessage,
  mealPlans, shoppingLists, dietitianMessages,
  type MealPlan, type InsertMealPlan,
  type ShoppingList, type InsertShoppingList,
  type DietitianMessage, type InsertDietitianMessage,
  type PlanDay, type ShopCategories,
  commitmentContracts, commitmentContractSettlements,
  type CommitmentContract, type InsertCommitmentContract,
  type CommitmentContractSettlement, type InsertCommitmentContractSettlement,
  coachProfiles, coachClients, clientInvites, coachAssignments, coachAiReports, coachPayments, coachAlerts, coachBriefings,
  savedCoaches,
  type SavedCoach, type InsertSavedCoach,
  coachSessions,
  type CoachSession, type InsertCoachSession,
  coachAvailability,
  type CoachAvailability, type InsertCoachAvailability,
  coachRates, coachPromos, coachDiscountCodes, coachAccolades, coachCertifications,
  type CoachRate, type InsertCoachRate,
  type CoachPromo, type InsertCoachPromo,
  type CoachDiscountCode, type InsertCoachDiscountCode,
  type CoachAccolade, type InsertCoachAccolade,
  type CoachCertification, type InsertCoachCertification,
  systemMigrations,
  clientImports, clientImportRows, magicLinkTokens,
  type ClientImport, type InsertClientImport,
  type ClientImportRow, type InsertClientImportRow,
  type MagicLinkToken, type InsertMagicLinkToken,
  progressionSuggestions, clientProgramTargets, athleteProgressionModes, type AthleteProgressionMode, clientNotifications, aiNotifications,
  velocitySamples, loadVelocityProfiles,
  type VelocitySample, type InsertVelocitySample,
  type LoadVelocityProfile, type InsertLoadVelocityProfile,
  messageThreads, clientMessages, broadcasts, broadcastDeliveries,
  nonScaleVictories, microSessions, userSupplements, supplementLogs,
  supplementCatalog, supplementIntakeLogs,
  type SupplementCatalog, type InsertSupplementCatalog,
  type SupplementIntakeLog, type InsertSupplementIntakeLog,
  type Exercise, type InsertExercise,
  type Program, type InsertProgram,
  type ProgramWorkout, type InsertProgramWorkout,
  type ProgramExercise, type InsertProgramExercise,
  type UserProgram, type InsertUserProgram,
  type WorkoutLog, type InsertWorkoutLog,
  type SetLog, type InsertSetLog,
  type BodyComposition, type InsertBodyComposition,
  type DailyCheckIn, type InsertDailyCheckIn,
  type CardioProfile, type InsertCardioProfile,
  type Vo2TestResult, type InsertVo2TestResult,
  type CardioPlan, type InsertCardioPlan,
  type CreatineLog, type InsertCreatineLog,
  type UserProfile, type InsertUserProfile,
  type MenstrualCycleLog, type InsertMenstrualCycleLog,
  type ProgressPhoto, type InsertProgressPhoto,
  type RecompSnapshot, type InsertRecompSnapshot,
  type NutritionLog, type InsertNutritionLog,
  type ExerciseSwap, type InsertExerciseSwap,
  type TrainingRescheduleOverride, type InsertTrainingRescheduleOverride,
  type DayResolution, type InsertDayResolution,
  type CoachProfile, type InsertCoachProfile,
  type CoachClient, type InsertCoachClient,
  type ClientInvite, type InsertClientInvite,
  type CoachAssignment, type InsertCoachAssignment,
  type CoachAiReport, type InsertCoachAiReport,
  type CoachPayment, type InsertCoachPayment,
  type CoachAlert, type InsertCoachAlert,
  type CoachBriefing, type InsertCoachBriefing,
  type ProgressionSuggestion, type InsertProgressionSuggestion,
  type ClientProgramTarget, type InsertClientProgramTarget,
  type ClientNotification, type InsertClientNotification,
  type AiNotification, type InsertAiNotification, type AiNotificationCategory,
  type MessageThread, type InsertMessageThread,
  type ClientMessage, type InsertClientMessage,
  type Broadcast, type InsertBroadcast,
  type BroadcastDelivery,
  type NonScaleVictory, type InsertNonScaleVictory,
  type MicroSession, type InsertMicroSession,
  type UserSupplement, type InsertUserSupplement,
  type SupplementLog, type InsertSupplementLog,
  clinicalAssessments, clinicalAssessmentHistory,
  type ClinicalAssessment, type InsertClinicalAssessment,
  type ClinicalAssessmentHistory,
  videoAudits,
  type VideoAudit, type InsertVideoAudit,
  videoCoachUsage,
  type VideoCoachUsage,
  wearableConnections, biometrics, billingDunningEvents, wearableMetricPreferences,
  type WearableConnection, type InsertWearableConnection,
  type Biometric, type InsertBiometric,
  sleepLogs, type SleepLog, type InsertSleepLog,
  type WearableMetricPreference, type InsertWearableMetricPreference,
  type BillingDunningEvent, type InsertBillingDunningEvent,
  biomarkerPanels,
  biomarkerHistory,
  type BiomarkerPanel, type InsertBiomarkerPanel,
  affiliates, attributedSignups, commissionEvents, affiliatePayouts,
  type Affiliate, type InsertAffiliate,
  type AttributedSignup, type CommissionEvent, type AffiliatePayout,
  leads, type Lead, type InsertLead,
  coachCheckins, coachCheckinResponses,
  type CoachCheckin, type InsertCoachCheckin,
  type CoachCheckinResponse, type InsertCoachCheckinResponse,
  churnRiskSnapshots, type ChurnRiskSnapshot, type InsertChurnRiskSnapshot,
  energyAvailabilitySnapshots, type EnergyAvailabilitySnapshot, type InsertEnergyAvailabilitySnapshot,
  dailySynthesis, type DailySynthesisRow, type InsertDailySynthesis,
  planProposals, type PlanProposal, type InsertPlanProposal, type ProposalChange,
  rehabPainCheckins, type RehabPainCheckin, type InsertRehabPainCheckin,
  aclTestResults, type AclTestResult, type InsertAclTestResult,
  draPhaseRecords, type DraPhaseRecord, type InsertDraPhaseRecord,
  domingFlags, type DomingFlag, type InsertDomingFlag,
  creatineProtocols, type CreatineProtocol, type InsertCreatineProtocol,
  cueLibraryEntries, cueOverrides, cueVoicePrefs, ttsAudioCache,
  type CueLibraryEntry, type InsertCueLibraryEntry,
  type CueOverride, type InsertCueOverride,
  type CueVoicePrefs, type InsertCueVoicePrefs,
  type TtsAudioCache, type InsertTtsAudioCache,
  recoveryToolInventory, recoveryModalityCompletions, recoveryChatMessages,
  type RecoveryToolInventory, type InsertRecoveryToolInventory,
  type RecoveryModalityCompletion, type InsertRecoveryModalityCompletion,
  type RecoveryChatMessage, type InsertRecoveryChatMessage,
  recoveryRoutines,
  type RecoveryRoutine, type InsertRecoveryRoutine,
  painReports, exerciseAlternatives,
  type PainReport, type InsertPainReport,
  type ExerciseAlternative, type InsertExerciseAlternative,
  type PainModificationPlan, type PainOutcome,
  MEASURED_RMR_FRESHNESS_DAYS,
  coachingMemory, type CoachingMemory, type InsertCoachingMemory,
  userAchievements, type UserAchievement, type InsertUserAchievement,
  mentalPerformanceLogs, type MentalPerformanceLog, type InsertMentalPerformanceLog,
  competitionGoals, type CompetitionGoal, type InsertCompetitionGoal,
  progressShareTokens, type ProgressShareToken, type InsertProgressShareToken,
  coachGroups, type CoachGroup, type InsertCoachGroup,
  coachGroupMembers, type CoachGroupMember, type InsertCoachGroupMember,
  videoReviewComments, type VideoReviewComment, type InsertVideoReviewComment,
  pelvicFloorLogs, type PelvicFloorLog, type InsertPelvicFloorLog,
  supplementWadaChecks, type SupplementWadaCheck, type InsertSupplementWadaCheck,
} from "@shared/schema";

// First-of-month UTC anchor (YYYY-MM-DD) used by coach pooled-AI billing
// cycles. Counters reset whenever the stored cycle no longer matches today's.
function currentMonthCycleStart(d: Date = new Date()): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}
/**
 * Set-history reads. `finishedOnly` leaves out sets from workouts that are
 * still in progress (`workout_logs.is_finished = false`): sets are saved as
 * they are logged, so without it today's unfinished session reads as the
 * athlete's "last session" and progression builds today's suggestion from
 * today's own first set.
 */
export interface SetHistoryOpts { finishedOnly?: boolean }
/**
 * Workout-history reads leave out discarded workouts (`workout_logs.discarded_at`
 * set by POST /api/workout-logs/:id/discard). Only the athlete's own data
 * export opts back in with `includeDiscarded`.
 */
export interface WorkoutLogReadOpts { includeDiscarded?: boolean }
const notDiscarded = isNull(workoutLogs.discardedAt);
/**
 * A session that happened: finished, or with at least one completed set.
 * Opening the workout screen creates a log, and that alone used to count as a
 * session in totals, streaks, adherence and the coach's view.
 */
const trained = or(
  eq(workoutLogs.isFinished, true),
  // Quick workouts are saved when they're done; older rows never set isFinished.
  eq(workoutLogs.sessionType, "micro"),
  sql`EXISTS (SELECT 1 FROM ${setLogs} s WHERE s.workout_log_id = ${workoutLogs.id} AND s.completed)`,
);

export interface IStorage {
  getExercises(): Promise<Exercise[]>;
  getExercise(id: number): Promise<Exercise | undefined>;
  createExercise(exercise: InsertExercise): Promise<Exercise>;
  updateExercise(id: number, data: Partial<Exercise>): Promise<Exercise>;
  /** The shared library, the moves this account brought in itself, and the moves in programs she trains (or, for a coach, her clients train). */
  getExercisesFor(userId: string | null): Promise<Exercise[]>;
  /** One move, if `getExercisesFor` would list it for this viewer. */
  getExerciseFor(userId: string | null, id: number): Promise<Exercise | undefined>;
  /** A move of the shared library by its exact name. */
  getExerciseByName(name: string): Promise<Exercise | undefined>;
  /** The library's move of that name (any case), or this account's own. */
  findExerciseFor(userId: string, name: string): Promise<Exercise | undefined>;
  updateExerciseGifUrl(id: number, gifUrl: string | null): Promise<void>;
  // Task #437 — wger catalog linkage. `patch` lets the matcher fill
  // description / instructions / secondaryMovers in the same write
  // when those fields are currently empty. Caller is responsible for
  // *not* overwriting curated copy.
  linkWgerExercise(id: number, wgerId: number, patch?: Partial<Exercise>): Promise<void>;
  getExerciseByWgerId(wgerId: number): Promise<Exercise | undefined>;
  // Curated, clinician-reviewed pathway flags. Pass `null` to mark the
  // exercise unreviewed (UI re-enables the keyword fallback). Pass `[]`
  // to mark it reviewed-and-safe. Pass `["postpartum","rehab"]` to flag
  // it for those pathways only. See `exercises.contraindicatedFor` in
  // shared/schema.ts for the full three-state contract.
  setExerciseContraindications(id: number, tags: string[] | null): Promise<Exercise | undefined>;
  getExerciseAlternatives(exerciseId: number): Promise<ExerciseAlternative[]>;
  createExerciseAlternative(data: InsertExerciseAlternative): Promise<ExerciseAlternative>;

  /** The shared library only (catalog), never an athlete's own program. */
  getPrograms(): Promise<Program[]>;
  /** The library plus programs she owns or is on (`shared/program-access.ts`). */
  getProgramsVisibleTo(userId: string): Promise<Program[]>;
  /** The program, if `viewerId` (null = anonymous) may read it; else undefined. */
  getReadableProgram(viewerId: string | null, id: number): Promise<Program | undefined>;
  /** Whether she has a user_programs row for the program. */
  isUserOnProgram(userId: string, programId: number): Promise<boolean>;
  getProgram(id: number): Promise<Program | undefined>;
  createProgram(program: InsertProgram): Promise<Program>;

  getProgramWorkouts(programId: number): Promise<ProgramWorkout[]>;
  getProgramWorkout(id: number): Promise<ProgramWorkout | undefined>;
  createProgramWorkout(workout: InsertProgramWorkout): Promise<ProgramWorkout>;

  getProgramExercises(programWorkoutId: number): Promise<ProgramExercise[]>;
  createProgramExercise(exercise: InsertProgramExercise): Promise<ProgramExercise>;
  // Bulk join used by /api/programs/pathway-compatibility — one row per
  // (program, exercise) tuple across the entire library so the pathway
  // screen can run in a single round-trip instead of N+1 queries per
  // program → workouts → exercises.
  getProgramExerciseScreeningRows(programIds?: number[]): Promise<Array<{
    programId: number;
    exerciseId: number;
    name: string;
    muscleGroup: string;
    description: string | null;
    contraindicatedFor: string[] | null;
  }>>;

  getActiveUserProgram(userId: string): Promise<UserProgram | undefined>;
  getUserPrograms(userId: string): Promise<UserProgram[]>;
  getUserProgram(id: number): Promise<UserProgram | undefined>;
  createUserProgram(userProgram: InsertUserProgram): Promise<UserProgram>;
  updateUserProgram(id: number, data: Partial<UserProgram>): Promise<UserProgram>;
  deactivateAllUserPrograms(userId: string): Promise<void>;

  getWorkoutLogs(userProgramId: number): Promise<WorkoutLog[]>;
  getAllWorkoutLogs(userId: string, opts?: WorkoutLogReadOpts): Promise<WorkoutLog[]>;
  getWorkoutLogsSince(userId: string, sinceDate: Date): Promise<WorkoutLog[]>;
  getWorkoutLog(id: number): Promise<WorkoutLog | undefined>;
  createWorkoutLog(log: InsertWorkoutLog): Promise<WorkoutLog>;
  updateWorkoutLog(id: number, data: Partial<WorkoutLog>): Promise<WorkoutLog>;
  /**
   * Atomically move an in-progress log to finished (or, with `discard`, to
   * finished + discarded). True only for the one call that made the
   * transition (with `fields` saved in the same statement); undefined if it
   * was already finished or discarded. Completion side effects key off this,
   * so a second or concurrent Finish is a no-op.
   */
  closeWorkoutLogOnce(id: number, opts?: { discard?: boolean; fields?: Partial<WorkoutLog>; advanceProgramOf?: string }): Promise<WorkoutLog | undefined>;
  // Task #357 — most recent unfinished workout log for the user, used by the
  // dashboard Resume CTA and the workout page's auto-resume flow. Returns
  // undefined when there's nothing to resume.
  getInProgressWorkoutLog(userId: string): Promise<WorkoutLog | undefined>;

  getSetLog(id: number): Promise<SetLog | undefined>;
  getSetLogs(workoutLogId: number): Promise<SetLog[]>;
  getAllSetLogs(userId: string): Promise<SetLog[]>;
  createSetLog(log: InsertSetLog & { loadCapPct?: number | null }): Promise<SetLog>;
  saveSetLog(log: InsertSetLog & { loadCapPct?: number | null }): Promise<{ set: SetLog; replaced: boolean }>;
  updateSetLog(id: number, data: Partial<SetLog>): Promise<SetLog>;
  getLastSetLogs(exerciseId: number, userId: string, opts?: SetHistoryOpts): Promise<SetLog[]>;
  getExerciseSetHistory(exerciseId: number, userId: string, opts?: SetHistoryOpts): Promise<SetLog[]>;
  getSetLogsByWorkoutLogIds(exerciseId: number, workoutLogIds: number[]): Promise<SetLog[]>;

  getBodyCompositionEntries(userId: string): Promise<BodyComposition[]>;
  createBodyComposition(entry: InsertBodyComposition): Promise<BodyComposition>;
  deleteBodyComposition(id: number, userId: string): Promise<void>;

  getDailyCheckIns(userId: string): Promise<DailyCheckIn[]>;
  getRecentCheckIns(userId: string, days: number): Promise<DailyCheckIn[]>;
  getLatestCheckIn(userId: string): Promise<DailyCheckIn | undefined>;
  createDailyCheckIn(entry: InsertDailyCheckIn): Promise<DailyCheckIn>;
  deleteDailyCheckIn(id: number, userId: string): Promise<void>;

  // Task #371 — Recovery Hub
  getRecoveryToolInventory(userId: string): Promise<RecoveryToolInventory | undefined>;
  upsertRecoveryToolInventory(data: InsertRecoveryToolInventory): Promise<RecoveryToolInventory>;
  getRecoveryCompletionsForDate(userId: string, date: string): Promise<RecoveryModalityCompletion[]>;
  getRecoveryCompletionsSince(userId: string, sinceDate: string): Promise<RecoveryModalityCompletion[]>;
  // Task #378 — distinct YYYY-MM-DD completion dates for an athlete in
  // descending order (most recent first). Used to compute the
  // current-streak length without bounding the lookup window.
  getRecoveryCompletionDatesDesc(userId: string): Promise<string[]>;
  upsertRecoveryCompletion(data: InsertRecoveryModalityCompletion): Promise<RecoveryModalityCompletion>;
  deleteRecoveryCompletion(userId: string, modalityId: string, completedDate: string): Promise<void>;
  getRecoveryChatMessages(userId: string, limit?: number): Promise<RecoveryChatMessage[]>;
  appendRecoveryChatMessage(data: InsertRecoveryChatMessage): Promise<RecoveryChatMessage>;
  clearRecoveryChat(userId: string): Promise<void>;
  // Task #377 — saved athlete-authored modality bundles.
  getRecoveryRoutines(userId: string): Promise<RecoveryRoutine[]>;
  createRecoveryRoutine(data: InsertRecoveryRoutine): Promise<RecoveryRoutine>;
  deleteRecoveryRoutine(userId: string, id: number): Promise<void>;

  getCardioProfile(userId: string): Promise<CardioProfile | undefined>;
  upsertCardioProfile(data: InsertCardioProfile): Promise<CardioProfile>;
  createVo2TestResult(data: InsertVo2TestResult): Promise<Vo2TestResult>;
  getVo2TestResults(userId: string): Promise<Vo2TestResult[]>;
  getActiveCardioPlan(userId: string): Promise<CardioPlan | undefined>;
  createCardioPlan(data: InsertCardioPlan): Promise<CardioPlan>;
  getCardioPlans(userId: string): Promise<CardioPlan[]>;

  getCreatineLogs(userId: string): Promise<CreatineLog[]>;
  getCreatineDoses(userId: string): Promise<Array<{ logDate: string; doseG: number }>>;
  getCreatineLogByDate(logDate: string, userId: string): Promise<CreatineLog | undefined>;
  upsertCreatineLog(data: InsertCreatineLog): Promise<CreatineLog>;
  deleteCreatineLog(id: number, userId: string): Promise<boolean>;
  getCreatineProtocol(userId: string): Promise<CreatineProtocol | undefined>;
  upsertCreatineProtocol(data: InsertCreatineProtocol): Promise<CreatineProtocol>;

  getUserProfile(userId: string): Promise<UserProfile | undefined>;
  getUserProfileByCalendarToken(token: string): Promise<UserProfile | undefined>;
  ensureCalendarFeedToken(userId: string): Promise<string>;
  upsertUserProfile(data: InsertUserProfile): Promise<UserProfile>;

  // Task #270 — Menstrual cycle logs (athlete opt-in only).
  setCycleOptIns(userId: string, opts: { trackingOptIn: boolean; coachShareOptIn: boolean }): Promise<UserProfile>;
  upsertMenstrualCycleLog(data: InsertMenstrualCycleLog): Promise<MenstrualCycleLog>;
  getMenstrualCycleLogs(userId: string, opts?: { sinceDate?: string; limit?: number }): Promise<MenstrualCycleLog[]>;
  getLatestMenstrualCycleLog(userId: string): Promise<MenstrualCycleLog | undefined>;
  getLatestMenstrualPeriodStart(userId: string): Promise<{ periodStartDate: string; cycleLengthDays: number } | undefined>;

  getProgressPhotos(userId: string): Promise<ProgressPhoto[]>;
  getProgressPhoto(id: number): Promise<ProgressPhoto | undefined>;
  createProgressPhoto(data: InsertProgressPhoto): Promise<ProgressPhoto>;
  updateProgressPhoto(id: number, data: Partial<ProgressPhoto>): Promise<ProgressPhoto>;
  deleteProgressPhoto(id: number, userId: string): Promise<void>;

  getRecompSnapshots(userId: string): Promise<RecompSnapshot[]>;
  createRecompSnapshot(data: InsertRecompSnapshot): Promise<RecompSnapshot>;

  getNutritionLogsByDate(logDate: string, userId: string): Promise<NutritionLog[]>;
  getAllNutritionLogs(userId: string): Promise<NutritionLog[]>;
  getHydrationLogsForDate(userId: string, logDate: string): Promise<HydrationLog[]>;
  addHydrationLog(data: InsertHydrationLog): Promise<HydrationLog>;
  deleteHydrationLog(userId: string, id: number): Promise<void>;
  getCachedFood(source: string, externalId: string): Promise<FoodCache | undefined>;
  searchCachedFoods(query: string, limit?: number): Promise<FoodCache[]>;
  upsertFoodCache(data: InsertFoodCache): Promise<FoodCache>;
  addAthleticTest(data: InsertAthleticTest): Promise<AthleticTest>;
  getAthleticTests(userId: string, opts?: { testType?: string; limit?: number }): Promise<AthleticTest[]>;
  deleteAthleticTest(userId: string, id: number): Promise<void>;
  addExternalLoadSession(data: InsertExternalLoadSession): Promise<ExternalLoadSession>;
  getExternalLoadSessions(userId: string, limit?: number): Promise<ExternalLoadSession[]>;
  deleteExternalLoadSession(userId: string, id: number): Promise<void>;
  addCoachAgentMessage(data: InsertCoachAgentMessage): Promise<CoachAgentMessage>;
  getCoachAgentMessages(userId: string, limit?: number): Promise<CoachAgentMessage[]>;
  clearCoachAgentThread(userId: string): Promise<void>;
  startRehabProtocol(data: InsertUserRehabProtocol): Promise<UserRehabProtocol>;
  getActiveRehabProtocol(userId: string): Promise<UserRehabProtocol | undefined>;
  getRehabProtocolHistory(userId: string, limit?: number): Promise<UserRehabProtocol[]>;
  updateRehabProtocol(userId: string, id: number, patch: Partial<UserRehabProtocol>): Promise<UserRehabProtocol | undefined>;
  createNutritionLog(data: InsertNutritionLog): Promise<NutritionLog>;
  deleteNutritionLog(id: number, userId: string): Promise<void>;
  getNutritionLogsBetween(userId: string, startDate: string, endDate: string): Promise<NutritionLog[]>;

  // Task #419 — Commitment Contract Staking
  getActiveCommitmentContract(userId: string): Promise<CommitmentContract | undefined>;
  getCommitmentContract(id: number): Promise<CommitmentContract | undefined>;
  getCommitmentContractByCheckoutSession(sessionId: string): Promise<CommitmentContract | undefined>;
  getCommitmentContractsForUser(userId: string): Promise<CommitmentContract[]>;
  getCommitmentContractsForCoach(coachUserId: string): Promise<CommitmentContract[]>;
  getCommitmentContractsDueForSettlement(now: Date): Promise<CommitmentContract[]>;
  createCommitmentContract(data: InsertCommitmentContract & { status?: string }): Promise<CommitmentContract>;
  updateCommitmentContract(id: number, data: Partial<CommitmentContract>): Promise<CommitmentContract>;
  // Conditional status transition: only flips when current status matches
  // `expectedStatus`. Returns the row if updated, or undefined if some
  // other writer already moved the contract on. Used by cancel +
  // reconcile routes to plug the webhook race window without relying on
  // app-level "check then write" sequencing.
  transitionCommitmentContractStatus(id: number, expectedStatus: string, data: Partial<CommitmentContract>): Promise<CommitmentContract | undefined>;
  getCommitmentContractSettlements(contractId: number): Promise<CommitmentContractSettlement[]>;
  createCommitmentContractSettlement(data: InsertCommitmentContractSettlement): Promise<CommitmentContractSettlement | null>;

  // Task #361 — Persisted dietitian / meal plan / shopping list ─────
  getMealPlan(userId: string): Promise<MealPlan | undefined>;
  upsertMealPlan(userId: string, days: PlanDay[], source?: string): Promise<MealPlan>;
  getShoppingList(userId: string): Promise<ShoppingList | undefined>;
  upsertShoppingList(userId: string, data: {
    mode?: string;
    categories?: ShopCategories;
    checkedKeys?: string[];
    mealPlanId?: number | null;
    source?: string;
  }): Promise<ShoppingList>;
  getDietitianMessages(userId: string, limit?: number): Promise<DietitianMessage[]>;
  appendDietitianMessage(data: InsertDietitianMessage): Promise<DietitianMessage>;
  clearDietitianMessages(userId: string): Promise<void>;
  updateDietaryPreferences(userId: string, prefs: string[], restrictions: string[]): Promise<UserProfile>;

  updateUserSubscriptionTier(userId: string, tier: string): Promise<UserProfile>;
  updateAthleteBilling(userId: string, data: Partial<{
    subscriptionTier: string;
    subscriptionStatus: string;
    billingInterval: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: Date | null;
    trialEndsAt: Date | null;
    subscriptionPausedUntil: Date | null;
    grandfatheredPricing: boolean;
  }>): Promise<UserProfile>;
  findAthleteByStripeCustomerId(customerId: string): Promise<UserProfile | undefined>;
  recordFormCheck(userId: string): Promise<UserProfile>;

  // Task #274 — Fat Loss dynamic-TDEE recalibration. Returns a discriminated
  // result so the caller can decide whether to surface a banner / push a
  // client notification. The "stale" check is internal to the helper:
  //   • Skipped (returns { recalibrated:false }) unless the athlete is on a
  //     Fat Loss path (pathway === "fatLoss" OR goalType / goalSubType
  //     indicates fat loss) AND has a recommendedCalories baseline AND has
  //     all of {age, sex, height} on file.
  //   • Skipped if the latest body-comp entry is ≤14 days newer than the
  //     weight the current target was based on (cadence guard).
  //   • Skipped if the latest weight is within 1 lb of the prior baseline
  //     (no-op recompute would yield ~0 calorie change and create banner
  //     spam).
  // When it does fire, the helper writes the new recommendedCalories /
  // recommendedProteinG / recommendedCarbsG / recommendedFatG plus the
  // tracking columns (fatLossTargetWeightLb, fatLossTargetSetAt) and the
  // current weight on user_profiles, and returns enough context to render
  // the "Updated for your new weight — target adjusted from X to Y kcal"
  // toast.
  recalibrateFatLossTargetIfDue(userId: string, opts?: { force?: boolean }): Promise<{
    recalibrated: boolean;
    reason?: "not-fat-loss" | "missing-inputs" | "no-baseline" | "too-soon" | "no-new-weight";
    previousCalories?: number;
    newCalories?: number;
    previousWeightLb?: number;
    newWeightLb?: number;
    daysSinceLastTarget?: number;
  }>;

  getVideoCoachUsageCount(userId: string, usageDate: string): Promise<number>;
  hasVideoCoachUsageHistory(userId: string): Promise<boolean>;
  incrementVideoCoachUsageIfUnderLimit(userId: string, usageDate: string, limit: number): Promise<number | null>;
  refundVideoCoachUsage(userId: string, usageDate: string): Promise<void>;
  // Aggregate per-day video-coach usage rows for a set of users since the
  // given date (inclusive, YYYY-MM-DD UTC). Used by the coach roster usage
  // dashboard to roll up last-7-days counts and cap-hit days.
  getVideoCoachUsageForUsersSince(userIds: string[], sinceDate: string): Promise<VideoCoachUsage[]>;
  // All-users variant for the admin view of the AI usage dashboard. Returns
  // every video_coach_usage row with usageDate >= sinceDate, regardless of
  // coach assignment, so platform admins can spot abuse outside any roster.
  getAllVideoCoachUsageSince(sinceDate: string): Promise<VideoCoachUsage[]>;

  getExerciseSwaps(userProgramId: number, userId: string): Promise<ExerciseSwap[]>;
  createExerciseSwap(data: InsertExerciseSwap): Promise<ExerciseSwap>;
  deleteExerciseSwap(id: number, userId: string): Promise<void>;
  deleteExerciseSwapByProgramExercise(programExerciseId: number, userProgramId: number, userId: string): Promise<void>;
  // The swap in effect for this slot on her active program, if any.
  getActiveSwapForSlot(userId: string, programExerciseId: number): Promise<ExerciseSwap | undefined>;
  // Task #413 — coach view: most recent swaps across an athlete's
  // programs so the client-detail panel can surface "Equipment-aware
  // swaps this week" without joining swaps to every workout log.
  getRecentExerciseSwapsForUser(userId: string, limit: number): Promise<ExerciseSwap[]>;
  // Task #385 — Training calendar reschedule overrides (athlete-only).
  getTrainingRescheduleOverrides(userId: string, userProgramId: number): Promise<TrainingRescheduleOverride[]>;
  upsertTrainingRescheduleOverride(data: InsertTrainingRescheduleOverride): Promise<TrainingRescheduleOverride>;
  deleteTrainingRescheduleOverride(userId: string, userProgramId: number, dateKey: string): Promise<void>;

  // Task #412 — Ghost Mode auto-resolved missed days.
  upsertDayResolution(data: InsertDayResolution): Promise<DayResolution>;
  getDayResolutions(userId: string, sinceDate: string): Promise<DayResolution[]>;
  getDayResolution(userId: string, resolutionDate: string): Promise<DayResolution | undefined>;
  setDayResolutionCoachOverride(userId: string, resolutionDate: string, coachUserId: string): Promise<DayResolution | undefined>;

  getCoachProfile(coachUserId: string): Promise<CoachProfile | undefined>;
  getCoachProfileBySlug(slug: string): Promise<CoachProfile | undefined>;
  getCoachForClient(clientUserId: string): Promise<CoachProfile | undefined>;
  upsertCoachProfile(data: InsertCoachProfile): Promise<CoachProfile>;
  completeCoachOnboardingIfPending(coachUserId: string): Promise<CoachProfile | null>;
  backfillCoachOnboarding(): Promise<void>;
  hasRanMigration(key: string): Promise<boolean>;
  markMigrationRan(key: string): Promise<void>;
  getCoachClients(coachUserId: string): Promise<CoachClient[]>;
  getCoachClient(coachUserId: string, clientUserId: string): Promise<CoachClient | undefined>;
  updateCoachClient(coachUserId: string, clientUserId: string, data: Partial<{ notes: string | null; checkinTemplateNote: string | null }>): Promise<CoachClient | undefined>;
  addCoachClient(data: InsertCoachClient): Promise<CoachClient>;
  moveClientIntoCoachApp(coachUserId: string, clientUserId: string): Promise<void>;
  tryAddCoachClientAtomic(
    coachUserId: string,
    clientUserId: string,
    limit: number,
    joinedVia?: "app" | "found_coach",
  ): Promise<
    | { ok: true; rel: CoachClient; count: number; alreadyJoined: boolean }
    | { ok: false; count: number; limit: number }
  >;
  removeCoachClient(coachUserId: string, clientUserId: string): Promise<void>;
  getClientCoach(clientUserId: string): Promise<CoachClient | undefined>;
  createClientInvite(data: InsertClientInvite): Promise<ClientInvite>;
  getClientInvite(token: string): Promise<ClientInvite | undefined>;
  acceptClientInvite(token: string, clientUserId: string): Promise<ClientInvite>;
  upgradeUserToCoach(userId: string): Promise<UserProfile>;

  createCoachAssignment(data: InsertCoachAssignment): Promise<CoachAssignment>;
  getCoachAssignments(coachUserId: string, clientUserId: string): Promise<CoachAssignment[]>;
  getClientAssignments(clientUserId: string): Promise<CoachAssignment[]>;
  markAssignmentSeen(id: number): Promise<CoachAssignment>;
  deactivateCoachAssignment(id: number, coachUserId: string): Promise<void>;

  createCoachAiReport(data: InsertCoachAiReport): Promise<CoachAiReport>;
  getCoachAiReports(coachUserId: string, clientUserId: string): Promise<CoachAiReport[]>;
  getCoachAiReport(id: number): Promise<CoachAiReport | undefined>;
  getCoachAiReportByToken(token: string): Promise<CoachAiReport | undefined>;
  updateCoachAiReportNotes(id: number, coachUserId: string, notes: string): Promise<CoachAiReport>;

  createCoachPayment(data: InsertCoachPayment): Promise<CoachPayment>;
  getCoachPayments(coachUserId: string): Promise<CoachPayment[]>;
  getCoachPaymentsCount(coachUserId: string): Promise<number>;

  // Task #273 — Churn risk snapshots (persisted, one row per coach+client).
  upsertChurnRiskSnapshot(data: InsertChurnRiskSnapshot): Promise<ChurnRiskSnapshot>;
  getChurnRiskSnapshotsForCoach(coachUserId: string): Promise<ChurnRiskSnapshot[]>;
  getChurnRiskSnapshot(coachUserId: string, clientUserId: string): Promise<ChurnRiskSnapshot | undefined>;

  // Task #276 — Energy Availability rolling-window snapshots (one row per
  // user per local calendar date). Persisted by the EA service so the alert
  // engine, coach trend chart, and downstream rules can read historical
  // tier without recomputing 7 days of intake.
  upsertEnergyAvailabilitySnapshot(data: InsertEnergyAvailabilitySnapshot): Promise<EnergyAvailabilitySnapshot>;
  getEnergyAvailabilitySnapshots(userId: string, limit?: number): Promise<EnergyAvailabilitySnapshot[]>;
  getLatestEnergyAvailabilitySnapshot(userId: string): Promise<EnergyAvailabilitySnapshot | undefined>;
  upsertDailySynthesis(data: InsertDailySynthesis): Promise<DailySynthesisRow>;
  getDailySynthesis(userId: string, date: string): Promise<DailySynthesisRow | undefined>;
  getLatestDailySynthesis(userId: string): Promise<DailySynthesisRow | undefined>;

  createCoachAlert(data: InsertCoachAlert): Promise<CoachAlert>;
  getCoachAlerts(coachUserId: string, opts?: { unseenOnly?: boolean; openOnly?: boolean; limit?: number }): Promise<CoachAlert[]>;
  markCoachAlertSeen(id: number, coachUserId: string): Promise<CoachAlert>;
  resolveCoachAlert(id: number, coachUserId: string, resolution?: string): Promise<CoachAlert>;
  snoozeCoachAlert(id: number, coachUserId: string, until: Date): Promise<CoachAlert>;
  bulkUpdateCoachAlerts(
    coachUserId: string,
    alertIds: number[],
    action: { type: "snooze"; until: Date } | { type: "resolve"; resolution?: string },
  ): Promise<CoachAlert[]>;
  findOpenAlertByTypeClient(coachUserId: string, clientUserId: string, type: string): Promise<CoachAlert | undefined>;
  findOpenAlertBySessionId(coachUserId: string, sessionId: number, type: string): Promise<CoachAlert | undefined>;

  // Task #266 — Biomarker panels (coach-entered lab results)
  createBiomarkerPanel(data: InsertBiomarkerPanel): Promise<BiomarkerPanel>;
  getBiomarkerPanels(clientUserId: string): Promise<BiomarkerPanel[]>;
  getLatestBiomarkerPanel(clientUserId: string): Promise<BiomarkerPanel | undefined>;
  getLatestBiomarkerPanelsForClients(clientUserIds: string[]): Promise<Map<string, BiomarkerPanel>>;

  // Task #415 — Healthspan biomarker history (longitudinal store).
  // Upsert is keyed on (userId, key, observedDate) so re-confirming a lab
  // updates the value rather than appending a duplicate row.
  upsertBiomarkerHistory(data: {
    userId: string; key: string; value: number; unit: string;
    observedDate: string; source: string;
    labReportId?: number | null; biomarkerPanelId?: number | null;
    notes?: string | null;
  }): Promise<void>;
  getBiomarkerHistory(userId: string, key: string, sinceDate?: string): Promise<Array<{
    id: number; key: string; value: number; unit: string;
    observedDate: string; source: string;
    labReportId: number | null; biomarkerPanelId: number | null;
  }>>;
  // Source provenance (labReportId / biomarkerPanelId) is part of the
  // contract so dashboard cards can render accurate source labels.
  getAllBiomarkerHistory(userId: string, sinceDate?: string): Promise<Array<{
    id: number; key: string; value: number; unit: string;
    observedDate: string; source: string;
    labReportId: number | null; biomarkerPanelId: number | null;
  }>>;
  deleteBiomarkerPanel(id: number): Promise<void>;

  // Task #344 — Lab & Test report uploads.
  createLabReport(data: InsertLabReport): Promise<LabReport>;
  updateLabReport(id: number, data: Partial<LabReport>): Promise<LabReport>;
  getLabReport(id: number): Promise<LabReport | undefined>;
  getLabReports(userId: string): Promise<LabReport[]>;
  deleteLabReport(id: number): Promise<void>;

  // Task #402 — Pain reports (interface surface for cross-engine use).
  getPainReports(userId: string, limit?: number): Promise<PainReport[]>;
  getRecentPainReports(userId: string, sinceDate: Date): Promise<PainReport[]>;
  getActivePainReports(userId: string): Promise<PainReport[]>;

  // Task #277 — Rehab pathway 24-hour pain rule + ACL Return-to-Sport gate
  upsertRehabPainCheckin(data: InsertRehabPainCheckin): Promise<RehabPainCheckin>;
  getRehabPainCheckins(userId: string, opts?: { limit?: number }): Promise<RehabPainCheckin[]>;
  getLatestRehabPainCheckin(userId: string): Promise<RehabPainCheckin | undefined>;
  getRehabPainCheckinByWorkout(userId: string, workoutLogId: number): Promise<RehabPainCheckin | undefined>;
  recordInSessionPain(userId: string, workoutLogId: number, level: number): Promise<RehabPainCheckin>;
  createAclTestResult(data: InsertAclTestResult): Promise<AclTestResult>;
  getAclTestResults(userId: string): Promise<AclTestResult[]>;
  // Task #269 — DRA pathway + phase tracking. setDraPhase mutates the
  // current phase on userProfiles AND writes a row in dra_phase_records
  // (transactional via two writes — acceptable because the audit table
  // is append-only and the worst-case is an orphaned phase change with
  // no log entry, which the UI surfaces as "no history yet").
  upsertRehabPathway(userId: string, pathway: string, opts?: { aclProtocol?: boolean }): Promise<UserProfile>;
  setDraPhase(userId: string, toPhase: number): Promise<UserProfile | undefined>;
  recordDraPhaseChange(data: InsertDraPhaseRecord): Promise<DraPhaseRecord>;
  getDraPhaseHistory(userId: string, opts?: { limit?: number }): Promise<DraPhaseRecord[]>;
  // Task #279 — Postpartum doming/sinking self-check log. Append-only;
  // coach view reads the last N. Always include the human-readable
  // exerciseName so the coach can read the log without joining exercises.
  recordDomingFlag(data: InsertDomingFlag): Promise<DomingFlag>;
  getRecentDomingFlags(userId: string, limit?: number): Promise<DomingFlag[]>;

  getCoachBriefingForDate(coachUserId: string, briefingDate: string): Promise<CoachBriefing | undefined>;
  upsertCoachBriefing(data: InsertCoachBriefing): Promise<CoachBriefing>;

  createProgressionSuggestion(data: InsertProgressionSuggestion): Promise<ProgressionSuggestion>;
  getProgressionSuggestionsForCoach(coachUserId: string, opts?: { status?: string; clientUserId?: string; limit?: number }): Promise<ProgressionSuggestion[]>;
  getProgressionSuggestion(id: number): Promise<ProgressionSuggestion | undefined>;
  updateProgressionSuggestion(id: number, coachUserId: string, data: Partial<ProgressionSuggestion>): Promise<ProgressionSuggestion>;
  findOpenSuggestion(coachUserId: string, clientUserId: string, programExerciseId: number | null, exerciseId: number): Promise<ProgressionSuggestion | undefined>;
  getActiveOverridesForUser(userId: string): Promise<ProgressionSuggestion[]>;
  getLastAppliedApreSuggestion(clientUserId: string, programExerciseId: number): Promise<ProgressionSuggestion | undefined>;
  markSuggestionApplied(id: number): Promise<void>;

  upsertClientProgramTarget(data: InsertClientProgramTarget): Promise<ClientProgramTarget>;
  getClientProgramTargets(clientUserId: string): Promise<ClientProgramTarget[]>;
  // Each target with the exercise it was computed for (its suggestion's lift,
  // else the slot's prescribed lift for a legacy row).
  getClientProgramTargetsWithExercise(clientUserId: string): Promise<Array<ClientProgramTarget & { exerciseId: number | null }>>;

  // ── Task #267 — APRE / VBT autoregulation ─────────────────────────────
  // Per-exercise progression mode override. `mode` is one of "rpe" | "apre-3"
  // | "apre-6" | "apre-10" | "vbt" — null clears it back to RPE default.
  getProgramExercise(id: number): Promise<ProgramExercise | undefined>;
  // Active client user ids who have this program assigned via userPrograms.
  // Used by coach-only mutation endpoints to check ownership / prevent IDOR.
  getActiveUserIdsForProgram(programId: number): Promise<string[]>;
  getAthleteProgressionModes(userId: string, programExerciseIds: number[]): Promise<AthleteProgressionMode[]>;
  setAthleteProgressionMode(userId: string, programExerciseId: number, mode: string | null, opts: { vbtMvtMps?: number | null; vbtTargetVelocityMps?: number | null; setByUserId: string }): Promise<AthleteProgressionMode>;
  // Manual velocity sample recording (one row per rep on a VBT-opted set).
  createVelocitySample(data: InsertVelocitySample): Promise<VelocitySample>;
  // All samples for a user × exercise, newest first, capped at `limit`.
  getRecentVelocitySamples(userId: string, exerciseId: number, limit?: number): Promise<VelocitySample[]>;
  // Cached LVP upsert + read.
  upsertLoadVelocityProfile(data: InsertLoadVelocityProfile): Promise<LoadVelocityProfile>;
  getLoadVelocityProfile(userId: string, exerciseId: number): Promise<LoadVelocityProfile | undefined>;

  createVideoAudit(data: InsertVideoAudit): Promise<VideoAudit>;
  getVideoAudit(id: number): Promise<VideoAudit | undefined>;
  getVideoAuditsForCoach(coachUserId: string): Promise<VideoAudit[]>;
  getVideoAuditsForAthlete(athleteUserId: string): Promise<VideoAudit[]>;
  updateVideoAudit(id: number, data: Partial<VideoAudit>): Promise<VideoAudit>;
  markVideoAuditSent(id: number, coachUserId: string): Promise<VideoAudit | undefined>;

  createClientNotification(data: InsertClientNotification): Promise<ClientNotification>;
  getClientNotifications(userId: string, opts?: { unreadOnly?: boolean; limit?: number }): Promise<ClientNotification[]>;
  markClientNotificationRead(id: number, userId: string): Promise<ClientNotification>;

  // Task #396 — AI Notifications Inbox
  upsertAiNotification(data: InsertAiNotification): Promise<AiNotification | null>;
  getAiNotifications(userId: string, opts?: {
    unreadOnly?: boolean;
    includeDismissed?: boolean;
    category?: AiNotificationCategory;
    limit?: number;
  }): Promise<AiNotification[]>;
  getAiNotificationUnreadCount(userId: string): Promise<number>;
  markAiNotificationRead(id: number, userId: string): Promise<AiNotification | undefined>;
  markAllAiNotificationsRead(userId: string): Promise<number>;
  dismissAiNotification(id: number, userId: string): Promise<AiNotification | undefined>;
  hasRecentAiNotification(userId: string, category: AiNotificationCategory, signalHash: string, withinDays: number): Promise<boolean>;

  // Task #401 — Supplement catalog + per-intake logs
  getSupplementCatalog(): Promise<SupplementCatalog[]>;
  getSupplementCatalogEntry(key: string): Promise<SupplementCatalog | undefined>;
  upsertSupplementCatalogEntry(data: InsertSupplementCatalog): Promise<SupplementCatalog>;
  getSupplementIntakesForDate(userId: string, dateYmd: string): Promise<SupplementIntakeLog[]>;
  getSupplementIntakesSince(userId: string, sinceDate: string): Promise<SupplementIntakeLog[]>;
  getSupplementIntake(id: number): Promise<SupplementIntakeLog | undefined>;
  markSupplementIntake(id: number, userId: string, status: "taken" | "skipped" | "missed"): Promise<SupplementIntakeLog | undefined>;
  markSupplementIntakeNotified(id: number): Promise<void>;
  claimSupplementIntakeForNotification(id: number): Promise<boolean>;

  createMessageThread(data: InsertMessageThread): Promise<MessageThread>;
  getMessageThread(id: number): Promise<MessageThread | undefined>;
  getMessageThreadsForCoach(coachUserId: string, opts?: { status?: string }): Promise<MessageThread[]>;
  getMessageThreadsForClient(clientUserId: string): Promise<MessageThread[]>;
  updateMessageThread(id: number, data: Partial<MessageThread>): Promise<MessageThread>;
  appendMessage(data: InsertClientMessage): Promise<ClientMessage>;
  getMessagesForThread(threadId: number): Promise<ClientMessage[]>;

  createBroadcast(data: InsertBroadcast): Promise<Broadcast>;
  getBroadcasts(coachUserId: string): Promise<Broadcast[]>;
  getBroadcast(id: number): Promise<Broadcast | undefined>;
  createBroadcastDeliveries(broadcastId: number, clientIds: string[]): Promise<void>;
  getBroadcastDeliveries(broadcastId: number): Promise<BroadcastDelivery[]>;
  getBroadcastDelivery(broadcastId: number, clientUserId: string): Promise<BroadcastDelivery | undefined>;
  markBroadcastOpened(broadcastId: number, clientUserId: string): Promise<void>;
  markBroadcastReplied(broadcastId: number, clientUserId: string, threadId: number): Promise<void>;
  getBroadcastsForClient(clientUserId: string): Promise<Array<Broadcast & { delivery: BroadcastDelivery }>>;

  createNonScaleVictory(data: InsertNonScaleVictory): Promise<NonScaleVictory | undefined>;
  getNonScaleVictories(userId: string, limit?: number): Promise<NonScaleVictory[]>;
  getNonScaleVictory(id: number): Promise<NonScaleVictory | undefined>;
  markNonScaleVictoryShared(id: number, userId: string): Promise<NonScaleVictory>;

  createMicroSession(data: InsertMicroSession): Promise<MicroSession>;
  getMicroSession(id: number, userId: string): Promise<MicroSession | undefined>;
  completeMicroSession(id: number, userId: string, workoutLogId: number): Promise<MicroSession>;
  getRecentMicroSessions(userId: string, limit?: number): Promise<MicroSession[]>;

  // Task #381 — Connected coaching team. Cross-domain proposed-update bundles.
  listPendingPlanProposals(userId: string): Promise<PlanProposal[]>;
  listAllPlanProposals(userId: string, opts?: { limit?: number }): Promise<PlanProposal[]>;
  getPlanProposal(id: number): Promise<PlanProposal | undefined>;
  createPlanProposal(data: InsertPlanProposal): Promise<PlanProposal>;
  // Mark older still-pending bundles for the same trigger source as
  // "superseded" so the athlete only ever sees the freshest bundle per
  // source row (e.g. re-confirming the same DEXA replaces the old bundle).
  supersedePendingProposalsForTrigger(userId: string, triggerRef: string): Promise<void>;
  // Broader supersede used when a globally-relevant trigger arrives
  // (body-comp save, profile edit) — older bundles are stale because
  // the engine inputs they were computed from have moved.
  supersedeAllPendingProposals(userId: string, exceptId?: number): Promise<void>;
  // Resolve a bundle. `resolution` is a per-change accept/reject map; the
  // accept handler runs each accepted change's `apply` directive in a
  // transaction-like loop and stamps the bundle as accepted/rejected.
  resolvePlanProposal(opts: {
    id: number;
    userId: string;
    resolvedBy: string;
    resolution: Record<string, "accepted" | "rejected">;
    note?: string | null;
  }): Promise<PlanProposal>;
  // True all-or-nothing multi-bundle resolve: every bundle commits in a
  // single transaction; any guard or apply failure rolls them all back.
  resolvePlanProposalsBatch(
    userId: string,
    resolvedBy: string,
    bundles: Array<{
      id: number;
      resolution: Record<string, "accepted" | "rejected">;
      note?: string | null;
    }>,
  ): Promise<PlanProposal[]>;

  getUserSupplements(userId: string): Promise<UserSupplement[]>;
  getUserSupplement(id: number): Promise<UserSupplement | undefined>;
  createUserSupplement(data: InsertUserSupplement): Promise<UserSupplement>;
  updateUserSupplement(id: number, userId: string, data: Partial<UserSupplement>): Promise<UserSupplement>;
  deleteUserSupplement(id: number, userId: string): Promise<void>;
  logSupplementTaken(data: InsertSupplementLog): Promise<SupplementLog | undefined>;
  getSupplementLogs(userSupplementId: number, sinceDate?: string): Promise<SupplementLog[]>;
  getRecentSupplementLogs(userId: string, sinceDate: string): Promise<SupplementLog[]>;

  getClinicalAssessments(userId: string): Promise<ClinicalAssessment[]>;
  getClinicalAssessment(userId: string, assessmentType: string): Promise<ClinicalAssessment | undefined>;
  upsertClinicalAssessment(data: InsertClinicalAssessment): Promise<ClinicalAssessment>;
  setAssessmentStatus(userId: string, assessmentType: string, status: string): Promise<ClinicalAssessment | undefined>;
  acknowledgeAssessmentDisqualifier(userId: string, assessmentType: string, clearedByUserId: string, note?: string | null, capturedVia?: string): Promise<ClinicalAssessment | undefined>;
  getClinicalAssessmentHistory(userId: string, assessmentType: string): Promise<ClinicalAssessmentHistory[]>;
  getClearanceHistory(userId: string, assessmentType: string): Promise<ClinicalAssessmentHistory[]>;

  // Bulk import wizard
  createClientImport(data: InsertClientImport): Promise<ClientImport>;
  getClientImport(id: number, coachUserId: string): Promise<ClientImport | undefined>;
  listClientImports(coachUserId: string): Promise<ClientImport[]>;
  updateClientImport(id: number, coachUserId: string, patch: Partial<InsertClientImport>): Promise<ClientImport | undefined>;
  deleteClientImport(id: number, coachUserId: string): Promise<boolean>;
  bulkInsertImportRows(rows: InsertClientImportRow[]): Promise<ClientImportRow[]>;
  deleteImportRows(importId: number): Promise<void>;
  getClientImportById(id: number): Promise<ClientImport | undefined>;
  getImportRows(importId: number): Promise<ClientImportRow[]>;
  getImportRow(id: number): Promise<ClientImportRow | undefined>;
  updateImportRow(id: number, patch: Partial<InsertClientImportRow>): Promise<ClientImportRow | undefined>;
  getDueImportRows(now: Date, limit?: number): Promise<ClientImportRow[]>;
  claimDueImportRows(now: Date, limit?: number): Promise<ClientImportRow[]>;
  claimScheduledImportRow(id: number): Promise<ClientImportRow | undefined>;
  // Magic link
  createMagicLinkToken(data: InsertMagicLinkToken): Promise<MagicLinkToken>;
  getMagicLinkToken(jti: string): Promise<MagicLinkToken | undefined>;
  consumeMagicLinkToken(jti: string, userId: string): Promise<MagicLinkToken | undefined>;

  // Wearables & biometrics
  listWearableConnections(userId: string): Promise<WearableConnection[]>;
  getWearableConnection(userId: string, provider: string): Promise<WearableConnection | undefined>;
  // Webhook routing — providers identify the user by their own external id
  // (Withings `userid`, Strava `owner_id`, Fitbit `ownerId`). This lets the
  // public webhook routes locate the local user without leaking a userId
  // into the callback URL.
  getWearableConnectionByExternal(provider: string, externalUserId: string): Promise<WearableConnection | undefined>;
  upsertWearableConnection(data: InsertWearableConnection): Promise<WearableConnection>;
  deleteWearableConnection(userId: string, provider: string): Promise<void>;

  upsertBiometric(data: InsertBiometric): Promise<Biometric>;
  getBiometricsForUser(userId: string, sinceDate?: string): Promise<Biometric[]>;
  getLatestBiometric(userId: string): Promise<Biometric | undefined>;

  // Task #398 — Sleep logs (canonical per-night row, wearable or manual).
  upsertSleepLog(data: InsertSleepLog): Promise<SleepLog>;
  getSleepLog(userId: string, date: string): Promise<SleepLog | undefined>;
  getLatestSleepLog(userId: string): Promise<SleepLog | undefined>;
  getSleepLogsSince(userId: string, sinceDate: string): Promise<SleepLog[]>;
  deleteSleepLog(userId: string, date: string): Promise<void>;

  // Wearable metric source-of-truth preferences
  listMetricPreferences(userId: string): Promise<WearableMetricPreference[]>;
  setMetricPreference(data: InsertWearableMetricPreference): Promise<WearableMetricPreference>;
  // Batch fetch of wearable connections across many users — used by the coach
  // command center to flag athletes whose syncs are failing.
  listWearableConnectionsForUsers(userIds: string[]): Promise<WearableConnection[]>;

  // Trainer billing
  updateCoachBilling(coachUserId: string, data: Partial<{
    billingTier: string;
    billingStatus: string;
    billingInterval: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: Date | null;
    clientSlotLimit: number;
    extraSeats: number;
    grandfatheredPricing: boolean;
  }>): Promise<CoachProfile>;
  getCoachClientCount(coachUserId: string): Promise<number>;
  // Active = client logged a workout in trailing N days. Inactive clients
  // don't count against the new tier cap and don't block invites.
  getCoachActiveClientCount(coachUserId: string, sinceDays: number): Promise<number>;
  // Per-roster latest workout timestamp (ms) for retention computations.
  // Returned as a Map keyed by clientUserId; null/missing = no workouts.
  // Single grouped query to avoid N+1 across the roster.
  getLastWorkoutTimestampsForCoachClients(coachUserId: string): Promise<Map<string, number>>;
  // Task #281 — Per-client workout timestamps (ms) within the trailing
  // `sinceDays` window. Used by computeCoachKpis to compute the rolling
  // 30/90-day churn rate AND a 6-period sparkline without N+1 reads. Single
  // SQL query joining coach_clients × workout_logs and grouping client-side.
  getCoachClientWorkoutTimestampsSince(
    coachUserId: string,
    sinceDays: number,
  ): Promise<Map<string, number[]>>;
  // Task #281 — Set the coach's editable gross-margin% (0..100, integer)
  // used as the multiplier in the LTV formula. Returns the updated profile
  // so the API handler can echo it back.
  updateCoachGrossMargin(coachUserId: string, grossMarginPct: number): Promise<CoachProfile | undefined>;
  // Pooled AI Video Coach usage (current monthly cycle).
  getCoachAiPool(coachUserId: string): Promise<{ cycleStart: string; used: number; overage: number }>;
  // Atomic check-and-increment of pooled AI usage for the current cycle.
  // Auto-rolls the cycle on first call of a new month. Returns the new used
  // count if a regular allocation was consumed, or null if the cap was hit
  // (caller must charge overage and then call incrementCoachAiOverage).
  incrementCoachAiPoolIfUnderCap(coachUserId: string, cap: number): Promise<{ used: number; cycleStart: string } | null>;
  // Bump the overage counter (after a successful Stripe overage charge).
  incrementCoachAiOverage(coachUserId: string): Promise<{ used: number; overage: number; cycleStart: string }>;
  recordDunningEvent(data: InsertBillingDunningEvent): Promise<BillingDunningEvent | null>;

  // ── Affiliate program ──
  getAffiliateById(id: number): Promise<Affiliate | undefined>;
  getAffiliateByUserId(userId: string): Promise<Affiliate | undefined>;
  getAffiliateByCode(code: string): Promise<Affiliate | undefined>;
  createAffiliate(data: InsertAffiliate): Promise<Affiliate>;
  updateAffiliate(id: number, data: Partial<Affiliate>): Promise<Affiliate>;
  listAffiliates(opts?: { status?: string; limit?: number }): Promise<Affiliate[]>;
  getAttributedSignupByReferred(referredUserId: string): Promise<AttributedSignup | undefined>;
  markAttributedSignupFirstPaid(id: number, at: Date): Promise<void>;
  listAffiliatePayouts(affiliateId: number): Promise<AffiliatePayout[]>;
  listCommissionEvents(affiliateId: number, limit?: number): Promise<CommissionEvent[]>;

  // ── Marketing leads (public landing email capture) ──
  createLead(data: InsertLead): Promise<Lead>;
  getLeadByEmail(email: string): Promise<Lead | undefined>;
  listLeads(opts?: { limit?: number }): Promise<Lead[]>;

  createCoachCheckin(data: InsertCoachCheckin): Promise<CoachCheckin>;
  getCoachCheckin(id: number): Promise<CoachCheckin | undefined>;
  listCoachCheckinsForAthlete(coachUserId: string, athleteUserId: string): Promise<CoachCheckin[]>;
  getPendingCheckinsForAthlete(athleteUserId: string): Promise<CoachCheckin[]>;
  /** Ending coaching: her unanswered check-ins from that coach are withdrawn. */
  dismissPendingCheckins(coachUserId: string, athleteUserId: string): Promise<void>;
  updateCoachCheckin(id: number, data: Partial<CoachCheckin>): Promise<CoachCheckin>;
  createCoachCheckinResponse(data: InsertCoachCheckinResponse): Promise<CoachCheckinResponse>;
  getCheckinResponse(checkinId: number): Promise<CoachCheckinResponse | undefined>;

  // ── Coach marketplace / directory ──
  getPublicCoaches(opts?: {
    q?: string;
    style?: string;
    specialties?: string[];
    pronouns?: string;
  }): Promise<Array<{
    coachUserId: string;
    businessName: string | null;
    slug: string | null;
    logoUrl: string | null;
    tagline: string | null;
    specialties: string[];
    coachingStyle: string | null;
    sessionRateCents: number | null;
    location: string | null;
    pronouns: string | null;
    yearsExperience: number | null;
  }>>;
  saveCoach(athleteUserId: string, coachUserId: string): Promise<SavedCoach>;
  unsaveCoach(athleteUserId: string, coachUserId: string): Promise<void>;
  getSavedCoachIds(athleteUserId: string): Promise<string[]>;
  getSavedCoachProfiles(athleteUserId: string): Promise<Array<{
    coachUserId: string;
    businessName: string | null;
    slug: string | null;
    logoUrl: string | null;
    tagline: string | null;
    specialties: string[];
    coachingStyle: string | null;
    sessionRateCents: number | null;
    location: string | null;
    pronouns: string | null;
    yearsExperience: number | null;
    savedAt: Date | null;
  }>>;

  // Coach Sessions
  createCoachSession(data: InsertCoachSession): Promise<CoachSession>;
  getCoachSessionById(id: number): Promise<CoachSession | undefined>;
  getSessionsForAthlete(athleteUserId: string): Promise<CoachSession[]>;
  getSessionsForCoach(coachUserId: string): Promise<CoachSession[]>;
  getSessionsForCoachInRange(coachUserId: string, from: Date, to: Date): Promise<CoachSession[]>;
  // Returns confirmed/requested sessions across all coaches whose
  // scheduledAt falls inside [from, to]. Used by the reminder scheduler.
  getUpcomingSessionsForReminder(from: Date, to: Date): Promise<CoachSession[]>;
  // Atomically appends an interval key (e.g. "1440") to remindersSent only
  // if it isn't already present. Returns the updated row when the marker was
  // newly added, or undefined when it had already been recorded — this is the
  // dedupe guard that ensures each interval fires at most once per session.
  markCoachSessionReminderSent(id: number, intervalKey: string): Promise<CoachSession | undefined>;
  // Compensating action: removes a previously-claimed interval key from
  // remindersSent so the next sweep can retry. Used when notification
  // dispatch fails after the dedupe marker has already been claimed.
  unmarkCoachSessionReminderSent(id: number, intervalKey: string): Promise<void>;
  findCoachSessionConflicts(
    coachUserId: string,
    scheduledAt: Date,
    durationMinutes: number,
    excludeSessionId?: number,
  ): Promise<CoachSession[]>;
  updateCoachSession(id: number, data: Partial<CoachSession>): Promise<CoachSession>;

  // Coach Availability
  getCoachAvailability(coachUserId: string): Promise<CoachAvailability[]>;
  setCoachAvailability(coachUserId: string, slots: InsertCoachAvailability[]): Promise<CoachAvailability[]>;

  // ── Task #195: Coach pricing & credentials ─────────────────────────────────
  // Rates
  listCoachRates(coachUserId: string): Promise<CoachRate[]>;
  createCoachRate(data: InsertCoachRate): Promise<CoachRate>;
  updateCoachRate(id: number, coachUserId: string, data: Partial<InsertCoachRate>): Promise<CoachRate | undefined>;
  deleteCoachRate(id: number, coachUserId: string): Promise<boolean>;
  // Promos
  listCoachPromos(coachUserId: string): Promise<CoachPromo[]>;
  // Returns the single most recent active promo whose [startsAt..endsAt]
  // window contains "now". Used by the public landing page.
  getActiveCoachPromo(coachUserId: string): Promise<CoachPromo | undefined>;
  createCoachPromo(data: InsertCoachPromo): Promise<CoachPromo>;
  updateCoachPromo(id: number, coachUserId: string, data: Partial<InsertCoachPromo>): Promise<CoachPromo | undefined>;
  deleteCoachPromo(id: number, coachUserId: string): Promise<boolean>;
  // Discount codes
  listCoachDiscountCodes(coachUserId: string): Promise<CoachDiscountCode[]>;
  findCoachDiscountCode(coachUserId: string, code: string): Promise<CoachDiscountCode | undefined>;
  createCoachDiscountCode(data: InsertCoachDiscountCode): Promise<CoachDiscountCode>;
  updateCoachDiscountCode(id: number, coachUserId: string, data: Partial<InsertCoachDiscountCode>): Promise<CoachDiscountCode | undefined>;
  deleteCoachDiscountCode(id: number, coachUserId: string): Promise<boolean>;
  incrementDiscountCodeRedemption(id: number): Promise<void>;
  // Accolades
  listCoachAccolades(coachUserId: string): Promise<CoachAccolade[]>;
  createCoachAccolade(data: InsertCoachAccolade): Promise<CoachAccolade>;
  updateCoachAccolade(id: number, coachUserId: string, data: Partial<InsertCoachAccolade>): Promise<CoachAccolade | undefined>;
  deleteCoachAccolade(id: number, coachUserId: string): Promise<boolean>;
  // Certifications (richer than legacy text[] on coachProfiles)
  listCoachCertifications(coachUserId: string): Promise<CoachCertification[]>;
  createCoachCertification(data: InsertCoachCertification): Promise<CoachCertification>;
  updateCoachCertification(id: number, coachUserId: string, data: Partial<InsertCoachCertification>): Promise<CoachCertification | undefined>;
  deleteCoachCertification(id: number, coachUserId: string): Promise<boolean>;
  // One-time backfill of legacy single rate + text[] certifications into the
  // new normalized tables. Runs once via the `coach_pricing_backfill_v1`
  // migration marker. Idempotent — skips coaches that already have rows.
  backfillCoachPricing(): Promise<void>;

  // -------- Audio cue library --------
  listCueLibraryEntries(contextKeys: string[]): Promise<CueLibraryEntry[]>;
  upsertCueLibraryEntries(entries: InsertCueLibraryEntry[]): Promise<void>;
  // User personalisations.
  listCueOverridesForUser(userId: string, contextKeys: string[]): Promise<CueOverride[]>;
  // Coach-curated overrides (always scope by coachUserId).
  listCueOverridesForCoach(
    coachUserId: string,
    clientUserId: string | null,
    contextKeys: string[],
  ): Promise<CueOverride[]>;
  upsertCueOverride(data: InsertCueOverride): Promise<CueOverride>;
  deleteCueOverride(id: number, ownerUserId: string): Promise<boolean>;
  // Voice preferences (one row per user; auto-created with defaults on read).
  getCueVoicePrefs(userId: string): Promise<CueVoicePrefs>;
  upsertCueVoicePrefs(userId: string, data: Partial<InsertCueVoicePrefs>): Promise<CueVoicePrefs>;
  // OpenAI TTS audio cache.
  getTtsCache(hash: string): Promise<TtsAudioCache | undefined>;
  putTtsCache(data: InsertTtsAudioCache): Promise<TtsAudioCache>;
  touchTtsCache(hash: string): Promise<void>;
  // AI Coaching Memory
  getCoachingMemory(userId: string): Promise<CoachingMemory[]>;
  upsertCoachingMemory(userId: string, key: string, value: string): Promise<CoachingMemory>;
  deleteCoachingMemoryKey(userId: string, key: string): Promise<void>;
  // Achievement / Badge System
  getUserAchievements(userId: string): Promise<UserAchievement[]>;
  grantAchievement(data: InsertUserAchievement): Promise<UserAchievement>;
  hasAchievement(userId: string, achievementKey: string): Promise<boolean>;
  // Mental Performance Journal
  createMentalPerformanceLog(data: InsertMentalPerformanceLog): Promise<MentalPerformanceLog>;
  getMentalPerformanceLogs(userId: string, limit?: number): Promise<MentalPerformanceLog[]>;
  getLatestMentalPerformanceLog(userId: string): Promise<MentalPerformanceLog | undefined>;
  // Competition Goals
  getCompetitionGoals(userId: string): Promise<CompetitionGoal[]>;
  getCompetitionGoal(id: number, userId: string): Promise<CompetitionGoal | undefined>;
  createCompetitionGoal(data: InsertCompetitionGoal): Promise<CompetitionGoal>;
  updateCompetitionGoal(id: number, userId: string, data: Partial<CompetitionGoal>): Promise<CompetitionGoal | undefined>;
  deleteCompetitionGoal(id: number, userId: string): Promise<boolean>;
  // Progress Share Tokens
  getProgressShareTokens(userId: string): Promise<ProgressShareToken[]>;
  getProgressShareToken(token: string): Promise<ProgressShareToken | undefined>;
  createProgressShareToken(data: InsertProgressShareToken & { token: string }): Promise<ProgressShareToken>;
  incrementProgressShareViewCount(token: string): Promise<void>;
  deleteProgressShareToken(id: number, userId: string): Promise<boolean>;
  // Coach Groups
  getCoachGroups(coachUserId: string): Promise<CoachGroup[]>;
  getCoachGroup(id: number, coachUserId: string): Promise<CoachGroup | undefined>;
  createCoachGroup(data: InsertCoachGroup): Promise<CoachGroup>;
  updateCoachGroup(id: number, coachUserId: string, data: Partial<CoachGroup>): Promise<CoachGroup | undefined>;
  deleteCoachGroup(id: number, coachUserId: string): Promise<boolean>;
  getCoachGroupMembers(groupId: number): Promise<CoachGroupMember[]>;
  addCoachGroupMember(data: InsertCoachGroupMember): Promise<CoachGroupMember>;
  removeCoachGroupMember(groupId: number, clientUserId: string): Promise<boolean>;
  // Video Review Comments
  getVideoReviewComments(auditId: number): Promise<VideoReviewComment[]>;
  createVideoReviewComment(data: InsertVideoReviewComment): Promise<VideoReviewComment>;
  deleteVideoReviewComment(id: number, coachUserId: string): Promise<boolean>;
  // Pelvic Floor Logs
  getPelvicFloorLogs(userId: string, limit?: number): Promise<PelvicFloorLog[]>;
  getLatestPelvicFloorLog(userId: string): Promise<PelvicFloorLog | undefined>;
  createPelvicFloorLog(data: InsertPelvicFloorLog): Promise<PelvicFloorLog>;
  // WADA Supplement Risk Checks
  getSupplementWadaChecks(userId: string): Promise<SupplementWadaCheck[]>;
  upsertSupplementWadaCheck(data: InsertSupplementWadaCheck): Promise<SupplementWadaCheck>;
  // VBT bulk fetches for Power Profile feature
  getAllVelocitySamplesForUser(userId: string, limit?: number): Promise<VelocitySample[]>;
  getAllLoadVelocityProfilesForUser(userId: string): Promise<LoadVelocityProfile[]>;
}

// Canonical, server-side derivation of contraindication tags + PARQ
// disqualifier flag from a saved assessment. Client values are advisory; the
// server is the single source of truth for risk/pathway logic.
const ROM_NORMS_FOR_DERIVE: Record<string, number> = {
  shoulderFlexL: 180, shoulderFlexR: 180,
  shoulderAbdL: 180, shoulderAbdR: 180,
  hipFlexL: 120, hipFlexR: 120,
  ankleDorsiL: 20, ankleDorsiR: 20,
};
function deriveAssessmentDerived(
  type: string,
  resultJson: unknown,
): { tags: string[]; hasDisqualifier: boolean } {
  const tags: string[] = [];
  let hasDisqualifier = false;
  const r = (resultJson ?? {}) as Record<string, unknown>;
  switch (type) {
    case "parq_plus": {
      // PAR-Q+ resultJson is stored as flat answer fields (e.g. heartCondition,
      // chestPainActivity, ...) and an optional legacy `answers` map. Read both
      // shapes so flagged submissions cannot be silently reset to false.
      const PARQ_QUESTION_IDS = [
        "heartCondition", "chestPainActivity", "chestPainRest", "balanceLoss",
        "boneJointProblem", "bloodPressureMeds", "otherReason",
      ] as const;
      const legacy = (r.answers ?? {}) as Record<string, unknown>;
      const flat: Record<string, unknown> = {};
      for (const q of PARQ_QUESTION_IDS) flat[q] = r[q];
      const merged: Record<string, unknown> = { ...legacy, ...flat };
      const flagged = PARQ_QUESTION_IDS.filter((q) => merged[q] === "yes");
      if (flagged.length > 0) {
        tags.push("medical-clearance-needed");
        hasDisqualifier = true;
      }
      break;
    }
    case "nasm_opt": {
      const map: Record<string, string> = {
        feetTurnOut: "ankle-mobility-deficit",
        kneesMoveInward: "knee-valgus",
        excessiveForwardLean: "ankle-mobility-deficit",
        lowBackArches: "anterior-pelvic-tilt",
        armsFallForward: "thoracic-mobility-deficit",
        shouldersElevate: "upper-trap-overactive",
        headForward: "cervical-forward-head",
        asymmetricalShift: "lateral-asymmetry",
      };
      for (const [k, tag] of Object.entries(map)) {
        if (r[k] === true && !tags.includes(tag)) tags.push(tag);
      }
      break;
    }
    case "fms": {
      const scores = (r.scores ?? {}) as Record<string, unknown>;
      const pain = (r.pain ?? {}) as Record<string, unknown>;
      let anyZero = false;
      let anyPain = false;
      for (const [k, v] of Object.entries(scores)) {
        if (v === 0) { anyZero = true; tags.push(`fms-zero-${k}`); }
      }
      for (const [k, v] of Object.entries(pain)) {
        if (v === true) { anyPain = true; tags.push(`fms-pain-${k}`); }
      }
      if (anyZero || anyPain) tags.push("medical-clearance-needed");
      break;
    }
    case "y_balance": {
      const comp = (r.composite ?? {}) as Record<string, unknown>;
      const cl = comp.left;
      const cr = comp.right;
      if (typeof cl === "number" && cl > 0 && cl < 94) tags.push("stability-deficit-left");
      if (typeof cr === "number" && cr > 0 && cr < 94) tags.push("stability-deficit-right");
      const asym = r.asymmetryCm;
      if (typeof asym === "number" && asym > 4) tags.push("y-balance-asymmetry");
      break;
    }
    case "rom": {
      const values = (r.values ?? {}) as Record<string, unknown>;
      for (const [j, v] of Object.entries(values)) {
        const norm = ROM_NORMS_FOR_DERIVE[j];
        if (typeof v === "number" && norm && v < norm * 0.7) {
          tags.push(`rom-deficit-${j}`);
        }
      }
      break;
    }
    case "adaptive": {
      const cls = r.classification;
      if (typeof cls === "string" && cls && cls !== "none") {
        tags.push(`adaptive-${cls}`);
      }
      break;
    }
  }
  return { tags, hasDisqualifier };
}
export class DatabaseStorage implements IStorage {
  async getExercises(): Promise<Exercise[]> {
    return db.select().from(exercises);
  }

  async getExercise(id: number): Promise<Exercise | undefined> {
    const [exercise] = await db.select().from(exercises).where(eq(exercises.id, id));
    return exercise;
  }

  async createExercise(exercise: InsertExercise): Promise<Exercise> {
    const [created] = await db.insert(exercises).values(exercise).returning();
    return created;
  }

  async updateExercise(id: number, data: Partial<Exercise>): Promise<Exercise> {
    const [updated] = await db.update(exercises).set(data).where(eq(exercises.id, id)).returning();
    return updated;
  }

  async getExerciseByName(name: string): Promise<Exercise | undefined> {
    const [exercise] = await db.select().from(exercises).where(and(eq(exercises.name, name), isNull(exercises.ownerUserId)));
    return exercise;
  }

  /**
   * Which moves a viewer may read: the shared library, her own imports, and
   * any move in a program she is (or was) enrolled on — a coach's imported
   * move reaches the client the program was assigned to. A coach also reads
   * the moves in her clients' programs. Signed out: the library only.
   */
  private exerciseVisibleTo(userId: string | null) {
    if (!userId) return isNull(exercises.ownerUserId);
    return or(
      isNull(exercises.ownerUserId),
      eq(exercises.ownerUserId, userId),
      sql`${exercises.id} IN (
        SELECT pe.exercise_id FROM program_exercises pe
          JOIN program_workouts pw ON pw.id = pe.program_workout_id
          JOIN user_programs up ON up.program_id = pw.program_id
         WHERE up.user_id = ${userId}
            OR up.user_id IN (SELECT cc.client_user_id FROM coach_clients cc WHERE cc.coach_user_id = ${userId}))`,
    );
  }

  async getExercisesFor(userId: string | null): Promise<Exercise[]> {
    return db.select().from(exercises).where(this.exerciseVisibleTo(userId));
  }

  async getExerciseFor(userId: string | null, id: number): Promise<Exercise | undefined> {
    if (!Number.isInteger(id)) return undefined;
    const [exercise] = await db.select().from(exercises).where(and(eq(exercises.id, id), this.exerciseVisibleTo(userId)));
    return exercise;
  }

  async findExerciseFor(userId: string, name: string): Promise<Exercise | undefined> {
    const matches = await db.select().from(exercises).where(and(
      sql`lower(${exercises.name}) = lower(${name.trim()})`,
      or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, userId)),
    )).orderBy(asc(exercises.id));
    return matches.find(e => !e.ownerUserId) ?? matches[0];
  }

  async updateExerciseGifUrl(id: number, gifUrl: string | null): Promise<void> {
    await db.update(exercises).set({ gifUrl }).where(eq(exercises.id, id));
  }

  async linkWgerExercise(id: number, wgerId: number, patch?: Partial<Exercise>): Promise<void> {
    await db
      .update(exercises)
      .set({ ...(patch ?? {}), wgerExerciseId: wgerId })
      .where(eq(exercises.id, id));
  }

  async getExerciseByWgerId(wgerId: number): Promise<Exercise | undefined> {
    const [row] = await db
      .select()
      .from(exercises)
      .where(eq(exercises.wgerExerciseId, wgerId));
    return row;
  }

  async setExerciseContraindications(id: number, tags: string[] | null): Promise<Exercise | undefined> {
    const [updated] = await db
      .update(exercises)
      .set({ contraindicatedFor: tags })
      .where(eq(exercises.id, id))
      .returning();
    return updated;
  }

  async getPrograms(): Promise<Program[]> {
    // Creator channels keep each published session in a hidden program
    // (type "creator_drops"); it never belongs in the program library.
    // An athlete's or coach's own program (visibility "private") never does
    // either: it was listed to everyone, signed in or not, until 2026-12-23.
    return db.select().from(programs).where(
      and(sql`${programs.type} <> 'creator_drops'`, eq(programs.visibility, "library")),
    );
  }

  async getProgramsVisibleTo(userId: string): Promise<Program[]> {
    return db.select().from(programs).where(and(
      sql`${programs.type} <> 'creator_drops'`,
      or(
        eq(programs.visibility, "library"),
        eq(programs.ownerUserId, userId),
        sql`${programs.id} IN (SELECT ${userPrograms.programId} FROM ${userPrograms} WHERE ${userPrograms.userId} = ${userId})`,
      ),
    ));
  }

  async isUserOnProgram(userId: string, programId: number): Promise<boolean> {
    const [row] = await db.select({ id: userPrograms.id }).from(userPrograms)
      .where(and(eq(userPrograms.userId, userId), eq(userPrograms.programId, programId))).limit(1);
    return !!row;
  }

  async getReadableProgram(viewerId: string | null, id: number): Promise<Program | undefined> {
    if (!Number.isFinite(id)) return undefined;
    const program = await this.getProgram(id);
    if (!program) return undefined;
    if (isLibraryProgram(program)) return program;
    if (!viewerId) return undefined;
    if (isChannelSessions(program)) {
      // A channel's published sessions: its creator, or a live follower.
      const statuses = sql.join(LIVE_FOLLOW_STATUSES.map(s => sql`${s}`), sql`, `);
      const rows = await db.execute(sql`
        SELECT 1 FROM creators c
        WHERE c.drops_program_id = ${id}
          AND (c.user_id = ${viewerId}
               OR EXISTS (SELECT 1 FROM creator_follows f
                          WHERE f.creator_id = c.id AND f.follower_user_id = ${viewerId}
                            AND f.status IN (${statuses})))
        LIMIT 1`);
      const seesChannel = ((rows as any).rows ?? rows).length > 0;
      return canReadProgram(program, { viewerId, onProgram: false, coachesOwnerOrAthlete: false, seesChannel }) ? program : undefined;
    }
    const onProgram = await this.isUserOnProgram(viewerId, id);
    let coachesOwnerOrAthlete = false;
    if (!onProgram && program.ownerUserId !== viewerId) {
      // A coach reads a program her client owns or is on (the client detail
      // screens, the assignment she made). Roster membership, not role.
      const rows = await db.execute(sql`
        SELECT 1 FROM ${coachClients} cc
        WHERE cc.coach_user_id = ${viewerId}
          AND (cc.client_user_id = ${program.ownerUserId}
               OR cc.client_user_id IN (SELECT up.user_id FROM ${userPrograms} up WHERE up.program_id = ${id}))
        LIMIT 1`);
      coachesOwnerOrAthlete = ((rows as any).rows ?? rows).length > 0;
    }
    return canReadProgram(program, { viewerId, onProgram, coachesOwnerOrAthlete }) ? program : undefined;
  }

  async getProgram(id: number): Promise<Program | undefined> {
    const [program] = await db.select().from(programs).where(eq(programs.id, id));
    return program;
  }

  async createProgram(program: InsertProgram): Promise<Program> {
    const [created] = await db.insert(programs).values(program).returning();
    return created;
  }

  async getProgramWorkouts(programId: number): Promise<ProgramWorkout[]> {
    return db.select().from(programWorkouts).where(eq(programWorkouts.programId, programId));
  }

  async getProgramWorkout(id: number): Promise<ProgramWorkout | undefined> {
    const [workout] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, id));
    return workout;
  }

  async createProgramWorkout(workout: InsertProgramWorkout): Promise<ProgramWorkout> {
    const [created] = await db.insert(programWorkouts).values(workout).returning();
    return created;
  }

  async getProgramExercises(programWorkoutId: number): Promise<ProgramExercise[]> {
    return db.select().from(programExercises).where(eq(programExercises.programWorkoutId, programWorkoutId));
  }

  async getProgramExerciseScreeningRows(programIds?: number[]): Promise<Array<{
    programId: number;
    exerciseId: number;
    name: string;
    muscleGroup: string;
    description: string | null;
    contraindicatedFor: string[] | null;
  }>> {
    // Single round-trip join across the three program tables → exercises
    // for the pathway-screening endpoint. Returns the minimal columns
    // required by `exerciseConflictsWithPathway` to keep payload tight.
    const rows = await db
      .select({
        programId: programWorkouts.programId,
        exerciseId: exercises.id,
        name: exercises.name,
        muscleGroup: exercises.muscleGroup,
        description: exercises.description,
        contraindicatedFor: exercises.contraindicatedFor,
      })
      .from(programExercises)
      .innerJoin(programWorkouts, eq(programWorkouts.id, programExercises.programWorkoutId))
      .innerJoin(exercises, eq(exercises.id, programExercises.exerciseId))
      // Only the programs the caller may see (her library), never every
      // athlete's program and its moves.
      .where(programIds ? (programIds.length ? inArray(programWorkouts.programId, programIds) : sql`false`) : undefined);
    return rows;
  }

  async createProgramExercise(exercise: InsertProgramExercise): Promise<ProgramExercise> {
    const [created] = await db.insert(programExercises).values(exercise).returning();
    return created;
  }

  async getActiveUserProgram(userId: string): Promise<UserProgram | undefined> {
    const [active] = await db.select().from(userPrograms).where(and(eq(userPrograms.isActive, true), eq(userPrograms.userId, userId)));
    return active;
  }

  async getUserPrograms(userId: string): Promise<UserProgram[]> {
    return db.select().from(userPrograms).where(eq(userPrograms.userId, userId)).orderBy(desc(userPrograms.startedAt));
  }

  async getUserProgram(id: number): Promise<UserProgram | undefined> {
    const [up] = await db.select().from(userPrograms).where(eq(userPrograms.id, id));
    return up;
  }

  async createUserProgram(userProgram: InsertUserProgram): Promise<UserProgram> {
    const [created] = await db.insert(userPrograms).values(userProgram).returning();
    return created;
  }

  async updateUserProgram(id: number, data: Partial<UserProgram>): Promise<UserProgram> {
    const [updated] = await db.update(userPrograms).set(data).where(eq(userPrograms.id, id)).returning();
    return updated;
  }

  async deactivateAllUserPrograms(userId: string): Promise<void> {
    await db.update(userPrograms).set({ isActive: false }).where(eq(userPrograms.userId, userId));
  }

  async getWorkoutLogs(userProgramId: number): Promise<WorkoutLog[]> {
    return db.select().from(workoutLogs).where(and(eq(workoutLogs.userProgramId, userProgramId), notDiscarded, trained)).orderBy(desc(workoutLogs.completedAt));
  }

  async getAllWorkoutLogs(userId: string, opts?: WorkoutLogReadOpts): Promise<WorkoutLog[]> {
    const userProgramsList = await db.select().from(userPrograms).where(eq(userPrograms.userId, userId));
    const userProgramIds = userProgramsList.map(up => up.id);
    const conditions = [eq(workoutLogs.userId, userId)];
    if (userProgramIds.length > 0) conditions.push(inArray(workoutLogs.userProgramId, userProgramIds));
    const owned = or(...conditions);
    return db.select().from(workoutLogs)
      .where(opts?.includeDiscarded ? owned : and(owned, notDiscarded, trained))
      .orderBy(desc(workoutLogs.completedAt));
  }

  async getWorkoutLogsSince(userId: string, sinceDate: Date): Promise<WorkoutLog[]> {
    const userProgramsList = await db.select().from(userPrograms).where(eq(userPrograms.userId, userId));
    const userProgramIds = userProgramsList.map(up => up.id);
    const ownershipConditions = [eq(workoutLogs.userId, userId)];
    if (userProgramIds.length > 0) ownershipConditions.push(inArray(workoutLogs.userProgramId, userProgramIds));
    return db.select().from(workoutLogs)
      .where(and(or(...ownershipConditions), gte(workoutLogs.completedAt, sinceDate), notDiscarded, trained))
      .orderBy(desc(workoutLogs.completedAt));
  }

  async getWorkoutLog(id: number): Promise<WorkoutLog | undefined> {
    const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, id));
    return log;
  }

  async createWorkoutLog(log: InsertWorkoutLog): Promise<WorkoutLog> {
    const [created] = await db.insert(workoutLogs).values(log).returning();
    return created;
  }

  async updateWorkoutLog(id: number, data: Partial<WorkoutLog>): Promise<WorkoutLog> {
    const [updated] = await db.update(workoutLogs).set(data).where(eq(workoutLogs.id, id)).returning();
    return updated;
  }

  async closeWorkoutLogOnce(id: number, opts?: { discard?: boolean; fields?: Partial<WorkoutLog>; advanceProgramOf?: string }): Promise<WorkoutLog | undefined> {
    // One statement: the finish (or discard) and any metadata saved with it
    // commit together or not at all, so a failed save never consumes the
    // only completion transition.
    const set: Partial<WorkoutLog> = {
      ...(opts?.fields ?? {}),
      isFinished: true,
      ...(opts?.discard ? { discardedAt: new Date() } : {}),
    };
    // `advanceProgramOf` (an athlete id): the finish also moves the program
    // this workout belongs to (its user_program, if it is hers) to the next
    // day, in the same transaction. If that fails, the finish rolls back too,
    // so the session stays open and Finish can be retried; a finish that
    // committed without its program advance could never be repaired (a retry
    // doesn't win the claim).
    return db.transaction(async (tx) => {
      const [row] = await tx.update(workoutLogs).set(set)
        .where(and(
          eq(workoutLogs.id, id),
          or(eq(workoutLogs.isFinished, false), isNull(workoutLogs.isFinished)),
          isNull(workoutLogs.discardedAt),
        ))
        .returning();
      if (row && opts?.advanceProgramOf && !opts.discard && row.userProgramId != null) {
        const [up] = await tx.select().from(userPrograms).where(eq(userPrograms.id, row.userProgramId));
        if (up && up.userId === opts.advanceProgramOf) {
          const [program] = await tx.select().from(programs).where(eq(programs.id, up.programId));
          if (program) await tx.update(userPrograms).set(nextProgramDay(up, program)).where(eq(userPrograms.id, up.id));
        }
      }
      return row;
    });
  }

  async getInProgressWorkoutLog(userId: string): Promise<WorkoutLog | undefined> {
    if (!userId) return undefined;
    // Find unfinished logs the user owns. Two ownership shapes exist:
    //   (a) freeform sessions stamp workout_logs.user_id directly,
    //   (b) program-linked sessions hold the owner on user_programs.user_id.
    // We union both via an inArray over the user's program ids OR a direct
    // user_id match, then take the most recent unfinished row.
    const userProgramsList = await db.select().from(userPrograms).where(eq(userPrograms.userId, userId));
    const userProgramIds = userProgramsList.map(up => up.id);
    const conditions = [eq(workoutLogs.userId, userId)];
    if (userProgramIds.length > 0) {
      conditions.push(inArray(workoutLogs.userProgramId, userProgramIds));
    }
    const rows = await db.select().from(workoutLogs)
      .where(and(eq(workoutLogs.isFinished, false), or(...conditions)))
      .orderBy(desc(workoutLogs.startedAt))
      .limit(1);
    return rows[0];
  }

  async getSetLog(id: number): Promise<SetLog | undefined> {
    const [row] = await db.select().from(setLogs).where(eq(setLogs.id, id));
    return row;
  }

  async getSetLogs(workoutLogId: number): Promise<SetLog[]> {
    return db.select().from(setLogs).where(eq(setLogs.workoutLogId, workoutLogId));
  }

  async getAllSetLogs(userId: string): Promise<SetLog[]> {
    const userProgramsList = await db.select().from(userPrograms).where(eq(userPrograms.userId, userId));
    const userProgramIds = userProgramsList.map(up => up.id);
    if (userProgramIds.length === 0) return [];
    const userWorkoutLogs = await db.select().from(workoutLogs).where(and(inArray(workoutLogs.userProgramId, userProgramIds), notDiscarded));
    const workoutLogIds = userWorkoutLogs.map(wl => wl.id);
    if (workoutLogIds.length === 0) return [];
    return db.select().from(setLogs).where(inArray(setLogs.workoutLogId, workoutLogIds));
  }

  async createSetLog(log: InsertSetLog & { loadCapPct?: number | null }): Promise<SetLog> {
    const [created] = await db.insert(setLogs).values(log).returning();
    return created;
  }

  /**
   * One stored row per set: a workout's set N of an exercise is a single set.
   * Logging it again (Redo, then Log, to fix a typo; or a request replayed
   * from the offline queue with different numbers) replaces the stored values
   * instead of adding a second set that would count twice in volume, history
   * and progression. Requests for one workout are serialised on its row, so
   * two at once can't both insert.
   */
  async saveSetLog(log: InsertSetLog & { loadCapPct?: number | null }): Promise<{ set: SetLog; replaced: boolean }> {
    return db.transaction(async (tx) => {
      await tx.select({ id: workoutLogs.id }).from(workoutLogs).where(eq(workoutLogs.id, log.workoutLogId)).for("update");
      const [existing] = await tx.select().from(setLogs).where(and(
        eq(setLogs.workoutLogId, log.workoutLogId),
        eq(setLogs.programExerciseId, log.programExerciseId),
        eq(setLogs.setNumber, log.setNumber),
      )).orderBy(asc(setLogs.id)).limit(1);
      if (existing) {
        const [updated] = await tx.update(setLogs).set({
          exerciseId: log.exerciseId,
          weight: log.weight ?? null,
          reps: log.reps ?? null,
          rpe: log.rpe ?? null,
          completed: log.completed ?? false,
          loadCapPct: log.loadCapPct ?? null,
        }).where(eq(setLogs.id, existing.id)).returning();
        return { set: updated, replaced: true };
      }
      const [created] = await tx.insert(setLogs).values(log).returning();
      return { set: created, replaced: false };
    });
  }

  async updateSetLog(id: number, data: Partial<SetLog>): Promise<SetLog> {
    const [updated] = await db.update(setLogs).set(data).where(eq(setLogs.id, id)).returning();
    return updated;
  }

  async getLastSetLogs(exerciseId: number, userId: string, opts?: SetHistoryOpts): Promise<SetLog[]> {
    const userProgramsList = await db.select().from(userPrograms).where(eq(userPrograms.userId, userId));
    const userProgramIds = userProgramsList.map(up => up.id);
    if (userProgramIds.length === 0) return [];
    const userWorkoutLogs = await db.select().from(workoutLogs).where(and(inArray(workoutLogs.userProgramId, userProgramIds), notDiscarded));
    const workoutLogIds = userWorkoutLogs.filter(wl => !opts?.finishedOnly || wl.isFinished === true).map(wl => wl.id);
    if (workoutLogIds.length === 0) return [];
    return db.select().from(setLogs)
      .where(and(eq(setLogs.exerciseId, exerciseId), eq(setLogs.completed, true), inArray(setLogs.workoutLogId, workoutLogIds)))
      .orderBy(desc(setLogs.id))
      .limit(10);
  }

  async getExerciseSetHistory(exerciseId: number, userId: string, opts?: SetHistoryOpts): Promise<SetLog[]> {
    const userProgramsList = await db.select().from(userPrograms).where(eq(userPrograms.userId, userId));
    const userProgramIds = userProgramsList.map(up => up.id);
    if (userProgramIds.length === 0) return [];
    const userWorkoutLogs = await db.select().from(workoutLogs).where(and(inArray(workoutLogs.userProgramId, userProgramIds), notDiscarded));
    const workoutLogIds = userWorkoutLogs.filter(wl => !opts?.finishedOnly || wl.isFinished === true).map(wl => wl.id);
    if (workoutLogIds.length === 0) return [];
    return db.select().from(setLogs)
      .where(and(eq(setLogs.exerciseId, exerciseId), eq(setLogs.completed, true), inArray(setLogs.workoutLogId, workoutLogIds)))
      .orderBy(desc(setLogs.id))
      .limit(50);
  }

  async getSetLogsByWorkoutLogIds(exerciseId: number, workoutLogIds: number[]): Promise<SetLog[]> {
    if (workoutLogIds.length === 0) return [];
    return db.select().from(setLogs)
      .where(and(eq(setLogs.exerciseId, exerciseId), eq(setLogs.completed, true), inArray(setLogs.workoutLogId, workoutLogIds)))
      .orderBy(desc(setLogs.workoutLogId), setLogs.setNumber);
  }

  async getBodyCompositionEntries(userId: string): Promise<BodyComposition[]> {
    return db.select().from(bodyComposition).where(eq(bodyComposition.userId, userId)).orderBy(desc(bodyComposition.recordedAt));
  }

  async createBodyComposition(entry: InsertBodyComposition): Promise<BodyComposition> {
    const [created] = await db.insert(bodyComposition).values(entry).returning();
    return created;
  }

  async deleteBodyComposition(id: number, userId: string): Promise<void> {
    await db.delete(bodyComposition).where(and(eq(bodyComposition.id, id), eq(bodyComposition.userId, userId)));
  }

  async getDailyCheckIns(userId: string): Promise<DailyCheckIn[]> {
    return db.select().from(dailyCheckIns).where(eq(dailyCheckIns.userId, userId)).orderBy(desc(dailyCheckIns.recordedAt));
  }

  async getRecentCheckIns(userId: string, days: number): Promise<DailyCheckIn[]> {
    const since = new Date();
    since.setDate(since.getDate() - days);
    return db.select().from(dailyCheckIns)
      .where(and(eq(dailyCheckIns.userId, userId), sql`${dailyCheckIns.recordedAt} >= ${since}`))
      .orderBy(desc(dailyCheckIns.recordedAt));
  }

  async getLatestCheckIn(userId: string): Promise<DailyCheckIn | undefined> {
    const [latest] = await db.select().from(dailyCheckIns).where(eq(dailyCheckIns.userId, userId)).orderBy(desc(dailyCheckIns.recordedAt)).limit(1);
    return latest;
  }

  async createDailyCheckIn(entry: InsertDailyCheckIn): Promise<DailyCheckIn> {
    const [created] = await db.insert(dailyCheckIns).values(entry).returning();
    return created;
  }

  // ── Task #371 — Recovery Hub ─────────────────────────────────────────
  async getRecoveryToolInventory(userId: string): Promise<RecoveryToolInventory | undefined> {
    const [row] = await db.select().from(recoveryToolInventory)
      .where(eq(recoveryToolInventory.userId, userId)).limit(1);
    return row;
  }

  async upsertRecoveryToolInventory(data: InsertRecoveryToolInventory): Promise<RecoveryToolInventory> {
    const [row] = await db.insert(recoveryToolInventory).values(data)
      .onConflictDoUpdate({
        target: recoveryToolInventory.userId,
        set: { toolIds: data.toolIds, updatedAt: new Date() },
      })
      .returning();
    return row;
  }

  async getRecoveryCompletionsForDate(userId: string, date: string): Promise<RecoveryModalityCompletion[]> {
    return db.select().from(recoveryModalityCompletions)
      .where(and(
        eq(recoveryModalityCompletions.userId, userId),
        eq(recoveryModalityCompletions.completedDate, date),
      ));
  }

  async getRecoveryCompletionsSince(userId: string, sinceDate: string): Promise<RecoveryModalityCompletion[]> {
    return db.select().from(recoveryModalityCompletions)
      .where(and(
        eq(recoveryModalityCompletions.userId, userId),
        sql`${recoveryModalityCompletions.completedDate} >= ${sinceDate}`,
      ))
      .orderBy(desc(recoveryModalityCompletions.completedDate));
  }

  async getRecoveryCompletionDatesDesc(userId: string): Promise<string[]> {
    const rows = await db
      .selectDistinct({ d: recoveryModalityCompletions.completedDate })
      .from(recoveryModalityCompletions)
      .where(eq(recoveryModalityCompletions.userId, userId))
      .orderBy(desc(recoveryModalityCompletions.completedDate));
    return rows.map(r => r.d);
  }

  async upsertRecoveryCompletion(data: InsertRecoveryModalityCompletion): Promise<RecoveryModalityCompletion> {
    const [row] = await db.insert(recoveryModalityCompletions).values(data)
      .onConflictDoUpdate({
        target: [
          recoveryModalityCompletions.userId,
          recoveryModalityCompletions.modalityId,
          recoveryModalityCompletions.completedDate,
        ],
        set: {
          durationSec: data.durationSec ?? null,
          category: data.category,
          completedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async deleteRecoveryCompletion(userId: string, modalityId: string, completedDate: string): Promise<void> {
    await db.delete(recoveryModalityCompletions).where(and(
      eq(recoveryModalityCompletions.userId, userId),
      eq(recoveryModalityCompletions.modalityId, modalityId),
      eq(recoveryModalityCompletions.completedDate, completedDate),
    ));
  }

  async getRecoveryChatMessages(userId: string, limit: number = 50): Promise<RecoveryChatMessage[]> {
    const rows = await db.select().from(recoveryChatMessages)
      .where(eq(recoveryChatMessages.userId, userId))
      .orderBy(desc(recoveryChatMessages.createdAt))
      .limit(limit);
    return rows.reverse();
  }

  async appendRecoveryChatMessage(data: InsertRecoveryChatMessage): Promise<RecoveryChatMessage> {
    const [row] = await db.insert(recoveryChatMessages).values(data).returning();
    return row;
  }

  async clearRecoveryChat(userId: string): Promise<void> {
    await db.delete(recoveryChatMessages).where(eq(recoveryChatMessages.userId, userId));
  }

  async getRecoveryRoutines(userId: string): Promise<RecoveryRoutine[]> {
    return db.select().from(recoveryRoutines)
      .where(eq(recoveryRoutines.userId, userId))
      .orderBy(desc(recoveryRoutines.createdAt));
  }

  async createRecoveryRoutine(data: InsertRecoveryRoutine): Promise<RecoveryRoutine> {
    const [row] = await db.insert(recoveryRoutines).values(data).returning();
    return row;
  }

  async deleteRecoveryRoutine(userId: string, id: number): Promise<void> {
    await db.delete(recoveryRoutines).where(and(
      eq(recoveryRoutines.userId, userId),
      eq(recoveryRoutines.id, id),
    ));
  }

  async deleteDailyCheckIn(id: number, userId: string): Promise<void> {
    await db.delete(dailyCheckIns).where(and(eq(dailyCheckIns.id, id), eq(dailyCheckIns.userId, userId)));
  }

  async getCardioProfile(userId: string): Promise<CardioProfile | undefined> {
    const [profile] = await db.select().from(cardioProfiles).where(eq(cardioProfiles.userId, userId)).limit(1);
    return profile;
  }

  async upsertCardioProfile(data: InsertCardioProfile): Promise<CardioProfile> {
    const existing = data.userId ? await this.getCardioProfile(data.userId) : undefined;
    if (existing) {
      const [updated] = await db.update(cardioProfiles).set(data).where(eq(cardioProfiles.id, existing.id)).returning();
      return updated;
    }
    const [created] = await db.insert(cardioProfiles).values(data).returning();
    return created;
  }

  async createVo2TestResult(data: InsertVo2TestResult): Promise<Vo2TestResult> {
    const [created] = await db.insert(vo2TestResults).values(data).returning();
    return created;
  }

  async getVo2TestResults(userId: string): Promise<Vo2TestResult[]> {
    return db.select().from(vo2TestResults).where(eq(vo2TestResults.userId, userId)).orderBy(desc(vo2TestResults.recordedAt));
  }

  async getActiveCardioPlan(userId: string): Promise<CardioPlan | undefined> {
    const [plan] = await db.select().from(cardioPlans).where(and(eq(cardioPlans.isActive, true), eq(cardioPlans.userId, userId))).orderBy(desc(cardioPlans.createdAt)).limit(1);
    return plan;
  }

  async createCardioPlan(data: InsertCardioPlan): Promise<CardioPlan> {
    if (data.userId) {
      await db.update(cardioPlans).set({ isActive: false }).where(eq(cardioPlans.userId, data.userId));
    }
    const [created] = await db.insert(cardioPlans).values(data).returning();
    return created;
  }

  async getCardioPlans(userId: string): Promise<CardioPlan[]> {
    return db.select().from(cardioPlans).where(eq(cardioPlans.userId, userId)).orderBy(desc(cardioPlans.createdAt));
  }

  async getCreatineLogs(userId: string): Promise<CreatineLog[]> {
    return db.select().from(creatineLogs).where(eq(creatineLogs.userId, userId)).orderBy(desc(creatineLogs.logDate));
  }

  /**
   * Creatine taken per day, from the creatine page and from the supplement
   * list. Ticking creatine off the daily list never reached the creatine
   * phase, so a coach saw "0 g today" for an athlete who had taken it.
   */
  async getCreatineDoses(userId: string): Promise<Array<{ logDate: string; doseG: number }>> {
    const byDay = new Map<string, number>();
    const ticked = await db
      .select({ logDate: supplementLogs.logDate, dose: userSupplements.dose, override: userSupplements.overrideDailyDoseG })
      .from(supplementLogs)
      .innerJoin(userSupplements, eq(userSupplements.id, supplementLogs.userSupplementId))
      .where(and(
        eq(supplementLogs.userId, userId),
        or(eq(userSupplements.supplementKey, "creatine"), ilike(userSupplements.name, "%creatine%")),
      ));
    for (const t of ticked) {
      const g = /(\d+(?:\.\d+)?)\s*g\b/i.exec(t.dose ?? "");
      byDay.set(t.logDate, t.override ?? (g ? Number(g[1]) : 5));
    }
    // A dose typed on the creatine page is exact, so it wins for its day.
    for (const l of await this.getCreatineLogs(userId)) byDay.set(l.logDate, Number(l.doseG) || 0);
    return [...byDay].map(([logDate, doseG]) => ({ logDate, doseG })).sort((a, b) => b.logDate.localeCompare(a.logDate));
  }

  async getCreatineLogByDate(logDate: string, userId: string): Promise<CreatineLog | undefined> {
    const [log] = await db.select().from(creatineLogs).where(and(eq(creatineLogs.logDate, logDate), eq(creatineLogs.userId, userId))).limit(1);
    return log;
  }

  async upsertCreatineLog(data: InsertCreatineLog): Promise<CreatineLog> {
    const existing = data.userId ? await this.getCreatineLogByDate(data.logDate, data.userId) : undefined;
    if (existing) {
      const [updated] = await db.update(creatineLogs)
        .set({ doseG: data.doseG, notes: data.notes })
        .where(eq(creatineLogs.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(creatineLogs).values(data).returning();
    return created;
  }

  async deleteCreatineLog(id: number, userId: string): Promise<boolean> {
    // Compound predicate prevents IDOR: an authenticated user can only
    // delete creatine_logs rows that belong to them. Returns true when a
    // row was actually removed so the route can map missing/foreign rows
    // to a 404.
    const rows = await db
      .delete(creatineLogs)
      .where(and(eq(creatineLogs.id, id), eq(creatineLogs.userId, userId)))
      .returning({ id: creatineLogs.id });
    return rows.length > 0;
  }

  async getCreatineProtocol(userId: string): Promise<CreatineProtocol | undefined> {
    const [row] = await db
      .select()
      .from(creatineProtocols)
      .where(eq(creatineProtocols.userId, userId))
      .limit(1);
    return row;
  }

  async upsertCreatineProtocol(data: InsertCreatineProtocol): Promise<CreatineProtocol> {
    // user_id is the PK so onConflictDoUpdate gives us a clean upsert
    // (no race-prone select-then-update). updatedAt is bumped on every
    // write so coach overrides surface a fresh timestamp in audit views.
    const [row] = await db
      .insert(creatineProtocols)
      .values({ ...data, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: creatineProtocols.userId,
        set: {
          startDate: data.startDate,
          loadingDays: data.loadingDays,
          loadingDoseG: data.loadingDoseG,
          maintenanceDoseG: data.maintenanceDoseG,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getUserProfile(userId: string): Promise<UserProfile | undefined> {
    const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).orderBy(asc(userProfiles.id)).limit(1);
    if (!profile) return profile;
    // Lazy entitlement reconciliation: any read that lands here will
    // auto-downgrade an expired trial and clear an elapsed pause marker.
    // We do this inline (rather than calling reconcileAthleteTier from
    // stripe-service) to avoid a recursive call into getUserProfile and to
    // keep entitlement-sensitive reads tier-correct everywhere — not just
    // on the /api/subscription endpoint.
    const now = Date.now();
    const trialExpired = profile.subscriptionStatus === "trialing"
      && profile.trialEndsAt
      && profile.trialEndsAt.getTime() < now
      && !profile.stripeSubscriptionId;
    const pauseElapsed = profile.subscriptionStatus === "paused"
      && profile.subscriptionPausedUntil
      && profile.subscriptionPausedUntil.getTime() < now;
    if (trialExpired) {
      const [updated] = await db.update(userProfiles)
        .set({ subscriptionTier: "free", subscriptionStatus: "inactive", updatedAt: new Date() })
        .where(eq(userProfiles.id, profile.id))
        .returning();
      return updated;
    }
    if (pauseElapsed) {
      // Clear the pause marker only — let the Stripe webhook drive the
      // authoritative subscriptionStatus on resume so we don't incorrectly
      // re-activate a sub that was canceled mid-pause.
      const [updated] = await db.update(userProfiles)
        .set({ subscriptionPausedUntil: null, updatedAt: new Date() })
        .where(eq(userProfiles.id, profile.id))
        .returning();
      return updated;
    }
    return profile;
  }

  async getUserProfileByCalendarToken(token: string): Promise<UserProfile | undefined> {
    const trimmed = token?.trim();
    if (!trimmed) return undefined;
    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.calendarFeedToken, trimmed))
      .limit(1);
    return profile;
  }

  async ensureCalendarFeedToken(userId: string): Promise<string> {
    // Idempotent: returns the existing token if one is already set, else
    // generates a fresh url-safe random token and persists it. Race-safe
    // because the second writer would simply overwrite with the same shape
    // of opaque value; we re-read after the write.
    const profile = await this.getUserProfile(userId);
    if (!profile) throw new Error("User profile not found");
    if (profile.calendarFeedToken) return profile.calendarFeedToken;
    const token = randomBytes(24).toString("base64url");
    const [updated] = await db
      .update(userProfiles)
      .set({ calendarFeedToken: token, updatedAt: new Date() })
      .where(eq(userProfiles.id, profile.id))
      .returning();
    return updated?.calendarFeedToken ?? token;
  }

  async upsertUserProfile(data: InsertUserProfile): Promise<UserProfile> {
    const existing = data.userId ? await this.getUserProfile(data.userId) : undefined;
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles).values(data).returning();
    return created;
  }

  // ── Task #270 — Cycle opt-in toggles ───────────────────────────────────────
  // Dedicated typed updater so the route doesn't have to construct (and cast)
  // a partial InsertUserProfile just to flip two booleans. Returns the fresh
  // profile so callers can echo state back to the client.
  async setCycleOptIns(
    userId: string,
    opts: { trackingOptIn: boolean; coachShareOptIn: boolean },
  ): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (!existing) {
      const [created] = await db.insert(userProfiles).values({
        userId,
        cycleTrackingOptIn: opts.trackingOptIn,
        cycleCoachShareOptIn: opts.coachShareOptIn,
      }).returning();
      return created;
    }
    const [updated] = await db.update(userProfiles)
      .set({
        cycleTrackingOptIn: opts.trackingOptIn,
        cycleCoachShareOptIn: opts.coachShareOptIn,
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId))
      .returning();
    return updated;
  }

  // ── Task #270 — Menstrual cycle logs ───────────────────────────────────────
  // Upsert by (userId, logDate) so the athlete can edit today's entry by re-
  // posting from the recovery page. Conflict target matches the unique index
  // declared on the table.
  async upsertMenstrualCycleLog(data: InsertMenstrualCycleLog): Promise<MenstrualCycleLog> {
    // Partial-update semantics so the same upsert can handle two distinct
    // call patterns without crosstalk:
    //   • Full save from the cycle log card → all fields supplied; explicit
    //     `null` MUST clear (so the athlete can deselect a flow level or
    //     remove a previously-set symptom severity).
    //   • Severity-only patch from /api/check-in/adapt → only severity is
    //     supplied; other fields are `undefined` and MUST be preserved
    //     against the existing same-day row.
    //
    // Convention: caller passes `undefined` to preserve, `null` to clear,
    // or a value to set. We build the SET expression from the keys that
    // are *actually present* on the incoming object.
    const optional = [
      ["periodStartDate", menstrualCycleLogs.periodStartDate],
      ["cycleLengthDays", menstrualCycleLogs.cycleLengthDays],
      ["flowLevel", menstrualCycleLogs.flowLevel],
      ["symptoms", menstrualCycleLogs.symptoms],
      ["notes", menstrualCycleLogs.notes],
      ["lutealSymptomSeverity", menstrualCycleLogs.lutealSymptomSeverity],
    ] as const;
    const setExpr: Record<string, unknown> = { updatedAt: new Date() };
    const dataAsRecord = data as unknown as Record<string, unknown>;
    for (const [key, column] of optional) {
      if (key in dataAsRecord) {
        // Present (including explicit null) → write it through.
        setExpr[key] = dataAsRecord[key];
      } else {
        // Absent → preserve the existing column value on conflict.
        setExpr[key] = column;
      }
    }
    const [created] = await db.insert(menstrualCycleLogs).values(data)
      .onConflictDoUpdate({
        target: [menstrualCycleLogs.userId, menstrualCycleLogs.logDate],
        set: setExpr,
      })
      .returning();
    return created;
  }

  async getMenstrualCycleLogs(userId: string, opts?: { sinceDate?: string; limit?: number }): Promise<MenstrualCycleLog[]> {
    const conds = [eq(menstrualCycleLogs.userId, userId)];
    if (opts?.sinceDate) conds.push(sql`${menstrualCycleLogs.logDate} >= ${opts.sinceDate}`);
    const q = db.select().from(menstrualCycleLogs).where(and(...conds))
      .orderBy(desc(menstrualCycleLogs.logDate));
    if (opts?.limit) return q.limit(opts.limit);
    return q;
  }

  async getLatestMenstrualCycleLog(userId: string): Promise<MenstrualCycleLog | undefined> {
    const [row] = await db.select().from(menstrualCycleLogs)
      .where(eq(menstrualCycleLogs.userId, userId))
      .orderBy(desc(menstrualCycleLogs.logDate)).limit(1);
    return row;
  }

  // For phase computation we need the most recent *non-null* periodStartDate
  // (the athlete may log mid-cycle days without re-stating the period start).
  // Returned cycleLengthDays falls back to 28 when never set.
  async getLatestMenstrualPeriodStart(userId: string): Promise<{ periodStartDate: string; cycleLengthDays: number } | undefined> {
    const [row] = await db.select({
      periodStartDate: menstrualCycleLogs.periodStartDate,
      cycleLengthDays: menstrualCycleLogs.cycleLengthDays,
    }).from(menstrualCycleLogs)
      .where(and(
        eq(menstrualCycleLogs.userId, userId),
        isNotNull(menstrualCycleLogs.periodStartDate),
      ))
      .orderBy(desc(menstrualCycleLogs.periodStartDate)).limit(1);
    if (!row || !row.periodStartDate) return undefined;
    return { periodStartDate: row.periodStartDate, cycleLengthDays: row.cycleLengthDays ?? 28 };
  }

  async getProgressPhotos(userId: string): Promise<ProgressPhoto[]> {
    return db.select().from(progressPhotos).where(eq(progressPhotos.userId, userId)).orderBy(desc(progressPhotos.recordedAt));
  }

  async getProgressPhoto(id: number): Promise<ProgressPhoto | undefined> {
    const [photo] = await db.select().from(progressPhotos).where(eq(progressPhotos.id, id));
    return photo;
  }

  async createProgressPhoto(data: InsertProgressPhoto): Promise<ProgressPhoto> {
    const [created] = await db.insert(progressPhotos).values(data).returning();
    return created;
  }

  async updateProgressPhoto(id: number, data: Partial<ProgressPhoto>): Promise<ProgressPhoto> {
    const [updated] = await db.update(progressPhotos).set(data).where(eq(progressPhotos.id, id)).returning();
    return updated;
  }

  async deleteProgressPhoto(id: number, userId: string): Promise<void> {
    await db.delete(progressPhotos).where(and(eq(progressPhotos.id, id), eq(progressPhotos.userId, userId)));
  }

  async getRecompSnapshots(userId: string): Promise<RecompSnapshot[]> {
    return db.select().from(recompSnapshots).where(eq(recompSnapshots.userId, userId)).orderBy(desc(recompSnapshots.recordedAt));
  }

  async createRecompSnapshot(data: InsertRecompSnapshot): Promise<RecompSnapshot> {
    const [created] = await db.insert(recompSnapshots).values(data).returning();
    return created;
  }

  async getNutritionLogsByDate(logDate: string, userId: string): Promise<NutritionLog[]> {
    return db.select().from(nutritionLogs).where(and(eq(nutritionLogs.logDate, logDate), eq(nutritionLogs.userId, userId))).orderBy(desc(nutritionLogs.createdAt));
  }

  async getAllNutritionLogs(userId: string): Promise<NutritionLog[]> {
    return db.select().from(nutritionLogs).where(eq(nutritionLogs.userId, userId)).orderBy(desc(nutritionLogs.createdAt));
  }

  async createNutritionLog(data: InsertNutritionLog): Promise<NutritionLog> {
    const [created] = await db.insert(nutritionLogs).values(data).returning();
    return created;
  }

  async deleteNutritionLog(id: number, userId: string): Promise<void> {
    await db.delete(nutritionLogs).where(and(eq(nutritionLogs.id, id), eq(nutritionLogs.userId, userId)));
  }

  async getNutritionLogsBetween(userId: string, startDate: string, endDate: string): Promise<NutritionLog[]> {
    return db.select().from(nutritionLogs).where(
      and(
        eq(nutritionLogs.userId, userId),
        gte(nutritionLogs.logDate, startDate),
        lte(nutritionLogs.logDate, endDate),
      ),
    );
  }

  // ─── Hydration ────────────────────────────────────────────────────────
  async getHydrationLogsForDate(userId: string, logDate: string): Promise<HydrationLog[]> {
    return db.select().from(hydrationLogs)
      .where(and(eq(hydrationLogs.userId, userId), eq(hydrationLogs.logDate, logDate)))
      .orderBy(desc(hydrationLogs.createdAt));
  }

  async addHydrationLog(data: InsertHydrationLog): Promise<HydrationLog> {
    const [created] = await db.insert(hydrationLogs).values(data).returning();
    return created;
  }

  async deleteHydrationLog(userId: string, id: number): Promise<void> {
    await db.delete(hydrationLogs).where(and(eq(hydrationLogs.id, id), eq(hydrationLogs.userId, userId)));
  }

  // ─── Food database cache ────────────────────────────────────────────────
  async getCachedFood(source: string, externalId: string): Promise<FoodCache | undefined> {
    const [row] = await db.select().from(foodCache)
      .where(and(eq(foodCache.source, source), eq(foodCache.externalId, externalId)))
      .limit(1);
    return row;
  }

  async searchCachedFoods(query: string, limit = 15): Promise<FoodCache[]> {
    return db.select().from(foodCache)
      .where(ilike(foodCache.name, `%${query}%`))
      .orderBy(desc(foodCache.fetchedAt))
      .limit(limit);
  }

  async upsertFoodCache(data: InsertFoodCache): Promise<FoodCache> {
    const [row] = await db.insert(foodCache).values(data)
      .onConflictDoUpdate({
        target: [foodCache.source, foodCache.externalId],
        set: {
          name: data.name,
          brand: data.brand ?? null,
          caloriesPer100g: data.caloriesPer100g ?? null,
          proteinPer100g: data.proteinPer100g ?? null,
          carbsPer100g: data.carbsPer100g ?? null,
          fatPer100g: data.fatPer100g ?? null,
          servingG: data.servingG ?? null,
          microsPer100g: data.microsPer100g ?? null,
          fetchedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  // ─── Athletic testing ───────────────────────────────────────────────────
  async addAthleticTest(data: InsertAthleticTest): Promise<AthleticTest> {
    const [created] = await db.insert(athleticTests).values(data).returning();
    return created;
  }

  async getAthleticTests(userId: string, opts: { testType?: string; limit?: number } = {}): Promise<AthleticTest[]> {
    const conds = [eq(athleticTests.userId, userId)];
    if (opts.testType) conds.push(eq(athleticTests.testType, opts.testType));
    const q = db.select().from(athleticTests).where(and(...conds)).orderBy(desc(athleticTests.testedAt), desc(athleticTests.id));
    return opts.limit ? q.limit(opts.limit) : q;
  }

  async deleteAthleticTest(userId: string, id: number): Promise<void> {
    await db.delete(athleticTests).where(and(eq(athleticTests.id, id), eq(athleticTests.userId, userId)));
  }

  async addExternalLoadSession(data: InsertExternalLoadSession): Promise<ExternalLoadSession> {
    const [created] = await db.insert(externalLoadSessions).values(data).returning();
    return created;
  }

  async getExternalLoadSessions(userId: string, limit = 60): Promise<ExternalLoadSession[]> {
    return db.select().from(externalLoadSessions)
      .where(eq(externalLoadSessions.userId, userId))
      .orderBy(desc(externalLoadSessions.sessionDate), desc(externalLoadSessions.id))
      .limit(limit);
  }

  async deleteExternalLoadSession(userId: string, id: number): Promise<void> {
    await db.delete(externalLoadSessions).where(and(eq(externalLoadSessions.id, id), eq(externalLoadSessions.userId, userId)));
  }

  async addCoachAgentMessage(data: InsertCoachAgentMessage): Promise<CoachAgentMessage> {
    const [created] = await db.insert(coachAgentMessages).values(data).returning();
    return created;
  }

  async getCoachAgentMessages(userId: string, limit = 50): Promise<CoachAgentMessage[]> {
    const rows = await db.select().from(coachAgentMessages)
      .where(eq(coachAgentMessages.userId, userId))
      .orderBy(desc(coachAgentMessages.id))
      .limit(limit);
    return rows.reverse(); // chronological for the UI + model history
  }

  async clearCoachAgentThread(userId: string): Promise<void> {
    await db.delete(coachAgentMessages).where(eq(coachAgentMessages.userId, userId));
  }

  async startRehabProtocol(data: InsertUserRehabProtocol): Promise<UserRehabProtocol> {
    // Only one active protocol at a time — retire any existing active row.
    await db.update(userRehabProtocols)
      .set({ status: "abandoned", completedAt: new Date() })
      .where(and(eq(userRehabProtocols.userId, data.userId), eq(userRehabProtocols.status, "active")));
    const [created] = await db.insert(userRehabProtocols).values(data).returning();
    return created;
  }

  async getActiveRehabProtocol(userId: string): Promise<UserRehabProtocol | undefined> {
    const [row] = await db.select().from(userRehabProtocols)
      .where(and(eq(userRehabProtocols.userId, userId), eq(userRehabProtocols.status, "active")))
      .orderBy(desc(userRehabProtocols.startedAt)).limit(1);
    return row;
  }

  async getRehabProtocolHistory(userId: string, limit = 20): Promise<UserRehabProtocol[]> {
    return db.select().from(userRehabProtocols)
      .where(eq(userRehabProtocols.userId, userId))
      .orderBy(desc(userRehabProtocols.startedAt)).limit(limit);
  }

  async updateRehabProtocol(userId: string, id: number, patch: Partial<UserRehabProtocol>): Promise<UserRehabProtocol | undefined> {
    const [row] = await db.update(userRehabProtocols)
      .set(patch)
      .where(and(eq(userRehabProtocols.id, id), eq(userRehabProtocols.userId, userId)))
      .returning();
    return row;
  }

  // ─── Task #361 — Persisted meal plan / shopping list / dietitian chat ───
  async getMealPlan(userId: string): Promise<MealPlan | undefined> {
    const [row] = await db.select().from(mealPlans).where(eq(mealPlans.userId, userId));
    return row;
  }

  async upsertMealPlan(userId: string, days: PlanDay[], source: string = "manual"): Promise<MealPlan> {
    const now = new Date();
    const dow = now.getDay();
    const offsetToMon = (dow + 6) % 7;
    const mon = new Date(now);
    mon.setDate(now.getDate() - offsetToMon);
    const weekStart = mon.toISOString().slice(0, 10);
    const existing = await this.getMealPlan(userId);
    if (existing) {
      const [updated] = await db.update(mealPlans)
        .set({ days, source, weekStart, updatedAt: new Date() })
        .where(eq(mealPlans.userId, userId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(mealPlans)
      .values({ userId, days, source, weekStart })
      .returning();
    return created;
  }

  async getShoppingList(userId: string): Promise<ShoppingList | undefined> {
    const [row] = await db.select().from(shoppingLists).where(eq(shoppingLists.userId, userId));
    return row;
  }

  async upsertShoppingList(userId: string, data: {
    mode?: string;
    categories?: ShopCategories;
    checkedKeys?: string[];
    mealPlanId?: number | null;
    source?: string;
  }): Promise<ShoppingList> {
    const existing = await this.getShoppingList(userId);
    type ShoppingPatch = Partial<{
      mode: string;
      categories: ShopCategories;
      checkedKeys: string[];
      mealPlanId: number | null;
      source: string;
      updatedAt: Date;
    }>;
    const patch: ShoppingPatch = { updatedAt: new Date() };
    if (data.mode !== undefined) patch.mode = data.mode;
    if (data.categories !== undefined) patch.categories = data.categories;
    if (data.checkedKeys !== undefined) patch.checkedKeys = data.checkedKeys;
    if (data.mealPlanId !== undefined) patch.mealPlanId = data.mealPlanId;
    if (data.source !== undefined) patch.source = data.source;
    if (existing) {
      const [updated] = await db.update(shoppingLists)
        .set(patch)
        .where(eq(shoppingLists.userId, userId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(shoppingLists)
      .values({
        userId,
        mode: data.mode ?? "weekly",
        categories: data.categories ?? {},
        checkedKeys: data.checkedKeys ?? [],
        mealPlanId: data.mealPlanId ?? null,
        source: data.source ?? "manual",
      })
      .returning();
    return created;
  }

  async getDietitianMessages(userId: string, limit: number = 200): Promise<DietitianMessage[]> {
    const rows = await db.select().from(dietitianMessages)
      .where(eq(dietitianMessages.userId, userId))
      .orderBy(desc(dietitianMessages.createdAt))
      .limit(limit);
    return rows.reverse();
  }

  async appendDietitianMessage(data: InsertDietitianMessage): Promise<DietitianMessage> {
    const [created] = await db.insert(dietitianMessages).values(data).returning();
    return created;
  }

  async clearDietitianMessages(userId: string): Promise<void> {
    await db.delete(dietitianMessages).where(eq(dietitianMessages.userId, userId));
  }

  async updateDietaryPreferences(userId: string, prefs: string[], restrictions: string[]): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ dietaryPrefs: prefs, dietaryRestrictions: restrictions, updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles)
      .values({ userId, dietaryPrefs: prefs, dietaryRestrictions: restrictions })
      .returning();
    return created;
  }

  async updateUserSubscriptionTier(userId: string, tier: string): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ subscriptionTier: tier, updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles)
      .values({ userId, subscriptionTier: tier })
      .returning();
    return created;
  }

  async updateAthleteBilling(userId: string, data: Partial<{
    subscriptionTier: string;
    subscriptionStatus: string;
    billingInterval: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: Date | null;
    trialEndsAt: Date | null;
    subscriptionPausedUntil: Date | null;
    grandfatheredPricing: boolean;
  }>): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles)
      .values({ userId, ...data })
      .returning();
    return created;
  }

  async findAthleteByStripeCustomerId(customerId: string): Promise<UserProfile | undefined> {
    const [row] = await db.select().from(userProfiles)
      .where(eq(userProfiles.stripeCustomerId, customerId))
      .limit(1);
    return row;
  }

  async recalibrateFatLossTargetIfDue(userId: string, opts?: { force?: boolean }): Promise<{
    recalibrated: boolean;
    reason?: "not-fat-loss" | "missing-inputs" | "no-baseline" | "too-soon" | "no-new-weight";
    previousCalories?: number;
    newCalories?: number;
    previousWeightLb?: number;
    newWeightLb?: number;
    daysSinceLastTarget?: number;
  }> {
    // Lazy import keeps the storage module decoupled from the engine module
    // (avoids the circular `algorithms.ts -> storage.ts -> algorithms.ts`
    // graph that bites the worker initialization path).
    const {
      computeFatLossTarget,
      FAT_LOSS_RECALIBRATION_INTERVAL_DAYS,
    } = await import("./algorithms");

    const profile = await this.getUserProfile(userId);
    if (!profile) return { recalibrated: false, reason: "not-fat-loss" };

    const isFatLoss =
      profile.pathway === "fatLoss" ||
      profile.goalType === "lose_fat" ||
      profile.goalSubType === "lose_fat";
    // Prenatal pathway: never a deficit, so never a deficit recalibration (Session B 2026-12-20).
    if (!isFatLoss || deficitBlockedByPathway(profile.pathway)) return { recalibrated: false, reason: "not-fat-loss" };

    if (!profile.recommendedCalories) return { recalibrated: false, reason: "no-baseline" };
    if (!profile.heightInches || !profile.age || !profile.sex) {
      return { recalibrated: false, reason: "missing-inputs" };
    }

    // Pull the latest body-comp weight (if any). Using the same query path
    // as /api/body-composition keeps the "newest first" ordering consistent.
    const entries = await this.getBodyCompositionEntries(userId);
    const latestWeightEntry = entries.find((e) => e.weight && e.weight > 0);
    if (!latestWeightEntry || !latestWeightEntry.weight) {
      return { recalibrated: false, reason: "no-new-weight" };
    }
    const latestWeightRecordedAt = latestWeightEntry.recordedAt
      ? new Date(latestWeightEntry.recordedAt)
      : null;
    if (!latestWeightRecordedAt) {
      return { recalibrated: false, reason: "no-new-weight" };
    }

    // Anchor "last target set at" — fall back to the profile's updatedAt
    // when the new tracking column is null (athlete onboarded before the
    // Task #274 columns existed).
    const lastSetAt = profile.fatLossTargetSetAt
      ? new Date(profile.fatLossTargetSetAt)
      : profile.updatedAt
        ? new Date(profile.updatedAt)
        : null;
    const baselineWeightLb = profile.fatLossTargetWeightLb ?? profile.currentWeightLb ?? null;

    const dayMs = 24 * 60 * 60 * 1000;
    const daysSinceLastTarget = lastSetAt
      ? Math.floor((Date.now() - lastSetAt.getTime()) / dayMs)
      : Number.POSITIVE_INFINITY;

    // Task #344 — `force` skips the cadence + freshness gates so a confirmed
    // DEXA / RMR lab upload immediately re-anchors the deficit instead of
    // waiting for the next 14-day window to roll over.
    if (!opts?.force) {
      if (daysSinceLastTarget < FAT_LOSS_RECALIBRATION_INTERVAL_DAYS) {
        return { recalibrated: false, reason: "too-soon", daysSinceLastTarget };
      }
      // Only recalibrate when the latest weight reading was actually taken
      // *after* the current target was set — otherwise a stale historical
      // entry would trigger a redundant recompute.
      if (lastSetAt && latestWeightRecordedAt.getTime() <= lastSetAt.getTime()) {
        return { recalibrated: false, reason: "no-new-weight", daysSinceLastTarget };
      }
    }
    // Task #274 spec requires "every 2-4 weeks app re-reads latest weight,
    // recomputes BMR/TDEE, writes new target." We deliberately recalibrate
    // even when the weight hasn't moved appreciably — TDEE drift from
    // adaptive thermogenesis or activity-level changes is the whole point
    // of plateau mitigation. The notification side (caller) is gated on an
    // actual calorie-target change, so toast spam is prevented even when
    // recalibration produces an identical target.

    // Resolve the deficit. Prefer the persisted Fat Loss column; fall back
    // to a sane mid-band default (750 kcal) for athletes whose profile pre-
    // dates the new column.
    const ACTIVITY_LEVELS = [
      "sedentary",
      "lightly_active",
      "moderately_active",
      "very_active",
      "extremely_active",
    ] as const;
    type Activity = typeof ACTIVITY_LEVELS[number];
    const rawActivity = profile.activityLevel ?? "";
    const activityLevel: Activity = (ACTIVITY_LEVELS as readonly string[]).includes(rawActivity)
      ? (rawActivity as Activity)
      : "moderately_active";
    const deficitKcal = profile.fatLossDeficitKcal ?? 750;

    const result = computeFatLossTarget({
      weightLb: latestWeightEntry.weight,
      heightInches: profile.heightInches,
      age: profile.age,
      sex: profile.sex as "male" | "female",
      activityLevel,
      deficitKcal,
      // Task #344 — Use the athlete's measured RMR (from indirect
      // calorimetry uploads) when available so the recalibrator targets
      // their true metabolic rate instead of the Mifflin-St Jeor estimate.
      // Gate by MEASURED_RMR_FRESHNESS_DAYS — RMR drifts as composition
      // changes, so a stale lab value should fall back to the estimate.
      measuredRmrKcal: (() => {
        if (!profile.measuredRmrKcal) return null;
        if (!profile.measuredRmrDate) return null;
        const d = new Date(profile.measuredRmrDate);
        if (Number.isNaN(d.getTime())) return null;
        const ageDays = (Date.now() - d.getTime()) / 86_400_000;
        return ageDays > MEASURED_RMR_FRESHNESS_DAYS ? null : profile.measuredRmrKcal;
      })(),
    });

    const previousCalories = profile.recommendedCalories;
    const now = new Date();
    await db.update(userProfiles)
      .set({
        recommendedCalories: result.calories,
        recommendedProteinG: result.proteinG,
        recommendedCarbsG: result.carbsG,
        recommendedFatG: result.fatG,
        currentWeightLb: latestWeightEntry.weight,
        fatLossDeficitKcal: deficitKcal,
        fatLossTargetWeightLb: latestWeightEntry.weight,
        fatLossTargetSetAt: now,
        updatedAt: now,
      })
      .where(eq(userProfiles.id, profile.id));

    return {
      recalibrated: true,
      previousCalories,
      newCalories: result.calories,
      previousWeightLb: baselineWeightLb ?? undefined,
      newWeightLb: latestWeightEntry.weight,
      daysSinceLastTarget,
    };
  }

  async recordFormCheck(userId: string): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ lastFormCheckDate: new Date(), formCheckCredits: 0, updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles)
      .values({ userId, lastFormCheckDate: new Date(), formCheckCredits: 0 })
      .returning();
    return created;
  }

  async getVideoCoachUsageCount(userId: string, usageDate: string): Promise<number> {
    const [row] = await db.select().from(videoCoachUsage)
      .where(and(eq(videoCoachUsage.userId, userId), eq(videoCoachUsage.usageDate, usageDate)))
      .limit(1);
    return row?.count ?? 0;
  }

  async hasVideoCoachUsageHistory(userId: string): Promise<boolean> {
    const [row] = await db.select({ id: videoCoachUsage.id }).from(videoCoachUsage)
      .where(eq(videoCoachUsage.userId, userId))
      .limit(1);
    return !!row;
  }

  async incrementVideoCoachUsageIfUnderLimit(userId: string, usageDate: string, limit: number): Promise<number | null> {
    // Atomic check-and-increment so concurrent /api/video-coach/analyze calls
    // can't all read "remaining > 0" before any of them commits. The ON CONFLICT
    // UPDATE only fires (and only RETURNING-emits a row) when the existing
    // count is still below the per-tier daily limit. If the WHERE filter
    // rejects no row is returned and we know the cap is exhausted.
    const rows = await db.insert(videoCoachUsage)
      .values({ userId, usageDate, count: 1 })
      .onConflictDoUpdate({
        target: [videoCoachUsage.userId, videoCoachUsage.usageDate],
        set: { count: sql`${videoCoachUsage.count} + 1`, updatedAt: new Date() },
        setWhere: sql`${videoCoachUsage.count} < ${limit}`,
      })
      .returning({ count: videoCoachUsage.count });
    return rows[0]?.count ?? null;
  }

  async refundVideoCoachUsage(userId: string, usageDate: string): Promise<void> {
    // Give back a form check whose AI analysis failed (never below zero).
    await db.update(videoCoachUsage)
      .set({ count: sql`${videoCoachUsage.count} - 1`, updatedAt: new Date() })
      .where(and(eq(videoCoachUsage.userId, userId), eq(videoCoachUsage.usageDate, usageDate), sql`${videoCoachUsage.count} > 0`));
  }

  async getVideoCoachUsageForUsersSince(userIds: string[], sinceDate: string): Promise<VideoCoachUsage[]> {
    if (userIds.length === 0) return [];
    return db.select().from(videoCoachUsage)
      .where(and(
        inArray(videoCoachUsage.userId, userIds),
        gte(videoCoachUsage.usageDate, sinceDate),
      ));
  }

  async getAllVideoCoachUsageSince(sinceDate: string): Promise<VideoCoachUsage[]> {
    return db.select().from(videoCoachUsage)
      .where(gte(videoCoachUsage.usageDate, sinceDate));
  }

  async getExerciseSwaps(userProgramId: number, userId: string): Promise<ExerciseSwap[]> {
    return db.select().from(exerciseSwaps).where(
      and(eq(exerciseSwaps.userProgramId, userProgramId), eq(exerciseSwaps.userId, userId))
    );
  }

  async createExerciseSwap(data: InsertExerciseSwap): Promise<ExerciseSwap> {
    await db.delete(exerciseSwaps).where(
      and(
        eq(exerciseSwaps.userProgramId, data.userProgramId),
        eq(exerciseSwaps.programExerciseId, data.programExerciseId),
        eq(exerciseSwaps.userId, data.userId)
      )
    );
    // Cast: Drizzle's generated insert type widens jsonb-with-$type to
    // include `Json` (string-formed) which doesn't unify with the typed
    // shape. The runtime value is always the typed object.
    const [created] = await db.insert(exerciseSwaps).values(data as any).returning();
    return created;
  }

  async deleteExerciseSwap(id: number, userId: string): Promise<void> {
    await db.delete(exerciseSwaps).where(
      and(eq(exerciseSwaps.id, id), eq(exerciseSwaps.userId, userId))
    );
  }

  async deleteExerciseSwapByProgramExercise(programExerciseId: number, userProgramId: number, userId: string): Promise<void> {
    await db.delete(exerciseSwaps).where(
      and(
        eq(exerciseSwaps.programExerciseId, programExerciseId),
        eq(exerciseSwaps.userProgramId, userProgramId),
        eq(exerciseSwaps.userId, userId)
      )
    );
  }

  async getActiveSwapForSlot(userId: string, programExerciseId: number): Promise<ExerciseSwap | undefined> {
    const [row] = await db.select({ swap: exerciseSwaps }).from(exerciseSwaps)
      .innerJoin(userPrograms, eq(userPrograms.id, exerciseSwaps.userProgramId))
      .where(and(
        eq(exerciseSwaps.userId, userId),
        eq(exerciseSwaps.programExerciseId, programExerciseId),
        eq(userPrograms.userId, userId),
        eq(userPrograms.isActive, true),
      ))
      .orderBy(desc(exerciseSwaps.createdAt))
      .limit(1);
    return row?.swap;
  }

  async getRecentExerciseSwapsForUser(userId: string, limit: number): Promise<ExerciseSwap[]> {
    return db.select().from(exerciseSwaps)
      .where(eq(exerciseSwaps.userId, userId))
      .orderBy(desc(exerciseSwaps.createdAt))
      .limit(limit);
  }

  // Task #385 — Training-calendar reschedule overrides. Stored per
  // (userProgramId, dateKey); upsert deletes any existing row for the same
  // date before inserting so the unique index on (userProgramId, dateKey)
  // can never collide. We always include `userId` in the WHERE clause as a
  // defense-in-depth check even though the FK to user_programs already
  // restricts the row to the owner.
  async getTrainingRescheduleOverrides(userId: string, userProgramId: number): Promise<TrainingRescheduleOverride[]> {
    return db.select().from(trainingRescheduleOverrides).where(
      and(
        eq(trainingRescheduleOverrides.userId, userId),
        eq(trainingRescheduleOverrides.userProgramId, userProgramId),
      ),
    );
  }

  async upsertTrainingRescheduleOverride(data: InsertTrainingRescheduleOverride): Promise<TrainingRescheduleOverride> {
    await db.delete(trainingRescheduleOverrides).where(
      and(
        eq(trainingRescheduleOverrides.userId, data.userId),
        eq(trainingRescheduleOverrides.userProgramId, data.userProgramId),
        eq(trainingRescheduleOverrides.dateKey, data.dateKey),
      ),
    );
    const [created] = await db.insert(trainingRescheduleOverrides).values(data).returning();
    return created;
  }

  async deleteTrainingRescheduleOverride(userId: string, userProgramId: number, dateKey: string): Promise<void> {
    await db.delete(trainingRescheduleOverrides).where(
      and(
        eq(trainingRescheduleOverrides.userId, userId),
        eq(trainingRescheduleOverrides.userProgramId, userProgramId),
        eq(trainingRescheduleOverrides.dateKey, dateKey),
      ),
    );
  }

  // Task #412 — Ghost Mode day resolutions. The (user, resolution_date)
  // unique index lets us safely upsert from the lazy evaluator without
  // a race; we delete-then-insert so a re-evaluation can refresh the
  // evidence payload while preserving the row's id semantics for the
  // caller. Coach overrides go through a dedicated update so we don't
  // accidentally clobber the override flag on a rerun.
  async upsertDayResolution(data: InsertDayResolution): Promise<DayResolution> {
    const existing = await this.getDayResolution(data.userId, data.resolutionDate);
    if (existing) {
      // Never overwrite a row the coach has already overridden — the
      // override is the authoritative state and a fresh wearable sync
      // shouldn't silently un-flag the day for them.
      if (existing.coachOverridden) return existing;
      const [updated] = await db.update(dayResolutions)
        .set({ status: data.status, evidence: data.evidence ?? null })
        .where(eq(dayResolutions.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(dayResolutions).values(data).returning();
    return created;
  }

  async getDayResolutions(userId: string, sinceDate: string): Promise<DayResolution[]> {
    return db.select().from(dayResolutions).where(
      and(
        eq(dayResolutions.userId, userId),
        gte(dayResolutions.resolutionDate, sinceDate),
      ),
    ).orderBy(desc(dayResolutions.resolutionDate));
  }

  async getDayResolution(userId: string, resolutionDate: string): Promise<DayResolution | undefined> {
    const [row] = await db.select().from(dayResolutions).where(
      and(
        eq(dayResolutions.userId, userId),
        eq(dayResolutions.resolutionDate, resolutionDate),
      ),
    ).limit(1);
    return row;
  }

  async setDayResolutionCoachOverride(userId: string, resolutionDate: string, coachUserId: string): Promise<DayResolution | undefined> {
    const [updated] = await db.update(dayResolutions)
      .set({
        coachOverridden: true,
        coachOverriddenAt: new Date(),
        coachOverriddenBy: coachUserId,
      })
      .where(and(
        eq(dayResolutions.userId, userId),
        eq(dayResolutions.resolutionDate, resolutionDate),
      ))
      .returning();
    return updated;
  }

  async getCoachProfile(coachUserId: string): Promise<CoachProfile | undefined> {
    const [profile] = await db.select().from(coachProfiles).where(eq(coachProfiles.coachUserId, coachUserId)).limit(1);
    return profile;
  }

  async getCoachProfileBySlug(slug: string): Promise<CoachProfile | undefined> {
    const [profile] = await db.select().from(coachProfiles).where(eq(coachProfiles.slug, slug)).limit(1);
    return profile;
  }

  async getCoachForClient(clientUserId: string): Promise<CoachProfile | undefined> {
    const [rel] = await db.select().from(coachClients)
      .where(eq(coachClients.clientUserId, clientUserId))
      .orderBy(desc(coachClients.joinedAt))
      .limit(1);
    if (!rel) return undefined;
    return this.getCoachProfile(rel.coachUserId);
  }

  async upsertCoachProfile(data: InsertCoachProfile): Promise<CoachProfile> {
    // One atomic statement on the unique coach_user_id. A check-then-insert
    // raced GET /api/coach/profile (which creates the row lazily) and a new
    // coach's first PATCH: the loser got a duplicate-key 500.
    const { coachUserId: _key, ...changes } = data as InsertCoachProfile & Record<string, unknown>;
    const [row] = await db.insert(coachProfiles).values(data)
      .onConflictDoUpdate({ target: coachProfiles.coachUserId, set: { ...changes, updatedAt: new Date() } })
      .returning();
    return row;
  }

  // Flip onboardingComplete from false→true atomically. Returns the profile
  // if THIS call performed the flip (so the caller can fire the welcome
  // email), and `null` if the row was already complete or missing. Used by
  // PATCH /api/coach/onboarding-complete so concurrent requests cannot
  // both trigger duplicate welcome emails.
  async completeCoachOnboardingIfPending(coachUserId: string): Promise<CoachProfile | null> {
    const [updated] = await db.update(coachProfiles)
      .set({ onboardingComplete: true, updatedAt: new Date() })
      .where(and(eq(coachProfiles.coachUserId, coachUserId), eq(coachProfiles.onboardingComplete, false)))
      .returning();
    return updated ?? null;
  }

  async backfillCoachOnboarding(): Promise<void> {
    // Set onboardingComplete=true for all coaches that still have false.
    // Called once on first boot via the migration marker pattern (see below).
    await db.update(coachProfiles)
      .set({ onboardingComplete: true })
      .where(eq(coachProfiles.onboardingComplete, false));
  }

  async hasRanMigration(key: string): Promise<boolean> {
    const rows = await db.select().from(systemMigrations).where(eq(systemMigrations.key, key));
    return rows.length > 0;
  }

  async markMigrationRan(key: string): Promise<void> {
    await db.insert(systemMigrations).values({ key }).onConflictDoNothing();
  }

  async getCoachClients(coachUserId: string): Promise<CoachClient[]> {
    return db.select().from(coachClients).where(eq(coachClients.coachUserId, coachUserId)).orderBy(desc(coachClients.joinedAt));
  }

  async getCoachClient(coachUserId: string, clientUserId: string): Promise<CoachClient | undefined> {
    const [rel] = await db.select().from(coachClients).where(
      and(eq(coachClients.coachUserId, coachUserId), eq(coachClients.clientUserId, clientUserId))
    ).limit(1);
    return rel;
  }

  async updateCoachClient(coachUserId: string, clientUserId: string, data: Partial<{ notes: string | null; checkinTemplateNote: string | null }>): Promise<CoachClient | undefined> {
    const [row] = await db.update(coachClients).set(data)
      .where(and(eq(coachClients.coachUserId, coachUserId), eq(coachClients.clientUserId, clientUserId)))
      .returning();
    return row;
  }

  async addCoachClient(data: InsertCoachClient): Promise<CoachClient> {
    const [created] = await db.insert(coachClients).values(data).returning();
    return created;
  }

  async tryAddCoachClientAtomic(
    coachUserId: string,
    clientUserId: string,
    limit: number,
    joinedVia: "app" | "found_coach" = "app",
  ): Promise<
    | { ok: true; rel: CoachClient; count: number; alreadyJoined: boolean }
    | { ok: false; count: number; limit: number }
  > {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${coachUserId}))`);

      const [existing] = await tx
        .select()
        .from(coachClients)
        .where(
          and(
            eq(coachClients.coachUserId, coachUserId),
            eq(coachClients.clientUserId, clientUserId),
          ),
        )
        .limit(1);

      const rows = await tx
        .select({ id: coachClients.id })
        .from(coachClients)
        .where(eq(coachClients.coachUserId, coachUserId));
      const count = rows.length;

      if (existing) {
        return { ok: true as const, rel: existing, count, alreadyJoined: true };
      }
      if (count >= limit) {
        return { ok: false as const, count, limit };
      }
      const [created] = await tx
        .insert(coachClients)
        .values({ coachUserId, clientUserId, joinedVia })
        .returning();
      return { ok: true as const, rel: created, count: count + 1, alreadyJoined: false };
    });
  }

  /** She signed in at the coach's own app address, so she is in that app from now on. */
  async moveClientIntoCoachApp(coachUserId: string, clientUserId: string): Promise<void> {
    await db.update(coachClients).set({ joinedVia: "app" })
      .where(and(eq(coachClients.coachUserId, coachUserId), eq(coachClients.clientUserId, clientUserId)));
  }

  async removeCoachClient(coachUserId: string, clientUserId: string): Promise<void> {
    await db.delete(coachClients).where(
      and(eq(coachClients.coachUserId, coachUserId), eq(coachClients.clientUserId, clientUserId))
    );
  }

  async getClientCoach(clientUserId: string): Promise<CoachClient | undefined> {
    const [rel] = await db.select().from(coachClients).where(eq(coachClients.clientUserId, clientUserId)).limit(1);
    return rel;
  }

  async createClientInvite(data: InsertClientInvite): Promise<ClientInvite> {
    const [created] = await db.insert(clientInvites).values(data).returning();
    return created;
  }

  async getClientInvite(token: string): Promise<ClientInvite | undefined> {
    const [invite] = await db.select().from(clientInvites).where(eq(clientInvites.token, token)).limit(1);
    return invite;
  }

  async acceptClientInvite(token: string, clientUserId: string): Promise<ClientInvite> {
    const [updated] = await db.update(clientInvites)
      .set({ usedAt: new Date(), usedByUserId: clientUserId })
      .where(eq(clientInvites.token, token))
      .returning();
    return updated;
  }

  async upgradeUserToCoach(userId: string): Promise<UserProfile> {
    const existing = await this.getUserProfile(userId);
    if (existing) {
      const [updated] = await db.update(userProfiles)
        .set({ role: "coach", updatedAt: new Date() })
        .where(eq(userProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(userProfiles).values({ userId, role: "coach" }).returning();
    return created;
  }

  async createCoachAssignment(data: InsertCoachAssignment): Promise<CoachAssignment> {
    const [created] = await db.insert(coachAssignments).values(data).returning();
    return created;
  }

  async getCoachAssignments(coachUserId: string, clientUserId: string): Promise<CoachAssignment[]> {
    return db.select().from(coachAssignments)
      .where(and(eq(coachAssignments.coachUserId, coachUserId), eq(coachAssignments.clientUserId, clientUserId)))
      .orderBy(desc(coachAssignments.assignedAt));
  }

  async getClientAssignments(clientUserId: string): Promise<CoachAssignment[]> {
    return db.select().from(coachAssignments)
      .where(eq(coachAssignments.clientUserId, clientUserId))
      .orderBy(desc(coachAssignments.assignedAt));
  }

  async markAssignmentSeen(id: number): Promise<CoachAssignment> {
    const [updated] = await db.update(coachAssignments)
      .set({ seenByClient: true })
      .where(eq(coachAssignments.id, id))
      .returning();
    return updated;
  }

  async deactivateCoachAssignment(id: number, coachUserId: string): Promise<void> {
    await db.update(coachAssignments)
      .set({ isActive: false })
      .where(and(eq(coachAssignments.id, id), eq(coachAssignments.coachUserId, coachUserId)));
  }

  async createCoachAiReport(data: InsertCoachAiReport): Promise<CoachAiReport> {
    const [created] = await db.insert(coachAiReports).values(data).returning();
    return created;
  }

  async getCoachAiReports(coachUserId: string, clientUserId: string): Promise<CoachAiReport[]> {
    return db.select().from(coachAiReports)
      .where(and(eq(coachAiReports.coachUserId, coachUserId), eq(coachAiReports.clientUserId, clientUserId)))
      .orderBy(desc(coachAiReports.generatedAt));
  }

  async getCoachAiReport(id: number): Promise<CoachAiReport | undefined> {
    const [report] = await db.select().from(coachAiReports).where(eq(coachAiReports.id, id));
    return report;
  }

  async getCoachAiReportByToken(token: string): Promise<CoachAiReport | undefined> {
    const [report] = await db.select().from(coachAiReports).where(eq(coachAiReports.shareToken, token));
    return report;
  }

  async updateCoachAiReportNotes(id: number, coachUserId: string, notes: string): Promise<CoachAiReport> {
    const [updated] = await db.update(coachAiReports)
      .set({ coachNotes: notes })
      .where(and(eq(coachAiReports.id, id), eq(coachAiReports.coachUserId, coachUserId)))
      .returning();
    return updated;
  }

  async createCoachPayment(data: InsertCoachPayment): Promise<CoachPayment> {
    const [created] = await db.insert(coachPayments).values(data).returning();
    return created;
  }

  async getCoachPayments(coachUserId: string): Promise<CoachPayment[]> {
    return db.select().from(coachPayments)
      .where(eq(coachPayments.coachUserId, coachUserId))
      .orderBy(desc(coachPayments.paidAt));
  }

  async getCoachPaymentsCount(coachUserId: string): Promise<number> {
    const rows = await db.select().from(coachPayments)
      .where(eq(coachPayments.coachUserId, coachUserId));
    return rows.length;
  }

  async createCoachAlert(data: InsertCoachAlert): Promise<CoachAlert> {
    const [created] = await db.insert(coachAlerts).values(data).returning();
    return created;
  }

  // Task #273 — Persisted churn-risk snapshot per coach×client. The unique
  // constraint on (coach_user_id, client_user_id) lets us upsert on each scan
  // so the table never accumulates stale rows for the same relationship.
  async upsertChurnRiskSnapshot(data: InsertChurnRiskSnapshot): Promise<ChurnRiskSnapshot> {
    const [row] = await db.insert(churnRiskSnapshots).values(data)
      .onConflictDoUpdate({
        target: [churnRiskSnapshots.coachUserId, churnRiskSnapshots.clientUserId],
        set: {
          riskLevel: data.riskLevel,
          score: data.score ?? 0,
          insufficientData: data.insufficientData ?? false,
          signals: data.signals ?? [],
          computedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getChurnRiskSnapshotsForCoach(coachUserId: string): Promise<ChurnRiskSnapshot[]> {
    return db.select().from(churnRiskSnapshots)
      .where(eq(churnRiskSnapshots.coachUserId, coachUserId))
      .orderBy(desc(churnRiskSnapshots.score));
  }

  async getChurnRiskSnapshot(coachUserId: string, clientUserId: string): Promise<ChurnRiskSnapshot | undefined> {
    const [row] = await db.select().from(churnRiskSnapshots)
      .where(and(
        eq(churnRiskSnapshots.coachUserId, coachUserId),
        eq(churnRiskSnapshots.clientUserId, clientUserId),
      )).limit(1);
    return row;
  }

  // Task #276 — Energy Availability snapshots: idempotent upsert keyed on
  // (user_id, snapshot_date). Re-running EA computation on the same day
  // overwrites the previous row so the latest intake/exercise totals are
  // always reflected without inflating the table.
  async upsertEnergyAvailabilitySnapshot(data: InsertEnergyAvailabilitySnapshot): Promise<EnergyAvailabilitySnapshot> {
    const [row] = await db
      .insert(energyAvailabilitySnapshots)
      .values(data)
      .onConflictDoUpdate({
        target: [energyAvailabilitySnapshots.userId, energyAvailabilitySnapshots.snapshotDate],
        set: {
          ea: data.ea ?? null,
          tier: data.tier,
          daysCounted: data.daysCounted ?? 0,
          fatFreeMassKg: data.fatFreeMassKg ?? 0,
          avgIntakeKcal: data.avgIntakeKcal ?? 0,
          avgExerciseKcal: data.avgExerciseKcal ?? 0,
          computedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getEnergyAvailabilitySnapshots(userId: string, limit = 30): Promise<EnergyAvailabilitySnapshot[]> {
    return db.select().from(energyAvailabilitySnapshots)
      .where(eq(energyAvailabilitySnapshots.userId, userId))
      .orderBy(desc(energyAvailabilitySnapshots.snapshotDate))
      .limit(limit);
  }

  async getLatestEnergyAvailabilitySnapshot(userId: string): Promise<EnergyAvailabilitySnapshot | undefined> {
    const [row] = await db.select().from(energyAvailabilitySnapshots)
      .where(eq(energyAvailabilitySnapshots.userId, userId))
      .orderBy(desc(energyAvailabilitySnapshots.snapshotDate))
      .limit(1);
    return row;
  }

  // Unified Daily Synthesis — idempotent upsert keyed on (user_id,
  // synthesis_date). Re-running synthesis the same day overwrites in place.
  async upsertDailySynthesis(data: InsertDailySynthesis): Promise<DailySynthesisRow> {
    const [row] = await db
      .insert(dailySynthesis)
      .values(data)
      .onConflictDoUpdate({
        target: [dailySynthesis.userId, dailySynthesis.synthesisDate],
        set: {
          headline: data.headline,
          priority: data.priority ?? "normal",
          payload: data.payload,
          computedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getDailySynthesis(userId: string, date: string): Promise<DailySynthesisRow | undefined> {
    const [row] = await db.select().from(dailySynthesis)
      .where(and(eq(dailySynthesis.userId, userId), eq(dailySynthesis.synthesisDate, date)))
      .limit(1);
    return row;
  }

  async getLatestDailySynthesis(userId: string): Promise<DailySynthesisRow | undefined> {
    const [row] = await db.select().from(dailySynthesis)
      .where(eq(dailySynthesis.userId, userId))
      .orderBy(desc(dailySynthesis.synthesisDate))
      .limit(1);
    return row;
  }

  async getCoachAlerts(coachUserId: string, opts: { unseenOnly?: boolean; openOnly?: boolean; limit?: number } = {}): Promise<CoachAlert[]> {
    const conds = [eq(coachAlerts.coachUserId, coachUserId)];
    if (opts.unseenOnly) conds.push(sql`${coachAlerts.seenAt} IS NULL`);
    if (opts.openOnly) {
      conds.push(eq(coachAlerts.resolved, false));
      conds.push(sql`(${coachAlerts.snoozedUntil} IS NULL OR ${coachAlerts.snoozedUntil} < NOW())`);
    }
    const q = db.select().from(coachAlerts).where(and(...conds)).orderBy(desc(coachAlerts.createdAt));
    return opts.limit ? q.limit(opts.limit) : q;
  }

  async markCoachAlertSeen(id: number, coachUserId: string): Promise<CoachAlert> {
    const [updated] = await db.update(coachAlerts)
      .set({ seenAt: new Date() })
      .where(and(eq(coachAlerts.id, id), eq(coachAlerts.coachUserId, coachUserId)))
      .returning();
    return updated;
  }

  async resolveCoachAlert(id: number, coachUserId: string, resolution?: string): Promise<CoachAlert> {
    const [updated] = await db.update(coachAlerts)
      .set({ resolved: true, resolvedAt: new Date(), resolution: resolution || null, seenAt: new Date() })
      .where(and(eq(coachAlerts.id, id), eq(coachAlerts.coachUserId, coachUserId)))
      .returning();
    return updated;
  }

  async snoozeCoachAlert(id: number, coachUserId: string, until: Date): Promise<CoachAlert> {
    const [updated] = await db.update(coachAlerts)
      .set({ snoozedUntil: until, seenAt: new Date() })
      .where(and(eq(coachAlerts.id, id), eq(coachAlerts.coachUserId, coachUserId)))
      .returning();
    return updated;
  }

  // Task #257: bulk snooze/resolve runs in a single transaction. We first
  // verify every requested alert id belongs to this coach (so a malicious
  // client can't sneak another coach's id into the list); if any verification
  // or update fails the whole batch is rolled back so the UI never sees a
  // half-applied state.
  async bulkUpdateCoachAlerts(
    coachUserId: string,
    alertIds: number[],
    action: { type: "snooze"; until: Date } | { type: "resolve"; resolution?: string },
  ): Promise<CoachAlert[]> {
    if (alertIds.length === 0) return [];
    const ids = Array.from(new Set(alertIds));
    return await db.transaction(async (tx) => {
      const owned = await tx.select({ id: coachAlerts.id }).from(coachAlerts)
        .where(and(eq(coachAlerts.coachUserId, coachUserId), inArray(coachAlerts.id, ids)));
      if (owned.length !== ids.length) {
        throw new Error("One or more alerts not found for this coach");
      }
      const now = new Date();
      const setPayload =
        action.type === "snooze"
          ? { snoozedUntil: action.until, seenAt: now }
          : { resolved: true, resolvedAt: now, resolution: action.resolution || null, seenAt: now };
      const updated = await tx.update(coachAlerts)
        .set(setPayload)
        .where(and(eq(coachAlerts.coachUserId, coachUserId), inArray(coachAlerts.id, ids)))
        .returning();
      if (updated.length !== ids.length) {
        throw new Error("Bulk update affected unexpected row count");
      }
      return updated;
    });
  }

  async findOpenAlertByTypeClient(coachUserId: string, clientUserId: string, type: string): Promise<CoachAlert | undefined> {
    const [row] = await db.select().from(coachAlerts).where(and(
      eq(coachAlerts.coachUserId, coachUserId),
      eq(coachAlerts.clientUserId, clientUserId),
      eq(coachAlerts.type, type),
      eq(coachAlerts.resolved, false),
    )).orderBy(desc(coachAlerts.createdAt)).limit(1);
    return row;
  }

  // Lookup an open alert whose payload.sessionId matches. Used by the
  // session reschedule flow to resolve the *exact* alert tied to the
  // session being acted on, not just the most-recent alert for that
  // athlete (which would be wrong if the same athlete has pending
  // proposals on multiple sessions).
  async findOpenAlertBySessionId(coachUserId: string, sessionId: number, type: string): Promise<CoachAlert | undefined> {
    const [row] = await db.select().from(coachAlerts).where(and(
      eq(coachAlerts.coachUserId, coachUserId),
      eq(coachAlerts.type, type),
      eq(coachAlerts.resolved, false),
      sql`(${coachAlerts.payload} ->> 'sessionId')::int = ${sessionId}`,
    )).orderBy(desc(coachAlerts.createdAt)).limit(1);
    return row;
  }

  // Task #266 — Biomarker panels
  async createBiomarkerPanel(data: InsertBiomarkerPanel): Promise<BiomarkerPanel> {
    const [created] = await db.insert(biomarkerPanels).values(data).returning();
    return created;
  }

  async getBiomarkerPanels(clientUserId: string): Promise<BiomarkerPanel[]> {
    return db.select().from(biomarkerPanels)
      .where(eq(biomarkerPanels.clientUserId, clientUserId))
      .orderBy(desc(biomarkerPanels.labDate), desc(biomarkerPanels.id));
  }

  async getLatestBiomarkerPanel(clientUserId: string): Promise<BiomarkerPanel | undefined> {
    const [row] = await db.select().from(biomarkerPanels)
      .where(eq(biomarkerPanels.clientUserId, clientUserId))
      .orderBy(desc(biomarkerPanels.labDate), desc(biomarkerPanels.id))
      .limit(1);
    return row;
  }

  // Task #415 — Healthspan biomarker history methods. ─────────────────────
  async upsertBiomarkerHistory(data: {
    userId: string; key: string; value: number; unit: string;
    observedDate: string; source: string;
    labReportId?: number | null; biomarkerPanelId?: number | null;
    notes?: string | null;
  }): Promise<void> {
    await db.insert(biomarkerHistory).values({
      userId: data.userId,
      key: data.key,
      value: data.value,
      unit: data.unit,
      observedDate: data.observedDate,
      source: data.source,
      labReportId: data.labReportId ?? null,
      biomarkerPanelId: data.biomarkerPanelId ?? null,
      notes: data.notes ?? null,
    }).onConflictDoUpdate({
      target: [biomarkerHistory.userId, biomarkerHistory.key, biomarkerHistory.observedDate],
      set: {
        value: data.value,
        unit: data.unit,
        source: data.source,
        labReportId: data.labReportId ?? null,
        biomarkerPanelId: data.biomarkerPanelId ?? null,
        notes: data.notes ?? null,
      },
    });
  }

  async getBiomarkerHistory(userId: string, key: string, sinceDate?: string) {
    const conds = [eq(biomarkerHistory.userId, userId), eq(biomarkerHistory.key, key)];
    if (sinceDate) conds.push(gte(biomarkerHistory.observedDate, sinceDate));
    const rows = await db.select({
      id: biomarkerHistory.id,
      key: biomarkerHistory.key,
      value: biomarkerHistory.value,
      unit: biomarkerHistory.unit,
      observedDate: biomarkerHistory.observedDate,
      source: biomarkerHistory.source,
      labReportId: biomarkerHistory.labReportId,
      biomarkerPanelId: biomarkerHistory.biomarkerPanelId,
    }).from(biomarkerHistory).where(and(...conds)).orderBy(asc(biomarkerHistory.observedDate));
    return rows;
  }

  // Task #415 — getAllBiomarkerHistory must include labReportId /
  // biomarkerPanelId so dashboard cards can show accurate provenance
  // ("from DEXA scan on 3/12/25") and link back to the source document
  // instead of falling back to a generic source label.
  async getAllBiomarkerHistory(userId: string, sinceDate?: string) {
    const conds = [eq(biomarkerHistory.userId, userId)];
    if (sinceDate) conds.push(gte(biomarkerHistory.observedDate, sinceDate));
    const rows = await db.select({
      id: biomarkerHistory.id,
      key: biomarkerHistory.key,
      value: biomarkerHistory.value,
      unit: biomarkerHistory.unit,
      observedDate: biomarkerHistory.observedDate,
      source: biomarkerHistory.source,
      labReportId: biomarkerHistory.labReportId,
      biomarkerPanelId: biomarkerHistory.biomarkerPanelId,
    }).from(biomarkerHistory).where(and(...conds)).orderBy(asc(biomarkerHistory.observedDate));
    return rows;
  }

  async getLatestBiomarkerPanelsForClients(clientUserIds: string[]): Promise<Map<string, BiomarkerPanel>> {
    const map = new Map<string, BiomarkerPanel>();
    if (clientUserIds.length === 0) return map;
    const rows = await db.select().from(biomarkerPanels)
      .where(inArray(biomarkerPanels.clientUserId, clientUserIds))
      .orderBy(desc(biomarkerPanels.labDate), desc(biomarkerPanels.id));
    for (const row of rows) {
      // Rows are sorted newest-first per labDate desc + id desc; first hit per
      // client wins.
      if (!map.has(row.clientUserId)) map.set(row.clientUserId, row);
    }
    return map;
  }

  async deleteBiomarkerPanel(id: number): Promise<void> {
    await db.delete(biomarkerPanels).where(eq(biomarkerPanels.id, id));
  }

  // ── Task #344 — Lab & Test reports ────────────────────────────────────
  // Drafts are created on upload and updated/transitioned to "confirmed"
  // by the review screen. Querying by user is the common access path
  // (athlete history view + coach client-detail history).
  async createLabReport(data: InsertLabReport): Promise<LabReport> {
    const [created] = await db.insert(labReports).values(data).returning();
    return created;
  }
  async updateLabReport(id: number, data: Partial<LabReport>): Promise<LabReport> {
    const [updated] = await db.update(labReports).set(data).where(eq(labReports.id, id)).returning();
    return updated;
  }
  async getLabReport(id: number): Promise<LabReport | undefined> {
    const [row] = await db.select().from(labReports).where(eq(labReports.id, id));
    return row;
  }
  async getLabReports(userId: string): Promise<LabReport[]> {
    return db.select().from(labReports)
      .where(eq(labReports.userId, userId))
      .orderBy(desc(labReports.createdAt), desc(labReports.id));
  }
  async deleteLabReport(id: number): Promise<void> {
    await db.delete(labReports).where(eq(labReports.id, id));
  }

  // ── Task #277 — Rehab pain check-ins (24-hour pain rule) ──────────────
  // UPSERT keyed on (userId, workoutLogId): if the athlete edits their
  // 24-hour score, we overwrite the same row instead of appending duplicates.
  async upsertRehabPainCheckin(data: InsertRehabPainCheckin): Promise<RehabPainCheckin> {
    const [created] = await db.insert(rehabPainCheckins).values(data)
      .onConflictDoUpdate({
        target: [rehabPainCheckins.userId, rehabPainCheckins.workoutLogId],
        set: {
          painLevel: data.painLevel,
          painDuringSession: data.painDuringSession ?? false,
          notes: data.notes ?? null,
          recordedAt: new Date(),
        },
      })
      .returning();
    return created;
  }

  async getRehabPainCheckins(userId: string, opts?: { limit?: number }): Promise<RehabPainCheckin[]> {
    const q = db.select().from(rehabPainCheckins)
      .where(eq(rehabPainCheckins.userId, userId))
      .orderBy(desc(rehabPainCheckins.recordedAt), desc(rehabPainCheckins.id));
    if (opts?.limit) return q.limit(opts.limit);
    return q;
  }

  async getLatestRehabPainCheckin(userId: string): Promise<RehabPainCheckin | undefined> {
    const [row] = await db.select().from(rehabPainCheckins)
      .where(eq(rehabPainCheckins.userId, userId))
      .orderBy(desc(rehabPainCheckins.recordedAt), desc(rehabPainCheckins.id))
      .limit(1);
    return row;
  }

  async getRehabPainCheckinByWorkout(userId: string, workoutLogId: number): Promise<RehabPainCheckin | undefined> {
    const [row] = await db.select().from(rehabPainCheckins)
      .where(and(eq(rehabPainCheckins.userId, userId), eq(rehabPainCheckins.workoutLogId, workoutLogId)))
      .limit(1);
    return row;
  }

  // Task #269 — In-session NPRS recorded at workout end. We upsert by
  // (userId, workoutLogId): if no row exists yet (24-h prompt hasn't
  // fired), seed painLevel = -1 sentinel; if a row already exists,
  // preserve the existing painLevel and only patch the in-session field.
  async recordInSessionPain(userId: string, workoutLogId: number, level: number): Promise<RehabPainCheckin> {
    const existing = await this.getRehabPainCheckinByWorkout(userId, workoutLogId);
    if (existing) {
      const [updated] = await db.update(rehabPainCheckins)
        .set({
          painDuringSessionLevel: level,
          painDuringSession: level > 0,
          recordedAt: new Date(),
        })
        .where(eq(rehabPainCheckins.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(rehabPainCheckins).values({
      userId,
      workoutLogId,
      painLevel: -1,
      painDuringSession: level > 0,
      painDuringSessionLevel: level,
    } as InsertRehabPainCheckin).returning();
    return created;
  }

  async createAclTestResult(data: InsertAclTestResult): Promise<AclTestResult> {
    const [created] = await db.insert(aclTestResults).values(data).returning();
    return created;
  }

  async getAclTestResults(userId: string): Promise<AclTestResult[]> {
    return db.select().from(aclTestResults)
      .where(eq(aclTestResults.userId, userId))
      .orderBy(desc(aclTestResults.recordedAt), desc(aclTestResults.id));
  }

  // Task #269 — True upsert of the rehab sub-pathway. Inserts a profile
  // row if the athlete doesn't have one yet (newly-invited clients), so
  // coaches can assign sub-pathways before onboarding completes. Keeps
  // aclProtocol in sync when pathway = "post-acl".
  async upsertRehabPathway(userId: string, pathway: string, opts?: { aclProtocol?: boolean }): Promise<UserProfile> {
    const aclFlag = opts?.aclProtocol !== undefined
      ? opts.aclProtocol
      : (pathway === "post-acl" ? true : undefined);
    const patch: Partial<UserProfile> = { rehabPathway: pathway, updatedAt: new Date() };
    if (aclFlag !== undefined) patch.aclProtocol = aclFlag;
    const [row] = await db.update(userProfiles).set(patch).where(eq(userProfiles.userId, userId)).returning();
    if (row) return row;
    const [created] = await db.insert(userProfiles).values({
      userId,
      rehabPathway: pathway,
      aclProtocol: aclFlag ?? false,
    }).returning();
    return created;
  }

  async setDraPhase(userId: string, toPhase: number): Promise<UserProfile | undefined> {
    const [row] = await db.update(userProfiles)
      .set({ draPhase: toPhase, draPhaseUpdatedAt: new Date(), updatedAt: new Date() })
      .where(eq(userProfiles.userId, userId))
      .returning();
    return row;
  }

  async recordDraPhaseChange(data: InsertDraPhaseRecord): Promise<DraPhaseRecord> {
    const [created] = await db.insert(draPhaseRecords).values(data).returning();
    return created;
  }

  async getDraPhaseHistory(userId: string, opts?: { limit?: number }): Promise<DraPhaseRecord[]> {
    const q = db.select().from(draPhaseRecords)
      .where(eq(draPhaseRecords.userId, userId))
      .orderBy(desc(draPhaseRecords.recordedAt), desc(draPhaseRecords.id));
    if (opts?.limit) return q.limit(opts.limit);
    return q;
  }

  async recordDomingFlag(data: InsertDomingFlag): Promise<DomingFlag> {
    const [created] = await db.insert(domingFlags).values(data).returning();
    return created;
  }

  async getRecentDomingFlags(userId: string, limit = 10): Promise<DomingFlag[]> {
    return db.select().from(domingFlags)
      .where(eq(domingFlags.userId, userId))
      .orderBy(desc(domingFlags.recordedAt), desc(domingFlags.id))
      .limit(limit);
  }

  async getCoachBriefingForDate(coachUserId: string, briefingDate: string): Promise<CoachBriefing | undefined> {
    const [row] = await db.select().from(coachBriefings).where(and(
      eq(coachBriefings.coachUserId, coachUserId),
      eq(coachBriefings.briefingDate, briefingDate),
    )).limit(1);
    return row;
  }

  async upsertCoachBriefing(data: InsertCoachBriefing): Promise<CoachBriefing> {
    const existing = await this.getCoachBriefingForDate(data.coachUserId, data.briefingDate);
    if (existing) {
      const [updated] = await db.update(coachBriefings)
        .set({ body: data.body, rosterSnapshot: data.rosterSnapshot, generatedAt: new Date() })
        .where(eq(coachBriefings.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(coachBriefings).values(data).returning();
    return created;
  }

  async createProgressionSuggestion(data: InsertProgressionSuggestion): Promise<ProgressionSuggestion> {
    const [created] = await db.insert(progressionSuggestions).values(data).returning();
    return created;
  }

  async getProgressionSuggestionsForCoach(coachUserId: string, opts: { status?: string; clientUserId?: string; limit?: number } = {}): Promise<ProgressionSuggestion[]> {
    const conds = [eq(progressionSuggestions.coachUserId, coachUserId)];
    if (opts.status) conds.push(eq(progressionSuggestions.status, opts.status));
    if (opts.clientUserId) conds.push(eq(progressionSuggestions.clientUserId, opts.clientUserId));
    const baseQ = db.select().from(progressionSuggestions).where(and(...conds)).orderBy(desc(progressionSuggestions.confidence), desc(progressionSuggestions.createdAt));
    return opts.limit ? baseQ.limit(opts.limit) : baseQ;
  }

  async findRecentDismissed(coachUserId: string, clientUserId: string, programExerciseId: number | null, exerciseId: number, now: Date): Promise<ProgressionSuggestion | undefined> {
    const conds = [
      eq(progressionSuggestions.coachUserId, coachUserId),
      eq(progressionSuggestions.clientUserId, clientUserId),
      eq(progressionSuggestions.exerciseId, exerciseId),
      eq(progressionSuggestions.status, "dismissed"),
      sql`${progressionSuggestions.reEvaluateAfter} IS NOT NULL`,
      sql`${progressionSuggestions.reEvaluateAfter} > ${now}`,
    ];
    if (programExerciseId !== null) conds.push(eq(progressionSuggestions.programExerciseId, programExerciseId));
    const [row] = await db.select().from(progressionSuggestions).where(and(...conds)).orderBy(desc(progressionSuggestions.dismissedAt)).limit(1);
    return row;
  }

  async findActiveOverrideForExercise(clientUserId: string, programExerciseId: number | null, exerciseId: number): Promise<ProgressionSuggestion | undefined> {
    const conds = [
      eq(progressionSuggestions.clientUserId, clientUserId),
      eq(progressionSuggestions.exerciseId, exerciseId),
      eq(progressionSuggestions.status, "approved"),
    ];
    if (programExerciseId !== null) conds.push(eq(progressionSuggestions.programExerciseId, programExerciseId));
    const [row] = await db.select().from(progressionSuggestions).where(and(...conds)).limit(1);
    return row;
  }

  async findApprovedOverrideForSetLog(clientUserId: string, programExerciseId: number, exerciseId: number): Promise<ProgressionSuggestion | undefined> {
    // The lift the set was is part of the match: a row for another lift on
    // this slot (a pain-rule acknowledgement, or a pre-2026-12-16 swapped-lift
    // target) must not be the one picked every time and block the real one.
    const [row] = await db.select().from(progressionSuggestions).where(and(
      eq(progressionSuggestions.clientUserId, clientUserId),
      eq(progressionSuggestions.programExerciseId, programExerciseId),
      eq(progressionSuggestions.exerciseId, exerciseId),
      eq(progressionSuggestions.status, "approved"),
    )).orderBy(desc(progressionSuggestions.approvedAt), desc(progressionSuggestions.id)).limit(1);
    return row;
  }

  async getProgressionSuggestion(id: number): Promise<ProgressionSuggestion | undefined> {
    const [row] = await db.select().from(progressionSuggestions).where(eq(progressionSuggestions.id, id)).limit(1);
    return row;
  }

  async updateProgressionSuggestion(id: number, coachUserId: string, data: Partial<ProgressionSuggestion>): Promise<ProgressionSuggestion> {
    const [updated] = await db.update(progressionSuggestions)
      .set(data)
      .where(and(eq(progressionSuggestions.id, id), eq(progressionSuggestions.coachUserId, coachUserId)))
      .returning();
    return updated;
  }

  async findOpenSuggestion(coachUserId: string, clientUserId: string, programExerciseId: number | null, exerciseId: number): Promise<ProgressionSuggestion | undefined> {
    const conds = [
      eq(progressionSuggestions.coachUserId, coachUserId),
      eq(progressionSuggestions.clientUserId, clientUserId),
      eq(progressionSuggestions.exerciseId, exerciseId),
      eq(progressionSuggestions.status, "pending"),
    ];
    if (programExerciseId !== null) conds.push(eq(progressionSuggestions.programExerciseId, programExerciseId));
    const [row] = await db.select().from(progressionSuggestions).where(and(...conds)).limit(1);
    return row;
  }

  async getActiveOverridesForUser(userId: string): Promise<ProgressionSuggestion[]> {
    return db.select().from(progressionSuggestions).where(and(
      eq(progressionSuggestions.clientUserId, userId),
      eq(progressionSuggestions.status, "approved"),
    ));
  }

  // Task #275 — Most recent APRE suggestion that became live for this
  // (user, programExercise). Used by the workout AutoregPanel to show
  // "last session: +5 lb because you got 12 reps on AMRAP" so the
  // athlete sees WHY today's prescribed weight is what it is. We accept
  // either status "approved" (coach approved, awaiting first set log) or
  // "applied" (athlete already used the new weight) since both represent
  // a load adjustment that already drove a prefill. Returns the newest
  // first by appliedAt, then approvedAt, then createdAt to handle older
  // pre-applied rows where appliedAt may be null.
  async getLastAppliedApreSuggestion(
    clientUserId: string,
    programExerciseId: number,
  ): Promise<ProgressionSuggestion | undefined> {
    const [row] = await db
      .select()
      .from(progressionSuggestions)
      .where(
        and(
          eq(progressionSuggestions.clientUserId, clientUserId),
          eq(progressionSuggestions.programExerciseId, programExerciseId),
          sql`${progressionSuggestions.suggestionType} LIKE 'apre_%'`,
          sql`${progressionSuggestions.status} IN ('approved','applied')`,
        ),
      )
      .orderBy(
        desc(progressionSuggestions.appliedAt),
        desc(progressionSuggestions.approvedAt),
        desc(progressionSuggestions.createdAt),
      )
      .limit(1);
    return row;
  }

  async markSuggestionApplied(id: number): Promise<void> {
    await db.update(progressionSuggestions)
      .set({ status: "applied", appliedAt: new Date() })
      .where(eq(progressionSuggestions.id, id));
  }

  async upsertClientProgramTarget(data: InsertClientProgramTarget): Promise<ClientProgramTarget> {
    const [row] = await db
      .insert(clientProgramTargets)
      .values(data)
      .onConflictDoUpdate({
        target: [clientProgramTargets.clientUserId, clientProgramTargets.programExerciseId],
        set: {
          weight: data.weight,
          reps: data.reps,
          sets: data.sets,
          lastSuggestionId: data.lastSuggestionId,
          source: data.source ?? "auto",
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getClientProgramTargetsWithExercise(clientUserId: string): Promise<Array<ClientProgramTarget & { exerciseId: number | null }>> {
    const rows = await db.select({
      target: clientProgramTargets,
      suggestionExerciseId: progressionSuggestions.exerciseId,
      slotExerciseId: programExercises.exerciseId,
    }).from(clientProgramTargets)
      .leftJoin(progressionSuggestions, eq(progressionSuggestions.id, clientProgramTargets.lastSuggestionId))
      .leftJoin(programExercises, eq(programExercises.id, clientProgramTargets.programExerciseId))
      .where(eq(clientProgramTargets.clientUserId, clientUserId));
    return rows.map(r => ({ ...r.target, exerciseId: r.suggestionExerciseId ?? r.slotExerciseId ?? null }));
  }

  async getClientProgramTargets(clientUserId: string): Promise<ClientProgramTarget[]> {
    return db.select().from(clientProgramTargets).where(eq(clientProgramTargets.clientUserId, clientUserId));
  }

  // ── Task #267 — APRE / VBT autoregulation ─────────────────────────────────
  // A coach no longer writes a mode onto a program slot (shared by everyone
  // on a library template); see setAthleteProgressionMode.
  // 2026-12-24 — a coach's mode for one athlete's slot (shared/progression-mode.ts).
  async getAthleteProgressionModes(userId: string, programExerciseIds: number[]): Promise<AthleteProgressionMode[]> {
    if (programExerciseIds.length === 0) return [];
    return db.select().from(athleteProgressionModes).where(and(
      eq(athleteProgressionModes.userId, userId),
      inArray(athleteProgressionModes.programExerciseId, programExerciseIds),
    ));
  }

  async setAthleteProgressionMode(
    userId: string,
    programExerciseId: number,
    mode: string | null,
    opts: { vbtMvtMps?: number | null; vbtTargetVelocityMps?: number | null; setByUserId: string },
  ): Promise<AthleteProgressionMode> {
    const values = {
      mode,
      vbtMvtMps: mode === "vbt" ? opts.vbtMvtMps ?? null : null,
      vbtTargetVelocityMps: mode === "vbt" ? opts.vbtTargetVelocityMps ?? null : null,
      setByUserId: opts.setByUserId,
      updatedAt: new Date(),
    };
    const [row] = await db.insert(athleteProgressionModes)
      .values({ userId, programExerciseId, ...values })
      .onConflictDoUpdate({
        target: [athleteProgressionModes.userId, athleteProgressionModes.programExerciseId],
        set: values,
      })
      .returning();
    return row;
  }

  async getProgramExercise(id: number): Promise<ProgramExercise | undefined> {
    const [row] = await db.select().from(programExercises).where(eq(programExercises.id, id)).limit(1);
    return row;
  }

  async getActiveUserIdsForProgram(programId: number): Promise<string[]> {
    const rows = await db
      .select({ userId: userPrograms.userId })
      .from(userPrograms)
      .where(and(eq(userPrograms.programId, programId), eq(userPrograms.isActive, true)));
    const out: string[] = [];
    for (const r of rows) {
      if (typeof r.userId === "string" && r.userId.length > 0) out.push(r.userId);
    }
    return out;
  }

  async createVelocitySample(data: InsertVelocitySample): Promise<VelocitySample> {
    const [row] = await db.insert(velocitySamples).values(data).returning();
    return row;
  }

  async getRecentVelocitySamples(userId: string, exerciseId: number, limit: number = 200): Promise<VelocitySample[]> {
    return db.select().from(velocitySamples)
      .where(and(eq(velocitySamples.userId, userId), eq(velocitySamples.exerciseId, exerciseId)))
      .orderBy(desc(velocitySamples.recordedAt))
      .limit(limit);
  }

  async upsertLoadVelocityProfile(data: InsertLoadVelocityProfile): Promise<LoadVelocityProfile> {
    const [row] = await db.insert(loadVelocityProfiles)
      .values(data)
      .onConflictDoUpdate({
        target: [loadVelocityProfiles.userId, loadVelocityProfiles.exerciseId],
        set: {
          slope: data.slope,
          intercept: data.intercept,
          rSquared: data.rSquared,
          mvtMps: data.mvtMps,
          e1RmLb: data.e1RmLb,
          baselineVelocityMps: data.baselineVelocityMps ?? null,
          baselineWeightLb: data.baselineWeightLb ?? null,
          sampleCount: data.sampleCount,
          lastComputedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getLoadVelocityProfile(userId: string, exerciseId: number): Promise<LoadVelocityProfile | undefined> {
    const [row] = await db.select().from(loadVelocityProfiles)
      .where(and(eq(loadVelocityProfiles.userId, userId), eq(loadVelocityProfiles.exerciseId, exerciseId)))
      .limit(1);
    return row;
  }

  async createVideoAudit(data: InsertVideoAudit): Promise<VideoAudit> {
    const [row] = await db.insert(videoAudits).values(data).returning();
    return row;
  }
  async getVideoAudit(id: number): Promise<VideoAudit | undefined> {
    const [row] = await db.select().from(videoAudits).where(eq(videoAudits.id, id)).limit(1);
    return row;
  }
  async getVideoAuditsForCoach(coachUserId: string): Promise<VideoAudit[]> {
    return db.select().from(videoAudits)
      .where(eq(videoAudits.coachUserId, coachUserId))
      .orderBy(desc(videoAudits.createdAt));
  }
  async getVideoAuditsForAthlete(athleteUserId: string): Promise<VideoAudit[]> {
    return db.select().from(videoAudits)
      .where(eq(videoAudits.athleteUserId, athleteUserId))
      .orderBy(desc(videoAudits.createdAt));
  }
  async updateVideoAudit(id: number, data: Partial<VideoAudit>): Promise<VideoAudit> {
    const [row] = await db.update(videoAudits).set(data).where(eq(videoAudits.id, id)).returning();
    return row;
  }
  async markVideoAuditSent(id: number, coachUserId: string): Promise<VideoAudit | undefined> {
    const [row] = await db.update(videoAudits)
      .set({ status: "sent", sentAt: new Date() })
      .where(and(
        eq(videoAudits.id, id),
        eq(videoAudits.coachUserId, coachUserId),
        eq(videoAudits.status, "ready"),
      ))
      .returning();
    return row;
  }

  async createClientNotification(data: InsertClientNotification): Promise<ClientNotification> {
    const [created] = await db.insert(clientNotifications).values(data).returning();
    // Fire-and-forget browser push so a created notification actually reaches
    // the athlete's device. No-ops when VAPID isn't configured (dev/degraded).
    if (created.userId) {
      import("./web-push-service")
        .then(({ sendPushToUser }) => sendPushToUser(created.userId!, {
          title: "Aithos.Fit",
          body: created.message,
          url: created.link ?? "/",
          tag: created.type ?? undefined,
        }))
        .catch(() => { /* push is best-effort */ });
    }
    return created;
  }

  async getClientNotifications(userId: string, opts: { unreadOnly?: boolean; limit?: number } = {}): Promise<ClientNotification[]> {
    const conds = [eq(clientNotifications.userId, userId)];
    if (opts.unreadOnly) conds.push(sql`${clientNotifications.readAt} IS NULL`);
    const baseQ = db.select().from(clientNotifications).where(and(...conds)).orderBy(desc(clientNotifications.createdAt));
    return opts.limit ? baseQ.limit(opts.limit) : baseQ;
  }

  async markClientNotificationRead(id: number, userId: string): Promise<ClientNotification> {
    const [updated] = await db.update(clientNotifications)
      .set({ readAt: new Date() })
      .where(and(eq(clientNotifications.id, id), eq(clientNotifications.userId, userId)))
      .returning();
    return updated;
  }

  // ── Task #396 — AI Notifications Inbox ────────────────────────────────────
  async upsertAiNotification(data: InsertAiNotification): Promise<AiNotification | null> {
    // Plain insert — dedupe is enforced by the generator pipeline via
    // hasRecentAiNotification() against a rolling window (default 7 days),
    // NOT by a DB unique constraint. A unique constraint on signalHash
    // would permanently suppress repeats of the same condition (e.g. a
    // protein deficit that returns weeks later), which the spec forbids.
    try {
      // Cast: insert schema's category/severity widen to `string` via
      // drizzle-zod even though the column is $type<>-narrowed. Runtime
      // values are validated by the AI notifications generator.
      const [created] = await db.insert(aiNotifications).values(data as any).returning();
      return created ?? null;
    } catch (err) {
      console.error("[ai-notifications] insert failed:", (err as Error).message);
      return null;
    }
  }

  async getAiNotifications(userId: string, opts: {
    unreadOnly?: boolean;
    includeDismissed?: boolean;
    category?: AiNotificationCategory;
    limit?: number;
  } = {}): Promise<AiNotification[]> {
    const conds = [eq(aiNotifications.userId, userId)];
    if (opts.unreadOnly) conds.push(sql`${aiNotifications.readAt} IS NULL`);
    if (!opts.includeDismissed) conds.push(sql`${aiNotifications.dismissedAt} IS NULL`);
    if (opts.category) conds.push(eq(aiNotifications.category, opts.category));
    const q = db.select().from(aiNotifications).where(and(...conds))
      .orderBy(desc(aiNotifications.createdAt));
    return opts.limit ? q.limit(opts.limit) : q;
  }

  async getAiNotificationUnreadCount(userId: string): Promise<number> {
    const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(aiNotifications)
      .where(and(
        eq(aiNotifications.userId, userId),
        sql`${aiNotifications.readAt} IS NULL`,
        sql`${aiNotifications.dismissedAt} IS NULL`,
      ));
    return row?.count ?? 0;
  }

  async markAiNotificationRead(id: number, userId: string): Promise<AiNotification | undefined> {
    const [updated] = await db.update(aiNotifications)
      .set({ readAt: new Date() })
      .where(and(eq(aiNotifications.id, id), eq(aiNotifications.userId, userId)))
      .returning();
    return updated;
  }

  async markAllAiNotificationsRead(userId: string): Promise<number> {
    const updated = await db.update(aiNotifications)
      .set({ readAt: new Date() })
      .where(and(
        eq(aiNotifications.userId, userId),
        sql`${aiNotifications.readAt} IS NULL`,
      ))
      .returning({ id: aiNotifications.id });
    return updated.length;
  }

  async dismissAiNotification(id: number, userId: string): Promise<AiNotification | undefined> {
    const [updated] = await db.update(aiNotifications)
      .set({ dismissedAt: new Date(), readAt: sql`COALESCE(${aiNotifications.readAt}, NOW())` })
      .where(and(eq(aiNotifications.id, id), eq(aiNotifications.userId, userId)))
      .returning();
    return updated;
  }

  async hasRecentAiNotification(userId: string, category: AiNotificationCategory, signalHash: string, withinDays: number): Promise<boolean> {
    const cutoff = new Date(Date.now() - withinDays * 24 * 60 * 60 * 1000);
    const [row] = await db.select({ id: aiNotifications.id }).from(aiNotifications)
      .where(and(
        eq(aiNotifications.userId, userId),
        eq(aiNotifications.category, category),
        eq(aiNotifications.signalHash, signalHash),
        gte(aiNotifications.createdAt, cutoff),
      ))
      .limit(1);
    return !!row;
  }

  async createMessageThread(data: InsertMessageThread): Promise<MessageThread> {
    const [created] = await db.insert(messageThreads).values(data).returning();
    return created;
  }

  async getMessageThread(id: number): Promise<MessageThread | undefined> {
    const [t] = await db.select().from(messageThreads).where(eq(messageThreads.id, id));
    return t;
  }

  async getMessageThreadsForCoach(coachUserId: string, opts: { status?: string } = {}): Promise<MessageThread[]> {
    const conds = [eq(messageThreads.coachUserId, coachUserId)];
    if (opts.status) conds.push(eq(messageThreads.status, opts.status));
    return db.select().from(messageThreads).where(and(...conds)).orderBy(desc(messageThreads.lastMessageAt));
  }

  async getMessageThreadsForClient(clientUserId: string): Promise<MessageThread[]> {
    return db.select().from(messageThreads)
      .where(eq(messageThreads.clientUserId, clientUserId))
      .orderBy(desc(messageThreads.lastMessageAt));
  }

  async updateMessageThread(id: number, data: Partial<MessageThread>): Promise<MessageThread> {
    const [updated] = await db.update(messageThreads).set(data).where(eq(messageThreads.id, id)).returning();
    return updated;
  }

  async appendMessage(data: InsertClientMessage): Promise<ClientMessage> {
    const [created] = await db.insert(clientMessages).values(data).returning();
    await db.update(messageThreads).set({ lastMessageAt: new Date() }).where(eq(messageThreads.id, data.threadId));
    return created;
  }

  async getMessagesForThread(threadId: number): Promise<ClientMessage[]> {
    return db.select().from(clientMessages).where(eq(clientMessages.threadId, threadId)).orderBy(clientMessages.createdAt);
  }

  async createBroadcast(data: InsertBroadcast): Promise<Broadcast> {
    const [created] = await db.insert(broadcasts).values(data).returning();
    return created;
  }

  async getBroadcasts(coachUserId: string): Promise<Broadcast[]> {
    return db.select().from(broadcasts).where(eq(broadcasts.coachUserId, coachUserId)).orderBy(desc(broadcasts.sentAt));
  }

  async getBroadcast(id: number): Promise<Broadcast | undefined> {
    const [b] = await db.select().from(broadcasts).where(eq(broadcasts.id, id));
    return b;
  }

  async createBroadcastDeliveries(broadcastId: number, clientIds: string[]): Promise<void> {
    if (clientIds.length === 0) return;
    await db.insert(broadcastDeliveries).values(
      clientIds.map(cid => ({ broadcastId, clientUserId: cid }))
    );
  }

  async getBroadcastDeliveries(broadcastId: number): Promise<BroadcastDelivery[]> {
    return db.select().from(broadcastDeliveries).where(eq(broadcastDeliveries.broadcastId, broadcastId));
  }

  async getBroadcastDelivery(broadcastId: number, clientUserId: string): Promise<BroadcastDelivery | undefined> {
    const [d] = await db.select().from(broadcastDeliveries)
      .where(and(eq(broadcastDeliveries.broadcastId, broadcastId), eq(broadcastDeliveries.clientUserId, clientUserId)));
    return d;
  }

  async markBroadcastOpened(broadcastId: number, clientUserId: string): Promise<void> {
    await db.update(broadcastDeliveries)
      .set({ openedAt: new Date() })
      .where(and(
        eq(broadcastDeliveries.broadcastId, broadcastId),
        eq(broadcastDeliveries.clientUserId, clientUserId),
        sql`${broadcastDeliveries.openedAt} IS NULL`,
      ));
  }

  async markBroadcastReplied(broadcastId: number, clientUserId: string, threadId: number): Promise<void> {
    await db.update(broadcastDeliveries)
      .set({ repliedAt: new Date(), replyThreadId: threadId })
      .where(and(
        eq(broadcastDeliveries.broadcastId, broadcastId),
        eq(broadcastDeliveries.clientUserId, clientUserId),
      ));
  }

  async getBroadcastsForClient(clientUserId: string): Promise<Array<Broadcast & { delivery: BroadcastDelivery }>> {
    const rows = await db.select({
      b: broadcasts,
      d: broadcastDeliveries,
    })
      .from(broadcastDeliveries)
      .innerJoin(broadcasts, eq(broadcasts.id, broadcastDeliveries.broadcastId))
      .where(eq(broadcastDeliveries.clientUserId, clientUserId))
      .orderBy(desc(broadcasts.sentAt));
    return rows.map(r => ({ ...r.b, delivery: r.d }));
  }

  async createNonScaleVictory(data: InsertNonScaleVictory): Promise<NonScaleVictory | undefined> {
    try {
      const [created] = await db.insert(nonScaleVictories).values(data).onConflictDoNothing().returning();
      return created;
    } catch (e) {
      console.error("createNonScaleVictory failed:", e);
      return undefined;
    }
  }

  async getNonScaleVictories(userId: string, limit = 25): Promise<NonScaleVictory[]> {
    return db.select().from(nonScaleVictories)
      .where(eq(nonScaleVictories.userId, userId))
      .orderBy(desc(nonScaleVictories.createdAt))
      .limit(limit);
  }

  async getNonScaleVictory(id: number): Promise<NonScaleVictory | undefined> {
    const [v] = await db.select().from(nonScaleVictories).where(eq(nonScaleVictories.id, id));
    return v;
  }

  async markNonScaleVictoryShared(id: number, userId: string): Promise<NonScaleVictory> {
    const [updated] = await db.update(nonScaleVictories).set({ shared: true })
      .where(and(eq(nonScaleVictories.id, id), eq(nonScaleVictories.userId, userId))).returning();
    return updated;
  }

  async createMicroSession(data: InsertMicroSession): Promise<MicroSession> {
    const [created] = await db.insert(microSessions).values(data).returning();
    return created;
  }

  async getMicroSession(id: number, userId: string): Promise<MicroSession | undefined> {
    const [s] = await db.select().from(microSessions)
      .where(and(eq(microSessions.id, id), eq(microSessions.userId, userId)));
    return s;
  }

  async completeMicroSession(id: number, userId: string, workoutLogId: number): Promise<MicroSession> {
    const [updated] = await db.update(microSessions)
      .set({ workoutLogId, completedAt: new Date() })
      .where(and(eq(microSessions.id, id), eq(microSessions.userId, userId)))
      .returning();
    return updated;
  }

  async getRecentMicroSessions(userId: string, limit = 10): Promise<MicroSession[]> {
    return db.select().from(microSessions)
      .where(eq(microSessions.userId, userId))
      .orderBy(desc(microSessions.createdAt))
      .limit(limit);
  }

  // ── Task #381 — Plan proposals ────────────────────────────────────
  async listPendingPlanProposals(userId: string): Promise<PlanProposal[]> {
    return db.select().from(planProposals)
      .where(and(eq(planProposals.userId, userId), eq(planProposals.status, "pending")))
      .orderBy(desc(planProposals.createdAt));
  }

  async listAllPlanProposals(userId: string, opts?: { limit?: number }): Promise<PlanProposal[]> {
    const q = db.select().from(planProposals)
      .where(eq(planProposals.userId, userId))
      .orderBy(desc(planProposals.createdAt))
      .limit(opts?.limit ?? 50);
    return q;
  }

  async getPlanProposal(id: number): Promise<PlanProposal | undefined> {
    const [row] = await db.select().from(planProposals).where(eq(planProposals.id, id));
    return row;
  }

  async createPlanProposal(data: InsertPlanProposal): Promise<PlanProposal> {
    const [created] = await db.insert(planProposals).values(data).returning();
    return created;
  }

  async supersedePendingProposalsForTrigger(userId: string, triggerRef: string): Promise<void> {
    await db.update(planProposals)
      .set({ status: "superseded", resolvedAt: new Date(), resolvedBy: "system" })
      .where(and(
        eq(planProposals.userId, userId),
        eq(planProposals.status, "pending"),
        eq(planProposals.triggerRef, triggerRef),
      ));
  }

  // Broader supersede: when a new globally-relevant trigger lands
  // (profile edit, body-comp save) any older still-pending bundles for
  // this athlete reflect stale inputs (their nutrition row is computed
  // off the previous weight/macros). Mark them superseded so the
  // athlete only sees the freshest cross-domain bundle, regardless of
  // which trigger created the older one.
  async supersedeAllPendingProposals(userId: string, exceptId?: number): Promise<void> {
    const conds = [
      eq(planProposals.userId, userId),
      eq(planProposals.status, "pending"),
    ];
    if (exceptId != null) {
      const { ne } = await import("drizzle-orm");
      conds.push(ne(planProposals.id, exceptId));
    }
    await db.update(planProposals)
      .set({ status: "superseded", resolvedAt: new Date(), resolvedBy: "system" })
      .where(and(...conds));
  }

  // Internal helper: applies one proposal inside an existing tx. Throws
  // on any guard failure so the surrounding transaction rolls back.
  // Shared by both single and batch resolve paths to keep the apply
  // semantics identical.
  private async _applyProposalInTx(
    tx: any,
    opts: {
      id: number;
      userId: string;
      resolvedBy: string;
      resolution: Record<string, "accepted" | "rejected">;
      note?: string | null;
    },
  ): Promise<PlanProposal> {
    const [locked] = await tx
      .select()
      .from(planProposals)
      .where(eq(planProposals.id, opts.id))
      .for("update");
    if (!locked) throw new Error(`Proposal ${opts.id} not found`);
    if (locked.userId !== opts.userId) throw new Error(`Proposal ${opts.id} not owned by user`);
    if (locked.status !== "pending") throw new Error(`Proposal ${opts.id} already ${locked.status}`);

    const changes: ProposalChange[] = Array.isArray(locked.changes)
      ? (locked.changes as ProposalChange[]) : [];
    const validChangeIds = new Set(changes.map((c) => c.id));
    const resolution: Record<string, "accepted" | "rejected"> = {};
    for (const [k, v] of Object.entries(opts.resolution)) {
      if (validChangeIds.has(k)) resolution[k] = v;
    }
    const acceptedIds = new Set(
      Object.entries(resolution).filter(([, v]) => v === "accepted").map(([k]) => k),
    );

    for (const ch of changes) {
      if (!acceptedIds.has(ch.id)) continue;
      const apply = ch.apply;
      if (!apply) continue;
      if (apply.kind === "set_profile_macros") {
        await tx.update(userProfiles)
          .set({
            recommendedCalories: apply.calories,
            recommendedProteinG: apply.proteinG,
            recommendedCarbsG: apply.carbsG,
            recommendedFatG: apply.fatG,
          })
          .where(eq(userProfiles.userId, opts.userId));
      } else if (apply.kind === "set_supplement_override") {
        const updatedRows = await tx.update(userSupplements)
          .set({
            overrideDailyDoseG: apply.dailyDoseG ?? null,
            overrideReason: apply.reason,
            overrideSetBy: opts.resolvedBy,
            overrideSetAt: new Date(),
          })
          .where(and(eq(userSupplements.id, apply.supplementId), eq(userSupplements.userId, opts.userId)))
          .returning({ id: userSupplements.id });
        if (updatedRows.length === 0) {
          throw new Error(`set_supplement_override: target supplement ${apply.supplementId} not found`);
        }
      } else if (apply.kind === "add_supplement") {
        await tx.insert(userSupplements).values({
          userId: opts.userId,
          name: apply.name,
          supplementKey: apply.supplementKey,
          dose: apply.dailyDoseG ? `${apply.dailyDoseG} g/day` : null,
          schedule: "daily",
          timing: null,
          isActive: true,
          overrideDailyDoseG: apply.dailyDoseG ?? null,
          overrideReason: "Added from proposed update",
          overrideSetBy: opts.resolvedBy,
          overrideSetAt: new Date(),
          loadingStartDate: apply.loadingStartDate ?? null,
        });
      } else if (apply.kind === "add_recovery_routine") {
        await tx.insert(recoveryRoutines).values({
          userId: opts.userId,
          name: apply.name,
          modalityIds: apply.modalityIds,
        });
      }
    }
    const status = acceptedIds.size > 0 ? "accepted" : "rejected";
    const [updated] = await tx.update(planProposals)
      .set({
        status,
        resolution,
        resolutionNote: opts.note ?? null,
        resolvedBy: opts.resolvedBy,
        resolvedAt: new Date(),
      })
      .where(eq(planProposals.id, opts.id))
      .returning();
    return updated;
  }

  async resolvePlanProposal(opts: {
    id: number;
    userId: string;
    resolvedBy: string;
    resolution: Record<string, "accepted" | "rejected">;
    note?: string | null;
  }): Promise<PlanProposal> {
    // Atomic apply: all selected changes commit together or none do.
    // Status/ownership guard runs inside the transaction with row lock
    // so concurrent resolvers can't double-apply.
    return await db.transaction(async (tx) => this._applyProposalInTx(tx, opts));
  }

  // Atomic multi-bundle resolve. ALL bundles commit together or NONE
  // do — if any bundle fails its guard or apply step, the entire
  // transaction rolls back so the athlete never sees a partially
  // applied selection. Used by the page-level "Accept all selected"
  // and "Dismiss all" actions.
  async resolvePlanProposalsBatch(
    userId: string,
    resolvedBy: string,
    bundles: Array<{
      id: number;
      resolution: Record<string, "accepted" | "rejected">;
      note?: string | null;
    }>,
  ): Promise<PlanProposal[]> {
    if (bundles.length === 0) return [];
    return await db.transaction(async (tx) => {
      const out: PlanProposal[] = [];
      for (const b of bundles) {
        out.push(await this._applyProposalInTx(tx, {
          id: b.id, userId, resolvedBy,
          resolution: b.resolution, note: b.note ?? null,
        }));
      }
      return out;
    });
  }

  async getUserSupplements(userId: string): Promise<UserSupplement[]> {
    return db.select().from(userSupplements)
      .where(eq(userSupplements.userId, userId))
      .orderBy(desc(userSupplements.createdAt));
  }

  async getUserSupplement(id: number): Promise<UserSupplement | undefined> {
    const [s] = await db.select().from(userSupplements).where(eq(userSupplements.id, id));
    return s;
  }

  async createUserSupplement(data: InsertUserSupplement): Promise<UserSupplement> {
    const [created] = await db.insert(userSupplements).values(data).returning();
    return created;
  }

  async updateUserSupplement(id: number, userId: string, data: Partial<UserSupplement>): Promise<UserSupplement> {
    const [updated] = await db.update(userSupplements).set(data)
      .where(and(eq(userSupplements.id, id), eq(userSupplements.userId, userId)))
      .returning();
    return updated;
  }

  async deleteUserSupplement(id: number, userId: string): Promise<void> {
    await db.delete(userSupplements)
      .where(and(eq(userSupplements.id, id), eq(userSupplements.userId, userId)));
  }

  async logSupplementTaken(data: InsertSupplementLog): Promise<SupplementLog | undefined> {
    const [created] = await db.insert(supplementLogs).values(data).onConflictDoNothing().returning();
    return created;
  }

  async getSupplementLogs(userSupplementId: number, sinceDate?: string): Promise<SupplementLog[]> {
    const conds = [eq(supplementLogs.userSupplementId, userSupplementId)];
    if (sinceDate) conds.push(sql`${supplementLogs.logDate} >= ${sinceDate}`);
    return db.select().from(supplementLogs).where(and(...conds)).orderBy(desc(supplementLogs.logDate));
  }

  async getClinicalAssessments(userId: string): Promise<ClinicalAssessment[]> {
    return db.select().from(clinicalAssessments)
      .where(eq(clinicalAssessments.userId, userId))
      .orderBy(desc(clinicalAssessments.completedAt));
  }

  async getClinicalAssessment(userId: string, assessmentType: string): Promise<ClinicalAssessment | undefined> {
    const [row] = await db.select().from(clinicalAssessments)
      .where(and(eq(clinicalAssessments.userId, userId), eq(clinicalAssessments.assessmentType, assessmentType)));
    return row;
  }

  async upsertClinicalAssessment(data: InsertClinicalAssessment): Promise<ClinicalAssessment> {
    const derived = deriveAssessmentDerived(data.assessmentType, data.resultJson);
    const dataWithCanonicalTags: InsertClinicalAssessment = {
      ...data,
      contraindications: derived.tags,
      hasDisqualifier: data.assessmentType === "parq_plus" ? derived.hasDisqualifier : (data.hasDisqualifier ?? false),
    };
    data = dataWithCanonicalTags;
    const existing = await this.getClinicalAssessment(data.userId, data.assessmentType);
    if (existing) {
      return await db.transaction(async (tx) => {
        const [locked] = await tx.select()
          .from(clinicalAssessments)
          .where(and(
            eq(clinicalAssessments.userId, data.userId),
            eq(clinicalAssessments.assessmentType, data.assessmentType),
          ))
          .for("update");
        const live = locked ?? existing;
        const prior = await tx.select({ v: clinicalAssessmentHistory.version })
          .from(clinicalAssessmentHistory)
          .where(and(
            eq(clinicalAssessmentHistory.userId, data.userId),
            eq(clinicalAssessmentHistory.assessmentType, data.assessmentType),
          ))
          .orderBy(desc(clinicalAssessmentHistory.version))
          .limit(1);
        const nextVersion = (prior[0]?.v ?? 0) + 1;
        await tx.insert(clinicalAssessmentHistory).values({
          userId: live.userId,
          assessmentType: live.assessmentType,
          version: nextVersion,
          resultJson: live.resultJson,
          contraindications: live.contraindications ?? [],
          hasDisqualifier: live.hasDisqualifier,
          status: live.status,
          capturedVia: live.capturedVia,
          acceptedDisclaimerAt: live.acceptedDisclaimerAt,
          // Carry the prior clearance note + acknowledger forward into the
          // snapshot so the audit trail still shows the historical clearance
          // even though the live row is being reset for the new submission.
          clearanceNote: live.clearanceNote ?? null,
          acknowledgedByUserId: live.acknowledgedByUserId ?? null,
        });
        const [updated] = await tx.update(clinicalAssessments)
          .set({
            resultJson: data.resultJson,
            contraindications: data.contraindications ?? [],
            hasDisqualifier: data.hasDisqualifier ?? false,
            // Athlete saved a new submission — any prior coach clearance no
            // longer applies, so reset the acknowledgement metadata + note.
            // Without clearing the note the green dashboard banner for the
            // *next* clearance event would inherit a stale note from the
            // previous cycle.
            acknowledgedByCoach: false,
            acknowledgedAt: null,
            acknowledgedByUserId: null,
            clearanceNote: null,
            status: data.status ?? "complete",
            capturedVia: data.capturedVia ?? "manual",
            acceptedDisclaimerAt: data.acceptedDisclaimerAt ?? new Date(),
            completedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(and(
            eq(clinicalAssessments.userId, data.userId),
            eq(clinicalAssessments.assessmentType, data.assessmentType),
          ))
          .returning();
        return updated;
      });
    }
    const [created] = await db.insert(clinicalAssessments).values({
      ...data,
      contraindications: data.contraindications ?? [],
      capturedVia: data.capturedVia ?? "manual",
      acceptedDisclaimerAt: data.acceptedDisclaimerAt ?? new Date(),
    }).returning();
    return created;
  }

  async getClinicalAssessmentHistory(userId: string, assessmentType: string): Promise<ClinicalAssessmentHistory[]> {
    return db.select().from(clinicalAssessmentHistory)
      .where(and(
        eq(clinicalAssessmentHistory.userId, userId),
        eq(clinicalAssessmentHistory.assessmentType, assessmentType),
      ))
      .orderBy(desc(clinicalAssessmentHistory.version));
  }

  async setAssessmentStatus(userId: string, assessmentType: string, status: string): Promise<ClinicalAssessment | undefined> {
    const [updated] = await db.update(clinicalAssessments)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(clinicalAssessments.userId, userId), eq(clinicalAssessments.assessmentType, assessmentType)))
      .returning();
    return updated;
  }

  async acknowledgeAssessmentDisqualifier(userId: string, assessmentType: string, coachUserId: string, note?: string | null, capturedVia: string = "coach_acknowledgement"): Promise<ClinicalAssessment | undefined> {
    // Acknowledgement is a single audited event: flip the live row + write a
    // versioned history snapshot stamped capturedVia="coach_acknowledgement"
    // so audits can later trace exactly which coach cleared which submission.
    // The whole flow runs in a transaction with SELECT … FOR UPDATE so two
    // concurrent acknowledgements can't race past the idempotency check and
    // produce duplicate audit snapshots.
    return await db.transaction(async (tx) => {
      const [locked] = await tx.select()
        .from(clinicalAssessments)
        .where(and(
          eq(clinicalAssessments.userId, userId),
          eq(clinicalAssessments.assessmentType, assessmentType),
        ))
        .for("update");
      if (!locked) return undefined;
      // Already acknowledged: return the live row without writing another
      // history snapshot. The route layer also short-circuits this case but
      // we re-check inside the lock for safety under concurrent requests.
      if (locked.acknowledgedByCoach) return locked;
      const now = new Date();
      // Trim + normalize the optional clearance note so empty / whitespace-
      // only strings are stored as NULL instead of "" (cleaner audit display).
      const trimmedNote = (note ?? "").trim();
      const noteToStore = trimmedNote.length > 0 ? trimmedNote : null;
      const [updated] = await tx.update(clinicalAssessments)
        .set({
          acknowledgedByCoach: true,
          acknowledgedAt: now,
          acknowledgedByUserId: coachUserId,
          clearanceNote: noteToStore,
          updatedAt: now,
        })
        .where(and(
          eq(clinicalAssessments.userId, userId),
          eq(clinicalAssessments.assessmentType, assessmentType),
        ))
        .returning();
      const prior = await tx.select({ v: clinicalAssessmentHistory.version })
        .from(clinicalAssessmentHistory)
        .where(and(
          eq(clinicalAssessmentHistory.userId, userId),
          eq(clinicalAssessmentHistory.assessmentType, assessmentType),
        ))
        .orderBy(desc(clinicalAssessmentHistory.version))
        .limit(1);
      const nextVersion = (prior[0]?.v ?? 0) + 1;
      await tx.insert(clinicalAssessmentHistory).values({
        userId: updated.userId,
        assessmentType: updated.assessmentType,
        version: nextVersion,
        resultJson: {
          ...(updated.resultJson as Record<string, unknown>),
          acknowledgedByUserId: coachUserId,
          acknowledgedAt: now.toISOString(),
          clearanceNote: noteToStore,
        },
        contraindications: updated.contraindications ?? [],
        hasDisqualifier: updated.hasDisqualifier,
        status: updated.status,
        capturedVia,
        acceptedDisclaimerAt: updated.acceptedDisclaimerAt,
        acknowledgedByUserId: coachUserId,
        clearanceNote: noteToStore,
      });
      return updated;
    });
  }

  // Returns only the snapshots written when a coach recorded clearance, in
  // chronological order (newest first). Used to render the audit list on
  // the coach client-detail page and the athlete's own assessments page.
  async getClearanceHistory(userId: string, assessmentType: string): Promise<ClinicalAssessmentHistory[]> {
    return db.select().from(clinicalAssessmentHistory)
      .where(and(
        eq(clinicalAssessmentHistory.userId, userId),
        eq(clinicalAssessmentHistory.assessmentType, assessmentType),
        inArray(clinicalAssessmentHistory.capturedVia, ["coach_acknowledgement", "athlete_confirmation"]),
      ))
      .orderBy(desc(clinicalAssessmentHistory.recordedAt));
  }

  async getRecentSupplementLogs(userId: string, sinceDate: string): Promise<SupplementLog[]> {
    return db.select().from(supplementLogs)
      .where(and(eq(supplementLogs.userId, userId), sql`${supplementLogs.logDate} >= ${sinceDate}`))
      .orderBy(desc(supplementLogs.logDate));
  }

  // ── Task #401 — Supplement catalog + intake logs ──────────────────
  async getSupplementCatalog(): Promise<SupplementCatalog[]> {
    return db.select().from(supplementCatalog).orderBy(supplementCatalog.name);
  }

  async getSupplementCatalogEntry(key: string): Promise<SupplementCatalog | undefined> {
    const [row] = await db.select().from(supplementCatalog).where(eq(supplementCatalog.key, key)).limit(1);
    return row;
  }

  async upsertSupplementCatalogEntry(data: InsertSupplementCatalog): Promise<SupplementCatalog> {
    const [row] = await db
      .insert(supplementCatalog)
      .values(data)
      .onConflictDoUpdate({
        target: supplementCatalog.key,
        set: {
          name: data.name,
          category: data.category,
          mechanism: data.mechanism,
          evidenceGrade: data.evidenceGrade,
          typicalDoseText: data.typicalDoseText,
          typicalDoseAmount: data.typicalDoseAmount ?? null,
          typicalDoseUnit: data.typicalDoseUnit ?? null,
          contraindications: data.contraindications ?? [],
          citations: data.citations ?? [],
          defaultTimingRule: data.defaultTimingRule ?? null,
          defaultFrequencyPerDay: data.defaultFrequencyPerDay ?? 1,
          defaultSupplementKey: data.defaultSupplementKey ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async getSupplementIntakesForDate(userId: string, dateYmd: string): Promise<SupplementIntakeLog[]> {
    return db.select().from(supplementIntakeLogs)
      .where(and(eq(supplementIntakeLogs.userId, userId), eq(supplementIntakeLogs.scheduledFor, dateYmd)))
      .orderBy(supplementIntakeLogs.scheduledAt);
  }

  async getSupplementIntakesSince(userId: string, sinceDate: string): Promise<SupplementIntakeLog[]> {
    return db.select().from(supplementIntakeLogs)
      .where(and(
        eq(supplementIntakeLogs.userId, userId),
        sql`${supplementIntakeLogs.scheduledFor} >= ${sinceDate}`,
      ))
      .orderBy(desc(supplementIntakeLogs.scheduledFor));
  }

  async getSupplementIntake(id: number): Promise<SupplementIntakeLog | undefined> {
    const [row] = await db.select().from(supplementIntakeLogs).where(eq(supplementIntakeLogs.id, id)).limit(1);
    return row;
  }

  async markSupplementIntake(
    id: number,
    userId: string,
    status: "taken" | "skipped" | "missed",
  ): Promise<SupplementIntakeLog | undefined> {
    const [row] = await db.update(supplementIntakeLogs)
      .set({
        status,
        takenAt: status === "taken" ? new Date() : null,
      })
      .where(and(eq(supplementIntakeLogs.id, id), eq(supplementIntakeLogs.userId, userId)))
      .returning();
    return row;
  }

  async markSupplementIntakeNotified(id: number): Promise<void> {
    await db.update(supplementIntakeLogs)
      .set({ notifiedAt: new Date() })
      .where(eq(supplementIntakeLogs.id, id));
  }

  /**
   * Task #401 — Atomic claim used by the reminder emitter so two concurrent
   * /api/supplements/today calls cannot both fire an inbox notification for
   * the same dose. Returns true iff this caller won the race (i.e. the row
   * was previously unclaimed and we just stamped notifiedAt).
   */
  async claimSupplementIntakeForNotification(id: number): Promise<boolean> {
    const result = await db.update(supplementIntakeLogs)
      .set({ notifiedAt: new Date() })
      .where(and(eq(supplementIntakeLogs.id, id), isNull(supplementIntakeLogs.notifiedAt)))
      .returning({ id: supplementIntakeLogs.id });
    return result.length > 0;
  }

  // ---- Bulk client import wizard ----
  async createClientImport(data: InsertClientImport): Promise<ClientImport> {
    const [created] = await db.insert(clientImports).values(data).returning();
    return created;
  }
  async getClientImport(id: number, coachUserId: string): Promise<ClientImport | undefined> {
    const [row] = await db.select().from(clientImports)
      .where(and(eq(clientImports.id, id), eq(clientImports.coachUserId, coachUserId)))
      .limit(1);
    return row;
  }
  async listClientImports(coachUserId: string): Promise<ClientImport[]> {
    return db.select().from(clientImports)
      .where(eq(clientImports.coachUserId, coachUserId))
      .orderBy(desc(clientImports.createdAt));
  }
  async updateClientImport(id: number, coachUserId: string, patch: Partial<InsertClientImport>): Promise<ClientImport | undefined> {
    const [updated] = await db.update(clientImports)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(clientImports.id, id), eq(clientImports.coachUserId, coachUserId)))
      .returning();
    return updated;
  }
  async deleteClientImport(id: number, coachUserId: string): Promise<boolean> {
    const existing = await this.getClientImport(id, coachUserId);
    if (!existing) return false;
    await db.delete(clientImportRows).where(eq(clientImportRows.importId, id));
    await db.delete(clientImports).where(eq(clientImports.id, id));
    return true;
  }
  async bulkInsertImportRows(rows: InsertClientImportRow[]): Promise<ClientImportRow[]> {
    if (rows.length === 0) return [];
    return db.insert(clientImportRows).values(rows).returning();
  }
  async deleteImportRows(importId: number): Promise<void> {
    await db.delete(clientImportRows).where(eq(clientImportRows.importId, importId));
  }
  async getClientImportById(id: number): Promise<ClientImport | undefined> {
    const [row] = await db.select().from(clientImports).where(eq(clientImports.id, id)).limit(1);
    return row;
  }
  async getImportRows(importId: number): Promise<ClientImportRow[]> {
    return db.select().from(clientImportRows)
      .where(eq(clientImportRows.importId, importId))
      .orderBy(clientImportRows.rowIndex);
  }
  async getImportRow(id: number): Promise<ClientImportRow | undefined> {
    const [row] = await db.select().from(clientImportRows).where(eq(clientImportRows.id, id)).limit(1);
    return row;
  }
  async updateImportRow(id: number, patch: Partial<InsertClientImportRow>): Promise<ClientImportRow | undefined> {
    const [updated] = await db.update(clientImportRows).set(patch).where(eq(clientImportRows.id, id)).returning();
    return updated;
  }
  async getDueImportRows(now: Date, limit = 25): Promise<ClientImportRow[]> {
    return db.select().from(clientImportRows)
      .where(and(
        eq(clientImportRows.status, "scheduled"),
        sql`${clientImportRows.scheduledAt} <= ${now}`,
      ))
      .limit(limit);
  }
  async claimScheduledImportRow(id: number): Promise<ClientImportRow | undefined> {
    // Atomic conditional claim — flips one specific row scheduled→sending.
    // Returns undefined if the row was already claimed (e.g. by the scheduler)
    // or is not in `scheduled` state. Used by the manual flush path so it
    // cannot race against the background scheduler and double-send.
    const r = await db.execute(sql`
      UPDATE ${clientImportRows} SET status = 'sending'
      WHERE id = ${id} AND status = 'scheduled'
      RETURNING *
    `);
    const rows = ((r as { rows?: unknown[] }).rows ?? (r as unknown as unknown[])) as ClientImportRow[];
    return rows[0];
  }
  async claimDueImportRows(now: Date, limit = 25): Promise<ClientImportRow[]> {
    // Atomic claim: flip scheduled→sending in one statement so concurrent
    // ticks cannot pick up the same row twice.
    return db.execute(sql`
      UPDATE ${clientImportRows} SET status = 'sending'
      WHERE id IN (
        SELECT id FROM ${clientImportRows}
        WHERE status = 'scheduled' AND scheduled_at <= ${now}
        ORDER BY scheduled_at ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING *
    `).then((r: unknown) => {
      const rows = (r as { rows?: unknown[] }).rows ?? (r as unknown[]);
      return rows as ClientImportRow[];
    });
  }
  async createMagicLinkToken(data: InsertMagicLinkToken): Promise<MagicLinkToken> {
    const [row] = await db.insert(magicLinkTokens).values(data).returning();
    return row;
  }
  async getMagicLinkToken(jti: string): Promise<MagicLinkToken | undefined> {
    const [row] = await db.select().from(magicLinkTokens).where(eq(magicLinkTokens.jti, jti)).limit(1);
    return row;
  }
  async consumeMagicLinkToken(jti: string, userId: string): Promise<MagicLinkToken | undefined> {
    const [updated] = await db.update(magicLinkTokens)
      .set({ usedAt: new Date(), usedByUserId: userId })
      .where(and(eq(magicLinkTokens.jti, jti), sql`${magicLinkTokens.usedAt} IS NULL`))
      .returning();
    return updated;
  }

  // ── Wearables ───────────────────────────────────────────────────────────────
  async listWearableConnections(userId: string): Promise<WearableConnection[]> {
    return db.select().from(wearableConnections).where(eq(wearableConnections.userId, userId));
  }

  async getWearableConnection(userId: string, provider: string): Promise<WearableConnection | undefined> {
    const [row] = await db.select().from(wearableConnections)
      .where(and(eq(wearableConnections.userId, userId), eq(wearableConnections.provider, provider)))
      .limit(1);
    return row;
  }

  async getWearableConnectionByExternal(provider: string, externalUserId: string): Promise<WearableConnection | undefined> {
    const [row] = await db.select().from(wearableConnections)
      .where(and(eq(wearableConnections.provider, provider), eq(wearableConnections.externalUserId, externalUserId)))
      .limit(1);
    return row;
  }

  async upsertWearableConnection(data: InsertWearableConnection): Promise<WearableConnection> {
    const existing = await this.getWearableConnection(data.userId, data.provider);
    if (existing) {
      const [updated] = await db.update(wearableConnections)
        .set({ ...data })
        .where(eq(wearableConnections.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(wearableConnections).values(data).returning();
    return created;
  }

  async deleteWearableConnection(userId: string, provider: string): Promise<void> {
    await db.delete(wearableConnections)
      .where(and(eq(wearableConnections.userId, userId), eq(wearableConnections.provider, provider)));
  }

  // ── Biometrics ──────────────────────────────────────────────────────────────
  async upsertBiometric(data: InsertBiometric): Promise<Biometric> {
    const [existing] = await db.select().from(biometrics).where(and(
      eq(biometrics.userId, data.userId),
      eq(biometrics.recordedDate, data.recordedDate),
      eq(biometrics.source, data.source),
    )).limit(1);
    if (existing) {
      const [updated] = await db.update(biometrics)
        .set({ ...data, syncedAt: new Date() })
        .where(eq(biometrics.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(biometrics).values(data).returning();
    return created;
  }

  async getBiometricsForUser(userId: string, sinceDate?: string): Promise<Biometric[]> {
    const conds = [eq(biometrics.userId, userId)];
    if (sinceDate) conds.push(sql`${biometrics.recordedDate} >= ${sinceDate}`);
    return db.select().from(biometrics).where(and(...conds))
      .orderBy(desc(biometrics.recordedDate));
  }

  async getLatestBiometric(userId: string): Promise<Biometric | undefined> {
    const [row] = await db.select().from(biometrics)
      .where(eq(biometrics.userId, userId))
      .orderBy(desc(biometrics.recordedDate)).limit(1);
    return row;
  }

  // ── Task #398 — Sleep logs ────────────────────────────────────────────────
  async upsertSleepLog(data: InsertSleepLog): Promise<SleepLog> {
    // Atomic upsert via ON CONFLICT so a wearable webhook + manual save
    // racing on the same (user, date) row can't double-insert and trip
    // the sleep_logs_user_date unique constraint.
    const [row] = await db.insert(sleepLogs).values(data)
      .onConflictDoUpdate({
        target: [sleepLogs.userId, sleepLogs.date],
        set: {
          source: data.source,
          durationHours: data.durationHours ?? null,
          bedtime: data.bedtime ?? null,
          waketime: data.waketime ?? null,
          qualityRating: data.qualityRating ?? null,
          hrvMs: data.hrvMs ?? null,
          stages: data.stages ?? null,
          hygiene: data.hygiene ?? null,
          hygieneScore: data.hygieneScore ?? null,
          score: data.score ?? null,
          notes: data.notes ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  }
  async getSleepLog(userId: string, date: string): Promise<SleepLog | undefined> {
    const [row] = await db.select().from(sleepLogs)
      .where(and(eq(sleepLogs.userId, userId), eq(sleepLogs.date, date))).limit(1);
    return row;
  }
  async getLatestSleepLog(userId: string): Promise<SleepLog | undefined> {
    const [row] = await db.select().from(sleepLogs)
      .where(eq(sleepLogs.userId, userId))
      .orderBy(desc(sleepLogs.date)).limit(1);
    return row;
  }
  async getSleepLogsSince(userId: string, sinceDate: string): Promise<SleepLog[]> {
    return db.select().from(sleepLogs)
      .where(and(eq(sleepLogs.userId, userId), sql`${sleepLogs.date} >= ${sinceDate}`))
      .orderBy(sleepLogs.date);
  }
  async deleteSleepLog(userId: string, date: string): Promise<void> {
    await db.delete(sleepLogs)
      .where(and(eq(sleepLogs.userId, userId), eq(sleepLogs.date, date)));
  }

  // ── Wearable metric source-of-truth preferences ─────────────────────────────
  async listMetricPreferences(userId: string): Promise<WearableMetricPreference[]> {
    return db.select().from(wearableMetricPreferences)
      .where(eq(wearableMetricPreferences.userId, userId));
  }

  async setMetricPreference(data: InsertWearableMetricPreference): Promise<WearableMetricPreference> {
    const [existing] = await db.select().from(wearableMetricPreferences)
      .where(and(
        eq(wearableMetricPreferences.userId, data.userId),
        eq(wearableMetricPreferences.metric, data.metric),
      )).limit(1);
    if (existing) {
      const [updated] = await db.update(wearableMetricPreferences)
        .set({ provider: data.provider, updatedAt: new Date() })
        .where(eq(wearableMetricPreferences.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(wearableMetricPreferences)
      .values({ ...data, updatedAt: new Date() })
      .returning();
    return created;
  }

  async listWearableConnectionsForUsers(userIds: string[]): Promise<WearableConnection[]> {
    if (userIds.length === 0) return [];
    return db.select().from(wearableConnections)
      .where(inArray(wearableConnections.userId, userIds));
  }

  // ── Trainer billing ─────────────────────────────────────────────────────────
  async updateCoachBilling(coachUserId: string, data: Partial<{
    billingTier: string;
    billingStatus: string;
    billingInterval: string | null;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    currentPeriodEnd: Date | null;
    clientSlotLimit: number;
    extraSeats: number;
    grandfatheredPricing: boolean;
  }>): Promise<CoachProfile> {
    const existing = await this.getCoachProfile(coachUserId);
    if (existing) {
      const [updated] = await db.update(coachProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(coachProfiles.id, existing.id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(coachProfiles).values({ coachUserId, ...data }).returning();
    return created;
  }

  async getCoachClientCount(coachUserId: string): Promise<number> {
    const rows = await db.select().from(coachClients).where(eq(coachClients.coachUserId, coachUserId));
    return rows.length;
  }

  async getCoachActiveClientCount(coachUserId: string, sinceDays: number): Promise<number> {
    // Count distinct coach-client athletes who completed a workout in the
    // trailing window. Uses a single COUNT(DISTINCT) to avoid loading the
    // full set client-side.
    const rows = await db.execute<{ count: string }>(sql`
      SELECT COUNT(DISTINCT cc.client_user_id)::text AS count
      FROM coach_clients cc
      JOIN workout_logs wl ON wl.user_id = cc.client_user_id
      WHERE cc.coach_user_id = ${coachUserId}
        AND wl.discarded_at IS NULL
        AND wl.completed_at > NOW() - (${sinceDays}::int * INTERVAL '1 day')
    `);
    const raw = (rows as any).rows?.[0]?.count ?? (rows as any)[0]?.count ?? "0";
    return parseInt(raw, 10) || 0;
  }

  async getCoachClientWorkoutTimestampsSince(
    coachUserId: string,
    sinceDays: number,
  ): Promise<Map<string, number[]>> {
    // Pull every (clientUserId, completedAt) for the coach's roster within
    // the trailing window. Joining inside SQL is dramatically cheaper than
    // pulling per-client logs in JS, especially for the 6-period sparkline
    // which would otherwise want 6 round-trips. Caller buckets by window.
    const rows = await db.execute<{ client_user_id: string; completed_at: string | null }>(sql`
      SELECT cc.client_user_id, wl.completed_at::text AS completed_at
      FROM coach_clients cc
      JOIN workout_logs wl ON wl.user_id = cc.client_user_id
      WHERE cc.coach_user_id = ${coachUserId}
        AND wl.completed_at IS NOT NULL
        AND wl.discarded_at IS NULL
        AND wl.completed_at > NOW() - (${sinceDays}::int * INTERVAL '1 day')
    `);
    const list = ((rows as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[])) as Array<{
      client_user_id: string;
      completed_at: string | null;
    }>;
    const out = new Map<string, number[]>();
    for (const r of list) {
      if (!r.completed_at) continue;
      const ms = new Date(r.completed_at).getTime();
      if (!Number.isFinite(ms)) continue;
      const arr = out.get(r.client_user_id);
      if (arr) arr.push(ms);
      else out.set(r.client_user_id, [ms]);
    }
    return out;
  }

  async updateCoachGrossMargin(coachUserId: string, grossMarginPct: number): Promise<CoachProfile | undefined> {
    // Defensive clamp: route also validates, but the storage layer keeps the
    // invariant if any future caller skips the route.
    const clamped = Math.max(0, Math.min(100, Math.round(grossMarginPct)));
    const [updated] = await db.update(coachProfiles)
      .set({ grossMarginPct: clamped, updatedAt: new Date() })
      .where(eq(coachProfiles.coachUserId, coachUserId))
      .returning();
    return updated;
  }

  async getLastWorkoutTimestampsForCoachClients(coachUserId: string): Promise<Map<string, number>> {
    // Single grouped query: MAX(completed_at) per client across the coach's
    // entire roster. Used by computeCoachKpis retention windows so we don't
    // pull every workout for every client just to read the most recent one.
    const rows = await db.execute<{ client_user_id: string; last_ts: string | null }>(sql`
      SELECT cc.client_user_id,
             MAX(wl.completed_at)::text AS last_ts
      FROM coach_clients cc
      LEFT JOIN workout_logs wl ON wl.user_id = cc.client_user_id AND wl.discarded_at IS NULL
      WHERE cc.coach_user_id = ${coachUserId}
      GROUP BY cc.client_user_id
    `);
    const list = ((rows as { rows?: unknown[] }).rows ?? (rows as unknown as unknown[])) as Array<{
      client_user_id: string;
      last_ts: string | null;
    }>;
    const out = new Map<string, number>();
    for (const r of list) {
      if (r.last_ts) {
        const ms = new Date(r.last_ts).getTime();
        if (Number.isFinite(ms)) out.set(r.client_user_id, ms);
      }
    }
    return out;
  }

  async getCoachAiPool(coachUserId: string): Promise<{ cycleStart: string; used: number; overage: number }> {
    const cycleStart = currentMonthCycleStart();
    const profile = await this.getCoachProfile(coachUserId);
    if (!profile || profile.aiUsageCycleStart !== cycleStart) {
      return { cycleStart, used: 0, overage: 0 };
    }
    return {
      cycleStart,
      used: profile.aiUsageCount ?? 0,
      overage: profile.aiOverageCount ?? 0,
    };
  }

  async incrementCoachAiPoolIfUnderCap(coachUserId: string, cap: number): Promise<{ used: number; cycleStart: string } | null> {
    const cycleStart = currentMonthCycleStart();
    // Single-statement upsert that:
    //  - inserts a coach_profiles row if the coach has no profile yet
    //    (defensive — most coaches have one already)
    //  - rolls the cycle counter to 0 + 1 when the stored cycle is older
    //  - increments by 1 only when (cycle matches AND used < cap)
    // The SET branch uses a CASE to express both behaviors atomically; the
    // setWhere clause prevents incrementing past the cap while the cycle is
    // current (cycle rollover always succeeds, regardless of cap).
    const rows = await db.insert(coachProfiles)
      .values({
        coachUserId,
        aiUsageCycleStart: cycleStart,
        aiUsageCount: 1,
        aiOverageCount: 0,
      })
      .onConflictDoUpdate({
        target: coachProfiles.coachUserId,
        set: {
          aiUsageCycleStart: cycleStart,
          aiUsageCount: sql`CASE
            WHEN ${coachProfiles.aiUsageCycleStart} = ${cycleStart} THEN ${coachProfiles.aiUsageCount} + 1
            ELSE 1
          END`,
          aiOverageCount: sql`CASE
            WHEN ${coachProfiles.aiUsageCycleStart} = ${cycleStart} THEN ${coachProfiles.aiOverageCount}
            ELSE 0
          END`,
          updatedAt: new Date(),
        },
        // Allow the row update if either: cap not yet hit, OR cycle is rolling.
        setWhere: sql`(${coachProfiles.aiUsageCycleStart} <> ${cycleStart}) OR (${coachProfiles.aiUsageCount} < ${cap})`,
      })
      .returning({ used: coachProfiles.aiUsageCount });
    if (rows.length === 0) return null;
    return { used: rows[0].used ?? 0, cycleStart };
  }

  async incrementCoachAiOverage(coachUserId: string): Promise<{ used: number; overage: number; cycleStart: string }> {
    const cycleStart = currentMonthCycleStart();
    const rows = await db.insert(coachProfiles)
      .values({
        coachUserId,
        aiUsageCycleStart: cycleStart,
        aiUsageCount: 0,
        aiOverageCount: 1,
      })
      .onConflictDoUpdate({
        target: coachProfiles.coachUserId,
        set: {
          aiUsageCycleStart: cycleStart,
          aiUsageCount: sql`CASE
            WHEN ${coachProfiles.aiUsageCycleStart} = ${cycleStart} THEN ${coachProfiles.aiUsageCount}
            ELSE 0
          END`,
          aiOverageCount: sql`CASE
            WHEN ${coachProfiles.aiUsageCycleStart} = ${cycleStart} THEN ${coachProfiles.aiOverageCount} + 1
            ELSE 1
          END`,
          updatedAt: new Date(),
        },
      })
      .returning({ used: coachProfiles.aiUsageCount, overage: coachProfiles.aiOverageCount });
    return {
      used: rows[0]?.used ?? 0,
      overage: rows[0]?.overage ?? 1,
      cycleStart,
    };
  }

  async recordDunningEvent(data: InsertBillingDunningEvent): Promise<BillingDunningEvent | null> {
    try {
      const [created] = await db.insert(billingDunningEvents).values(data).returning();
      return created;
    } catch {
      // unique constraint — already notified
      return null;
    }
  }

  // ── Affiliate program ──
  async getAffiliateById(id: number): Promise<Affiliate | undefined> {
    const [a] = await db.select().from(affiliates).where(eq(affiliates.id, id)).limit(1);
    return a;
  }
  async getAffiliateByUserId(userId: string): Promise<Affiliate | undefined> {
    const [a] = await db.select().from(affiliates).where(eq(affiliates.userId, userId)).limit(1);
    return a;
  }
  async getAffiliateByCode(code: string): Promise<Affiliate | undefined> {
    const [a] = await db.select().from(affiliates).where(eq(affiliates.code, code)).limit(1);
    return a;
  }
  async createAffiliate(data: InsertAffiliate): Promise<Affiliate> {
    const [a] = await db.insert(affiliates).values(data).returning();
    return a;
  }
  async updateAffiliate(id: number, data: Partial<Affiliate>): Promise<Affiliate> {
    const [a] = await db.update(affiliates).set({ ...data, updatedAt: new Date() }).where(eq(affiliates.id, id)).returning();
    return a;
  }
  async listAffiliates(opts: { status?: string; limit?: number } = {}): Promise<Affiliate[]> {
    let q = db.select().from(affiliates).$dynamic();
    if (opts.status) q = q.where(eq(affiliates.status, opts.status));
    q = q.orderBy(desc(affiliates.totalEarningsCents)).limit(opts.limit ?? 200);
    return q;
  }
  async getAttributedSignupByReferred(referredUserId: string): Promise<AttributedSignup | undefined> {
    const [s] = await db.select().from(attributedSignups).where(eq(attributedSignups.referredUserId, referredUserId)).limit(1);
    return s;
  }
  async markAttributedSignupFirstPaid(id: number, at: Date): Promise<void> {
    await db.update(attributedSignups).set({ firstPaidAt: at }).where(eq(attributedSignups.id, id));
  }
  async listAffiliatePayouts(affiliateId: number): Promise<AffiliatePayout[]> {
    return db.select().from(affiliatePayouts).where(eq(affiliatePayouts.affiliateId, affiliateId)).orderBy(desc(affiliatePayouts.createdAt)).limit(50);
  }
  async listCommissionEvents(affiliateId: number, limit = 50): Promise<CommissionEvent[]> {
    return db.select().from(commissionEvents).where(eq(commissionEvents.affiliateId, affiliateId)).orderBy(desc(commissionEvents.createdAt)).limit(limit);
  }

  async getPublicCoaches(opts: {
    q?: string;
    style?: string;
    specialties?: string[];
    pronouns?: string;
  } = {}): Promise<Array<{
    coachUserId: string;
    businessName: string | null;
    slug: string | null;
    logoUrl: string | null;
    tagline: string | null;
    specialties: string[];
    coachingStyle: string | null;
    sessionRateCents: number | null;
    location: string | null;
    pronouns: string | null;
    yearsExperience: number | null;
  }>> {
    const conditions = [eq(coachProfiles.isPubliclyListed, true)];
    if (opts.style) {
      conditions.push(eq(coachProfiles.coachingStyle, opts.style));
    }
    if (opts.pronouns) {
      conditions.push(eq(coachProfiles.pronouns, opts.pronouns));
    }
    let rows = await db
      .select({
        coachUserId: coachProfiles.coachUserId,
        businessName: coachProfiles.businessName,
        slug: coachProfiles.slug,
        logoUrl: coachProfiles.logoUrl,
        tagline: coachProfiles.tagline,
        specialties: coachProfiles.specialties,
        coachingStyle: coachProfiles.coachingStyle,
        sessionRateCents: coachProfiles.sessionRateCents,
        location: coachProfiles.location,
        pronouns: coachProfiles.pronouns,
        yearsExperience: coachProfiles.yearsExperience,
      })
      .from(coachProfiles)
      .where(and(...conditions))
      .orderBy(desc(coachProfiles.id))
      .limit(50);
    // Keyword search: filter by businessName or specialties containing query
    if (opts.q) {
      const q = opts.q.toLowerCase();
      rows = rows.filter((r) => {
        const name = (r.businessName || "").toLowerCase();
        const specs = (r.specialties || []).join(" ").toLowerCase();
        return name.includes(q) || specs.includes(q);
      });
    }
    // Filter by specialties overlap
    if (opts.specialties && opts.specialties.length > 0) {
      rows = rows.filter((r) => {
        const specs = r.specialties || [];
        return opts.specialties!.some((s) => specs.includes(s));
      });
    }
    const prices = await this.coachSessionPrices(rows);
    return rows.map((r) => ({
      ...r,
      sessionRateCents: prices.get(r.coachUserId) ?? null,
      specialties: r.specialties ?? [],
    }));
  }

  /**
   * One price per session for each coach, for the marketplace, her page and
   * checkout. Her "single session" package is the price; the older profile
   * field stands in when she has no such package, then her cheapest package.
   */
  async coachSessionPrices(coaches: Array<{ coachUserId: string; sessionRateCents: number | null }>): Promise<Map<string, number | null>> {
    const ids = coaches.map((c) => c.coachUserId);
    const rates = ids.length
      ? await db.select().from(coachRates).where(and(inArray(coachRates.coachUserId, ids), eq(coachRates.isActive, true))).orderBy(coachRates.sortOrder, coachRates.id)
      : [];
    return new Map(coaches.map((c) => {
      const mine = rates.filter((r) => r.coachUserId === c.coachUserId && r.priceCents > 0);
      const single = mine.find((r) => r.kind === "single" && r.cadence === "per_session");
      const legacy = c.sessionRateCents && c.sessionRateCents > 0 ? c.sessionRateCents : null;
      const cheapest = mine.length ? Math.min(...mine.map((r) => r.priceCents)) : null;
      return [c.coachUserId, single?.priceCents ?? legacy ?? cheapest];
    }));
  }

  async saveCoach(athleteUserId: string, coachUserId: string): Promise<SavedCoach> {
    const [row] = await db
      .insert(savedCoaches)
      .values({ athleteUserId, coachUserId })
      .onConflictDoNothing({ target: [savedCoaches.athleteUserId, savedCoaches.coachUserId] })
      .returning();
    if (row) return row;
    const [existing] = await db
      .select()
      .from(savedCoaches)
      .where(and(eq(savedCoaches.athleteUserId, athleteUserId), eq(savedCoaches.coachUserId, coachUserId)));
    return existing;
  }

  async unsaveCoach(athleteUserId: string, coachUserId: string): Promise<void> {
    await db
      .delete(savedCoaches)
      .where(and(eq(savedCoaches.athleteUserId, athleteUserId), eq(savedCoaches.coachUserId, coachUserId)));
  }

  async getSavedCoachIds(athleteUserId: string): Promise<string[]> {
    const rows = await db
      .select({ coachUserId: savedCoaches.coachUserId })
      .from(savedCoaches)
      .where(eq(savedCoaches.athleteUserId, athleteUserId));
    return rows.map((r) => r.coachUserId);
  }

  async getSavedCoachProfiles(athleteUserId: string): Promise<Array<{
    coachUserId: string;
    businessName: string | null;
    slug: string | null;
    logoUrl: string | null;
    tagline: string | null;
    specialties: string[];
    coachingStyle: string | null;
    sessionRateCents: number | null;
    location: string | null;
    pronouns: string | null;
    yearsExperience: number | null;
    savedAt: Date | null;
  }>> {
    const rows = await db
      .select({
        coachUserId: coachProfiles.coachUserId,
        businessName: coachProfiles.businessName,
        slug: coachProfiles.slug,
        logoUrl: coachProfiles.logoUrl,
        tagline: coachProfiles.tagline,
        specialties: coachProfiles.specialties,
        coachingStyle: coachProfiles.coachingStyle,
        sessionRateCents: coachProfiles.sessionRateCents,
        location: coachProfiles.location,
        pronouns: coachProfiles.pronouns,
        yearsExperience: coachProfiles.yearsExperience,
        savedAt: savedCoaches.savedAt,
      })
      .from(savedCoaches)
      .innerJoin(coachProfiles, eq(coachProfiles.coachUserId, savedCoaches.coachUserId))
      .where(eq(savedCoaches.athleteUserId, athleteUserId))
      .orderBy(desc(savedCoaches.savedAt));
    return rows.map((r) => ({ ...r, specialties: r.specialties ?? [] }));
  }

  async createCoachSession(data: InsertCoachSession): Promise<CoachSession> {
    const [row] = await db.insert(coachSessions).values(data).returning();
    return row;
  }

  async getCoachSessionById(id: number): Promise<CoachSession | undefined> {
    const [row] = await db.select().from(coachSessions).where(eq(coachSessions.id, id));
    return row;
  }

  async getSessionsForAthlete(athleteUserId: string): Promise<CoachSession[]> {
    return db
      .select()
      .from(coachSessions)
      .where(eq(coachSessions.athleteUserId, athleteUserId))
      .orderBy(desc(coachSessions.createdAt));
  }

  async getSessionsForCoach(coachUserId: string): Promise<CoachSession[]> {
    return db
      .select()
      .from(coachSessions)
      .where(eq(coachSessions.coachUserId, coachUserId))
      .orderBy(desc(coachSessions.createdAt));
  }

  async getSessionsForCoachInRange(
    coachUserId: string,
    from: Date,
    to: Date,
  ): Promise<CoachSession[]> {
    return db
      .select()
      .from(coachSessions)
      .where(
        and(
          eq(coachSessions.coachUserId, coachUserId),
          gte(coachSessions.scheduledAt, from),
          lte(coachSessions.scheduledAt, to),
        ),
      )
      .orderBy(coachSessions.scheduledAt);
  }

  async findCoachSessionConflicts(
    coachUserId: string,
    scheduledAt: Date,
    durationMinutes: number,
    excludeSessionId?: number,
  ): Promise<CoachSession[]> {
    const newStart = scheduledAt.getTime();
    const newEnd = newStart + durationMinutes * 60_000;
    // Max event duration is 480 minutes (8h). Pre-filter the candidate window
    // wide enough to capture any session whose interval could possibly overlap.
    const MAX_DURATION_MS = 480 * 60_000;
    const windowFrom = new Date(newStart - MAX_DURATION_MS);
    const windowTo = new Date(newEnd + MAX_DURATION_MS);

    const candidates = await db
      .select()
      .from(coachSessions)
      .where(
        and(
          eq(coachSessions.coachUserId, coachUserId),
          notInArray(coachSessions.status, ["cancelled", "declined"]),
          isNotNull(coachSessions.scheduledAt),
          gte(coachSessions.scheduledAt, windowFrom),
          lte(coachSessions.scheduledAt, windowTo),
        ),
      )
      .orderBy(coachSessions.scheduledAt);

    return candidates.filter((s) => {
      if (excludeSessionId !== undefined && s.id === excludeSessionId) return false;
      if (!s.scheduledAt) return false;
      const start = new Date(s.scheduledAt).getTime();
      const end = start + (s.durationMinutes ?? 60) * 60_000;
      return start < newEnd && end > newStart;
    });
  }

  async updateCoachSession(id: number, data: Partial<CoachSession>): Promise<CoachSession> {
    const [row] = await db
      .update(coachSessions)
      .set(data)
      .where(eq(coachSessions.id, id))
      .returning();
    if (!row) throw new Error("Session not found");
    return row;
  }

  async getUpcomingSessionsForReminder(from: Date, to: Date): Promise<CoachSession[]> {
    return db
      .select()
      .from(coachSessions)
      .where(
        and(
          isNotNull(coachSessions.scheduledAt),
          gte(coachSessions.scheduledAt, from),
          lte(coachSessions.scheduledAt, to),
          // Only sessions the athlete has actually committed to. Cancelled,
          // declined, completed, and not-yet-confirmed (requested) sessions
          // are intentionally skipped.
          eq(coachSessions.status, "confirmed"),
        ),
      )
      .orderBy(coachSessions.scheduledAt);
  }

  async markCoachSessionReminderSent(
    id: number,
    intervalKey: string,
  ): Promise<CoachSession | undefined> {
    // Use a single SQL statement so concurrent scheduler ticks (or multiple
    // app instances) can't race past the dedupe check. The WHERE clause only
    // matches when the marker is absent; if it was already recorded, no row
    // is returned and the caller skips the notification.
    const [row] = await db
      .update(coachSessions)
      .set({
        remindersSent: sql`array_append(coalesce(${coachSessions.remindersSent}, ARRAY[]::text[]), ${intervalKey})`,
      })
      .where(
        and(
          eq(coachSessions.id, id),
          sql`NOT (${intervalKey} = ANY(coalesce(${coachSessions.remindersSent}, ARRAY[]::text[])))`,
        ),
      )
      .returning();
    return row;
  }

  async unmarkCoachSessionReminderSent(id: number, intervalKey: string): Promise<void> {
    // Removes every occurrence of the interval key (array_remove also strips
    // dupes if any ever crept in) so the next sweep retries the dispatch.
    await db
      .update(coachSessions)
      .set({
        remindersSent: sql`array_remove(coalesce(${coachSessions.remindersSent}, ARRAY[]::text[]), ${intervalKey})`,
      })
      .where(eq(coachSessions.id, id));
  }

  async getCoachAvailability(coachUserId: string): Promise<CoachAvailability[]> {
    return db
      .select()
      .from(coachAvailability)
      .where(eq(coachAvailability.coachUserId, coachUserId))
      .orderBy(coachAvailability.dayOfWeek, coachAvailability.startHour);
  }

  async setCoachAvailability(coachUserId: string, slots: InsertCoachAvailability[]): Promise<CoachAvailability[]> {
    await db.delete(coachAvailability).where(eq(coachAvailability.coachUserId, coachUserId));
    if (slots.length === 0) return [];
    const rows = await db
      .insert(coachAvailability)
      .values(slots.map((s) => ({ ...s, coachUserId })))
      .returning();
    return rows;
  }

  async createLead(data: InsertLead): Promise<Lead> {
    const email = data.email.trim().toLowerCase();
    const [row] = await db
      .insert(leads)
      .values({ ...data, email, source: data.source ?? "landing" })
      .onConflictDoNothing({ target: leads.email })
      .returning();
    if (row) return row;
    const existing = await this.getLeadByEmail(email);
    if (!existing) throw new Error("Failed to create lead");
    return existing;
  }
  async getLeadByEmail(email: string): Promise<Lead | undefined> {
    const [row] = await db.select().from(leads).where(eq(leads.email, email.trim().toLowerCase()));
    return row;
  }
  async listLeads(opts: { limit?: number } = {}): Promise<Lead[]> {
    return db.select().from(leads).orderBy(desc(leads.capturedAt)).limit(opts.limit ?? 1000);
  }

  async createCoachCheckin(data: InsertCoachCheckin): Promise<CoachCheckin> {
    const [row] = await db.insert(coachCheckins).values(data).returning();
    return row;
  }

  async getCoachCheckin(id: number): Promise<CoachCheckin | undefined> {
    const [row] = await db.select().from(coachCheckins).where(eq(coachCheckins.id, id));
    return row;
  }

  async listCoachCheckinsForAthlete(coachUserId: string, athleteUserId: string): Promise<CoachCheckin[]> {
    return db
      .select()
      .from(coachCheckins)
      .where(and(eq(coachCheckins.coachUserId, coachUserId), eq(coachCheckins.athleteUserId, athleteUserId)))
      .orderBy(desc(coachCheckins.sentAt));
  }

  async getPendingCheckinsForAthlete(athleteUserId: string): Promise<CoachCheckin[]> {
    // Only from a coach she has now: a coach she left (or who removed her)
    // doesn't get answers, so she isn't asked for them.
    return db
      .select()
      .from(coachCheckins)
      .where(and(
        eq(coachCheckins.athleteUserId, athleteUserId),
        eq(coachCheckins.status, "pending"),
        sql`EXISTS (SELECT 1 FROM coach_clients cc WHERE cc.coach_user_id = ${coachCheckins.coachUserId} AND cc.client_user_id = ${athleteUserId})`,
      ))
      .orderBy(desc(coachCheckins.sentAt));
  }

  async dismissPendingCheckins(coachUserId: string, athleteUserId: string): Promise<void> {
    await db.update(coachCheckins).set({ status: "dismissed" }).where(and(
      eq(coachCheckins.coachUserId, coachUserId),
      eq(coachCheckins.athleteUserId, athleteUserId),
      eq(coachCheckins.status, "pending"),
    ));
  }

  async updateCoachCheckin(id: number, data: Partial<CoachCheckin>): Promise<CoachCheckin> {
    const [row] = await db.update(coachCheckins).set(data).where(eq(coachCheckins.id, id)).returning();
    if (!row) throw new Error("Check-in not found");
    return row;
  }

  async createCoachCheckinResponse(data: InsertCoachCheckinResponse): Promise<CoachCheckinResponse> {
    const [row] = await db.insert(coachCheckinResponses).values(data).returning();
    return row;
  }

  async getCheckinResponse(checkinId: number): Promise<CoachCheckinResponse | undefined> {
    const [row] = await db
      .select()
      .from(coachCheckinResponses)
      .where(eq(coachCheckinResponses.checkinId, checkinId))
      .orderBy(desc(coachCheckinResponses.respondedAt))
      .limit(1);
    return row;
  }

  // ── Task #195: Coach pricing & credentials ─────────────────────────────────
  async listCoachRates(coachUserId: string): Promise<CoachRate[]> {
    return db.select().from(coachRates)
      .where(eq(coachRates.coachUserId, coachUserId))
      .orderBy(coachRates.sortOrder, coachRates.id);
  }
  async createCoachRate(data: InsertCoachRate): Promise<CoachRate> {
    const [row] = await db.insert(coachRates).values(data).returning();
    return row;
  }
  async updateCoachRate(id: number, coachUserId: string, data: Partial<InsertCoachRate>): Promise<CoachRate | undefined> {
    const [row] = await db.update(coachRates)
      .set(data)
      .where(and(eq(coachRates.id, id), eq(coachRates.coachUserId, coachUserId)))
      .returning();
    return row;
  }
  async deleteCoachRate(id: number, coachUserId: string): Promise<boolean> {
    const rows = await db.delete(coachRates)
      .where(and(eq(coachRates.id, id), eq(coachRates.coachUserId, coachUserId)))
      .returning({ id: coachRates.id });
    return rows.length > 0;
  }

  async listCoachPromos(coachUserId: string): Promise<CoachPromo[]> {
    return db.select().from(coachPromos)
      .where(eq(coachPromos.coachUserId, coachUserId))
      .orderBy(desc(coachPromos.id));
  }
  async getActiveCoachPromo(coachUserId: string): Promise<CoachPromo | undefined> {
    const now = new Date();
    const all = await db.select().from(coachPromos)
      .where(and(eq(coachPromos.coachUserId, coachUserId), eq(coachPromos.isActive, true)))
      .orderBy(desc(coachPromos.id));
    return all.find((p) => {
      if (p.startsAt && p.startsAt > now) return false;
      if (p.endsAt && p.endsAt < now) return false;
      return true;
    });
  }
  async createCoachPromo(data: InsertCoachPromo): Promise<CoachPromo> {
    const [row] = await db.insert(coachPromos).values(data).returning();
    return row;
  }
  async updateCoachPromo(id: number, coachUserId: string, data: Partial<InsertCoachPromo>): Promise<CoachPromo | undefined> {
    const [row] = await db.update(coachPromos)
      .set(data)
      .where(and(eq(coachPromos.id, id), eq(coachPromos.coachUserId, coachUserId)))
      .returning();
    return row;
  }
  async deleteCoachPromo(id: number, coachUserId: string): Promise<boolean> {
    const rows = await db.delete(coachPromos)
      .where(and(eq(coachPromos.id, id), eq(coachPromos.coachUserId, coachUserId)))
      .returning({ id: coachPromos.id });
    return rows.length > 0;
  }

  async listCoachDiscountCodes(coachUserId: string): Promise<CoachDiscountCode[]> {
    return db.select().from(coachDiscountCodes)
      .where(eq(coachDiscountCodes.coachUserId, coachUserId))
      .orderBy(desc(coachDiscountCodes.id));
  }
  async findCoachDiscountCode(coachUserId: string, code: string): Promise<CoachDiscountCode | undefined> {
    const normalized = code.trim().toUpperCase();
    const [row] = await db.select().from(coachDiscountCodes).where(and(
      eq(coachDiscountCodes.coachUserId, coachUserId),
      eq(coachDiscountCodes.code, normalized),
    ));
    return row;
  }
  async createCoachDiscountCode(data: InsertCoachDiscountCode): Promise<CoachDiscountCode> {
    const [row] = await db.insert(coachDiscountCodes)
      .values({ ...data, code: data.code.trim().toUpperCase() })
      .returning();
    return row;
  }
  async updateCoachDiscountCode(id: number, coachUserId: string, data: Partial<InsertCoachDiscountCode>): Promise<CoachDiscountCode | undefined> {
    const patch: Partial<InsertCoachDiscountCode> = { ...data };
    if (typeof patch.code === "string") patch.code = patch.code.trim().toUpperCase();
    const [row] = await db.update(coachDiscountCodes)
      .set(patch)
      .where(and(eq(coachDiscountCodes.id, id), eq(coachDiscountCodes.coachUserId, coachUserId)))
      .returning();
    return row;
  }
  async deleteCoachDiscountCode(id: number, coachUserId: string): Promise<boolean> {
    const rows = await db.delete(coachDiscountCodes)
      .where(and(eq(coachDiscountCodes.id, id), eq(coachDiscountCodes.coachUserId, coachUserId)))
      .returning({ id: coachDiscountCodes.id });
    return rows.length > 0;
  }
  async incrementDiscountCodeRedemption(id: number): Promise<void> {
    await db.update(coachDiscountCodes)
      .set({ redemptionCount: sql`${coachDiscountCodes.redemptionCount} + 1` })
      .where(eq(coachDiscountCodes.id, id));
  }

  async listCoachAccolades(coachUserId: string): Promise<CoachAccolade[]> {
    return db.select().from(coachAccolades)
      .where(eq(coachAccolades.coachUserId, coachUserId))
      .orderBy(coachAccolades.sortOrder, coachAccolades.id);
  }
  async createCoachAccolade(data: InsertCoachAccolade): Promise<CoachAccolade> {
    const [row] = await db.insert(coachAccolades).values(data).returning();
    return row;
  }
  async updateCoachAccolade(id: number, coachUserId: string, data: Partial<InsertCoachAccolade>): Promise<CoachAccolade | undefined> {
    const [row] = await db.update(coachAccolades)
      .set(data)
      .where(and(eq(coachAccolades.id, id), eq(coachAccolades.coachUserId, coachUserId)))
      .returning();
    return row;
  }
  async deleteCoachAccolade(id: number, coachUserId: string): Promise<boolean> {
    const rows = await db.delete(coachAccolades)
      .where(and(eq(coachAccolades.id, id), eq(coachAccolades.coachUserId, coachUserId)))
      .returning({ id: coachAccolades.id });
    return rows.length > 0;
  }

  async listCoachCertifications(coachUserId: string): Promise<CoachCertification[]> {
    return db.select().from(coachCertifications)
      .where(eq(coachCertifications.coachUserId, coachUserId))
      .orderBy(coachCertifications.sortOrder, coachCertifications.id);
  }
  async createCoachCertification(data: InsertCoachCertification): Promise<CoachCertification> {
    const [row] = await db.insert(coachCertifications).values(data).returning();
    return row;
  }
  async updateCoachCertification(id: number, coachUserId: string, data: Partial<InsertCoachCertification>): Promise<CoachCertification | undefined> {
    const [row] = await db.update(coachCertifications)
      .set(data)
      .where(and(eq(coachCertifications.id, id), eq(coachCertifications.coachUserId, coachUserId)))
      .returning();
    return row;
  }
  async deleteCoachCertification(id: number, coachUserId: string): Promise<boolean> {
    const rows = await db.delete(coachCertifications)
      .where(and(eq(coachCertifications.id, id), eq(coachCertifications.coachUserId, coachUserId)))
      .returning({ id: coachCertifications.id });
    return rows.length > 0;
  }

  async backfillCoachPricing(): Promise<void> {
    // Snapshot all coach profiles. For each one:
    //  - If they have a legacy sessionRateCents and zero rows in coach_rates,
    //    seed a single "Single Session" row.
    //  - For every entry in their legacy certifications text[] that is not
    //    already represented in coach_certifications, create a certification.
    // Idempotent — safe to re-run; the migration marker prevents repeat work
    // anyway, but defensive checks here mean a manual re-run won't duplicate.
    const profiles = await db.select().from(coachProfiles);
    for (const p of profiles) {
      try {
        if (p.sessionRateCents && p.sessionRateCents > 0) {
          const existing = await db.select().from(coachRates)
            .where(eq(coachRates.coachUserId, p.coachUserId))
            .limit(1);
          if (existing.length === 0) {
            await db.insert(coachRates).values({
              coachUserId: p.coachUserId,
              kind: "single",
              title: "Single Session",
              description: "1:1 coaching session",
              priceCents: p.sessionRateCents,
              cadence: "per_session",
              sortOrder: 0,
              isActive: true,
            });
          }
        }
        const legacyCerts = (p.certifications ?? []).filter((c): c is string => typeof c === "string" && c.trim().length > 0);
        if (legacyCerts.length > 0) {
          const existingCerts = await db.select().from(coachCertifications)
            .where(eq(coachCertifications.coachUserId, p.coachUserId));
          const existingTitles = new Set(existingCerts.map((c) => c.title.toLowerCase()));
          for (let i = 0; i < legacyCerts.length; i++) {
            const title = legacyCerts[i].trim();
            if (existingTitles.has(title.toLowerCase())) continue;
            await db.insert(coachCertifications).values({
              coachUserId: p.coachUserId,
              title,
              sortOrder: i,
            });
          }
        }
      } catch (e) {
        // Don't let a single bad row block the whole backfill.
        console.error(`[backfill] coach ${p.coachUserId} failed:`, e instanceof Error ? e.message : e);
      }
    }
  }

  // ============================================================================
  // -------- Audio cue library --------
  async listCueLibraryEntries(contextKeys: string[]): Promise<CueLibraryEntry[]> {
    // Empty array now means "all contexts" so the coach catalog endpoint
    // can support a browse-everything mode without hitting an empty
    // result. The user-facing `/api/cues` endpoint guards against empty
    // contextKeys at the route level (early-returns 200) so this change
    // doesn't affect that flow.
    const q = db.select().from(cueLibraryEntries);
    if (contextKeys.length === 0) return q;
    return q.where(inArray(cueLibraryEntries.contextKey, contextKeys));
  }

  async upsertCueLibraryEntries(entries: InsertCueLibraryEntry[]): Promise<void> {
    if (entries.length === 0) return;
    // ON CONFLICT (contextKey, trigger, sequence) → update text/channel/etc.
    // We re-seed at boot so coach edits via cueOverrides aren't clobbered.
    for (const e of entries) {
      // Cast: drizzle-zod widens $type<>-narrowed columns (channel) to
      // string in the inferred Insert type. Library entries are seeded
      // from a curated source, so the runtime values are always valid.
      await db.insert(cueLibraryEntries).values(e as any)
        .onConflictDoUpdate({
          target: [cueLibraryEntries.contextKey, cueLibraryEntries.trigger, cueLibraryEntries.sequence],
          set: {
            text: e.text,
            channel: e.channel as any,
            enabled: e.enabled ?? true,
            cueKey: e.cueKey ?? null,
            notes: e.notes ?? null,
            updatedAt: sql`now()`,
          },
        });
    }
  }

  async listCueOverridesForUser(userId: string, contextKeys: string[]): Promise<CueOverride[]> {
    if (contextKeys.length === 0) return [];
    return db.select().from(cueOverrides).where(and(
      eq(cueOverrides.ownerType, "user"),
      eq(cueOverrides.ownerUserId, userId),
      inArray(cueOverrides.contextKey, contextKeys),
    ));
  }

  async listCueOverridesForCoach(
    coachUserId: string,
    clientUserId: string | null,
    contextKeys: string[],
  ): Promise<CueOverride[]> {
    // Match coach-authored rows that either target this specific client OR
    // are coach-wide (clientUserId IS NULL). The latter applies to every
    // client unless overridden by a more specific row.
    // Empty `contextKeys` means "all contexts" so the coach catalog
    // endpoint can support a browse-everything mode; the user-facing
    // `/api/cues` route guards against empty contexts upstream.
    const clientFilter = clientUserId
      ? or(
          sql`${cueOverrides.clientUserId} IS NULL`,
          eq(cueOverrides.clientUserId, clientUserId),
        )
      : sql`${cueOverrides.clientUserId} IS NULL`;
    const baseConds = [
      eq(cueOverrides.ownerType, "coach"),
      eq(cueOverrides.ownerUserId, coachUserId),
      clientFilter,
    ];
    if (contextKeys.length > 0) {
      baseConds.splice(2, 0, inArray(cueOverrides.contextKey, contextKeys));
    }
    return db.select().from(cueOverrides).where(and(...baseConds));
  }

  async upsertCueOverride(data: InsertCueOverride): Promise<CueOverride> {
    // Manual select-then-update-or-insert. We can't rely on Drizzle's
    // `onConflictDoUpdate` here because the unique constraint we want is
    // partial (split across two indexes for IS NULL vs IS NOT NULL on
    // `client_user_id`) and pg's ON CONFLICT can only target a single
    // index. Wrap in a transaction so concurrent writers either see the
    // existing row or insert exactly once.
    const sequence = data.sequence ?? 0;
    return db.transaction(async (tx) => {
      const existing = await tx.select().from(cueOverrides).where(and(
        eq(cueOverrides.ownerType, data.ownerType as any),
        eq(cueOverrides.ownerUserId, data.ownerUserId),
        data.clientUserId == null
          ? isNull(cueOverrides.clientUserId)
          : eq(cueOverrides.clientUserId, data.clientUserId),
        eq(cueOverrides.contextKey, data.contextKey),
        eq(cueOverrides.trigger, data.trigger),
        eq(cueOverrides.sequence, sequence),
      )).limit(1);
      if (existing[0]) {
        const [row] = await tx.update(cueOverrides).set({
          text: data.text ?? null,
          channel: (data.channel ?? null) as any,
          enabled: data.enabled ?? true,
          parentEntryId: data.parentEntryId ?? null,
          cueKey: data.cueKey ?? null,
          updatedAt: sql`now()`,
        }).where(eq(cueOverrides.id, existing[0].id)).returning();
        return row;
      }
      const [row] = await tx.insert(cueOverrides).values({
        ...data,
        sequence,
      } as any).returning();
      return row;
    });
  }

  async deleteCueOverride(id: number, ownerUserId: string): Promise<boolean> {
    const res = await db.delete(cueOverrides).where(and(
      eq(cueOverrides.id, id),
      eq(cueOverrides.ownerUserId, ownerUserId),
    )).returning({ id: cueOverrides.id });
    return res.length > 0;
  }

  async getCueVoicePrefs(userId: string): Promise<CueVoicePrefs> {
    const [existing] = await db.select().from(cueVoicePrefs)
      .where(eq(cueVoicePrefs.userId, userId)).limit(1);
    if (existing) return existing;
    const [created] = await db.insert(cueVoicePrefs).values({ userId }).returning();
    return created;
  }

  async upsertCueVoicePrefs(userId: string, data: Partial<InsertCueVoicePrefs>): Promise<CueVoicePrefs> {
    // Ensure a row exists, then patch the supplied fields.
    await this.getCueVoicePrefs(userId);
    const [row] = await db.update(cueVoicePrefs)
      .set({ ...data, userId, updatedAt: sql`now()` })
      .where(eq(cueVoicePrefs.userId, userId))
      .returning();
    return row;
  }

  // ── Task #402 — Pain reports & alternatives ────────────────────────────
  async createPainReport(
    data: InsertPainReport & { outcome: PainOutcome; modificationsApplied: PainModificationPlan },
  ): Promise<PainReport> {
    // Build the typed insert record explicitly so we never lean on a cast.
    // `InsertPainReport` omits the engine-computed fields; we add them here.
    const insertRow: typeof painReports.$inferInsert = {
      userId:               data.userId,
      location:             data.location,
      severity:             data.severity,
      painType:             data.painType ?? null,
      aggravators:          data.aggravators ?? [],
      onset:                data.onset ?? null,
      notes:                data.notes ?? null,
      outcome:              data.outcome,
      modificationsApplied: data.modificationsApplied,
    };
    const [row] = await db.insert(painReports).values(insertRow).returning();
    return row;
  }

  // Drop any exercise_swaps that were inserted by the pain-triage engine
  // whose linked pain_report has been resolved or whose windowDays have
  // elapsed. Reasons are tagged "pain_<outcome>_report_<id>" by
  // applyPainModificationsToActiveSession so we can match + look up the
  // source report. Called eagerly from the active-modifications endpoint
  // and any time a new report is filed so swaps never outlive their
  // window. Returns the number of swaps removed.
  async cleanupExpiredPainSwaps(userId: string): Promise<number> {
    const candidates = await db.select().from(exerciseSwaps).where(and(
      eq(exerciseSwaps.userId, userId),
      like(exerciseSwaps.reason, "pain_%_report_%"),
    ));
    let deleted = 0;
    const now = Date.now();
    for (const swap of candidates) {
      const m = swap.reason?.match(/_report_(\d+)$/);
      if (!m) continue;
      const report = await this.getPainReport(Number(m[1]));
      if (!report) {
        // Source report gone — orphan swap, drop it.
        await db.delete(exerciseSwaps).where(eq(exerciseSwaps.id, swap.id));
        deleted++;
        continue;
      }
      const windowMs = (report.modificationsApplied.windowDays ?? 7) * 86400000;
      const created = report.createdAt ? new Date(report.createdAt).getTime() : now;
      const expired = !!report.resolvedAt || (created + windowMs <= now);
      if (expired) {
        await db.delete(exerciseSwaps).where(eq(exerciseSwaps.id, swap.id));
        deleted++;
      }
    }
    return deleted;
  }

  // Aggregated, actionable view of every active pain report. The active
  // workout screen consumes this to (a) show a banner on affected exercises,
  // (b) auto-reduce target load on `reduceLoadMuscleGroups`, and (c) hide
  // any session entirely when an outcome of `rest` is in flight.
  async getActivePainModifications(userId: string): Promise<{
    avoidMuscleGroups:      string[];
    reduceLoadMuscleGroups: string[];
    loadReductionPct:       number;
    hasActiveRest:          boolean;
    requiresProfessional:   boolean;
    sources: Array<{ id: number; outcome: PainOutcome; location: string; severity: number; createdAt: Date | null; windowDays: number }>;
  }> {
    // Sweep first so the aggregation reflects the post-window state.
    await this.cleanupExpiredPainSwaps(userId);
    const active = await this.getActivePainReports(userId);
    const avoid = new Set<string>();
    const reduce = new Set<string>();
    let cut = 0;
    let hasActiveRest = false;
    let requiresProfessional = false;
    for (const r of active) {
      const p = r.modificationsApplied;
      p.avoidMuscleGroups.forEach(m => avoid.add(m));
      p.reduceLoadMuscleGroups.forEach(m => reduce.add(m));
      if (p.loadReductionPct > cut) cut = p.loadReductionPct;
      if (r.outcome === "rest") hasActiveRest = true;
      if (r.outcome === "see_professional") requiresProfessional = true;
    }
    return {
      avoidMuscleGroups: Array.from(avoid),
      reduceLoadMuscleGroups: Array.from(reduce),
      loadReductionPct: cut,
      hasActiveRest,
      requiresProfessional,
      sources: active.map(r => ({
        id: r.id, outcome: r.outcome, location: r.location, severity: r.severity,
        createdAt: r.createdAt, windowDays: r.modificationsApplied.windowDays,
      })),
    };
  }

  async getPainReports(userId: string, limit: number = 50): Promise<PainReport[]> {
    return db.select().from(painReports)
      .where(eq(painReports.userId, userId))
      .orderBy(desc(painReports.createdAt))
      .limit(limit);
  }

  async getPainReport(id: number): Promise<PainReport | undefined> {
    const [row] = await db.select().from(painReports).where(eq(painReports.id, id)).limit(1);
    return row;
  }

  async getRecentPainReports(userId: string, sinceDate: Date): Promise<PainReport[]> {
    return db.select().from(painReports)
      .where(and(eq(painReports.userId, userId), gte(painReports.createdAt, sinceDate)))
      .orderBy(desc(painReports.createdAt));
  }

  async getActivePainReports(userId: string): Promise<PainReport[]> {
    // A report is "active" while: not resolved AND createdAt + windowDays > now.
    // We over-fetch the unresolved set and filter in JS so the windowDays
    // (carried inside `modificationsApplied`) doesn't need to be denormalised.
    const rows = await db.select().from(painReports)
      .where(and(eq(painReports.userId, userId), isNull(painReports.resolvedAt)))
      .orderBy(desc(painReports.createdAt));
    const now = Date.now();
    return rows.filter(r => {
      const created = r.createdAt ? new Date(r.createdAt).getTime() : 0;
      const windowMs = (r.modificationsApplied?.windowDays ?? 7) * 24 * 60 * 60 * 1000;
      return created + windowMs > now;
    });
  }

  async resolvePainReport(id: number): Promise<PainReport | undefined> {
    const [row] = await db.update(painReports)
      .set({ resolvedAt: sql`now()` })
      .where(eq(painReports.id, id))
      .returning();
    return row;
  }

  async getExerciseAlternatives(exerciseId: number): Promise<ExerciseAlternative[]> {
    return db.select().from(exerciseAlternatives)
      .where(eq(exerciseAlternatives.exerciseId, exerciseId));
  }

  async createExerciseAlternative(data: InsertExerciseAlternative): Promise<ExerciseAlternative> {
    const [row] = await db.insert(exerciseAlternatives).values(data).returning();
    return row;
  }

  async getTtsCache(hash: string): Promise<TtsAudioCache | undefined> {
    const [row] = await db.select().from(ttsAudioCache)
      .where(eq(ttsAudioCache.hash, hash)).limit(1);
    return row;
  }

  // ─── Task #419 — Commitment Contract Staking ──────────────────────────
  async getActiveCommitmentContract(userId: string): Promise<CommitmentContract | undefined> {
    const [row] = await db.select().from(commitmentContracts)
      .where(and(
        eq(commitmentContracts.userId, userId),
        inArray(commitmentContracts.status, ["pending_payment", "active"]),
      ))
      .orderBy(desc(commitmentContracts.createdAt))
      .limit(1);
    return row;
  }

  async getCommitmentContract(id: number): Promise<CommitmentContract | undefined> {
    const [row] = await db.select().from(commitmentContracts).where(eq(commitmentContracts.id, id)).limit(1);
    return row;
  }

  async getCommitmentContractByCheckoutSession(sessionId: string): Promise<CommitmentContract | undefined> {
    const [row] = await db.select().from(commitmentContracts)
      .where(eq(commitmentContracts.stripeCheckoutSessionId, sessionId))
      .limit(1);
    return row;
  }

  async getCommitmentContractsForUser(userId: string): Promise<CommitmentContract[]> {
    return db.select().from(commitmentContracts)
      .where(eq(commitmentContracts.userId, userId))
      .orderBy(desc(commitmentContracts.createdAt));
  }

  async getCommitmentContractsForCoach(coachUserId: string): Promise<CommitmentContract[]> {
    return db.select().from(commitmentContracts)
      .where(eq(commitmentContracts.coachUserId, coachUserId))
      .orderBy(desc(commitmentContracts.createdAt));
  }

  async getCommitmentContractsDueForSettlement(now: Date): Promise<CommitmentContract[]> {
    const today = now.toISOString().slice(0, 10);
    return db.select().from(commitmentContracts)
      .where(and(
        eq(commitmentContracts.status, "active"),
        lte(commitmentContracts.endDate, today),
      ));
  }

  async createCommitmentContract(data: InsertCommitmentContract & { status?: string }): Promise<CommitmentContract> {
    const [row] = await db.insert(commitmentContracts).values(data).returning();
    return row;
  }

  async updateCommitmentContract(id: number, data: Partial<CommitmentContract>): Promise<CommitmentContract> {
    const [row] = await db.update(commitmentContracts).set(data).where(eq(commitmentContracts.id, id)).returning();
    return row;
  }

  async transitionCommitmentContractStatus(
    id: number,
    expectedStatus: string,
    data: Partial<CommitmentContract>,
  ): Promise<CommitmentContract | undefined> {
    const [row] = await db.update(commitmentContracts)
      .set(data)
      .where(and(eq(commitmentContracts.id, id), eq(commitmentContracts.status, expectedStatus)))
      .returning();
    return row;
  }

  async getCommitmentContractSettlements(contractId: number): Promise<CommitmentContractSettlement[]> {
    return db.select().from(commitmentContractSettlements)
      .where(eq(commitmentContractSettlements.contractId, contractId))
      .orderBy(desc(commitmentContractSettlements.createdAt));
  }

  async createCommitmentContractSettlement(data: InsertCommitmentContractSettlement): Promise<CommitmentContractSettlement | null> {
    // Idempotency: terminal kinds (refund / forfeit_*) collide on the
    // partial unique index; onConflictDoNothing returns no row so the
    // scheduler can detect and skip duplicate settlement attempts.
    const rows = await db.insert(commitmentContractSettlements).values(data)
      .onConflictDoNothing()
      .returning();
    return rows[0] ?? null;
  }

  async putTtsCache(data: InsertTtsAudioCache): Promise<TtsAudioCache> {
    const [row] = await db.insert(ttsAudioCache).values(data)
      .onConflictDoUpdate({
        target: ttsAudioCache.hash,
        set: { lastServedAt: sql`now()` },
      })
      .returning();
    return row;
  }

  async touchTtsCache(hash: string): Promise<void> {
    await db.update(ttsAudioCache)
      .set({ lastServedAt: sql`now()` })
      .where(eq(ttsAudioCache.hash, hash));
  }

  // ── AI Coaching Memory ────────────────────────────────────────────────────
  async getCoachingMemory(userId: string): Promise<CoachingMemory[]> {
    return db.select().from(coachingMemory).where(eq(coachingMemory.userId, userId));
  }
  async upsertCoachingMemory(userId: string, key: string, value: string): Promise<CoachingMemory> {
    const [row] = await db.insert(coachingMemory)
      .values({ userId, key, value })
      .onConflictDoUpdate({ target: [coachingMemory.userId, coachingMemory.key], set: { value, updatedAt: sql`now()` } })
      .returning();
    return row;
  }
  async deleteCoachingMemoryKey(userId: string, key: string): Promise<void> {
    await db.delete(coachingMemory).where(and(eq(coachingMemory.userId, userId), eq(coachingMemory.key, key)));
  }

  // ── Achievement / Badge System ────────────────────────────────────────────
  async getUserAchievements(userId: string): Promise<UserAchievement[]> {
    return db.select().from(userAchievements).where(eq(userAchievements.userId, userId)).orderBy(desc(userAchievements.earnedAt));
  }
  async grantAchievement(data: InsertUserAchievement): Promise<UserAchievement> {
    const [row] = await db.insert(userAchievements).values(data).onConflictDoNothing().returning();
    return row;
  }
  async hasAchievement(userId: string, achievementKey: string): Promise<boolean> {
    const [row] = await db.select({ id: userAchievements.id }).from(userAchievements)
      .where(and(eq(userAchievements.userId, userId), eq(userAchievements.achievementKey, achievementKey)));
    return !!row;
  }

  // ── Mental Performance Journal ────────────────────────────────────────────
  async createMentalPerformanceLog(data: InsertMentalPerformanceLog): Promise<MentalPerformanceLog> {
    const [row] = await db.insert(mentalPerformanceLogs).values(data).returning();
    return row;
  }
  async getMentalPerformanceLogs(userId: string, limit = 30): Promise<MentalPerformanceLog[]> {
    return db.select().from(mentalPerformanceLogs).where(eq(mentalPerformanceLogs.userId, userId))
      .orderBy(desc(mentalPerformanceLogs.logDate)).limit(limit);
  }
  async getLatestMentalPerformanceLog(userId: string): Promise<MentalPerformanceLog | undefined> {
    const [row] = await db.select().from(mentalPerformanceLogs).where(eq(mentalPerformanceLogs.userId, userId))
      .orderBy(desc(mentalPerformanceLogs.logDate)).limit(1);
    return row;
  }

  // ── Competition Goals ─────────────────────────────────────────────────────
  async getCompetitionGoals(userId: string): Promise<CompetitionGoal[]> {
    return db.select().from(competitionGoals).where(eq(competitionGoals.userId, userId)).orderBy(desc(competitionGoals.competitionDate));
  }
  async getCompetitionGoal(id: number, userId: string): Promise<CompetitionGoal | undefined> {
    const [row] = await db.select().from(competitionGoals).where(and(eq(competitionGoals.id, id), eq(competitionGoals.userId, userId)));
    return row;
  }
  async createCompetitionGoal(data: InsertCompetitionGoal): Promise<CompetitionGoal> {
    const [row] = await db.insert(competitionGoals).values(data).returning();
    return row;
  }
  async updateCompetitionGoal(id: number, userId: string, data: Partial<CompetitionGoal>): Promise<CompetitionGoal | undefined> {
    const [row] = await db.update(competitionGoals).set({ ...data, updatedAt: new Date() })
      .where(and(eq(competitionGoals.id, id), eq(competitionGoals.userId, userId))).returning();
    return row;
  }
  async deleteCompetitionGoal(id: number, userId: string): Promise<boolean> {
    const res = await db.delete(competitionGoals).where(and(eq(competitionGoals.id, id), eq(competitionGoals.userId, userId)));
    return (res.rowCount ?? 0) > 0;
  }

  // ── Progress Share Tokens ─────────────────────────────────────────────────
  async getProgressShareTokens(userId: string): Promise<ProgressShareToken[]> {
    return db.select().from(progressShareTokens).where(eq(progressShareTokens.userId, userId)).orderBy(desc(progressShareTokens.createdAt));
  }
  async getProgressShareToken(token: string): Promise<ProgressShareToken | undefined> {
    const [row] = await db.select().from(progressShareTokens).where(eq(progressShareTokens.token, token));
    return row;
  }
  async createProgressShareToken(data: InsertProgressShareToken & { token: string }): Promise<ProgressShareToken> {
    const [row] = await db.insert(progressShareTokens).values(data).returning();
    return row;
  }
  async incrementProgressShareViewCount(token: string): Promise<void> {
    await db.update(progressShareTokens).set({ viewCount: sql`${progressShareTokens.viewCount} + 1` }).where(eq(progressShareTokens.token, token));
  }
  async deleteProgressShareToken(id: number, userId: string): Promise<boolean> {
    const res = await db.delete(progressShareTokens).where(and(eq(progressShareTokens.id, id), eq(progressShareTokens.userId, userId)));
    return (res.rowCount ?? 0) > 0;
  }

  // ── Coach Groups ──────────────────────────────────────────────────────────
  async getCoachGroups(coachUserId: string): Promise<CoachGroup[]> {
    return db.select().from(coachGroups).where(eq(coachGroups.coachUserId, coachUserId)).orderBy(asc(coachGroups.name));
  }
  async getCoachGroup(id: number, coachUserId: string): Promise<CoachGroup | undefined> {
    const [row] = await db.select().from(coachGroups).where(and(eq(coachGroups.id, id), eq(coachGroups.coachUserId, coachUserId)));
    return row;
  }
  async createCoachGroup(data: InsertCoachGroup): Promise<CoachGroup> {
    const [row] = await db.insert(coachGroups).values(data).returning();
    return row;
  }
  async updateCoachGroup(id: number, coachUserId: string, data: Partial<CoachGroup>): Promise<CoachGroup | undefined> {
    const [row] = await db.update(coachGroups).set(data).where(and(eq(coachGroups.id, id), eq(coachGroups.coachUserId, coachUserId))).returning();
    return row;
  }
  async deleteCoachGroup(id: number, coachUserId: string): Promise<boolean> {
    const res = await db.delete(coachGroups).where(and(eq(coachGroups.id, id), eq(coachGroups.coachUserId, coachUserId)));
    return (res.rowCount ?? 0) > 0;
  }
  async getCoachGroupMembers(groupId: number): Promise<CoachGroupMember[]> {
    return db.select().from(coachGroupMembers).where(eq(coachGroupMembers.groupId, groupId));
  }
  async addCoachGroupMember(data: InsertCoachGroupMember): Promise<CoachGroupMember> {
    const [row] = await db.insert(coachGroupMembers).values(data).onConflictDoNothing().returning();
    return row;
  }
  async removeCoachGroupMember(groupId: number, clientUserId: string): Promise<boolean> {
    const res = await db.delete(coachGroupMembers).where(and(eq(coachGroupMembers.groupId, groupId), eq(coachGroupMembers.clientUserId, clientUserId)));
    return (res.rowCount ?? 0) > 0;
  }

  // ── Video Review Comments ─────────────────────────────────────────────────
  async getVideoReviewComments(auditId: number): Promise<VideoReviewComment[]> {
    return db.select().from(videoReviewComments).where(eq(videoReviewComments.auditId, auditId)).orderBy(asc(videoReviewComments.timestampSec));
  }
  async createVideoReviewComment(data: InsertVideoReviewComment): Promise<VideoReviewComment> {
    const [row] = await db.insert(videoReviewComments).values(data).returning();
    return row;
  }
  async deleteVideoReviewComment(id: number, coachUserId: string): Promise<boolean> {
    const res = await db.delete(videoReviewComments).where(and(eq(videoReviewComments.id, id), eq(videoReviewComments.coachUserId, coachUserId)));
    return (res.rowCount ?? 0) > 0;
  }

  // ── Pelvic Floor Logs ─────────────────────────────────────────────────────
  async getPelvicFloorLogs(userId: string, limit = 30): Promise<PelvicFloorLog[]> {
    return db.select().from(pelvicFloorLogs).where(eq(pelvicFloorLogs.userId, userId)).orderBy(desc(pelvicFloorLogs.logDate)).limit(limit);
  }
  async getLatestPelvicFloorLog(userId: string): Promise<PelvicFloorLog | undefined> {
    const [row] = await db.select().from(pelvicFloorLogs).where(eq(pelvicFloorLogs.userId, userId)).orderBy(desc(pelvicFloorLogs.logDate)).limit(1);
    return row;
  }
  async createPelvicFloorLog(data: InsertPelvicFloorLog): Promise<PelvicFloorLog> {
    const [row] = await db.insert(pelvicFloorLogs).values(data).returning();
    return row;
  }

  // ── VBT Bulk Fetches ──────────────────────────────────────────────────────
  async getAllVelocitySamplesForUser(userId: string, limit = 500): Promise<VelocitySample[]> {
    return db.select().from(velocitySamples).where(eq(velocitySamples.userId, userId))
      .orderBy(desc(velocitySamples.recordedAt)).limit(limit);
  }
  async getAllLoadVelocityProfilesForUser(userId: string): Promise<LoadVelocityProfile[]> {
    return db.select().from(loadVelocityProfiles).where(eq(loadVelocityProfiles.userId, userId));
  }

  // ── WADA Supplement Risk Checks ───────────────────────────────────────────
  async getSupplementWadaChecks(userId: string): Promise<SupplementWadaCheck[]> {
    return db.select().from(supplementWadaChecks).where(eq(supplementWadaChecks.userId, userId));
  }
  async upsertSupplementWadaCheck(data: InsertSupplementWadaCheck): Promise<SupplementWadaCheck> {
    const [row] = await db.insert(supplementWadaChecks).values(data)
      .onConflictDoUpdate({ target: [supplementWadaChecks.userId, supplementWadaChecks.supplementName], set: { riskLevel: data.riskLevel, notes: data.notes, checkedAt: sql`now()` } })
      .returning();
    return row;
  }
}
export const storage = new DatabaseStorage();
