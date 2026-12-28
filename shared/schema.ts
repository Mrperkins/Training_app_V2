/**
 * shared/schema.ts
 *
 * Drizzle schema — single source of truth for all database tables, enums, and inferred insert/select types. Every server + shared module imports from here.
 */

import { sql, relations } from "drizzle-orm";
import { primaryKey, pgTable, text, varchar, integer, real, serial, jsonb, boolean, timestamp, unique, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export * from "./models/auth";
export const exercises = pgTable("exercises", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  muscleGroup: text("muscle_group").notNull(),
  equipment: text("equipment").notNull(),
  description: text("description"),
  instructions: text("instructions"),
  videoUrl: text("video_url"),
  notes: text("notes"),
  alternatives: text("alternatives").array(),
  gifUrl: text("gif_url"),
  // Set on a move an athlete or coach brought in with an imported or AI-built
  // program: only that account sees it in the library. Null = shared library.
  ownerUserId: text("owner_user_id"),
  // Curated, clinician-reviewed pathway flags (PathwayKey[] from
  // shared/pathways.ts). Treated as a sentinel three-state column:
  //   • null               → not yet reviewed; UI falls back to the
  //                          keyword-scan heuristic.
  //   • []                 → reviewed; explicitly safe for every pathway
  //                          (overrides any false-positive keyword match).
  //   • ["postpartum",…]   → reviewed; raise a caution chip / banner only
  //                          for the listed pathways.
  contraindicatedFor: text("contraindicated_for").array(),
  // Task #413 — Biomechanical metadata used by the equipment-aware swap
  // engine. All optional; the engine falls back to muscleGroup heuristics
  // when null. Backfill in routes.ts boot derives these from name +
  // muscleGroup + equipment for the seed catalog.
  primaryMover: text("primary_mover"),                        // canonical lowercase token (e.g. "pectoralis_major")
  secondaryMovers: text("secondary_movers").array(),          // supporting muscles
  plane: text("plane"),                                       // sagittal | frontal | transverse | multi
  forceCurve: text("force_curve"),                            // ascending | descending | bell | linear
  jointActions: text("joint_actions").array(),                // e.g. ["shoulder_flexion", "elbow_extension"]
  unilateral: boolean("unilateral"),                          // true for split-stance / single-arm patterns
  requiredEquipment: text("required_equipment").array(),      // canonical equipment tokens needed to perform
  // Task #437 — Stable foreign key into the wger.de exercise catalog.
  // Set once via the matcher in server/wger.ts; subsequent media
  // lookups fetch by wger id (O(1)) instead of name search. Nullable
  // because not every row has a confident wger match.
  wgerExerciseId: integer("wger_exercise_id"),
}, (t) => [
  // Task #437 — Mirrors the runtime DDL in server/routes.ts boot
  // migration exactly: a partial unique index that only enforces
  // uniqueness on non-null wger ids. Schema is the single source of
  // truth.
  uniqueIndex("exercises_wger_exercise_id_unique")
    .on(t.wgerExerciseId)
    .where(sql`${t.wgerExerciseId} IS NOT NULL`),
]);
export const programs = pgTable("programs", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  daysPerWeek: integer("days_per_week").notNull(),
  totalWeeks: integer("total_weeks").notNull(),
  type: text("type").notNull(),
  // Pathway tag for sorting on the athlete program library. Stores a
  // PathwayKey value (see shared/pathways.ts). Nullable — null means
  // "general purpose / no pathway tag" and the row sorts after matched
  // rows. Backfilled in server/seed.ts for every seeded program type so
  // the catalog is meaningfully tagged out of the box.
  pathway: text("pathway"),
  // Who may see the program (2026-12-23). "library" = the shared catalog
  // (seeded templates, creator channels); "private" = an athlete's or coach's
  // own program, readable only through `shared/program-access.ts`. New rows
  // are private unless the writer says otherwise, so a route that forgets to
  // set it never publishes someone's program.
  visibility: text("visibility").notNull().default("private"),
  // The account that built it (AI builder, custom builder, import). Null on
  // library rows and on legacy private rows whose author can't be told.
  ownerUserId: text("owner_user_id"),
}, (t) => [
  index("programs_owner_user_idx").on(t.ownerUserId),
]);
export const programWorkouts = pgTable("program_workouts", {
  id: serial("id").primaryKey(),
  programId: integer("program_id").notNull().references(() => programs.id),
  weekNumber: integer("week_number").notNull(),
  dayNumber: integer("day_number").notNull(),
  dayLabel: text("day_label").notNull(),
});
export const programExercises = pgTable("program_exercises", {
  id: serial("id").primaryKey(),
  programWorkoutId: integer("program_workout_id").notNull().references(() => programWorkouts.id),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  orderIndex: integer("order_index").notNull(),
  sets: integer("sets").notNull(),
  reps: text("reps").notNull(),
  rpe: real("rpe"),
  restTime: text("rest_time"),
  notes: text("notes"),
  supersetGroup: integer("superset_group"),
  // Task #267 — Per-exercise opt-in autoregulation mode (Coach choice).
  //   • null / "rpe"  → existing RPE + double-progression engine (default).
  //   • "apre-3"      → APRE 3RM strength protocol.
  //   • "apre-6"      → APRE 6RM strength/hypertrophy hybrid.
  //   • "apre-10"     → APRE 10RM hypertrophy protocol.
  //   • "vbt"         → Velocity-Based Training: per-rep mean concentric
  //                      velocity is captured, an LVP is fit, and a rolling
  //                      baseline-vs-current drop check fires "junk volume"
  //                      flags during the session.
  // Recommendations from APRE/VBT still flow through the coach approvals
  // queue exactly like RPE suggestions; nothing auto-applies to next week.
  progressionMode: text("progression_mode"),
  // Minimum Velocity Threshold (m/s) for VBT — the bar speed at a true 1RM
  // for this lift. Used as the x-intercept extrapolation when computing
  // e1RM from the LVP. Coach-entered; defaults vary by lift (≈0.15 squat,
  // ≈0.17 bench, ≈0.10 deadlift) — the engine falls back to 0.15 m/s when
  // null so VBT works out of the box.
  vbtMvtMps: real("vbt_mvt_mps"),
  // Optional baseline mean concentric velocity at the prescribed working
  // load. When set, the per-rep velocity-drop check compares against this
  // value; when null, the engine uses the rolling 7-day mean from the
  // velocity_samples table.
  vbtTargetVelocityMps: real("vbt_target_velocity_mps"),
});
export const userPrograms = pgTable("user_programs", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  programId: integer("program_id").notNull().references(() => programs.id),
  startedAt: timestamp("started_at").defaultNow(),
  currentWeek: integer("current_week").notNull().default(1),
  currentDay: integer("current_day").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
  // Task #299 — Dynamic state-machine substrate. Sub-programs are string keys
  // registered in code (server/state-machine/registry.ts), not their own DB
  // rows, so a pathway can plug in or rename its sub-program graph without a
  // schema change. The active key plus its start timestamp + trigger reason
  // gives the athlete and coach an audit trail without us having to query
  // sub_program_transitions on every render. Coach overrides take precedence
  // over the engine's automatic decisions: when coachOverrideSubProgramKey is
  // set, the engine pins the active key to it; when coachBlockedTransitions
  // is true, the engine refuses to move the athlete out of the active key
  // even if a trigger fires (the firing is still recorded in the transition
  // log with applied=false and a blockedReason).
  activeSubProgramKey: text("active_sub_program_key"),
  subProgramStartedAt: timestamp("sub_program_started_at"),
  subProgramTrigger: text("sub_program_trigger"),
  coachOverrideSubProgramKey: text("coach_override_sub_program_key"),
  coachBlockedTransitions: boolean("coach_blocked_transitions").notNull().default(false),
});
export const workoutLogs = pgTable("workout_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  userProgramId: integer("user_program_id").references(() => userPrograms.id),
  programWorkoutId: integer("program_workout_id").references(() => programWorkouts.id),
  completedAt: timestamp("completed_at").defaultNow(),
  duration: integer("duration"),
  notes: text("notes"),
  adaptedSessionType: text("adapted_session_type"),
  adaptationReason: text("adaptation_reason"),
  rating: text("rating"),
  ratingTags: text("rating_tags").array(),
  ratingNote: text("rating_note"),
  aiInsight: text("ai_insight"),
  sessionType: text("session_type").notNull().default("standard"),
  ratingScore: integer("rating_score"),
  ratingFeedbackText: text("rating_feedback_text"),
  endedEarly: boolean("ended_early").default(false),
  exercisesCompleted: integer("exercises_completed"),
  exercisesTotal: integer("exercises_total"),
  // Per-item completion state for the warm-up and cool-down checklists
  // (string[] of completed item labels). Stored as JSON so the checklist
  // can grow/shrink in code without schema churn. NULL means "no record",
  // distinct from [] which means "opened but checked nothing".
  warmupChecked: jsonb("warmup_checked"),
  cooldownChecked: jsonb("cooldown_checked"),
  // Task #357 — Pause-and-resume support. `startedAt` is the authoritative
  // session-start timestamp surfaced to the workout page so the elapsed
  // timer survives navigation. `isFinished` flips true when the athlete
  // taps Finish (or End early); the in-progress endpoint returns the
  // most recent log with isFinished=false so dashboards can surface a
  // Resume CTA. We keep `completedAt` semantics unchanged (defaults to
  // creation NOW()) for backward compat with existing analytics.
  startedAt: timestamp("started_at").defaultNow(),
  isFinished: boolean("is_finished").default(false),
  currentExerciseIndex: integer("current_exercise_index").default(0),
  // Set when the athlete discards an unfinished workout ("Discard and start
  // today's"). A discarded log is closed (isFinished = true, so it is no
  // longer in progress) but it is not history: progression, Last Session,
  // streaks, PRs, coach alerts and stats all skip it. The row and its sets
  // are kept (data export, and so a discard can be undone), not deleted.
  discardedAt: timestamp("discarded_at"),
});
export const setLogs = pgTable("set_logs", {
  id: serial("id").primaryKey(),
  workoutLogId: integer("workout_log_id").notNull().references(() => workoutLogs.id),
  programExerciseId: integer("program_exercise_id").notNull().references(() => programExercises.id),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  setNumber: integer("set_number").notNull(),
  weight: real("weight"),
  reps: integer("reps"),
  rpe: real("rpe"),
  completed: boolean("completed").notNull().default(false),
  // Most restrictive load cap in effect when the set was logged (readiness,
  // pain, rehab or forced deload; see shared/load-cap.ts). Set by the server,
  // never the client. NULL = uncapped or logged before caps were recorded.
  // Progression skips capped sessions so a lighter day never becomes the
  // athlete's new normal.
  loadCapPct: real("load_cap_pct"),
});
export const bodyComposition = pgTable("body_composition", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  recordedAt: timestamp("recorded_at").defaultNow(),
  weight: real("weight"),
  bodyFatPercent: real("body_fat_percent"),
  skinfoldChest: real("skinfold_chest"),
  skinfoldAbdomen: real("skinfold_abdomen"),
  skinfoldThigh: real("skinfold_thigh"),
  skinfoldTricep: real("skinfold_tricep"),
  skinfoldSubscapular: real("skinfold_subscapular"),
  skinfoldSuprailiac: real("skinfold_suprailiac"),
  skinfoldMidaxillary: real("skinfold_midaxillary"),
  waistInches: real("waist_inches"),
  chestInches: real("chest_inches"),
  hipInches: real("hip_inches"),
  shirtSize: text("shirt_size"),
  pantSize: text("pant_size"),
  mood: integer("mood"),
  energy: integer("energy"),
  notes: text("notes"),
  // Task #344 — DEXA-derived body composition fields. Optional; populated
  // when the body comp entry was created from an uploaded lab report.
  fatMassLb: real("fat_mass_lb"),
  leanMassLb: real("lean_mass_lb"),
  visceralFatRating: real("visceral_fat_rating"),
  boneDensityGCm2: real("bone_density_g_cm2"),
  // Task #415 — DEXA T-score (vs young-adult) and Z-score (vs age-
  // matched). T ≤ -2.5 is the osteoporosis cutoff; Z ≤ -2.0 flags
  // unexpected loss for age. Both stored alongside the raw g/cm².
  bmdTScore: real("bmd_t_score"),
  bmdZScore: real("bmd_z_score"),
  // Task #454 — Blood pressure (mmHg) captured by smart cuffs that write
  // through Withings (or any future BP-capable provider). Optional;
  // populated alongside weight on a body-comp row when the provider
  // reports a BP measurement for the same day.
  systolicBp: integer("systolic_bp"),
  diastolicBp: integer("diastolic_bp"),
  source: text("source"),
});
export const dailyCheckIns = pgTable("daily_check_ins", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  recordedAt: timestamp("recorded_at").defaultNow(),
  sleepHours: real("sleep_hours"),
  stressLevel: integer("stress_level"),
  sorenessLevel: integer("soreness_level"),
  restingHR: integer("resting_hr"),
  mood: integer("mood"),
  energy: integer("energy"),
  notes: text("notes"),
  painLocation: text("pain_location"),
  adaptedSessionType: text("adapted_session_type"),
  adaptationReason: text("adaptation_reason"),
  // Task #414 — Shift-work / Circadian disruption signals captured per-day.
  onShift: boolean("on_shift"),
  shiftSleepStart: timestamp("shift_sleep_start"),
  shiftSleepEnd: timestamp("shift_sleep_end"),
  shiftSleepQuality: integer("shift_sleep_quality"), // 1–5
  crossedTimezones: boolean("crossed_timezones"),
  circadianSeverity: text("circadian_severity"), // none | mild | severe
});
export const cardioProfiles = pgTable("cardio_profiles", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  equipment: text("equipment").array().notNull(),
  preferredModality: text("preferred_modality"),
  hrMax: integer("hr_max"),
  hrRest: integer("hr_rest"),
  currentVo2: real("current_vo2"),
  goalVo2: real("goal_vo2"),
  daysPerWeek: integer("days_per_week").notNull().default(3),
  age: integer("age"),
  sex: text("sex"),
  weightLb: real("weight_lb"),
});
export const vo2TestResults = pgTable("vo2_test_results", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  testId: text("test_id").notNull(),
  testName: text("test_name").notNull(),
  estimatedVo2: real("estimated_vo2"),
  inputs: jsonb("inputs").notNull(),
  recordedAt: timestamp("recorded_at").defaultNow(),
  notes: text("notes"),
  // Task #344 — Lab-based VO2 max + ventilatory thresholds. `source` is
  // "measured" when populated from a lab report, "field_test" otherwise
  // (the legacy field-test rows leave it null).
  source: text("source"),
  vt1Hr: integer("vt1_hr"),
  vt1PaceSecPerMile: integer("vt1_pace_sec_per_mile"),
  vt1Watts: integer("vt1_watts"),
  vt2Hr: integer("vt2_hr"),
  vt2PaceSecPerMile: integer("vt2_pace_sec_per_mile"),
  vt2Watts: integer("vt2_watts"),
});
export const cardioPlans = pgTable("cardio_plans", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  profileId: integer("profile_id").notNull().references(() => cardioProfiles.id),
  plan: jsonb("plan").notNull(),
  meta: jsonb("meta").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  isActive: boolean("is_active").notNull().default(true),
});
export const insertExerciseSchema = createInsertSchema(exercises).omit({ id: true });
export const insertProgramSchema = createInsertSchema(programs).omit({ id: true });
export const insertProgramWorkoutSchema = createInsertSchema(programWorkouts).omit({ id: true });
export const insertProgramExerciseSchema = createInsertSchema(programExercises).omit({ id: true });
export const insertUserProgramSchema = createInsertSchema(userPrograms).omit({ id: true, startedAt: true });
export const insertWorkoutLogSchema = createInsertSchema(workoutLogs).omit({ id: true, completedAt: true, discardedAt: true });

// Task #299 — Sub-program transition log. Each row is one decision the
// state machine made for one user-program: was the active sub-program
// changed (applied=true), or was a trigger fired but the change blocked
// (applied=false + blockedReason). Coaches read this as the "Recent
// Transitions" feed in the Command Center; the state-machine engine reads
// the most recent row per user-program to short-circuit duplicate
// decisions (idempotency). The `trigger` column is the registered trigger
// key from server/state-machine/triggers.ts (e.g. "anchorDate",
// "pain24h", "lowEa", "weightLossPlateau", "coachOverride") — strings
// rather than enums so pathway plug-ins can register new triggers
// without a schema migration.
export const subProgramTransitions = pgTable("sub_program_transitions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  userProgramId: integer("user_program_id").references(() => userPrograms.id),
  fromKey: text("from_key"),
  toKey: text("to_key").notNull(),
  trigger: text("trigger").notNull(),
  reason: text("reason"),
  applied: boolean("applied").notNull().default(true),
  blockedReason: text("blocked_reason"),
  evaluatedAt: timestamp("evaluated_at").defaultNow(),
});
export const insertSubProgramTransitionSchema = createInsertSchema(subProgramTransitions)
  .omit({ id: true, evaluatedAt: true });
export const insertSetLogSchema = createInsertSchema(setLogs).omit({ id: true, loadCapPct: true });
export const insertBodyCompositionSchema = createInsertSchema(bodyComposition).omit({ id: true, recordedAt: true });
export const insertDailyCheckInSchema = createInsertSchema(dailyCheckIns).omit({ id: true, recordedAt: true });
export type Exercise = typeof exercises.$inferSelect;
export type InsertExercise = z.infer<typeof insertExerciseSchema>;
export type Program = typeof programs.$inferSelect;
export type InsertProgram = z.infer<typeof insertProgramSchema>;
export type ProgramWorkout = typeof programWorkouts.$inferSelect;
export type InsertProgramWorkout = z.infer<typeof insertProgramWorkoutSchema>;
export type ProgramExercise = typeof programExercises.$inferSelect;
export type InsertProgramExercise = z.infer<typeof insertProgramExerciseSchema>;
export type UserProgram = typeof userPrograms.$inferSelect;
export type InsertUserProgram = z.infer<typeof insertUserProgramSchema>;
export type SubProgramTransition = typeof subProgramTransitions.$inferSelect;
export type InsertSubProgramTransition = z.infer<typeof insertSubProgramTransitionSchema>;
export type WorkoutLog = typeof workoutLogs.$inferSelect;
export type InsertWorkoutLog = z.infer<typeof insertWorkoutLogSchema>;
export type SetLog = typeof setLogs.$inferSelect;
export type InsertSetLog = z.infer<typeof insertSetLogSchema>;
export type BodyComposition = typeof bodyComposition.$inferSelect;
export type InsertBodyComposition = z.infer<typeof insertBodyCompositionSchema>;
export type DailyCheckIn = typeof dailyCheckIns.$inferSelect;
export type InsertDailyCheckIn = z.infer<typeof insertDailyCheckInSchema>;

// Task #413 — Saved equipment-environment preset shape.
export interface EquipmentEnvironment {
  id: string;            // client-generated stable id
  name: string;          // user label, e.g. "Home gym", "Hotel"
  equipment: string[];   // canonical equipment tokens (lowercase)
}
export const userProfiles = pgTable("user_profiles", {
  id: serial("id").primaryKey(),
  // One row per user (migration 0007 removed historical duplicates).
  userId: text("user_id").unique(),
  name: text("name"),
  age: integer("age"),
  sex: text("sex"),
  heightInches: real("height_inches"),
  currentWeightLb: real("current_weight_lb"),
  bodyFatPercent: real("body_fat_percent"),
  activityLevel: text("activity_level"),
  goalType: text("goal_type"),
  // Canonical goal identity (shared/training-goals.ts TRAINING_GOAL_KEYS).
  // goalType stays as the calorie-math input; trainingGoal is what training,
  // AI, synthesis, progress and the coach view read. Null on legacy rows
  // until backfilled — read through goalOfProfile().
  trainingGoal: text("training_goal"),
  secondaryGoal: text("secondary_goal"),
  // The coach (user id) who set her secondary goal, so Profile can say so.
  // Null when she set it herself; her own change clears it (2026-12-28).
  secondaryGoalSetBy: text("secondary_goal_set_by"),
  pathway: text("pathway"),
  targetWeightLb: real("target_weight_lb"),
  targetTimelineWeeks: integer("target_timeline_weeks"),
  // Enhanced goal-setting fields (added task #127)
  goalSubType: text("goal_sub_type"),           // lose_weight | lose_fat_percent | gain_muscle | recomp | maintain
  goalTargetValue: real("goal_target_value"),    // numeric target: lbs to lose/gain or target BF%
  goalTargetDate: timestamp("goal_target_date"), // deadline
  goalAggressiveness: integer("goal_aggressiveness"), // 1–5 scale
  startingWeightLb: real("starting_weight_lb"),       // Day-0 snapshot (never overwritten)
  startingBodyFatPercent: real("starting_body_fat_percent"),
  startingLeanMassLb: real("starting_lean_mass_lb"),
  // Task #265 — extended nutrition engine
  // nutritionMode: standard | recomp | postpartum_lactating (null = standard)
  nutritionMode: text("nutrition_mode"),
  // Coach-entered fat-free mass (lb). Used for Energy Availability calc.
  fatFreeMassLb: real("fat_free_mass_lb"),
  // Per-weekday training-day flags (Mon..Sun) feeding the carb-cycling scheduler.
  // 7-element bool array; null falls back to a 4-on / 3-off default.
  trainingDayPattern: boolean("training_day_pattern").array(),
  // Task #276 — Recomp pathway: when true, anchor protein to lean body mass
  // (≈ FFM, sourced from fatFreeMassLb) instead of total bodyweight. Intended
  // for very lean athletes where 1.5 g/lb BW would over-prescribe protein.
  // Falls back to BW-anchor when fatFreeMassLb is null even if this flag is
  // true, so the engine never returns under-prescribed protein.
  useLbmAnchorProtein: boolean("use_lbm_anchor_protein").notNull().default(false),
  // Lactation stage for postpartum/lactating mode: exclusive | partial | weaning | null
  lactationStage: text("lactation_stage"),
  recommendedCalories: integer("recommended_calories"),
  recommendedProteinG: integer("recommended_protein_g"),
  recommendedCarbsG: integer("recommended_carbs_g"),
  recommendedFatG: integer("recommended_fat_g"),
  recommendedProgramId: integer("recommended_program_id"),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  subscriptionTier: text("subscription_tier").notNull().default("free"),
  lastFormCheckDate: timestamp("last_form_check_date"),
  formCheckCredits: integer("form_check_credits").notNull().default(1),
  role: text("role").notNull().default("athlete"),
  // Athlete Stripe billing (mirrors coachProfiles billing fields)
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  subscriptionStatus: text("subscription_status").notNull().default("inactive"), // inactive | trialing | active | past_due | canceled | paused
  billingInterval: text("billing_interval"), // month | year | lifetime
  currentPeriodEnd: timestamp("current_period_end"),
  trialEndsAt: timestamp("trial_ends_at"),
  subscriptionPausedUntil: timestamp("subscription_paused_until"),
  grandfatheredPricing: boolean("grandfathered_pricing").notNull().default(false),
  // Long-lived opaque token used to subscribe a personal calendar feed
  // (e.g. /api/sessions/calendar.ics?token=...) so confirmed sessions stay
  // in sync with Google/Apple/Outlook. Generated lazily on first request.
  calendarFeedToken: text("calendar_feed_token"),
  // Task #277 — Rehab pathway ACL Return-to-Sport flag. When true, the
  // program builder + pathway-compatibility endpoint lock jump / run /
  // agility movement categories until the athlete records LSI ≥ 90% AND
  // H:Q ratio ≥ 60% (see acl_test_results). Coach-toggled.
  aclProtocol: boolean("acl_protocol").notNull().default(false),
  // Task #269 — Sub-pathway within the broader Rehab pathway. Lets a coach
  // pick the specific protocol that should drive UI / decision rules:
  //   • "none"           — generic rehab, no protocol overlay
  //   • "post-acl"       — locks aclProtocol on as well; surfaces the LSI/H:Q gate
  //   • "postpartum-dra" — surfaces the 4-phase DRA tracker (see draPhase)
  //   • "general"        — explicit "neither overlay" for coach intent capture
  // Coach-toggled. Athletes may not change this value (omitted from /api/profile).
  rehabPathway: text("rehab_pathway"),
  // Task #269 — Current Postpartum DRA progressive-loading phase (1-4).
  // Coach-gated promotions (server enforces criteria checklist) — see
  // dra_phase_records for the audit trail. Null when not enrolled.
  draPhase: integer("dra_phase"),
  draPhaseUpdatedAt: timestamp("dra_phase_updated_at"),
  // Task #268 — Anthropometry for squat-form coaching. Coach-entered
  // segment lengths (inches, hip-to-knee femur, sternum-to-hip torso,
  // knee-to-ankle tibia). Drives the femur:torso ratio used by the
  // rules-based coaching note that replaces the generic
  // "knees over toes" warning on squat form audits.
  //
  // The femur:torso ratio is intentionally NOT persisted as a column —
  // it is always derived from these three lengths via
  // `computeFemurTorsoRatio()` in `shared/squat-anthropometry.ts`.
  // Storing both inputs and the derived ratio would create a drift
  // hazard (one updated without the other), so callers compute it on
  // read instead.
  femurLengthIn: real("femur_length_in"),
  torsoLengthIn: real("torso_length_in"),
  tibiaLengthIn: real("tibia_length_in"),
  // Task #279 — Postpartum onboarding capture. Used by both the nutrition
  // engine (lactation kcal/protein add) and the rehab progression engine
  // (weeks 0-6 deep-TrA core lock). Set during the postpartum-pathway
  // onboarding step OR by a coach via the nutrition-mode dialog.
  //   • isBreastfeeding — true when nursing; gates the kcal/protein add.
  //     null during onboarding before the question is answered (treated as
  //     "unknown" → no add).
  //   • postpartumStartDate — YYYY-MM-DD of delivery. Drives derived
  //     weeksPostpartum / monthsPostpartum used by the lactation band logic
  //     (+500 kcal 0-6 mo, +400 kcal 6-12 mo, 0 thereafter) and the
  //     weeks 0-6 core block lock.
  isBreastfeeding: boolean("is_breastfeeding"),
  postpartumStartDate: text("postpartum_start_date"),
  // Task #361 — Dietitian-tab preference chips. Drives the system prompt
  // for the AI dietitian and any meal plans / shopping lists it generates.
  // Both null-safe; empty arrays mean "no preferences set".
  dietaryPrefs: text("dietary_prefs").array(),
  dietaryRestrictions: text("dietary_restrictions").array(),
  // Task #270 — Athlete opt-in to menstrual cycle tracking. When false (the
  // default), no cycle UI surfaces on the dashboard, the phase API returns
  // null for this user, and the coach sees nothing related to cycle on the
  // client detail. HRV-based readiness is unaffected — it runs for everyone.
  cycleTrackingOptIn: boolean("cycle_tracking_opt_in").notNull().default(false),
  // Task #270 — Independent opt-in for *sharing* the cycle-derived training
  // emphasis with the assigned coach. Tracking ≠ sharing. When this is false
  // the coach client-detail view never receives a recommendation derived from
  // cycle data, even if the athlete is logging actively. When true, the coach
  // sees a neutral "AI training emphasis" card — never the phase name, never
  // the day of cycle, never any menstrual terminology — just the recommended
  // training change attributed to the platform's AI. The athlete's tracking
  // UI is unaffected by this flag.
  cycleCoachShareOptIn: boolean("cycle_coach_share_opt_in").notNull().default(false),
  // Task #271 — Cardiometabolic safety flags. When set, the cardio engine
  // caps prescribed intensity at 55–75% HRmax (and a matching VO2 cap) and
  // surfaces the cap on the prescription card. The diabetic flag also
  // drives a "no >48h aerobic gap" warning on the coach schedule
  // weekly-aerobic overview. Athlete- and coach-editable. Default false.
  hasHypertension: boolean("has_hypertension").notNull().default(false),
  hasType2Diabetes: boolean("has_type_2_diabetes").notNull().default(false),
  // Task #274 — Fat Loss pathway dynamic-TDEE tracking. The pipeline writes
  // these three columns whenever a Fat Loss athlete locks in (or recalibrates)
  // their daily calorie target. They are the source of truth for the "is this
  // target stale?" check used by the every-2-weeks recalibration scheduler.
  //   • fatLossDeficitKcal  — chosen daily deficit in kcal (positive integer,
  //                            500–1000 per spec; values up to 1250 are
  //                            tolerated for backward compat with the existing
  //                            5-tier aggressiveness slider).
  //   • fatLossTargetWeightLb — the body weight (lb) the current
  //                              recommendedCalories was computed against.
  //                              Recalibration fires when the latest body-comp
  //                              entry is meaningfully different from this and
  //                              ≥14 days have passed since fatLossTargetSetAt.
  //   • fatLossTargetSetAt    — timestamp the current Fat Loss target was
  //                              persisted. Drives the "every 2–4 weeks"
  //                              recalibration cadence and the
  //                              last-recalibration date surfaced on the
  //                              athlete nutrition card.
  // Null on every non-Fat-Loss athlete and on Fat Loss athletes who have not
  // yet completed the macro-calculation step.
  fatLossDeficitKcal: integer("fat_loss_deficit_kcal"),
  fatLossTargetWeightLb: real("fat_loss_target_weight_lb"),
  fatLossTargetSetAt: timestamp("fat_loss_target_set_at"),
  // Task #414 — Shift-work / Circadian modulator. Saved default schedule
  // pre-empts readiness drops; current shift state is the live "On Shift"
  // toggle, last_long_haul_travel_at flags recent jet lag (>3 TZ in 48h).
  defaultShiftSchedule: jsonb("default_shift_schedule").$type<{ type: string; pattern?: string | null }>(), // { type: ShiftType, pattern?: string }
  currentShiftType: text("current_shift_type"),
  currentShiftStartedAt: timestamp("current_shift_started_at"),
  currentShiftEndsAt: timestamp("current_shift_ends_at"),
  lastLongHaulTravelAt: timestamp("last_long_haul_travel_at"),
  // Task #280 — Forced deload window. Set by the daily HRV×ACWR auto-deload
  // scheduler (server/readiness-engine.ts → scanAllAthletesForAutoDeload)
  // whenever readiness verdict=stop AND ACWR > 1.5. While this timestamp is
  // in the future, /api/exercises/:id/progression caps the prescribed
  // weight to 70% of normal and emits suggestedAction='deload', so the
  // athlete's day-to-day workout is *actually* lighter — not just a pending
  // coach suggestion. Cleared automatically once the timestamp passes (no
  // scheduler cleanup needed; the read path checks `now()`).
  forcedDeloadUntil: timestamp("forced_deload_until"),
  // Task #278 — Wedding Prep pathway anchor date (YYYY-MM-DD). Drives the
  // peaking-mesocycle calendar in shared/wedding-prep.ts: every request
  // recomputes which block the athlete is in (Accumulation / Intensification
  // / Realization-Peak / post-event Transition) so changing the date
  // automatically rebases the whole timeline. Null on every non-Wedding
  // pathway and on Wedding athletes who haven't yet entered their date.
  weddingEventDate: text("wedding_event_date"),
  // Task #300 — Intrapartum pathway anchor date (YYYY-MM-DD estimated due
  // date, EDD). Drives the trimester transition trigger that moves athletes
  // through the three intrapartum sub-programs as the pregnancy progresses
  // (T1 < 14 wks gestational, T2/T3 14+ wks, Pelvic Biomechanics 36+ wks).
  // Gestational age = 40 - weeksUntilDue. Null on every non-Intrapartum
  // pathway and on prenatal athletes who haven't entered their EDD.
  dueDate: text("due_date"),
  // Task #300 — Optional surgery / event date (YYYY-MM-DD) for Rehab
  // sub-pathways that need post-op week tracking (e.g. Rotator Cuff ERAS
  // phase progression). Coach-entered. Phase math is computed at read
  // time from this anchor + today.
  surgeryDate: text("surgery_date"),
  // Task #299 — Dynamic programming state machine substrate.
  //   • yearsTraining       — athlete training-age in years (decimal allowed,
  //                           e.g. 0.5 = six months). The classifier in
  //                           shared/experience-tier.ts maps this + the
  //                           workout-history count to a tier and writes the
  //                           result into experienceTier. Coach-entered or
  //                           captured during onboarding; null on athletes
  //                           who haven't answered yet.
  //   • experienceTier      — derived: "novice" | "intermediate" | "advanced".
  //                           Persisted so coach views can sort/filter
  //                           without re-running the classifier on every
  //                           render. Refreshed by the nightly state-machine
  //                           tick + on workout-log POST.
  //   • experienceTierRecomputedAt — last time the classifier wrote the tier.
  //   • forcedRestUntil     — set by the 24-h pain rule when a post-workout
  //                           pain check-in lands ≥6/10. While in the future,
  //                           the workout prescription endpoint refuses to
  //                           hand out a session and the dashboard shows a
  //                           "rest day" banner. Cleared lazily by checking
  //                           now() in the read path.
  yearsTraining: real("years_training"),
  experienceTier: text("experience_tier"),
  experienceTierRecomputedAt: timestamp("experience_tier_recomputed_at"),
  forcedRestUntil: timestamp("forced_rest_until"),
  // Task #344 — Measured RMR from indirect calorimetry. When set and dated
  // within MEASURED_RMR_FRESHNESS_DAYS (see below), the calorie engine
  // uses this in place of the Mifflin-St Jeor estimate so targets reflect
  // the athlete's true BMR.
  measuredRmrKcal: integer("measured_rmr_kcal"),
  measuredRmrDate: timestamp("measured_rmr_date"),
  // Task #415 — Healthspan KPIs captured at onboarding (when goal=longevity).
  // Override the static longevity-optimal targets used by the trajectory
  // dashboard so each athlete sees progress against their personal goal.
  healthspanTargetVo2max: real("healthspan_target_vo2max"),
  healthspanTargetApoB: real("healthspan_target_apo_b"),
  // Task #382 — VOLT onboarding capture fields. All optional; populated as
  // the athlete walks through the new core (9-step) and deep (12-step) flow.
  // Reuse existing columns wherever they cover the same field
  // (name, sex, age, heightInches, currentWeightLb, bodyFatPercent,
  //  activityLevel, goalType, dietaryPrefs, targetWeightLb,
  //  targetTimelineWeeks, isBreastfeeding, postpartumStartDate,
  //  weddingEventDate, dueDate, yearsTraining).
  trainingExperience: text("training_experience"),         // beginner | intermediate | advanced
  // Approachability: "simple" trims the UI (4-tab nav, advanced surfaces tucked
  // away) vs "pro" (full experience). Null = derive from trainingExperience.
  uiMode: text("ui_mode"),                                  // simple | pro | null
  daysPerWeek: integer("days_per_week"),
  sessionLengthMinutes: integer("session_length_minutes"),
  equipment: text("equipment").array(),
  injuries: text("injuries").array(),
  sport: text("sport").array(),
  typicalSleepHours: real("typical_sleep_hours"),
  sleepQuality: text("sleep_quality"),                     // poor | fair | good | great
  stressLevelOnboarding: text("stress_level_onboarding"),  // low | moderate | high | very_high
  occupation: text("occupation"),
  jobActivity: text("job_activity"),                       // sedentary | light | moderate | heavy
  limiters: text("limiters").array(),
  physiquePriorities: text("physique_priorities").array(),
  cardioModalities: text("cardio_modalities").array(),
  cardioFrequency: integer("cardio_frequency"),            // sessions per week
  trainingTime: text("training_time"),                     // morning | midday | evening | flexible
  supplements: text("supplements").array(),
  motivationStyle: text("motivation_style"),               // gentle | encouraging | tough | data
  coachStyle: text("coach_style"),                         // analytical | motivational | direct | adaptive
  recoveryTools: text("recovery_tools").array(),
  targetBodyFatPercent: real("target_body_fat_percent"),
  // Task #413 — Saved equipment environments (e.g. "Home gym", "Hotel").
  // Each entry: { name, equipment: canonical token[] }. Used by the active
  // workout swap UI as one-tap context presets.
  equipmentEnvironments: jsonb("equipment_environments").$type<EquipmentEnvironment[]>(),
  // Task #396 — AI Inbox preferences. Per-category mute/snooze plumbing
  // surfaced to the engine NOW so the future Settings UI can flip these
  // without schema work. Mute is permanent until cleared; snooze stores
  // category → ISO timestamp the snooze expires at.
  inboxMutedCategories: text("inbox_muted_categories").array(),
  inboxSnoozedCategories: jsonb("inbox_snoozed_categories").$type<Record<string, string>>(),
  // Task #397 — Settings hub. Display preferences (units / time / language /
  // theme) and notification toggles persisted on the athlete profile so the
  // /settings page has a single source of truth.
  unitWeight: text("unit_weight").default("lb"),                 // lb | kg
  unitDistance: text("unit_distance").default("mi"),             // mi | km
  timeFormat: text("time_format").default("12h"),                // 12h | 24h
  language: text("language").default("en"),
  themePreference: text("theme_preference").default("system"),   // light | dark | system (system = the direction's designed default)
  skinPreference: text("skin_preference").default("signature"),
  // IANA zone last reported by the athlete's device; background jobs use it
  // for "today" when there is no request to read it from.
  timeZone: text("time_zone"),  // signature | atlas | ember | clinic (volt = legacy alias)
  // Answers to the sleep-window plan safety screen (see shared/sleep-efficiency).
  sleepPlanScreen: jsonb("sleep_plan_screen").$type<import("./sleep-efficiency").SleepPlanScreen>(),
  notifTraining: boolean("notif_training").default(true),
  notifRecovery: boolean("notif_recovery").default(true),
  notifNutrition: boolean("notif_nutrition").default(true),
  notifSupplements: boolean("notif_supplements").default(true),
  notifPrs: boolean("notif_prs").default(true),
  notifCoachMessages: boolean("notif_coach_messages").default(true),
  quietHoursStart: text("quiet_hours_start"),                    // "HH:MM" 24h
  quietHoursEnd: text("quiet_hours_end"),                        // "HH:MM" 24h
  accountDeletedAt: timestamp("account_deleted_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
/**
 * user_profiles columns an athlete never writes through POST /api/profile:
 * billing and entitlements (Stripe webhooks / subscription routes own
 * them), quota counters, safety gates (forced rest / deload), engine
 * anchors and recomputed tiers, lab-measured values, shift/travel state
 * (their own routes), and account lifecycle. Pass to `.omit()`.
 */
export const SERVER_MANAGED_PROFILE_FIELDS = {
  subscriptionTier: true, subscriptionStatus: true, billingInterval: true, currentPeriodEnd: true,
  trialEndsAt: true, subscriptionPausedUntil: true, grandfatheredPricing: true,
  stripeCustomerId: true, stripeSubscriptionId: true,
  formCheckCredits: true, lastFormCheckDate: true,
  calendarFeedToken: true,
  forcedRestUntil: true, forcedDeloadUntil: true,
  experienceTier: true, experienceTierRecomputedAt: true,
  fatLossDeficitKcal: true, fatLossTargetWeightLb: true, fatLossTargetSetAt: true,
  measuredRmrKcal: true, measuredRmrDate: true,
  currentShiftType: true, currentShiftStartedAt: true, currentShiftEndsAt: true, lastLongHaulTravelAt: true,
  accountDeletedAt: true,
  secondaryGoalSetBy: true,
} as const;

/** coach_profiles columns a coach never writes through PATCH /api/coach/profile: plan, seats and Stripe state (Stripe webhooks / billing routes), AI metering counters, and the margin assumption (its own validated route). */
export const SERVER_MANAGED_COACH_PROFILE_FIELDS = {
  billingTier: true, billingStatus: true, billingInterval: true, currentPeriodEnd: true,
  stripeCustomerId: true, stripeSubscriptionId: true, grandfatheredPricing: true,
  clientSlotLimit: true, extraSeats: true,
  aiUsageCycleStart: true, aiUsageCount: true, aiOverageCount: true,
  grossMarginPct: true,
} as const;

export const insertUserProfileSchema = createInsertSchema(userProfiles)
  .omit({ id: true, createdAt: true, updatedAt: true })
  .extend({
    // goalTargetDate comes over JSON as an ISO string — coerce to Date for DB insert.
    goalTargetDate: z.coerce.date().nullable().optional(),
  });
export type UserProfile = typeof userProfiles.$inferSelect;
export type InsertUserProfile = z.infer<typeof insertUserProfileSchema>;

// Task #397 — Settings hub: user-facing preferences subset of userProfiles.
// Pulled into its own schema so the /api/me/preferences endpoint can validate
// just the user-controllable fields without exposing the full profile insert.
export const NOTIFICATION_PREF_KEYS = [
  "notifTraining", "notifRecovery", "notifNutrition",
  "notifSupplements", "notifPrs", "notifCoachMessages",
] as const;
export type NotificationPrefKey = typeof NOTIFICATION_PREF_KEYS[number];
export const userPreferencesSchema = z.object({
  unitWeight: z.enum(["lb", "kg"]),
  unitDistance: z.enum(["mi", "km"]),
  timeFormat: z.enum(["12h", "24h"]),
  language: z.string().min(2).max(8),
  themePreference: z.enum(["light", "dark", "system"]),
  skinPreference: z.enum(["volt", "signature", "atlas", "ember", "clinic"]),
  notifTraining: z.boolean(),
  notifRecovery: z.boolean(),
  notifNutrition: z.boolean(),
  notifSupplements: z.boolean(),
  notifPrs: z.boolean(),
  notifCoachMessages: z.boolean(),
  // "HH:MM" 24-hour. Empty string clears the window.
  quietHoursStart: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/),
  quietHoursEnd: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/),
});
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
export const updateUserPreferencesSchema = userPreferencesSchema.partial();
export type UpdateUserPreferences = z.infer<typeof updateUserPreferencesSchema>;
export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  unitWeight: "lb",
  unitDistance: "mi",
  timeFormat: "12h",
  language: "en",
  themePreference: "system",
  skinPreference: "signature",
  notifTraining: true,
  notifRecovery: true,
  notifNutrition: true,
  notifSupplements: true,
  notifPrs: true,
  notifCoachMessages: true,
  quietHoursStart: "",
  quietHoursEnd: "",
};

// ── Task #270 — Menstrual cycle tracking (opt-in) ───────────────────────────
// One row per athlete per logged calendar day. The athlete records:
//   • periodStartDate — the YYYY-MM-DD their most recent period began. The
//     phase-detection module in `shared/cycle-phase.ts` derives the current
//     phase (menstrual / follicular / ovulatory / luteal) from this anchor +
//     cycleLengthDays + today.
//   • cycleLengthDays — typical cycle length (default 28). Persisted on the
//     log row so a coach can see what assumption the phase was computed under.
//   • flowLevel — none/light/medium/heavy (text, free-form so we don't have to
//     ship a follow-up schema migration if a clinician wants to add a tier).
//   • symptoms — free-form text[] (cramps, bloating, headache, mood, etc.).
//     Stored as a Postgres text[] so the per-day checklist can grow in code
//     without column churn.
// (userId, logDate) is unique so the athlete can edit today's entry by re-
// posting; the upsert helper in storage.ts collapses duplicates.
export const MENSTRUAL_SYMPTOMS = [
  "cramps", "bloating", "fatigue", "headache", "mood_swings",
  "breast_tenderness", "back_pain", "acne", "low_motivation",
] as const;
export type MenstrualSymptom = typeof MENSTRUAL_SYMPTOMS[number];
export const MENSTRUAL_FLOW_LEVELS = ["none", "spotting", "light", "medium", "heavy"] as const;
export type MenstrualFlowLevel = typeof MENSTRUAL_FLOW_LEVELS[number];
export const menstrualCycleLogs = pgTable("menstrual_cycle_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  logDate: text("log_date").notNull(),                 // YYYY-MM-DD
  periodStartDate: text("period_start_date"),          // YYYY-MM-DD; most recent
  cycleLengthDays: integer("cycle_length_days").notNull().default(28),
  flowLevel: text("flow_level"),                       // null when no flow
  symptoms: text("symptoms").array(),                  // text[] of MenstrualSymptom keys
  notes: text("notes"),
  // Task #280 — Luteal-phase symptom severity (1=mild, 5=debilitating). Drives
  // the AI adaptive engine to swap today's session into reduce_volume / mobility
  // when the score is high during the luteal window. Nullable on every other
  // phase day so the field never forces athlete input outside the relevant
  // window.
  lutealSymptomSeverity: integer("luteal_symptom_severity"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("menstrual_cycle_log_user_date_unique").on(t.userId, t.logDate),
]);
export const insertMenstrualCycleLogSchema = createInsertSchema(menstrualCycleLogs).omit({
  id: true, createdAt: true, updatedAt: true,
});
export type MenstrualCycleLog = typeof menstrualCycleLogs.$inferSelect;
export type InsertMenstrualCycleLog = z.infer<typeof insertMenstrualCycleLogSchema>;
export const creatineLogs = pgTable("creatine_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  logDate: text("log_date").notNull(),
  doseG: real("dose_g").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertCreatineLogSchema = createInsertSchema(creatineLogs).omit({ id: true, createdAt: true });
export type CreatineLog = typeof creatineLogs.$inferSelect;
export type InsertCreatineLog = z.infer<typeof insertCreatineLogSchema>;

// Persisted creatine protocol state per user (Task #275). The phase
// classifier prefers this row when present; logs remain the adherence
// input but are no longer the only source of truth for "what phase am I
// in?". Loading duration is constrained to 5–7 days and dose bands to
// the clinical 20–25 g (loading) / 3–5 g (maintenance) ranges from the
// supplements protocol spec.
export const creatineProtocols = pgTable("creatine_protocols", {
  userId: text("user_id").primaryKey(),
  startDate: text("start_date").notNull(),
  loadingDays: integer("loading_days").notNull().default(7),
  loadingDoseG: real("loading_dose_g").notNull().default(20),
  maintenanceDoseG: real("maintenance_dose_g").notNull().default(5),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export const insertCreatineProtocolSchema = createInsertSchema(creatineProtocols)
  .omit({ updatedAt: true })
  .extend({
    // Strict YYYY-MM-DD validation — the phase classifier does date math
    // (`new Date(startDate)`) so a malformed value would propagate NaN
    // through to phase computation and crash the athlete creatine view.
    startDate: z.string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "startDate must be YYYY-MM-DD")
      .refine((s) => {
        // Strict calendar validation. JS's `new Date("2026-02-30")` silently
        // rolls forward to March 2, so a roundtrip equality check is the
        // only way to reject impossible dates (Feb 30, Apr 31, Sep 31…).
        const [y, m, d] = s.split("-").map(Number);
        if (!y || !m || !d) return false;
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.getUTCFullYear() === y
          && dt.getUTCMonth() === m - 1
          && dt.getUTCDate() === d;
      }, "startDate is not a valid calendar date"),
    loadingDays: z.number().int().min(5).max(7).default(7),
    loadingDoseG: z.number().min(20).max(25).default(20),
    maintenanceDoseG: z.number().min(3).max(5).default(5),
  });
export type CreatineProtocol = typeof creatineProtocols.$inferSelect;
export type InsertCreatineProtocol = z.infer<typeof insertCreatineProtocolSchema>;
export const videoCoachUsage = pgTable("video_coach_usage", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  usageDate: text("usage_date").notNull(),
  count: integer("count").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  userDateUnique: unique("video_coach_usage_user_date_unique").on(t.userId, t.usageDate),
}));
export type VideoCoachUsage = typeof videoCoachUsage.$inferSelect;

// Daily AI form-check caps per athlete tier. Aligned with the new pricing
// model (Free → Starter → Pro → Elite → Lifetime). Lifetime keeps the legacy
// Pro-equivalent cap so historical buyers aren't downgraded.
export const VIDEO_COACH_DAILY_LIMITS: Record<string, number> = {
  free: 10,
  starter: 15,
  pro: 30,
  elite: 150,
  lifetime: 30,
};
export const VIDEO_COACH_DEFAULT_DAILY_LIMIT = 10;
// Per-extra-check overage in cents charged to Elite users who exceed their
// daily cap. Surfaced by the billing UI so users can opt in.
export const VIDEO_COACH_OVERAGE_CENTS = 30;
// Rough OpenAI vision spend per AI form-check call. Used to estimate roster
// cost on the coach AI usage dashboard so coaches can spot abuse before the
// month-end bill lands. Adjust as model pricing shifts.
export const VIDEO_COACH_COST_PER_CHECK_CENTS = 4;
export const progressPhotos = pgTable("progress_photos", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  photoData: text("photo_data").notNull(),
  poseType: text("pose_type").notNull(),
  weekLabel: text("week_label"),
  recordedAt: timestamp("recorded_at").defaultNow(),
  notes: text("notes"),
  aiAnalysis: text("ai_analysis"),
  aiRegionHighlights: jsonb("ai_region_highlights"),
});
export const recompSnapshots = pgTable("recomp_snapshots", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  weightLb: real("weight_lb"),
  leanMassLb: real("lean_mass_lb"),
  fatMassLb: real("fat_mass_lb"),
  waterPercent: real("water_percent"),
  recordedAt: timestamp("recorded_at").defaultNow(),
});
export const insertProgressPhotoSchema = createInsertSchema(progressPhotos).omit({ id: true, recordedAt: true });
export const insertRecompSnapshotSchema = createInsertSchema(recompSnapshots).omit({ id: true, recordedAt: true });
export type ProgressPhoto = typeof progressPhotos.$inferSelect;
export type InsertProgressPhoto = z.infer<typeof insertProgressPhotoSchema>;
export type RecompSnapshot = typeof recompSnapshots.$inferSelect;
export type InsertRecompSnapshot = z.infer<typeof insertRecompSnapshotSchema>;
export const nutritionLogs = pgTable("nutrition_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id"),
  logDate: text("log_date").notNull(),
  foodName: text("food_name").notNull(),
  calories: integer("calories").notNull(),
  proteinG: real("protein_g"),
  carbsG: real("carbs_g"),
  fatG: real("fat_g"),
  mealType: text("meal_type"),
  loggedBy: text("logged_by").notNull().default("athlete"),
  source: text("source").notNull().default("manual"),
  // Micronutrient contribution of THIS logged entry (already scaled to the
  // logged quantity), keyed by MicronutrientKey. Null for free-text logs that
  // weren't matched to the food database — the micros roll-up only counts rows
  // that carry data, and is transparent about coverage.
  microsJson: jsonb("micros_json").$type<Record<string, number>>(),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertNutritionLogSchema = createInsertSchema(nutritionLogs).omit({ id: true, createdAt: true });
export type NutritionLog = typeof nutritionLogs.$inferSelect;
export type InsertNutritionLog = z.infer<typeof insertNutritionLogSchema>;

// Server-side food database cache. Barcode + search lookups (Open Food Facts /
// USDA FoodData Central) are cached here so the client never hits an external
// API directly, we get a fallback when the upstream is down, and meal-plan
// macro lookups stop relying on a tiny static dictionary. Macros are stored
// per-100g (the canonical normalize) so any serving size can be derived.
export const foodCache = pgTable("food_cache", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),            // 'off' (barcode) | 'usda' (search)
  externalId: text("external_id").notNull(),   // barcode digits or FDC id
  name: text("name").notNull(),
  brand: text("brand"),
  caloriesPer100g: real("calories_per_100g"),
  proteinPer100g: real("protein_per_100g"),
  carbsPer100g: real("carbs_per_100g"),
  fatPer100g: real("fat_per_100g"),
  servingG: real("serving_g"),
  microsPer100g: jsonb("micros_per_100g").$type<Record<string, number>>(),
  fetchedAt: timestamp("fetched_at").defaultNow().notNull(),
}, (t) => [
  unique("food_cache_source_extid_unique").on(t.source, t.externalId),
]);
export const insertFoodCacheSchema = createInsertSchema(foodCache).omit({ id: true, fetchedAt: true });
export type FoodCache = typeof foodCache.$inferSelect;
export type InsertFoodCache = z.infer<typeof insertFoodCacheSchema>;

// Hydration tracking — one row per logged drink. Daily total + goal are derived
// (goal from bodyweight + training-day bump), so we only persist raw entries.
export const hydrationLogs = pgTable("hydration_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  logDate: text("log_date").notNull(), // YYYY-MM-DD local
  amountMl: integer("amount_ml").notNull(),
  source: text("source").notNull().default("manual"), // manual | quick_add
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertHydrationLogSchema = createInsertSchema(hydrationLogs).omit({ id: true, createdAt: true });
export type HydrationLog = typeof hydrationLogs.$inferSelect;
export type InsertHydrationLog = z.infer<typeof insertHydrationLogSchema>;

// Athletic / field-sport testing — jump, sprint, agility results. Scoring
// against sex-specific norms + derived metrics (RSI, Sayers power) live in
// shared/athletic-testing.ts; this just persists the raw measurements.
export const athleticTests = pgTable("athletic_tests", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  testType: text("test_type").notNull(), // AthleticTestType
  value: real("value").notNull(),
  unit: text("unit").notNull(),
  bodyweightLb: real("bodyweight_lb"),    // for power derivation on jumps
  contactTimeMs: real("contact_time_ms"), // optional, for RSI from a drop jump
  notes: text("notes"),
  testedAt: timestamp("tested_at").defaultNow().notNull(),
});
export const insertAthleticTestSchema = createInsertSchema(athleticTests).omit({ id: true, testedAt: true });
export type AthleticTest = typeof athleticTests.$inferSelect;
export type InsertAthleticTest = z.infer<typeof insertAthleticTestSchema>;

// External (GPS / accelerometer) session load — team-sport running output for
// acute:chronic workload monitoring.
export const externalLoadSessions = pgTable("external_load_sessions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  sessionDate: text("session_date").notNull(), // YYYY-MM-DD local
  durationMin: real("duration_min"),
  totalDistanceM: real("total_distance_m"),
  highSpeedDistanceM: real("high_speed_distance_m"),
  sprintCount: integer("sprint_count"),
  topSpeedKmh: real("top_speed_kmh"),
  playerLoad: real("player_load"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertExternalLoadSessionSchema = createInsertSchema(externalLoadSessions).omit({ id: true, createdAt: true });
export type ExternalLoadSession = typeof externalLoadSessions.$inferSelect;
export type InsertExternalLoadSession = z.infer<typeof insertExternalLoadSessionSchema>;

// PT Coach — a user's active guided recovery protocol (region + phase).
// region/phase strings are validated against shared/rehab-protocols.ts at the
// route layer. One active row per user is the norm; history is kept by status.
export const userRehabProtocols = pgTable("user_rehab_protocols", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  region: text("region").notNull(), // RegionKey
  phase: text("phase").notNull().default("acute"), // RehabPhaseKey
  status: text("status").notNull().default("active"), // active | completed | abandoned
  painReportId: integer("pain_report_id"), // optional link to the triggering report
  startedAt: timestamp("started_at").defaultNow().notNull(),
  lastAdvancedAt: timestamp("last_advanced_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  notes: text("notes"),
});
export const insertUserRehabProtocolSchema = createInsertSchema(userRehabProtocols).omit({
  id: true, startedAt: true, lastAdvancedAt: true, completedAt: true,
});
export type UserRehabProtocol = typeof userRehabProtocols.$inferSelect;
export type InsertUserRehabProtocol = z.infer<typeof insertUserRehabProtocolSchema>;

// Conversational Coach — a single rolling chat thread per user. The unified
// agent that can route to any persona and propose actuating actions (which the
// client executes through the existing gated endpoints). `action` holds the
// structured proposed action on assistant turns.
export const coachAgentMessages = pgTable("coach_agent_messages", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  role: text("role").notNull(), // 'user' | 'assistant'
  content: text("content").notNull(),
  action: jsonb("action").$type<Record<string, unknown>>(),
  // Optional image attachment on a user turn (base64 payload + media type).
  imageBase64: text("image_base64"),
  imageMediaType: text("image_media_type"),
  // Which team member led an assistant turn (head | nutrition | recovery |
  // pt | longevity | form). Null on user turns and on pre-team history.
  specialist: text("specialist"),
  // Where the turn happened. Null = the team chat itself; "dietitian" /
  // "recovery" = mirrored from a specialist workspace chat; "debrief" = the
  // team's post-workout debrief. One stored conversation, many windows.
  source: text("source"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertCoachAgentMessageSchema = createInsertSchema(coachAgentMessages).omit({ id: true, createdAt: true });
export type CoachAgentMessage = typeof coachAgentMessages.$inferSelect;
export type InsertCoachAgentMessage = z.infer<typeof insertCoachAgentMessageSchema>;

// ─── Task #361 — Persisted meal plans, shopping lists, dietitian chat ───
// One row per athlete. `days` is an opaque jsonb blob carrying the
// 7-day plan structure produced/edited via the Meal Plan tab.
//
// Day shape (mirrors what the client renders):
//   { day: "Monday",
//     meals: [{ name: "Breakfast",
//                items: [{ name, qty, note, locked }] }, ...],
//     macros?: { p, c, f, cal } }
export const mealPlans = pgTable("meal_plans", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().unique(),
  // ISO Monday-of-week the saved plan covers (e.g. "2026-04-27"). Stored
  // alongside the plan so future iterations can hold week history without
  // a destructive schema change. The athlete-facing tab today still
  // operates on the latest week, so the (userId)-unique constraint is
  // intentionally preserved.
  weekStart: text("week_start"),
  days: jsonb("days").notNull(), // PlanDay[] (always 7 entries Mon..Sun)
  source: text("source").notNull().default("manual"), // manual | dietitian-ai
  updatedAt: timestamp("updated_at").defaultNow(),
});

// One row per athlete. `categories` carries the produce / protein /
// grains / other buckets with `[{ name, qty }]` entries; `checkedKeys`
// holds the stable "<category>:<index>:<name>" keys that survive
// quantity-mode swaps. `mode` is one of weekly | biweekly | freezer.
export const shoppingLists = pgTable("shopping_lists", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().unique(),
  mode: text("mode").notNull().default("weekly"),
  categories: jsonb("categories").notNull(), // Record<cat, ShopItem[]>
  checkedKeys: text("checked_keys").array().notNull().default(sql`ARRAY[]::text[]`),
  mealPlanId: integer("meal_plan_id"),
  source: text("source").notNull().default("manual"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Persistent transcript for the Dietitian chat tab. Each row is one
// message; the AI's auxiliary `hasPlan` / `hasShop` flags drive the
// in-message approval cards on re-render.
export const dietitianMessages = pgTable("dietitian_messages", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  hasPlan: boolean("has_plan").notNull().default(false),
  hasShop: boolean("has_shop").notNull().default(false),
  proposedPlan: jsonb("proposed_plan"),
  proposedShop: jsonb("proposed_shop"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertMealPlanSchema = createInsertSchema(mealPlans).omit({ id: true, updatedAt: true });
export const insertShoppingListSchema = createInsertSchema(shoppingLists).omit({ id: true, updatedAt: true });
export const insertDietitianMessageSchema = createInsertSchema(dietitianMessages).omit({ id: true, createdAt: true });
export type MealPlan = typeof mealPlans.$inferSelect;
export type InsertMealPlan = z.infer<typeof insertMealPlanSchema>;
export type ShoppingList = typeof shoppingLists.$inferSelect;
export type InsertShoppingList = z.infer<typeof insertShoppingListSchema>;
export type DietitianMessage = typeof dietitianMessages.$inferSelect;
export type InsertDietitianMessage = z.infer<typeof insertDietitianMessageSchema>;

// Stable shapes for the jsonb payloads — used by the API + UI.
export type PlanItem = { name: string; qty?: string; note?: string; locked?: boolean };
export type PlanMeal = { name: string; items: PlanItem[] };
export type PlanDay = {
  day: string;
  meals: PlanMeal[];
  macros?: { p: number; c: number; f: number; cal: number };
};
export type ShopItem = { name: string; qty?: string };
export type ShopCategories = Record<string, ShopItem[]>;
export const exerciseSwaps = pgTable("exercise_swaps", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  userProgramId: integer("user_program_id").notNull().references(() => userPrograms.id),
  programExerciseId: integer("program_exercise_id").notNull().references(() => programExercises.id),
  originalExerciseId: integer("original_exercise_id").notNull().references(() => exercises.id),
  replacementExerciseId: integer("replacement_exercise_id").notNull().references(() => exercises.id),
  reason: text("reason"),
  // Task #413 — Equipment context captured at swap time so coaches can see
  // why a substitution was made (e.g. travel, hotel gym, missing rack).
  // Includes the chosen environment name (or null for ad-hoc), the
  // canonical equipment list at that moment, an optional load-equivalent
  // recommendation in lb derived from estimated 1RM, and a coarse reason
  // code (equipment_unavailable | injury | preference | coach_swap).
  equipmentContext: jsonb("equipment_context").$type<{
    environmentName?: string | null;
    equipment: string[];
    loadAdjustmentLb?: number | null;
    reasonCode?: "equipment_unavailable" | "injury" | "preference" | "coach_swap" | null;
  } | null>(),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertExerciseSwapSchema = createInsertSchema(exerciseSwaps).omit({ id: true, createdAt: true });
export type ExerciseSwap = typeof exerciseSwaps.$inferSelect;
export type InsertExerciseSwap = z.infer<typeof insertExerciseSwapSchema>;

// Task #385 — Per-athlete training-calendar reschedule overrides.
// When an athlete drags a programmed session from its original date onto
// a nearby day via the bottom-sheet picker, we persist the change as an
// override row keyed by (userProgramId, dateKey). The dateKey is the
// YYYY-MM-DD calendar date the athlete now intends to perform that
// sessionKey on; sessionKey is the program's day-key (e.g. "A", "B",
// dayLabel slug, or special "R"/"REC"). Two rows together describe a
// move: source date gets sessionKey "R" (rest), destination date gets the
// moved session. Coach screens never read this table — it is purely an
// athlete-facing scheduling preference.
export const trainingRescheduleOverrides = pgTable("training_reschedule_overrides", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  userProgramId: integer("user_program_id").notNull().references(() => userPrograms.id),
  dateKey: text("date_key").notNull(),
  sessionKey: text("session_key").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  uniqDate: uniqueIndex("training_reschedule_overrides_user_program_date_uniq")
    .on(t.userProgramId, t.dateKey),
}));
export const insertTrainingRescheduleOverrideSchema = createInsertSchema(trainingRescheduleOverrides)
  .omit({ id: true, createdAt: true });
export type TrainingRescheduleOverride = typeof trainingRescheduleOverrides.$inferSelect;
export type InsertTrainingRescheduleOverride = z.infer<typeof insertTrainingRescheduleOverrideSchema>;

// Task #412 — Ghost Mode auto-resolved missed days. One row per
// (user, resolution_date) records that the day, which would otherwise
// have been a missed programmed session, was reclassified as
// `unstructured_high_output` because the connected wearable showed a
// qualifying training stimulus. The streak preserver, the athlete's
// "Counted via wearable" badge, and the coach client view all read
// from this table. `coachOverridden=true` means the coach manually
// reverted the resolution back to "missed" — the row is kept as an
// audit trail rather than deleted.
export const dayResolutions = pgTable("day_resolutions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  resolutionDate: text("resolution_date").notNull(), // YYYY-MM-DD
  status: text("status").notNull(),                  // unstructured_high_output
  evidence: jsonb("evidence"),                       // GhostDayEvidence
  coachOverridden: boolean("coach_overridden").notNull().default(false),
  coachOverriddenAt: timestamp("coach_overridden_at"),
  coachOverriddenBy: text("coach_overridden_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  uniqUserDate: uniqueIndex("day_resolutions_user_date_uniq").on(t.userId, t.resolutionDate),
}));
export const insertDayResolutionSchema = createInsertSchema(dayResolutions)
  .omit({ id: true, createdAt: true });
export type DayResolution = typeof dayResolutions.$inferSelect;
export type InsertDayResolution = z.infer<typeof insertDayResolutionSchema>;
export const insertCardioProfileSchema = createInsertSchema(cardioProfiles).omit({ id: true });
export const insertVo2TestResultSchema = createInsertSchema(vo2TestResults).omit({ id: true, recordedAt: true });
export const insertCardioPlanSchema = createInsertSchema(cardioPlans).omit({ id: true, createdAt: true });
export type CardioProfile = typeof cardioProfiles.$inferSelect;
export type InsertCardioProfile = z.infer<typeof insertCardioProfileSchema>;
export type Vo2TestResult = typeof vo2TestResults.$inferSelect;
export type InsertVo2TestResult = z.infer<typeof insertVo2TestResultSchema>;
export type CardioPlan = typeof cardioPlans.$inferSelect;
export type InsertCardioPlan = z.infer<typeof insertCardioPlanSchema>;
export const coachProfiles = pgTable("coach_profiles", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull().unique(),
  businessName: text("business_name"),
  slug: text("slug").unique(),
  bio: text("bio"),
  tagline: text("tagline"),
  logoUrl: text("logo_url"),
  brandColorHex: text("brand_color_hex"),
  accentColorHex: text("accent_color_hex"),
  heroImageUrl: text("hero_image_url"),
  philosophy: text("philosophy"),
  // Stripe trainer billing
  billingTier: text("billing_tier").notNull().default("solo"), // new: solo | studio | pro | agency. legacy: starter | professional | elite | enterprise
  billingStatus: text("billing_status").notNull().default("inactive"), // inactive | trialing | active | past_due | canceled
  billingInterval: text("billing_interval"), // month | year
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  currentPeriodEnd: timestamp("current_period_end"),
  // Legacy slot-based cap, retained for grandfathered coaches on the old plan
  clientSlotLimit: integer("client_slot_limit").notNull().default(5),
  // Pooled AI Video Coach usage counters (current monthly cycle).
  // cycleStart is the YYYY-MM-DD anchor of the cycle's first day; counters
  // reset when a new month rolls over.
  aiUsageCycleStart: text("ai_usage_cycle_start"),
  aiUsageCount: integer("ai_usage_count").notNull().default(0),
  aiOverageCount: integer("ai_overage_count").notNull().default(0),
  // Agency tier: extra seats above the base 75-active cap, billed at $5/seat.
  extraSeats: integer("extra_seats").notNull().default(0),
  // Grandfathered coaches keep their old plan until they manually upgrade.
  grandfatheredPricing: boolean("grandfathered_pricing").notNull().default(false),
  // Onboarding wizard — false until the coach completes the 5-step flow.
  // Set true for all existing coaches so they skip the wizard on next login.
  onboardingComplete: boolean("onboarding_complete").notNull().default(false),
  // ── Marketplace / directory fields ──────────────────────────────────────
  // Controls visibility in the public "Find a Coach" directory.
  isPubliclyListed: boolean("is_publicly_listed").notNull().default(false),
  // Coaching delivery mode shown as a badge in directory + landing page.
  // Allowed values: "online" | "inperson" | "hybrid"
  coachingStyle: text("coaching_style"),
  // Indicative session rate displayed to prospective clients (display-only;
  // not collected or processed by VOLT billing).
  sessionRateCents: integer("session_rate_cents"),
  // Curated specialties (e.g. ["Strength","Fat Loss"]). Max 6 enforced in UI.
  specialties: text("specialties").array(),
  // Credential chips shown on the directory card / landing page.
  certifications: text("certifications").array(),
  // Location string (city/country) for display and future geo-filtering.
  location: text("location"),
  // Preferred pronouns or gender expression for directory filtering.
  pronouns: text("pronouns"),
  // Years of coaching experience (display-only).
  yearsExperience: integer("years_experience"),
  // ── Scheduling preferences (Task #260) ─────────────────────────────────
  // Buffer in minutes the coach wants between sessions. Slot computation
  // (athlete booking modal + server-side validation) treats every live
  // session as occupying scheduledAt - buffer .. scheduledAt + duration + buffer.
  defaultBufferMinutes: integer("default_buffer_minutes").notNull().default(0),
  // Minimum lead time, in hours, an athlete must give before a booking.
  // Slots earlier than now + minLeadHours are hidden / rejected.
  minLeadHours: integer("min_lead_hours").notNull().default(0),
  // ── Task #281 — Business Analytics: editable gross-margin% ─────────────
  // Coach-set gross margin (0–100, integer percent) used as the multiplier
  // in the LTV formula `LTV = ARPA × grossMargin% / monthlyChurnRate`. The
  // industry default for digital coaching businesses is ~70%, so we seed
  // every coach there and let them override it from the Business Analytics
  // panel on the Command Center. Persisted on the coach (not per-period)
  // because it's a slow-moving assumption, not a metric.
  grossMarginPct: integer("gross_margin_pct").notNull().default(70),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
// ── White-label coach apps ───────────────────────────────────────────────────
// A Pro/Agency coach's branded athlete app: brand, look, enabled features,
// address (subdomain and/or verified custom domain), Stripe Connect payouts,
// and the plans they sell. Rules live in shared/white-label.ts.
export const coachApps = pgTable("coach_apps", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull().unique(),
  appName: text("app_name").notNull(),
  shortName: text("short_name"),
  tagline: text("tagline"),
  logoUrl: text("logo_url"),
  // Square icon for home screens (falls back to the logo).
  iconUrl: text("icon_url"),
  brandColorHex: text("brand_color_hex"),
  // atlas | ember | clinic — the look athletes see; null = athlete's choice.
  skin: text("skin"),
  features: jsonb("features").$type<Record<string, boolean>>().notNull().default(sql`'{}'::jsonb`),
  subdomain: text("subdomain").unique(),
  customDomain: text("custom_domain").unique(),
  // none | pending | verified
  domainStatus: text("domain_status").notNull().default("none"),
  domainVerifyToken: text("domain_verify_token"),
  domainCheckedAt: timestamp("domain_checked_at"),
  hidePoweredBy: boolean("hide_powered_by").notNull().default(false),
  supportEmail: text("support_email"),
  published: boolean("published").notNull().default(false),
  // Stripe Connect (Express) account that receives athlete payments.
  stripeAccountId: text("stripe_account_id"),
  chargesEnabled: boolean("charges_enabled").notNull().default(false),
  detailsSubmitted: boolean("details_submitted").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export type CoachApp = typeof coachApps.$inferSelect;

export const coachAppPlans = pgTable("coach_app_plans", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  priceCents: integer("price_cents").notNull(),
  interval: text("interval").notNull().default("month"), // month | year
  // starter | pro | elite — the athlete tier this plan grants.
  accessLevel: text("access_level").notNull().default("pro"),
  // Platform fee in basis points (1050 = 10.50%), fixed when the price is set.
  feeBps: integer("fee_bps").notNull(),
  stripeProductId: text("stripe_product_id"),
  stripePriceId: text("stripe_price_id"),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({ byCoach: index("coach_app_plans_coach_idx").on(t.coachUserId) }));
export type CoachAppPlan = typeof coachAppPlans.$inferSelect;

export const coachAppSubscriptions = pgTable("coach_app_subscriptions", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  athleteUserId: text("athlete_user_id").notNull(),
  planId: integer("plan_id").notNull(),
  stripeSubscriptionId: text("stripe_subscription_id").notNull().unique(),
  stripeCustomerId: text("stripe_customer_id"),
  status: text("status").notNull(), // Stripe subscription status
  currentPeriodEnd: timestamp("current_period_end"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  byAthlete: index("coach_app_subs_athlete_idx").on(t.athleteUserId),
  byCoach: index("coach_app_subs_coach_idx").on(t.coachUserId),
}));
export type CoachAppSubscription = typeof coachAppSubscriptions.$inferSelect;

export const coachClients = pgTable("coach_clients", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  notes: text("notes"),
  checkinTemplateNote: text("checkin_template_note"),
  // app: through the coach's branded app, an invite or a client import.
  // found_coach: she uses Aithos and joined the coach herself, so she pays
  // for both and stays outside the branded app. Null (older rows) reads as app.
  joinedVia: text("joined_via"),
  joinedAt: timestamp("joined_at").defaultNow(),
}, (t) => [
  unique("coach_client_unique").on(t.coachUserId, t.clientUserId),
]);
export const clientInvites = pgTable("client_invites", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  usedByUserId: text("used_by_user_id"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const coachAiReports = pgTable("coach_ai_reports", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  reportJson: jsonb("report_json").notNull(),
  coachNotes: text("coach_notes"),
  shareToken: text("share_token").default(sql`gen_random_uuid()`),
  generatedAt: timestamp("generated_at").defaultNow(),
});
export const coachAssignments = pgTable("coach_assignments", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  programId: integer("program_id"),
  customWorkoutJson: jsonb("custom_workout_json"),
  note: text("note"),
  isActive: boolean("is_active").notNull().default(true),
  seenByClient: boolean("seen_by_client").notNull().default(false),
  assignedAt: timestamp("assigned_at").defaultNow(),
});
export const insertCoachProfileSchema = createInsertSchema(coachProfiles).omit({ id: true, createdAt: true, updatedAt: true });
export const insertCoachClientSchema = createInsertSchema(coachClients).omit({ id: true, joinedAt: true });
export const insertClientInviteSchema = createInsertSchema(clientInvites).omit({ id: true, createdAt: true });
export const insertCoachAssignmentSchema = createInsertSchema(coachAssignments).omit({ id: true, assignedAt: true });
export type CoachProfile = typeof coachProfiles.$inferSelect;
export type InsertCoachProfile = z.infer<typeof insertCoachProfileSchema>;
export type CoachClient = typeof coachClients.$inferSelect;
export type InsertCoachClient = z.infer<typeof insertCoachClientSchema>;
export type ClientInvite = typeof clientInvites.$inferSelect;
export type InsertClientInvite = z.infer<typeof insertClientInviteSchema>;
export type CoachAssignment = typeof coachAssignments.$inferSelect;
export type InsertCoachAssignment = z.infer<typeof insertCoachAssignmentSchema>;
export const insertCoachAiReportSchema = createInsertSchema(coachAiReports).omit({ id: true, generatedAt: true, shareToken: true });
export type CoachAiReport = typeof coachAiReports.$inferSelect;
export type InsertCoachAiReport = z.infer<typeof insertCoachAiReportSchema>;

// ──────────────────────────────────────────────────────────────────────────────
// Task #195 — Coach rates, promos, discount codes & uploaded credentials
// ──────────────────────────────────────────────────────────────────────────────
//
// Replaces / extends the legacy single sessionRateCents + text[] certifications
// fields on coachProfiles. Backfill runs at startup (system_migrations marker
// `coach_pricing_backfill_v1`) so existing coaches keep their data.

export const coachRates = pgTable("coach_rates", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  // single | pack | monthly | custom — drives icon + default cadence label
  kind: text("kind").notNull().default("single"),
  title: text("title").notNull(),
  description: text("description"),
  priceCents: integer("price_cents").notNull(),
  // per_session | per_pack | per_month | one_time
  cadence: text("cadence").notNull().default("per_session"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});
export const coachPromos = pgTable("coach_promos", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  headline: text("headline").notNull(),
  description: text("description"),
  // 0–100; null for promos without an explicit % off (just a banner)
  discountPercent: integer("discount_percent"),
  startsAt: timestamp("starts_at"),
  endsAt: timestamp("ends_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});
export const coachDiscountCodes = pgTable("coach_discount_codes", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  code: text("code").notNull(), // stored uppercased; unique per coach
  // percent | fixed
  discountType: text("discount_type").notNull().default("percent"),
  // percent: 1–100; fixed: cents
  discountValue: integer("discount_value").notNull(),
  maxRedemptions: integer("max_redemptions"), // null = unlimited
  redemptionCount: integer("redemption_count").notNull().default(0),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  unique("coach_discount_code_unique").on(t.coachUserId, t.code),
]);
export const coachAccolades = pgTable("coach_accolades", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  title: text("title").notNull(),
  year: integer("year"),
  // Optional uploaded proof image/PDF stored as data URI
  fileUrl: text("file_url"),
  fileName: text("file_name"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});
export const coachCertifications = pgTable("coach_certifications", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  title: text("title").notNull(),
  issuer: text("issuer"),
  year: integer("year"),
  fileUrl: text("file_url"),
  fileName: text("file_name"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertCoachRateSchema = createInsertSchema(coachRates).omit({ id: true, createdAt: true });
export const insertCoachPromoSchema = createInsertSchema(coachPromos).omit({ id: true, createdAt: true });
export const insertCoachDiscountCodeSchema = createInsertSchema(coachDiscountCodes).omit({ id: true, createdAt: true, redemptionCount: true });
export const insertCoachAccoladeSchema = createInsertSchema(coachAccolades).omit({ id: true, createdAt: true });
export const insertCoachCertificationSchema = createInsertSchema(coachCertifications).omit({ id: true, createdAt: true });
export type CoachRate = typeof coachRates.$inferSelect;
export type InsertCoachRate = z.infer<typeof insertCoachRateSchema>;
export type CoachPromo = typeof coachPromos.$inferSelect;
export type InsertCoachPromo = z.infer<typeof insertCoachPromoSchema>;
export type CoachDiscountCode = typeof coachDiscountCodes.$inferSelect;
export type InsertCoachDiscountCode = z.infer<typeof insertCoachDiscountCodeSchema>;
export type CoachAccolade = typeof coachAccolades.$inferSelect;
export type InsertCoachAccolade = z.infer<typeof insertCoachAccoladeSchema>;
export type CoachCertification = typeof coachCertifications.$inferSelect;
export type InsertCoachCertification = z.infer<typeof insertCoachCertificationSchema>;
export const coachPayments = pgTable("coach_payments", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("paid"),
  note: text("note"),
  paidAt: timestamp("paid_at").defaultNow(),
});
export const insertCoachPaymentSchema = createInsertSchema(coachPayments).omit({ id: true, paidAt: true });
export type CoachPayment = typeof coachPayments.$inferSelect;
export type InsertCoachPayment = z.infer<typeof insertCoachPaymentSchema>;
export const coachAlerts = pgTable("coach_alerts", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  type: text("type").notNull(),
  severity: text("severity").notNull().default("info"),
  workoutLogId: integer("workout_log_id"),
  payload: jsonb("payload"),
  message: text("message"),
  suggestedAction: text("suggested_action"),
  resolved: boolean("resolved").notNull().default(false),
  resolvedAt: timestamp("resolved_at"),
  resolution: text("resolution"),
  snoozedUntil: timestamp("snoozed_until"),
  seenAt: timestamp("seen_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertCoachAlertSchema = createInsertSchema(coachAlerts).omit({ id: true, createdAt: true, seenAt: true, resolvedAt: true });
export type CoachAlert = typeof coachAlerts.$inferSelect;
export type InsertCoachAlert = z.infer<typeof insertCoachAlertSchema>;

// ──────────────────────────────────────────────────────────────────────────────
// Task #273 — Per-client churn risk snapshots
// ──────────────────────────────────────────────────────────────────────────────
// Latest rule-based churn-risk score per (coach, client). Recomputed by the
// scheduled scanner that runs alongside the alert engine; the badge / triage
// list / drill-down panel all read from this table so we never recompute on
// every render. One row per relationship (PK on coach+client).
//
// `signals` is a JSON array of contributing factors:
//   { key, label, recentCount, historicalMedian, deltaPct, severity, detail }
// where severity is one of "none" | "moderate" | "severe". The page-level
// drill-down expands each entry into a human-readable bullet.
export const CHURN_RISK_LEVELS = ["low", "medium", "high"] as const;
export type ChurnRiskLevel = typeof CHURN_RISK_LEVELS[number];
export const CHURN_SIGNAL_KEYS = ["workouts", "meals", "wearables", "checkins"] as const;
export type ChurnSignalKey = typeof CHURN_SIGNAL_KEYS[number];
export const CHURN_SIGNAL_SEVERITIES = ["none", "moderate", "severe"] as const;
export type ChurnSignalSeverity = typeof CHURN_SIGNAL_SEVERITIES[number];
export const churnSignalSchema = z.object({
  key: z.enum(CHURN_SIGNAL_KEYS),
  label: z.string(),
  recentCount: z.number(),
  historicalMedian: z.number(),
  deltaPct: z.number(),
  severity: z.enum(CHURN_SIGNAL_SEVERITIES),
  detail: z.string(),
});
export type ChurnSignal = z.infer<typeof churnSignalSchema>;
export const churnRiskSnapshots = pgTable("churn_risk_snapshots", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  riskLevel: text("risk_level").$type<ChurnRiskLevel>().notNull(),
  // 0..8 weighted signal score (severe = 2pts, moderate = 1pt × 4 signals).
  score: real("score").notNull().default(0),
  // True when the client has < 28d of history or no historical median to
  // compare against. UI shows "Insufficient data" in that case so coaches
  // don't mistake a quiet new client for a churn risk.
  insufficientData: boolean("insufficient_data").notNull().default(false),
  signals: jsonb("signals").$type<ChurnSignal[]>().notNull().default(sql`'[]'::jsonb`),
  computedAt: timestamp("computed_at").defaultNow(),
}, (t) => [
  unique("churn_risk_unique_per_relationship").on(t.coachUserId, t.clientUserId),
]);
export const insertChurnRiskSnapshotSchema = createInsertSchema(churnRiskSnapshots, {
  riskLevel: z.enum(CHURN_RISK_LEVELS),
  signals: z.array(churnSignalSchema),
}).omit({ id: true, computedAt: true });
export type ChurnRiskSnapshot = typeof churnRiskSnapshots.$inferSelect;
export type InsertChurnRiskSnapshot = z.infer<typeof insertChurnRiskSnapshotSchema>;

// ──────────────────────────────────────────────────────────────────────────────
// Task #276 — Energy Availability daily snapshots (RED-S triage history)
// ──────────────────────────────────────────────────────────────────────────────
// Daily-resolution rolling 7-day EA snapshot per athlete. Persisted by the
// EA service every time it computes (athlete-side and engine-side) so the
// alert engine, coach trend chart, and any downstream rules can read
// historical tier without recomputing 7 days of intake/exercise on each
// query. UNIQUE(user_id, snapshot_date) so the upsert path collapses
// repeated computations on the same calendar day.
export const energyAvailabilitySnapshots = pgTable("energy_availability_snapshots", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // YYYY-MM-DD local date the snapshot represents (the "today" of the
  // rolling 7-day window). Stored as text so we don't get UTC drift.
  snapshotDate: text("snapshot_date").notNull(),
  // EA in kcal/kg FFM/day, rounded to 1 dp. Null when daysCounted < 4 or
  // FFM is missing — keeps the row so we know we tried, but the engine
  // treats null as "insufficient data".
  ea: real("ea"),
  tier: text("tier").notNull(),
  daysCounted: integer("days_counted").notNull().default(0),
  fatFreeMassKg: real("fat_free_mass_kg").notNull().default(0),
  avgIntakeKcal: integer("avg_intake_kcal").notNull().default(0),
  avgExerciseKcal: integer("avg_exercise_kcal").notNull().default(0),
  computedAt: timestamp("computed_at").defaultNow(),
}, (t) => [
  unique("energy_availability_unique_per_day").on(t.userId, t.snapshotDate),
]);
// Audit trail of every automatic change the engines make to an athlete's
// plan (calories, training load, rehab progression, deloads, safety holds):
// what changed, the rule that fired, and the data that triggered it.
export const PLAN_CHANGE_DOMAINS = ["nutrition", "training", "rehab", "recovery", "safety"] as const;
export type PlanChangeDomain = typeof PLAN_CHANGE_DOMAINS[number];
export const planChangeLog = pgTable("plan_change_log", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  domain: text("domain").$type<PlanChangeDomain>().notNull(),
  /** Short machine key for the rule, e.g. "apre-6", "silbernagel", "sustained_low_ea". */
  rule: text("rule").notNull(),
  /** Plain-language description of the change. */
  change: text("change").notNull(),
  /** Inputs that triggered it and the formula/thresholds used. */
  trigger: jsonb("trigger").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("plan_change_log_user_idx").on(t.userId, t.createdAt),
]);
export type PlanChange = typeof planChangeLog.$inferSelect;

export const insertEnergyAvailabilitySnapshotSchema = createInsertSchema(energyAvailabilitySnapshots).omit({
  id: true,
  computedAt: true,
});
export type EnergyAvailabilitySnapshot = typeof energyAvailabilitySnapshots.$inferSelect;
export type InsertEnergyAvailabilitySnapshot = z.infer<typeof insertEnergyAvailabilitySnapshotSchema>;

// Unified Daily Synthesis — one fused cross-domain recommendation per user per
// day (training × nutrition × recovery × hydration). The `payload` is the full
// `DailySynthesis` object from `shared/daily-synthesis.ts`; `headline` and
// `priority` are denormalized into columns so the coach roster + athlete
// dashboard can sort/filter without parsing the jsonb.
export const dailySynthesis = pgTable("daily_synthesis", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // YYYY-MM-DD local date the synthesis represents. Text to avoid UTC drift.
  synthesisDate: text("synthesis_date").notNull(),
  headline: text("headline").notNull(),
  priority: text("priority").notNull().default("normal"), // normal | elevated | high
  payload: jsonb("payload").$type<DailySynthesisPayload>().notNull(),
  computedAt: timestamp("computed_at").defaultNow(),
}, (t) => [
  unique("daily_synthesis_unique_per_day").on(t.userId, t.synthesisDate),
]);
export const insertDailySynthesisSchema = createInsertSchema(dailySynthesis).omit({
  id: true,
  computedAt: true,
});
export type DailySynthesisRow = typeof dailySynthesis.$inferSelect;
export type InsertDailySynthesis = z.infer<typeof insertDailySynthesisSchema>;
// Re-exported shape so storage/route layers can type the jsonb payload without
// importing the compute module. Kept loose (the canonical type lives in
// shared/daily-synthesis.ts) to avoid a circular import here.
export type DailySynthesisPayload = {
  date: string;
  headline: string;
  priority: "normal" | "elevated" | "high";
  training: { directive: string; loadPct: number; note: string };
  nutrition: { kcalDelta: number; note: string };
  recovery: { modalities: string[]; note: string };
  hydration: { note: string };
  flags: string[];
  drivers: string[];
};

// ──────────────────────────────────────────────────────────────────────────────
// Task #266 — Coach-facing biomarker triage
// ──────────────────────────────────────────────────────────────────────────────
// Coach-entered lab panels per client per date. The compute layer in
// server/biomarker-triage.ts derives a Free T:C ratio tier (5-tier traffic
// light: green | yellow | orange | red | hard_stop) and athletic-optimal
// micronutrient flags. No PDF/FHIR parsing — manual entry only. The coach
// engine emits an open alert when a fresh panel lands in orange / red /
// hard_stop so the client surfaces in the at-risk triage view.
//
// `sex` is captured per-panel (not pulled from the user profile) so the
// hemoglobin / ferritin reference ranges stay correct even if the athlete's
// profile sex hasn't been filled in. Optional — falls back to "unspecified"
// where it would otherwise gate flagging.
export const BIOMARKER_TIERS = ["green", "yellow", "orange", "red", "hard_stop"] as const;
export type BiomarkerTier = typeof BIOMARKER_TIERS[number];
export const biomarkerPanels = pgTable("biomarker_panels", {
  id: serial("id").primaryKey(),
  clientUserId: text("client_user_id").notNull(),
  coachUserId: text("coach_user_id").notNull(),
  // YYYY-MM-DD — date of the actual lab draw, not when it was entered.
  labDate: text("lab_date").notNull(),
  // "male" | "female" — drives sex-specific reference ranges.
  sex: text("sex"),
  // Free testosterone in ng/dL (commonly reported alongside total T).
  freeTestosteroneNgDl: real("free_testosterone_ng_dl"),
  // Cortisol in µg/dL (morning serum).
  cortisolUgDl: real("cortisol_ug_dl"),
  ferritinNgMl: real("ferritin_ng_ml"),
  vitaminDNgMl: real("vitamin_d_ng_ml"),
  hsCrpMgL: real("hs_crp_mg_l"),
  hemoglobinGDl: real("hemoglobin_g_dl"),
  // Task #415 — Healthspan lipid panel. ApoB is the single best
  // CVD-risk lipoprotein marker (Sniderman et al). LDL/HDL/triglycerides
  // round out the standard panel; Lp(a) is genetically fixed but tracked
  // once for stratification.
  apoBMgDl: real("apo_b_mg_dl"),
  ldlMgDl: real("ldl_mg_dl"),
  hdlMgDl: real("hdl_mg_dl"),
  triglyceridesMgDl: real("triglycerides_mg_dl"),
  lpAMgDl: real("lp_a_mg_dl"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertBiomarkerPanelSchema = createInsertSchema(biomarkerPanels).omit({
  id: true, createdAt: true,
});
export type BiomarkerPanel = typeof biomarkerPanels.$inferSelect;
export type InsertBiomarkerPanel = z.infer<typeof insertBiomarkerPanelSchema>;

// ──────────────────────────────────────────────────────────────────────────────
// Task #415 — Healthspan biomarker history (longitudinal store)
// ──────────────────────────────────────────────────────────────────────────────
// One row per (user, key, observed-at). Decoupled from the source document so
// VO2 max from a vo2max lab report, ApoB from a blood panel, and BMD from a
// DEXA all stack into the same time-series for the Healthspan trajectory
// charts. Unique on (user, key, observedDate) so re-confirming a lab report
// updates the value rather than creating duplicates.
export const HEALTHSPAN_BIOMARKER_KEYS = [
  "vo2max",            // ml/kg/min
  "apoB",              // mg/dL
  "ldl",               // mg/dL
  "hdl",               // mg/dL
  "triglycerides",     // mg/dL
  "lpA",               // mg/dL (Lipoprotein(a))
  "hsCRP",             // mg/L
  "bmd",               // g/cm² (DEXA average)
  "rmr",               // kcal/day measured
  "ferritin",          // ng/mL
  "vitaminD",          // ng/mL
  "freeTestosterone",  // ng/dL
  "cortisol",          // µg/dL
  "hemoglobin",        // g/dL
] as const;
export type HealthspanBiomarkerKey = typeof HEALTHSPAN_BIOMARKER_KEYS[number];
export const biomarkerHistory = pgTable("biomarker_history", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // One of HEALTHSPAN_BIOMARKER_KEYS — kept as text so we can extend the
  // catalog without a schema migration. Validated at the API/storage edge.
  key: text("key").notNull(),
  value: real("value").notNull(),
  unit: text("unit").notNull(),
  // YYYY-MM-DD — date the sample was actually taken, not when it was logged.
  observedDate: text("observed_date").notNull(),
  // What document/source produced this row. "lab_report" | "biomarker_panel"
  // | "manual" today; future wearable/EHR sources can add their own labels.
  source: text("source").notNull(),
  // FK back to lab_reports.id when source === "lab_report" so the
  // trajectory tooltip can deep-link to the original PDF.
  labReportId: integer("lab_report_id"),
  // FK back to biomarker_panels.id when source === "biomarker_panel".
  biomarkerPanelId: integer("biomarker_panel_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  uniqueIndex("biomarker_history_user_key_date_idx").on(t.userId, t.key, t.observedDate),
  index("biomarker_history_user_key_idx").on(t.userId, t.key),
]);
export const insertBiomarkerHistorySchema = createInsertSchema(biomarkerHistory).omit({
  id: true, createdAt: true,
});
export type BiomarkerHistory = typeof biomarkerHistory.$inferSelect;
export type InsertBiomarkerHistory = z.infer<typeof insertBiomarkerHistorySchema>;

// ── Task #344 — Lab & Test report uploads ────────────────────────────────
// Athletes (or coaches on their behalf) upload PDF/image reports of
// gold-standard testing — DEXA scans, indirect-calorimetry RMR, lab-based
// VO2 max with ventilatory thresholds, and blood-lab biomarker panels.
// We persist:
//   • the original file as a base64 data URI in `fileDataUrl` so users
//     can re-open it from the history view (no disk dependency on the
//     ephemeral container filesystem).
//   • the raw extracted text the AI was given (audit trail + reparse).
//   • `parsedValues` jsonb — the typed JSON the AI returned, type-shaped
//     per `LAB_REPORT_TYPES`. Confidence-flagged fields come back as
//     null with the field listed in `needsReviewFields`.
//   • the IDs of the downstream rows the confirmation step created so
//     the history view can deep-link back into them and the engines
//     know which records were lab-sourced.
export const LAB_REPORT_TYPES = ["dexa", "rmr", "vo2max", "blood_panel"] as const;
export type LabReportType = typeof LAB_REPORT_TYPES[number];
export const LAB_REPORT_STATUSES = ["draft", "confirmed"] as const;
export type LabReportStatus = typeof LAB_REPORT_STATUSES[number];

// Task #344 — How long a measured RMR (from a lab indirect-calorimetry
// test) remains the BMR source before the engine falls back to a Mifflin
// estimate. RMR drifts as body composition / training load change, so we
// cap reuse at one year: a fresh test is required annually for the
// measured value to keep driving fat-loss targets and TDEE math.
export const MEASURED_RMR_FRESHNESS_DAYS = 365;

// JSON shape of `parsedValues`: a flat record of extracted lab fields.
// Values may be string (testDate / sex / notes), number, or null when the
// extractor was not confident. Keys are type-specific (see lab-report-extractor.ts).
// We use an index-signature interface so any of the type-specific parsed
// shapes (DexaParsed, RmrParsed, Vo2maxParsed, BloodPanelParsed) is
// structurally assignable to it without an unsafe cast.
export interface LabParsedValues {
  [field: string]: string | number | null | undefined;
}

// JSON shape of `changeSummary` written at confirmation time.
export interface LabChangeSummaryItem {
  label: string;
  from: string | number | null;
  to: string | number | null;
}
export interface LabChangeSummary {
  items: LabChangeSummaryItem[];
}
export const labReports = pgTable("lab_reports", {
  id: serial("id").primaryKey(),
  // Athlete the report belongs to. Coaches uploading on behalf of a
  // client populate this with the client's userId, not their own.
  userId: text("user_id").notNull(),
  // Coach who uploaded on the athlete's behalf (null for self-uploads).
  uploadedByCoachUserId: text("uploaded_by_coach_user_id"),
  type: text("type").notNull(), // LabReportType
  status: text("status").notNull().default("draft"), // LabReportStatus
  // YYYY-MM-DD date of the actual test (parsed from the report when
  // possible, otherwise prompted for at confirmation).
  testDate: text("test_date"),
  fileName: text("file_name"),
  fileMimeType: text("file_mime_type"),
  // Original report stored as a data URI ("data:application/pdf;base64,…").
  // We avoid disk writes because the container filesystem is ephemeral.
  fileDataUrl: text("file_data_url"),
  // Raw OCR / pdf-parse text the AI extractor was given.
  rawText: text("raw_text"),
  // Type-shaped JSON returned by the extractor; null for fields the AI
  // couldn't pull confidently.
  parsedValues: jsonb("parsed_values").$type<LabParsedValues>(),
  // Field paths (e.g. "ferritinNgMl") the user must review/fill in.
  needsReviewFields: text("needs_review_fields").array(),
  // Downstream record IDs created when the report was confirmed.
  bodyCompositionId: integer("body_composition_id"),
  vo2TestResultId: integer("vo2_test_result_id"),
  biomarkerPanelId: integer("biomarker_panel_id"),
  // "what changed" summary written at confirmation so the history view
  // can re-show the deltas without re-running the engines.
  changeSummary: jsonb("change_summary").$type<LabChangeSummary>(),
  createdAt: timestamp("created_at").defaultNow(),
  confirmedAt: timestamp("confirmed_at"),
});
export const insertLabReportSchema = createInsertSchema(labReports).omit({
  id: true, createdAt: true, confirmedAt: true,
});
export type LabReport = typeof labReports.$inferSelect;
export type InsertLabReport = z.infer<typeof insertLabReportSchema>;

// ── Task #277 / #269 — Rehab pathway pain rule ─────────────────────────────
// One row per (user, workoutLogId). Captures BOTH:
//   • painDuringSessionLevel — 0-10 NPRS the athlete records at the end
//     of the rehab workout (Task #269).
//   • painLevel              — 0-10 NPRS the athlete records 18-48h
//     later when the dashboard prompt fires (Task #277).
// The traffic-light decision (Green / Yellow / Red) is driven by the
// MAX of the two scores — see `server/rehab-progression.ts`. The
// `painDuringSession` boolean is preserved for #277 callers and now
// derived from `painDuringSessionLevel > 0` whenever the level is set.
export const rehabPainCheckins = pgTable("rehab_pain_checkins", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // Workout log this 24-h check-in is anchored to. Nullable for ad-hoc
  // entries (e.g. coach back-fills after a missed prompt) but normally set.
  workoutLogId: integer("workout_log_id").references(() => workoutLogs.id),
  // 0-10 NPRS — "How did the area feel today (24h after the session)?".
  // -1 sentinel means the row was created from the in-session prompt and
  // the 24-h score has not been entered yet (we use -1 so we can still
  // upsert by (userId, workoutLogId) without a separate skeleton table).
  painLevel: integer("pain_level").notNull(),
  // Legacy bool from Task #277. True iff painDuringSessionLevel > 0.
  // Keep for backward compatibility with existing UI code.
  painDuringSession: boolean("pain_during_session").notNull().default(false),
  // Task #269 — 0-10 NPRS the athlete reports DURING the session (logged
  // from the post-workout rating flow). Null until the in-session prompt
  // is answered. We compute the traffic-light input as
  // max(painDuringSessionLevel ?? 0, painLevel >= 0 ? painLevel : 0).
  painDuringSessionLevel: integer("pain_during_session_level"),
  notes: text("notes"),
  recordedAt: timestamp("recorded_at").defaultNow(),
}, (t) => [
  // One pain check-in per workout — re-submission overwrites via UPSERT path.
  unique("rehab_pain_checkin_workout_unique").on(t.userId, t.workoutLogId),
]);
export const insertRehabPainCheckinSchema = createInsertSchema(rehabPainCheckins)
  .omit({ id: true, recordedAt: true })
  .extend({
    // -1 sentinel allowed so the in-session prompt can create a skeleton
    // row before the 24-h follow-up answers the painLevel field.
    painLevel: z.number().int().min(-1).max(10),
    painDuringSessionLevel: z.number().int().min(0).max(10).nullable().optional(),
  });
export type RehabPainCheckin = typeof rehabPainCheckins.$inferSelect;
export type InsertRehabPainCheckin = z.infer<typeof insertRehabPainCheckinSchema>;

// ── Task #277 — ACL Return-to-Sport gate test results ──────────────────────
// One row per recorded test event. Either or both metrics may be present in
// a single row (clinics typically run hop-test and isokinetic dynamometer in
// the same visit). Gate computation reads the most recent non-null value
// for each metric independently — see server/rehab-progression.ts.
export const aclTestResults = pgTable("acl_test_results", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // Coach who entered the result (nullable in case the athlete self-reports
  // from a clinic visit). Used for audit / display attribution.
  coachUserId: text("coach_user_id"),
  // Limb Symmetry Index from hop testing — (involved limb / uninvolved
  // limb) × 100. Threshold: ≥ 90% to clear gate.
  lsiPercent: real("lsi_percent"),
  // Free-text label for which hop test was used (single-leg, triple, crossover,
  // 6m timed). Display-only, no enum to avoid coupling to clinic protocols.
  hopTestType: text("hop_test_type"),
  // Hamstring : Quadriceps strength ratio at 60°/sec isokinetic dynamometry.
  // Threshold: ≥ 60% to clear gate. Every 10% below 60% ≈ 10.6× re-rupture risk.
  hqRatioPercent: real("hq_ratio_percent"),
  notes: text("notes"),
  recordedAt: timestamp("recorded_at").defaultNow(),
});
export const insertAclTestResultSchema = createInsertSchema(aclTestResults)
  .omit({ id: true, recordedAt: true })
  .extend({
    lsiPercent: z.number().min(0).max(200).nullable().optional(),
    hqRatioPercent: z.number().min(0).max(200).nullable().optional(),
  });
export type AclTestResult = typeof aclTestResults.$inferSelect;
export type InsertAclTestResult = z.infer<typeof insertAclTestResultSchema>;

// ── Task #269 — Postpartum DRA phase audit trail ──────────────────────────
// One row per phase change (set / promote / regress / hold). The athlete's
// CURRENT phase lives on userProfiles.draPhase — this table is the
// chronological log a coach can reference. Promotions are gated by
// `criteriaConfirmed`, a server-validated set of three booleans the coach
// must tick before the row is accepted: noDoming, controlledIap,
// noSymptomRegression. Regressions / sets do not require the checklist.
export const draPhaseRecords = pgTable("dra_phase_records", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // The coach who performed the action (null when the system back-fills
  // an initial Phase 1 placement at intake — current implementation always
  // fills this from the request, so null only appears for legacy rows).
  recordedBy: text("recorded_by"),
  // Null on the initial enrollment record. Otherwise the prior phase value.
  fromPhase: integer("from_phase"),
  toPhase: integer("to_phase").notNull(),
  // "set" (initial enrollment), "promote" (advance), "regress" (drop),
  // "hold" (coach annotation without a phase change).
  action: text("action").notNull(),
  // Snapshot of the criteria the coach confirmed at the time of the
  // promotion: { noDoming: bool, controlledIap: bool, noSymptomRegression: bool }.
  criteriaConfirmed: jsonb("criteria_confirmed"),
  note: text("note"),
  recordedAt: timestamp("recorded_at").defaultNow(),
});
export const insertDraPhaseRecordSchema = createInsertSchema(draPhaseRecords)
  .omit({ id: true, recordedAt: true });
export type DraPhaseRecord = typeof draPhaseRecords.$inferSelect;
export type InsertDraPhaseRecord = z.infer<typeof insertDraPhaseRecordSchema>;

// ── Task #279 — Postpartum DRA doming self-check log ──────────────────────
// One row per in-session "doming/sinking?" affirmation. Athlete-driven; the
// workout UI prompts on core / loaded-core movements when pathway === postpartum
// and writes a row when she answers yes. The row records both the original
// movement and the regressed substitute the engine swapped to (null when no
// regression existed and she only acknowledged the symptom). Coach surfaces a
// rolling 30-day list on the client-detail page so they can spot trends and
// adjust DRA phase / programming.
export const domingFlags = pgTable("doming_flags", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // Workout the prompt fired in. Nullable so an ad-hoc "I felt doming during
  // a non-tracked movement" report from the dashboard still records cleanly.
  workoutLogId: integer("workout_log_id").references(() => workoutLogs.id),
  exerciseId: integer("exercise_id").references(() => exercises.id),
  exerciseName: text("exercise_name").notNull(),
  // "regressed" — engine swapped to a safer variation (regressedTo* set);
  // "acknowledged" — no regression mapping existed, athlete just logged the
  // symptom and was instructed to stop the set.
  action: text("action").notNull(),
  regressedToExerciseId: integer("regressed_to_exercise_id").references(() => exercises.id),
  regressedToExerciseName: text("regressed_to_exercise_name"),
  notes: text("notes"),
  // Task #300 — distinguishes vision-detected (MediaPipe trunk-curvature)
  // from athlete self-report. Defaults to "self_report" so existing rows
  // are preserved. The state-machine `domingDetected` trigger fires on
  // both, but the coach feed uses this to colour-code the timeline.
  source: text("source").default("self_report"),
  recordedAt: timestamp("recorded_at").defaultNow(),
});
export const insertDomingFlagSchema = createInsertSchema(domingFlags)
  .omit({ id: true, recordedAt: true })
  .extend({
    action: z.enum(["regressed", "acknowledged"]),
    source: z.enum(["self_report", "vision"]).optional(),
  });
export type DomingFlag = typeof domingFlags.$inferSelect;
export type InsertDomingFlag = z.infer<typeof insertDomingFlagSchema>;
export const coachBriefings = pgTable("coach_briefings", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  briefingDate: text("briefing_date").notNull(),
  body: text("body").notNull(),
  rosterSnapshot: jsonb("roster_snapshot"),
  generatedAt: timestamp("generated_at").defaultNow(),
}, (t) => [
  unique("coach_briefing_unique").on(t.coachUserId, t.briefingDate),
]);
export const insertCoachBriefingSchema = createInsertSchema(coachBriefings).omit({ id: true, generatedAt: true });
export type CoachBriefing = typeof coachBriefings.$inferSelect;
export type InsertCoachBriefing = z.infer<typeof insertCoachBriefingSchema>;
export const progressionSuggestions = pgTable("progression_suggestions", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  programExerciseId: integer("program_exercise_id"),
  exerciseId: integer("exercise_id").notNull(),
  liftLabel: text("lift_label").notNull(),
  suggestionType: text("suggestion_type").notNull(),
  currentWeight: real("current_weight"),
  currentReps: integer("current_reps"),
  currentSets: integer("current_sets"),
  proposedWeight: real("proposed_weight"),
  proposedReps: integer("proposed_reps"),
  proposedSets: integer("proposed_sets"),
  reasoning: text("reasoning").notNull(),
  confidence: integer("confidence").notNull().default(70),
  status: text("status").notNull().default("pending"),
  edited: boolean("edited").notNull().default(false),
  approvedAt: timestamp("approved_at"),
  appliedAt: timestamp("applied_at"),
  dismissedAt: timestamp("dismissed_at"),
  reEvaluateAfter: timestamp("re_evaluate_after"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  uniqueIndex("progression_suggestion_open_unique")
    .on(t.coachUserId, t.clientUserId, t.exerciseId, t.programExerciseId)
    .where(sql`${t.status} = 'pending'`),
]);
export const insertProgressionSuggestionSchema = createInsertSchema(progressionSuggestions).omit({
  id: true, createdAt: true, approvedAt: true, appliedAt: true, dismissedAt: true,
});
export type ProgressionSuggestion = typeof progressionSuggestions.$inferSelect;
export type InsertProgressionSuggestion = z.infer<typeof insertProgressionSuggestionSchema>;
export const clientProgramTargets = pgTable("client_program_targets", {
  id: serial("id").primaryKey(),
  clientUserId: text("client_user_id").notNull(),
  programExerciseId: integer("program_exercise_id").notNull(),
  weight: real("weight"),
  reps: integer("reps"),
  sets: integer("sets"),
  lastSuggestionId: integer("last_suggestion_id"),
  source: text("source").notNull().default("auto"),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("client_program_target_unique").on(t.clientUserId, t.programExerciseId),
]);
export const insertClientProgramTargetSchema = createInsertSchema(clientProgramTargets).omit({
  id: true, updatedAt: true,
});
export type ClientProgramTarget = typeof clientProgramTargets.$inferSelect;
export type InsertClientProgramTarget = z.infer<typeof insertClientProgramTargetSchema>;

// 2026-12-24 — A coach's progression mode (APRE / VBT / RPE) for ONE athlete
// on one program slot. `program_exercises.progression_mode` belongs to the
// program, and library templates are shared by every athlete on them, so a
// coach tagging her Back Squat APRE-10 must not tag it for everyone else (or
// for the next athlete who starts the template). A row here wins over the
// slot's own mode for this athlete only; `mode` null = she is on RPE even if
// the slot says otherwise. See shared/progression-mode.ts.
export const athleteProgressionModes = pgTable("athlete_progression_modes", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  programExerciseId: integer("program_exercise_id").notNull(),
  mode: text("mode"),
  vbtMvtMps: real("vbt_mvt_mps"),
  vbtTargetVelocityMps: real("vbt_target_velocity_mps"),
  setByUserId: text("set_by_user_id"),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("athlete_progression_mode_unique").on(t.userId, t.programExerciseId),
]);
export type AthleteProgressionMode = typeof athleteProgressionModes.$inferSelect;

// ── Task #267 — Velocity-Based Training data ────────────────────────────────
// Per-rep manually-entered mean concentric velocity samples, used to fit
// the per-user-per-exercise Load-Velocity Profile and to detect acute
// neuromuscular fatigue (mean velocity dropping >10–15% vs baseline at the
// same load). One row per rep on a VBT-opted set.
export const velocitySamples = pgTable("velocity_samples", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  programExerciseId: integer("program_exercise_id"),
  workoutLogId: integer("workout_log_id"),
  setLogId: integer("set_log_id"),
  setNumber: integer("set_number"),
  repNumber: integer("rep_number"),
  weightLb: real("weight_lb").notNull(),
  velocityMps: real("velocity_mps").notNull(),
  recordedAt: timestamp("recorded_at").defaultNow(),
});
export const insertVelocitySampleSchema = createInsertSchema(velocitySamples).omit({ id: true, recordedAt: true });
export type VelocitySample = typeof velocitySamples.$inferSelect;
export type InsertVelocitySample = z.infer<typeof insertVelocitySampleSchema>;

// Cached Load-Velocity Profile per user × exercise. Refit whenever a new
// VBT sample lands. Stores the linear regression of velocity vs weight
// (slope is negative — heavier loads → slower bar speed) plus the
// extrapolated e1RM at the exercise's MVT and a rolling mean velocity used
// as the velocity-drop baseline.
export const loadVelocityProfiles = pgTable("load_velocity_profiles", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  slope: real("slope").notNull(),                    // m/s per lb (negative)
  intercept: real("intercept").notNull(),            // m/s at 0 lb
  rSquared: real("r_squared").notNull(),
  mvtMps: real("mvt_mps").notNull(),                 // MVT used for the fit
  e1RmLb: real("e1rm_lb").notNull(),                 // weight at v = MVT
  baselineVelocityMps: real("baseline_velocity_mps"), // rolling mean used for drop check
  baselineWeightLb: real("baseline_weight_lb"),
  sampleCount: integer("sample_count").notNull(),
  lastComputedAt: timestamp("last_computed_at").defaultNow(),
}, (t) => [
  unique("load_velocity_profile_unique").on(t.userId, t.exerciseId),
]);
export const insertLoadVelocityProfileSchema = createInsertSchema(loadVelocityProfiles).omit({ id: true, lastComputedAt: true });
export type LoadVelocityProfile = typeof loadVelocityProfiles.$inferSelect;
export type InsertLoadVelocityProfile = z.infer<typeof insertLoadVelocityProfileSchema>;
export const clientNotifications = pgTable("client_notifications", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  type: text("type").notNull(),
  message: text("message").notNull(),
  link: text("link"),
  payload: jsonb("payload"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertClientNotificationSchema = createInsertSchema(clientNotifications).omit({
  id: true, createdAt: true, readAt: true,
});
export type ClientNotification = typeof clientNotifications.$inferSelect;
export type InsertClientNotification = z.infer<typeof insertClientNotificationSchema>;

// ── Task #396 — AI Notifications Inbox ─────────────────────────────────────
// Distinct from `client_notifications` (which is a generic event log used by
// auto-deload, session reminders, coach broadcasts, etc.). This table is the
// athlete-facing "Inbox" of proactive AI insights generated server-side from
// existing engines (readiness, progression, nutrition, supplement-correlation,
// PR detection). Categorized so the UI can group + per-category snooze.
//
// Severity ordering used by the dashboard top-insight card and badge colors:
//   high > medium > low > info
//
// Dedup contract: rolling-window only. The generator pipeline calls
// hasRecentAiNotification(userId, category, signalHash, withinDays) before
// inserting, so the same signal can re-fire after the window expires (e.g.
// a protein deficit that returns 10 days later). No DB-level unique
// constraint here — that would permanently suppress repeats. The
// (userId, created_at DESC) index is created in the migration to keep
// per-user list reads fast.
export const AI_NOTIFICATION_CATEGORIES = [
  "training", "recovery", "nutrition", "supplements", "pr", "risk", "goal",
] as const;
export type AiNotificationCategory = typeof AI_NOTIFICATION_CATEGORIES[number];
export const AI_NOTIFICATION_SEVERITIES = ["info", "low", "medium", "high"] as const;
export type AiNotificationSeverity = typeof AI_NOTIFICATION_SEVERITIES[number];

/** Free-form JSON payload attached to an AI notification (engine extras). */
export type AiNotificationPayload = Record<string, unknown>;
/** Snoozed-until ISO timestamps keyed by category. */
export type InboxSnoozedCategories = Partial<Record<AiNotificationCategory, string>>;
export const aiNotifications = pgTable("ai_notifications", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  category: text("category").notNull().$type<AiNotificationCategory>(),
  severity: text("severity").notNull().default("info").$type<AiNotificationSeverity>(),
  headline: text("headline").notNull(),       // short title
  body: text("body").notNull(),               // 1-line context
  sourceSignal: text("source_signal"),        // human-readable provenance
  signalHash: text("signal_hash").notNull(),  // dedup key
  deepLink: text("deep_link"),                // route to open on tap
  payload: jsonb("payload").$type<AiNotificationPayload>(),
  readAt: timestamp("read_at"),
  dismissedAt: timestamp("dismissed_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertAiNotificationSchema = createInsertSchema(aiNotifications).omit({
  id: true, createdAt: true, readAt: true, dismissedAt: true,
});
export type AiNotification = typeof aiNotifications.$inferSelect;
export type InsertAiNotification = z.infer<typeof insertAiNotificationSchema>;
export const nonScaleVictories = pgTable("non_scale_victories", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  payload: jsonb("payload"),
  dedupeKey: text("dedupe_key").notNull(),
  shared: boolean("shared").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  unique("nsv_user_dedupe_unique").on(t.userId, t.dedupeKey),
]);
export const insertNonScaleVictorySchema = createInsertSchema(nonScaleVictories).omit({ id: true, createdAt: true });
export type NonScaleVictory = typeof nonScaleVictories.$inferSelect;
export type InsertNonScaleVictory = z.infer<typeof insertNonScaleVictorySchema>;
export const microSessions = pgTable("micro_sessions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  intent: text("intent").notNull().default("strength"),
  focus: text("focus"),
  equipment: text("equipment").array().notNull(),
  plan: jsonb("plan").notNull(),
  workoutLogId: integer("workout_log_id"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertMicroSessionSchema = createInsertSchema(microSessions).omit({ id: true, createdAt: true, completedAt: true, workoutLogId: true });
export type MicroSession = typeof microSessions.$inferSelect;
export type InsertMicroSession = z.infer<typeof insertMicroSessionSchema>;

// Task #401 — Timing rule attached to a userSupplements row. Resolved by
// the scheduler each day against the athlete's planned workout window /
// bedtime to produce concrete clock times for the day's intakes.
//
// type "clock"        → fire at exact `clockTime` (HH:MM, athlete-local)
// type "preWorkout"   → fire `offsetMin` minutes before next workout
// type "postWorkout"  → fire `offsetMin` minutes after next workout
// type "preSleep"     → fire `offsetMin` minutes before bedtime
// type "withMeal"     → fire at one of the meal anchors (breakfast/lunch/dinner)
export type SupplementTimingRuleType =
  | "clock" | "preWorkout" | "postWorkout" | "preSleep" | "withMeal";
export interface SupplementTimingRule {
  type: SupplementTimingRuleType;
  offsetMin?: number;
  clockTime?: string; // "HH:MM"
  mealAnchor?: "breakfast" | "lunch" | "dinner";
}
export const userSupplements = pgTable("user_supplements", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  dose: text("dose"),
  schedule: text("schedule"),
  timing: text("timing"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  insightText: text("insight_text"),
  insightUpdatedAt: timestamp("insight_updated_at"),
  // Task #272 — weight-based dosing engine (ISSN guidance).
  supplementKey: text("supplement_key"),
  loadingStartDate: text("loading_start_date"),
  overrideDailyDoseG: real("override_daily_dose_g"),
  overrideReason: text("override_reason"),
  overrideSetBy: text("override_set_by"),
  overrideSetAt: timestamp("override_set_at"),
  // Task #401 — rich-catalog linkage + timing rule. catalogKey points to a
  // supplement_catalog row (see below); dosageAmount/Unit + frequencyPerDay
  // describe the dose to log per intake; timingRule is a JSON descriptor
  // resolved by the scheduler into concrete clock times each day.
  catalogKey: text("catalog_key"),
  dosageAmount: real("dosage_amount"),
  dosageUnit: text("dosage_unit"),
  frequencyPerDay: integer("frequency_per_day").default(1),
  timingRule: jsonb("timing_rule").$type<SupplementTimingRule>(),
  createdAt: timestamp("created_at").defaultNow(),
});
export const supplementLogs = pgTable("supplement_logs", {
  id: serial("id").primaryKey(),
  userSupplementId: integer("user_supplement_id").notNull().references(() => userSupplements.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  logDate: text("log_date").notNull(),
  takenAt: timestamp("taken_at").defaultNow(),
}, (t) => [
  unique("supplement_log_daily_unique").on(t.userSupplementId, t.logDate),
]);

// Task #401 — Curated supplement catalog. Server seeds this on boot from
// shared/supplement-evidence.ts so both client (via /api/supplements/catalog)
// and server can read the same canonical records.
export const supplementCatalog = pgTable("supplement_catalog", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  mechanism: text("mechanism").notNull(),
  evidenceGrade: text("evidence_grade").notNull(), // "A" | "B" | "C" | "D"
  typicalDoseText: text("typical_dose_text").notNull(),
  typicalDoseAmount: real("typical_dose_amount"),
  typicalDoseUnit: text("typical_dose_unit"),
  contraindications: text("contraindications").array().notNull().default(sql`'{}'::text[]`),
  citations: text("citations").array().notNull().default(sql`'{}'::text[]`),
  defaultTimingRule: jsonb("default_timing_rule").$type<SupplementTimingRule>(),
  defaultFrequencyPerDay: integer("default_frequency_per_day").notNull().default(1),
  defaultSupplementKey: text("default_supplement_key"), // links to dosing engine when applicable
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Task #401 — Per-intake scheduled logs. Each row is one planned dose for
// a specific user supplement on a specific day, with status transitions:
// pending → taken | skipped | missed. The scheduler materializes these
// each day; the inbox emits one notification per pending row at scheduledAt.
export const supplementIntakeLogs = pgTable("supplement_intake_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  userSupplementId: integer("user_supplement_id").notNull().references(() => userSupplements.id, { onDelete: "cascade" }),
  scheduledFor: text("scheduled_for").notNull(), // YYYY-MM-DD (UTC)
  scheduledAt: timestamp("scheduled_at").notNull(), // resolved clock time
  takenAt: timestamp("taken_at"),
  status: text("status").notNull().default("pending"), // pending | taken | skipped | missed
  doseAmount: real("dose_amount"),
  doseUnit: text("dose_unit"),
  doseLabel: text("dose_label"), // pre-rendered label e.g. "5 g — pre-workout"
  notifiedAt: timestamp("notified_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  unique("supplement_intake_unique").on(t.userSupplementId, t.scheduledFor, t.scheduledAt),
]);
export const insertUserSupplementSchema = createInsertSchema(userSupplements).omit({
  id: true, createdAt: true, insightText: true, insightUpdatedAt: true,
  overrideSetBy: true, overrideSetAt: true,
});
export const insertSupplementLogSchema = createInsertSchema(supplementLogs).omit({ id: true, takenAt: true });
export const insertSupplementCatalogSchema = createInsertSchema(supplementCatalog).omit({ id: true, updatedAt: true });
export const insertSupplementIntakeLogSchema = createInsertSchema(supplementIntakeLogs).omit({
  id: true, createdAt: true, takenAt: true, notifiedAt: true,
});
export type UserSupplement = typeof userSupplements.$inferSelect;
export type InsertUserSupplement = z.infer<typeof insertUserSupplementSchema>;
export type SupplementLog = typeof supplementLogs.$inferSelect;
export type InsertSupplementLog = z.infer<typeof insertSupplementLogSchema>;
export type SupplementCatalog = typeof supplementCatalog.$inferSelect;
export type InsertSupplementCatalog = z.infer<typeof insertSupplementCatalogSchema>;
export type SupplementIntakeLog = typeof supplementIntakeLogs.$inferSelect;
export type InsertSupplementIntakeLog = z.infer<typeof insertSupplementIntakeLogSchema>;

// Task #405 — Goal milestone tracker. An athlete may have multiple
// concurrent goals (distinct from the single onboarding `goalType` on
// userProfiles). Each goal computes its current value automatically
// from existing records — strength via PR/e1RM from set_logs, body
// composition via the latest body_composition row, cardio via the
// latest vo2_test_results row — so the athlete never updates manually.
// Milestones are auto-generated on create (3–5 evenly spaced between
// startValue↔targetValue + startDate↔targetDate) and stamped with
// `hitAt` the first time the computed current value crosses them.
export const goals = pgTable("goals", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // High-level grouping for the UI/celebration card. One of:
  //   "strength" | "bodycomp" | "cardio"
  type: text("type").notNull(),
  // Free-form athlete-facing title, e.g. "Bench 1.5× BW" or "Lose 6 kg".
  title: text("title").notNull(),
  // Resolved-by-server metric key. Each key maps to a specific data
  // source in server/goal-tracker.ts:
  //   • "exercise_e1rm"        → max e1RM across set_logs (needs exerciseId)
  //   • "exercise_top_weight"  → heaviest single set    (needs exerciseId)
  //   • "body_weight_lb"       → latest body_composition.weight
  //   • "body_fat_percent"     → latest body_composition.bodyFatPercent
  //   • "lean_mass_lb"         → latest body_composition.leanMassLb
  //   • "vo2_max"              → latest vo2_test_results.estimatedVo2
  metricKey: text("metric_key").notNull(),
  exerciseId: integer("exercise_id"),
  // Direction the metric must move to "improve". "up" for strength /
  // VO2 / lean mass; "down" for body weight / body fat.
  direction: text("direction").notNull(), // "up" | "down"
  startValue: real("start_value").notNull(),
  targetValue: real("target_value").notNull(),
  startDate: text("start_date").notNull(),   // YYYY-MM-DD
  targetDate: text("target_date").notNull(), // YYYY-MM-DD
  status: text("status").notNull().default("active"), // active | completed | abandoned
  createdAt: timestamp("created_at").defaultNow(),
  completedAt: timestamp("completed_at"),
});
export const goalMilestones = pgTable("goal_milestones", {
  id: serial("id").primaryKey(),
  goalId: integer("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(), // 1..N within the goal
  label: text("label").notNull(),
  targetValue: real("target_value").notNull(),
  targetDate: text("target_date").notNull(), // YYYY-MM-DD
  hitAt: timestamp("hit_at"),
}, (t) => [
  unique("goal_milestone_unique_idx").on(t.goalId, t.idx),
]);
export const insertGoalSchema = createInsertSchema(goals).omit({
  id: true, createdAt: true, completedAt: true, status: true,
});
export const insertGoalMilestoneSchema = createInsertSchema(goalMilestones).omit({
  id: true, hitAt: true,
});
export type Goal = typeof goals.$inferSelect;
export type InsertGoal = z.infer<typeof insertGoalSchema>;
export type GoalMilestone = typeof goalMilestones.$inferSelect;
export type InsertGoalMilestone = z.infer<typeof insertGoalMilestoneSchema>;
export const messageThreads = pgTable("message_threads", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  clientUserId: text("client_user_id").notNull(),
  subject: text("subject"),
  status: text("status").notNull().default("escalated"),
  origin: text("origin").notNull().default("client"),
  broadcastId: integer("broadcast_id"),
  classification: text("classification"),
  classificationReason: text("classification_reason"),
  lastMessageAt: timestamp("last_message_at").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});
export const clientMessages = pgTable("client_messages", {
  id: serial("id").primaryKey(),
  threadId: integer("thread_id").notNull().references(() => messageThreads.id, { onDelete: "cascade" }),
  senderRole: text("sender_role").notNull(),
  body: text("body").notNull(),
  isAiDraft: boolean("is_ai_draft").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertMessageThreadSchema = createInsertSchema(messageThreads).omit({
  id: true, createdAt: true, lastMessageAt: true,
});
export const insertClientMessageSchema = createInsertSchema(clientMessages).omit({
  id: true, createdAt: true,
});
export type MessageThread = typeof messageThreads.$inferSelect;
export type InsertMessageThread = z.infer<typeof insertMessageThreadSchema>;
export type ClientMessage = typeof clientMessages.$inferSelect;
export type InsertClientMessage = z.infer<typeof insertClientMessageSchema>;
export const broadcasts = pgTable("broadcasts", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  audience: text("audience").notNull(),
  audienceClientIds: text("audience_client_ids").array().notNull(),
  body: text("body").notNull(),
  recipientCount: integer("recipient_count").notNull(),
  sentAt: timestamp("sent_at").defaultNow(),
});
export const broadcastDeliveries = pgTable("broadcast_deliveries", {
  id: serial("id").primaryKey(),
  broadcastId: integer("broadcast_id").notNull().references(() => broadcasts.id, { onDelete: "cascade" }),
  clientUserId: text("client_user_id").notNull(),
  openedAt: timestamp("opened_at"),
  repliedAt: timestamp("replied_at"),
  replyThreadId: integer("reply_thread_id"),
}, (t) => [
  unique("broadcast_delivery_unique").on(t.broadcastId, t.clientUserId),
]);
export const insertBroadcastSchema = createInsertSchema(broadcasts).omit({
  id: true, sentAt: true,
});
export type Broadcast = typeof broadcasts.$inferSelect;
export type InsertBroadcast = z.infer<typeof insertBroadcastSchema>;

// =============================================================================
// Clinical assessments (NASM OPT, FMS, PAR-Q+, Y-Balance, ROM, Adaptive)
// =============================================================================
export const clinicalAssessments = pgTable("clinical_assessments", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  assessmentType: text("assessment_type").notNull(),
  resultJson: jsonb("result_json").notNull(),
  contraindications: text("contraindications").array().notNull().default(sql`ARRAY[]::text[]`),
  hasDisqualifier: boolean("has_disqualifier").notNull().default(false),
  acknowledgedByCoach: boolean("acknowledged_by_coach").notNull().default(false),
  // When the coach pressed the acknowledge button + which coach user did it.
  // Both are set together in `acknowledgeAssessmentDisqualifier` and cleared
  // back to null when the athlete saves a new (unacknowledged) submission.
  acknowledgedAt: timestamp("acknowledged_at"),
  acknowledgedByUserId: text("acknowledged_by_user_id"),
  // Free-form note the coach wrote when recording clearance. Optional but
  // important for liability — captures *why* the coach felt comfortable
  // releasing the medical-clearance gate. Surfaced on both the coach
  // client-detail audit list and the athlete's own assessments page so
  // both sides see the same record.
  clearanceNote: text("clearance_note"),
  status: text("status").notNull().default("complete"),
  // "ai_vision" | "manual" | "coach_acknowledgement" — captured so coaches
  // can see how the row was built. "coach_acknowledgement" is only used on
  // history snapshots written when a coach clears a PAR-Q+ flag.
  capturedVia: text("captured_via").notNull().default("manual"),
  // Stamped when the athlete agrees to the medical / educational disclaimer
  // before saving an assessment. Required to enforce that the user actively
  // acknowledged the limits of self-assessment for this version.
  acceptedDisclaimerAt: timestamp("accepted_disclaimer_at"),
  completedAt: timestamp("completed_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("clinical_assessment_user_type_unique").on(t.userId, t.assessmentType),
]);
export const insertClinicalAssessmentSchema = createInsertSchema(clinicalAssessments).omit({
  id: true, completedAt: true, updatedAt: true,
});
export type ClinicalAssessment = typeof clinicalAssessments.$inferSelect;
export type InsertClinicalAssessment = z.infer<typeof insertClinicalAssessmentSchema>;

// Append-only history. Every save snapshots the prior live row here so we
// keep a versioned audit trail. The current row stays in `clinical_assessments`
// (preserving the unique-per-type constraint) and `version` is monotonic per
// (user, assessmentType).
export const clinicalAssessmentHistory = pgTable("clinical_assessment_history", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  assessmentType: text("assessment_type").notNull(),
  version: integer("version").notNull(),
  resultJson: jsonb("result_json").notNull(),
  contraindications: text("contraindications").array().notNull().default(sql`ARRAY[]::text[]`),
  hasDisqualifier: boolean("has_disqualifier").notNull().default(false),
  status: text("status").notNull().default("complete"),
  capturedVia: text("captured_via").notNull().default("manual"),
  acceptedDisclaimerAt: timestamp("accepted_disclaimer_at"),
  // For "coach_acknowledgement" snapshots: the coach who recorded the
  // clearance and any free-form note they wrote. Stored as explicit columns
  // (not just inside resultJson) so the audit-history list can render
  // without parsing JSON, and so we can surface notes on the athlete side.
  acknowledgedByUserId: text("acknowledged_by_user_id"),
  clearanceNote: text("clearance_note"),
  recordedAt: timestamp("recorded_at").defaultNow(),
});
export type ClinicalAssessmentHistory = typeof clinicalAssessmentHistory.$inferSelect;

// ============================================================================
// Bulk Client Import Wizard (Task #16)
// ============================================================================

export const CLIENT_IMPORT_STATUS = [
  "draft",         // wizard started, no file yet
  "uploaded",      // file parsed
  "mapped",        // columns mapped (auto or manual)
  "scheduled",     // groups assigned + sends queued
  "sending",       // scheduler is processing
  "completed",     // all rows processed
] as const;
export type ClientImportStatus = typeof CLIENT_IMPORT_STATUS[number];
export const CLIENT_IMPORT_SOURCE = ["csv", "xlsx", "google_sheet"] as const;
export type ClientImportSource = typeof CLIENT_IMPORT_SOURCE[number];
export const CLIENT_IMPORT_GROUPS = ["A", "B", "C"] as const;
export type ClientImportGroup = typeof CLIENT_IMPORT_GROUPS[number];
export const CLIENT_IMPORT_ROW_STATUS = [
  "pending",       // not yet sent
  "scheduled",     // queued for staggered send
  "sending",
  "sent",          // SMS dispatched (or preview-logged)
  "opened",        // magic link tapped
  "activated",     // user signed up + joined roster
  "failed",
  "skipped",
] as const;
export type ClientImportRowStatus = typeof CLIENT_IMPORT_ROW_STATUS[number];

// Canonical fields the wizard maps to. AI returns confidence per field.
export const CLIENT_IMPORT_FIELDS = [
  "firstName",
  "lastName",
  "fullName",
  "email",
  "phone",
  "goal",
  "notes",
  "historicalProgram",
] as const;
export type ClientImportField = typeof CLIENT_IMPORT_FIELDS[number];
export const clientImports = pgTable("client_imports", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  status: text("status").notNull().default("draft"),
  source: text("source"),
  fileName: text("file_name"),
  sourceUrl: text("source_url"),
  // First row = header, subsequent rows = data. Stored as raw 2D array of strings.
  rawHeaders: text("raw_headers").array(),
  rawSampleRows: jsonb("raw_sample_rows"),  // first 5 rows for AI preview
  totalRows: integer("total_rows").notNull().default(0),
  // mapping: { firstName: { sourceColumn: "First", confidence: 0.95 }, ... }
  mapping: jsonb("mapping"),
  // Group send schedule: { A: { scheduledAt: ISO, sentCount }, B:..., C:... }
  scheduleConfig: jsonb("schedule_config"),
  smsTemplate: text("sms_template"),
  brandName: text("brand_name"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export const clientImportRows = pgTable("client_import_rows", {
  id: serial("id").primaryKey(),
  importId: integer("import_id").notNull(),
  rowIndex: integer("row_index").notNull(),
  raw: jsonb("raw").notNull(),                 // {colName: value, ...}
  // Mapped to canonical fields
  firstName: text("first_name"),
  lastName: text("last_name"),
  email: text("email"),
  phone: text("phone"),
  goal: text("goal"),
  notes: text("notes"),
  historicalProgram: text("historical_program"),
  // AI-translated workout JSON (optional)
  translatedProgramJson: jsonb("translated_program_json"),
  group: text("group"),                         // A | B | C | null
  status: text("status").notNull().default("pending"),
  scheduledAt: timestamp("scheduled_at"),
  magicLinkJti: text("magic_link_jti"),         // JWT id, single-use
  magicLinkExpiresAt: timestamp("magic_link_expires_at"),
  sentAt: timestamp("sent_at"),
  openedAt: timestamp("opened_at"),
  activatedAt: timestamp("activated_at"),
  activatedUserId: text("activated_user_id"),
  smsError: text("sms_error"),
  previewBody: text("preview_body"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  unique("client_import_row_unique").on(t.importId, t.rowIndex),
]);

// Magic-link revocation/usage tracking. JWT carries jti + importRowId.
export const magicLinkTokens = pgTable("magic_link_tokens", {
  id: serial("id").primaryKey(),
  jti: text("jti").notNull().unique(),
  importRowId: integer("import_row_id").notNull(),
  coachUserId: text("coach_user_id").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  usedByUserId: text("used_by_user_id"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertClientImportSchema = createInsertSchema(clientImports).omit({
  id: true, createdAt: true, updatedAt: true,
});
export const insertClientImportRowSchema = createInsertSchema(clientImportRows).omit({
  id: true, createdAt: true,
});
export const insertMagicLinkTokenSchema = createInsertSchema(magicLinkTokens).omit({
  id: true, createdAt: true,
});
export type ClientImport = typeof clientImports.$inferSelect;
export type InsertClientImport = z.infer<typeof insertClientImportSchema>;
export type ClientImportRow = typeof clientImportRows.$inferSelect;
export type InsertClientImportRow = z.infer<typeof insertClientImportRowSchema>;
export type MagicLinkToken = typeof magicLinkTokens.$inferSelect;
export type InsertMagicLinkToken = z.infer<typeof insertMagicLinkTokenSchema>;
export const VIDEO_AUDIT_STATUS = ["pending", "analyzing", "ready", "sent", "failed"] as const;
export type VideoAuditStatus = typeof VIDEO_AUDIT_STATUS[number];
export const videoAudits = pgTable("video_audits", {
  id: serial("id").primaryKey(),
  athleteUserId: text("athlete_user_id").notNull(),
  coachUserId: text("coach_user_id"),
  exerciseName: text("exercise_name").notNull(),
  weightLb: real("weight_lb"),
  reps: integer("reps"),
  videoDurationSec: real("video_duration_sec"),
  athleteNote: text("athlete_note"),
  status: text("status").notNull().default("pending"),
  thumbnailDataUrl: text("thumbnail_data_url"),
  angleSeriesJson: jsonb("angle_series_json"),
  reportJson: jsonb("report_json"),
  coachReportJson: jsonb("coach_report_json"),
  confidence: integer("confidence"),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at").defaultNow(),
  readyAt: timestamp("ready_at"),
  sentAt: timestamp("sent_at"),
  athleteSeenAt: timestamp("athlete_seen_at"),
});
export const insertVideoAuditSchema = createInsertSchema(videoAudits).omit({
  id: true, createdAt: true, readyAt: true, sentAt: true, athleteSeenAt: true,
});
export type VideoAudit = typeof videoAudits.$inferSelect;
export type InsertVideoAudit = z.infer<typeof insertVideoAuditSchema>;
export const ASSESSMENT_TYPES = [
  "nasm_opt",
  "fms",
  "parq_plus",
  "y_balance",
  "rom",
  "adaptive",
] as const;
export type AssessmentType = typeof ASSESSMENT_TYPES[number];
export type BroadcastDelivery = typeof broadcastDeliveries.$inferSelect;

// ── Wearables & biometrics ────────────────────────────────────────────────────
export const WEARABLE_PROVIDERS = ["garmin", "whoop", "oura", "withings", "strava", "fitbit", "healthkit", "manual"] as const;
export type WearableProvider = typeof WEARABLE_PROVIDERS[number];
export const wearableConnections = pgTable("wearable_connections", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  provider: text("provider").notNull(),
  status: text("status").notNull().default("connected"), // connected | disconnected | error
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at"),
  externalUserId: text("external_user_id"),
  lastSyncAt: timestamp("last_sync_at"),
  lastError: text("last_error"),
  // Tracks the last *successful* sync timestamp separately from lastSyncAt so
  // the coach dashboard can show "Wearable sync failing — last good sync 3h
  // ago" even after several failed retries have updated lastSyncAt.
  lastSuccessfulSyncAt: timestamp("last_successful_sync_at"),
  // Optional human-readable device label captured from the provider profile
  // (e.g. "WHOOP 4.0", "Garmin Forerunner 965"). Falls back to provider label
  // when null.
  deviceLabel: text("device_label"),
  // First-connect 7-day backfill status: null = no backfill needed,
  // "running" = in progress, "complete" = done, "failed" = errored.
  backfillStatus: text("backfill_status"),
  backfillRequestedAt: timestamp("backfill_requested_at"),
  backfillCompletedAt: timestamp("backfill_completed_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  unique("wearable_user_provider").on(t.userId, t.provider),
]);
export const insertWearableConnectionSchema = createInsertSchema(wearableConnections).omit({ id: true, createdAt: true });
export type WearableConnection = typeof wearableConnections.$inferSelect;
export type InsertWearableConnection = z.infer<typeof insertWearableConnectionSchema>;

// Source-of-truth preferences: when an athlete has multiple wearables, this
// table records which provider they want to trust per-metric. Surfaced once
// when a conflict is first detected and editable from /connections after.
export const WEARABLE_METRICS = ["steps", "heart_rate", "sleep"] as const;
export type WearableMetric = typeof WEARABLE_METRICS[number];
export const wearableMetricPreferences = pgTable("wearable_metric_preferences", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  metric: text("metric").notNull(), // steps | heart_rate | sleep
  provider: text("provider").notNull(), // garmin | whoop | healthkit | manual
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("wearable_metric_pref_user_metric").on(t.userId, t.metric),
]);
export const insertWearableMetricPreferenceSchema = createInsertSchema(wearableMetricPreferences).omit({ id: true, updatedAt: true });
export type WearableMetricPreference = typeof wearableMetricPreferences.$inferSelect;
export type InsertWearableMetricPreference = z.infer<typeof insertWearableMetricPreferenceSchema>;
export const biometrics = pgTable("biometrics", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  source: text("source").notNull(), // garmin | whoop | healthkit | manual
  recordedDate: text("recorded_date").notNull(), // YYYY-MM-DD
  hrvMs: real("hrv_ms"),
  restingHrBpm: integer("resting_hr_bpm"),
  sleepHours: real("sleep_hours"),
  recoveryScore: integer("recovery_score"), // 0-100
  // Task #454 — Withings + Fitbit additions. Withings populates BP +
  // weight + body-fat %; Fitbit populates steps. Body-comp rows for
  // Withings still land in body_composition (the page reads from there);
  // these columns let downstream surfaces (dashboard summary, recovery
  // engine) read the latest reading without joining a second table.
  bpSystolic: integer("bp_systolic"),
  bpDiastolic: integer("bp_diastolic"),
  weightLb: real("weight_lb"),
  bodyFatPercent: real("body_fat_percent"),
  // Daily step count, populated by Fitbit (and any future step-source
  // provider). Optional; falls back to null when the provider doesn't
  // report steps.
  steps: integer("steps"),
  raw: jsonb("raw"),
  syncedAt: timestamp("synced_at").defaultNow(),
}, (t) => [
  unique("biometrics_user_date_source").on(t.userId, t.recordedDate, t.source),
]);
export const insertBiometricSchema = createInsertSchema(biometrics).omit({ id: true, syncedAt: true });
export type Biometric = typeof biometrics.$inferSelect;
export type InsertBiometric = z.infer<typeof insertBiometricSchema>;

// ── Task #398 — Sleep Optimization Hub ────────────────────────────────────────
// Per-night sleep record. Wearable-sourced rows are written by the wearables
// sync (durationHours derived from biometrics.sleepHours, stages from raw
// payload when available); manual rows are written by the athlete from the
// /sleep page when no wearable is connected. The (userId, date) unique
// constraint guarantees one canonical row per night regardless of source —
// wearable rows overwrite manual rows when they arrive.
export type SleepStages = {
  deepMin?: number;
  remMin?: number;
  lightMin?: number;
  awakeMin?: number;
};
export type SleepHygieneChecklist = Record<string, boolean>;
export const sleepLogs = pgTable("sleep_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  date: text("date").notNull(),                    // YYYY-MM-DD (night-of date)
  source: text("source").notNull(),                // wearable | manual
  durationHours: real("duration_hours"),
  bedtime: text("bedtime"),                        // HH:MM (athlete-local)
  waketime: text("waketime"),                      // HH:MM (athlete-local)
  qualityRating: integer("quality_rating"),        // 1-5 (manual only)
  hrvMs: real("hrv_ms"),                           // morning HRV when available
  stages: jsonb("stages").$type<SleepStages>(),
  hygiene: jsonb("hygiene").$type<SleepHygieneChecklist>(),
  hygieneScore: integer("hygiene_score"),          // 0-100, derived from hygiene
  score: integer("score"),                         // 0-100 composite sleep score
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("sleep_logs_user_date").on(t.userId, t.date),
]);
export const insertSleepLogSchema = createInsertSchema(sleepLogs).omit({
  id: true, createdAt: true, updatedAt: true,
});
export type SleepLog = typeof sleepLogs.$inferSelect;
export type InsertSleepLog = z.infer<typeof insertSleepLogSchema>;

// ── Trainer billing dunning history (D0/D3/D7 reminders) ──────────────────────
export const billingDunningEvents = pgTable("billing_dunning_events", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  stripeInvoiceId: text("stripe_invoice_id"),
  dayOffset: integer("day_offset").notNull(), // 0, 3, 7
  notifiedAt: timestamp("notified_at").defaultNow(),
}, (t) => [
  unique("dunning_coach_invoice_day").on(t.coachUserId, t.stripeInvoiceId, t.dayOffset),
]);
export const insertBillingDunningEventSchema = createInsertSchema(billingDunningEvents).omit({ id: true, notifiedAt: true });
export type BillingDunningEvent = typeof billingDunningEvents.$inferSelect;
export type InsertBillingDunningEvent = z.infer<typeof insertBillingDunningEventSchema>;

// ── Stripe webhook event idempotency ──────────────────────────────────────────
// Stripe retries the same event id on transient failures and may re-deliver
// hours later. Persist processed event ids so dedupe survives restarts and
// replicas — an in-memory Set alone would re-apply events after a redeploy.
export const stripeProcessedEvents = pgTable("stripe_processed_events", {
  eventId: text("event_id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
});
export const insertStripeProcessedEventSchema = createInsertSchema(stripeProcessedEvents).omit({ processedAt: true });
export type StripeProcessedEvent = typeof stripeProcessedEvents.$inferSelect;
export type InsertStripeProcessedEvent = z.infer<typeof insertStripeProcessedEventSchema>;

// Athlete billing tier catalogue. Single source of truth shared by the
// pricing page, profile billing card, and server-side feature gating.
// `monthlyCents` / `yearlyCents` are the *display* prices — actual Stripe
// charges are driven by env-configured price ids in stripe-service.ts.
export const ATHLETE_TIERS = [
  {
    id: "free", name: "Free",
    monthlyCents: 0, yearlyCents: 0, lifetimeCents: null,
    blurb: "Workout logging + 1RM tracker — get the habit going.",
  },
  {
    id: "starter", name: "Starter",
    monthlyCents: 799, yearlyCents: 5900, lifetimeCents: null,
    blurb: "Adds nutrition logging + macro coaching for casual lifters.",
  },
  {
    id: "pro", name: "Pro",
    monthlyCents: 1499, yearlyCents: 11900, lifetimeCents: null,
    blurb: "AI program generation, analytics, body recomp + 30 form checks/day.",
    popular: true,
  },
  {
    id: "elite", name: "Elite",
    monthlyCents: 2999, yearlyCents: 23900, lifetimeCents: null,
    blurb: "Unlimited AI Video Coach + Spotter mode + priority analysis (150/day, $0.30 overage).",
  },
  {
    id: "lifetime", name: "Lifetime",
    monthlyCents: null, yearlyCents: null, lifetimeCents: 24900,
    blurb: "One-time payment. All Pro features forever — no subscription.",
  },
] as const;
export type AthleteTierId = typeof ATHLETE_TIERS[number]["id"];

// Coach billing tier catalogue — per-active-client tiers with pooled AI usage.
// "Active client" = client who logged a workout in the last 14 days. Inactive
// invites do not count against `activeClientCap`. `pooledAiCap` is the
// trailing-30-day cap on AI Video Coach analyses run by any client of the
// coach. Overage above the cap bills to the coach via Stripe at
// `overageCents` per analysis.
export const COACH_TIERS = [
  {
    id: "solo", name: "Solo",
    monthlyCents: 3900, yearlyCents: 39000,
    activeClientCap: 5, pooledAiCap: 0, overageCents: 0,
    extraSeatCents: 0,
    blurb: "Solo coaches with up to 5 active clients. Clients self-upgrade for AI Video Coach.",
  },
  {
    id: "studio", name: "Studio",
    monthlyCents: 9900, yearlyCents: 99000,
    activeClientCap: 20, pooledAiCap: 300, overageCents: 40,
    extraSeatCents: 0,
    blurb: "Growing rosters with 20 active clients + 300 pooled AI analyses ($0.40 overage).",
    popular: true,
  },
  {
    id: "pro", name: "Pro",
    monthlyCents: 24900, yearlyCents: 249000,
    activeClientCap: 75, pooledAiCap: 1500, overageCents: 30,
    extraSeatCents: 0,
    blurb: "Established gyms with 75 active clients + 1,500 pooled analyses ($0.30 overage).",
  },
  {
    id: "agency", name: "Agency",
    monthlyCents: 59900, yearlyCents: 599000,
    activeClientCap: 75, pooledAiCap: 5000, overageCents: 20,
    extraSeatCents: 500, // $5/extra-seat/month above the 75-active base
    blurb: "Agencies & teams. 75+ active ($5/extra-seat) + 5,000 pooled analyses ($0.20 overage).",
  },
] as const;
export type CoachTierId = typeof COACH_TIERS[number]["id"];

// Legacy coach tiers retained for grandfathering: coaches who subscribed
// before the new pricing keep their old plan name and slot cap until they
// manually upgrade to a new tier. Lookup keyed by old `billing_tier` value.
export const LEGACY_COACH_TIERS: Record<string, { name: string; clientSlots: number }> = {
  starter: { name: "Starter (Legacy)", clientSlots: 5 },
  professional: { name: "Professional (Legacy)", clientSlots: 25 },
  elite: { name: "Elite (Legacy)", clientSlots: 100 },
  enterprise: { name: "Enterprise (Legacy)", clientSlots: 9999 },
};

// Backwards-compat alias so existing imports of TRAINER_TIERS still resolve to
// the active coach catalogue while we migrate the rest of the codebase.
export const TRAINER_TIERS = COACH_TIERS;
export type TrainerTierId = CoachTierId;

// Active-client window: a client counts as "active" if they completed a
// workout in the trailing N days. Used by both the slot-enforcement check
// and the billing dashboard display.
export const COACH_ACTIVE_CLIENT_WINDOW_DAYS = 14;

// ── Affiliate program ────────────────────────────────────────────────────────
// Auto-enrolled on first paid subscription. Every paying user gets an
// affiliate row with a personal code (e.g. AITHOS-MIKE) and a referral link.
//
// Tier auto-promotes by active-referral count:
//   bronze    0–9     30%
//   silver    10–24   35%
//   gold      25–74   40%
//   platinum  75+ or vetted creator  50%
// Coaches on Studio+ earn a special 25% LIFETIME override on athlete refs
// (in place of the standard 30% / 12mo). Sub-affiliates pay 5% override.
// Lifetime referral = $40 one-time; converted Pro trial = $10 bonus.
export const AFFILIATE_TIERS = [
  { id: "bronze",   name: "Bronze",   minReferrals: 0,  ratePct: 30 },
  { id: "silver",   name: "Silver",   minReferrals: 10, ratePct: 35 },
  { id: "gold",     name: "Gold",     minReferrals: 25, ratePct: 40 },
  { id: "platinum", name: "Platinum", minReferrals: 75, ratePct: 50 },
] as const;
export type AffiliateTierId = typeof AFFILIATE_TIERS[number]["id"];

// 60-day attribution window. Stripe Connect requires a 30-day clawback.
export const AFFILIATE_COOKIE_DAYS = 60;
export const AFFILIATE_CLAWBACK_DAYS = 30;
export const AFFILIATE_RECURRING_MONTHS = 12;        // standard recurring window
export const AFFILIATE_COACH_LIFETIME_PCT = 25;      // Studio+ coach → athlete override
export const AFFILIATE_SUBAFFILIATE_PCT = 5;         // 2nd-tier override
export const AFFILIATE_LIFETIME_BONUS_CENTS = 4000;  // $40 per Lifetime Pass referral
export const AFFILIATE_TRIAL_BONUS_CENTS = 1000;     // $10 per converted trial
export const AFFILIATE_REFERRED_DISCOUNT_PCT = 20;   // 20% off first 3 months
export const AFFILIATE_REFERRED_DURATION_MONTHS = 3;
export const AFFILIATE_PAYOUT_MIN_CENTS = 2500;      // $25 minimum payout

// W-9 / W-8BEN tax form gates for payouts. We collect minimal info on file
// so 1099 prep is sane; SSN/EIN is encrypted at rest with AES-256-GCM
// (see server/affiliate-service.ts → encryptTaxId).
export const AFFILIATE_TAX_FORM_TYPES = ["w9", "w8ben"] as const;
export type AffiliateTaxFormType = typeof AFFILIATE_TAX_FORM_TYPES[number];
export const affiliates = pgTable("affiliates", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().unique(),
  code: text("code").notNull().unique(),
  tier: text("tier").notNull().default("bronze"),     // AffiliateTierId
  referredByAffiliateId: integer("referred_by_affiliate_id"),
  status: text("status").notNull().default("active"), // active | disabled
  isCoach: boolean("is_coach").notNull().default(false),
  // Stripe Connect Express
  stripeAccountId: text("stripe_account_id"),
  payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
  detailsSubmitted: boolean("details_submitted").notNull().default(false),
  // Cached aggregates (reconciled on commission write + payout run)
  totalEarningsCents: integer("total_earnings_cents").notNull().default(0),
  pendingCents: integer("pending_cents").notNull().default(0),
  paidCents: integer("paid_cents").notNull().default(0),
  activeReferralCount: integer("active_referral_count").notNull().default(0),
  vetted: boolean("vetted").notNull().default(false), // manual platinum bump
  // Tax info (W-9 for US, W-8BEN for non-US). taxIdEncrypted stores the
  // SSN/EIN/foreign TIN encrypted; never read into the API surface. Payouts
  // are gated on `taxClearedAt` being set.
  taxFormType: text("tax_form_type"),                 // AffiliateTaxFormType
  taxLegalName: text("tax_legal_name"),
  taxAddress: text("tax_address"),
  taxCountry: text("tax_country"),                    // ISO 3166-1 alpha-2
  taxClassification: text("tax_classification"),      // individual | sole_prop | llc | corp | partnership | foreign_individual | foreign_entity
  taxIdEncrypted: text("tax_id_encrypted"),
  // The W-9 / W-8BEN both require the affiliate to attest "under penalty
  // of perjury" that the info is true. Stored as a captured timestamp
  // (vs. boolean) so we have the legal evidence trail. Submission is
  // rejected and `taxClearedAt` is never set unless this is captured.
  taxCertifiedAt: timestamp("tax_certified_at"),
  taxClearedAt: timestamp("tax_cleared_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export const insertAffiliateSchema = createInsertSchema(affiliates).omit({ id: true, createdAt: true, updatedAt: true });
export type Affiliate = typeof affiliates.$inferSelect;
export type InsertAffiliate = z.infer<typeof insertAffiliateSchema>;
export const referralClicks = pgTable("referral_clicks", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  affiliateId: integer("affiliate_id"),
  ipHash: text("ip_hash"),
  userAgent: text("user_agent"),
  landingPath: text("landing_path"),
  referer: text("referer"),
  // Optional sub-ID (e.g. campaign tag from `?sid=spring2026`). Lets one
  // affiliate split traffic across creatives/channels and aggregate
  // performance per campaign without burning new codes.
  subId: text("sub_id"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertReferralClickSchema = createInsertSchema(referralClicks).omit({ id: true, createdAt: true });
export type ReferralClick = typeof referralClicks.$inferSelect;
export type InsertReferralClick = z.infer<typeof insertReferralClickSchema>;

// Pre-signup pending attribution keyed by anonymous browser session id stored
// in the `volt_aff_session` cookie. On first authenticated request after
// signup we resolve `sessionId → userId` and create a real attributedSignup.
export const pendingAttributions = pgTable("pending_attributions", {
  id: serial("id").primaryKey(),
  sessionId: text("session_id").notNull().unique(),
  affiliateId: integer("affiliate_id").notNull(),
  code: text("code").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertPendingAttributionSchema = createInsertSchema(pendingAttributions).omit({ id: true, createdAt: true });
export type PendingAttribution = typeof pendingAttributions.$inferSelect;
export type InsertPendingAttribution = z.infer<typeof insertPendingAttributionSchema>;

// One per (referredUserId) — once attributed, locked in for life. firstPaidAt
// flips on the first commission event so trial-bonus / 12mo window can anchor.
export const attributedSignups = pgTable("attributed_signups", {
  id: serial("id").primaryKey(),
  affiliateId: integer("affiliate_id").notNull(),
  referredUserId: text("referred_user_id").notNull().unique(),
  sourceCode: text("source_code").notNull(),
  // Sub-ID copied off the original click cookie/QS so reporting can roll
  // signups + paid conversions up by campaign without losing the link.
  subId: text("sub_id"),
  attributedAt: timestamp("attributed_at").defaultNow().notNull(),
  firstPaidAt: timestamp("first_paid_at"),
  trialBonusPaidAt: timestamp("trial_bonus_paid_at"),
  churnedAt: timestamp("churned_at"),
  active: boolean("active").notNull().default(true),
});
export const insertAttributedSignupSchema = createInsertSchema(attributedSignups).omit({ id: true, attributedAt: true });
export type AttributedSignup = typeof attributedSignups.$inferSelect;
export type InsertAttributedSignup = z.infer<typeof insertAttributedSignupSchema>;

// Each row is one ledger entry. Idempotency: (sourceInvoiceId, kind) is unique
// so Stripe webhook re-deliveries can never double-credit. `payableAt` =
// createdAt + clawback window — payouts only sweep entries past that anchor.
export const commissionEvents = pgTable("commission_events", {
  id: serial("id").primaryKey(),
  affiliateId: integer("affiliate_id").notNull(),
  attributedSignupId: integer("attributed_signup_id"),
  kind: text("kind").notNull(),  // recurring | lifetime | trial_bonus | override
  amountCents: integer("amount_cents").notNull(),
  basisCents: integer("basis_cents").notNull().default(0), // gross sub revenue this is computed from
  ratePct: integer("rate_pct").notNull().default(0),
  monthIndex: integer("month_index"),               // 1..12 for recurring window
  sourceInvoiceId: text("source_invoice_id"),
  sourceCustomerId: text("source_customer_id"),
  parentCommissionId: integer("parent_commission_id"), // for sub-affiliate overrides
  status: text("status").notNull().default("pending"), // pending | clawed_back | paid
  payableAt: timestamp("payable_at").notNull(),
  paidAt: timestamp("paid_at"),
  payoutId: integer("payout_id"),
  note: text("note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  unique("commission_invoice_kind").on(t.sourceInvoiceId, t.kind),
]);
export const insertCommissionEventSchema = createInsertSchema(commissionEvents).omit({ id: true, createdAt: true });
export type CommissionEvent = typeof commissionEvents.$inferSelect;
export type InsertCommissionEvent = z.infer<typeof insertCommissionEventSchema>;
export const affiliatePayouts = pgTable("affiliate_payouts", {
  id: serial("id").primaryKey(),
  affiliateId: integer("affiliate_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("pending"), // pending | paid | failed
  stripeTransferId: text("stripe_transfer_id"),
  periodStart: timestamp("period_start").notNull(),
  periodEnd: timestamp("period_end").notNull(),
  failureReason: text("failure_reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  paidAt: timestamp("paid_at"),
});
export const insertAffiliatePayoutSchema = createInsertSchema(affiliatePayouts).omit({ id: true, createdAt: true });
export type AffiliatePayout = typeof affiliatePayouts.$inferSelect;
export type InsertAffiliatePayout = z.infer<typeof insertAffiliatePayoutSchema>;

// Marketing leads — emails captured from the public landing page (and other
// public capture surfaces). Deduplicated on lowercased email.
export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  source: text("source").notNull().default("landing"), // landing | affiliate | pricing | other
  meta: jsonb("meta"),
  capturedAt: timestamp("captured_at").defaultNow().notNull(),
});
export const insertLeadSchema = createInsertSchema(leads).omit({ id: true, capturedAt: true }).extend({
  email: z.string().email().max(254),
  source: z.string().max(40).optional(),
});
export type Lead = typeof leads.$inferSelect;
export type InsertLead = z.infer<typeof insertLeadSchema>;

// Athletes can bookmark coaches for later reference.
// Separate from joining a coach's roster — just a save/wishlist action.
export const savedCoaches = pgTable("saved_coaches", {
  id: serial("id").primaryKey(),
  athleteUserId: text("athlete_user_id").notNull(),
  coachUserId: text("coach_user_id").notNull(),
  savedAt: timestamp("saved_at").defaultNow(),
}, (t) => [
  unique("saved_coach_unique").on(t.athleteUserId, t.coachUserId),
]);
export const insertSavedCoachSchema = createInsertSchema(savedCoaches).omit({ id: true, savedAt: true });
export type SavedCoach = typeof savedCoaches.$inferSelect;
export type InsertSavedCoach = z.infer<typeof insertSavedCoachSchema>;

// Session/event bookings between coach and athlete.
// Athletes can request a session, OR coaches can proactively schedule any of
// the supported event types from /coach/schedule.
// type: "online" | "inperson" (legacy, treated as virtual_training/inperson_training)
//     | "virtual_training" | "inperson_training"
//     | "checkin" | "onboarding" | "consultation"
// status: "requested" (athlete-requested, awaiting coach) | "confirmed" | "declined" | "completed" | "cancelled"
// paymentStatus: "unpaid" (default) | "paid" | "refunded"
// coachInitiated: true if scheduled by the coach from /coach/schedule (skips
//   the requested→confirmed dance and starts as "confirmed").
export const coachSessions = pgTable("coach_sessions", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  athleteUserId: text("athlete_user_id").notNull(),
  type: text("type").notNull().default("online"),
  status: text("status").notNull().default("requested"),
  note: text("note"),
  scheduledAt: timestamp("scheduled_at"),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  meetingUrl: text("meeting_url"),
  location: text("location"),
  coachInitiated: boolean("coach_initiated").notNull().default(false),
  rateCents: integer("rate_cents"),
  paymentStatus: text("payment_status").default("unpaid"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  coachNotes: text("coach_notes"),
  athleteRecap: text("athlete_recap"),
  recapSentAt: timestamp("recap_sent_at"),
  // Tracks which lead-time reminders have already been dispatched to the
  // athlete (e.g. ["1440", "60"] for the 24h and 1h notices). The scheduler
  // appends to this array so each interval fires exactly once per session.
  remindersSent: text("reminders_sent").array(),
  // Athlete-initiated reschedule proposal on a confirmed session.
  // When `proposedScheduledAt` is non-null, the coach sees a "Reschedule
  // requested" chip and can Accept (moves the session to the proposed
  // time) or Decline (clears these fields). Athletes can also withdraw.
  proposedScheduledAt: timestamp("proposed_scheduled_at"),
  proposedDurationMinutes: integer("proposed_duration_minutes"),
  proposedNote: text("proposed_note"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertCoachSessionSchema = createInsertSchema(coachSessions).omit({ id: true, createdAt: true });
export type CoachSession = typeof coachSessions.$inferSelect;
export type InsertCoachSession = z.infer<typeof insertCoachSessionSchema>;

// Coach availability: weekly recurring time windows when a coach is open for sessions.
// dayOfWeek: 0=Sun, 1=Mon, ..., 6=Sat. Times are stored as integers (0-23 for hours).
export const coachAvailability = pgTable("coach_availability", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  dayOfWeek: integer("day_of_week").notNull(), // 0-6
  startHour: integer("start_hour").notNull(),  // 0-23
  endHour: integer("end_hour").notNull(),      // 1-24 (exclusive)
});
export const insertCoachAvailabilitySchema = createInsertSchema(coachAvailability).omit({ id: true });
export type CoachAvailability = typeof coachAvailability.$inferSelect;
export type InsertCoachAvailability = z.infer<typeof insertCoachAvailabilitySchema>;

// Coach-assigned weekly check-ins sent to remote athletes.
// status: "pending" (awaiting response) | "responded" | "dismissed"
export const coachCheckins = pgTable("coach_checkins", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  athleteUserId: text("athlete_user_id").notNull(),
  sentAt: timestamp("sent_at").defaultNow().notNull(),
  customNote: text("custom_note"),
  status: text("status").notNull().default("pending"), // pending | responded | dismissed
});
export const insertCoachCheckinSchema = createInsertSchema(coachCheckins).omit({ id: true, sentAt: true });
export type CoachCheckin = typeof coachCheckins.$inferSelect;
export type InsertCoachCheckin = z.infer<typeof insertCoachCheckinSchema>;

// Athlete responses to coach-assigned weekly check-ins.
export const coachCheckinResponses = pgTable("coach_checkin_responses", {
  id: serial("id").primaryKey(),
  checkinId: integer("checkin_id").notNull().references(() => coachCheckins.id),
  adherenceScore: integer("adherence_score"), // 1-5
  bodyWeightLb: real("body_weight_lb"),
  energyScore: integer("energy_score"), // 1-5
  notes: text("notes"),
  photoUrl: text("photo_url"),
  respondedAt: timestamp("responded_at").defaultNow().notNull(),
});
export const insertCoachCheckinResponseSchema = createInsertSchema(coachCheckinResponses).omit({ id: true, respondedAt: true });
export type CoachCheckinResponse = typeof coachCheckinResponses.$inferSelect;
export type InsertCoachCheckinResponse = z.infer<typeof insertCoachCheckinResponseSchema>;

// One-time application-level migrations tracker.
// Each row represents a named migration that has been run exactly once.
export const systemMigrations = pgTable("system_migrations", {
  key: text("key").primaryKey(),
  ranAt: timestamp("ran_at").notNull().default(sql`now()`),
});

// =================================================================================================
// Audio cue library for camera-based assessments + AI Video Coach.
//
// `cueLibraryEntries` holds the curated, system-authored default cue set
// (one row per (contextKey, trigger, sequence) tuple). System rows are
// written from the seed once per fresh DB; coach + user variants live in
// `cueOverrides` to keep this table immutable and auditable.
//
// `contextKey` namespaces the cue:
//   • `exercise:<key>` — AI Video Coach (e.g. exercise:squat, exercise:bench-press,
//                       exercise:plank, exercise:default).
//   • `assessment:<type>` — clinical assessment screen (assessment:nasm_opt,
//                       assessment:fms, assessment:y_balance, assessment:rom).
//   • `assessment:fms:<pattern>` — FMS sub-pattern (e.g. assessment:fms:deepSquat).
//
// `trigger` is the playback hook:
//   setup, start, rep, final-rep, complete, rest-end, motivational,
//   compensation:<key> (e.g. compensation:knee-valgus), step:<index>,
//   intro, outro.
//
// `channel`:
//   • "browser" — instant SpeechSynthesis (rep counts, countdowns, cheap timers).
//   • "ai"      — pre-cached OpenAI TTS audio (motivational, form reminders,
//                 setup/start/complete) for a natural human tone.
// -------------------------------------------------------------------------------------------------

export const CUE_TRIGGERS = [
  "setup", "start", "rep", "final-rep", "complete", "rest-end",
  "motivational", "intro", "outro",
] as const;
export type CueTrigger = typeof CUE_TRIGGERS[number] | `compensation:${string}` | `step:${number}`;
export const CUE_CHANNELS = ["browser", "ai"] as const;
export type CueChannel = typeof CUE_CHANNELS[number];
export const cueLibraryEntries = pgTable("cue_library_entries", {
  id: serial("id").primaryKey(),
  contextKey: text("context_key").notNull(), // e.g. "exercise:squat" | "assessment:nasm_opt"
  trigger: text("trigger").notNull(),        // CueTrigger string form
  sequence: integer("sequence").notNull().default(0), // ordering for multi-line triggers
  text: text("text").notNull(),
  channel: text("channel").$type<CueChannel>().notNull().default("browser"),
  enabled: boolean("enabled").notNull().default(true),
  // Stable lookup id used by clients to map a runtime trigger → a specific
  // cue line (e.g. "knee-valgus.primary"). Optional, only set on cues we
  // need to address individually from code.
  cueKey: text("cue_key"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  ctxIdx: uniqueIndex("cue_library_entries_ctx_seq_uidx").on(t.contextKey, t.trigger, t.sequence),
}));
export const insertCueLibraryEntrySchema = createInsertSchema(cueLibraryEntries).omit({
  id: true, createdAt: true, updatedAt: true,
});
export type CueLibraryEntry = typeof cueLibraryEntries.$inferSelect;
export type InsertCueLibraryEntry = z.infer<typeof insertCueLibraryEntrySchema>;

// Per-user OR per-coach overrides on top of the curated library.
//   • owner = "user"  → the athlete personalised this line (toggled off,
//                       edited the wording, or added a custom one).
//   • owner = "coach" → the coach curated it for one of their clients.
//                       `clientUserId` scopes to a single client; `null`
//                       means "apply to all my clients".
//
// Resolution at fetch time: start with system entries → apply coach
// overrides scoped to (coach, clientUserId=user OR clientUserId=null) →
// apply user overrides for the requesting user. Disabled overrides hide
// the underlying cue; non-empty `text` replaces it; rows with `parentEntryId
// = null` are coach/user-authored additions.
export const CUE_OVERRIDE_OWNERS = ["user", "coach"] as const;
export type CueOverrideOwner = typeof CUE_OVERRIDE_OWNERS[number];
export const cueOverrides = pgTable("cue_overrides", {
  id: serial("id").primaryKey(),
  ownerType: text("owner_type").$type<CueOverrideOwner>().notNull(),
  ownerUserId: text("owner_user_id").notNull(), // user id when owner=user; coach user id when owner=coach
  // For coach overrides only; null means "applies to every client of this coach".
  clientUserId: text("client_user_id"),
  // Same context/trigger/sequence semantics as the library row this overrides.
  // When parentEntryId is null this row is a NEW custom cue authored by the
  // owner (not editing a system default). The (contextKey, trigger, sequence)
  // still uniquely identifies the slot it occupies in the merged list.
  contextKey: text("context_key").notNull(),
  trigger: text("trigger").notNull(),
  sequence: integer("sequence").notNull().default(0),
  parentEntryId: integer("parent_entry_id"),
  text: text("text"),                   // null = no edit (just toggling enabled)
  channel: text("channel").$type<CueChannel>(), // null = inherit
  enabled: boolean("enabled").notNull().default(true),
  cueKey: text("cue_key"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  // Postgres treats NULLs as distinct in unique constraints. We need a true
  // single-row guarantee per (owner, context, trigger, seq) regardless of
  // whether `client_user_id` is null (coach-wide / user override) or set
  // (per-client coach override). Two partial unique indexes give us that:
  // one for the IS NULL case, one for IS NOT NULL.
  noClientCtxIdx: uniqueIndex("cue_overrides_no_client_ctx_uidx")
    .on(t.ownerType, t.ownerUserId, t.contextKey, t.trigger, t.sequence)
    .where(sql`${t.clientUserId} IS NULL`),
  clientCtxIdx: uniqueIndex("cue_overrides_client_ctx_uidx")
    .on(t.ownerType, t.ownerUserId, t.clientUserId, t.contextKey, t.trigger, t.sequence)
    .where(sql`${t.clientUserId} IS NOT NULL`),
}));
export const insertCueOverrideSchema = createInsertSchema(cueOverrides).omit({
  id: true, createdAt: true, updatedAt: true,
});
export type CueOverride = typeof cueOverrides.$inferSelect;
export type InsertCueOverride = z.infer<typeof insertCueOverrideSchema>;

// Per-user voice + playback preferences for the audio coach. Mirrored on
// the assessments + video-coach Settings sheets so the same toggles apply
// everywhere. Voice picker / cross-device sync (Tasks #62 + #61) will
// extend this row when they land — keep the shape extensible.
export const cueVoicePrefs = pgTable("cue_voice_prefs", {
  userId: text("user_id").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),         // master mute
  repCountsEnabled: boolean("rep_counts_enabled").notNull().default(true),
  countdownEnabled: boolean("countdown_enabled").notNull().default(true),
  formRemindersEnabled: boolean("form_reminders_enabled").notNull().default(true),
  motivationalEnabled: boolean("motivational_enabled").notNull().default(true),
  aiTipEnabled: boolean("ai_tip_enabled").notNull().default(true),
  voice: text("voice").notNull().default("nova"),               // OpenAI TTS voice id
  speed: real("speed").notNull().default(1.0),                  // 0.5 – 1.5
  introCompletedAt: timestamp("intro_completed_at"),            // first-run experience
  // Task #421 — Tactical Audio. During-set, hands-free spoken cues for
  // per-rep velocity and form faults. Master gate + per-feature toggles.
  // Verbosity controls the spoken length: minimal (numbers only),
  // standard (number + short label), verbose (full sentences).
  tacticalAudioEnabled: boolean("tactical_audio_enabled").notNull().default(false),
  tacticalVerbosity: text("tactical_verbosity").notNull().default("standard"), // minimal | standard | verbose
  velocityCalloutsEnabled: boolean("velocity_callouts_enabled").notNull().default(true),
  postSetSummaryEnabled: boolean("post_set_summary_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export const insertCueVoicePrefsSchema = createInsertSchema(cueVoicePrefs).omit({
  updatedAt: true,
});
export type CueVoicePrefs = typeof cueVoicePrefs.$inferSelect;
export type InsertCueVoicePrefs = z.infer<typeof insertCueVoicePrefsSchema>;

// Cached OpenAI TTS audio bytes, keyed by sha256(text|voice|speed) so
// repeated cue lines never re-bill. Audio is short (< 200 chars input,
// ~10–30 KB mp3) so storing inline as bytea is cheaper than ferrying via
// object storage. Each row tracks last-served timestamp so a future janitor
// can prune entries unused for 90+ days.
export const ttsAudioCache = pgTable("tts_audio_cache", {
  hash: text("hash").primaryKey(),  // sha256 of `${text}|${voice}|${speed.toFixed(2)}`
  text: text("text").notNull(),
  voice: text("voice").notNull(),
  speed: real("speed").notNull(),
  audio: text("audio").notNull(),   // base64-encoded mp3 (small payloads, simpler than bytea)
  contentType: text("content_type").notNull().default("audio/mpeg"),
  byteSize: integer("byte_size").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastServedAt: timestamp("last_served_at").defaultNow().notNull(),
});
export const insertTtsAudioCacheSchema = createInsertSchema(ttsAudioCache).omit({
  createdAt: true, lastServedAt: true,
});
export type TtsAudioCache = typeof ttsAudioCache.$inferSelect;
export type InsertTtsAudioCache = z.infer<typeof insertTtsAudioCacheSchema>;

// ── Task #371 — Recovery Hub ────────────────────────────────────────────
// One row per athlete. Stores the owned tool ids picked during the
// one-time Tool Inventory onboarding. The list is a free-form string array
// so new tool ids can be added to ALL_TOOLS without a migration. The
// special id "nothing" means "bodyweight only" and is stored as a single
// element so the plan generator can branch on it.
export const recoveryToolInventory = pgTable("recovery_tool_inventory", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().unique(),
  toolIds: text("tool_ids").array().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export const insertRecoveryToolInventorySchema = createInsertSchema(recoveryToolInventory).omit({
  id: true, updatedAt: true,
});
export type RecoveryToolInventory = typeof recoveryToolInventory.$inferSelect;
export type InsertRecoveryToolInventory = z.infer<typeof insertRecoveryToolInventorySchema>;

// One row per (athlete, modality, day). Drives the "DONE" state on the
// Today's Plan exercise cards and gives us a long-term recovery-adherence
// stream. `category` mirrors the ModalityCategory enum from
// shared/recovery-modalities.ts (text rather than enum so new categories
// don't require a schema migration).
export const recoveryModalityCompletions = pgTable("recovery_modality_completions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  modalityId: text("modality_id").notNull(),
  category: text("category").notNull(),
  completedDate: text("completed_date").notNull(), // YYYY-MM-DD
  durationSec: integer("duration_sec"),
  completedAt: timestamp("completed_at").defaultNow().notNull(),
}, (t) => [
  unique("recovery_completion_user_modality_date").on(t.userId, t.modalityId, t.completedDate),
]);
export const insertRecoveryModalityCompletionSchema = createInsertSchema(recoveryModalityCompletions).omit({
  id: true, completedAt: true,
});
export type RecoveryModalityCompletion = typeof recoveryModalityCompletions.$inferSelect;
export type InsertRecoveryModalityCompletion = z.infer<typeof insertRecoveryModalityCompletionSchema>;

// Persisted Recovery Coach chat. One row per message; the page rehydrates
// the trailing N when re-opening the Coach tab. Role is "user" or
// "assistant" (mirrors Anthropic's message format).
export const recoveryChatMessages = pgTable("recovery_chat_messages", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertRecoveryChatMessageSchema = createInsertSchema(recoveryChatMessages).omit({
  id: true, createdAt: true,
});
export type RecoveryChatMessage = typeof recoveryChatMessages.$inferSelect;
export type InsertRecoveryChatMessage = z.infer<typeof insertRecoveryChatMessageSchema>;

// ── Task #377 — Custom recovery routines ──────────────────────────────
// Athlete-authored bundles of modality ids ("My pre-bed flow",
// "Post-leg-day"). Surfaced at the top of Today's Plan so a saved
// routine can be replayed in one tap. modalityIds are validated against
// MODALITY_BY_ID at the API layer; stored as a free-form string array so
// new modalities don't require a migration.
// ── Task #381 — Connected coaching team: cross-domain proposed updates ─
// Each row is a *bundle* of proposed changes generated by a single
// trigger (lab confirm, body comp save, profile edit, questionnaire).
// `changes` holds an array of domain-typed change descriptors; the
// athlete reviews them on /proposed-updates and accepts/rejects the
// bundle (or individual items) atomically.
export type ProposalDomain = "workout" | "nutrition" | "supplements" | "recovery";
export type ProposalChange = {
  id: string;
  domain: ProposalDomain;
  field: string;
  label: string;
  before: number | string | null;
  after: number | string | null;
  unit?: string | null;
  rationale: string;
  sourceEngine: string;
  severity?: "info" | "advisory" | "safety";
  apply?:
    | { kind: "set_profile_macros"; calories: number; proteinG: number; carbsG: number; fatG: number }
    | { kind: "set_supplement_override"; supplementId: number; dailyDoseG: number | null; reason: string }
    | { kind: "add_supplement"; supplementKey: string; name: string; dailyDoseG: number | null; loadingStartDate?: string | null }
    | { kind: "add_recovery_routine"; name: string; modalityIds: string[] }
    | { kind: "noop_informational" };
};
export const planProposals = pgTable("plan_proposals", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // What kicked off the bundle. "coach_override" reserved for coach-mirror.
  triggerType: text("trigger_type").notNull(),
  // Free-form pointer back to the source row (e.g. "lab_report:42",
  // "body_composition:18"). Used so a newer trigger of the same kind
  // can mark older bundles `superseded`.
  triggerRef: text("trigger_ref"),
  triggerLabel: text("trigger_label"),
  status: text("status").notNull().default("pending"),
  // Array of { id, domain, field, before, after, rationale,
  // sourceEngine, severity, applyDirective }. Stored as jsonb so the
  // accept handler can fan-out per-domain side effects.
  changes: jsonb("changes").$type<ProposalChange[]>().notNull(),
  // LLM-written single-paragraph summary grounded in the structured
  // rationales — never invented numbers. Optional; UI falls back to
  // listing per-change rationales when null.
  rationaleSummary: text("rationale_summary"),
  // Per-change resolution map: { [changeId]: "accepted" | "rejected" }.
  // Populated when the user accepts a partial subset.
  resolution: jsonb("resolution"),
  // Note from whoever rejected — "user declined", "coach override", etc.
  resolutionNote: text("resolution_note"),
  // Who acted on the bundle ("user:abc", "coach:xyz"). Null while pending.
  resolvedBy: text("resolved_by"),
  resolvedAt: timestamp("resolved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertPlanProposalSchema = createInsertSchema(planProposals).omit({
  id: true, createdAt: true, resolvedBy: true, resolvedAt: true, resolution: true, resolutionNote: true,
});
export type PlanProposal = typeof planProposals.$inferSelect;
export type InsertPlanProposal = z.infer<typeof insertPlanProposalSchema>;
export const recoveryRoutines = pgTable("recovery_routines", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  modalityIds: text("modality_ids").array().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertRecoveryRoutineSchema = createInsertSchema(recoveryRoutines).omit({
  id: true, createdAt: true,
});
export type RecoveryRoutine = typeof recoveryRoutines.$inferSelect;
export type InsertRecoveryRoutine = z.infer<typeof insertRecoveryRoutineSchema>;

// ──────────────────────────────────────────────────────────────────────────────
// Task #402 — Structured pain decision flow
// ──────────────────────────────────────────────────────────────────────────────
// Athlete-reported pain incident captured outside the daily check-in. Drives
// the pain-triage engine (server/pain-triage.ts) which routes the athlete to
// one of four outcomes and writes a `modificationsApplied` plan that the
// active-workout screen consumes for the next `windowDays`.
export const PAIN_BODY_LOCATIONS = [
  "neck", "upper_back", "lower_back",
  "shoulder_left", "shoulder_right",
  "chest", "abdomen",
  "elbow_left", "elbow_right",
  "wrist_hand_left", "wrist_hand_right",
  "hip_left", "hip_right",
  "knee_left", "knee_right",
  "ankle_foot_left", "ankle_foot_right",
] as const;
export type PainBodyLocation = typeof PAIN_BODY_LOCATIONS[number];
export const PAIN_TYPES = ["sharp", "dull_ache", "burning", "joint", "muscle", "tingling_numb"] as const;
export type PainType = typeof PAIN_TYPES[number];
export const PAIN_ONSETS = ["today", "this_week", "this_month", "longer"] as const;
export type PainOnset = typeof PAIN_ONSETS[number];
export const PAIN_OUTCOMES = ["train_around", "reduce_load", "rest", "see_professional"] as const;
export type PainOutcome = typeof PAIN_OUTCOMES[number];
export type PainModificationPlan = {
  outcome: PainOutcome;
  windowDays: number;
  // Muscle groups to swap entirely from today's session + 7-day window.
  avoidMuscleGroups: string[];
  // Muscle groups to keep but reduce load by `loadReductionPct` percent.
  reduceLoadMuscleGroups: string[];
  loadReductionPct: number;
  // Suggested replacement modalities when outcome = rest (e.g. ["mobility","cardio_zone2"]).
  alternativeModalities: string[];
  // Plain-language reasoning shown to the athlete on the outcome screen.
  reasoning: string[];
  redFlags: string[];
};
export const painReports = pgTable("pain_reports", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  location: text("location").$type<PainBodyLocation>().notNull(),
  severity: integer("severity").notNull(), // 1..10
  painType: text("pain_type").$type<PainType>(),
  aggravators: text("aggravators").array().notNull().default(sql`'{}'::text[]`),
  onset: text("onset").$type<PainOnset>(),
  notes: text("notes"),
  outcome: text("outcome").$type<PainOutcome>().notNull(),
  modificationsApplied: jsonb("modifications_applied").$type<PainModificationPlan>().notNull(),
  resolvedAt: timestamp("resolved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertPainReportSchema = createInsertSchema(painReports, {
  location: z.enum(PAIN_BODY_LOCATIONS),
  severity: z.number().int().min(1).max(10),
  painType: z.enum(PAIN_TYPES).optional().nullable(),
  aggravators: z.array(z.string()).default([]),
  onset: z.enum(PAIN_ONSETS).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
}).omit({
  id: true, createdAt: true, resolvedAt: true,
  // outcome + modificationsApplied are computed server-side by the triage engine.
  outcome: true, modificationsApplied: true,
});
export type PainReport = typeof painReports.$inferSelect;
export type InsertPainReport = z.infer<typeof insertPainReportSchema>;

// Curated swap suggestions used when an exercise's muscleGroup overlaps a
// painful area. Optional — the triage engine falls back to muscle-group
// matching when no curated alternatives exist.
export const exerciseAlternatives = pgTable("exercise_alternatives", {
  id: serial("id").primaryKey(),
  exerciseId: integer("exercise_id").notNull().references(() => exercises.id),
  alternativeExerciseId: integer("alternative_exercise_id").notNull().references(() => exercises.id),
  // Why this alternative is safer (e.g. "low_back_friendly", "shoulder_friendly").
  reason: text("reason").notNull(),
  // Body locations this alternative is appropriate for. Nullable means
  // "any" — useful as a generic "easier variant" mapping.
  forLocations: text("for_locations").array(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  unique("exercise_alternatives_unique").on(t.exerciseId, t.alternativeExerciseId, t.reason),
]);
export const insertExerciseAlternativeSchema = createInsertSchema(exerciseAlternatives).omit({
  id: true, createdAt: true,
});
export type ExerciseAlternative = typeof exerciseAlternatives.$inferSelect;
export type InsertExerciseAlternative = z.infer<typeof insertExerciseAlternativeSchema>;


// ──────────────────────────────────────────────────────────────────────────────
// Task #399 — Friends, Streaks & Weekly Leaderboards (social retention layer)
// ──────────────────────────────────────────────────────────────────────────────
// Lightweight social graph. Intentionally narrow: friend pairs, optional
// invite tokens, named friend groups, weekly leaderboards, group-scoped
// streak / volume / sessions challenges, an activity feed and reactions.
// No public discovery, no DMs (use messages.tsx), no coach visibility.

export const SOCIAL_FRIENDSHIP_STATUSES = ["pending", "accepted", "blocked"] as const;
export type SocialFriendshipStatus = typeof SOCIAL_FRIENDSHIP_STATUSES[number];
export const friendships = pgTable("friendships", {
  id: serial("id").primaryKey(),
  // requester is the user who sent the request; addressee is the recipient.
  // The (requester, addressee) ordering matters: a single accepted row covers
  // both directions. Reads must check both sides.
  requesterUserId: text("requester_user_id").notNull(),
  addresseeUserId: text("addressee_user_id").notNull(),
  status: text("status").$type<SocialFriendshipStatus>().notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  respondedAt: timestamp("responded_at"),
}, (t) => [unique("friendships_pair_unique").on(t.requesterUserId, t.addresseeUserId)]);
export const friendInvites = pgTable("friend_invites", {
  id: serial("id").primaryKey(),
  token: text("token").notNull().unique(),
  inviterUserId: text("inviter_user_id").notNull(),
  email: text("email"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedByUserId: text("accepted_by_user_id"),
  acceptedAt: timestamp("accepted_at"),
});
export const friendGroups = pgTable("friend_groups", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  ownerUserId: text("owner_user_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const groupMemberships = pgTable("group_memberships", {
  id: serial("id").primaryKey(),
  groupId: integer("group_id").notNull().references(() => friendGroups.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
}, (t) => [unique("group_memberships_unique").on(t.groupId, t.userId)]);
export const SOCIAL_CHALLENGE_TYPES = ["streak", "volume", "sessions", "recovery"] as const;
export type SocialChallengeType = typeof SOCIAL_CHALLENGE_TYPES[number];

// Group-scoped challenges. groupId can be null for "friends-wide" leaderboard
// rollups, but streak competitions always require a group.
export const socialChallenges = pgTable("social_challenges", {
  id: serial("id").primaryKey(),
  groupId: integer("group_id").references(() => friendGroups.id, { onDelete: "cascade" }),
  createdByUserId: text("created_by_user_id").notNull(),
  name: text("name").notNull(),
  type: text("type").$type<SocialChallengeType>().notNull(),
  target: real("target").notNull(),
  startsAt: timestamp("starts_at").notNull(),
  endsAt: timestamp("ends_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const socialChallengeProgress = pgTable("social_challenge_progress", {
  id: serial("id").primaryKey(),
  challengeId: integer("challenge_id").notNull().references(() => socialChallenges.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  value: real("value").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [unique("social_challenge_progress_unique").on(t.challengeId, t.userId)]);
export const SOCIAL_FEED_EVENT_TYPES = [
  "workout_completed", "personal_record", "streak_milestone",
  "challenge_started", "challenge_won", "shared_summary", "weekly_rollup",
] as const;
export type SocialFeedEventType = typeof SOCIAL_FEED_EVENT_TYPES[number];
export const feedEvents = pgTable("feed_events", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  type: text("type").$type<SocialFeedEventType>().notNull(),
  // Free-form payload — keep it small (volume, top-set, exercise name, PR
  // delta, streak length, challenge id). Renderer is type-aware.
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const feedReactions = pgTable("feed_reactions", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => feedEvents.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  kind: text("kind").notNull().default("clap"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [unique("feed_reactions_unique").on(t.eventId, t.userId, t.kind)]);
export const insertFriendshipSchema = createInsertSchema(friendships).omit({
  id: true, createdAt: true, respondedAt: true,
});
export const insertFriendInviteSchema = createInsertSchema(friendInvites).omit({
  id: true, createdAt: true, acceptedAt: true, acceptedByUserId: true,
});
export const insertFriendGroupSchema = createInsertSchema(friendGroups).omit({ id: true, createdAt: true });
export const insertGroupMembershipSchema = createInsertSchema(groupMemberships).omit({ id: true, joinedAt: true });
export const insertSocialChallengeSchema = createInsertSchema(socialChallenges).omit({ id: true, createdAt: true });
export const insertFeedEventSchema = createInsertSchema(feedEvents).omit({ id: true, createdAt: true });
export type Friendship = typeof friendships.$inferSelect;
export type InsertFriendship = z.infer<typeof insertFriendshipSchema>;
export type FriendInvite = typeof friendInvites.$inferSelect;
export type InsertFriendInvite = z.infer<typeof insertFriendInviteSchema>;
export type FriendGroup = typeof friendGroups.$inferSelect;
export type InsertFriendGroup = z.infer<typeof insertFriendGroupSchema>;
export type GroupMembership = typeof groupMemberships.$inferSelect;
export type InsertGroupMembership = z.infer<typeof insertGroupMembershipSchema>;
export type SocialChallenge = typeof socialChallenges.$inferSelect;
export type InsertSocialChallenge = z.infer<typeof insertSocialChallengeSchema>;
export type SocialChallengeProgress = typeof socialChallengeProgress.$inferSelect;
export type FeedEvent = typeof feedEvents.$inferSelect;
export type InsertFeedEvent = z.infer<typeof insertFeedEventSchema>;
export type FeedReaction = typeof feedReactions.$inferSelect;

// ─── Task #419 — Commitment Contract Staking ────────────────────────────
// Athletes stake real money on hitting an adherence target over a fixed
// training block. If they meet the threshold the stake is refunded; if
// they miss, the funds are forfeited to their coach (a "friction tax")
// or donated to one of the curated charities in
// shared/commitment-charities.ts. Stripe-only, pure pass/fail. Only one
// active contract per athlete (enforced by partial unique index below).
export const commitmentContracts = pgTable("commitment_contracts", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // Resolved at contract creation. Snapshotted so a coach unlinking later
  // doesn't break settlement routing or the audit trail.
  coachUserId: text("coach_user_id"),
  // ISO date strings (YYYY-MM-DD) — adherence is computed against the
  // user's local-day workout / nutrition logs, which are themselves stored
  // as date strings, so we match that representation here.
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  blockWeeks: integer("block_weeks").notNull().default(12),
  // 0–100. Default 90 (per spec).
  targetPct: integer("target_pct").notNull().default(90),
  stakeCents: integer("stake_cents").notNull(),
  // "coach" | "charity"
  forfeitDestination: text("forfeit_destination").notNull(),
  // Required when forfeitDestination = "charity". Validated against
  // COMMITMENT_CHARITIES at the route layer.
  charityKey: text("charity_key"),
  // pending_payment | active | succeeded | failed | cancelled
  // pending_payment = checkout session created but webhook not seen yet.
  // active          = stake captured, contract running.
  // succeeded       = settled at endDate, adherence ≥ target, refunded.
  // failed          = settled at endDate, adherence < target, forfeited.
  // cancelled       = athlete bailed before payment captured (no refund needed).
  status: text("status").notNull().default("pending_payment"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeRefundId: text("stripe_refund_id"),
  // Final adherence % captured at settlement (null while active).
  finalAdherencePct: real("final_adherence_pct"),
  settledAt: timestamp("settled_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  // One non-terminal contract per athlete. Partial index over
  // pending_payment/active so users can start a new block once their
  // previous block has settled (succeeded/failed) or been cancelled.
  uniqueIndex("commitment_one_open_per_user")
    .on(t.userId)
    .where(sql`${t.status} IN ('pending_payment','active')`),
  index("commitment_status_end_idx").on(t.status, t.endDate),
  index("commitment_coach_idx").on(t.coachUserId),
]);

// Append-only audit trail of settlement attempts. The settlement scheduler
// is idempotent against the (contract, kind) pair so a re-run never
// double-refunds or double-charges.
export const commitmentContractSettlements = pgTable("commitment_contract_settlements", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull().references(() => commitmentContracts.id, { onDelete: "cascade" }),
  // refund | forfeit_coach | forfeit_charity | error
  kind: text("kind").notNull(),
  adherencePct: real("adherence_pct"),
  workoutsAdherencePct: real("workouts_adherence_pct"),
  macrosAdherencePct: real("macros_adherence_pct"),
  amountCents: integer("amount_cents").notNull().default(0),
  stripeRefundId: text("stripe_refund_id"),
  // Free-form note for forfeits (e.g. "donation logged to charity:water")
  // or an error message when kind = "error".
  note: text("note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  // Idempotency: at most one terminal settlement row per contract.
  uniqueIndex("commitment_settlement_unique_terminal")
    .on(t.contractId)
    .where(sql`${t.kind} <> 'error'`),
]);
export const insertCommitmentContractSchema = createInsertSchema(commitmentContracts).omit({
  id: true,
  createdAt: true,
  settledAt: true,
  finalAdherencePct: true,
  stripeCheckoutSessionId: true,
  stripePaymentIntentId: true,
  stripeRefundId: true,
  status: true,
});
export const insertCommitmentContractSettlementSchema = createInsertSchema(commitmentContractSettlements).omit({
  id: true,
  createdAt: true,
});
export type CommitmentContract = typeof commitmentContracts.$inferSelect;
export type InsertCommitmentContract = z.infer<typeof insertCommitmentContractSchema>;
export type CommitmentContractSettlement = typeof commitmentContractSettlements.$inferSelect;
export type InsertCommitmentContractSettlement = z.infer<typeof insertCommitmentContractSettlementSchema>;

// ─── Feature Pack: AI Coaching Memory ───────────────────────────────────────
// Persistent key/value context per user so every AI call feels like a trainer
// who remembers you. Keys are semantic labels (e.g. "injury_history",
// "primary_goal", "personality") and values are free text or JSON strings.
export const coachingMemory = pgTable("coaching_memory", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  key: text("key").notNull(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("coaching_memory_user_key_idx").on(t.userId, t.key),
  index("coaching_memory_user_idx").on(t.userId),
]);
export const insertCoachingMemorySchema = createInsertSchema(coachingMemory).omit({ id: true, updatedAt: true });
export type CoachingMemory = typeof coachingMemory.$inferSelect;
export type InsertCoachingMemory = z.infer<typeof insertCoachingMemorySchema>;

// ─── Feature Pack: Achievement / Badge System ────────────────────────────────
// Gamification layer. Achievement definitions live in shared/achievements.ts;
// this table stores which athletes have earned which badges and when.
export const userAchievements = pgTable("user_achievements", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // Stable key from the achievement definition catalog (e.g. "first_pr", "streak_30")
  achievementKey: text("achievement_key").notNull(),
  earnedAt: timestamp("earned_at").defaultNow().notNull(),
  // Optional JSON with context (e.g. { lift: "squat", weight: 225 })
  metadata: jsonb("metadata"),
}, (t) => [
  uniqueIndex("user_achievement_unique_idx").on(t.userId, t.achievementKey),
  index("user_achievement_user_idx").on(t.userId),
]);
export const insertUserAchievementSchema = createInsertSchema(userAchievements).omit({ id: true, earnedAt: true });
export type UserAchievement = typeof userAchievements.$inferSelect;
export type InsertUserAchievement = z.infer<typeof insertUserAchievementSchema>;

// ─── Feature Pack: Mental Performance Journal ────────────────────────────────
// 30-second daily mental check-in: confidence, focus, motivation, anxiety.
// Feeds the AI coach for emotionally intelligent programming responses.
export const mentalPerformanceLogs = pgTable("mental_performance_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // All 1–5 scales (1 = very low/high anxiety, 5 = very high/low anxiety)
  confidence: integer("confidence"),
  focus: integer("focus"),
  motivation: integer("motivation"),
  // Anxiety is inverse: 1 = very anxious, 5 = very calm
  anxiety: integer("anxiety"),
  notes: text("notes"),
  logDate: text("log_date").notNull(), // YYYY-MM-DD
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
}, (t) => [
  index("mental_log_user_date_idx").on(t.userId, t.logDate),
]);
export const insertMentalPerformanceLogSchema = createInsertSchema(mentalPerformanceLogs).omit({ id: true, recordedAt: true });
export type MentalPerformanceLog = typeof mentalPerformanceLogs.$inferSelect;
export type InsertMentalPerformanceLog = z.infer<typeof insertMentalPerformanceLogSchema>;

// ─── Feature Pack: Competition Peaking Calculator ────────────────────────────
// Athlete inputs a competition date + goal; the engine auto-generates a
// periodization block working backward from peak week.
export const competitionGoals = pgTable("competition_goals", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(), // e.g. "USPA Nationals 2026"
  competitionDate: text("competition_date").notNull(), // YYYY-MM-DD
  sport: text("sport").notNull().default("powerlifting"), // powerlifting | weightlifting | bodybuilding | crossfit | other
  targetBodyweightKg: real("target_bodyweight_kg"),
  targetTotalKg: real("target_total_kg"), // for powerlifting
  // JSON array of generated periodization phases
  generatedPlan: jsonb("generated_plan"),
  status: text("status").notNull().default("active"), // active | completed | cancelled
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  index("competition_goals_user_idx").on(t.userId),
  index("competition_goals_date_idx").on(t.competitionDate),
]);
export const insertCompetitionGoalSchema = createInsertSchema(competitionGoals).omit({ id: true, createdAt: true, updatedAt: true, generatedPlan: true });
export type CompetitionGoal = typeof competitionGoals.$inferSelect;
export type InsertCompetitionGoal = z.infer<typeof insertCompetitionGoalSchema>;

// ─── Feature Pack: Athlete Progress Sharing (Read-Only Public Link) ──────────
// Tokenized public view of an athlete's progress — shareable with family,
// coaches on other platforms, or sponsors. No auth required to view.
export const progressShareTokens = pgTable("progress_share_tokens", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  token: text("token").notNull().unique(),
  label: text("label"), // e.g. "For Coach Mike" or "Family"
  // JSON settings controlling what's visible (weight, photos, workouts, etc.)
  visibilitySettings: jsonb("visibility_settings").notNull().default(sql`'{}'`),
  viewCount: integer("view_count").notNull().default(0),
  expiresAt: timestamp("expires_at"), // null = never expires
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("progress_share_user_idx").on(t.userId),
  uniqueIndex("progress_share_token_idx").on(t.token),
]);
export const insertProgressShareTokenSchema = createInsertSchema(progressShareTokens).omit({ id: true, viewCount: true, createdAt: true, token: true });
export type ProgressShareToken = typeof progressShareTokens.$inferSelect;
export type InsertProgressShareToken = z.infer<typeof insertProgressShareTokenSchema>;

// ─── Feature Pack: Coach Groups (One-to-Many Programming) ────────────────────
// A coach can create a named group (e.g. "Beginner Class", "Monday Warriors")
// and assign one program to the entire cohort with per-athlete weight overrides.
export const coachGroups = pgTable("coach_groups", {
  id: serial("id").primaryKey(),
  coachUserId: text("coach_user_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  // JSON: { programId: number, assignedAt: string }
  currentAssignment: jsonb("current_assignment"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("coach_groups_coach_idx").on(t.coachUserId),
]);
export const insertCoachGroupSchema = createInsertSchema(coachGroups).omit({ id: true, createdAt: true });
export type CoachGroup = typeof coachGroups.$inferSelect;
export type InsertCoachGroup = z.infer<typeof insertCoachGroupSchema>;

export const coachGroupMembers = pgTable("coach_group_members", {
  id: serial("id").primaryKey(),
  groupId: integer("group_id").notNull().references(() => coachGroups.id, { onDelete: "cascade" }),
  clientUserId: text("client_user_id").notNull(),
  // Per-athlete volume/weight override percentage (e.g. 80 = 80% of prescribed)
  loadModifierPct: integer("load_modifier_pct").notNull().default(100),
  addedAt: timestamp("added_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("coach_group_member_unique_idx").on(t.groupId, t.clientUserId),
  index("coach_group_member_client_idx").on(t.clientUserId),
]);
export const insertCoachGroupMemberSchema = createInsertSchema(coachGroupMembers).omit({ id: true, addedAt: true });
export type CoachGroupMember = typeof coachGroupMembers.$inferSelect;
export type InsertCoachGroupMember = z.infer<typeof insertCoachGroupMemberSchema>;

// ─── Feature Pack: Async Video Review with Timestamped Comments ──────────────
// Coach pins a timestamp on a form-audit video and attaches a text or audio cue.
// Athlete replays with coach overlays. Extends the existing coachFormAudits table.
export const videoReviewComments = pgTable("video_review_comments", {
  id: serial("id").primaryKey(),
  auditId: integer("audit_id").notNull(), // references coachFormAudits.id
  coachUserId: text("coach_user_id").notNull(),
  // Playback position in seconds
  timestampSec: real("timestamp_sec").notNull(),
  comment: text("comment"),
  // GCS/data-url path to recorded audio cue
  audioUrl: text("audio_url"),
  // Cue category tag (e.g. "brace", "depth", "bar_path")
  cueTag: text("cue_tag"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("video_review_audit_idx").on(t.auditId),
  index("video_review_coach_idx").on(t.coachUserId),
]);
export const insertVideoReviewCommentSchema = createInsertSchema(videoReviewComments).omit({ id: true, createdAt: true });
export type VideoReviewComment = typeof videoReviewComments.$inferSelect;
export type InsertVideoReviewComment = z.infer<typeof insertVideoReviewCommentSchema>;

// ─── Feature Pack: Pelvic Floor Health Module ────────────────────────────────
// Postpartum + general pelvic floor symptom tracking. Flags unsafe exercises
// and tracks kegel protocol progress. Integrates with the postpartum pathway.
export const pelvicFloorLogs = pgTable("pelvic_floor_logs", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  logDate: text("log_date").notNull(), // YYYY-MM-DD
  // Symptom flags (0 = none, 1–3 = mild/mod/severe)
  leakageLevel: integer("leakage_level").notNull().default(0),
  pressureLevel: integer("pressure_level").notNull().default(0),
  painLevel: integer("pain_level").notNull().default(0),
  // Kegel protocol completion for the day (sets × reps completed)
  kegelSetsCompleted: integer("kegel_sets_completed").notNull().default(0),
  kegelRepsPerSet: integer("kegel_reps_per_set").notNull().default(0),
  notes: text("notes"),
  recordedAt: timestamp("recorded_at").defaultNow().notNull(),
}, (t) => [
  index("pelvic_floor_user_date_idx").on(t.userId, t.logDate),
]);
export const insertPelvicFloorLogSchema = createInsertSchema(pelvicFloorLogs).omit({ id: true, recordedAt: true });
export type PelvicFloorLog = typeof pelvicFloorLogs.$inferSelect;
export type InsertPelvicFloorLog = z.infer<typeof insertPelvicFloorLogSchema>;

// ─── Feature Pack: WADA Clean Sport Supplement Risk Flags ────────────────────
// Maps each user supplement to a WADA risk level assessed at upsert time.
// "prohibited" = on 2026 Prohibited List; "high_risk" = known contamination
// risk; "caution" = batch-tested only / buyer beware; "clean" = widely tested.
export const supplementWadaChecks = pgTable("supplement_wada_checks", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  // Supplement name as entered (free-text match + manual review)
  supplementName: text("supplement_name").notNull(),
  // prohibited | high_risk | caution | clean | unknown
  riskLevel: text("risk_level").notNull().default("unknown"),
  notes: text("notes"),
  checkedAt: timestamp("checked_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("wada_check_user_name_idx").on(t.userId, t.supplementName),
  index("wada_check_user_idx").on(t.userId),
]);
export const insertSupplementWadaCheckSchema = createInsertSchema(supplementWadaChecks).omit({ id: true, checkedAt: true });
export type SupplementWadaCheck = typeof supplementWadaChecks.$inferSelect;
export type InsertSupplementWadaCheck = z.infer<typeof insertSupplementWadaCheckSchema>;

// ── Web push subscriptions ────────────────────────────────────────────────────
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("push_sub_endpoint_idx").on(t.endpoint),
  index("push_sub_user_idx").on(t.userId),
]);
export type PushSubscription = typeof pushSubscriptions.$inferSelect;
export type InsertPushSubscription = typeof pushSubscriptions.$inferInsert;

// ─── AI usage metering (see shared/ai-metering.ts) ──────────────────────────
// One row per metered AI call. `source` says whether it was paid from the
// plan's rolling daily/weekly allowance ("plan") or from purchased credits
// ("purchased"); only plan spends count toward the allowance windows.
export const aiUsageEvents = pgTable("ai_usage_events", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  feature: text("feature").notNull(),
  credits: integer("credits").notNull(),
  source: text("source").notNull(), // plan | purchased
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  index("ai_usage_events_user_time_idx").on(t.userId, t.createdAt),
]);
export type AiUsageEvent = typeof aiUsageEvents.$inferSelect;

// Purchased (à-la-carte) credit balance. Never expires.
export const aiCreditBalances = pgTable("ai_credit_balances", {
  userId: text("user_id").primaryKey(),
  credits: integer("credits").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type AiCreditBalance = typeof aiCreditBalances.$inferSelect;

// Credit-pack purchases. `stripeSessionId` is unique so a webhook retry and
// the success-page confirm can both run without double-crediting.
export const aiCreditPurchases = pgTable("ai_credit_purchases", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  packId: text("pack_id").notNull(),
  credits: integer("credits").notNull(),
  amountCents: integer("amount_cents").notNull(),
  stripeSessionId: text("stripe_session_id").notNull(),
  status: text("status").notNull().default("paid"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("ai_credit_purchases_session_idx").on(t.stripeSessionId),
]);
export type AiCreditPurchase = typeof aiCreditPurchases.$inferSelect;

// ── Battle buddies + Train With creator channels (shared/train-with.ts) ─────

// A mutual accountability pair. user_a_id < user_b_id so a pair has one row.
// Each side chooses whether the other sees lift numbers or just sessions.
export const buddyPairs = pgTable("buddy_pairs", {
  id: serial("id").primaryKey(),
  userAId: text("user_a_id").notNull(),
  userBId: text("user_b_id").notNull(),
  requestedBy: text("requested_by").notNull(),
  status: text("status").notNull().default("pending"), // pending | active
  shareLiftsA: boolean("share_lifts_a").notNull().default(true),
  shareLiftsB: boolean("share_lifts_b").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  acceptedAt: timestamp("accepted_at"),
}, (t) => [unique("buddy_pairs_pair_unique").on(t.userAId, t.userBId)]);
export type BuddyPair = typeof buddyPairs.$inferSelect;

export const buddyNudges = pgTable("buddy_nudges", {
  id: serial("id").primaryKey(),
  fromUserId: text("from_user_id").notNull(),
  toUserId: text("to_user_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("buddy_nudges_pair_idx").on(t.fromUserId, t.toUserId, t.createdAt)]);

// A creator's channel: their branded fan club, the add-on price, and the
// base program followers run on days the creator doesn't post a session.
export const creators = pgTable("creators", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().unique(),
  slug: text("slug").notNull().unique(),
  displayName: text("display_name").notNull(),
  fanClubName: text("fan_club_name"),
  tagline: text("tagline"),
  bio: text("bio"),
  avatarUrl: text("avatar_url"),
  heroUrl: text("hero_url"),
  accentHex: text("accent_hex"),
  status: text("status").notNull().default("draft"), // draft | live | paused
  priceCents: integer("price_cents").notNull().default(799),
  showWeights: boolean("show_weights").notNull().default(false),
  autoPublish: boolean("auto_publish").notNull().default(true),
  // Go live automatically when they start a workout (off = a Go live button).
  autoLive: boolean("auto_live").notNull().default(true),
  programId: integer("program_id").references(() => programs.id),
  // Hidden program that holds each published session as a workout.
  dropsProgramId: integer("drops_program_id").references(() => programs.id),
  stripeAccountId: text("stripe_account_id"),
  chargesEnabled: boolean("charges_enabled").notNull().default(false),
  stripeProductId: text("stripe_product_id"),
  stripePriceId: text("stripe_price_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type Creator = typeof creators.$inferSelect;

export const creatorFollows = pgTable("creator_follows", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").notNull().references(() => creators.id, { onDelete: "cascade" }),
  followerUserId: text("follower_user_id").notNull(),
  // active | trialing | past_due | canceled | comp (granted by the creator)
  status: text("status").notNull().default("active"),
  followWorkouts: boolean("follow_workouts").notNull().default(true),
  followNutrition: boolean("follow_nutrition").notNull().default(false),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  stripeCustomerId: text("stripe_customer_id"),
  currentPeriodEnd: timestamp("current_period_end"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [unique("creator_follows_unique").on(t.creatorId, t.followerUserId)]);
export type CreatorFollow = typeof creatorFollows.$inferSelect;

// One published session. `exercises` is a snapshot of what the creator did,
// so the drop reads the same even if their log is edited later.
export const creatorDrops = pgTable("creator_drops", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").notNull().references(() => creators.id, { onDelete: "cascade" }),
  workoutLogId: integer("workout_log_id"),
  programWorkoutId: integer("program_workout_id").references(() => programWorkouts.id),
  title: text("title").notNull(),
  note: text("note"),
  durationMin: integer("duration_min"),
  exercises: jsonb("exercises").notNull(), // DropExercise[]
  publishedAt: timestamp("published_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("creator_drops_log_idx").on(t.workoutLogId),
  index("creator_drops_creator_idx").on(t.creatorId, t.publishedAt),
]);
export type CreatorDrop = typeof creatorDrops.$inferSelect;

export const creatorDropCompletions = pgTable("creator_drop_completions", {
  id: serial("id").primaryKey(),
  dropId: integer("drop_id").notNull().references(() => creatorDrops.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  workoutLogId: integer("workout_log_id"),
  durationMin: integer("duration_min"),
  completedAt: timestamp("completed_at").defaultNow().notNull(),
}, (t) => [unique("creator_drop_completions_unique").on(t.dropId, t.userId)]);

// The creator's week of meals. Followers get the same meals sized to their
// own calorie target (portionFactor in shared/train-with.ts).
export const creatorMealPlans = pgTable("creator_meal_plans", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").notNull().unique().references(() => creators.id, { onDelete: "cascade" }),
  dayCalories: integer("day_calories").notNull(),
  days: jsonb("days").notNull(), // PlanDay[]
  note: text("note"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type CreatorMealPlan = typeof creatorMealPlans.$inferSelect;

export const creatorChallenges = pgTable("creator_challenges", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").notNull().references(() => creators.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  // drops: complete N of the creator's sessions · sessions: any N workouts
  kind: text("kind").notNull().default("drops"),
  target: integer("target").notNull(),
  startsAt: timestamp("starts_at").notNull(),
  endsAt: timestamp("ends_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type CreatorChallenge = typeof creatorChallenges.$inferSelect;

export const creatorChallengeMembers = pgTable("creator_challenge_members", {
  id: serial("id").primaryKey(),
  challengeId: integer("challenge_id").notNull().references(() => creatorChallenges.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
}, (t) => [unique("creator_challenge_members_unique").on(t.challengeId, t.userId)]);

// A creator training live. Fans watch sets arrive and can train along with
// the same planned workout. Ends when the workout is finished or the
// creator ends it; treated as over after LIVE_MAX_HOURS regardless.
export const creatorLiveSessions = pgTable("creator_live_sessions", {
  id: serial("id").primaryKey(),
  creatorId: integer("creator_id").notNull().references(() => creators.id, { onDelete: "cascade" }),
  workoutLogId: integer("workout_log_id"),
  // The creator's planned workout, so fans can start the same one.
  programWorkoutId: integer("program_workout_id").references(() => programWorkouts.id),
  programId: integer("program_id").references(() => programs.id),
  source: text("source").notNull().default("auto"), // auto | manual
  // Freeform session: fans follow a mirror workout that gains each exercise
  // as the creator logs it.
  mirror: boolean("mirror").notNull().default(false),
  title: text("title"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  endedAt: timestamp("ended_at"),
  dropId: integer("drop_id"),
}, (t) => [index("creator_live_sessions_creator_idx").on(t.creatorId, t.startedAt)]);
export type CreatorLiveSession = typeof creatorLiveSessions.$inferSelect;

export const creatorLiveParticipants = pgTable("creator_live_participants", {
  id: serial("id").primaryKey(),
  liveId: integer("live_id").notNull().references(() => creatorLiveSessions.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  workoutLogId: integer("workout_log_id"),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  durationMin: integer("duration_min"),
}, (t) => [unique("creator_live_participants_unique").on(t.liveId, t.userId)]);

/** Daily totals of site steps by source (server/site-stats.ts). Nothing here identifies anyone. */
export const siteStats = pgTable("site_stats", {
  day: text("day").notNull(),
  event: text("event").notNull(),
  source: text("source").notNull().default("direct"),
  count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.event, t.source] })]);
