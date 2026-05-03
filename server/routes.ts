/**
 * server/routes.ts
 *
 * Master Express route registry — every HTTP endpoint in the app is mounted here. Heavy use of inline Zod schemas + the `storage` interface to keep individual handlers thin.
 */

import type { Express } from "express";
import express from "express";
import crypto from "crypto";
import { type Server } from "http";
import { storage } from "./storage";
import { seedDatabase } from "./seed";
import { seedDummyClients, seedDevPayments } from "./seed-dev-clients";
import { insertBodyCompositionSchema, insertSetLogSchema, insertWorkoutLogSchema, insertUserProgramSchema, insertDailyCheckInSchema, insertCardioProfileSchema, insertCreatineLogSchema, insertCreatineProtocolSchema, insertUserProfileSchema, insertProgressPhotoSchema, insertRecompSnapshotSchema, insertNutritionLogSchema, insertUserSupplementSchema, insertCoachProfileSchema, insertCoachAssignmentSchema, insertCoachPaymentSchema, insertCoachRateSchema, insertTrainingRescheduleOverrideSchema, type ProgressionSuggestion, type InsertUserProfile, type UserSupplement, type InsertUserSupplement, userProfiles, VIDEO_COACH_DAILY_LIMITS, VIDEO_COACH_DEFAULT_DAILY_LIMIT, VIDEO_COACH_COST_PER_CHECK_CENTS, MEASURED_RMR_FRESHNESS_DAYS, AI_NOTIFICATION_CATEGORIES, type AiNotificationCategory, type InboxSnoozedCategories } from "@shared/schema";
import { fireAndForgetGenerate as fireInboxGenerate } from "./ai-notifications";
import { ensureSocialSchema, emitWorkoutCompletedFeedEvent, registerSocialRoutes } from "./social";
import { buildTriageResult, ALERTABLE_TIERS, tierToAlertSeverity } from "./biomarker-triage";
import { openai } from "./replit_integrations/image/client";
import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

function extractAnthropicText(message: { content: Array<{ type: string; text?: string }> }): string {
  const block = message.content.find(b => b.type === "text");
  return block?.text ?? "";
}
import { setupAuth, registerAuthRoutes, isAuthenticated, DEV_USER_ID, DEV_USER, assertDevOnly } from "./replit_integrations/auth";
import { authStorage } from "./replit_integrations/auth/storage";
import { db } from "./db";
import { sql, and, eq, isNull } from "drizzle-orm";
import { coachSessions } from "@shared/schema";
import { buildSingleSessionIcs, buildSessionsFeedIcs } from "./calendar-ics";
import { z } from "zod";
import {
  listModalities, listTests, runTest, buildZones, generateVo2Program,
  prescribeCardio, safetyGuardrails, summarizeWeeklyAerobic,
  MICT_MIN_PER_WEEK_FLOOR, MICT_MIN_PER_WEEK_CEIL,
} from "./cardio-engine";
import { simulateCreatineSaturation, buildDailyDosesFromLogs, makeLoadingPlan, getCreatineStatus } from "./creatine-engine";
import { classifyCreatinePhase } from "@shared/creatine-phase";
import { defaultApreProtocolForExercise, isMainCompoundLift } from "@shared/apre-defaults";
import { computeDosing, lbToKg, loadingDaysElapsedFromDate, SUPPLEMENT_CATALOG, type SupplementKey } from "@shared/supplement-dosing";
import { computeAdaptation, type PathwayKey, PATHWAY_KEYS, CLINICAL_PATHWAY_KEYS, PATHWAYS } from "@shared/pathways";
import { analyzeSquatAudit, isSquatPatternExercise, type SquatFrameSample } from "@shared/squat-anthropometry";
import { MUSCLE_GROUPS, MUSCLE_GROUP_KEYS } from "@shared/muscle-groups";
import {
  ensemble1RM,
  rpeToLoad,
  tempoTutCalculator,
  calculateTDEE,
  macroPartitioning,
  cumulativeFatigueIndex,
  painDecisionTree,
  scoreExerciseSwaps,
  scoreEquipmentAwareSwaps,
  scoreEquipmentAwareSwapsDetailed,
  type SwapCandidate as EquipmentSwapCandidate,
  volumeLandmarkTracker,
  carbCyclingScheduler,
  adaptiveCalorieAdjuster,
  recompTargets,
  energyAvailability,
  type EnergyAvailabilityResult,
  postpartumNutrition,
  type LactationStage,
  computeFatLossTarget,
  FAT_LOSS_DEFICIT_MIN_KCAL,
  FAT_LOSS_DEFICIT_MAX_KCAL,
  FAT_LOSS_RECALIBRATION_INTERVAL_DAYS,
} from "./algorithms";
import {
  monthsPostpartum,
  weeksPostpartum,
  coreBlockLockState,
  domingRegressionFor,
  isDomingPromptCandidate,
  isCoreLockedExercise,
} from "@shared/postpartum";
import {
  computeEnergyAvailabilityForUser,
  getActiveLowEaCapForUser,
  applyLowEaCapToSets,
  recompVolumeCapForLowEa,
  RECOMP_LOW_EA_VOLUME_CAP_PCT,
  type RecompVolumeCap,
} from "./energy-availability-service";
import {
  sleepDebtAdjuster,
  injuryRiskStratifier,
  dupScheduler,
  inferPattern,
  type MesocycleGoal,
  type SwapCandidate,
} from "./algorithms";

const updateUserProgramSchema = z.object({
  currentWeek: z.number().int().min(1).optional(),
  currentDay: z.number().int().min(1).optional(),
  isActive: z.boolean().optional(),
});

const updateWorkoutLogSchema = z.object({
  duration: z.number().int().min(0).optional(),
  notes: z.string().optional(),
  endedEarly: z.boolean().optional(),
  exercisesCompleted: z.number().int().min(0).optional(),
  exercisesTotal: z.number().int().min(0).optional(),
  // Checklist payloads — array of completed item labels. Cap to 50 items so a
  // malformed client can't blow up the row, but keep storage as JSONB so we
  // can extend the structure later (e.g. to per-item timestamps) without a
  // schema migration.
  warmupChecked: z.array(z.string().max(200)).max(50).optional(),
  cooldownChecked: z.array(z.string().max(200)).max(50).optional(),
  // Task #357 — flipped to true when the athlete taps Finish (or End early)
  // so the in-progress endpoint stops surfacing the log.
  isFinished: z.boolean().optional(),
  // Task #357 — persisted active-exercise pointer so resume lands on the
  // exact exercise the athlete was viewing, not one inferred from set counts.
  currentExerciseIndex: z.number().int().min(0).max(200).optional(),
});

const videoCoachLastAnalyzeAt = new Map<string, number>();

function getUtcDateString(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function msUntilNextUtcMidnight(now: Date = new Date()): number {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0));
  return next.getTime() - now.getTime();
}

async function getVideoCoachQuota(userId: string) {
  const profile = await storage.getUserProfile(userId);
  const tier = profile?.subscriptionTier || "free";
  const limit = VIDEO_COACH_DAILY_LIMITS[tier] ?? VIDEO_COACH_DEFAULT_DAILY_LIMIT;
  const date = getUtcDateString();
  const used = await storage.getVideoCoachUsageCount(userId, date);
  const remaining = Math.max(0, limit - used);
  const now = new Date();
  const resetsAt = new Date(now.getTime() + msUntilNextUtcMidnight(now)).toISOString();
  // Coach pool: if the athlete has no paid athlete plan but is part of a
  // coach's roster, surface the coach's pooled AI cap as a fallback source.
  // The athlete's own daily counter is still the first source of truth — we
  // only fall back to coach pool when the athlete tier has zero remaining.
  let coachPool: { coachUserId: string; tier: string; cap: number; used: number; remaining: number; overageCents: number } | null = null;
  if (tier === "free" || remaining === 0) {
    try {
      const coach = await storage.getCoachForClient(userId);
      if (coach?.coachUserId) {
        const { COACH_TIERS, LEGACY_COACH_TIERS } = await import("@shared/schema");
        const coachTierId = coach.billingTier || "solo";
        const coachTier = COACH_TIERS.find(t => t.id === coachTierId);
        const isLegacy = !!LEGACY_COACH_TIERS[coachTierId];
        // Legacy coaches have no pooled cap — their clients keep using the
        // per-athlete daily cap and don't benefit from the new pool.
        if (coachTier && !isLegacy && coachTier.pooledAiCap > 0) {
          const pool = await storage.getCoachAiPool(coach.coachUserId);
          coachPool = {
            coachUserId: coach.coachUserId,
            tier: coachTierId,
            cap: coachTier.pooledAiCap,
            used: pool.used,
            remaining: Math.max(0, coachTier.pooledAiCap - pool.used),
            overageCents: coachTier.overageCents,
          };
        }
      }
    } catch {
      // Best-effort — coach lookup must not break the athlete's own quota read.
    }
  }
  return { tier, limit, used, remaining, resetsAt, date, coachPool };
}

const updateSetLogSchema = z.object({
  weight: z.number().min(0).optional(),
  reps: z.number().int().min(0).optional(),
  rpe: z.number().min(0).max(10).optional(),
  completed: z.boolean().optional(),
});

// Welcome email sent on the false→true onboardingComplete transition.
// Mirrors the Resend-or-log pattern used by affiliate-service.ts so we
// don't pull in a separate mailer dependency. Fire-and-forget — callers
// must catch any rejection so a transient email failure never blocks the
// coach finishing the wizard.
async function sendCoachWelcomeEmail(opts: {
  coachUserId: string;
  profile: { slug?: string | null; businessName?: string | null };
  origin: string;
}): Promise<void> {
  let email: string | null = null;
  let firstName: string | null = null;
  try {
    const { authStorage } = await import("./replit_integrations/auth/storage");
    const u = await authStorage.getUser(opts.coachUserId);
    email = u?.email ?? null;
    firstName = u?.firstName ?? null;
  } catch {
    // Ignore — fall through to the no-email branch below.
  }

  const greetingName = (opts.profile.businessName || firstName || "Coach").toString().trim() || "Coach";
  const publicUrl = opts.profile.slug
    ? `${opts.origin}/c/${opts.profile.slug}`
    : null;

  // 60-second quick-start checklist. Kept short and concrete — these are
  // the same three actions the post-onboarding "You're Live" screen lists,
  // so the coach has them in their inbox if they close the tab.
  const checklist = [
    publicUrl
      ? `1. Bookmark your public page → ${publicUrl}`
      : `1. Pick a URL slug from Coach Settings so we can give you a public page link`,
    `2. Send your first invite from the Connections page (${opts.origin}/coach/roster)`,
    `3. Check tomorrow morning's AI Daily Briefing at ${opts.origin}/coach`,
  ].join("\n");

  const subject = "[VOLT] Welcome to VOLT Coach — your page is live";
  const text = [
    `Hi ${greetingName},`,
    ``,
    `Welcome to VOLT Coach. Your account is fully set up.`,
    publicUrl ? `` : null,
    publicUrl ? `Your public coaching page:` : null,
    publicUrl ? publicUrl : null,
    ``,
    `60-second quick start:`,
    checklist,
    ``,
    `Need a hand? Just reply to this email.`,
    ``,
    `— Team VOLT`,
  ].filter((l) => l !== null).join("\n");

  if (!email) {
    console.log(`[coach-welcome] no email on file for coach=${opts.coachUserId} — preview only`);
    return;
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log(`[coach-welcome] RESEND_API_KEY not set — preview to=${email} subject="${subject}"`);
    return;
  }
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || "VOLT <coaches@volt.app>",
        to: email,
        subject,
        text,
      }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.error(`[coach-welcome] send failed status=${resp.status} body=${body.slice(0, 200)}`);
    }
  } catch (e) {
    console.error(`[coach-welcome] send threw: ${(e as Error).message}`);
  }
}

// Best-effort server-side affiliate attribution from the 60-day `volt_ref`
// cookie. Used as a fallback right before checkout creation so we still
// honor the referral even if the client never managed to call
// /api/affiliate/resolve. Always swallows errors — attribution must
// never block a paid checkout.
async function tryAttributeFromCookie(req: any, userId: string): Promise<void> {
  try {
    const rawCookie = req.headers.cookie || "";
    const parts = rawCookie.split(/;\s*/);
    const refRaw = parts.find((p: string) => p.startsWith("volt_ref="));
    if (!refRaw) return;
    const safeDecode = (s: string): string => { try { return decodeURIComponent(s); } catch { return ""; } };
    const code = safeDecode(refRaw.slice("volt_ref=".length)).toUpperCase();
    if (!/^[A-Z0-9-]{3,32}$/.test(code)) return;
    // Recover the campaign sub-ID written alongside the code on /r/:code so
    // server-side fallback attribution preserves campaign credit when the
    // client-side resolve path didn't run (cookie-blocked OAuth, e.g.).
    const sidRaw = parts.find((p: string) => p.startsWith("volt_ref_sid="));
    const aff = await import("./affiliate-service");
    const subId = sidRaw ? aff.sanitizeSubId(safeDecode(sidRaw.slice("volt_ref_sid=".length))) : undefined;
    await aff.attributeUserToCode({ userId, code, subId });
  } catch {
    // Intentionally swallow — affiliate attribution must never break checkout.
  }
}
export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  await setupAuth(app);
  registerAuthRoutes(app);

  // Task #413 — Equipment-aware swap engine. Add biomechanical metadata
  // columns to exercises, equipment_environments to user_profiles, and
  // equipment_context to exercise_swaps. All idempotent and run BEFORE
  // seedDatabase so any subsequent SELECT * against these tables works
  // on fresh and pre-existing snapshots alike.
  try {
    await db.execute(sql`
      ALTER TABLE exercises
        ADD COLUMN IF NOT EXISTS primary_mover text,
        ADD COLUMN IF NOT EXISTS secondary_movers text[],
        ADD COLUMN IF NOT EXISTS plane text,
        ADD COLUMN IF NOT EXISTS force_curve text,
        ADD COLUMN IF NOT EXISTS joint_actions text[],
        ADD COLUMN IF NOT EXISTS unilateral boolean,
        ADD COLUMN IF NOT EXISTS required_equipment text[],
        ADD COLUMN IF NOT EXISTS wger_exercise_id integer
    `);
    // Task #437 — Unique partial index on wger_exercise_id (NULLs
    // allowed many times; non-null rows must be globally unique).
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS exercises_wger_exercise_id_unique
        ON exercises (wger_exercise_id)
        WHERE wger_exercise_id IS NOT NULL
    `);
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS equipment_environments jsonb
    `);
    await db.execute(sql`
      ALTER TABLE exercise_swaps
        ADD COLUMN IF NOT EXISTS equipment_context jsonb
    `);
    console.log("[migration] task #413 equipment-aware swap columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #413 columns FAILED:", msg);
    throw e;
  }

  // Task #419 — Commitment Contract Staking. Idempotent migration for the
  // two new tables + the partial unique index that enforces "one open
  // contract per athlete". drizzle-kit push isn't run automatically here
  // so we ship the DDL inline like every other live migration in this file.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS commitment_contracts (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        coach_user_id text,
        start_date text NOT NULL,
        end_date text NOT NULL,
        block_weeks integer NOT NULL DEFAULT 12,
        target_pct integer NOT NULL DEFAULT 90,
        stake_cents integer NOT NULL,
        forfeit_destination text NOT NULL,
        charity_key text,
        status text NOT NULL DEFAULT 'pending_payment',
        stripe_checkout_session_id text,
        stripe_payment_intent_id text,
        stripe_refund_id text,
        final_adherence_pct real,
        settled_at timestamp,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS commitment_one_open_per_user
        ON commitment_contracts (user_id)
        WHERE status IN ('pending_payment','active')
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS commitment_status_end_idx
        ON commitment_contracts (status, end_date)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS commitment_coach_idx
        ON commitment_contracts (coach_user_id)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS commitment_contract_settlements (
        id serial PRIMARY KEY,
        contract_id integer NOT NULL REFERENCES commitment_contracts(id) ON DELETE CASCADE,
        kind text NOT NULL,
        adherence_pct real,
        workouts_adherence_pct real,
        macros_adherence_pct real,
        amount_cents integer NOT NULL DEFAULT 0,
        stripe_refund_id text,
        note text,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS commitment_settlement_unique_terminal
        ON commitment_contract_settlements (contract_id)
        WHERE kind <> 'error'
    `);
    console.log("[migration] task #419 commitment_contracts ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #419 commitment_contracts FAILED:", msg);
    throw e;
  }

  await seedDatabase(storage);
  await ensureSocialSchema();

  // Idempotent schema migration: add password_hash column to users table.
  // Required by the email/password auth system added in task #118. The column
  // may already exist (added manually or from a prior boot); IF NOT EXISTS makes
  // this safe to run on every startup. Must run before any auth seeding that
  // calls authStorage.upsertUser, which writes to the users table.
  // Failure is re-thrown so startup halts immediately rather than crashing later
  // inside an auth write with a confusing column-not-found error.
  try {
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash varchar`);
    console.log("[migration] users.password_hash: column ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] users.password_hash FAILED — cannot start:", msg);
    throw new Error(`Startup migration failed (users.password_hash): ${msg}`);
  }

  // Task #127: Enhanced goal-setting columns on user_profiles.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS goal_sub_type varchar,
        ADD COLUMN IF NOT EXISTS goal_target_value real,
        ADD COLUMN IF NOT EXISTS goal_target_date timestamptz,
        ADD COLUMN IF NOT EXISTS goal_aggressiveness integer,
        ADD COLUMN IF NOT EXISTS starting_weight_lb real,
        ADD COLUMN IF NOT EXISTS starting_body_fat_percent real,
        ADD COLUMN IF NOT EXISTS starting_lean_mass_lb real
    `);
    console.log("[migration] user_profiles.goal_fields: columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.goal_fields FAILED:", msg);
  }

  // Task #178: per-user calendar feed token for /api/sessions/calendar.ics?token=...
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS calendar_feed_token text
    `);
    console.log("[migration] user_profiles.calendar_feed_token: column ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.calendar_feed_token FAILED:", msg);
  }

  // Task #265: extended nutrition engine — recomp / EA / postpartum-lactating
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS nutrition_mode text,
        ADD COLUMN IF NOT EXISTS fat_free_mass_lb real,
        ADD COLUMN IF NOT EXISTS training_day_pattern boolean[],
        ADD COLUMN IF NOT EXISTS lactation_stage text
    `);
    console.log("[migration] user_profiles.nutrition_engine_v2: columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.nutrition_engine_v2 FAILED:", msg);
  }

  // Task #274 — Fat Loss dynamic-TDEE columns. Drives the every-2-weeks
  // recalibration scheduler and the athlete-facing deficit/projection card.
  // Idempotent: ADD COLUMN IF NOT EXISTS so reruns are safe.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS fat_loss_deficit_kcal integer,
        ADD COLUMN IF NOT EXISTS fat_loss_target_weight_lb real,
        ADD COLUMN IF NOT EXISTS fat_loss_target_set_at timestamp
    `);
    console.log("[migration] user_profiles.fat_loss_tracking: columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.fat_loss_tracking FAILED:", msg);
  }

  // Task #267: APRE + VBT autoregulation. Adds opt-in per-exercise mode
  // and the velocity sample / load-velocity-profile stores. Idempotent.
  try {
    await db.execute(sql`
      ALTER TABLE program_exercises
        ADD COLUMN IF NOT EXISTS progression_mode text,
        ADD COLUMN IF NOT EXISTS vbt_mvt_mps real,
        ADD COLUMN IF NOT EXISTS vbt_target_velocity_mps real
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS velocity_samples (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        exercise_id integer NOT NULL REFERENCES exercises(id),
        program_exercise_id integer,
        workout_log_id integer,
        set_log_id integer,
        set_number integer,
        rep_number integer,
        weight_lb real NOT NULL,
        velocity_mps real NOT NULL,
        recorded_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS velocity_samples_user_exercise_idx
        ON velocity_samples (user_id, exercise_id, recorded_at DESC)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS load_velocity_profiles (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        exercise_id integer NOT NULL REFERENCES exercises(id),
        slope real NOT NULL,
        intercept real NOT NULL,
        r_squared real NOT NULL,
        mvt_mps real NOT NULL,
        e1rm_lb real NOT NULL,
        baseline_velocity_mps real,
        baseline_weight_lb real,
        sample_count integer NOT NULL,
        last_computed_at timestamp DEFAULT now(),
        CONSTRAINT load_velocity_profile_unique UNIQUE (user_id, exercise_id)
      )
    `);
    console.log("[migration] APRE/VBT (task #267): columns + tables ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] APRE/VBT FAILED:", msg);
  }
  try {
    // Task #275: persisted creatine protocol state. The phase classifier
    // prefers this row when present; logs remain the adherence input but
    // are no longer the only source of truth for "what phase am I in?".
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS creatine_protocols (
        user_id text PRIMARY KEY,
        start_date text NOT NULL,
        loading_days integer NOT NULL DEFAULT 7,
        loading_dose_g real NOT NULL DEFAULT 20,
        maintenance_dose_g real NOT NULL DEFAULT 5,
        updated_at timestamp DEFAULT now()
      )
    `);
    console.log("[migration] task #275: creatine_protocols ensured");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] creatine_protocols FAILED:", msg);
  }

  // Defensive boot ensure for the user_profiles.acl_protocol column
  // (Task #277). Some database snapshots predate that column and any
  // SELECT against userProfiles will fail at boot inside getUserProfile.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS acl_protocol boolean NOT NULL DEFAULT false
    `);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.acl_protocol ensure FAILED:", msg);
  }

  // Task #382 — VOLT athlete onboarding capture columns. All optional.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS training_experience text,
        ADD COLUMN IF NOT EXISTS days_per_week integer,
        ADD COLUMN IF NOT EXISTS session_length_minutes integer,
        ADD COLUMN IF NOT EXISTS equipment text[],
        ADD COLUMN IF NOT EXISTS injuries text[],
        ADD COLUMN IF NOT EXISTS sport text[],
        ADD COLUMN IF NOT EXISTS typical_sleep_hours real,
        ADD COLUMN IF NOT EXISTS sleep_quality text,
        ADD COLUMN IF NOT EXISTS stress_level_onboarding text,
        ADD COLUMN IF NOT EXISTS occupation text,
        ADD COLUMN IF NOT EXISTS job_activity text,
        ADD COLUMN IF NOT EXISTS limiters text[],
        ADD COLUMN IF NOT EXISTS physique_priorities text[],
        ADD COLUMN IF NOT EXISTS cardio_modalities text[],
        ADD COLUMN IF NOT EXISTS cardio_frequency integer,
        ADD COLUMN IF NOT EXISTS training_time text,
        ADD COLUMN IF NOT EXISTS supplements text[],
        ADD COLUMN IF NOT EXISTS motivation_style text,
        ADD COLUMN IF NOT EXISTS coach_style text,
        ADD COLUMN IF NOT EXISTS recovery_tools text[],
        ADD COLUMN IF NOT EXISTS target_body_fat_percent real
    `);
    console.log("[migration] user_profiles.volt_onboarding: columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.volt_onboarding FAILED:", msg);
  }

  // Task #396 + #397 — Inbox preferences (muted/snoozed categories) and the
  // Settings hub display/notification preferences. The schema has shipped
  // these columns but production rows pre-date them, so a defensive ensure
  // keeps SELECT * from blowing up on first read after deploy.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS inbox_muted_categories text[],
        ADD COLUMN IF NOT EXISTS inbox_snoozed_categories jsonb,
        ADD COLUMN IF NOT EXISTS unit_weight text DEFAULT 'lb',
        ADD COLUMN IF NOT EXISTS unit_distance text DEFAULT 'mi',
        ADD COLUMN IF NOT EXISTS time_format text DEFAULT '12h',
        ADD COLUMN IF NOT EXISTS language text DEFAULT 'en',
        ADD COLUMN IF NOT EXISTS theme_preference text DEFAULT 'dark',
        ADD COLUMN IF NOT EXISTS notif_training boolean DEFAULT true,
        ADD COLUMN IF NOT EXISTS notif_recovery boolean DEFAULT true,
        ADD COLUMN IF NOT EXISTS notif_nutrition boolean DEFAULT true,
        ADD COLUMN IF NOT EXISTS notif_supplements boolean DEFAULT true,
        ADD COLUMN IF NOT EXISTS notif_prs boolean DEFAULT true,
        ADD COLUMN IF NOT EXISTS notif_coach_messages boolean DEFAULT true,
        ADD COLUMN IF NOT EXISTS quiet_hours_start text,
        ADD COLUMN IF NOT EXISTS quiet_hours_end text,
        ADD COLUMN IF NOT EXISTS account_deleted_at timestamp
    `);
    console.log("[migration] task #397: settings preferences columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #397 settings preferences FAILED:", msg);
    throw e;
  }

  // Task #361 — Defensive boot ensure for user_profiles.dietary_prefs /
  // dietary_restrictions. Must run BEFORE any code that selects from
  // user_profiles (the cue-library backfill below calls getUserProfile),
  // otherwise the SELECT * implied by the Drizzle schema fails. The full
  // task #361 block (meal_plans / shopping_lists / dietitian_messages)
  // lives further down — those tables aren't touched during boot.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS dietary_prefs text[],
        ADD COLUMN IF NOT EXISTS dietary_restrictions text[]
    `);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] user_profiles.dietary_prefs ensure FAILED:", msg);
  }

  // Task #269: rehab pathway sub-type + DRA phase tracker columns / table.
  // All idempotent.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS rehab_pathway text,
        ADD COLUMN IF NOT EXISTS dra_phase integer,
        ADD COLUMN IF NOT EXISTS dra_phase_updated_at timestamp
    `);
    await db.execute(sql`
      ALTER TABLE rehab_pain_checkins
        ADD COLUMN IF NOT EXISTS pain_during_session_level integer
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS dra_phase_records (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        recorded_by text,
        from_phase integer,
        to_phase integer NOT NULL,
        action text NOT NULL,
        criteria_confirmed jsonb,
        note text,
        recorded_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS dra_phase_records_user_idx
        ON dra_phase_records (user_id, recorded_at DESC)
    `);
    console.log("[migration] DRA + rehab-pathway (task #269): columns + table ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #269 FAILED:", msg);
  }

  // Task #270 — Cycle tracking + sharing flags + menstrual_cycle_logs table.
  // Idempotent ALTER + CREATE since `npm run db:push` would prompt
  // interactively on the existing biometrics table.
  // Also patches a pre-existing schema drift on user_profiles
  // (anthropometry columns that were declared in `shared/schema.ts` but never
  // applied to dev DBs because db:push hangs on the biometrics prompt). The
  // first `db.select(userProfiles)` after boot would otherwise throw
  // "column femur_length_in does not exist" and break all dev seeding.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS cycle_tracking_opt_in boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS cycle_coach_share_opt_in boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS femur_length_in real,
        ADD COLUMN IF NOT EXISTS torso_length_in real,
        ADD COLUMN IF NOT EXISTS tibia_length_in real
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS menstrual_cycle_logs (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        log_date text NOT NULL,
        period_start_date text,
        cycle_length_days integer NOT NULL DEFAULT 28,
        flow_level text,
        symptoms text[],
        notes text,
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS menstrual_cycle_log_user_date_unique
        ON menstrual_cycle_logs (user_id, log_date)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS menstrual_cycle_logs_user_date_idx
        ON menstrual_cycle_logs (user_id, log_date DESC)
    `);
    console.log("[migration] task #270: cycle opt-in flags + menstrual_cycle_logs ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #270 FAILED:", msg);
  }

  // Task #280 — Luteal symptom severity capture column. Drives the AI
  // adaptive engine to route athletes with high luteal-phase symptom load
  // into reduce_volume / mobility sessions. Idempotent ALTER.
  try {
    await db.execute(sql`
      ALTER TABLE menstrual_cycle_logs
        ADD COLUMN IF NOT EXISTS luteal_symptom_severity integer
    `);
    console.log("[migration] task #280: luteal_symptom_severity column ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #280 FAILED:", msg);
  }

  // Task #280 — Forced deload window column on user_profiles. The HRV×ACWR
  // auto-deload scheduler stamps `now() + 7 days` here so the workout
  // prescription endpoint actually caps prescribed weight at 70% — turning
  // the auto-deload into a real, enforced session change rather than a
  // pending coach suggestion. Cleared lazily by the read path checking
  // whether the timestamp is still in the future.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS forced_deload_until timestamp
    `);
    console.log("[migration] task #280: user_profiles.forced_deload_until column ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #280 forced_deload_until FAILED:", msg);
  }

  // Task #278 — Wedding Prep anchor date column. Drives the date-anchored
  // peaking mesocycle (shared/wedding-prep.ts → computeWeddingPrepBlock):
  // every request reverse-engineers which block (Accumulation / Intensification
  // / Realization-Peak / post-event Transition) the athlete is in and
  // applies the appropriate volume / intensity / accessory-prune
  // modulators. Idempotent ALTER.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS wedding_event_date text
    `);
    console.log("[migration] task #278: user_profiles.wedding_event_date column ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #278 wedding_event_date FAILED:", msg);
  }

  // Task #299 — Dynamic programming state-machine substrate. Adds the
  // experience-tier classifier output + 24-h-pain-rule rest window on
  // user_profiles, the active sub-program tracker + coach override flags
  // on user_programs, and a sub_program_transitions audit table. All
  // additive — no PK or NOT-NULL changes — so the codebase-standard
  // inline ALTER pattern (cheaper than `npm run db:push` which prompts
  // interactively on existing tables) is safe here.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS years_training real,
        ADD COLUMN IF NOT EXISTS experience_tier text,
        ADD COLUMN IF NOT EXISTS experience_tier_recomputed_at timestamp,
        ADD COLUMN IF NOT EXISTS forced_rest_until timestamp
    `);
    await db.execute(sql`
      ALTER TABLE user_programs
        ADD COLUMN IF NOT EXISTS active_sub_program_key text,
        ADD COLUMN IF NOT EXISTS sub_program_started_at timestamp,
        ADD COLUMN IF NOT EXISTS sub_program_trigger text,
        ADD COLUMN IF NOT EXISTS coach_override_sub_program_key text,
        ADD COLUMN IF NOT EXISTS coach_blocked_transitions boolean NOT NULL DEFAULT false
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS sub_program_transitions (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        user_program_id integer REFERENCES user_programs(id),
        from_key text,
        to_key text NOT NULL,
        trigger text NOT NULL,
        reason text,
        applied boolean NOT NULL DEFAULT true,
        blocked_reason text,
        evaluated_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS sub_program_transitions_user_evaluated_idx
        ON sub_program_transitions (user_id, evaluated_at DESC)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS sub_program_transitions_program_evaluated_idx
        ON sub_program_transitions (user_program_id, evaluated_at DESC)
    `);
    console.log("[migration] task #299: state-machine columns + sub_program_transitions ensured");

    // Idempotent backfill: any user_profiles row that doesn't yet have an
    // experience_tier gets one computed from years_training + that user's
    // workout count. Pure SQL so it runs once per boot in O(rows) without
    // pulling every profile into Node memory. Re-runs are a no-op because
    // of the WHERE experience_tier IS NULL guard.
    await db.execute(sql`
      WITH counts AS (
        SELECT user_id, COUNT(*)::int AS workouts
        FROM workout_logs
        WHERE user_id IS NOT NULL
        GROUP BY user_id
      )
      UPDATE user_profiles p
      SET
        -- Mirrors shared/experience-tier.ts classifyExperience exactly.
        -- Spec: novice <12mo AND <40 workouts; intermediate 1-3yr OR
        -- 40-199 workouts; advanced >=3yr OR >=200 workouts.
        experience_tier = CASE
          WHEN COALESCE(p.years_training, 0) >= 3 THEN 'advanced'
          WHEN COALESCE(c.workouts, 0) >= 200 THEN 'advanced'
          WHEN COALESCE(p.years_training, 0) >= 1 THEN 'intermediate'
          WHEN COALESCE(c.workouts, 0) >= 40 THEN 'intermediate'
          ELSE 'novice'
        END,
        experience_tier_recomputed_at = NOW()
      FROM (SELECT user_id FROM user_profiles WHERE experience_tier IS NULL) AS targets
      LEFT JOIN counts c ON c.user_id = targets.user_id
      WHERE p.user_id = targets.user_id
        AND p.experience_tier IS NULL
    `);
    console.log("[migration] task #299: experience-tier backfill applied (no-op when up to date)");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #299 state-machine FAILED:", msg);
  }

  // Task #300 — Intrapartum (prenatal) anchor-date column + Rehab post-op
  // surgery date column. Both feed pathway-specific triggers (trimester
  // transitions for Intrapartum; post-op week phase progression for the
  // Rotator Cuff ERAS rehab sub-program). Idempotent ALTER.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS due_date text,
        ADD COLUMN IF NOT EXISTS surgery_date text
    `);
    console.log("[migration] task #300: user_profiles.due_date + surgery_date columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #300 due_date/surgery_date FAILED:", msg);
  }

  // Task #279 — Postpartum lactation capture + DRA doming flag log.
  // Idempotent ALTER + CREATE; we avoid `npm run db:push` because it prompts
  // interactively on the existing biometrics table.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS is_breastfeeding boolean,
        ADD COLUMN IF NOT EXISTS postpartum_start_date text
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS doming_flags (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        workout_log_id integer REFERENCES workout_logs(id),
        exercise_id integer REFERENCES exercises(id),
        exercise_name text NOT NULL,
        action text NOT NULL,
        regressed_to_exercise_id integer REFERENCES exercises(id),
        regressed_to_exercise_name text,
        notes text,
        recorded_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS doming_flags_user_recorded_idx
        ON doming_flags (user_id, recorded_at DESC)
    `);
    // Idempotent seed of the doming-regression exercises so the runtime
    // lookup in POST /api/postpartum/doming-flag deterministically resolves
    // an `id` for each REGRESSION_RULES entry. Without this, a fresh DB or
    // a DB missing one of these names would silently return null and the
    // client could not auto-swap. Names must match REGRESSION_RULES exactly.
    const REGRESSION_SEEDS: Array<{ name: string; muscleGroup: string; equipment: string; description: string }> = [
      { name: "Wall Plank", muscleGroup: "Core", equipment: "Bodyweight", description: "Postpartum doming regression — vertical plank against the wall to reduce intra-abdominal pressure while reapproximating the linea alba." },
      { name: "Heel Slide", muscleGroup: "Core", equipment: "Bodyweight", description: "Postpartum doming regression — supine heel slides preserve hip-flexion intent without rectus shortening." },
      { name: "Pallof Press", muscleGroup: "Core", equipment: "Cable", description: "Postpartum doming regression — anti-rotation TrA work that swaps in for rotational loading." },
      { name: "Dead Bug (Tabletop)", muscleGroup: "Core", equipment: "Bodyweight", description: "Postpartum doming regression — short-lever dead bug keeps the abdominal wall flat." },
      { name: "Box Squat (above parallel)", muscleGroup: "Legs", equipment: "Barbell", description: "Postpartum doming regression — depth-controlled squat with exhale-on-ascent IAP management." },
      { name: "Hip Hinge w/ Dowel", muscleGroup: "Legs", equipment: "Bodyweight", description: "Postpartum doming regression — unloaded hip-hinge re-grooves the deadlift pattern at zero load." },
      { name: "Half-Kneeling Landmine Press", muscleGroup: "Shoulders", equipment: "Barbell", description: "Postpartum doming regression — half-kneeling landmine press cuts the spinal extension that recruits the rectus." },
      { name: "Incline Push-Up", muscleGroup: "Chest", equipment: "Bodyweight", description: "Postpartum doming regression — elevated hands reduce anterior-chain load and give TrA more time to brace." },
      { name: "Chest-Supported DB Row", muscleGroup: "Back", equipment: "Dumbbell", description: "Postpartum doming regression — chest-supported row removes the anti-extension demand on the trunk." },
    ];
    for (const seed of REGRESSION_SEEDS) {
      await db.execute(sql`
        INSERT INTO exercises (name, muscle_group, equipment, description)
        SELECT ${seed.name}, ${seed.muscleGroup}, ${seed.equipment}, ${seed.description}
        WHERE NOT EXISTS (SELECT 1 FROM exercises WHERE name = ${seed.name})
      `);
    }
    console.log("[migration] task #279: postpartum capture + doming_flags + regression seeds ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #279 FAILED:", msg);
  }

  // Task #300 — doming_flags.source so vision-detected (MediaPipe) reports
  // can be distinguished from athlete self-reports on the coach feed.
  // MUST run AFTER Task #279 creates the doming_flags table on a fresh DB.
  try {
    await db.execute(sql`
      ALTER TABLE doming_flags
        ADD COLUMN IF NOT EXISTS source text DEFAULT 'self_report'
    `);
    console.log("[migration] task #300: doming_flags.source column ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #300 doming_flags.source FAILED:", msg);
  }

  // Task #385 — Athlete-side training-calendar reschedule overrides.
  // Persists per-athlete date->sessionKey moves so a session dragged from
  // its programmed date to a nearby day stays moved across reloads. The
  // unique index on (user_program_id, date_key) enforces "one override per
  // calendar date per athlete program" so the upsert path can safely
  // delete+insert.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS training_reschedule_overrides (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        user_program_id integer NOT NULL REFERENCES user_programs(id),
        date_key text NOT NULL,
        session_key text NOT NULL,
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS training_reschedule_overrides_user_program_date_uniq
        ON training_reschedule_overrides (user_program_id, date_key)
    `);
    console.log("[migration] task #385: training_reschedule_overrides ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #385 training_reschedule_overrides FAILED:", msg);
  }

  // Task #412 — Ghost Mode auto-resolved missed days. The unique index
  // on (user_id, resolution_date) lets the lazy evaluator safely upsert
  // without a race when /api/adherence and /api/ghost-mode/recent fire
  // back-to-back.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS day_resolutions (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        resolution_date text NOT NULL,
        status text NOT NULL,
        evidence jsonb,
        coach_overridden boolean NOT NULL DEFAULT false,
        coach_overridden_at timestamp,
        coach_overridden_by text,
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS day_resolutions_user_date_uniq
        ON day_resolutions (user_id, resolution_date)
    `);
    console.log("[migration] task #412: day_resolutions ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #412 day_resolutions FAILED:", msg);
  }

  // Task #271 — Cardiometabolic safety flags on user_profiles. Drives the
  // ACSM-based cardio prescription HR cap (55–75% HRmax) and the diabetic
  // 48h aerobic-gap warning surfaced on the coach schedule.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS has_hypertension boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS has_type_2_diabetes boolean NOT NULL DEFAULT false
    `);
    console.log("[migration] task #271: cardiometabolic flags ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #271 FAILED:", msg);
  }

  // Task #272 — Weight-based supplement dosing engine. Adds the canonical
  // supplementKey (so the dosing engine knows which formula to apply),
  // loadingStartDate (drives the loading→maintenance phase transition),
  // and the override columns the coach uses when a per-client deviation
  // from ISSN guidance is required. All idempotent.
  try {
    await db.execute(sql`
      ALTER TABLE user_supplements
        ADD COLUMN IF NOT EXISTS supplement_key text,
        ADD COLUMN IF NOT EXISTS loading_start_date text,
        ADD COLUMN IF NOT EXISTS override_daily_dose_g real,
        ADD COLUMN IF NOT EXISTS override_reason text,
        ADD COLUMN IF NOT EXISTS override_set_by text,
        ADD COLUMN IF NOT EXISTS override_set_at timestamp
    `);
    console.log("[migration] task #272: supplement dosing columns ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #272 FAILED:", msg);
  }

  // Task #273 — Per-client churn-risk snapshots. Persisted by the 15-min
  // alert-engine scheduler so the badge / triage pill / drill-down panel
  // never recomputes on render. The UNIQUE constraint backs the
  // upsertChurnRiskSnapshot onConflictDoUpdate path.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS churn_risk_snapshots (
        id serial PRIMARY KEY,
        coach_user_id text NOT NULL,
        client_user_id text NOT NULL,
        risk_level text NOT NULL,
        score real NOT NULL DEFAULT 0,
        insufficient_data boolean NOT NULL DEFAULT false,
        signals jsonb NOT NULL DEFAULT '[]'::jsonb,
        computed_at timestamp DEFAULT now(),
        CONSTRAINT churn_risk_unique_per_relationship UNIQUE (coach_user_id, client_user_id)
      )
    `);
    console.log("[migration] task #273: churn_risk_snapshots ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #273 FAILED:", msg);
  }

  // Task #276 — Recomp pathway: opt athlete into LBM-anchored protein
  // (1 g/lb LBM, capped at 1.4 g/lb BW) when fat-free mass is known.
  // Default false so existing athletes continue on the BW-anchored
  // 1.5 g/lb protein floor.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS use_lbm_anchor_protein boolean NOT NULL DEFAULT false
    `);
    console.log("[migration] task #276: use_lbm_anchor_protein ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #276 FAILED:", msg);
  }

  // Task #276 — Energy Availability daily snapshots. Holds rolling-window
  // EA per user per local date so the alert engine, coach trend chart, and
  // downstream rules can read history without recomputing from logs.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS energy_availability_snapshots (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        snapshot_date TEXT NOT NULL,
        ea REAL,
        tier TEXT NOT NULL,
        days_counted INTEGER NOT NULL DEFAULT 0,
        fat_free_mass_kg REAL NOT NULL DEFAULT 0,
        avg_intake_kcal INTEGER NOT NULL DEFAULT 0,
        avg_exercise_kcal INTEGER NOT NULL DEFAULT 0,
        computed_at TIMESTAMP DEFAULT NOW(),
        CONSTRAINT energy_availability_unique_per_day UNIQUE (user_id, snapshot_date)
      )
    `);
    console.log("[migration] task #276: energy_availability_snapshots ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #276 EA snapshots FAILED:", msg);
  }

  // Task #281 — Coach gross-margin% column. Must run BEFORE the dev seed
  // reads coach_profiles (line ~738 below) so getCoachProfile()'s SELECT *
  // doesn't 500 with `column "gross_margin_pct" does not exist`. The other
  // coach_profiles columns from this same task block run later (see the
  // Task #260 scheduling-polish ALTER) but they live on schema fields the
  // dev seed doesn't touch, so they're safe further down.
  try {
    await db.execute(sql`
      ALTER TABLE coach_profiles
        ADD COLUMN IF NOT EXISTS gross_margin_pct integer DEFAULT 70 NOT NULL
    `);
    console.log("[migration] task #281: coach_profiles.gross_margin_pct ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #281 gross_margin_pct FAILED:", msg);
    throw e;
  }

  // Task #344 — Lab & Test report uploads. Adds:
  //   • body_composition columns for DEXA-derived FFM / fat mass / VAT /
  //     bone density and a `source` tag so the body comp timeline can show
  //     which entries came from a measured DEXA vs. a self-reported scale.
  //   • vo2_test_results columns for VT1/VT2 (HR, pace, watts) and a
  //     `source` so the cardio engine can prefer measured VT over the
  //     legacy field-test estimates.
  //   • user_profiles.measured_rmr_kcal + measured_rmr_date so the
  //     calorie engine can use indirect-calorimetry RMR in place of
  //     Mifflin-St Jeor when fresh.
  //   • lab_reports table that stores the original upload, the AI's
  //     parsed values, the IDs of the downstream rows it created, and a
  //     "what changed" summary for the history view.
  // All ALTERs are IF NOT EXISTS so this block is safe to re-run.
  try {
    await db.execute(sql`
      ALTER TABLE body_composition
        ADD COLUMN IF NOT EXISTS fat_mass_lb real,
        ADD COLUMN IF NOT EXISTS lean_mass_lb real,
        ADD COLUMN IF NOT EXISTS visceral_fat_rating real,
        ADD COLUMN IF NOT EXISTS bone_density_g_cm2 real,
        ADD COLUMN IF NOT EXISTS source text
    `);
    await db.execute(sql`
      ALTER TABLE vo2_test_results
        ADD COLUMN IF NOT EXISTS source text,
        ADD COLUMN IF NOT EXISTS vt1_hr integer,
        ADD COLUMN IF NOT EXISTS vt1_pace_sec_per_mile integer,
        ADD COLUMN IF NOT EXISTS vt1_watts integer,
        ADD COLUMN IF NOT EXISTS vt2_hr integer,
        ADD COLUMN IF NOT EXISTS vt2_pace_sec_per_mile integer,
        ADD COLUMN IF NOT EXISTS vt2_watts integer
    `);
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS measured_rmr_kcal integer,
        ADD COLUMN IF NOT EXISTS measured_rmr_date timestamp
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS lab_reports (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        uploaded_by_coach_user_id text,
        type text NOT NULL,
        status text NOT NULL DEFAULT 'draft',
        test_date text,
        file_name text,
        file_mime_type text,
        file_data_url text,
        raw_text text,
        parsed_values jsonb,
        needs_review_fields text[],
        body_composition_id integer,
        vo2_test_result_id integer,
        biomarker_panel_id integer,
        change_summary jsonb,
        created_at timestamp DEFAULT now(),
        confirmed_at timestamp
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS lab_reports_user_id_idx ON lab_reports (user_id)
    `);
    console.log("[migration] task #344: lab_reports + body_comp/vo2/profile lab fields ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #344 lab uploads FAILED:", msg);
    throw e;
  }

  // ── Task #381 — plan_proposals (cross-domain proposed updates) ────
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS plan_proposals (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        trigger_type text NOT NULL,
        trigger_ref text,
        trigger_label text,
        status text NOT NULL DEFAULT 'pending',
        changes jsonb NOT NULL,
        rationale_summary text,
        resolution jsonb,
        resolution_note text,
        resolved_by text,
        resolved_at timestamp,
        created_at timestamp DEFAULT now() NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS plan_proposals_user_status_idx ON plan_proposals (user_id, status)
    `);
    console.log("[migration] task #381: plan_proposals ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #381 plan_proposals FAILED:", msg);
    throw e;
  }

  // ── Task #371 — Recovery Hub tables ────────────────────────────────
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS recovery_tool_inventory (
        id serial PRIMARY KEY,
        user_id text NOT NULL UNIQUE,
        tool_ids text[] NOT NULL,
        updated_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS recovery_modality_completions (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        modality_id text NOT NULL,
        category text NOT NULL,
        completed_date text NOT NULL,
        duration_sec integer,
        completed_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT recovery_completion_user_modality_date UNIQUE (user_id, modality_id, completed_date)
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS recovery_completion_user_date_idx
        ON recovery_modality_completions (user_id, completed_date)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS recovery_chat_messages (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        role text NOT NULL,
        content text NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS recovery_chat_user_created_idx
        ON recovery_chat_messages (user_id, created_at)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS recovery_routines (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        name text NOT NULL,
        modality_ids text[] NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS recovery_routines_user_idx
        ON recovery_routines (user_id)
    `);
    console.log("[migration] task #371: recovery hub tables ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #371 recovery hub FAILED:", msg);
    throw e;
  }

  // Task #402 — pain reports + exercise alternatives.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS pain_reports (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        location text NOT NULL,
        severity integer NOT NULL,
        pain_type text,
        aggravators text[] NOT NULL DEFAULT '{}'::text[],
        onset text,
        notes text,
        outcome text NOT NULL,
        modifications_applied jsonb NOT NULL,
        resolved_at timestamp,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS pain_reports_user_created_idx
        ON pain_reports (user_id, created_at DESC)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS exercise_alternatives (
        id serial PRIMARY KEY,
        exercise_id integer NOT NULL REFERENCES exercises(id),
        alternative_exercise_id integer NOT NULL REFERENCES exercises(id),
        reason text NOT NULL,
        for_locations text[],
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT exercise_alternatives_unique UNIQUE (exercise_id, alternative_exercise_id, reason)
      )
    `);
    console.log("[migration] task #402: pain reports + exercise alternatives ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #402 pain decision flow FAILED:", msg);
    throw e;
  }

  // Task #396 — AI Inbox category prefs (idempotent; columns may already
  // exist in some envs but the dev DB was last seeded before #396 merged).
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS inbox_muted_categories text[],
        ADD COLUMN IF NOT EXISTS inbox_snoozed_categories jsonb
    `);
    console.log("[migration] task #396: inbox category prefs ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #396 inbox prefs FAILED:", msg);
    throw e;
  }

  // Task #401 — Supplement catalog + per-intake scheduling.
  try {
    await db.execute(sql`
      ALTER TABLE user_supplements
        ADD COLUMN IF NOT EXISTS catalog_key text,
        ADD COLUMN IF NOT EXISTS dosage_amount real,
        ADD COLUMN IF NOT EXISTS dosage_unit text,
        ADD COLUMN IF NOT EXISTS frequency_per_day integer DEFAULT 1,
        ADD COLUMN IF NOT EXISTS timing_rule jsonb
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS supplement_catalog (
        id serial PRIMARY KEY,
        key text NOT NULL UNIQUE,
        name text NOT NULL,
        category text NOT NULL,
        mechanism text NOT NULL,
        evidence_grade text NOT NULL,
        typical_dose_text text NOT NULL,
        typical_dose_amount real,
        typical_dose_unit text,
        contraindications text[] NOT NULL DEFAULT '{}'::text[],
        citations text[] NOT NULL DEFAULT '{}'::text[],
        default_timing_rule jsonb,
        default_frequency_per_day integer NOT NULL DEFAULT 1,
        default_supplement_key text,
        updated_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS supplement_intake_logs (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        user_supplement_id integer NOT NULL REFERENCES user_supplements(id) ON DELETE CASCADE,
        scheduled_for text NOT NULL,
        scheduled_at timestamp NOT NULL,
        taken_at timestamp,
        status text NOT NULL DEFAULT 'pending',
        dose_amount real,
        dose_unit text,
        dose_label text,
        notified_at timestamp,
        created_at timestamp DEFAULT now(),
        CONSTRAINT supplement_intake_unique UNIQUE (user_supplement_id, scheduled_for, scheduled_at)
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS supplement_intake_user_date_idx
        ON supplement_intake_logs (user_id, scheduled_for)
    `);
    // Seed/refresh the curated evidence catalog.
    const { SUPPLEMENT_EVIDENCE } = await import("@shared/supplement-evidence");
    for (const e of SUPPLEMENT_EVIDENCE) {
      await storage.upsertSupplementCatalogEntry({
        key: e.key,
        name: e.name,
        category: e.category,
        mechanism: e.mechanism,
        evidenceGrade: e.evidenceGrade,
        typicalDoseText: e.typicalDoseText,
        typicalDoseAmount: e.typicalDoseAmount ?? null,
        typicalDoseUnit: e.typicalDoseUnit ?? null,
        contraindications: e.contraindications,
        citations: e.citations,
        defaultTimingRule: e.defaultTimingRule,
        defaultFrequencyPerDay: e.defaultFrequencyPerDay,
        defaultSupplementKey: e.defaultSupplementKey ?? null,
      });
    }
    console.log(`[migration] task #401: supplement catalog (${SUPPLEMENT_EVIDENCE.length}) + intake logs ensured`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #401 supplement tracker FAILED:", msg);
    throw e;
  }

  // Task #405 — Goal milestone tracker. Two new tables, no extension of
  // existing ones. The unique (goal_id, idx) constraint prevents
  // duplicate milestone rows when an idempotent regenerate runs.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS goals (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        metric_key TEXT NOT NULL,
        exercise_id INTEGER,
        direction TEXT NOT NULL,
        start_value REAL NOT NULL,
        target_value REAL NOT NULL,
        start_date TEXT NOT NULL,
        target_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMP DEFAULT NOW(),
        completed_at TIMESTAMP
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS goals_user_idx ON goals (user_id, status)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS goal_milestones (
        id SERIAL PRIMARY KEY,
        goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
        idx INTEGER NOT NULL,
        label TEXT NOT NULL,
        target_value REAL NOT NULL,
        target_date TEXT NOT NULL,
        hit_at TIMESTAMP,
        CONSTRAINT goal_milestone_unique_idx UNIQUE (goal_id, idx)
      )
    `);
    console.log("[migration] task #405: goals + goal_milestones ensured");
  } catch (e: unknown) {
    console.error("[migration] task #405 goals FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #415 — Healthspan onboarding KPI columns. Must run before the
  // dev-seed block below (which issues a getUserProfile, projecting these
  // columns) so the Drizzle select doesn't fail on missing columns.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS healthspan_target_vo2max REAL,
        ADD COLUMN IF NOT EXISTS healthspan_target_apo_b REAL
    `);
    console.log("[migration] task #415: healthspan KPI columns ensured");
  } catch (e: unknown) {
    console.error("[migration] task #415 healthspan KPI cols FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #415 — DEXA T-score / Z-score columns on body_composition.
  // The osteoporosis cutoff (T ≤ -2.5) lives here so the BMD trajectory
  // card can surface the clinical criterion alongside the raw g/cm².
  try {
    await db.execute(sql`
      ALTER TABLE body_composition
        ADD COLUMN IF NOT EXISTS bmd_t_score REAL,
        ADD COLUMN IF NOT EXISTS bmd_z_score REAL
    `);
    console.log("[migration] task #415: DEXA T/Z-score columns ensured");
  } catch (e: unknown) {
    console.error("[migration] task #415 DEXA T/Z cols FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #414 — Shift-work / Circadian-aware modulator. Adds default-shift
  // schedule + live shift state on user_profiles, and per-day disruption
  // signals on daily_check_ins. Idempotent.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS default_shift_schedule jsonb,
        ADD COLUMN IF NOT EXISTS current_shift_type text,
        ADD COLUMN IF NOT EXISTS current_shift_started_at timestamp,
        ADD COLUMN IF NOT EXISTS current_shift_ends_at timestamp,
        ADD COLUMN IF NOT EXISTS last_long_haul_travel_at timestamp
    `);
    await db.execute(sql`
      ALTER TABLE daily_check_ins
        ADD COLUMN IF NOT EXISTS on_shift boolean,
        ADD COLUMN IF NOT EXISTS shift_sleep_start timestamp,
        ADD COLUMN IF NOT EXISTS shift_sleep_end timestamp,
        ADD COLUMN IF NOT EXISTS shift_sleep_quality integer,
        ADD COLUMN IF NOT EXISTS crossed_timezones boolean,
        ADD COLUMN IF NOT EXISTS circadian_severity text
    `);
    console.log("[migration] task #414: shift-work / circadian columns ensured");
  } catch (e: unknown) {
    console.error("[migration] task #414 FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  if (process.env.NODE_ENV === "development") {
    assertDevOnly("dev-test-user seed block");
    await authStorage.upsertUser({ id: DEV_USER_ID, email: DEV_USER.email, firstName: DEV_USER.firstName, lastName: DEV_USER.lastName, profileImageUrl: null });
    const existingProfile = await storage.getUserProfile(DEV_USER_ID);
    if (!existingProfile) {
      await storage.upsertUserProfile({ userId: DEV_USER_ID, role: "coach" });
    } else if (!existingProfile.role) {
      await storage.upsertUserProfile({ userId: DEV_USER_ID, role: "coach" });
    }
    const existingCoach = await storage.getCoachProfile(DEV_USER_ID);
    if (!existingCoach) {
      await storage.upsertCoachProfile({ coachUserId: DEV_USER_ID, businessName: "VOLT Demo Coaching", bio: "Dev test coach account", onboardingComplete: true });
    } else if (!existingCoach.onboardingComplete) {
      await storage.upsertCoachProfile({ coachUserId: DEV_USER_ID, onboardingComplete: true });
    }
    console.log("[dev] Dev user seeded:", DEV_USER_ID);

    // Seed 60 dummy clients (runs async so startup is not blocked)
    storage.getCoachClients(DEV_USER_ID).then(async (existing) => {
      if (existing.length < 60) {
        console.log("[dev] Seeding dummy clients...");
        await seedDummyClients(storage, authStorage, DEV_USER_ID);
      }
    }).catch((e) => console.error("[dev] Client seed failed:", e.message));

    // Seed payment history for dummy clients (idempotent — skips if already seeded)
    seedDevPayments(DEV_USER_ID).catch((e) => console.error("[dev] Payment seed failed:", e.message));
  }

  // One-time startup migration: mark all pre-existing coaches as onboarding-complete
  // so they bypass the wizard. Runs exactly once per environment, tracked via the
  // system_migrations table (migration marker pattern). Awaited before accepting
  // requests to eliminate any first-boot race condition.
  try {
    const backfillDone = await storage.hasRanMigration("coach_onboarding_backfill_v1");
    if (!backfillDone) {
      await storage.backfillCoachOnboarding();
      await storage.markMigrationRan("coach_onboarding_backfill_v1");
      console.log("[migration] coach_onboarding_backfill_v1: marked all existing coaches onboardingComplete=true");
    }
  } catch (e: unknown) {
    console.error("[migration] coach_onboarding_backfill_v1 failed:", e instanceof Error ? e.message : e);
  }

  // Task #195: ensure the new coach pricing & credentials tables exist, then
  // backfill from the legacy single-rate / text[]-certification fields. Done
  // here (instead of via drizzle-kit push) for the same reason as the other
  // migrations above — single startup path, no manual ops.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coach_rates (
        id SERIAL PRIMARY KEY,
        coach_user_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'single',
        title TEXT NOT NULL,
        description TEXT,
        price_cents INTEGER NOT NULL,
        cadence TEXT NOT NULL DEFAULT 'per_session',
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS coach_rates_coach_idx ON coach_rates (coach_user_id)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coach_promos (
        id SERIAL PRIMARY KEY,
        coach_user_id TEXT NOT NULL,
        headline TEXT NOT NULL,
        description TEXT,
        discount_percent INTEGER,
        starts_at TIMESTAMP,
        ends_at TIMESTAMP,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS coach_promos_coach_idx ON coach_promos (coach_user_id)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coach_discount_codes (
        id SERIAL PRIMARY KEY,
        coach_user_id TEXT NOT NULL,
        code TEXT NOT NULL,
        discount_type TEXT NOT NULL DEFAULT 'percent',
        discount_value INTEGER NOT NULL,
        max_redemptions INTEGER,
        redemption_count INTEGER NOT NULL DEFAULT 0,
        expires_at TIMESTAMP,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP DEFAULT NOW(),
        CONSTRAINT coach_discount_code_unique UNIQUE (coach_user_id, code)
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coach_accolades (
        id SERIAL PRIMARY KEY,
        coach_user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        year INTEGER,
        file_url TEXT,
        file_name TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS coach_accolades_coach_idx ON coach_accolades (coach_user_id)`);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coach_certifications (
        id SERIAL PRIMARY KEY,
        coach_user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        issuer TEXT,
        year INTEGER,
        file_url TEXT,
        file_name TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS coach_certifications_coach_idx ON coach_certifications (coach_user_id)`);
    console.log("[migration] coach pricing & credentials tables ensured");
  } catch (e: unknown) {
    console.error("[migration] coach pricing tables FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }
  try {
    const pricingBackfillDone = await storage.hasRanMigration("coach_pricing_backfill_v1");
    if (!pricingBackfillDone) {
      await storage.backfillCoachPricing();
      await storage.markMigrationRan("coach_pricing_backfill_v1");
      console.log("[migration] coach_pricing_backfill_v1: legacy rate + cert text[] migrated to new tables");
    }
  } catch (e: unknown) {
    console.error("[migration] coach_pricing_backfill_v1 failed:", e instanceof Error ? e.message : e);
  }

  // ── Task #260: scheduling polish columns ─────────────────────────────────
  // Two new coach-level scheduling preferences gate booking-info and the
  // POST /api/sessions overlap check. Ship them idempotently here so envs
  // that haven't run db:push since this commit don't 500 on profile load.
  try {
    await db.execute(sql`
      ALTER TABLE coach_profiles
        ADD COLUMN IF NOT EXISTS default_buffer_minutes integer DEFAULT 0 NOT NULL,
        ADD COLUMN IF NOT EXISTS min_lead_hours integer DEFAULT 0 NOT NULL
    `);
    // Also ensure the coach_availability table exists. The schema declares
    // it but environments that pre-date this migration may be missing the
    // table entirely (booking-info would 500 otherwise).
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS coach_availability (
        id SERIAL PRIMARY KEY,
        coach_user_id VARCHAR NOT NULL,
        day_of_week INTEGER NOT NULL,
        start_hour INTEGER NOT NULL,
        end_hour INTEGER NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS coach_availability_coach_idx ON coach_availability (coach_user_id)`);
    console.log("[migration] coach scheduling polish columns + availability table ensured");
  } catch (e: unknown) {
    console.error("[migration] coach scheduling polish FAILED:", e instanceof Error ? e.message : e);
  }

  // ── Affiliate v2 column ensures ────────────────────────────────────────────
  // The v2 portal added sub-ID tracking on click + signup ledgers and
  // Stripe transfer / failure receipts on payouts. These columns ship via
  // shared/schema.ts but `db:push` is not part of the deploy pipeline, so
  // we ensure them idempotently at boot before any /api/affiliate route
  // is registered. Each statement is `IF NOT EXISTS` so re-runs are safe.
  try {
    await db.execute(sql`ALTER TABLE referral_clicks ADD COLUMN IF NOT EXISTS sub_id TEXT`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS referral_clicks_sub_id_idx ON referral_clicks (sub_id)`);
    await db.execute(sql`ALTER TABLE attributed_signups ADD COLUMN IF NOT EXISTS sub_id TEXT`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS attributed_signups_sub_id_idx ON attributed_signups (sub_id)`);
    await db.execute(sql`ALTER TABLE affiliate_payouts ADD COLUMN IF NOT EXISTS stripe_transfer_id TEXT`);
    await db.execute(sql`ALTER TABLE affiliate_payouts ADD COLUMN IF NOT EXISTS failure_reason TEXT`);
    console.log("[migration] affiliate v2 columns ensured (sub_id, stripe_transfer_id, failure_reason)");
  } catch (e: unknown) {
    console.error("[migration] affiliate v2 columns FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // ── Task #262: wearables sync visibility & resilience ─────────────────────
  // Adds last-successful-sync tracking, optional device label, and
  // backfill-state columns to wearable_connections + a new preferences table
  // for per-metric source-of-truth picks. db:push is not in the deploy
  // pipeline, so ensure these idempotently here so /api/wearables/connections
  // doesn't 500 immediately after deploy.
  try {
    await db.execute(sql`
      ALTER TABLE wearable_connections
        ADD COLUMN IF NOT EXISTS last_successful_sync_at TIMESTAMP,
        ADD COLUMN IF NOT EXISTS device_label TEXT,
        ADD COLUMN IF NOT EXISTS backfill_status TEXT,
        ADD COLUMN IF NOT EXISTS backfill_requested_at TIMESTAMP,
        ADD COLUMN IF NOT EXISTS backfill_completed_at TIMESTAMP
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS wearable_metric_preferences (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        metric TEXT NOT NULL,
        provider TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS wearable_metric_pref_user_metric
        ON wearable_metric_preferences (user_id, metric)
    `);
    console.log("[migration] wearable sync visibility columns + metric prefs table ensured");
  } catch (e: unknown) {
    console.error("[migration] wearable sync visibility FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // workout_logs: warmup/cooldown checklist persistence — added so the
  // athlete's checked items survive a refresh / re-open of the workout
  // screen instead of resetting to all-unchecked local state.
  try {
    await db.execute(sql`
      ALTER TABLE workout_logs
        ADD COLUMN IF NOT EXISTS warmup_checked JSONB,
        ADD COLUMN IF NOT EXISTS cooldown_checked JSONB
    `);
    console.log("[migration] workout_logs warmup/cooldown checklist columns ensured");
  } catch (e: unknown) {
    console.error("[migration] workout_logs checklist FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Pause-and-resume columns. `started_at` is the authoritative session
  // start surfaced to the UI; `is_finished` flips true on Finish/End
  // early. NOTE: `completed_at` defaults to NOW() at row creation, so we
  // CANNOT use its presence to mark rows finished (that would close
  // active sessions on every restart). Instead we backfill is_finished
  // only on rows that have a duration recorded (set exclusively by the
  // finish flow), which reliably identifies pre-feature finished logs
  // without ever touching in-progress ones.
  try {
    await db.execute(sql`
      ALTER TABLE workout_logs
        ADD COLUMN IF NOT EXISTS started_at TIMESTAMP DEFAULT now(),
        ADD COLUMN IF NOT EXISTS is_finished BOOLEAN DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS current_exercise_index INTEGER DEFAULT 0
    `);
    await db.execute(sql`
      UPDATE workout_logs
        SET started_at = COALESCE(started_at, completed_at, now())
        WHERE started_at IS NULL
    `);
    await db.execute(sql`
      UPDATE workout_logs
        SET is_finished = TRUE
        WHERE duration IS NOT NULL AND is_finished IS DISTINCT FROM TRUE
    `);
    console.log("[migration] workout_logs.started_at + is_finished + current_exercise_index ensured");
  } catch (e: unknown) {
    console.error("[migration] workout_logs.startedAt/isFinished FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #263: PAR-Q+ clearance audit log. We added explicit columns so the
  // coach client-detail page can render an audit trail (timestamp, coach,
  // optional note) without parsing resultJson, and so the same note can be
  // surfaced on the athlete side. Idempotent boot migration mirrors the
  // affiliate block above; db:push is not in the deploy pipeline.
  //
  // While at it we also self-heal `acknowledged_at` and
  // `acknowledged_by_user_id` on `clinical_assessments`: those columns have
  // been in the Drizzle schema for a while but were never migrated into the
  // live DB, which broke `getClinicalAssessments()` (a `SELECT *` over the
  // schema columns) the moment any code path touched the new clearance-note
  // columns and forced a fresh boot. Adding them here keeps the coach
  // acknowledgement flow consistent end-to-end.
  try {
    await db.execute(sql`ALTER TABLE clinical_assessments ADD COLUMN IF NOT EXISTS acknowledged_at timestamp`);
    await db.execute(sql`ALTER TABLE clinical_assessments ADD COLUMN IF NOT EXISTS acknowledged_by_user_id text`);
    await db.execute(sql`ALTER TABLE clinical_assessments ADD COLUMN IF NOT EXISTS clearance_note text`);
    await db.execute(sql`ALTER TABLE clinical_assessment_history ADD COLUMN IF NOT EXISTS clearance_note text`);
    await db.execute(sql`ALTER TABLE clinical_assessment_history ADD COLUMN IF NOT EXISTS acknowledged_by_user_id text`);
    console.log("[migration] PAR-Q+ clearance audit columns ensured (acknowledged_at, acknowledged_by_user_id, clearance_note)");
  } catch (e: unknown) {
    console.error("[migration] PAR-Q+ clearance audit columns FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // ── Task #266: biomarker_panels (coach-entered lab triage) ──────────────
  // Coach manually enters Free T, cortisol, ferritin, 25(OH)D, hs-CRP, hgb
  // per client per date. Compute layer derives the 5-tier T:C traffic light
  // and athletic-optimal micronutrient flags. db:push is not in the deploy
  // pipeline, so ensure the table idempotently here.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS biomarker_panels (
        id SERIAL PRIMARY KEY,
        client_user_id TEXT NOT NULL,
        coach_user_id TEXT NOT NULL,
        lab_date TEXT NOT NULL,
        sex TEXT,
        free_testosterone_ng_dl REAL,
        cortisol_ug_dl REAL,
        ferritin_ng_ml REAL,
        vitamin_d_ng_ml REAL,
        hs_crp_mg_l REAL,
        hemoglobin_g_dl REAL,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS biomarker_panels_client_idx ON biomarker_panels (client_user_id, lab_date DESC)`);
    // Task #415 — Healthspan lipid panel columns added in-place so existing
    // panels keep working and new confirms can store ApoB / lipids / Lp(a).
    await db.execute(sql`ALTER TABLE biomarker_panels ADD COLUMN IF NOT EXISTS apo_b_mg_dl REAL`);
    await db.execute(sql`ALTER TABLE biomarker_panels ADD COLUMN IF NOT EXISTS ldl_mg_dl REAL`);
    await db.execute(sql`ALTER TABLE biomarker_panels ADD COLUMN IF NOT EXISTS hdl_mg_dl REAL`);
    await db.execute(sql`ALTER TABLE biomarker_panels ADD COLUMN IF NOT EXISTS triglycerides_mg_dl REAL`);
    await db.execute(sql`ALTER TABLE biomarker_panels ADD COLUMN IF NOT EXISTS lp_a_mg_dl REAL`);
    console.log("[migration] biomarker_panels table ensured");
  } catch (e: unknown) {
    console.error("[migration] biomarker_panels FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #415 — biomarker_history (longitudinal store) ─────────────────────
  // Decoupled from any single document so VO2 max from vo2max labs, ApoB
  // from blood panels, BMD from DEXA, and RMR from RMR tests all stack into
  // one time-series for the Healthspan trajectory charts. Unique on
  // (user, key, observed_date) so re-confirming a lab updates the value
  // rather than creating duplicates.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS biomarker_history (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value REAL NOT NULL,
        unit TEXT NOT NULL,
        observed_date TEXT NOT NULL,
        source TEXT NOT NULL,
        lab_report_id INTEGER,
        biomarker_panel_id INTEGER,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS biomarker_history_user_key_date_idx
        ON biomarker_history (user_id, key, observed_date)
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS biomarker_history_user_key_idx
        ON biomarker_history (user_id, key)
    `);
    console.log("[migration] task #415: biomarker_history ensured");
  } catch (e: unknown) {
    console.error("[migration] task #415 biomarker_history FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #415 — Backfill biomarker_history from pre-existing reports
  // (biomarker_panels, vo2_test_results, body_composition with BMD,
  // lab_reports with parsed RMR). MUST run after biomarker_panels lipid
  // columns and biomarker_history table + unique index are ensured.
  // Idempotent via ON CONFLICT (user_id, key, observed_date) DO NOTHING
  // — re-runs on every boot are safe no-ops once rows are populated.
  try {
    await db.execute(sql`
      INSERT INTO biomarker_history (user_id, key, value, unit, observed_date, source, biomarker_panel_id, lab_report_id)
      SELECT bp.client_user_id, k.key, k.value, k.unit, bp.lab_date, 'biomarker_panel', bp.id, NULL
      FROM biomarker_panels bp
      CROSS JOIN LATERAL (VALUES
        ('apoB',             bp.apo_b_mg_dl,             'mg/dL'),
        ('ldl',              bp.ldl_mg_dl,               'mg/dL'),
        ('hdl',              bp.hdl_mg_dl,               'mg/dL'),
        ('triglycerides',    bp.triglycerides_mg_dl,     'mg/dL'),
        ('lpA',              bp.lp_a_mg_dl,              'mg/dL'),
        ('hsCRP',            bp.hs_crp_mg_l,             'mg/L'),
        ('ferritin',         bp.ferritin_ng_ml,          'ng/mL'),
        ('vitaminD',         bp.vitamin_d_ng_ml,         'ng/mL'),
        ('freeTestosterone', bp.free_testosterone_ng_dl, 'ng/dL'),
        ('cortisol',         bp.cortisol_ug_dl,          'µg/dL'),
        ('hemoglobin',       bp.hemoglobin_g_dl,         'g/dL')
      ) AS k(key, value, unit)
      WHERE k.value IS NOT NULL AND bp.lab_date IS NOT NULL
      ON CONFLICT (user_id, key, observed_date) DO NOTHING
    `);
    await db.execute(sql`
      INSERT INTO biomarker_history (user_id, key, value, unit, observed_date, source, biomarker_panel_id, lab_report_id)
      SELECT v.user_id, 'vo2max', v.estimated_vo2, 'ml/kg/min',
             to_char(COALESCE(v.recorded_at, NOW()), 'YYYY-MM-DD'),
             COALESCE(v.source, 'field_test'), NULL, NULL
      FROM vo2_test_results v
      WHERE v.user_id IS NOT NULL AND v.estimated_vo2 IS NOT NULL
      ON CONFLICT (user_id, key, observed_date) DO NOTHING
    `);
    await db.execute(sql`
      INSERT INTO biomarker_history (user_id, key, value, unit, observed_date, source, biomarker_panel_id, lab_report_id)
      SELECT bc.user_id, 'bmd', bc.bone_density_g_cm2, 'g/cm²',
             to_char(COALESCE(bc.recorded_at, NOW()), 'YYYY-MM-DD'),
             COALESCE(bc.source, 'dexa'), NULL, NULL
      FROM body_composition bc
      WHERE bc.user_id IS NOT NULL AND bc.bone_density_g_cm2 IS NOT NULL
      ON CONFLICT (user_id, key, observed_date) DO NOTHING
    `);
    // RMR lives inside lab_reports.parsed_values JSONB. Pull only
    // confirmed reports of type=rmr where measuredRmrKcal is set.
    await db.execute(sql`
      INSERT INTO biomarker_history (user_id, key, value, unit, observed_date, source, biomarker_panel_id, lab_report_id)
      SELECT lr.user_id, 'rmr',
             (lr.parsed_values->>'measuredRmrKcal')::real,
             'kcal/day',
             COALESCE(lr.test_date, to_char(COALESCE(lr.confirmed_at, lr.created_at, NOW()), 'YYYY-MM-DD')),
             'rmr', NULL, lr.id
      FROM lab_reports lr
      WHERE lr.type = 'rmr'
        AND lr.status = 'confirmed'
        AND lr.parsed_values ? 'measuredRmrKcal'
        AND (lr.parsed_values->>'measuredRmrKcal') ~ '^[0-9]+(\.[0-9]+)?$'
      ON CONFLICT (user_id, key, observed_date) DO NOTHING
    `);
    console.log("[migration] task #415: biomarker_history backfill applied");
  } catch (e: unknown) {
    console.error("[migration] task #415 biomarker_history backfill FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Audio cue library tables — idempotent ensure-or-create. System rows
  // are seeded write-once; user/coach overrides are append-only.
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS cue_library_entries (
        id SERIAL PRIMARY KEY,
        context_key TEXT NOT NULL,
        trigger TEXT NOT NULL,
        sequence INTEGER NOT NULL DEFAULT 0,
        text TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'browser',
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        cue_key TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW() NOT NULL,
        updated_at TIMESTAMP DEFAULT NOW() NOT NULL
      )
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cue_library_entries_ctx_seq_uidx
        ON cue_library_entries (context_key, trigger, sequence)
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS cue_overrides (
        id SERIAL PRIMARY KEY,
        owner_type TEXT NOT NULL,
        owner_user_id TEXT NOT NULL,
        client_user_id TEXT,
        context_key TEXT NOT NULL,
        trigger TEXT NOT NULL,
        sequence INTEGER NOT NULL DEFAULT 0,
        parent_entry_id INTEGER,
        text TEXT,
        channel TEXT,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        cue_key TEXT,
        created_at TIMESTAMP DEFAULT NOW() NOT NULL,
        updated_at TIMESTAMP DEFAULT NOW() NOT NULL
      )
    `);
    // Two partial unique indexes — one for client-scoped rows, one for
    // coach-wide / user rows where `client_user_id IS NULL`. Postgres treats
    // NULLs as distinct in regular unique indexes which would let duplicate
    // (owner, context, trigger, seq) rows accumulate every time a user
    // toggled their own override; the IS NULL partial index closes that
    // hole. Drop the legacy single index if it exists from an earlier boot.
    await db.execute(sql`DROP INDEX IF EXISTS cue_overrides_owner_ctx_uidx`);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cue_overrides_no_client_ctx_uidx
        ON cue_overrides (owner_type, owner_user_id, context_key, trigger, sequence)
        WHERE client_user_id IS NULL
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS cue_overrides_client_ctx_uidx
        ON cue_overrides (owner_type, owner_user_id, client_user_id, context_key, trigger, sequence)
        WHERE client_user_id IS NOT NULL
    `);
    // One-time cleanup: an earlier seed wrote FMS sub-pattern setup lines
    // under trigger="step:0", but the per-step playback layer fires `start`
    // when the active scan segment changes. Drop the orphaned rows so the
    // catalog only holds the live trigger names.
    await db.execute(sql`
      DELETE FROM cue_library_entries
      WHERE context_key LIKE 'assessment:fms:%'
        AND trigger = 'step:0'
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS cue_voice_prefs (
        user_id TEXT PRIMARY KEY,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        rep_counts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        countdown_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        form_reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        motivational_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        ai_tip_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        voice TEXT NOT NULL DEFAULT 'nova',
        speed REAL NOT NULL DEFAULT 1.0,
        intro_completed_at TIMESTAMP,
        updated_at TIMESTAMP DEFAULT NOW() NOT NULL
      )
    `);

    // Task #421 — Tactical Audio columns. Defensive ADD COLUMN IF NOT EXISTS
    // so existing rows pick up the new fields without losing prefs. All
    // four are gated additions; defaults match the schema definition.
    await db.execute(sql`
      ALTER TABLE cue_voice_prefs
        ADD COLUMN IF NOT EXISTS tactical_audio_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS tactical_verbosity TEXT NOT NULL DEFAULT 'standard',
        ADD COLUMN IF NOT EXISTS velocity_callouts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS post_set_summary_enabled BOOLEAN NOT NULL DEFAULT TRUE
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS tts_audio_cache (
        hash TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        voice TEXT NOT NULL,
        speed REAL NOT NULL,
        audio TEXT NOT NULL,
        content_type TEXT NOT NULL DEFAULT 'audio/mpeg',
        byte_size INTEGER NOT NULL,
        created_at TIMESTAMP DEFAULT NOW() NOT NULL,
        last_served_at TIMESTAMP DEFAULT NOW() NOT NULL
      )
    `);
    console.log("[migration] task #349: cue library + voice prefs + tts cache tables ensured");

    // Re-seed system cues every boot. The unique index on
    // (context_key, trigger, sequence) makes this an upsert in practice;
    // user/coach overrides live in cue_overrides and are never touched.
    const { SEED_CUE_LIBRARY } = await import("./cue-library-seed");
    await storage.upsertCueLibraryEntries(SEED_CUE_LIBRARY);
    console.log(`[migration] task #349: seeded ${SEED_CUE_LIBRARY.length} system cue rows`);
  } catch (e: unknown) {
    console.error("[migration] task #349 cue library FAILED:", e instanceof Error ? e.message : e);
    throw e;
  }

  // Task #361 — Persisted meal plans, shopping lists, dietitian chat, and
  // dietary preference chips on user_profiles. All idempotent ALTER /
  // CREATE so the inline pattern (instead of `npm run db:push`) is safe.
  try {
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS dietary_prefs text[],
        ADD COLUMN IF NOT EXISTS dietary_restrictions text[]
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS meal_plans (
        id serial PRIMARY KEY,
        user_id text NOT NULL UNIQUE,
        days jsonb NOT NULL,
        source text NOT NULL DEFAULT 'manual',
        updated_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      ALTER TABLE meal_plans ADD COLUMN IF NOT EXISTS week_start text
    `);
    // Task #398 — Sleep Optimization Hub. Per-night canonical sleep row,
    // wearable or manual. Idempotent boot migration mirrors the pattern in
    // task #397 above; the (user_id, date) unique constraint guarantees
    // wearable rows overwrite manual rows for the same night.
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS sleep_logs (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        date text NOT NULL,
        source text NOT NULL,
        duration_hours real,
        bedtime text,
        waketime text,
        quality_rating integer,
        hrv_ms real,
        stages jsonb,
        hygiene jsonb,
        hygiene_score integer,
        score integer,
        notes text,
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now(),
        CONSTRAINT sleep_logs_user_date UNIQUE (user_id, date)
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS shopping_lists (
        id serial PRIMARY KEY,
        user_id text NOT NULL UNIQUE,
        mode text NOT NULL DEFAULT 'weekly',
        categories jsonb NOT NULL,
        checked_keys text[] NOT NULL DEFAULT ARRAY[]::text[],
        meal_plan_id integer,
        source text NOT NULL DEFAULT 'manual',
        updated_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS dietitian_messages (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        role text NOT NULL,
        content text NOT NULL,
        has_plan boolean NOT NULL DEFAULT false,
        has_shop boolean NOT NULL DEFAULT false,
        created_at timestamp DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS dietitian_messages_user_created_idx
        ON dietitian_messages (user_id, created_at)
    `);
    // task #363: persist parsed plan/shop JSON so approval cards survive
    // a hard refresh (no need to re-parse fences from content).
    await db.execute(sql`
      ALTER TABLE dietitian_messages
        ADD COLUMN IF NOT EXISTS proposed_plan jsonb
    `);
    await db.execute(sql`
      ALTER TABLE dietitian_messages
        ADD COLUMN IF NOT EXISTS proposed_shop jsonb
    `);
    console.log("[migration] task #361: dietitian + meal_plans + shopping_lists + dietary prefs ensured");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[migration] task #361 FAILED:", msg);
  }

  if (process.env.NODE_ENV === "development") {
    assertDevOnly("dev role-toggle endpoints");
    app.post("/api/dev/toggle-role", async (_req, res) => {
      const profile = await storage.getUserProfile(DEV_USER_ID);
      const next = profile?.role === "coach" ? "athlete" : "coach";
      await storage.upsertUserProfile({ userId: DEV_USER_ID, role: next });
      res.json({ role: next });
    });
    app.post("/api/dev/set-role", async (req, res) => {
      const desired = (req.body?.role ?? "").toString().toLowerCase();
      const next = desired === "coach" ? "coach" : "athlete";
      await storage.upsertUserProfile({ userId: DEV_USER_ID, role: next });
      res.json({ role: next });
    });
  }

  function getUserId(req: any): string {
    if (!req.user?.claims?.sub) {
      throw new Error("Unauthorized: No user ID found");
    }
    return req.user.claims.sub;
  }

  // Task #399 — Friends, streaks, leaderboards, feed.
  registerSocialRoutes(app, isAuthenticated, getUserId);


  app.get("/api/app-info", async (_req, res) => {
    const exercises = await storage.getExercises();
    const programs = await storage.getPrograms();
    res.json({
      name: "VOLT",
      tagline: "Smart Fitness Tracking & AI Coaching",
      description: "A comprehensive fitness tracking app with evidence-based Powerbuilding and Fundamentals programs. Features AI-powered video coaching with real-time form analysis, smart progressive overload, recovery guidance, volume tracking, body composition analysis, nutrition logging, and gamified challenges.",
      version: "1.0.0",
      techStack: {
        frontend: "React + TypeScript + Vite + TailwindCSS + shadcn/ui",
        backend: "Express.js + TypeScript",
        database: "PostgreSQL (Neon) with Drizzle ORM",
        ai: "OpenAI GPT-4o (form analysis, program generation, progress photo analysis)",
        poseDetection: "MediaPipe Pose Landmarker (real-time body tracking)"
      },
      stats: {
        totalExercises: exercises.length,
        totalPrograms: programs.length,
        muscleGroups: Array.from(new Set(exercises.map(e => e.muscleGroup))),
      },
      features: [
        { name: "Program Selection", path: "/programs", description: "Browse and start Powerbuilding, Fundamentals, or custom training programs" },
        { name: "Workout Logging", path: "/workout", description: "Log sets with weight, reps, RPE. Smart rest timer with audio alerts. Exercise swap and superset support." },
        { name: "AI Video Coach", path: "/video-coach", description: "Real-time pose detection with MediaPipe, automatic rep counting, and AI-powered form analysis feedback" },
        { name: "AI Spotter Mode", path: "/ai-spotter", description: "Simulated real-time spotting with rep counter, form quality traffic light, and post-set AI analysis" },
        { name: "Smart Progression", description: "Automatic progressive overload suggestions based on previous performance and RPE" },
        { name: "Analytics Dashboard", path: "/analytics", description: "Volume progression charts, strength curves (e1RM tracking), muscle group breakdown, progress comparison between time periods" },
        { name: "Body Recomp Quest", path: "/recomp", description: "Gamified body composition tracker with RPG-style muscle XP, achievement badges, progress photo upload, and AI photo analysis" },
        { name: "Personal Records", path: "/records", description: "Track best e1RM, 3RM, 5RM, and volume records per exercise with muscle group filtering" },
        { name: "Nutrition Logging", path: "/nutrition", description: "Daily macro tracker with meal-type grouping, progress bars for calories/protein/carbs/fat against profile targets" },
        { name: "Report Cards", path: "/report-card", description: "Weekly/monthly performance grades for adherence, set completion, volume trend, and body composition" },
        { name: "Recovery & Wellness", path: "/recovery-score", description: "Daily wellness check-in with computed readiness score (0-100) and training recommendations" },
        { name: "Custom Program Builder", path: "/program-builder", description: "Create custom workout programs with exercise selection, sets/reps/RPE configuration, and multi-day scheduling" },
        { name: "AI Program Generator", path: "/programs", description: "Multi-step quiz generating complete personalized programs via OpenAI GPT-4o" },
        { name: "Gamified Challenges", path: "/challenges", description: "Weekly/monthly fitness challenges with progress tracking and badge rewards" },
        { name: "Workout Music", path: "/workout-music", description: "Tempo-matched playlist suggestions (100-180 BPM) with Spotify/Apple Music integration" },
        { name: "Workout Calendar", path: "/calendar", description: "Calendar view of all completed workouts with daily detail drill-down" },
        { name: "Exercise Library", path: "/exercises", description: "Complete exercise database with form cues, video guides, alternative exercises, and set history" },
        { name: "Profile & Onboarding", path: "/profile", description: "Guided questionnaire for personal info, macro calculation (Mifflin-St Jeor TDEE), and program recommendations" },
        { name: "VO2max Cardio Training", path: "/cardio", description: "Heart rate zone calculator, VO2max testing protocols, and personalized cardio programs" },
        { name: "Creatine Tracker", path: "/creatine", description: "Creatine saturation monitoring with loading/maintenance phase tracking" },
        { name: "Social Sharing", path: "/share", description: "Canvas-rendered workout summary cards with PNG download and Web Share API" },
        { name: "Streak System", description: "Workout streak tracking with streak freeze system and confetti celebrations" },
        { name: "Warm-up/Cool-down Generator", description: "Smart warm-up and cool-down routines based on workout type" },
        { name: "Voice Coaching", description: "Audio coaching cues during workouts" },
      ],
      design: {
        style: "Nike Training Club-inspired premium aesthetic",
        theme: "Dark mode with glassmorphism, gradients, and smooth animations",
        typography: "Inter font family",
        components: "shadcn/ui component library with custom styling"
      },
      pages: [
        "/", "/programs", "/programs/:id", "/workout", "/analytics", "/video-coach",
        "/recomp", "/profile", "/cardio", "/creatine", "/volume", "/nutrition",
        "/records", "/report-card", "/exercises", "/calendar", "/share/:id",
        "/warmup-cooldown", "/program-builder", "/recovery-score", "/challenges",
        "/workout-music", "/ai-spotter"
      ],
      apiEndpoints: [
        "GET /api/app-info - This endpoint (app summary for AI assessment)",
        "GET /api/exercises - All exercises with descriptions and alternatives",
        "GET /api/programs - All available training programs",
        "GET /api/dashboard - Dashboard overview with stats and recent activity",
        "GET /api/analytics/overview - Volume progression and strength curves",
        "GET /api/adherence - Workout adherence statistics",
        "GET /api/personal-records - Personal records across all exercises",
        "GET /api/body-composition - Body composition history",
        "GET /api/volume-analytics - Detailed volume analytics by muscle group",
        "POST /api/video-coach/analyze - AI form analysis from video frames",
        "POST /api/ai-program/generate - AI-powered program generation",
        "POST /api/custom-program - Create custom training programs",
      ]
    });
  });

  app.get("/api/exercises", async (_req, res) => {
    const data = await storage.getExercises();
    res.json(data);
  });

  app.get("/api/exercises/:id", async (req, res) => {
    const exercise = await storage.getExercise(Number(String(req.params.id)));
    if (!exercise) return res.status(404).json({ message: "Exercise not found" });
    res.json(exercise);
  });

  // Task #437 — Exercise media lookup. Order:
  //   1. Cached `gif_url` on the row (fast path).
  //   2. If we have a `wger_exercise_id`, hit wger by id (O(1), no search).
  //   3. Otherwise run the wger name+equipment+muscle matcher; on a
  //      confident match, persist `wger_exercise_id` + (when empty)
  //      description / instructions / secondaryMovers in one write.
  //   4. If wger has no image and EXERCISE_GIF_FALLBACK=rapidapi, fall
  //      back to the legacy ExerciseDB GIF lookup so athletes mid-workout
  //      don't lose animated form demos.
  // Response shape unchanged: { gifUrl: string | null }.
  app.get("/api/exercises/:id/gif", async (req, res) => {
    const id = Number(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ gifUrl: null });

    const exercise = await storage.getExercise(id);
    if (!exercise) return res.status(404).json({ gifUrl: null });

    if (exercise.gifUrl) {
      return res.json({ gifUrl: exercise.gifUrl });
    }

    try {
      const wger = await import("./wger");
      let mediaUrl: string | null = null;
      // True iff linkWgerExercise() persisted gif_url for us via its
      // patch. Tracks actual write success rather than inferring it
      // from preconditions, so a unique-collision failure still falls
      // through to the explicit cache write below.
      let linkPatchPersistedGif = false;

      if (exercise.wgerExerciseId) {
        const info = await wger.getExerciseInfo(exercise.wgerExerciseId);
        mediaUrl = info?.imageUrl ?? null;
      } else {
        const matches = await wger.searchExerciseInfo(exercise.name, {
          equipment: exercise.equipment,
          muscleGroup: exercise.muscleGroup,
        });
        const best = wger.bestMatch(matches);
        if (best) {
          const cand = best.candidate;
          mediaUrl = cand.imageUrl ?? null;
          // Only fill empty fields — never overwrite curated copy.
          const patch: Record<string, unknown> = {};
          if (mediaUrl) patch.gifUrl = mediaUrl;
          if (!exercise.description && cand.description) patch.description = cand.description;
          if (!exercise.instructions && cand.description) patch.instructions = cand.description;
          if ((!exercise.secondaryMovers || exercise.secondaryMovers.length === 0) && cand.secondaryMuscles.length > 0) {
            patch.secondaryMovers = cand.secondaryMuscles;
          }
          // Linking can fail with a unique-violation if another row was
          // already linked to this wger id (rare race). Don't fail the
          // request — keep mediaUrl so we can still serve the image.
          try {
            await storage.linkWgerExercise(id, cand.wgerId, patch);
            if (mediaUrl) linkPatchPersistedGif = true;
          } catch (linkErr) {
            console.warn("[wger] link collision", id, cand.wgerId, linkErr instanceof Error ? linkErr.message : linkErr);
          }
        }
      }

      // Optional RapidAPI ExerciseDB fallback for animated GIFs when
      // wger has no image. Off by default — set EXERCISE_GIF_FALLBACK=
      // rapidapi to enable. wger images are static photos and coverage
      // is incomplete; this preserves the in-workout UX for athletes
      // who specifically rely on animated form demos.
      if (!mediaUrl && process.env.EXERCISE_GIF_FALLBACK === "rapidapi") {
        const { fetchExerciseGif } = await import("./exercisedb");
        mediaUrl = await fetchExerciseGif(exercise.name);
      }

      // Cache the URL on the row so subsequent requests hit the fast
      // path above. Skip only when linkWgerExercise's patch already
      // persisted it; that boolean is set on actual write success, so
      // a link collision still triggers the explicit cache write here.
      if (mediaUrl && !linkPatchPersistedGif) {
        await storage.updateExerciseGifUrl(id, mediaUrl);
      }

      return res.json({ gifUrl: mediaUrl });
    } catch (err) {
      console.error("[wger] gif endpoint error:", err instanceof Error ? err.message : err);
      return res.json({ gifUrl: null });
    }
  });

  app.get("/api/programs", async (_req, res) => {
    const data = await storage.getPrograms();
    res.json(data);
  });

  // Pathway compatibility summary for the program library. Returns one
  // entry per program containing the list of conflicting exercises (with
  // the matched contraindication phrase) for the *caller's* active
  // pathway. Athletes without a clinical pathway get an empty object so
  // the client can keep the badge UI hidden. Registered before
  // /api/programs/:id so Express doesn't mistake "pathway-compatibility"
  // for an :id param.
  app.get("/api/programs/pathway-compatibility", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const profile = await storage.getUserProfile(userId);
    const pathway = (profile?.pathway || null) as PathwayKey | null;

    type ProgramSummary = {
      programId: number;
      totalExercises: number;
      conflicts: Array<{ exerciseId: number; exerciseName: string; phrase: string }>;
      // Task #277 — jump/run/agility movements locked by the ACL Return-
      // to-Sport gate (only populated when the athlete is on ACL protocol
      // AND the LSI/H:Q gate is not yet met). Front-end uses this to grey
      // out the same exercises in the program builder.
      aclLocked: Array<{ exerciseId: number; exerciseName: string; keyword: string }>;
    };
    const summaries: Record<number, ProgramSummary> = {};

    // Pre-compute the ACL gate once so we know whether to layer the
    // jump/run/agility lockout on top of any pathway contraindications.
    // The gate is only evaluated when the coach has flagged the athlete
    // as ACL protocol — otherwise the lockout is a no-op for everyone.
    const { computeAclGate, isAclLockedMovement } = await import("./rehab-progression");
    const aclEnabled = !!profile?.aclProtocol;
    let aclGateUnlocked = true;
    if (aclEnabled) {
      const tests = await storage.getAclTestResults(userId);
      const gate = computeAclGate(true, tests);
      aclGateUnlocked = gate.unlocked;
    }

    // Empty body for athletes with no pathway or a pathway with no
    // contraindications (fatLoss/hypertrophy/recomp/wedding) — no badge
    // or filter to render. Cheap early return saves the join, EXCEPT
    // when the athlete is ACL-locked: we still need to walk the catalog
    // so the builder can surface jump/run/agility locks.
    const skipPathwayScan = !pathway || PATHWAYS[pathway]?.contraindications.length === 0;
    if (skipPathwayScan && (!aclEnabled || aclGateUnlocked)) {
      return res.json({ pathway, aclProtocol: aclEnabled, aclGateUnlocked, programs: summaries });
    }

    // Seed every program with an empty summary first so callers always
    // get a deterministic entry per program. Without this, a program
    // that has no joined screening rows (zero exercises, or all rows
    // pointing to deleted exercises) would silently disappear from the
    // map and the card would render no badge at all — which the task
    // spec explicitly requires for every clinical-pathway athlete.
    const allPrograms = await storage.getPrograms();
    for (const p of allPrograms) {
      summaries[p.id] = { programId: p.id, totalExercises: 0, conflicts: [], aclLocked: [] };
    }

    const { exerciseConflictsWithPathway } = await import("@shared/pathways");
    const rows = await storage.getProgramExerciseScreeningRows();
    // Layered scan applies ACL jump/run/agility lock when relevant. We
    // only run the pathway phrase check when the athlete actually has a
    // contraindicated pathway — otherwise the loop is purely for the
    // ACL lockout pass.
    const aclShouldLock = aclEnabled && !aclGateUnlocked;
    // Track unique (program, exercise) pairs so an exercise that appears
    // on multiple workout days within the same program (e.g. squats on
    // both leg days of an upper/lower split) only counts once.
    const seen = new Set<string>();
    for (const row of rows) {
      const summary = summaries[row.programId] ??= {
        programId: row.programId,
        totalExercises: 0,
        conflicts: [],
        aclLocked: [],
      };
      const key = `${row.programId}:${row.exerciseId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      summary.totalExercises += 1;
      if (!skipPathwayScan && pathway) {
        const phrase = exerciseConflictsWithPathway(pathway, {
          name: row.name,
          muscleGroup: row.muscleGroup,
          description: row.description,
          contraindicatedFor: row.contraindicatedFor,
        });
        if (phrase) {
          summary.conflicts.push({
            exerciseId: row.exerciseId,
            exerciseName: row.name,
            phrase,
          });
        }
      }
      if (aclShouldLock) {
        const kw = isAclLockedMovement({
          name: row.name,
          muscleGroup: row.muscleGroup,
          description: row.description,
        });
        if (kw) {
          summary.aclLocked.push({
            exerciseId: row.exerciseId,
            exerciseName: row.name,
            keyword: kw,
          });
        }
      }
    }
    res.json({ pathway, aclProtocol: aclEnabled, aclGateUnlocked, programs: summaries });
  });

  app.get("/api/programs/:id", async (req, res) => {
    const program = await storage.getProgram(Number(String(req.params.id)));
    if (!program) return res.status(404).json({ message: "Program not found" });
    res.json(program);
  });

  app.get("/api/programs/:id/workouts", async (req, res) => {
    const workouts = await storage.getProgramWorkouts(Number(String(req.params.id)));
    res.json(workouts);
  });

  app.get("/api/program-workouts/:id/exercises", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    // Task #299 — forced-rest gate on the SERVE path. Returning the
    // exercise list during a forced-rest window would let the workout
    // screen render and effectively coach the athlete through a session
    // the substrate is meant to block. 423 Locked carries the structured
    // payload (`code`, `restedUntil`) so the UI can deterministically
    // route to the rest banner instead of the workout view. The dashboard
    // also reads /api/state-machine/me, so the banner is shown regardless
    // of whether the athlete first hits this route.
    if (!(await assertNotInForcedRest(userId, res))) return;
    const exercises = await storage.getProgramExercises(Number(String(req.params.id)));
    // Task #276 — Athlete-side automatic Low-EA volume cap. When the
    // requesting user is on the Recomp pathway and their latest EA
    // snapshot is in the clinical low band, every program exercise has
    // its prescribed `sets` reduced by the cap pct (default 25%, floor
    // 1) BEFORE leaving the API. This is the no-coach-needed enforcement
    // path: athletes hitting their workout, video-coach, or program
    // detail screens automatically see lower set counts the moment EA
    // drops, then automatically see them restored when EA recovers (the
    // helper returns null and we pass through unchanged). Endpoint is
    // gated by isAuthenticated so we always have a user context to
    // evaluate against.
    const cap = await getActiveLowEaCapForUser(userId);
    let working = cap
      ? exercises.map((e) => ({ ...e, sets: applyLowEaCapToSets(e.sets ?? 0, cap) }))
      : exercises;

    // Task #414 — Heavy-axial auto-swap. When circadian load warrants
    // (severe, OR mild + extended wakefulness) we substitute axial lifts
    // in-place using exercise_alternatives first, falling back to a
    // circadianSwap metadata flag so the UI can render the reason. This
    // stacks ON TOP of any clinical pathway gating already enforced
    // upstream (rehab/postpartum) — those run before this endpoint.
    try {
      const status = await computeShiftDisruptionForUser(userId);
      const sev = status.disruption?.severity ?? "none";
      const trigger = sev === "severe" || (sev === "mild" && (status.disruption?.hoursAwake ?? 0) >= 18);
      if (trigger) {
        const { isHeavyAxialExercise } = await import("@shared/circadian");
        // getProgramExercises returns the bare ProgramExercise rows — no
        // joined exercise object — so resolve names by id once up front.
        const exById = new Map<number, { id: number; name: string }>();
        await Promise.all(working.map(async (e) => {
          if (!exById.has(e.exerciseId)) {
            const ex = await storage.getExercise(e.exerciseId);
            if (ex) exById.set(e.exerciseId, { id: ex.id, name: ex.name });
          }
        }));
        const swapped = await Promise.all(working.map(async (e) => {
          const ex = exById.get(e.exerciseId) ?? null;
          if (!ex || !isHeavyAxialExercise(ex.name)) return e;
          let replacement: { id: number; name: string } | null = null;
          try {
            const alts = await storage.getExerciseAlternatives(ex.id);
            const first = alts[0];
            if (first?.alternativeExerciseId) {
              const altEx = await storage.getExercise(first.alternativeExerciseId);
              if (altEx?.name) replacement = { id: altEx.id, name: altEx.name };
            }
          } catch { /* alternatives optional */ }
          // Actually substitute the exercise when we have a curated
          // alternative — the workout UI will then prescribe the safer
          // movement directly. circadianSwap metadata carries the original
          // name + reason so the UI can show "swapped from X" with the
          // rationale banner.
          if (replacement) {
            return {
              ...e,
              exerciseId: replacement.id,
              circadianSwap: {
                originalExerciseId: ex.id,
                originalName: ex.name,
                replaceWith: replacement,
                severity: sev,
                applied: true,
                reason: `Swapped from ${ex.name} due to circadian load (${sev}).`,
              },
            };
          }
          return {
            ...e,
            circadianSwap: {
              originalExerciseId: ex.id,
              originalName: ex.name,
              replaceWith: null,
              severity: sev,
              applied: false,
              reason: `Heavy axial lift — coach review recommended due to circadian load (${sev}).`,
            },
          };
        }));
        working = swapped;
      }
    } catch (swapErr) {
      console.error("[program-exercises/circadian-swap] failed:", swapErr);
    }

    res.json(working);
  });

  app.get("/api/active-program", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const active = await storage.getActiveUserProgram(userId);
    res.json(active || null);
  });

  // Task #385 — Athlete-side training-calendar reschedule overrides.
  // GET returns all override rows for the active user-program so the
  // client can build a date->sessionKey override map. POST upserts a
  // single (dateKey, sessionKey) row; DELETE clears one row by dateKey.
  // Validates the userProgramId belongs to the requesting user before
  // any write so a coerced body can't mutate someone else's calendar.
  app.get("/api/training-reschedule-overrides", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const userProgramIdRaw = req.query.userProgramId;
    const upid = Number(userProgramIdRaw);
    if (!Number.isFinite(upid) || upid <= 0) {
      return res.status(400).json({ message: "userProgramId required" });
    }
    const owned = await storage.getUserProgram(upid);
    if (!owned || owned.userId !== userId) {
      return res.status(403).json({ message: "Not your program" });
    }
    const rows = await storage.getTrainingRescheduleOverrides(userId, upid);
    res.json(rows);
  });

  app.post("/api/training-reschedule-overrides", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const parsed = insertTrainingRescheduleOverrideSchema.safeParse({ ...req.body, userId });
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.dateKey)) {
      return res.status(400).json({ message: "dateKey must be YYYY-MM-DD" });
    }
    const owned = await storage.getUserProgram(parsed.data.userProgramId);
    if (!owned || owned.userId !== userId) {
      return res.status(403).json({ message: "Not your program" });
    }
    const created = await storage.upsertTrainingRescheduleOverride(parsed.data);
    res.json(created);
  });

  app.delete("/api/training-reschedule-overrides", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const upid = Number(req.query.userProgramId);
    const dateKey = String(req.query.dateKey ?? "");
    if (!Number.isFinite(upid) || upid <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return res.status(400).json({ message: "userProgramId + dateKey required" });
    }
    const owned = await storage.getUserProgram(upid);
    if (!owned || owned.userId !== userId) {
      return res.status(403).json({ message: "Not your program" });
    }
    await storage.deleteTrainingRescheduleOverride(userId, upid, dateKey);
    res.json({ ok: true });
  });

  app.get("/api/user-programs", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const data = await storage.getUserPrograms(userId);
    res.json(data);
  });

  app.post("/api/user-programs", isAuthenticated, async (req, res) => {
    const parsed = insertUserProgramSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);

    // ACL return-to-sport gate: if the athlete is on the ACL protocol and
    // the gate is unmet, refuse to assign a prebuilt program that contains
    // any jump/run/agility movement. Mirrors the /api/custom-program guard.
    const profile = await storage.getUserProfile(userId);
    if (profile?.aclProtocol && parsed.data.programId) {
      const { computeAclGate, isAclLockedMovement } = await import("./rehab-progression");
      const tests = await storage.getAclTestResults(userId);
      const gate = computeAclGate(true, tests);
      if (!gate.unlocked) {
        const workouts = await storage.getProgramWorkouts(parsed.data.programId);
        const programExercises = (
          await Promise.all(workouts.map((w) => storage.getProgramExercises(w.id)))
        ).flat();
        const lockedHits: Array<{ exerciseId: number; name: string; keyword: string }> = [];
        for (const pe of programExercises) {
          const ex = await storage.getExercise(pe.exerciseId);
          if (!ex) continue;
          const kw = isAclLockedMovement({
            name: ex.name,
            muscleGroup: ex.muscleGroup,
            description: ex.description,
          });
          if (kw) lockedHits.push({ exerciseId: ex.id, name: ex.name, keyword: kw });
        }
        if (lockedHits.length > 0) {
          return res.status(409).json({
            message:
              "ACL return-to-sport gate not yet cleared — this program contains jump/run/agility movements that are locked. Record a hop-test LSI ≥ 90% and an isokinetic H:Q ≥ 60% to unlock.",
            code: "acl_gate_locked",
            blocked: lockedHits,
            gate,
          });
        }
      }
    }

    await storage.deactivateAllUserPrograms(userId);
    const created = await storage.createUserProgram({ ...parsed.data, userId });
    // Task #299 — fire an immediate state-machine evaluation on program
    // activation so the new program gets a sub-program key seeded right
    // away (anchorDate / mesocycleComplete / first-block trigger picks
    // it). Without this, the activeSubProgramKey stays null until the
    // first event-driven sweep (workout-log/check-in) or the nightly
    // sweep, which leaves a visible gap in coach UI and breaks any gate
    // that consults the active key on first load.
    const { scheduleEvaluation } = await import("./state-machine/scheduler");
    scheduleEvaluation(userId);
    res.json(created);
  });

  app.patch("/api/user-programs/:id", isAuthenticated, async (req, res) => {
    const parsed = updateUserProgramSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const updated = await storage.updateUserProgram(Number(String(req.params.id)), parsed.data);
    res.json(updated);
  });

  app.get("/api/user-programs/:id/workout-logs", isAuthenticated, async (req, res) => {
    // IDOR guard — without this, any authenticated user can read another
    // athlete's workout history by guessing user_program ids. Owner is the
    // user_program.userId; coaches with an active relationship may also read.
    const userProgramId = Number(String(req.params.id));
    if (!Number.isFinite(userProgramId)) return res.status(400).json({ message: "Invalid id" });
    const userId = getUserId(req);
    const up = await storage.getUserProgram(userProgramId);
    if (!up) return res.status(404).json({ message: "User program not found" });
    if (up.userId !== userId) {
      const callerProfile = await storage.getUserProfile(userId);
      if (callerProfile?.role !== "coach") return res.status(403).json({ message: "Forbidden" });
      if (!up.userId) return res.status(403).json({ message: "Forbidden" });
      const rel = await storage.getCoachClient(userId, up.userId);
      if (!rel) return res.status(403).json({ message: "Forbidden" });
    }
    const logs = await storage.getWorkoutLogs(userProgramId);
    res.json(logs);
  });

  // Task #299 — forced-rest gate. The pain-rule trigger (≥6/10) sets
  // user_profiles.forced_rest_until = now+48h. This helper is the hard
  // server-side enforcement point: any workout-execution path consults
  // it and is hard-blocked while the window is open. The substrate-level
  // requirement is "force 2-day rest" — without this gate, the column is
  // observational only and athletes can still serve / log sessions.
  // Returns true when free to proceed; otherwise sends a 423 Locked
  // payload (chosen over 403 because it semantically describes a
  // temporary lock with a known expiry, and the UI can deterministically
  // render the rest banner from `restedUntil`) and returns false.
  // Pathway-agnostic on purpose: rehab, wedding, postpartum, recomp all
  // funnel through the same column.
  async function assertNotInForcedRest(userId: string, res: any): Promise<boolean> {
    if (!userId) return true;
    const profile = await storage.getUserProfile(userId);
    if (!profile?.forcedRestUntil) return true;
    const until = new Date(profile.forcedRestUntil);
    if (!Number.isFinite(until.getTime()) || until.getTime() <= Date.now()) return true;
    res.status(423).json({
      code: "forced_rest",
      message:
        "Forced rest period active — a pain check-in of 6/10 or higher triggered a 48-hour training block. The pathway will resume automatically once the window expires.",
      restedUntil: until.toISOString(),
    });
    return false;
  }

  app.post("/api/workout-logs", isAuthenticated, async (req, res) => {
    const parsed = insertWorkoutLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    // Task #299 — owner-resolution + ownership authorization. Two
    // requirements compose here:
    //
    //   (a) The forced-rest gate (assertNotInForcedRest) must run
    //       against the OWNER, not the caller. A coach legitimately
    //       creating a log for an athlete must still be blocked when
    //       the athlete is in their pain-rule rest window.
    //
    //   (b) The owner must be derived from AUTHORITATIVE sources only.
    //       Trusting a body-supplied `userId` would let any caller
    //       bypass the gate (and create logs for arbitrary athletes)
    //       by spoofing the field. The architect flagged this as a
    //       broken trust boundary on the safety-enforcement path.
    //
    // Resolution order, all server-side:
    //   1. user_programs.user_id when userProgramId is supplied (DB-truth).
    //   2. authenticated caller's id otherwise (freeform self-log).
    //
    // The body-supplied userId is then validated to match the resolved
    // owner; if the caller is not the owner, they must be a coach with
    // an active client relationship — same model as authorizeWorkoutLogAccess.
    const callerId = getUserId(req);
    let ownerId: string;
    if (parsed.data.userProgramId != null) {
      const up = await storage.getUserProgram(parsed.data.userProgramId);
      if (!up) return res.status(404).json({ message: "User program not found" });
      // Fail closed — if the row exists but has no owner, refuse rather
      // than defaulting to the caller. Authorization paths must never
      // implicitly grant access on a missing identity.
      if (!up.userId) return res.status(403).json({ message: "Forbidden" });
      ownerId = up.userId;
    } else {
      ownerId = callerId;
    }
    if (ownerId !== callerId) {
      const callerProfile = await storage.getUserProfile(callerId);
      if (callerProfile?.role !== "coach") return res.status(403).json({ message: "Forbidden" });
      const rel = await storage.getCoachClient(callerId, ownerId);
      if (!rel) return res.status(403).json({ message: "Forbidden" });
    }
    // Defense-in-depth: refuse to honor a body-supplied userId that
    // disagrees with the resolved owner. Prevents a coach (legitimately
    // authorized for athlete A via userProgramId) from accidentally or
    // maliciously stamping the log with athlete B's id.
    if (parsed.data.userId != null && parsed.data.userId !== ownerId) {
      return res.status(400).json({ message: "Body userId does not match resolved program owner" });
    }
    // Hard enforcement: if the OWNER is inside a forced-rest window, the
    // server refuses to create the log no matter which UI / caller / role
    // attempted it. Closes the gap where `forced_rest_until` was set but
    // never consulted by the workout-execution path.
    if (!(await assertNotInForcedRest(ownerId, res))) return;
    // Task #357 — single-open-workout invariant. Refuse to create a second
    // unfinished log when one already exists for this owner. Returns 409
    // with the existing log so the client can prompt the user to either
    // resume it or discard (PATCH isFinished=true) and retry.
    const existingOpen = await storage.getInProgressWorkoutLog(ownerId);
    if (existingOpen) {
      return res.status(409).json({
        message: "An unfinished workout already exists for this user",
        existingLog: existingOpen,
      });
    }
    // Stamp the persisted log with the resolved owner so storage never
    // sees the (now-validated-equal) body userId as the source of truth.
    const created = await storage.createWorkoutLog({ ...parsed.data, userId: ownerId });
    // Fire-and-forget state-machine evaluation. Re-evaluates the athlete's
    // active sub-program after every logged workout so anchor-date pathways
    // (wedding peak roll-over), mesocycle completion, and pain-rule signals
    // route into transitions without waiting for the daily sweep.
    try {
      const { scheduleEvaluation } = await import("./state-machine/scheduler");
      scheduleEvaluation(ownerId);
    } catch (err) { console.error("[state-machine] schedule on workout-log failed:", err); }
    res.json(created);
  });

  // Centralized authorization for any workout-log read/write. Returns the
  // log on success, or sends a 4xx response and returns null on failure.
  // Owner = the user who owns the linked user_program (program-linked
  // sessions) or the log's own userId (freeform sessions). Coaches may
  // access if they have an active relationship with the owner.
  async function authorizeWorkoutLogAccess(
    req: any,
    res: any,
    id: number,
  ): Promise<{ log: any; ownerId: string } | null> {
    if (!Number.isFinite(id)) {
      res.status(400).json({ message: "Invalid id" });
      return null;
    }
    const userId = getUserId(req);
    const log = await storage.getWorkoutLog(id);
    if (!log) {
      res.status(404).json({ message: "Workout log not found" });
      return null;
    }
    let ownerId: string | null = null;
    if (log.userProgramId != null) {
      const up = await storage.getUserProgram(log.userProgramId);
      ownerId = up?.userId ?? null;
    } else {
      ownerId = log.userId ?? null;
    }
    if (!ownerId) {
      res.status(403).json({ message: "Forbidden" });
      return null;
    }
    if (ownerId !== userId) {
      const callerProfile = await storage.getUserProfile(userId);
      if (callerProfile?.role !== "coach") {
        res.status(403).json({ message: "Forbidden" });
        return null;
      }
      const rel = await storage.getCoachClient(userId, ownerId);
      if (!rel) {
        res.status(403).json({ message: "Forbidden" });
        return null;
      }
    }
    return { log, ownerId };
  }

  app.patch("/api/workout-logs/:id", isAuthenticated, async (req, res) => {
    const parsed = updateWorkoutLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const id = Number(String(req.params.id));
    // IDOR guard — without this, any authenticated user could mutate any
    // log (including the new warmup/cooldown JSONB) by guessing an id.
    const auth = await authorizeWorkoutLogAccess(req, res, id);
    if (!auth) return;
    const updated = await storage.updateWorkoutLog(id, parsed.data);
    // Task #396 — Generate AI inbox insights when a session transitions to
    // finished. Fire-and-forget so the response is never blocked.
    if (parsed.data.isFinished && updated?.userId) {
      fireInboxGenerate(updated.userId, "workout");
      emitWorkoutCompletedFeedEvent(updated.userId, id).catch(() => {});
    }
    res.json(updated);
  });

  // Task #357 — Resume / pause-and-resume support. Returns the most recent
  // unfinished workout log owned by the caller, or `null` when there is
  // nothing to resume. Powers the dashboard "Resume Workout" CTA and the
  // /workout page's auto-resume flow that restores elapsed time and any
  // already-logged sets. Defined BEFORE the `/api/workout-logs/:id` route
  // so the literal "in-progress" string is not parsed as a numeric id.
  app.get("/api/workout-logs/in-progress", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const log = await storage.getInProgressWorkoutLog(userId);
      res.json(log ?? null);
    } catch (e: any) {
      console.error("in-progress workout-log lookup failed:", e);
      res.status(500).json({ message: e.message || "Failed to load in-progress workout" });
    }
  });

  // Single-log fetch — used by the active workout screen to hydrate
  // warm-up / cool-down checklist state on refresh, and by the guided
  // summary view to read final duration. Auth: caller must own the log
  // (or the user_program it belongs to), otherwise 403.
  app.get("/api/workout-logs/:id", isAuthenticated, async (req, res) => {
    try {
      const id = Number(String(req.params.id));
      const auth = await authorizeWorkoutLogAccess(req, res, id);
      if (!auth) return;
      res.json(auth.log);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Workout summary: per-exercise breakdown, volume by muscle, prev compare
  app.get("/api/workout-logs/:id/summary", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(String(req.params.id));
      const log = await storage.getWorkoutLog(id);
      if (!log) return res.status(404).json({ message: "Workout log not found" });

      // Determine the athlete — program-linked sessions use the user program owner;
      // freeform sessions (no userProgramId) fall back to the log's own userId.
      let athleteUserId: string;
      if (log.userProgramId != null) {
        const up = await storage.getUserProgram(log.userProgramId);
        if (!up) return res.status(403).json({ message: "Forbidden" });
        if (!up.userId) return res.status(403).json({ message: "Forbidden" });
        athleteUserId = up.userId;
      } else {
        if (!log.userId) return res.status(403).json({ message: "Forbidden" });
        athleteUserId = log.userId;
      }

      if (athleteUserId !== userId) {
        const callerProfile = await storage.getUserProfile(userId);
        if (callerProfile?.role !== "coach") return res.status(403).json({ message: "Forbidden" });
        const rel = await storage.getCoachClient(userId, athleteUserId);
        if (!rel) return res.status(403).json({ message: "Forbidden" });
      }

      const setLogs = await storage.getSetLogs(id);
      const exercises = await storage.getExercises();
      const exMap = new Map(exercises.map(e => [e.id, e]));

      // Fetch planned set counts from program exercises — this is the source of truth for
      // setsTotal (especially important for early-ended sessions where not all sets were logged).
      const plannedExercises = log.programWorkoutId
        ? await storage.getProgramExercises(log.programWorkoutId)
        : [];
      // plannedSets[exerciseId] = prescribed number of sets (may be adapted by override)
      const plannedSets = new Map(plannedExercises.map(pe => [pe.exerciseId, pe.sets]));

      // Aggregate by exerciseId — spec-mandated field names: exerciseName, muscleGroup,
      // setsCompleted, setsTotal (planned), bestWeight, bestReps, isSessionPR
      type ExerciseSummaryItem = {
        exerciseId: number; exerciseName: string; muscleGroup: string;
        setsCompleted: number; setsTotal: number;
        bestWeight: number; bestReps: number; isSessionPR: boolean;
        volume: number;
        // Task #357 — fields surfaced for the new expandable per-exercise
        // summary cards. `previousBest*` is the all-time best across prior
        // logs (drives the PR delta). Optional so summaries for first-ever
        // sessions render cleanly without a noisy "+0 vs nothing" badge.
        previousBestWeight?: number;
        previousBestReps?: number;
      };
      const byExercise = new Map<number, ExerciseSummaryItem>();
      for (const s of setLogs) {
        const ex = exMap.get(s.exerciseId);
        if (!ex) continue;
        if (!byExercise.has(s.exerciseId)) {
          // setsTotal = planned prescription; fall back to actual logged count if not in plan
          const planned = plannedSets.get(s.exerciseId) ?? 0;
          byExercise.set(s.exerciseId, {
            exerciseId: s.exerciseId, exerciseName: ex.name, muscleGroup: ex.muscleGroup,
            setsCompleted: 0, setsTotal: planned, bestWeight: 0, bestReps: 0,
            isSessionPR: false, volume: 0,
          });
        }
        const entry = byExercise.get(s.exerciseId)!;
        if (s.completed) {
          const w = s.weight ?? 0; const r = s.reps ?? 0;
          entry.setsCompleted += 1;
          entry.volume += w * r;
          if (w > entry.bestWeight || (w === entry.bestWeight && r > entry.bestReps)) {
            entry.bestWeight = w; entry.bestReps = r;
          }
        }
      }

      // For exercises with no planned prescription, setsTotal should mirror setsCompleted
      // so the breakdown column reads "3/3 sets" rather than a meaningless ratio.
      for (const entry of byExercise.values()) {
        if (!plannedSets.has(entry.exerciseId)) {
          entry.setsTotal = entry.setsCompleted;
        }
      }

      // Also include planned exercises that were never started (0 sets completed)
      for (const pe of plannedExercises) {
        if (!byExercise.has(pe.exerciseId)) {
          const ex = exMap.get(pe.exerciseId);
          if (!ex) continue;
          byExercise.set(pe.exerciseId, {
            exerciseId: pe.exerciseId, exerciseName: ex.name, muscleGroup: ex.muscleGroup,
            setsCompleted: 0, setsTotal: pe.sets, bestWeight: 0, bestReps: 0,
            isSessionPR: false, volume: 0,
          });
        }
      }

      // Volume by muscle group — spec requires sorted array of { muscleGroup, volumeLbs, percent }
      const muscleVolumeRaw: Record<string, number> = {};
      for (const e of byExercise.values()) {
        muscleVolumeRaw[e.muscleGroup] = (muscleVolumeRaw[e.muscleGroup] || 0) + e.volume;
      }
      const sessionVolumeTotal = Object.values(muscleVolumeRaw).reduce((s, v) => s + v, 0);
      const volumeByMuscleGroup = Object.entries(muscleVolumeRaw)
        .map(([muscleGroup, vol]) => ({
          muscleGroup,
          volumeLbs: Math.round(vol),
          percent: sessionVolumeTotal > 0 ? Math.round((vol / sessionVolumeTotal) * 100) : 0,
        }))
        .sort((a, b) => b.volumeLbs - a.volumeLbs);

      // Task #357 — Surface BOTH:
      //   (a) all-time historical best per exercise → drives PR detection,
      //   (b) the SAME exercise's best from the most recent prior session
      //       only → drives the per-exercise "vs last" delta line.
      // Last-session is intentionally not "all-time best": the spec calls
      // for a session-over-session comparison so the athlete sees how the
      // current effort moved against what they actually did last time.
      // Returning undefined when no prior session contains the exercise
      // ensures the UI suppresses the delta line for first-ever
      // performances rather than showing a misleading "+X lb vs last".
      const allLogs = await storage.getAllWorkoutLogs(athleteUserId);
      // CAREFUL: `completedAt` defaults to NOW() at INSERT time, so it
      // alone cannot distinguish in-progress from finished sessions any
      // more (Task #357 added that distinction). Require `isFinished`
      // explicitly. Also constrain to logs that finished BEFORE the
      // target log so a later session can't be treated as "previous"
      // when the user re-opens an older summary. We compare against the
      // target's completedAt when present, falling back to startedAt
      // (the in-progress case where we're computing summary mid-session
      // is rare but defensively handled).
      const targetTs = log.completedAt
        ? new Date(log.completedAt).getTime()
        : (log.startedAt ? new Date(log.startedAt).getTime() : Date.now());
      const prevLogs = allLogs
        .filter(l => {
          if (l.id === id) return false;
          if (!l.isFinished) return false;
          const ts = l.completedAt ? new Date(l.completedAt).getTime() : 0;
          return ts < targetTs;
        })
        .sort((a, b) => {
          const ta = a.completedAt ? new Date(a.completedAt).getTime() : 0;
          const tb = b.completedAt ? new Date(b.completedAt).getTime() : 0;
          return tb - ta; // newest first
        });
      const prExercises: string[] = [];
      // Cache prior log set arrays so we don't re-query per exercise.
      const prevSetsByLog = new Map<number, Awaited<ReturnType<typeof storage.getSetLogs>>>();
      for (const pl of prevLogs) {
        prevSetsByLog.set(pl.id, await storage.getSetLogs(pl.id));
      }
      // Pre-aggregate ALL-TIME bests by exerciseId across prior logs (PRs).
      const histBestByExercise = new Map<number, { weight: number; reps: number }>();
      for (const pl of prevLogs) {
        for (const ps of prevSetsByLog.get(pl.id) ?? []) {
          if (ps.exerciseId == null) continue;
          const cur = histBestByExercise.get(ps.exerciseId) || { weight: 0, reps: 0 };
          if ((ps.weight ?? 0) > cur.weight) cur.weight = ps.weight ?? 0;
          if ((ps.reps ?? 0) > cur.reps) cur.reps = ps.reps ?? 0;
          histBestByExercise.set(ps.exerciseId, cur);
        }
      }
      // Compute LAST-SESSION best per exercise: walk prevLogs newest-first
      // and, for each exerciseId, snapshot the best from the FIRST prior
      // log that contains it. Once captured, later (older) logs are
      // ignored for that exerciseId so cross-log pollution can't happen.
      const lastSessionBestByExercise = new Map<number, { weight: number; reps: number }>();
      for (const pl of prevLogs) {
        // Aggregate THIS log's bests per exercise in a local map first.
        const localBests = new Map<number, { weight: number; reps: number }>();
        for (const ps of prevSetsByLog.get(pl.id) ?? []) {
          if (ps.exerciseId == null) continue;
          const cur = localBests.get(ps.exerciseId) || { weight: 0, reps: 0 };
          if ((ps.weight ?? 0) > cur.weight) cur.weight = ps.weight ?? 0;
          if ((ps.reps ?? 0) > cur.reps) cur.reps = ps.reps ?? 0;
          localBests.set(ps.exerciseId, cur);
        }
        // Commit only the entries we haven't already captured from a
        // newer log. This preserves "newest log wins" semantics.
        // Array.from for downlevel-iteration compatibility (matches the
        // pattern used elsewhere in this file under ES5 target).
        for (const [exId, best] of Array.from(localBests.entries())) {
          if (!lastSessionBestByExercise.has(exId)) {
            lastSessionBestByExercise.set(exId, best);
          }
        }
      }
      for (const e of byExercise.values()) {
        const hist = histBestByExercise.get(e.exerciseId) || { weight: 0, reps: 0 };
        const last = lastSessionBestByExercise.get(e.exerciseId);
        // Leave previousBest fields undefined when the athlete has no
        // prior session for this exercise — the UI uses null/undefined as
        // the explicit "no prior data" signal to suppress the delta line.
        if (last) {
          e.previousBestWeight = last.weight;
          e.previousBestReps = last.reps;
        }
        if (e.bestWeight > 0 && e.bestWeight > hist.weight) {
          e.isSessionPR = true;
          prExercises.push(e.exerciseName);
        }
      }

      // Session-wide sets count
      const setsCompleted = setLogs.filter(s => s.completed).length;
      const setsTotal = setLogs.length;

      // Previous session (same programWorkoutId) — spec field name: previousSession.
      // Reuses the same prior-finished-and-temporally-earlier predicate as
      // `prevLogs` above so PR/delta math and the "previous session" KPI
      // never disagree about which session is "previous". (Pre-Task-#357
      // this filtered on `completedAt` presence only — broken now that
      // completedAt defaults to NOW() at INSERT for in-progress logs.)
      const prevSameWorkout = allLogs
        .filter(l => {
          if (l.id === id) return false;
          if (l.programWorkoutId !== log.programWorkoutId) return false;
          if (!l.isFinished) return false;
          const ts = l.completedAt ? new Date(l.completedAt).getTime() : 0;
          return ts < targetTs;
        })
        .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())[0];

      let previousSession: {
        totalVolume: number; setsCompleted: number; duration: number | null; completedAt: string;
      } | null = null;
      if (prevSameWorkout) {
        const prevSets = await storage.getSetLogs(prevSameWorkout.id);
        const prevCompleted = prevSets.filter(s => s.completed);
        previousSession = {
          totalVolume: Math.round(prevCompleted.reduce((sum, s) => sum + (s.weight ?? 0) * (s.reps ?? 0), 0)),
          setsCompleted: prevCompleted.length,
          duration: prevSameWorkout.duration ?? null,
          completedAt: prevSameWorkout.completedAt!.toString(),
        };
      }

      res.json({
        workoutLog: log,
        exercises: Array.from(byExercise.values()),
        setsCompleted,
        setsTotal,
        volumeByMuscleGroup,
        prExercises,
        previousSession,
      });
    } catch (e: any) {
      console.error("workout summary error:", e);
      res.status(500).json({ message: e.message || "Failed to load summary" });
    }
  });

  // ── Next-session adaptation based on last rating score (48h window) ────────
  app.get("/api/athlete/next-session-adaptation", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const allLogs = await storage.getAllWorkoutLogs(userId);
      const cutoff = Date.now() - 48 * 60 * 60 * 1000;
      // Find the most recent log within the 48h window that has feedback
      const recentWithFeedback = allLogs
        .filter(l => {
          if (!l.completedAt) return false;
          if (new Date(l.completedAt).getTime() < cutoff) return false;
          return l.ratingScore !== null || l.rating !== null;
        })
        .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());
      const last = recentWithFeedback[0];
      if (!last) return res.json(null);

      // Explicit branch logic per spec:
      //   ratingScore <= 4  OR  (endedEarly AND ratingScore <= 6) => reduce_volume
      //   ratingScore 5-6 (not endedEarly)                        => lighter
      //   ratingScore >= 7                                         => null (proceed)
      //   enum fallback when ratingScore is null:  tough/poor      => lighter
      const score = last.ratingScore;
      const early = last.endedEarly ?? false;

      let adaptedSessionType: string | null = null;
      let adaptationReason: string | null = null;

      if (score !== null && score !== undefined) {
        if (score <= 4 || (early && score <= 6)) {
          adaptedSessionType = "reduce_volume";
          adaptationReason = early
            ? `Last session ended early (score ${score}/10). Volume cut to support recovery.`
            : `Tough last session (score ${score}/10). Volume cut to support recovery.`;
        } else if (score <= 6) {
          adaptedSessionType = "lighter";
          adaptationReason = `Sub-optimal last session (score ${score}/10). One set dropped per exercise.`;
        }
        // score >= 7 → null
      } else if (last.rating === "tough" || last.rating === "poor") {
        // enum fallback: tough/poor → lighter (not reduce_volume per spec)
        adaptedSessionType = "lighter";
        adaptationReason = `Rated "${last.rating}" last session. One set dropped per exercise today.`;
      }

      if (!adaptedSessionType) return res.json(null);
      res.json({ adaptedSessionType, adaptationReason });
    } catch (e: any) {
      console.error("next-session-adaptation error:", e);
      res.status(500).json({ message: e.message || "Failed to load adaptation" });
    }
  });

  // ── VOLT AI: Live workout chat — Server-Sent Events streaming with
  // optional structured equipment-swap suggestion at end of stream.
  // (OpenAI gpt-5.1 used in lieu of Anthropic per environment availability.)
  app.post("/api/workout/chat", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      question: z.string().min(1).max(2000),
      exercise: z.object({
        name: z.string(),
        target: z.string().optional(),
        last: z.string().optional(),
        muscle: z.string().optional(),
        currentProgramExerciseId: z.number().int().optional(),
        currentExerciseId: z.number().int().optional(),
      }),
      sessionContext: z.object({
        exerciseIndex: z.number().int().min(0),
        totalExercises: z.number().int().min(1),
        setsCompleted: z.number().int().min(0),
        elapsed: z.string(),
        sessionLabel: z.string().optional(),
        pathway: z.string().optional(),
      }),
      availableExercises: z.array(z.object({
        id: z.number().int(),
        name: z.string(),
        equipment: z.string().optional(),
      })).max(40).optional().default([]),
      history: z.array(z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(2000),
      })).max(12).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const { question, exercise, sessionContext, availableExercises, history } = parsed.data;

    let lastPerformance = exercise.last;
    if (!lastPerformance && exercise.currentExerciseId) {
      try {
        const recent = await storage.getExerciseSetHistory(exercise.currentExerciseId, userId);
        if (recent.length > 0) {
          const top = recent.slice(0, 5);
          lastPerformance = top
            .map(s => `${s.weight ?? "?"}lb × ${s.reps ?? "?"}${s.rpe ? ` @RPE${s.rpe}` : ""}`)
            .join(", ");
        }
      } catch (err) {
        console.error("Failed to load prior performance:", err);
      }
    }

    // Load athlete profile + latest check-in for richer AI context (best-effort)
    let athleteContext = "";
    let profileEquipment: string[] = [];
    try {
      const [profile, checkIns] = await Promise.all([
        storage.getUserProfile(userId),
        storage.getDailyCheckIns(userId),
      ]);
      if (profile?.equipment?.length) {
        profileEquipment = profile.equipment;
      }
      if (profile) {
        const goalParts: string[] = [];
        if (profile.goalSubType) goalParts.push(profile.goalSubType.replace(/_/g, " "));
        if (profile.goalAggressiveness) {
          const agLabels = ["very easy", "easy", "moderate", "aggressive", "very aggressive"];
          goalParts.push(agLabels[(profile.goalAggressiveness - 1)] ?? "moderate");
        }
        const bodyParts: string[] = [];
        if (profile.currentWeightLb) bodyParts.push(`${profile.currentWeightLb}lb`);
        if (profile.bodyFatPercent) bodyParts.push(`${profile.bodyFatPercent}% BF`);
        const macroParts: string[] = [];
        if (profile.recommendedCalories) macroParts.push(`${profile.recommendedCalories} kcal`);
        if (profile.recommendedProteinG) macroParts.push(`${profile.recommendedProteinG}g protein`);
        if (profile.recommendedCarbsG) macroParts.push(`${profile.recommendedCarbsG}g carbs`);
        if (profile.recommendedFatG) macroParts.push(`${profile.recommendedFatG}g fat`);
        if (goalParts.length) athleteContext += `Goal: ${goalParts.join(", ")}.`;
        if (bodyParts.length) athleteContext += ` Body: ${bodyParts.join(", ")}.`;
        if (macroParts.length) athleteContext += ` Daily targets: ${macroParts.join(", ")}.`;
      }
      if (checkIns && checkIns.length > 0) {
        const latest = checkIns.sort((a, b) =>
          new Date(b.recordedAt ?? 0).getTime() - new Date(a.recordedAt ?? 0).getTime()
        )[0];
        if (latest.sleepHours) athleteContext += ` Last sleep: ${latest.sleepHours}h.`;
        if (latest.stressLevel != null) athleteContext += ` Stress: ${latest.stressLevel}/10.`;
        if (latest.sorenessLevel != null) athleteContext += ` Soreness: ${latest.sorenessLevel}/10.`;
        if (latest.energy != null) athleteContext += ` Energy: ${latest.energy}/10.`;
      }
    } catch (err) {
      console.error("Failed to load athlete profile for chat context:", err);
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const sse = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    try {
      // Score and rank swap candidates by stimulus match using real exercise data
      let scoredAltList = "(none provided)";
      if (availableExercises.length > 0) {
        try {
          const allExercises = await storage.getExercises();
          const exMap = new Map(allExercises.map(e => [e.id, e]));
          let targetEquipment = "";
          let targetMuscleGroup = exercise.muscle ?? "";
          if (exercise.currentExerciseId) {
            const currentEx = exMap.get(exercise.currentExerciseId);
            if (currentEx) {
              targetEquipment = currentEx.equipment;
              targetMuscleGroup = currentEx.muscleGroup;
            }
          }
          if (targetMuscleGroup) {
            const targetCandidate: SwapCandidate = {
              exerciseId: exercise.currentExerciseId ?? 0,
              name: exercise.name,
              muscleGroup: targetMuscleGroup,
              equipment: targetEquipment || "barbell",
            };
            const candidates: SwapCandidate[] = availableExercises.map(e => {
              const fullEx = exMap.get(e.id);
              return {
                exerciseId: e.id,
                name: e.name,
                muscleGroup: fullEx?.muscleGroup ?? targetMuscleGroup,
                equipment: fullEx?.equipment ?? e.equipment ?? "barbell",
              };
            });
            const scored = scoreExerciseSwaps(
              targetCandidate,
              candidates,
              profileEquipment.length > 0 ? profileEquipment : undefined
            );
            if (scored.length > 0) {
              scoredAltList = scored
                .slice(0, 10)
                .map(s => `• ${s.name} (stimulus match: ${s.stimulusMatchScore}%)`)
                .join("\n");
            } else {
              scoredAltList = availableExercises.map(e => `• ${e.name}${e.equipment ? ` (${e.equipment})` : ""}`).join("\n") || "(none provided)";
            }
          } else {
            scoredAltList = availableExercises.map(e => `• ${e.name}${e.equipment ? ` (${e.equipment})` : ""}`).join("\n");
          }
        } catch (_) {
          scoredAltList = availableExercises.map(e => `• ${e.name}${e.equipment ? ` (${e.equipment})` : ""}`).join("\n");
        }
      }
      const system = `You are VOLT AI, an elite personal trainer assistant embedded in a live workout session. You are direct, precise, and energizing — like a knowledgeable coach standing next to the athlete. Keep responses under 3 sentences.\n\nIf the athlete asks to swap, says equipment is unavailable, or you recommend a substitute, suggest ONE specific replacement from the candidate alternatives below and append exactly the marker [[SWAP:<Exact Exercise Name>]] at the very end of your reply (must match an alternative verbatim). The marker is stripped from the displayed text and surfaced as a tap-to-apply chip.\n\nCandidate alternatives ranked by stimulus match score:\n${scoredAltList}`;
      const sessionPreamble = `Session: ${sessionContext.sessionLabel ?? "Today's workout"} · Pathway: ${sessionContext.pathway ?? "general"}.\nExercise ${sessionContext.exerciseIndex + 1}/${sessionContext.totalExercises}: ${exercise.name}${exercise.muscle ? ` (${exercise.muscle})` : ""}.\nTarget: ${exercise.target ?? "n/a"}. Prior performance (recent sets): ${lastPerformance ?? "no prior data"}.\nSets completed this session: ${sessionContext.setsCompleted}. Elapsed: ${sessionContext.elapsed}.${athleteContext ? `\nAthlete profile: ${athleteContext}` : ""}`;

      const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
        { role: "system", content: system },
        { role: "system", content: sessionPreamble },
        ...history.map(h => ({ role: h.role, content: h.text })),
        { role: "user", content: question },
      ];

      const stream = await openai.chat.completions.create({
        model: "gpt-5.1",
        stream: true,
        messages,
        max_completion_tokens: 400,
      });

      let buffer = "";
      let markerEmitted = false;
      const MARKER_RE = /\[\[SWAP:([^\]]+)\]\]/i;

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content ?? "";
        if (!delta) continue;
        buffer += delta;
        // Emit text but withhold any in-progress marker fragment
        const safeUpTo = buffer.length - 14; // "[[SWAP:" longest tail we may need
        if (safeUpTo > 0) {
          const flushable = buffer.slice(0, safeUpTo);
          // Strip any complete marker before flushing
          const cleaned = flushable.replace(MARKER_RE, "");
          if (cleaned) sse("token", { text: cleaned });
          buffer = buffer.slice(safeUpTo);
        }
      }

      // Final flush: pull marker out of remaining buffer
      const m = buffer.match(MARKER_RE);
      let displayTail = buffer;
      if (m) {
        const targetName = m[1].trim();
        const match = availableExercises.find(e => e.name.toLowerCase() === targetName.toLowerCase());
        displayTail = displayTail.replace(MARKER_RE, "").trim();
        if (match && exercise.currentProgramExerciseId && exercise.currentExerciseId) {
          sse("swap", {
            originalExerciseId: exercise.currentExerciseId,
            replacementExerciseId: match.id,
            replacementName: match.name,
            programExerciseId: exercise.currentProgramExerciseId,
            reason: `Suggested by VOLT AI in response to: ${question.slice(0, 80)}`,
          });
          markerEmitted = true;
        }
      }
      if (displayTail) sse("token", { text: displayTail });
      sse("done", { swap: markerEmitted });
      res.end();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Chat unavailable";
      console.error("workout chat error:", e);
      sse("error", { message });
      res.end();
    }
  });

  // ── VOLT AI: Post-workout rating + AI insight + coach alert emission ─────
  app.post("/api/workout-logs/:id/rating", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(String(req.params.id));
      const RATING_VALUES = ["great", "good", "okay", "tough", "poor"] as const;
      const PAIN_TAGS = ["Pain or discomfort", "Joints felt stiff"];
      const SCORE_TO_RATING: Record<number, typeof RATING_VALUES[number]> = {
        10: "great", 9: "great", 8: "great", 7: "great",
        6: "good", 5: "good",
        4: "okay",
        3: "tough",
        2: "poor", 1: "poor", 0: "poor",
      };
      const schema = z.object({
        rating: z.enum(RATING_VALUES).optional(),
        ratingScore: z.number().int().min(0).max(10).optional(),
        ratingFeedbackText: z.string().max(2000).optional().default(""),
        ratingTags: z.array(z.string()).max(20).default([]),
        ratingNote: z.string().max(2000).optional().default(""),
        sessionStats: z.object({
          setsCompleted: z.number().int().min(0),
          elapsed: z.string(),
          volumeTotal: z.number().min(0),
          prs: z.number().int().min(0).default(0),
          sessionLabel: z.string().optional(),
          pathway: z.string().optional(),
        }),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { ratingScore, ratingFeedbackText, ratingTags, ratingNote, sessionStats } = parsed.data;
      // Derive enum rating from score for backward compat, or use explicit rating
      const rating: typeof RATING_VALUES[number] = parsed.data.rating ?? SCORE_TO_RATING[ratingScore ?? 7] ?? "okay";

      const log = await storage.getWorkoutLog(id);
      if (!log) return res.status(404).json({ message: "Workout log not found" });

      // Authorize: user must own this log via their user_program. Standalone
      // micro logs (no user_program) cannot be rated through this endpoint.
      if (log.userProgramId == null) return res.status(400).json({ message: "Cannot rate standalone session" });
      const up = await storage.getUserProgram(log.userProgramId);
      if (!up || up.userId !== userId) return res.status(403).json({ message: "Forbidden" });

      // Idempotency: if this log already has a rating or ratingScore, return existing
      if (log.rating || log.ratingScore != null) {
        return res.json({ workoutLog: log, alertEmitted: false, idempotent: true });
      }

      // Generate AI insight
      let insight = "";
      try {
        const sys = `You are VOLT AI post-workout analysis. Given a workout rating and details, generate 2–3 specific, actionable insights. Address: what this data means for next session, any recovery adjustments, and one encouraging observation. Be direct and precise — no generic motivational filler. Format as short labeled paragraphs.`;
        const feedbackText = ratingFeedbackText || ratingNote || "none";
        const scoreLabel = ratingScore !== undefined ? ` (score: ${ratingScore}/10)` : "";
        const usr = `Workout: ${sessionStats.sessionLabel ?? "Session"}. Rating: "${rating}"${scoreLabel}. Tags: ${ratingTags.join(", ") || "none"}. Feedback: "${feedbackText}". Stats: ${sessionStats.setsCompleted} sets completed, ${sessionStats.elapsed} elapsed, ${Math.round(sessionStats.volumeTotal)} lbs total volume, ${sessionStats.prs} PRs. Pathway: ${sessionStats.pathway ?? "general"}.`;
        const c = await openai.chat.completions.create({
          model: "gpt-5.1",
          messages: [{ role: "system", content: sys }, { role: "user", content: usr }],
          max_completion_tokens: 500,
        });
        insight = c.choices?.[0]?.message?.content?.trim() || "Session logged. Rest up and come back strong.";
      } catch (err) {
        console.error("insight generation failed:", err);
        insight = "Session logged. Rest up and come back strong.";
      }

      const ratingNoteValue: string | null = ratingNote ? ratingNote : null;
      const updated = await storage.updateWorkoutLog(id, {
        rating,
        ratingTags,
        ratingNote: ratingNoteValue,
        aiInsight: insight,
        ...(ratingScore !== undefined ? { ratingScore } : {}),
        ...(ratingFeedbackText ? { ratingFeedbackText } : {}),
      });

      // Emit coach alert for rough sessions or pain reports
      let alertEmitted = false;
      const hasPain = ratingTags.some(t => PAIN_TAGS.includes(t));
      const isRough = rating === "tough" || rating === "poor";
      if (hasPain || isRough) {
        const coachRel = await storage.getClientCoach(userId);
        if (coachRel) {
          const severity = hasPain ? "high" : (rating === "poor" ? "high" : "medium");
          const type = hasPain ? "pain_reported" : "rough_session";
          const latestLog = await storage.getWorkoutLog(id);
          const alertPayload: Record<string, unknown> = {
            rating,
            ratingScore: ratingScore ?? null,
            tags: ratingTags,
            note: ratingNoteValue,
            feedbackText: ratingFeedbackText || null,
            sessionLabel: sessionStats.sessionLabel ?? null,
            elapsed: sessionStats.elapsed,
            setsCompleted: sessionStats.setsCompleted,
            endedEarly: latestLog?.endedEarly ?? false,
            completionPct: latestLog?.exercisesTotal
              ? Math.round(((latestLog.exercisesCompleted ?? 0) / latestLog.exercisesTotal) * 100)
              : null,
          };
          await storage.createCoachAlert({
            coachUserId: coachRel.coachUserId,
            clientUserId: userId,
            type,
            severity,
            workoutLogId: id,
            payload: alertPayload,
          });
          alertEmitted = true;
        }
      }

      try {
        const { scanWorkoutCompletion } = await import("./nsv-engine");
        await scanWorkoutCompletion(userId, id);
      } catch (err) { console.error("nsv scan failed:", err); }

      res.json({ workoutLog: updated, alertEmitted });
    } catch (e: any) {
      console.error("rating error:", e);
      res.status(500).json({ message: e.message || "Failed to save rating" });
    }
  });

  // ── Coach alerts inbox (consumed by Task #10) ────────────────────────────
  app.get("/api/coach/alerts", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const unseenOnly = req.query.unseen === "true";
      const alerts = await storage.getCoachAlerts(coachId, { unseenOnly, limit: 100 });
      res.json(alerts);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ─── Task #299 — State-machine athlete + coach routes ─────────────────
  // Athlete-side snapshot. Single round-trip the dashboard uses to render
  // the active sub-program chip + forced-rest banner + recent transitions.
  app.get("/api/state-machine/me", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { getStateMachineSnapshot } = await import("./state-machine/engine");
      res.json(await getStateMachineSnapshot(userId));
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load state-machine snapshot" });
    }
  });

  // Manual evaluation endpoint — useful for the dashboard refresh button +
  // coach "force re-evaluate" action. Idempotent (engine writes nothing
  // when nothing changed).
  app.post("/api/state-machine/evaluate", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { evaluateUser } = await import("./state-machine/engine");
      res.json(await evaluateUser(userId));
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to evaluate" });
    }
  });

  // Coach-side recent transitions feed (last 30 days, joined with athlete
  // name). Returns both applied and blocked rows so the coach sees what
  // the engine *wanted* to do that the gates held back.
  app.get("/api/coach/state-machine/transitions", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const clients = await storage.getCoachClients(coachId);
      const ids = clients.map(c => c.clientUserId).filter(Boolean) as string[];
      if (ids.length === 0) return res.json([]);
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const { subProgramTransitions, userProfiles } = await import("@shared/schema");
      const { inArray, and: dAnd, gte: dGte, eq: dEq, desc: dDesc } = await import("drizzle-orm");
      const rows = await db
        .select({
          id: subProgramTransitions.id,
          userId: subProgramTransitions.userId,
          fromKey: subProgramTransitions.fromKey,
          toKey: subProgramTransitions.toKey,
          trigger: subProgramTransitions.trigger,
          reason: subProgramTransitions.reason,
          applied: subProgramTransitions.applied,
          blockedReason: subProgramTransitions.blockedReason,
          evaluatedAt: subProgramTransitions.evaluatedAt,
          athleteName: userProfiles.name,
          pathway: userProfiles.pathway,
        })
        .from(subProgramTransitions)
        .leftJoin(userProfiles, dEq(userProfiles.userId, subProgramTransitions.userId))
        .where(dAnd(
          inArray(subProgramTransitions.userId, ids),
          dGte(subProgramTransitions.evaluatedAt, cutoff),
        ))
        .orderBy(dDesc(subProgramTransitions.evaluatedAt))
        .limit(100);
      // Decorate each row with the athlete's pathway initial key so the
      // Command Center "Force initial" button can route to a key that
      // actually exists in the athlete's graph (the literal "base" only
      // works for the unregistered default pathway, not for wedding /
      // ACL / postpartum / etc.).
      const { getPathwayGraph } = await import("./state-machine/registry");
      const decorated = rows.map((r) => ({
        ...r,
        initialKey: getPathwayGraph(r.pathway).initialKey,
      }));
      res.json(decorated);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load transitions" });
    }
  });

  // Coach override — pin a specific sub-program OR toggle a hard-block on
  // all transitions for one athlete. Writes a transition row with
  // trigger="coach_override" so the audit trail is preserved.
  app.post("/api/coach/state-machine/override", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const schema = z.object({
        clientUserId: z.string().min(1),
        // Allow either a non-empty key or an explicit null to clear the
        // override. Reject empty strings so we never write a "set-but-
        // empty" pin — that ambiguity would surface as a phantom override
        // in coach UI and short-circuit the trigger loop with no real
        // target. Empty string from the client is normalized to null.
        subProgramKey: z
          .union([z.string().min(1), z.null()])
          .optional()
          .or(z.literal("").transform(() => null)),
        blockTransitions: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { clientUserId, subProgramKey, blockTransitions } = parsed.data;
      // Reject no-op payloads (clientUserId only, neither override field
      // present). Without this, the endpoint would happily run the
      // ownership check + ensure-program lookup, then write an empty
      // updates {} and an audit row that says "<no change>", which is
      // noise in the coach feed and masks bugs in the client.
      if (subProgramKey === undefined && blockTransitions === undefined) {
        return res.status(400).json({
          message: "Provide subProgramKey (string or null) and/or blockTransitions",
        });
      }
      // Ownership check — coach must have an active relationship with this client.
      const rel = await storage.getCoachClient(coachId, clientUserId);
      if (!rel) return res.status(403).json({ message: "Not your athlete" });
      const { eq: dEq, and: dAnd } = await import("drizzle-orm");
      const { userPrograms, subProgramTransitions } = await import("@shared/schema");
      const [program] = await db.select().from(userPrograms)
        .where(dAnd(dEq(userPrograms.userId, clientUserId), dEq(userPrograms.isActive, true)))
        .limit(1);
      if (!program) return res.status(404).json({ message: "Athlete has no active program" });
      // Resolve the athlete's pathway graph ONCE — used both to validate
      // a pin target and to derive a real fallback key for the audit row
      // when the override is block-only and the athlete hasn't been
      // seeded yet (subProgramTransitions.toKey is NOT NULL, so we must
      // never write a synthetic sentinel like "(no change)" — that would
      // pollute the audit history with non-graph keys and break
      // downstream consumers that assume toKey ∈ graph.subPrograms).
      const { getPathwayGraph } = await import("./state-machine/registry");
      const clientProfile = await storage.getUserProfile(clientUserId);
      const graph = getPathwayGraph(clientProfile?.pathway);
      const initialKey = graph.subPrograms[0]?.key ?? null;
      // If pinning to a key, validate it against the athlete's pathway
      // graph so the coach can't accidentally strand the athlete on a
      // sub-program the engine doesn't know about. Null is always
      // allowed (clears the pin).
      if (subProgramKey) {
        const known = graph.subPrograms.some((s) => s.key === subProgramKey);
        if (!known) {
          return res.status(400).json({
            message: `Sub-program "${subProgramKey}" is not registered for pathway "${graph.pathway}"`,
            knownKeys: graph.subPrograms.map((s) => s.key),
          });
        }
      }
      const updates: Record<string, unknown> = {};
      if (subProgramKey !== undefined) updates.coachOverrideSubProgramKey = subProgramKey;
      if (blockTransitions !== undefined) updates.coachBlockedTransitions = blockTransitions;
      // If pinning, also set the athlete's active key + start time so the
      // override is reflected in /me without waiting for a sweep.
      if (subProgramKey) {
        updates.activeSubProgramKey = subProgramKey;
        updates.subProgramStartedAt = new Date();
        updates.subProgramTrigger = "coach_override";
      }
      await db.update(userPrograms).set(updates).where(dEq(userPrograms.id, program.id));
      const reasonParts: string[] = [];
      if (subProgramKey !== undefined) reasonParts.push(subProgramKey ? `pinned to ${subProgramKey}` : "override cleared");
      if (blockTransitions !== undefined) reasonParts.push(blockTransitions ? "transitions blocked" : "transitions unblocked");
      // Resolve the audit toKey to a REAL graph key in priority order:
      //   1. The pin target (validated above to be a known graph key)
      //   2. The athlete's current active key (already a known graph key
      //      — the engine's seeding step ensures it)
      //   3. The graph's initial sub-program key (true for any pathway
      //      that registers at least one sub-program)
      // If all three are unavailable the pathway has no sub-programs at
      // all, in which case writing an audit row would itself be invalid;
      // skip the insert and report success — the user_programs row was
      // already updated with the override flag.
      const auditToKey = subProgramKey ?? program.activeSubProgramKey ?? initialKey;
      if (auditToKey) {
        await db.insert(subProgramTransitions).values({
          userId: clientUserId,
          userProgramId: program.id,
          fromKey: program.activeSubProgramKey ?? null,
          toKey: auditToKey,
          trigger: "coach_override",
          reason: `Coach override: ${reasonParts.join(", ")}`,
          applied: true,
        });
      }
      // Schedule an immediate re-evaluation so a coach who clears a
      // pin or unblocks transitions sees the engine pick the right
      // sub-program for the athlete's current signals on the next
      // request, rather than waiting for the nightly sweep or an
      // unrelated event hook to fire. Fire-and-forget — the response
      // doesn't need to wait for evaluation to complete.
      const { scheduleEvaluation } = await import("./state-machine/scheduler");
      scheduleEvaluation(clientUserId);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to set override" });
    }
  });

  app.post("/api/coach/alerts/:id/seen", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const updated = await storage.markCoachAlertSeen(Number(String(req.params.id)), coachId);
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/alerts/:id/resolve", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const resolution = typeof req.body?.resolution === "string" ? req.body.resolution : undefined;
      const updated = await storage.resolveCoachAlert(Number(String(req.params.id)), coachId, resolution);
      if (!updated) return res.status(404).json({ message: "Alert not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/alerts/:id/snooze", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const hours = Number(req.body?.hours) || 24;
      const until = new Date(Date.now() + hours * 60 * 60 * 1000);
      const updated = await storage.snoozeCoachAlert(Number(String(req.params.id)), coachId, until);
      if (!updated) return res.status(404).json({ message: "Alert not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #257: bulk snooze/resolve endpoint. Single round-trip + single
  // transaction so the floating action bar can no longer leave the roster in
  // a half-applied state. Replaces the old per-row sequential apiRequest loop.
  app.post("/api/coach/alerts/bulk", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rawIds: unknown = req.body?.alertIds;
      const action = req.body?.action;
      if (!Array.isArray(rawIds) || rawIds.length === 0) {
        return res.status(400).json({ message: "alertIds must be a non-empty array" });
      }
      const ids: number[] = [];
      for (const v of rawIds) {
        const n = Number(v);
        if (!Number.isInteger(n) || n <= 0) {
          return res.status(400).json({ message: "alertIds must be positive integers" });
        }
        ids.push(n);
      }
      if (ids.length > 200) {
        return res.status(400).json({ message: "Too many alertIds (max 200 per call)" });
      }
      if (action !== "snooze" && action !== "resolve") {
        return res.status(400).json({ message: "action must be 'snooze' or 'resolve'" });
      }
      let snoozeHours = 24;
      if (action === "snooze" && req.body?.hours !== undefined) {
        const h = Number(req.body.hours);
        if (!Number.isInteger(h) || h < 1 || h > 168) {
          return res.status(400).json({ message: "hours must be an integer between 1 and 168" });
        }
        snoozeHours = h;
      }
      try {
        const updated =
          action === "snooze"
            ? await storage.bulkUpdateCoachAlerts(coachId, ids, {
                type: "snooze",
                until: new Date(Date.now() + snoozeHours * 60 * 60 * 1000),
              })
            : await storage.bulkUpdateCoachAlerts(coachId, ids, {
                type: "resolve",
                resolution: typeof req.body?.resolution === "string" ? req.body.resolution : undefined,
              });
        res.json({ updated: updated.length, alerts: updated });
      } catch (txErr: any) {
        // Rollback already happened inside the transaction; surface a single
        // error so the UI can show one toast instead of N partial-failure ones.
        return res.status(409).json({ message: txErr?.message || "Bulk update failed" });
      }
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/alerts/scan", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { scanCoachRoster } = await import("./coach-alert-engine");
      const result = await scanCoachRoster(coachId);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── VOLT AI Morning Briefing (Task #10) ──────────────────────────────────
  app.get("/api/coach/briefing", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { getOrGenerateBriefing } = await import("./coach-briefing-service");
      const briefing = await getOrGenerateBriefing(coachId, false);
      res.json(briefing);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/briefing/regenerate", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { getOrGenerateBriefing } = await import("./coach-briefing-service");
      const briefing = await getOrGenerateBriefing(coachId, true);
      res.json(briefing);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Auto-Progressive Overload (Task #11) ─────────────────────────────────
  app.post("/api/coach/progression/scan", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { scanRoster } = await import("./progression-engine");
      const emitted = await scanRoster(coachId);
      res.json({ emitted });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/progression/suggestions", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const status = (req.query.status as string) || "pending";
      const clientUserId = req.query.clientUserId as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
      const rows = await storage.getProgressionSuggestionsForCoach(coachId, { status, clientUserId, limit });
      // Decorate with client name
      const decorated = await Promise.all(rows.map(async (r) => {
        const cp = await storage.getUserProfile(r.clientUserId);
        return { ...r, clientName: cp?.name || "Client" };
      }));
      res.json(decorated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  const editSuggestionSchema = z.object({
    proposedWeight: z.number().nullable().optional(),
    proposedReps: z.number().int().nullable().optional(),
    proposedSets: z.number().int().nullable().optional(),
    reasoning: z.string().optional(),
  });
  app.patch("/api/coach/progression/suggestions/:id", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const id = parseInt(String(req.params.id), 10);
      const existing = await storage.getProgressionSuggestion(id);
      if (!existing || existing.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      if (existing.status !== "pending") {
        return res.status(409).json({ message: `Cannot edit suggestion in status '${existing.status}'` });
      }
      const parsed = editSuggestionSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const patch: Partial<ProgressionSuggestion> = { edited: true };
      if (parsed.data.proposedWeight !== undefined) patch.proposedWeight = parsed.data.proposedWeight;
      if (parsed.data.proposedReps !== undefined) patch.proposedReps = parsed.data.proposedReps;
      if (parsed.data.proposedSets !== undefined) patch.proposedSets = parsed.data.proposedSets;
      if (parsed.data.reasoning !== undefined) patch.reasoning = parsed.data.reasoning;
      const updated = await storage.updateProgressionSuggestion(id, coachId, patch);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  async function applyApprovedSuggestion(coachId: string, sug: ProgressionSuggestion) {
    const updated = await storage.updateProgressionSuggestion(sug.id, coachId, {
      status: "approved",
      approvedAt: new Date(),
    });
    // Task #269 — Pain-rule rehab suggestions are coach acknowledgements,
    // not load-target overrides. They use `programExerciseId` as a
    // workoutLogId sentinel so they MUST NOT touch `clientProgramTargets`
    // (which is keyed on real program-exercise IDs). The coach approving
    // means "I've seen the Green/Yellow/Red flag, let the engine's
    // prescribed advance/hold/regress proceed"; nothing else mutates.
    const isPainRule = sug.suggestionType === "pain_rule_green"
      || sug.suggestionType === "pain_rule_yellow"
      || sug.suggestionType === "pain_rule_red";
    if (!isPainRule) {
      // Persist the new target into the canonical per-client program record
      if (sug.programExerciseId != null) {
        await storage.upsertClientProgramTarget({
          clientUserId: sug.clientUserId,
          programExerciseId: sug.programExerciseId,
          weight: sug.proposedWeight,
          reps: sug.proposedReps,
          sets: sug.proposedSets,
          lastSuggestionId: sug.id,
          source: "auto",
        });
      }
      await storage.createClientNotification({
        userId: sug.clientUserId,
        type: "program_update",
        message: `Coach updated your program. Changes go live at your next session. (${sug.liftLabel}: ${sug.currentWeight ?? "—"} → ${sug.proposedWeight ?? "—"} lb)`,
        link: "/workout",
        payload: { suggestionId: sug.id, lift: sug.liftLabel },
      });
    } else {
      const tier = sug.suggestionType === "pain_rule_red" ? "Red"
        : sug.suggestionType === "pain_rule_yellow" ? "Yellow"
        : "Green";
      const verb = sug.suggestionType === "pain_rule_green"
        ? "cleared your Green pain check-in. Next session advances as planned."
        : `reviewed your ${tier} rehab pain flag. Your next session will follow the adjusted plan.`;
      await storage.createClientNotification({
        userId: sug.clientUserId,
        type: "program_update",
        message: `Coach ${verb}`,
        link: "/",
        payload: { suggestionId: sug.id, painRule: sug.suggestionType },
      });
    }
    return updated;
  }

  app.post("/api/coach/progression/suggestions/:id/approve", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const id = parseInt(String(req.params.id), 10);
      const sug = await storage.getProgressionSuggestion(id);
      if (!sug || sug.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      if (sug.status !== "pending") {
        return res.status(409).json({ message: `Cannot approve suggestion in status '${sug.status}'` });
      }
      const updated = await applyApprovedSuggestion(coachId, sug);
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/progression/suggestions/bulk-approve", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const bulkSchema = z.object({
        ids: z.array(z.union([z.number(), z.string()])).optional(),
        clientUserId: z.string().optional(),
      });
      const parsed = bulkSchema.safeParse(req.body || {});
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { ids, clientUserId } = parsed.data;
      let targetIds: number[] = Array.isArray(ids)
        ? ids.map((n) => (typeof n === "number" ? n : parseInt(n, 10))).filter(n => Number.isFinite(n))
        : [];
      if (targetIds.length === 0 && clientUserId) {
        const pending = await storage.getProgressionSuggestionsForCoach(coachId, { status: "pending", clientUserId });
        targetIds = pending.map(p => p.id);
      }
      let approved = 0;
      for (const id of targetIds) {
        const sug = await storage.getProgressionSuggestion(id);
        if (!sug || sug.coachUserId !== coachId || sug.status !== "pending") continue;
        await applyApprovedSuggestion(coachId, sug);
        approved += 1;
      }
      res.json({ approved });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/progression/suggestions/:id/dismiss", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const id = parseInt(String(req.params.id), 10);
      const existing = await storage.getProgressionSuggestion(id);
      if (!existing || existing.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      if (existing.status !== "pending") {
        return res.status(409).json({ message: `Cannot dismiss suggestion in status '${existing.status}'` });
      }
      const reEval = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const updated = await storage.updateProgressionSuggestion(id, coachId, {
        status: "dismissed",
        dismissedAt: new Date(),
        reEvaluateAfter: reEval,
      });
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Task #267 — APRE / VBT routes ───────────────────────────────────────

  // Coach: opt an exercise into a non-RPE progression mode. Default mode
  // is RPE (the column is null) — passing mode="rpe" or null clears it.
  const setProgressionModeSchema = z.object({
    mode: z.enum(["rpe", "apre-3", "apre-6", "apre-10", "vbt"]).nullable(),
    vbtMvtMps: z.number().positive().nullable().optional(),
    vbtTargetVelocityMps: z.number().positive().nullable().optional(),
  });
  app.patch("/api/coach/program-exercises/:id/progression-mode", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
      const parsed = setProgressionModeSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      // Ownership/authorization: prevent IDOR. The coach may only mutate a
      // program exercise that belongs to a program currently assigned to one
      // of their active clients. We walk programExercise → programWorkout →
      // program, then check userPrograms ∩ coachClients(coach).
      const pe = await storage.getProgramExercise(id);
      if (!pe) return res.status(404).json({ message: "Program exercise not found" });
      const workout = await storage.getProgramWorkout(pe.programWorkoutId);
      if (!workout) return res.status(404).json({ message: "Program workout not found" });
      const programOwnerIds = await storage.getActiveUserIdsForProgram(workout.programId);
      const myClients = await storage.getCoachClients(coachId);
      const myClientIds = new Set(myClients.map((c) => c.clientUserId));
      const isOwnedByMyClient = programOwnerIds.some((uid) => myClientIds.has(uid));
      if (!isOwnedByMyClient) {
        return res.status(403).json({ message: "Program is not assigned to one of your active clients" });
      }

      const mode = parsed.data.mode === "rpe" ? null : parsed.data.mode;
      const updated = await storage.setProgramExerciseProgressionMode(id, mode, {
        mvtMps: parsed.data.vbtMvtMps ?? null,
        targetVelocityMps: parsed.data.vbtTargetVelocityMps ?? null,
      });
      if (!updated) return res.status(404).json({ message: "Program exercise not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete (during workout): submit anchor-set reps under an APRE protocol
  // and receive the recommended Set-4 weight + a queued coach suggestion
  // for next session's working weight.
  const apreAnchorSchema = z.object({
    programExerciseId: z.number().int(),
    anchorReps: z.number().int().min(0).max(50),
    currentWeightLb: z.number().positive(),
    workoutLogId: z.number().int().nullable().optional(),
  });
  // Helper: verify the calling user actually has this program assigned
  // (prevents an athlete from poking at another user's APRE/VBT data via
  // a guessed programExerciseId). Returns the loaded PE on success or
  // null when access is denied / the row doesn't exist.
  async function loadProgramExerciseForUser(userId: string, programExerciseId: number) {
    const pe = await storage.getProgramExercise(programExerciseId);
    if (!pe) return null;
    const workout = await storage.getProgramWorkout(pe.programWorkoutId);
    if (!workout) return null;
    const owners = await storage.getActiveUserIdsForProgram(workout.programId);
    if (!owners.includes(userId)) return null;
    return pe;
  }

  // Task #275 — Surface the most recent applied APRE adjustment so the
  // workout AutoregPanel can show "Last session: 215 lb (+5 lb · APRE-10)
  // because you got 12 reps on AMRAP" — the historical "why" string that
  // explains today's prescribed weight. Returns null when this is the
  // athlete's first APRE session on this lift.
  app.get("/api/workout/apre/last-adjustment/:programExerciseId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const programExerciseId = parseInt(String(req.params.programExerciseId), 10);
      if (!Number.isFinite(programExerciseId)) {
        return res.status(400).json({ message: "Invalid programExerciseId" });
      }
      const pe = await loadProgramExerciseForUser(userId, programExerciseId);
      if (!pe) return res.status(404).json({ message: "Program exercise not found" });
      const last = await storage.getLastAppliedApreSuggestion(userId, programExerciseId);
      if (!last) return res.json(null);
      res.json({
        id: last.id,
        suggestionType: last.suggestionType,
        previousWeightLb: last.currentWeight,
        previousReps: last.currentReps,
        proposedWeightLb: last.proposedWeight,
        deltaLb:
          last.proposedWeight != null && last.currentWeight != null
            ? Math.round((last.proposedWeight - last.currentWeight) * 10) / 10
            : null,
        reasoning: last.reasoning,
        appliedAt: last.appliedAt,
        approvedAt: last.approvedAt,
        status: last.status,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load last APRE adjustment" });
    }
  });

  app.post("/api/workout/apre/anchor", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = apreAnchorSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { programExerciseId, anchorReps, currentWeightLb } = parsed.data;
      const pe = await loadProgramExerciseForUser(userId, programExerciseId);
      if (!pe) return res.status(404).json({ message: "Program exercise not found" });
      const mode = pe.progressionMode;
      if (mode !== "apre-3" && mode !== "apre-6" && mode !== "apre-10") {
        return res.status(400).json({ message: `Exercise is not in APRE mode (mode=${mode ?? "rpe"})` });
      }
      const exercise = await storage.getExercise(pe.exerciseId);
      if (!exercise) return res.status(404).json({ message: "Exercise not found" });
      const isUpper = ["chest", "back", "shoulders", "arms", "biceps", "triceps"].includes(
        (exercise.muscleGroup || "").toLowerCase(),
      );
      const { apreAdjustment } = await import("./algorithms");
      const set4 = apreAdjustment(mode, anchorReps, currentWeightLb, isUpper);
      // For the next-session recommendation we extrapolate one bucket at the
      // anchor reps too — the actual next-week load is finalized after Set 4
      // (a separate /apre/next-week call submits Set-4 reps). Here we just
      // queue a "tentative" coach approval based on Set-3 alone so the
      // approvals queue surfaces APRE activity in real time.
      const coach = await storage.getCoachForClient(userId);
      let suggestion = null;
      if (coach && set4.deltaLb !== 0) {
        const existing = await storage.findOpenSuggestion(coach.coachUserId, userId, programExerciseId, pe.exerciseId);
        if (!existing) {
          suggestion = await storage.createProgressionSuggestion({
            coachUserId: coach.coachUserId,
            clientUserId: userId,
            programExerciseId,
            exerciseId: pe.exerciseId,
            liftLabel: exercise.name,
            suggestionType: `apre_set4_${mode}`,
            currentWeight: currentWeightLb,
            currentReps: anchorReps,
            currentSets: pe.sets,
            proposedWeight: set4.proposedWeightLb,
            proposedReps: pe.reps ? parseInt(pe.reps, 10) || null : null,
            proposedSets: pe.sets,
            confidence: 85,
            reasoning: `APRE ${mode.toUpperCase()} anchor set (${anchorReps} reps): ${set4.reasoning}`,
            status: "pending",
          });
        }
      }
      res.json({ set4, suggestionId: suggestion?.id ?? null });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete: submit Set-4 (post-anchor) reps to derive next session's
  // working weight under the same APRE matrix. The matrix is symmetric —
  // we just re-run apreAdjustment with the actual Set-4 reps and the
  // weight that was used on Set 4. Any open APRE suggestion for this
  // (client, exercise) is replaced with the firmer next-week recommendation
  // so the coach approves a single canonical proposal.
  const apreNextWeekSchema = z.object({
    programExerciseId: z.number().int(),
    set4Reps: z.number().int().min(0).max(50),
    currentWeightLb: z.number().positive(),
    workoutLogId: z.number().int().nullable().optional(),
  });
  app.post("/api/workout/apre/next-week", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = apreNextWeekSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { programExerciseId, set4Reps, currentWeightLb } = parsed.data;
      const pe = await loadProgramExerciseForUser(userId, programExerciseId);
      if (!pe) return res.status(404).json({ message: "Program exercise not found" });
      const mode = pe.progressionMode;
      if (mode !== "apre-3" && mode !== "apre-6" && mode !== "apre-10") {
        return res.status(400).json({ message: `Exercise is not in APRE mode (mode=${mode ?? "rpe"})` });
      }
      const exercise = await storage.getExercise(pe.exerciseId);
      if (!exercise) return res.status(404).json({ message: "Exercise not found" });
      const isUpper = ["chest", "back", "shoulders", "arms", "biceps", "triceps"].includes(
        (exercise.muscleGroup || "").toLowerCase(),
      );
      const { apreAdjustment } = await import("./algorithms");
      const nextWeek = apreAdjustment(mode, set4Reps, currentWeightLb, isUpper);

      const coach = await storage.getCoachForClient(userId);
      let suggestion = null;
      if (coach) {
        // Replace any open APRE-anchor suggestion with the firmer Set-4-based
        // next-week proposal — the coach should only see one open APRE row
        // per (client, exercise). We dedupe by reusing the open-suggestion
        // unique index: if one already exists, dismiss it first.
        const existing = await storage.findOpenSuggestion(coach.coachUserId, userId, programExerciseId, pe.exerciseId);
        if (existing && existing.suggestionType.startsWith("apre_set4_")) {
          await storage.updateProgressionSuggestion(existing.id, coach.coachUserId, {
            status: "dismissed",
            dismissedAt: new Date(),
          });
        }
        const stillOpen = await storage.findOpenSuggestion(coach.coachUserId, userId, programExerciseId, pe.exerciseId);
        if (!stillOpen) {
          suggestion = await storage.createProgressionSuggestion({
            coachUserId: coach.coachUserId,
            clientUserId: userId,
            programExerciseId,
            exerciseId: pe.exerciseId,
            liftLabel: exercise.name,
            suggestionType: `apre_nextweek_${mode}`,
            currentWeight: currentWeightLb,
            currentReps: set4Reps,
            currentSets: pe.sets,
            proposedWeight: nextWeek.proposedWeightLb,
            proposedReps: pe.reps ? parseInt(pe.reps, 10) || null : null,
            proposedSets: pe.sets,
            confidence: 90,
            reasoning: `APRE ${mode.toUpperCase()} next session — Set 4 produced ${set4Reps} reps: ${nextWeek.reasoning}`,
            status: "pending",
          });
        }
      }
      res.json({ nextWeek, suggestionId: suggestion?.id ?? null });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete: submit a single rep velocity sample for a VBT-opted exercise.
  // We persist the sample, refit the LVP, run the velocity-drop check
  // against the rolling baseline, and return both for the workout player.
  const velocitySampleSchema = z.object({
    programExerciseId: z.number().int(),
    weightLb: z.number().positive(),
    velocityMps: z.number().positive().max(3.0),
    setNumber: z.number().int().nullable().optional(),
    repNumber: z.number().int().nullable().optional(),
    workoutLogId: z.number().int().nullable().optional(),
    setLogId: z.number().int().nullable().optional(),
  });
  app.post("/api/workout/vbt/sample", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = velocitySampleSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { programExerciseId, weightLb, velocityMps } = parsed.data;
      const pe = await loadProgramExerciseForUser(userId, programExerciseId);
      if (!pe) return res.status(404).json({ message: "Program exercise not found" });
      if (pe.progressionMode !== "vbt") {
        return res.status(400).json({ message: `Exercise is not in VBT mode (mode=${pe.progressionMode ?? "rpe"})` });
      }
      const exercise = await storage.getExercise(pe.exerciseId);
      if (!exercise) return res.status(404).json({ message: "Exercise not found" });

      const sample = await storage.createVelocitySample({
        userId,
        exerciseId: pe.exerciseId,
        programExerciseId,
        workoutLogId: parsed.data.workoutLogId ?? null,
        setLogId: parsed.data.setLogId ?? null,
        setNumber: parsed.data.setNumber ?? null,
        repNumber: parsed.data.repNumber ?? null,
        weightLb,
        velocityMps,
      });

      // Refit LVP using all samples for this user × exercise.
      const recent = await storage.getRecentVelocitySamples(userId, pe.exerciseId, 500);
      const { vbtLoadVelocityProfile, vbtVelocityDropCheck } = await import("./algorithms");
      const lvp = vbtLoadVelocityProfile(
        recent.map(s => ({ weightLb: s.weightLb, velocityMps: s.velocityMps })),
        pe.vbtMvtMps,
      );

      // Velocity-drop check: prefer coach-set baseline, otherwise use the
      // 7-day rolling mean velocity at this exact load (±2.5 lb).
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const sameLoad = recent.filter(s =>
        Math.abs(s.weightLb - weightLb) <= 2.5 &&
        s.id !== sample.id &&
        (!s.recordedAt || new Date(s.recordedAt).getTime() >= sevenDaysAgo)
      );
      const baselineMps = pe.vbtTargetVelocityMps && pe.vbtTargetVelocityMps > 0
        ? pe.vbtTargetVelocityMps
        : (sameLoad.length >= 2
            ? sameLoad.reduce((s, v) => s + v.velocityMps, 0) / sameLoad.length
            : 0);
      const drop = baselineMps > 0
        ? vbtVelocityDropCheck(velocityMps, baselineMps)
        : null;

      // Persist the LVP cache row.
      let lvpRow = null;
      if (lvp) {
        lvpRow = await storage.upsertLoadVelocityProfile({
          userId,
          exerciseId: pe.exerciseId,
          slope: lvp.slope,
          intercept: lvp.intercept,
          rSquared: lvp.rSquared,
          mvtMps: lvp.mvtMps,
          e1RmLb: lvp.e1RmLb,
          baselineVelocityMps: baselineMps > 0 ? Math.round(baselineMps * 1000) / 1000 : null,
          baselineWeightLb: baselineMps > 0 ? weightLb : null,
          sampleCount: lvp.sampleCount,
        });
      }

      // Coach surfaces:
      //   • drop ≥ 15% (stop)  → queue a truncate-volume progression
      //     suggestion (program-mutating, requires coach approval).
      //   • drop ≥ 10% (watch) → fire a non-mutating coach alert so the
      //     coach knows fatigue is creeping but no auto-suggestion lands
      //     in the approvals queue. Watch alerts don't gate the workout.
      // One open progression suggestion at a time per (client, exercise) —
      // we reuse findOpenSuggestion to dedupe progression rows.
      const coach = await storage.getCoachForClient(userId);
      let suggestion = null;
      if (coach && drop && drop.level === "stop") {
        const existing = await storage.findOpenSuggestion(coach.coachUserId, userId, programExerciseId, pe.exerciseId);
        if (!existing) {
          suggestion = await storage.createProgressionSuggestion({
            coachUserId: coach.coachUserId,
            clientUserId: userId,
            programExerciseId,
            exerciseId: pe.exerciseId,
            liftLabel: exercise.name,
            suggestionType: "vbt_fatigue",
            currentWeight: weightLb,
            currentReps: pe.reps ? parseInt(pe.reps, 10) || null : null,
            currentSets: pe.sets,
            proposedWeight: weightLb,
            proposedReps: pe.reps ? parseInt(pe.reps, 10) || null : null,
            proposedSets: Math.max(1, pe.sets - 1),
            confidence: 90,
            reasoning: `VBT fatigue (${drop.dropPct.toFixed(1)}% drop vs baseline ${baselineMps.toFixed(2)} m/s): ${drop.recommendation}`,
            status: "pending",
          });
        }
      } else if (coach && drop && drop.level === "watch") {
        await storage.createCoachAlert({
          coachUserId: coach.coachUserId,
          clientUserId: userId,
          type: "vbt_watch",
          severity: "warn",
          workoutLogId: parsed.data.workoutLogId ?? null,
          payload: {
            exerciseId: pe.exerciseId,
            programExerciseId,
            weightLb,
            velocityMps,
            baselineMps: Math.round(baselineMps * 1000) / 1000,
            dropPct: Math.round(drop.dropPct * 10) / 10,
          },
          message: `${exercise.name}: ${drop.dropPct.toFixed(1)}% velocity drop vs baseline (watch band).`,
          suggestedAction: drop.recommendation,
        });
      }

      res.json({
        sample,
        lvp: lvpRow,
        lvpFit: lvp,
        baselineMps: baselineMps > 0 ? Math.round(baselineMps * 1000) / 1000 : null,
        drop,
        suggestionId: suggestion?.id ?? null,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Read-only: latest LVP for a user × exercise (used by workout UI to
  // surface the current e1RM and baseline before any reps are logged).
  app.get("/api/workout/vbt/lvp/:exerciseId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const exerciseId = parseInt(String(req.params.exerciseId), 10);
      if (!Number.isFinite(exerciseId)) return res.status(400).json({ message: "Invalid exerciseId" });
      const lvp = await storage.getLoadVelocityProfile(userId, exerciseId);
      const recent = await storage.getRecentVelocitySamples(userId, exerciseId, 50);
      res.json({ lvp: lvp ?? null, recentSamples: recent });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Client-side: active per-exercise targets pushed by coach (auto-progression)
  app.get("/api/active-overrides", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const targets = await storage.getClientProgramTargets(userId);
      const map: Record<string, { suggestionId: number | null; weight: number | null; reps: number | null; sets: number | null }> = {};
      for (const t of targets) {
        map[String(t.programExerciseId)] = {
          suggestionId: t.lastSuggestionId,
          weight: t.weight,
          reps: t.reps,
          sets: t.sets,
        };
      }
      res.json(map);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/active-overrides/:id/applied", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const sug = await storage.getProgressionSuggestion(id);
      if (!sug || sug.clientUserId !== userId) return res.status(404).json({ message: "Not found" });
      await storage.markSuggestionApplied(id);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Client notifications
  app.get("/api/notifications", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const unread = req.query.unread === "1" || req.query.unread === "true";
      const list = await storage.getClientNotifications(userId, { unreadOnly: unread, limit: 50 });
      res.json(list);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/notifications/:id/read", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const updated = await storage.markClientNotificationRead(id, userId);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Task #396 — AI Notifications Inbox ────────────────────────────────────
  // Distinct from /api/notifications (coach→athlete client notifications) so
  // both surfaces can coexist. The inbox surfaces engine-generated insights
  // (readiness, nutrition, supplements, PR, risk) for the athlete only.
  app.get("/api/inbox", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const unread = req.query.unread === "1" || req.query.unread === "true";
      const includeDismissed = req.query.includeDismissed === "1" || req.query.includeDismissed === "true";
      const category = typeof req.query.category === "string"
        ? (AI_NOTIFICATION_CATEGORIES as readonly string[]).includes(req.query.category)
          ? req.query.category as AiNotificationCategory
          : undefined
        : undefined;
      const limit = req.query.limit ? Math.min(100, parseInt(String(req.query.limit), 10) || 50) : 50;
      const list = await storage.getAiNotifications(userId, { unreadOnly: unread, includeDismissed, category, limit });
      res.json(list);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/inbox/unread-count", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const count = await storage.getAiNotificationUnreadCount(userId);
      res.json({ count });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/inbox/mark-all-read", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const updated = await storage.markAllAiNotificationsRead(userId);
      res.json({ updated });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/inbox/:id/read", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const updated = await storage.markAiNotificationRead(id, userId);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/inbox/:id/dismiss", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id), 10);
      const updated = await storage.dismissAiNotification(id, userId);
      if (!updated) return res.status(404).json({ message: "Not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Snooze (or unmute) an entire category. Body: {category, hours} where
  // hours<=0 clears the snooze for that category. Mute toggles use
  // PATCH /api/profile with inboxMutedCategories instead.
  app.post("/api/inbox/snooze", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const schema = z.object({
        category: z.enum(AI_NOTIFICATION_CATEGORIES as unknown as [string, ...string[]]),
        hours: z.number().int().min(0).max(24 * 30),
      });
      const { category, hours } = schema.parse(req.body);
      const profile = await storage.getUserProfile(userId);
      const current: Record<string, string> = { ...(profile?.inboxSnoozedCategories ?? {}) };
      if (hours <= 0) delete current[category];
      else current[category] = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
      await storage.upsertUserProfile({ userId, inboxSnoozedCategories: current });
      res.json({ snoozed: current as InboxSnoozedCategories });
    } catch (e: any) {
      res.status(400).json({ message: e.message });
    }
  });

  // ── Task #397 — Settings hub: preferences, account, data export ──────────
  // Single endpoint the frontend caches. Returns DEFAULT_USER_PREFERENCES
  // merged with whatever the profile row holds so the form always renders
  // with sane values even on a brand-new account.
  app.get("/api/me/preferences", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { DEFAULT_USER_PREFERENCES } = await import("@shared/schema");
      const profile = await storage.getUserProfile(userId);
      const prefs = {
        ...DEFAULT_USER_PREFERENCES,
        ...(profile?.unitWeight ? { unitWeight: profile.unitWeight } : {}),
        ...(profile?.unitDistance ? { unitDistance: profile.unitDistance } : {}),
        ...(profile?.timeFormat ? { timeFormat: profile.timeFormat } : {}),
        ...(profile?.language ? { language: profile.language } : {}),
        ...(profile?.themePreference ? { themePreference: profile.themePreference } : {}),
        notifTraining: profile?.notifTraining ?? true,
        notifRecovery: profile?.notifRecovery ?? true,
        notifNutrition: profile?.notifNutrition ?? true,
        notifSupplements: profile?.notifSupplements ?? true,
        notifPrs: profile?.notifPrs ?? true,
        notifCoachMessages: profile?.notifCoachMessages ?? true,
        quietHoursStart: profile?.quietHoursStart ?? "",
        quietHoursEnd: profile?.quietHoursEnd ?? "",
      };
      res.json(prefs);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.patch("/api/me/preferences", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { updateUserPreferencesSchema } = await import("@shared/schema");
      const parsed = updateUserPreferencesSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.errors[0]?.message ?? "Invalid preferences" });
      const existing = await storage.getUserProfile(userId);
      // Empty-string quiet hours clear the window — persist as null so the
      // engine treats them as unset rather than midnight.
      const patch = { ...parsed.data } as any;
      if (patch.quietHoursStart === "") patch.quietHoursStart = null;
      if (patch.quietHoursEnd === "") patch.quietHoursEnd = null;
      await storage.upsertUserProfile({
        userId,
        role: existing?.role || "athlete",
        ...patch,
      });
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Account name/email update. Email collisions return 409 — we don't echo
  // the existing email back to avoid an enumeration oracle for an
  // authenticated attacker poking at other users' emails.
  app.patch("/api/me/account", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const Schema = z.object({
        firstName: z.string().trim().min(1).max(80).optional(),
        lastName: z.string().trim().max(80).nullable().optional(),
        email: z.string().trim().toLowerCase().email().optional(),
      });
      const parsed = Schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.errors[0]?.message ?? "Invalid input" });
      const { authStorage, toPublicUser } = await import("./replit_integrations/auth/storage");
      const current = await authStorage.getUser(userId);
      if (!current) return res.status(404).json({ message: "User not found" });
      if (parsed.data.email && parsed.data.email !== current.email) {
        const existing = await authStorage.getUserByEmail(parsed.data.email);
        if (existing && existing.id !== userId) {
          return res.status(409).json({ message: "That email is already in use" });
        }
      }
      const updated = await authStorage.upsertUser({
        id: userId,
        email: parsed.data.email ?? current.email,
        firstName: parsed.data.firstName ?? current.firstName,
        lastName: parsed.data.lastName === undefined ? current.lastName : parsed.data.lastName,
        profileImageUrl: current.profileImageUrl,
        passwordHash: current.passwordHash,
      });
      res.json(toPublicUser(updated));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/me/change-password", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const Schema = z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(8, "Password must be at least 8 characters"),
      });
      const parsed = Schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.errors[0]?.message ?? "Invalid input" });
      const { authStorage } = await import("./replit_integrations/auth/storage");
      const user = await authStorage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      const bcrypt = await import("bcryptjs");
      // SSO accounts (no passwordHash) can't change password here — direct
      // them to manage credentials at the OIDC provider instead.
      if (!user.passwordHash) {
        return res.status(400).json({ message: "Password change is unavailable for accounts that signed up with a third-party provider." });
      }
      const ok = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
      if (!ok) return res.status(401).json({ message: "Current password is incorrect" });
      const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
      await authStorage.upsertUser({
        id: userId,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        profileImageUrl: user.profileImageUrl,
        passwordHash: newHash,
      });
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Soft-delete: stamp accountDeletedAt and end the session. The athlete's
  // historical data is left in place for coach reporting / billing reconciliation
  // and to honour the GDPR-style follow-up request the Data tab also surfaces.
  app.delete("/api/me", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const Schema = z.object({ confirm: z.literal("DELETE") });
      const parsed = Schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: 'Type DELETE to confirm' });
      const existing = await storage.getUserProfile(userId);
      await storage.upsertUserProfile({
        userId,
        role: existing?.role || "athlete",
        accountDeletedAt: new Date(),
      });
      req.logout(() => {
        res.json({ ok: true });
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // JSON export bundle. Streams everything we readily expose via the
  // existing storage interface so an athlete can download a copy of their
  // training history. Heavy joins (full set logs per workout) are skipped
  // to keep this endpoint single-RTT and the payload openable in a text
  // editor — the athlete can always request a full archive via support.
  app.get("/api/me/export", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { authStorage, toPublicUser } = await import("./replit_integrations/auth/storage");
      const [user, profile, body, checkins, supplements, photos, workouts] = await Promise.all([
        authStorage.getUser(userId),
        storage.getUserProfile(userId),
        storage.getBodyCompositionEntries(userId).catch(() => []),
        storage.getDailyCheckIns(userId).catch(() => []),
        storage.getUserSupplements(userId).catch(() => []),
        storage.getProgressPhotos(userId).catch(() => []),
        storage.getAllWorkoutLogs(userId).catch(() => [] as any[]),
      ]);
      // Pull set logs for every workout so the export is self-contained for
      // athlete records / session reconstruction. Bounded to the last 365
      // workouts to keep the JSON download a reasonable size; older sessions
      // remain in the DB and can be exported via support request.
      const recentWorkouts = (workouts || []).slice(0, 365);
      const workoutSets = await Promise.all(
        recentWorkouts.map(async (w: any) => ({
          workoutLogId: w.id,
          sets: await storage.getSetLogs(w.id).catch(() => []),
        })),
      );
      // Nutrition export covers the last 365 days — bounded so the download
      // stays openable in a text editor; longer ranges are available via
      // support request.
      const today = new Date();
      const fromDate = new Date(today.getTime() - 365 * 24 * 60 * 60 * 1000);
      const fmt = (d: Date) => d.toISOString().slice(0, 10);
      const nutrition = await storage
        .getNutritionLogsBetween(userId, fmt(fromDate), fmt(today))
        .catch(() => []);
      // Derive personal records (best e1RM per exercise) from the exported
      // set logs so the JSON is self-describing — athletes can see their
      // PR list without re-running our analytics. e1RM = w * (1 + r/30)
      // (Epley) — same formula used by the records UI.
      const bestByExercise = new Map<number, { exerciseId: number; weight: number; reps: number; e1rm: number; loggedAt: string | null }>();
      for (const bundle of workoutSets) {
        for (const s of (bundle.sets as any[])) {
          const w = Number(s.weight) || 0;
          const r = Number(s.reps) || 0;
          if (w <= 0 || r <= 0) continue;
          const e1rm = w * (1 + r / 30);
          const prev = bestByExercise.get(s.exerciseId);
          if (!prev || e1rm > prev.e1rm) {
            bestByExercise.set(s.exerciseId, {
              exerciseId: s.exerciseId,
              weight: w,
              reps: r,
              e1rm: Math.round(e1rm * 10) / 10,
              loggedAt: s.completedAt ?? null,
            });
          }
        }
      }
      const personalRecords = Array.from(bestByExercise.values())
        .sort((a, b) => b.e1rm - a.e1rm);

      const payload = {
        exportedAt: new Date().toISOString(),
        user: user ? toPublicUser(user) : null,
        profile: profile ?? null,
        bodyComposition: body,
        dailyCheckIns: checkins,
        supplements,
        progressPhotos: photos,
        nutritionLogs: nutrition,
        workoutLogs: recentWorkouts,
        workoutSets,
        personalRecords,
      };
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="volt-export-${fmt(today)}.json"`);
      res.send(JSON.stringify(payload, null, 2));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete-side billing portal entry point. Wraps the existing Stripe
  // helper so the Settings UI doesn't need to know about /api/subscription/portal.
  app.post("/api/me/billing-portal", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const origin = `${req.protocol}://${req.get("host")}`;
      const result = await stripeSvc.createAthleteBillingPortalSession(userId, origin);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/workout-logs/:id/sets", isAuthenticated, async (req, res) => {
    // Same IDOR guard as PATCH /api/workout-logs/:id — prevents any
    // authenticated user from reading another athlete's set history by
    // guessing log ids.
    const id = Number(String(req.params.id));
    const auth = await authorizeWorkoutLogAccess(req, res, id);
    if (!auth) return;
    const sets = await storage.getSetLogs(id);
    res.json(sets);
  });

  app.post("/api/set-logs", isAuthenticated, async (req, res) => {
    const parsed = insertSetLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);

    // Task #279 — Server-side weeks 0-6 deep-TrA core block enforcement.
    // Refuse to record a set for any locked exercise (core / loaded compound
    // not on the allow-list) while the postpartum athlete is in the
    // protected window. The dashboard / workout UI already hide these but
    // we cannot trust the client; this is the authoritative gate.
    const profile = await storage.getUserProfile(userId);
    if (profile?.pathway === "postpartum") {
      const weeksPp = weeksPostpartum(profile.postpartumStartDate ?? null);
      if (weeksPp != null && weeksPp <= 6 && parsed.data.exerciseId) {
        const exercise = await storage.getExercise(parsed.data.exerciseId);
        if (exercise && isCoreLockedExercise(exercise.name, exercise.muscleGroup ?? null)) {
          return res.status(409).json({
            message: `Postpartum core block (week ${weeksPp}) — "${exercise.name}" is locked through the end of week 6. Stick to the deep-TrA / diaphragmatic drills on your dashboard.`,
            code: "postpartum_core_block_locked",
            weeksPostpartum: weeksPp,
            exerciseName: exercise.name,
          });
        }
      }
    }

    const created = await storage.createSetLog(parsed.data);
    // If this set was logged against a programExercise that has an active
    // approved progression override, mark the override applied — this is the
    // moment the new target actually takes effect in the client's program.
    if (parsed.data.completed && parsed.data.programExerciseId) {
      const ov = await storage.findApprovedOverrideForSetLog(userId, parsed.data.programExerciseId);
      if (ov) await storage.markSuggestionApplied(ov.id);
    }
    res.json(created);
  });

  app.patch("/api/set-logs/:id", isAuthenticated, async (req, res) => {
    const parsed = updateSetLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const updated = await storage.updateSetLog(Number(String(req.params.id)), parsed.data);

    // Wire tempoTutCalculator: when a set is completed, compute target TUT
    // for the logged rep count using a default hypertrophy tempo (3-1-1-0).
    // actualDurationSec is not stored on the set log, so we return targetTUTSec
    // and the tempo recommendation for coach/athlete visibility.
    let tutAnalysis: { targetTUTSec: number; tempoString: string; recommendation: string } | null = null;
    if (updated.completed && updated.reps && updated.reps > 0) {
      try {
        const tut = tempoTutCalculator({ eccentric: 3, pause: 1, concentric: 1, reps: updated.reps });
        tutAnalysis = { targetTUTSec: tut.targetTUTSec, tempoString: tut.tempoString, recommendation: tut.recommendation };
      } catch (_) {}
    }

    res.json({ ...updated, tutAnalysis });
  });

  app.get("/api/exercises/:id/last-sets", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const sets = await storage.getLastSetLogs(Number(String(req.params.id)), userId);
    res.json(sets);
  });

  app.get("/api/exercises/:id/progression", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const exerciseId = Number(String(req.params.id));
    const targetRpe = req.query.targetRpe ? parseFloat(req.query.targetRpe as string) : null;
    const targetReps = req.query.targetReps ? parseInt(req.query.targetReps as string) : null;

    const exercise = await storage.getExercise(exerciseId);
    if (!exercise) return res.status(404).json({ message: "Exercise not found" });

    const allSets = await storage.getExerciseSetHistory(exerciseId, userId);
    if (allSets.length === 0) {
      return res.json({
        suggestedWeight: 0,
        suggestedAction: "new" as const,
        plateauWeeks: 0,
        lastSessionSummary: null,
        progressionReason: "No previous data. Start with a comfortable weight.",
      });
    }

    const sessionMap = new Map<number, typeof allSets>();
    for (const s of allSets) {
      const arr = sessionMap.get(s.workoutLogId) || [];
      arr.push(s);
      sessionMap.set(s.workoutLogId, arr);
    }

    const sessions = Array.from(sessionMap.entries())
      .sort((a, b) => b[0] - a[0])
      .slice(0, 4)
      .map(([workoutLogId, sets]) => {
        const bestWeight = Math.max(...sets.map(s => s.weight || 0));
        const avgRpe = sets.reduce((sum, s) => sum + (s.rpe || 0), 0) / sets.length;
        const totalReps = sets.reduce((sum, s) => sum + (s.reps || 0), 0);
        return { workoutLogId, bestWeight, avgRpe, totalReps, sets };
      });

    const last = sessions[0];
    const lastBestSet = last.sets.reduce((best, s) => (s.weight || 0) > (best.weight || 0) ? s : best, last.sets[0]);

    const isBarbell = exercise.equipment?.toLowerCase().includes("barbell");
    const roundTo = isBarbell ? 5 : 2.5;
    const roundWeight = (w: number) => Math.round(w / roundTo) * roundTo;

    const effectiveTargetRpe = targetRpe || 8;
    const effectiveTargetReps = targetReps || last.totalReps / last.sets.length;

    let suggestedWeight = last.bestWeight;
    let suggestedAction: "increase" | "hold" | "deload" | "new" = "hold";
    let progressionReason = "";

    const repsPerSet = last.totalReps / last.sets.length;
    const repsHit = repsPerSet >= effectiveTargetReps;

    if (sessions.length >= 2) {
      const prev = sessions[1];
      const bothHighRpe = last.avgRpe > effectiveTargetRpe + 2 && prev.avgRpe > effectiveTargetRpe + 2;
      if (bothHighRpe) {
        suggestedWeight = roundWeight(last.bestWeight * 0.9);
        suggestedAction = "deload";
        progressionReason = `RPE has been very high (${last.avgRpe.toFixed(1)}) for multiple sessions. Deload recommended.`;
      }
    }

    if (suggestedAction === "hold") {
      if (last.avgRpe < effectiveTargetRpe && repsHit) {
        suggestedWeight = roundWeight(last.bestWeight * 1.025);
        suggestedAction = "increase";
        progressionReason = `RPE was ${last.avgRpe.toFixed(1)} (under target ${effectiveTargetRpe}) and reps were hit. Time to increase.`;
      } else if (Math.abs(last.avgRpe - effectiveTargetRpe) <= 0.5 && repsHit) {
        suggestedWeight = last.bestWeight;
        suggestedAction = "hold";
        progressionReason = `RPE is on target (${last.avgRpe.toFixed(1)}). Hold weight and focus on form.`;
      } else if (last.avgRpe > effectiveTargetRpe + 1 || !repsHit) {
        suggestedWeight = last.bestWeight;
        suggestedAction = "hold";
        progressionReason = !repsHit
          ? `Reps were below target. Hold weight until all reps are completed.`
          : `RPE was high (${last.avgRpe.toFixed(1)}). Hold weight until RPE comes down.`;
      }
    }

    let plateauWeeks = 0;
    if (sessions.length >= 2) {
      const baseWeight = sessions[0].bestWeight;
      for (let i = 1; i < sessions.length; i++) {
        if (sessions[i].bestWeight >= baseWeight) {
          plateauWeeks++;
        } else {
          break;
        }
      }
    }

    // Wire rpeToLoad: compute an RPE-based prescribed load from the athlete's
    // estimated 1RM and the target RPE + rep count for this exercise.
    let rpeBasedSuggestedWeight: number | null = null;
    const e1RMResult = ensemble1RM(lastBestSet.weight || 0, lastBestSet.reps || 1);
    let baseE1RmLb = e1RMResult ? e1RMResult.estimated1RM : null;
    if (baseE1RmLb != null) {
      rpeBasedSuggestedWeight = rpeToLoad(baseE1RmLb, effectiveTargetRpe, Math.round(effectiveTargetReps));
    }

    // Task #280 — Mandatory deload window lookup. We resolve the
    // forcedDeloadUntil timestamp here, but defer the actual weight cap
    // until *after* the VBT auto-rescale branch below — otherwise a fresh
    // VBT override would silently overwrite the capped value with an
    // un-capped one and the response would be inconsistent. The cap must
    // be the last word on prescribed weight in this endpoint.
    let forcedDeloadActiveUntil: Date | null = null;
    try {
      const profileForDeload = await storage.getUserProfile(userId);
      const fdu = profileForDeload?.forcedDeloadUntil ?? null;
      if (fdu) {
        const fduDate = fdu instanceof Date ? fdu : new Date(fdu);
        if (!Number.isNaN(fduDate.getTime()) && fduDate.getTime() > Date.now()) {
          forcedDeloadActiveUntil = fduDate;
        }
      }
    } catch (deloadErr) {
      console.error("[progression/forced-deload] lookup failed:", (deloadErr as Error).message);
    }

    // Task #280 — VBT auto-rescale on Hypertrophy / Recomp pathways. When
    // the athlete has a fresh, confident load-velocity profile for this
    // exercise, swap the rep-extrapolated 1RM for the LVP-derived daily
    // e1RM (extrapolated to MVT). The athlete still sees the rep-based
    // estimate elsewhere; this only changes the prescribed working weight
    // for two pathways where bar speed × load is the source of truth.
    let vbtBlock: {
      e1RmLb: number;
      mvtMps: number;
      rSquared: number;
      confidence: "high" | "medium" | "low";
      ageDays: number | null;
      fresh: boolean;
      source: "vbt" | "rep_estimate";
      reason: string;
    } | null = null;
    try {
      const profile = await storage.getUserProfile(userId);
      const pathway = profile?.pathway ?? null;
      if (pathway === "hypertrophy" || pathway === "recomp") {
        const lvpRow = await storage.getLoadVelocityProfile(userId, exerciseId);
        const { vbtFreshE1Rm } = await import("./algorithms");
        const fresh = vbtFreshE1Rm(lvpRow ?? null);
        if (fresh) {
          if (fresh.fresh) {
            // Override the rep-based prescription with the VBT-derived load.
            rpeBasedSuggestedWeight = rpeToLoad(fresh.e1RmLb, effectiveTargetRpe, Math.round(effectiveTargetReps));
            baseE1RmLb = fresh.e1RmLb;
          }
          vbtBlock = {
            e1RmLb: Math.round(fresh.e1RmLb * 10) / 10,
            mvtMps: fresh.mvtMps,
            rSquared: fresh.rSquared,
            confidence: fresh.confidence,
            ageDays: fresh.ageDays,
            fresh: fresh.fresh,
            source: fresh.fresh ? "vbt" : "rep_estimate",
            reason: fresh.reason,
          };
        }
      }
    } catch (err) {
      // Don't break progression if VBT lookup errors — just keep the
      // rep-extrapolated prescription as-is.
      console.error("[vbt/auto-rescale] lookup failed:", (err as Error).message);
    }

    // Task #280 — Cycle-phase training intensity modifier (server-side
    // companion to the nutrition/cycleAdjustment intensityBias). Applied
    // after VBT auto-rescale but BEFORE the forced-deload cap so the
    // deload always wins. Only fires for athletes who have opted into
    // cycle tracking; phase=unknown is a no-op so coachless tracking-off
    // athletes are never modulated. Multipliers are intentionally small
    // (±3%) to nudge load within a single session — periodisation across
    // weeks remains the coach's job. The phase is never surfaced to the
    // coach; the response only carries the resulting multiplier and a
    // generic bias label so this endpoint cannot leak cycle context.
    let cycleLoadAdjustment: {
      phase: "follicular" | "ovulatory" | "luteal" | "menstrual";
      intensityBias: "increase" | "reduce";
      multiplier: number;
    } | null = null;
    try {
      const profileForCycle = await storage.getUserProfile(userId);
      const trackingOn = !!profileForCycle?.cycleTrackingOptIn && profileForCycle?.sex === "female";
      if (trackingOn) {
        // Use the dedicated period-start lookup so phase still resolves on
        // days when today's log carries flow/symptoms but no period start
        // (the latest non-null start can be many days back). Matches the
        // pattern used by /api/check-in/adapt and /api/nutrition/targets.
        const latestStart = await storage.getLatestMenstrualPeriodStart(userId);
        if (latestStart?.periodStartDate) {
          const { computeCyclePhase } = await import("@shared/cycle-phase");
          const phaseResult = computeCyclePhase({
            periodStartDate: latestStart.periodStartDate,
            cycleLengthDays: latestStart.cycleLengthDays ?? 28,
            today: new Date(),
          });
          const phase = phaseResult.phase;
          let mult: number | null = null;
          let bias: "increase" | "reduce" | null = null;
          if (phase === "follicular" || phase === "ovulatory") {
            mult = 1.03;
            bias = "increase";
          } else if (phase === "luteal" || phase === "menstrual") {
            mult = 0.97;
            bias = "reduce";
          }
          if (mult != null && bias) {
            if (typeof suggestedWeight === "number" && suggestedWeight > 0) {
              suggestedWeight = roundWeight(suggestedWeight * mult);
            }
            if (rpeBasedSuggestedWeight != null) {
              rpeBasedSuggestedWeight = roundWeight(rpeBasedSuggestedWeight * mult);
            }
            cycleLoadAdjustment = {
              phase: phase as "follicular" | "ovulatory" | "luteal" | "menstrual",
              intensityBias: bias,
              multiplier: mult,
            };
          }
        }
      }
    } catch (cycleErr) {
      console.error("[progression/cycle-load] modulator failed:", (cycleErr as Error).message);
    }

    // Task #278 — Wedding Prep peaking-mesocycle modulator. Runs after
    // VBT auto-rescale and the cycle-phase nudge, but BEFORE the forced
    // deload cap so an emergency cap always wins. Pure date math; the
    // helper is recomputed per request, so a date change rebases the
    // whole timeline automatically.
    //   • Realization (peak window, ≤ 14d before event): leave the
    //     prescribed weight untouched — intensity is preserved per spec —
    //     but surface volumeMultiplier / pruneAccessories so the workout
    //     UI can trim sets and skip accessory work without us having to
    //     mutate the program rows.
    //   • Transition (post-event): cap prescribed weight at 0.85× and
    //     flip suggestedAction to 'deload' so the prescription card on
    //     the workout screen reflects the recovery block.
    let weddingPrepBlockOut: {
      active: boolean;
      block: "Accumulation" | "Intensification" | "Realization" | "Transition";
      eventDate: string;
      daysToEvent: number;
      weeksToEvent: number;
      isPeakWeek: boolean;
      isPostEvent: boolean;
      volumeMultiplier: number;
      intensityMultiplier: number;
      pruneAccessories: boolean;
      blockSummary: string;
    } | null = null;
    try {
      const profileForWedding = await storage.getUserProfile(userId);
      if (profileForWedding?.pathway === "wedding" && profileForWedding.weddingEventDate) {
        const { computeWeddingPrepBlock } = await import("@shared/wedding-prep");
        const wp = computeWeddingPrepBlock({
          eventDateISO: profileForWedding.weddingEventDate,
          today: new Date(),
        });
        if (wp && (wp.block === "Realization" || wp.block === "Transition")) {
          if (wp.block === "Transition") {
            // Post-event recovery: cap working load and flip the action.
            if (typeof suggestedWeight === "number" && suggestedWeight > 0) {
              suggestedWeight = roundWeight(suggestedWeight * wp.intensityMultiplier);
            }
            if (rpeBasedSuggestedWeight != null) {
              rpeBasedSuggestedWeight = roundWeight(rpeBasedSuggestedWeight * wp.intensityMultiplier);
            }
            suggestedAction = "deload";
            progressionReason = wp.blockSummary;
          } else {
            // Realization peak: load held, only the volume + accessory
            // signals propagate. Don't downgrade an existing increase
            // verdict — the athlete should still try the prescribed top
            // set; we only annotate the reason.
            progressionReason = wp.blockSummary
              + (progressionReason ? ` (${progressionReason})` : "");
          }
          weddingPrepBlockOut = {
            active: true,
            block: wp.block,
            eventDate: profileForWedding.weddingEventDate,
            daysToEvent: wp.daysToEvent,
            weeksToEvent: wp.weeksToEvent,
            isPeakWeek: wp.isPeakWeek,
            isPostEvent: wp.isPostEvent,
            volumeMultiplier: wp.volumeMultiplier,
            intensityMultiplier: wp.intensityMultiplier,
            pruneAccessories: wp.pruneAccessories,
            blockSummary: wp.blockSummary,
          };
        }
      }
    } catch (wpErr) {
      console.error("[progression/wedding-prep] modulator failed:", (wpErr as Error).message);
    }

    // Task #280 — Apply the mandatory deload cap LAST, after both
    // rep-extrapolation and any VBT override have settled. Caps both the
    // primary suggestedWeight and the rpeBasedSuggestedWeight at 70% of
    // whatever the upstream prescription would have been, and forces
    // suggestedAction='deload' so the UI reflects the change. Doing this
    // last means a fresh VBT profile cannot override the cap mid-flow.
    let forcedDeloadBlock: {
      active: boolean;
      until: string;
      capPct: number;
      reason: string;
    } | null = null;
    if (forcedDeloadActiveUntil) {
      const cap = 0.7;
      if (typeof suggestedWeight === "number" && suggestedWeight > 0) {
        suggestedWeight = roundWeight(suggestedWeight * cap);
      }
      if (rpeBasedSuggestedWeight != null) {
        rpeBasedSuggestedWeight = roundWeight(rpeBasedSuggestedWeight * cap);
      }
      suggestedAction = "deload";
      forcedDeloadBlock = {
        active: true,
        until: forcedDeloadActiveUntil.toISOString(),
        capPct: cap,
        reason: "Recovery is trending low while training load is spiking — prescribed loads are auto-capped while you recover.",
      };
    }

    res.json({
      suggestedWeight,
      suggestedAction,
      plateauWeeks,
      lastSessionSummary: {
        weight: lastBestSet.weight || 0,
        reps: lastBestSet.reps || 0,
        rpe: lastBestSet.rpe || 0,
        date: null,
      },
      progressionReason,
      rpeBasedSuggestedWeight,
      vbt: vbtBlock,
      forcedDeload: forcedDeloadBlock,
      cycleLoadAdjustment,
      weddingPrepBlock: weddingPrepBlockOut,
    });
  });

  // Task #278 — Wedding Prep timeline. Returns the date-anchored
  // peaking-mesocycle state for the current athlete. Returns null when the
  // pathway isn't wedding or the event date hasn't been captured yet —
  // the dashboard card only renders on a non-null payload. The helper is
  // recomputed every call, so PATCH-ing /api/profile.weddingEventDate
  // automatically rebases the whole timeline on the next read.
  app.get("/api/wedding-prep/timeline", isAuthenticated, async (req: any, res) => {
    const userId = getUserId(req);
    try {
      const profile = await storage.getUserProfile(userId);
      if (!profile || profile.pathway !== "wedding" || !profile.weddingEventDate) {
        return res.json(null);
      }
      const { computeWeddingPrepBlock } = await import("@shared/wedding-prep");
      const wp = computeWeddingPrepBlock({
        eventDateISO: profile.weddingEventDate,
        today: new Date(),
      });
      if (!wp) return res.json(null);
      res.json({
        eventDate: profile.weddingEventDate,
        ...wp,
      });
    } catch (err) {
      console.error("[wedding-prep/timeline] failed:", (err as Error).message);
      res.status(500).json({ message: "Failed to compute wedding-prep timeline" });
    }
  });

  app.get("/api/body-composition", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const entries = await storage.getBodyCompositionEntries(userId);
    res.json(entries);
  });

  app.post("/api/body-composition", isAuthenticated, async (req, res) => {
    const parsed = insertBodyCompositionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    const created = await storage.createBodyComposition({ ...parsed.data, userId });
    try {
      const { scanBodyComposition } = await import("./nsv-engine");
      await scanBodyComposition(userId);
    } catch (err) { console.error("nsv body scan failed:", err); }
    // Task #299 — re-evaluate state machine so weight-loss-plateau trigger
    // sees the new body-comp row immediately (not a sweep cycle later).
    try {
      const { scheduleEvaluation } = await import("./state-machine/scheduler");
      scheduleEvaluation(userId);
    } catch (err) { console.error("[state-machine] schedule on body-comp failed:", err); }

    // Task #381 supersedes Task #274's silent auto-recalibration on
    // body-comp POST. Nutrition target changes now flow through the
    // proposal-review surface below so the athlete consents before
    // their plan moves. Cron-driven recalibration paths are unchanged.

    // Task #381 — fan-out cross-domain proposed updates after a new
    // body-comp row lands so the athlete sees a single review surface
    // instead of having to chase each domain page.
    try {
      const { generateProposalForTrigger } = await import("./proposal-generator");
      await generateProposalForTrigger({
        userId,
        trigger: {
          type: "body_comp_saved",
          ref: `body_composition:${created.id}`,
          label: "New body composition entry",
        },
      });
    } catch (err) {
      console.error("[plan_proposals] generate after body-comp POST failed:", err);
    }
    res.json(created);
  });

  app.delete("/api/body-composition/:id", isAuthenticated, async (req, res) => {
    await storage.deleteBodyComposition(Number(String(req.params.id)));
    res.json({ success: true });
  });

  app.get("/api/daily-check-ins", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const data = await storage.getDailyCheckIns(userId);
    res.json(data);
  });

  app.post("/api/daily-check-ins", isAuthenticated, async (req, res) => {
    const parsed = insertDailyCheckInSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    const created = await storage.createDailyCheckIn({ ...parsed.data, userId });
    try {
      const { scanDailyCheckIn } = await import("./nsv-engine");
      await scanDailyCheckIn(userId);
    } catch (err) { console.error("nsv checkin scan failed:", err); }
    // Task #299 — re-evaluate state machine on subjective check-in.
    try {
      const { scheduleEvaluation } = await import("./state-machine/scheduler");
      scheduleEvaluation(userId);
    } catch (err) { console.error("[state-machine] schedule on daily-check-in failed:", err); }
    // Task #396 — Inbox: re-evaluate recovery/risk after each subjective check-in.
    fireInboxGenerate(userId, "checkIn");
    res.json(created);
  });

  app.delete("/api/daily-check-ins/:id", isAuthenticated, async (req, res) => {
    await storage.deleteDailyCheckIn(Number(String(req.params.id)));
    res.json({ success: true });
  });

  // ─── Task #414 — Shift-work / Circadian modulator ────────────────────
  // Cross-pathway helpers. The detection module (shared/circadian.ts) is
  // the single source of truth — these routes only persist signals and
  // hand the snapshot back so the dashboard / workout / nutrition pages
  // can render the banner + retimed cues.
  const SHIFT_TYPE_VALUES = [
    "rotating_nights", "fixed_nights", "12h_days", "12h_nights",
    "24h_oncall", "48h_oncall", "irregular",
  ] as const;

  async function computeShiftDisruptionForUser(userId: string) {
    const { detectCircadianDisruption } = await import("@shared/circadian");
    const profile = await storage.getUserProfile(userId);
    const latest = await storage.getLatestCheckIn(userId);
    const isToday = (() => {
      if (!latest?.recordedAt) return false;
      const r = new Date(latest.recordedAt);
      const n = new Date();
      return r.getFullYear() === n.getFullYear() && r.getMonth() === n.getMonth() && r.getDate() === n.getDate();
    })();
    const disruption = detectCircadianDisruption({
      defaultShiftSchedule: profile?.defaultShiftSchedule ?? null,
      currentShiftType: profile?.currentShiftType ?? null,
      currentShiftStartedAt: profile?.currentShiftStartedAt ?? null,
      currentShiftEndsAt: profile?.currentShiftEndsAt ?? null,
      lastLongHaulTravelAt: profile?.lastLongHaulTravelAt ?? null,
      // Task #414 — the toggle alone (writing currentShiftStartedAt on the
      // profile) must drive disruption detection even when the user hasn't
      // submitted today's check-in yet. Otherwise flipping On Shift wouldn't
      // swap heavy axial lifts or retime macros until a check-in arrives.
      onShift: (isToday ? latest?.onShift ?? null : null) ?? !!profile?.currentShiftStartedAt,
      shiftSleepStart: isToday ? latest?.shiftSleepStart ?? null : null,
      shiftSleepEnd: isToday ? latest?.shiftSleepEnd ?? null : null,
      crossedTimezones: isToday ? latest?.crossedTimezones ?? null : null,
      sleepHours: isToday ? latest?.sleepHours ?? null : null,
    });
    return { profile, latestCheckIn: latest, disruption };
  }

  app.get("/api/shift/status", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { profile, disruption } = await computeShiftDisruptionForUser(userId);
      res.json({
        defaultShiftSchedule: profile?.defaultShiftSchedule ?? null,
        currentShiftType: profile?.currentShiftType ?? null,
        currentShiftStartedAt: profile?.currentShiftStartedAt ?? null,
        currentShiftEndsAt: profile?.currentShiftEndsAt ?? null,
        lastLongHaulTravelAt: profile?.lastLongHaulTravelAt ?? null,
        disruption,
      });
    } catch (e) {
      console.error("[shift/status] failed:", e);
      res.status(500).json({ message: "Failed to compute shift status" });
    }
  });

  app.patch("/api/shift/default-schedule", isAuthenticated, async (req, res) => {
    const schema = z.object({
      type: z.enum(SHIFT_TYPE_VALUES).nullable(),
      pattern: z.string().max(80).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    const next = parsed.data.type
      ? { type: parsed.data.type, pattern: parsed.data.pattern ?? null }
      : null;
    await db.execute(sql`UPDATE user_profiles SET default_shift_schedule = ${JSON.stringify(next)}::jsonb WHERE user_id = ${userId}`);
    const profile = await storage.getUserProfile(userId);
    res.json({ defaultShiftSchedule: profile?.defaultShiftSchedule ?? null });
  });

  app.post("/api/shift/toggle", isAuthenticated, async (req, res) => {
    const schema = z.object({
      on: z.boolean(),
      shiftType: z.enum(SHIFT_TYPE_VALUES).nullable().optional(),
      endsAt: z.string().datetime().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    if (parsed.data.on) {
      const profile = await storage.getUserProfile(userId);
      const fallbackType = profile?.defaultShiftSchedule?.type ?? null;
      // Fall back to "irregular" so the disruption detector still engages
      // even when an athlete hasn't saved a default schedule. Without a
      // shiftType the detector ignores the onShift flag entirely.
      const shiftType = parsed.data.shiftType ?? fallbackType ?? "irregular";
      // Infer end time from shift type when caller didn't provide one — the
      // dashboard quick-toggle posts only { on } so we need a sane default
      // for the meal-timing planner to fire.
      const SHIFT_DEFAULT_HOURS: Record<string, number> = {
        "12h_days": 12, "12h_nights": 12,
        "fixed_nights": 10, "rotating_nights": 10,
        "24h_oncall": 24, "48h_oncall": 48,
        "rotating": 8, "irregular": 10,
      };
      const defaultHrs = shiftType ? (SHIFT_DEFAULT_HOURS[shiftType] ?? 10) : 10;
      const endsAt = parsed.data.endsAt
        ? new Date(parsed.data.endsAt)
        : new Date(Date.now() + defaultHrs * 60 * 60 * 1000);
      await db.execute(sql`
        UPDATE user_profiles
        SET current_shift_type = ${shiftType},
            current_shift_started_at = NOW(),
            current_shift_ends_at = ${endsAt}
        WHERE user_id = ${userId}
      `);
    } else {
      await db.execute(sql`
        UPDATE user_profiles
        SET current_shift_type = NULL,
            current_shift_started_at = NULL,
            current_shift_ends_at = NULL
        WHERE user_id = ${userId}
      `);
    }
    // Mirror onto today's check-in row if one exists; else a new row will
    // capture it next time the athlete logs a check-in. We do NOT auto-
    // create a check-in here so the engine doesn't double-fire.
    const latest = await storage.getLatestCheckIn(userId);
    if (latest?.recordedAt) {
      const r = new Date(latest.recordedAt);
      const n = new Date();
      if (r.getFullYear() === n.getFullYear() && r.getMonth() === n.getMonth() && r.getDate() === n.getDate()) {
        await db.execute(sql`UPDATE daily_check_ins SET on_shift = ${parsed.data.on} WHERE id = ${latest.id}`);
      }
    }
    const status = await computeShiftDisruptionForUser(userId);
    res.json({ disruption: status.disruption });
  });

  app.post("/api/shift/sleep-block", isAuthenticated, async (req, res) => {
    const schema = z.object({
      startAt: z.string().datetime(),
      endAt: z.string().datetime(),
      quality: z.number().int().min(1).max(5).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const start = new Date(parsed.data.startAt);
    const end = new Date(parsed.data.endAt);
    if (end.getTime() <= start.getTime()) {
      return res.status(400).json({ message: "End must be after start" });
    }
    const userId = getUserId(req);
    const sleepHours = (end.getTime() - start.getTime()) / (60 * 60 * 1000);
    // Upsert today's check-in with the irregular sleep block.
    const latest = await storage.getLatestCheckIn(userId);
    const isToday = latest?.recordedAt
      && new Date(latest.recordedAt).toDateString() === new Date().toDateString();
    if (isToday) {
      await db.execute(sql`
        UPDATE daily_check_ins
        SET shift_sleep_start = ${start},
            shift_sleep_end = ${end},
            shift_sleep_quality = ${parsed.data.quality ?? null},
            sleep_hours = ${sleepHours}
        WHERE id = ${latest!.id}
      `);
    } else {
      await storage.createDailyCheckIn({
        userId,
        sleepHours,
        shiftSleepStart: start,
        shiftSleepEnd: end,
        shiftSleepQuality: parsed.data.quality ?? null,
      } as any);
    }
    const status = await computeShiftDisruptionForUser(userId);
    res.json({ disruption: status.disruption });
  });

  app.post("/api/shift/travel", isAuthenticated, async (req, res) => {
    const schema = z.object({ crossedTimezones: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    if (parsed.data.crossedTimezones) {
      await db.execute(sql`UPDATE user_profiles SET last_long_haul_travel_at = NOW() WHERE user_id = ${userId}`);
    } else {
      await db.execute(sql`UPDATE user_profiles SET last_long_haul_travel_at = NULL WHERE user_id = ${userId}`);
    }
    const latest = await storage.getLatestCheckIn(userId);
    const isToday = latest?.recordedAt
      && new Date(latest.recordedAt).toDateString() === new Date().toDateString();
    if (isToday) {
      await db.execute(sql`UPDATE daily_check_ins SET crossed_timezones = ${parsed.data.crossedTimezones} WHERE id = ${latest!.id}`);
    }
    const status = await computeShiftDisruptionForUser(userId);
    res.json({ disruption: status.disruption });
  });

  // Task #414 — Heavy-axial auto-swap. Given a list of exercise IDs the
  // workout intends to prescribe, return a swap recommendation per exercise
  // when (a) circadian severity warrants it AND (b) the exercise matches the
  // heavy-axial heuristic. Curated exercise_alternatives win over name-based
  // muscle-group fallback. Stacks UNDER any clinical pathway swap (rehab/
  // postpartum) — caller must apply pathway logic first.
  app.get("/api/shift/axial-swaps", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const idsParam = String(req.query.ids ?? "");
      const ids = idsParam.split(",").map(s => parseInt(s, 10)).filter(n => Number.isFinite(n));
      if (ids.length === 0) return res.json({ swaps: [], severity: "none" });
      const status = await computeShiftDisruptionForUser(userId);
      const sev = status.disruption?.severity ?? "none";
      if (sev !== "severe" && !(sev === "mild" && (status.disruption?.hoursAwake ?? 0) >= 18)) {
        return res.json({ swaps: [], severity: sev });
      }
      const { isHeavyAxialExercise } = await import("@shared/circadian");
      const swaps: Array<{ exerciseId: number; replaceWith: { id: number; name: string } | null; reason: string }> = [];
      for (const id of ids) {
        const ex = await storage.getExercise(id);
        if (!ex || !isHeavyAxialExercise(ex.name)) continue;
        let replacement: { id: number; name: string } | null = null;
        try {
          const alts = await storage.getExerciseAlternatives?.(id);
          const first = (alts ?? []).find((a: any) => (a as any)?.alternativeExercise?.name);
          if (first) replacement = { id: (first as any).alternativeExercise.id, name: (first as any).alternativeExercise.name };
        } catch { /* alternatives optional */ }
        swaps.push({
          exerciseId: id,
          replaceWith: replacement,
          reason: `Heavy axial lift downgraded due to circadian load (${sev}).`,
        });
      }
      res.json({ swaps, severity: sev });
    } catch (e) {
      console.error("[shift/axial-swaps] failed:", e);
      res.status(500).json({ message: "Failed to compute axial swaps" });
    }
  });

  app.get("/api/shift/meal-timing", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const startedAt = profile?.currentShiftStartedAt as Date | null | undefined;
      const endsAt = profile?.currentShiftEndsAt as Date | null | undefined;
      if (!startedAt || !endsAt) return res.json({ plan: null, reason: "No active shift window" });
      const { computeShiftMealPlan } = await import("@shared/circadian");
      const plan = computeShiftMealPlan({
        shiftStart: startedAt,
        shiftEnd: endsAt,
        calories: profile?.recommendedCalories ?? null,
        proteinG: profile?.recommendedProteinG ?? null,
        carbsG: profile?.recommendedCarbsG ?? null,
        fatG: profile?.recommendedFatG ?? null,
      });
      res.json({ plan });
    } catch (e) {
      console.error("[shift/meal-timing] failed:", e);
      res.status(500).json({ message: "Failed to compute shift meal plan" });
    }
  });

  // Today's morning check-in (used to gate the dashboard MorningCheckInCard)
  app.get("/api/check-in/today", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const latest = await storage.getLatestCheckIn(userId);
    if (!latest || !latest.recordedAt) return res.json(null);
    const recorded = new Date(latest.recordedAt);
    const now = new Date();
    const isToday =
      recorded.getFullYear() === now.getFullYear() &&
      recorded.getMonth() === now.getMonth() &&
      recorded.getDate() === now.getDate();
    return res.json(isToday ? latest : null);
  });

  // VOLT Life-Happens adaptive engine: takes pathway-aware morning inputs,
  // returns the recommended session adaptation, and persists the check-in row.
  app.post("/api/check-in/adapt", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      sleepHours: z.number().nullable().optional(),
      energy: z.number().int().min(1).max(5).nullable().optional(),
      sorenessLevel: z.number().int().min(1).max(5).nullable().optional(),
      stressLevel: z.number().int().min(1).max(5).nullable().optional(),
      mood: z.number().int().min(1).max(5).nullable().optional(),
      painLocation: z.string().max(120).nullable().optional(),
      notes: z.string().max(500).nullable().optional(),
      // Task #280 — Optional luteal-phase symptom score (1=mild → 5=debilitating).
      // Only honored when the athlete has cycle tracking on AND today's phase
      // is luteal; otherwise it's ignored and not persisted. Phase-agnostic
      // values are intentionally not driven from check-in.
      lutealSymptomSeverity: z.number().int().min(1).max(5).nullable().optional(),
      // Task #414 — Optional same-request shift signals so the adaptation
      // engine sees them even before /api/shift/* is called separately.
      onShift: z.boolean().nullable().optional(),
      shiftSleepStart: z.string().datetime().nullable().optional(),
      shiftSleepEnd: z.string().datetime().nullable().optional(),
      crossedTimezones: z.boolean().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

    const profile = await storage.getUserProfile(userId);
    const pathway = (profile?.pathway as PathwayKey | null | undefined) ?? null;

    // Task #280 — Cycle context for adaptive engine. Only when athlete has
    // tracking on; coach-share opt-in is irrelevant here (athlete-private).
    let cyclePhaseForCheckIn: "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown" | null = null;
    let lutealSymptomSeverityForEngine: number | null = null;
    const cycleTrackingOnCheckIn = !!profile?.cycleTrackingOptIn && profile?.sex === "female";
    if (cycleTrackingOnCheckIn) {
      try {
        const { computeCyclePhase } = await import("@shared/cycle-phase");
        const latestStart = await storage.getLatestMenstrualPeriodStart(userId);
        const phaseResult = computeCyclePhase({
          periodStartDate: latestStart?.periodStartDate ?? null,
          cycleLengthDays: latestStart?.cycleLengthDays ?? null,
        });
        cyclePhaseForCheckIn = phaseResult.phase;
        // Resolve symptom severity in this priority order:
        //   1. Payload (athlete is reporting it right now)
        //   2. Today's existing cycle log row (already logged earlier today)
        // Severity from days other than today is intentionally NOT used —
        // the engine only cares about *today's* state.
        if (typeof parsed.data.lutealSymptomSeverity === "number") {
          lutealSymptomSeverityForEngine = parsed.data.lutealSymptomSeverity;
        } else {
          const todayStr = new Date().toISOString().slice(0, 10);
          const recent = await storage.getMenstrualCycleLogs(userId, { limit: 3 });
          const todaysLog = (recent ?? []).find(l => l?.logDate === todayStr) ?? null;
          if (todaysLog && typeof todaysLog.lutealSymptomSeverity === "number") {
            lutealSymptomSeverityForEngine = todaysLog.lutealSymptomSeverity;
          }
        }
      } catch (cycleErr) {
        console.error("[check-in/adapt] cycle context lookup failed", cycleErr);
      }
    }

    // Task #414 — fold the persisted circadian state into adaptation inputs.
    let circadianSeverity: "none" | "mild" | "severe" = "none";
    let circadianReason: string | null = null;
    try {
      const { detectCircadianDisruption } = await import("@shared/circadian");
      // Fold the *latest* check-in row's shift columns in too so any signal
      // captured by /api/shift/sleep-block etc. earlier today still feeds
      // adaptation — payload values win when present.
      const lastForShift = await storage.getLatestCheckIn(userId);
      const sameDay = lastForShift?.recordedAt
        && new Date(lastForShift.recordedAt).toDateString() === new Date().toDateString();
      const persistedShift = sameDay ? lastForShift : null;
      const disruption = detectCircadianDisruption({
        defaultShiftSchedule: profile?.defaultShiftSchedule ?? null,
        currentShiftType: profile?.currentShiftType ?? null,
        currentShiftStartedAt: profile?.currentShiftStartedAt ?? null,
        currentShiftEndsAt: profile?.currentShiftEndsAt ?? null,
        lastLongHaulTravelAt: profile?.lastLongHaulTravelAt ?? null,
        sleepHours: parsed.data.sleepHours ?? null,
        onShift: parsed.data.onShift ?? persistedShift?.onShift ?? !!profile?.currentShiftStartedAt,
        shiftSleepStart: parsed.data.shiftSleepStart ?? persistedShift?.shiftSleepStart ?? null,
        shiftSleepEnd: parsed.data.shiftSleepEnd ?? persistedShift?.shiftSleepEnd ?? null,
        crossedTimezones: parsed.data.crossedTimezones ?? persistedShift?.crossedTimezones ?? null,
      });
      circadianSeverity = disruption.severity;
      if (disruption.reasons.length) circadianReason = disruption.reasons.join(" ");
      // Persist severity onto today's check-in row so coach analytics and
      // post-hoc reviews can attribute the adaptation. The `dailyCheckIns`
      // table has the column from the boot migration; the update is a no-op
      // when no row exists for today yet (the next createDailyCheckIn will
      // capture it via /api/daily-check-ins recompute).
      if (sameDay && lastForShift?.id) {
        try {
          const { db } = await import("./db");
          const { dailyCheckIns } = await import("@shared/schema");
          await db.update(dailyCheckIns)
            .set({ circadianSeverity })
            .where(eq(dailyCheckIns.id, lastForShift.id));
        } catch (pErr) {
          console.warn("[check-in/adapt] persist circadian severity failed:", pErr);
        }
      }
    } catch (cErr) {
      console.error("[check-in/adapt] circadian detection failed:", cErr);
    }

    const adaptation = computeAdaptation({
      pathway,
      sleepHours: parsed.data.sleepHours ?? null,
      energy: parsed.data.energy ?? null,
      sorenessLevel: parsed.data.sorenessLevel ?? null,
      painLocation: parsed.data.painLocation ?? null,
      cyclePhase: cyclePhaseForCheckIn,
      lutealSymptomSeverity: lutealSymptomSeverityForEngine,
      circadianSeverity,
      circadianReason,
    });

    // Task #280 — Persist severity onto today's cycle log when the athlete
    // (a) opted into tracking, (b) supplied a value, AND (c) is actually in
    // luteal phase today. Severity is a luteal-only construct; recording it
    // outside that window would be meaningless and could mis-trigger
    // downstream "elevated symptom load" branches on later days.
    //
    // The upsert in storage now uses sql`coalesce(excluded, table)` for the
    // optional fields, so passing nulls for flow/symptoms/notes preserves
    // any prior values the athlete logged earlier today.
    if (
      cycleTrackingOnCheckIn &&
      typeof parsed.data.lutealSymptomSeverity === "number" &&
      cyclePhaseForCheckIn === "luteal"
    ) {
      try {
        const todayStr = new Date().toISOString().slice(0, 10);
        const latestStart = await storage.getLatestMenstrualPeriodStart(userId);
        // Severity-only patch. We omit `flowLevel`/`symptoms`/`notes` so
        // upsertMenstrualCycleLog preserves any same-day values the athlete
        // logged earlier today (see partial-update semantics in storage).
        await storage.upsertMenstrualCycleLog({
          userId,
          logDate: todayStr,
          periodStartDate: latestStart?.periodStartDate ?? null,
          cycleLengthDays: latestStart?.cycleLengthDays ?? 28,
          lutealSymptomSeverity: parsed.data.lutealSymptomSeverity,
        });
      } catch (logErr) {
        console.error("[check-in/adapt] persist symptom severity failed", logErr);
      }
    }

    // Idempotency: one adaptive check-in per user per local day. If today's
    // row already exists AND it carries real adaptive answers (energy or
    // soreness), reject as a true duplicate. If the only row is a shift
    // skeleton from /api/shift/sleep-block (no energy/soreness yet), we
    // promote it in-place so the engine doesn't dead-lock at 409.
    const latest = await storage.getLatestCheckIn(userId);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const isTodayRow = !!latest?.recordedAt && new Date(latest!.recordedAt).getTime() >= startOfToday.getTime();
    const isShiftSkeleton = isTodayRow && latest!.energy == null && latest!.sorenessLevel == null && latest!.adaptedSessionType == null;
    if (isTodayRow && !isShiftSkeleton) {
      return res.status(409).json({
        message: "You've already checked in today.",
        checkIn: latest,
      });
    }

    const painText = parsed.data.painLocation?.trim() || null;
    const painDecision = painDecisionTree(painText);

    let created;
    if (isShiftSkeleton) {
      await db.execute(sql`
        UPDATE daily_check_ins
        SET sleep_hours = COALESCE(${parsed.data.sleepHours ?? null}, sleep_hours),
            energy = ${parsed.data.energy ?? null},
            soreness_level = ${parsed.data.sorenessLevel ?? null},
            stress_level = ${parsed.data.stressLevel ?? null},
            mood = ${parsed.data.mood ?? null},
            pain_location = ${painText},
            notes = ${parsed.data.notes ?? null},
            adapted_session_type = ${adaptation.adaptedSessionType},
            adaptation_reason = ${adaptation.adaptationReason}
        WHERE id = ${latest!.id}
      `);
      created = await storage.getLatestCheckIn(userId);
    } else {
      created = await storage.createDailyCheckIn({
        userId,
        sleepHours: parsed.data.sleepHours ?? null,
        energy: parsed.data.energy ?? null,
        sorenessLevel: parsed.data.sorenessLevel ?? null,
        stressLevel: parsed.data.stressLevel ?? null,
        mood: parsed.data.mood ?? null,
        painLocation: painText,
        notes: parsed.data.notes ?? null,
        adaptedSessionType: adaptation.adaptedSessionType,
        adaptationReason: adaptation.adaptationReason,
      });
    }

    // Pain Decision Tree — alert coach on sharp/radiating pain
    if (painDecision.alertCoach) {
      try {
        const coachRel = await storage.getClientCoach(userId);
        if (coachRel) {
          await storage.createCoachAlert({
            coachUserId: coachRel.coachUserId,
            clientUserId: userId,
            type: "pain_reported",
            severity: "high",
            workoutLogId: null,
            payload: {
              painLocation: painText,
              painDecision: painDecision.action,
              source: "check_in",
              message: painDecision.message,
            },
          });
        }
      } catch (alertErr) {
        console.error("[pain-tree] coach alert failed:", alertErr);
      }
    }

    res.json({ checkIn: created, adaptation, pathway, painDecision });
  });

  app.get("/api/recovery-status", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const latest = await storage.getLatestCheckIn(userId);
    const allCheckIns = await storage.getDailyCheckIns(userId);
    const trend = allCheckIns.slice(0, 7).reverse();

    if (!latest) {
      return res.json({
        readinessScore: null,
        recommendation: null,
        factors: null,
        latestCheckIn: null,
        trend: [],
      });
    }

    function calcSleepScore(hours: number | null): number {
      if (hours == null) return 50;
      if (hours >= 7 && hours <= 9) return 100;
      if (hours >= 6 && hours < 7) return 60;
      if (hours > 9 && hours <= 10) return 70;
      if (hours < 6) return 20;
      return 20;
    }

    function calcInverseScore(val: number | null): number {
      if (val == null) return 50;
      return Math.round(((5 - val) / 4) * 100);
    }

    function calcDirectScore(val: number | null): number {
      if (val == null) return 50;
      return Math.round(((val - 1) / 4) * 100);
    }

    const sleepScore = calcSleepScore(latest.sleepHours);
    const stressScore = calcInverseScore(latest.stressLevel);
    const sorenessScore = calcInverseScore(latest.sorenessLevel);
    const moodScore = calcDirectScore(latest.mood);
    const energyScore = calcDirectScore(latest.energy);

    const readinessScore = Math.round(
      sleepScore * 0.3 +
      stressScore * 0.2 +
      sorenessScore * 0.2 +
      moodScore * 0.15 +
      energyScore * 0.15
    );

    let recommendation: string;
    if (readinessScore >= 70) {
      recommendation = "Train Hard";
    } else if (readinessScore >= 40) {
      recommendation = "Reduce Volume 20%";
    } else {
      recommendation = "Light Session - Swap Compounds for Machines";
    }

    const factors = {
      sleep: { score: sleepScore, value: latest.sleepHours, label: "Sleep" },
      stress: { score: stressScore, value: latest.stressLevel, label: "Stress" },
      soreness: { score: sorenessScore, value: latest.sorenessLevel, label: "Soreness" },
      mood: { score: moodScore, value: latest.mood, label: "Mood" },
      energy: { score: energyScore, value: latest.energy, label: "Energy" },
    };

    const trendWithScores = trend.map(entry => {
      const s = calcSleepScore(entry.sleepHours);
      const st = calcInverseScore(entry.stressLevel);
      const so = calcInverseScore(entry.sorenessLevel);
      const m = calcDirectScore(entry.mood);
      const e = calcDirectScore(entry.energy);
      const score = Math.round(s * 0.3 + st * 0.2 + so * 0.2 + m * 0.15 + e * 0.15);
      return {
        ...entry,
        readinessScore: score,
      };
    });

    res.json({
      readinessScore,
      recommendation,
      factors,
      latestCheckIn: latest,
      trend: trendWithScores,
    });
  });

  // ── ACWR — Acute:Chronic Workload Ratio ──────────────────────────────────
  app.get("/api/athlete/acwr", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const allLogs = await storage.getAllWorkoutLogs(userId);
      const allSets = await storage.getAllSetLogs(userId);

      const volumeByDay = new Map<string, number>();
      const logVolume = new Map<number, number>();

      for (const s of allSets) {
        if (!s.completed || !s.weight || !s.reps) continue;
        logVolume.set(s.workoutLogId, (logVolume.get(s.workoutLogId) ?? 0) + s.weight * s.reps);
      }

      for (const log of allLogs) {
        if (!log.completedAt) continue;
        const day = new Date(log.completedAt).toISOString().slice(0, 10);
        const vol = logVolume.get(log.id) ?? 0;
        volumeByDay.set(day, (volumeByDay.get(day) ?? 0) + vol);
      }

      const dailyLoads = Array.from(volumeByDay.entries()).map(([date, load]) => ({ date, load }));
      const result = cumulativeFatigueIndex(dailyLoads);
      res.json(result);
    } catch (e: any) {
      console.error("ACWR error:", e);
      res.status(500).json({ message: e.message || "Failed to compute ACWR" });
    }
  });

  // ── Volume Landmark Tracker (MEV / MAV / MRV) ─────────────────────────────
  app.get("/api/athlete/volume-landmarks", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const sinceDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const [allLogs, allExercises, checkIns] = await Promise.all([
        storage.getAllWorkoutLogs(userId),
        storage.getExercises(),
        storage.getDailyCheckIns(userId),
      ]);

      const exMap = new Map(allExercises.map(e => [e.id, e]));
      const recentLogs = allLogs.filter(l => l.completedAt && new Date(l.completedAt) >= sinceDate);

      const setCountByMuscle: Record<string, number> = {};
      for (const log of recentLogs) {
        const sets = await storage.getSetLogs(log.id);
        for (const s of sets) {
          if (!s.completed) continue;
          const ex = exMap.get(s.exerciseId);
          if (!ex) continue;
          const mg = ex.muscleGroup.toLowerCase();
          setCountByMuscle[mg] = (setCountByMuscle[mg] ?? 0) + 1;
        }
      }

      const latestSoreness = checkIns[0]?.sorenessLevel ?? 0;

      // Detect performance stagnation: compare avg reps per muscle group
      // between current week (0–7 days) vs prior week (7–14 days ago).
      const prevWeekStart = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
      const prevWeekEnd = sinceDate;
      const prevLogs = allLogs.filter(l => l.completedAt && new Date(l.completedAt) >= prevWeekStart && new Date(l.completedAt) < prevWeekEnd);

      const avgRepsByMuscle: Record<string, { cur: number[]; prev: number[] }> = {};
      const processLogSets = async (logs: typeof allLogs, period: "cur" | "prev") => {
        for (const log of logs) {
          const sets = await storage.getSetLogs(log.id);
          for (const s of sets) {
            if (!s.completed || !s.reps) continue;
            const ex = exMap.get(s.exerciseId);
            if (!ex) continue;
            const mg = ex.muscleGroup.toLowerCase();
            if (!avgRepsByMuscle[mg]) avgRepsByMuscle[mg] = { cur: [], prev: [] };
            avgRepsByMuscle[mg][period].push(s.reps);
          }
        }
      };
      await processLogSets(recentLogs, "cur");
      await processLogSets(prevLogs, "prev");

      const stagnantMuscles = new Set<string>();
      for (const [mg, { cur, prev }] of Object.entries(avgRepsByMuscle)) {
        if (cur.length > 0 && prev.length > 0) {
          const curAvg = cur.reduce((a, b) => a + b, 0) / cur.length;
          const prevAvg = prev.reduce((a, b) => a + b, 0) / prev.length;
          if (curAvg <= prevAvg) stagnantMuscles.add(mg);
        }
      }

      const results: Record<string, ReturnType<typeof volumeLandmarkTracker>> = {};

      for (const [mg, count] of Object.entries(setCountByMuscle)) {
        results[mg] = volumeLandmarkTracker({
          muscleGroup: mg,
          weeklySetCount: count,
          sorenessLevel: latestSoreness,
          performanceStagnant: stagnantMuscles.has(mg),
        });
      }

      res.json({ landmarks: results, sorenessLevel: latestSoreness, stagnantMuscles: [...stagnantMuscles] });
    } catch (e: any) {
      console.error("volume-landmarks error:", e);
      res.status(500).json({ message: e.message || "Failed to compute volume landmarks" });
    }
  });

  // ── Injury Risk Stratifier ─────────────────────────────────────────────────
  app.get("/api/athlete/injury-risk", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const DAY_MS = 24 * 60 * 60 * 1000;

      const [allLogs, allSets, checkIns] = await Promise.all([
        storage.getAllWorkoutLogs(userId),
        storage.getAllSetLogs(userId),
        storage.getDailyCheckIns(userId),
      ]);

      // ACWR
      const volumeByDay = new Map<string, number>();
      const logVolume = new Map<number, number>();
      for (const s of allSets) {
        if (!s.completed || !s.weight || !s.reps) continue;
        logVolume.set(s.workoutLogId, (logVolume.get(s.workoutLogId) ?? 0) + s.weight * s.reps);
      }
      for (const log of allLogs) {
        if (!log.completedAt) continue;
        const day = new Date(log.completedAt).toISOString().slice(0, 10);
        volumeByDay.set(day, (volumeByDay.get(day) ?? 0) + (logVolume.get(log.id) ?? 0));
      }
      const dailyLoads = Array.from(volumeByDay.entries()).map(([date, load]) => ({ date, load }));
      const acwrResult = cumulativeFatigueIndex(dailyLoads);

      // Sleep debt (last 7 days from check-ins)
      const last7Checkins = checkIns.slice(0, 7);
      const sleepHoursLast7 = last7Checkins.map(c => c.sleepHours ?? 0).filter(h => h > 0);
      const sleepResult = sleepDebtAdjuster({ sleepHoursLast7 });

      // HRV z-score (biometrics last 14 days)
      const since14 = new Date(Date.now() - 14 * DAY_MS).toISOString().slice(0, 10);
      const biometrics = await storage.getBiometricsForUser(userId, since14);
      const hrvValues = biometrics.filter(b => b.hrvMs && b.hrvMs > 0).map(b => b.hrvMs!);
      let hrvZScore: number | null = null;
      if (hrvValues.length >= 3) {
        const mean = hrvValues.reduce((a, b) => a + b, 0) / hrvValues.length;
        const std = Math.sqrt(hrvValues.reduce((a, b) => a + (b - mean) ** 2, 0) / hrvValues.length);
        if (std > 0) {
          const latest = hrvValues[hrvValues.length - 1];
          hrvZScore = Math.round(((latest - mean) / std) * 100) / 100;
        }
      }

      // Consecutive training days
      const sortedLogs = [...allLogs]
        .filter(l => l.completedAt)
        .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());
      let consecutiveTrainingDays = 0;
      const seenDays = new Set<string>();
      const yesterday = new Date(Date.now() - DAY_MS);
      for (const log of sortedLogs) {
        const d = new Date(log.completedAt!).toISOString().slice(0, 10);
        if (seenDays.has(d)) continue;
        const dayAge = (Date.now() - new Date(d).getTime()) / DAY_MS;
        if (dayAge > consecutiveTrainingDays + 1.5) break;
        seenDays.add(d);
        consecutiveTrainingDays += 1;
      }

      const riskResult = injuryRiskStratifier({
        acwr: acwrResult.acwr,
        sleepDebtHours: sleepResult.sleepDebtHours,
        hrvZScore,
        consecutiveTrainingDays,
      });

      res.json({
        ...riskResult,
        acwr: acwrResult.acwr,
        acwrZone: acwrResult.riskZone,
        sleepDebt: sleepResult,
        hrvZScore,
        consecutiveTrainingDays,
      });
    } catch (e: any) {
      console.error("injury-risk error:", e);
      res.status(500).json({ message: e.message || "Failed to compute injury risk" });
    }
  });

  // ── DUP Schedule (alternative program generation mode) ────────────────────
  app.get("/api/athlete/dup-schedule", isAuthenticated, async (req, res) => {
    try {
      const daysPerWeek = Math.min(7, Math.max(1, Number(req.query.daysPerWeek) || 4));
      const trainingAgeWeeks = Math.max(0, Number(req.query.trainingAgeWeeks) || 0);
      const schedule = Array.from({ length: daysPerWeek }, (_, i) =>
        dupScheduler({ daysPerWeek, trainingAgeWeeks, weekdayIndex: i })
      );
      res.json({ daysPerWeek, trainingAgeWeeks, schedule });
    } catch (e: any) {
      console.error("dup-schedule error:", e);
      res.status(500).json({ message: e.message || "Failed to generate DUP schedule" });
    }
  });

  app.get("/api/volume-analytics", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    // Per-muscle-group weekly working-set targets. Display labels come from
    // the shared muscle-group config so server and client never disagree on
    // naming. Keys must be a subset of MUSCLE_GROUPS.
    const setRanges: Record<string, { min: number; max: number }> = {
      quads:      { min: 10, max: 20 },
      chest:      { min: 10, max: 20 },
      back:       { min: 10, max: 20 },
      shoulders:  { min: 8,  max: 16 },
      biceps:     { min: 8,  max: 14 },
      triceps:    { min: 8,  max: 14 },
      hamstrings: { min: 8,  max: 16 },
      glutes:     { min: 8,  max: 16 },
      calves:     { min: 8,  max: 16 },
      core:       { min: 6,  max: 12 },
      traps:      { min: 6,  max: 12 },
      full_body:  { min: 0,  max: 10 },
    };
    const targets: Record<string, { min: number; max: number; label: string }> =
      Object.fromEntries(
        Object.entries(setRanges).map(([key, range]) => [
          key,
          {
            ...range,
            label: MUSCLE_GROUPS[key as keyof typeof MUSCLE_GROUPS]?.displayName
              ?? key,
          },
        ]),
      );

    const now = new Date();
    const startOfCurrentWeek = new Date(now);
    startOfCurrentWeek.setDate(now.getDate() - 7);
    const startOfLastWeek = new Date(startOfCurrentWeek);
    startOfLastWeek.setDate(startOfCurrentWeek.getDate() - 7);

    const allLogs = await storage.getAllWorkoutLogs(userId);
    const allExercises = await storage.getExercises();
    const exMap = new Map(allExercises.map(e => [e.id, e]));

    const currentWeekLogs = allLogs.filter(l => l.completedAt && new Date(l.completedAt) >= startOfCurrentWeek);
    const lastWeekLogs = allLogs.filter(l => l.completedAt && new Date(l.completedAt) >= startOfLastWeek && new Date(l.completedAt) < startOfCurrentWeek);

    const currentWeek: Record<string, number> = {};
    const lastWeek: Record<string, number> = {};

    for (const log of currentWeekLogs) {
      const sets = await storage.getSetLogs(log.id);
      for (const set of sets) {
        if (!set.completed) continue;
        const exercise = exMap.get(set.exerciseId);
        if (!exercise) continue;
        const mg = exercise.muscleGroup;
        currentWeek[mg] = (currentWeek[mg] || 0) + 1;
      }
    }

    for (const log of lastWeekLogs) {
      const sets = await storage.getSetLogs(log.id);
      for (const set of sets) {
        if (!set.completed) continue;
        const exercise = exMap.get(set.exerciseId);
        if (!exercise) continue;
        const mg = exercise.muscleGroup;
        lastWeek[mg] = (lastWeek[mg] || 0) + 1;
      }
    }

    res.json({ currentWeek, lastWeek, targets });
  });

  app.get("/api/analytics/overview", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const allLogs = await storage.getAllWorkoutLogs(userId);
      const allExercises = await storage.getExercises();
      const allSets = await storage.getAllSetLogs(userId);
      const exMap = new Map(allExercises.map(e => [e.id, e]));

      const setsByWorkout = new Map<number, typeof allSets>();
      for (const s of allSets) {
        if (!setsByWorkout.has(s.workoutLogId)) setsByWorkout.set(s.workoutLogId, []);
        setsByWorkout.get(s.workoutLogId)!.push(s);
      }

      const weeklyVolume: Record<string, Record<string, number>> = {};
      const exerciseStrength: Record<number, Array<{ date: string; weight: number; reps: number; e1rm: number }>> = {};
      const weeklyTotalVolume: Record<string, number> = {};

      const sortedLogs = [...allLogs]
        .filter(l => l.completedAt)
        .sort((a, b) => new Date(a.completedAt!).getTime() - new Date(b.completedAt!).getTime());

      for (const log of sortedLogs) {
        const logDate = new Date(log.completedAt!);
        const weekStart = new Date(logDate);
        weekStart.setDate(logDate.getDate() - logDate.getDay());
        const weekKey = weekStart.toISOString().slice(0, 10);

        const sets = setsByWorkout.get(log.id) || [];
        for (const set of sets) {
          if (!set.completed) continue;
          const exercise = exMap.get(set.exerciseId);
          if (!exercise) continue;

          const mg = exercise.muscleGroup;
          const setVolume = (set.weight || 0) * (set.reps || 0);
          if (!weeklyVolume[weekKey]) weeklyVolume[weekKey] = {};
          weeklyVolume[weekKey][mg] = (weeklyVolume[weekKey][mg] || 0) + setVolume;

          weeklyTotalVolume[weekKey] = (weeklyTotalVolume[weekKey] || 0) + setVolume;

          if (set.weight && set.weight > 0 && set.reps && set.reps > 0) {
            if (!exerciseStrength[set.exerciseId]) exerciseStrength[set.exerciseId] = [];
            const e1rmResult = ensemble1RM(set.weight, set.reps);
            const e1rm = e1rmResult ? e1rmResult.estimated1RM : Math.round(set.weight * (1 + set.reps / 30) * 10) / 10;
            exerciseStrength[set.exerciseId].push({
              date: logDate.toISOString().slice(0, 10),
              weight: set.weight,
              reps: set.reps,
              e1rm,
            });
          }
        }
      }

      const volumeHistory = Object.entries(weeklyVolume)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([week, muscles]) => ({
          week,
          ...muscles,
          total: Object.values(muscles).reduce((s, v) => s + v, 0),
        }));

      const totalVolumeHistory = Object.entries(weeklyTotalVolume)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([week, volume]) => ({ week, volume: Math.round(volume) }));

      const strengthCurves: Record<string, {
        exerciseId: number;
        exerciseName: string;
        muscleGroup: string;
        dataPoints: Array<{ date: string; weight: number; reps: number; e1rm: number }>;
        bestE1rm: number;
        latestE1rm: number;
        progression: number;
      }> = {};

      for (const [exIdStr, points] of Object.entries(exerciseStrength)) {
        const exId = Number(exIdStr);
        const exercise = exMap.get(exId);
        if (!exercise || points.length < 1) continue;

        const dateGrouped: Record<string, typeof points[0]> = {};
        for (const p of points) {
          if (!dateGrouped[p.date] || p.e1rm > dateGrouped[p.date].e1rm) {
            dateGrouped[p.date] = p;
          }
        }

        const condensed = Object.values(dateGrouped).sort((a, b) => a.date.localeCompare(b.date));
        const bestE1rm = Math.max(...condensed.map(p => p.e1rm));
        const latestE1rm = condensed[condensed.length - 1].e1rm;
        const firstE1rm = condensed[0].e1rm;
        const progression = firstE1rm > 0 ? Math.round(((latestE1rm - firstE1rm) / firstE1rm) * 100) : 0;

        strengthCurves[exercise.name] = {
          exerciseId: exId,
          exerciseName: exercise.name,
          muscleGroup: exercise.muscleGroup,
          dataPoints: condensed,
          bestE1rm,
          latestE1rm,
          progression,
        };
      }

      const muscleGroups = Object.keys(
        Object.values(weeklyVolume).reduce((acc, wk) => {
          for (const k of Object.keys(wk)) acc[k] = true;
          return acc;
        }, {} as Record<string, boolean>)
      );

      res.json({
        volumeHistory,
        totalVolumeHistory,
        strengthCurves,
        muscleGroups,
        totalWorkouts: sortedLogs.length,
      });
    } catch (error) {
      console.error("Analytics overview error:", error);
      res.status(500).json({ message: "Failed to load analytics" });
    }
  });

  app.get("/api/adherence", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const activeProgram = await storage.getActiveUserProgram(userId);
    if (!activeProgram) {
      return res.json({
        completionRate: 0,
        exerciseCompletionRate: 0,
        currentStreak: 0,
        longestStreak: 0,
        effortScore: 0,
        totalWorkouts: 0,
        totalSets: 0,
        totalVolume: 0,
        badges: [],
      });
    }

    const program = await storage.getProgram(activeProgram.programId);
    if (!program) {
      return res.json({
        completionRate: 0,
        exerciseCompletionRate: 0,
        currentStreak: 0,
        longestStreak: 0,
        effortScore: 0,
        totalWorkouts: 0,
        totalSets: 0,
        totalVolume: 0,
        badges: [],
      });
    }

    // Source ALL user logs (program-attached + standalone micros) so micro
    // sessions count toward streak/adherence even outside an active program.
    const logs = await storage.getAllWorkoutLogs(userId);
    const totalWorkouts = logs.length;

    const startDate = activeProgram.startedAt ? new Date(activeProgram.startedAt) : new Date();
    const now = new Date();
    const weeksSinceStart = Math.max(1, Math.ceil((now.getTime() - startDate.getTime()) / (7 * 24 * 60 * 60 * 1000)));
    const expectedSessions = weeksSinceStart * program.daysPerWeek;
    const completionRate = Math.min(100, Math.round((totalWorkouts / Math.max(1, expectedSessions)) * 100));

    let totalSetsCount = 0;
    let completedSetsCount = 0;
    let totalVolume = 0;
    let hasWeight100 = false;
    let rpeLoggedCount = 0;
    const last7Days = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    let recentRpeSum = 0;
    let recentRpeCount = 0;

    for (const log of logs) {
      const sets = await storage.getSetLogs(log.id);
      const isRecent = log.completedAt && new Date(log.completedAt) >= last7Days;

      for (const s of sets) {
        totalSetsCount++;
        if (s.completed) completedSetsCount++;
        totalVolume += (s.weight || 0) * (s.reps || 0);
        if ((s.weight || 0) >= 100) hasWeight100 = true;
        if (s.rpe != null) rpeLoggedCount++;
        if (isRecent && s.completed && s.rpe != null) {
          recentRpeSum += s.rpe;
          recentRpeCount++;
        }
      }
    }

    const exerciseCompletionRate = totalSetsCount > 0 ? Math.round((completedSetsCount / totalSetsCount) * 100) : 0;
    const effortScore = recentRpeCount > 0 ? Math.round((recentRpeSum / recentRpeCount) * 10) : 0;

    // Streak preservation: weeks with an adapted morning check-in count as
    // an "active" week even if no workout was logged (Life-Happens engine).
    const checkInsForStreak = await storage.getDailyCheckIns(userId);
    const adaptedCheckInDates = checkInsForStreak
      .filter(c =>
        c.recordedAt &&
        c.adaptedSessionType &&
        c.adaptedSessionType !== "proceed" &&
        c.adaptedSessionType !== "planned"
      )
      .map(c => new Date(c.recordedAt!).getTime());
    // Task #412 — Ghost Mode: lazily evaluate the last 14 days of
    // wearable data so qualifying high-output days create
    // `unstructured_high_output` resolutions that count toward the
    // streak even when no workout was logged. Failures here must
    // never block the adherence response — a wearable hiccup
    // shouldn't break the dashboard.
    let ghostDateMs: number[] = [];
    try {
      const { evaluateGhostModeWindow } = await import("./ghost-mode-service");
      await evaluateGhostModeWindow(userId, 14);
      const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const ghostRows = await storage.getDayResolutions(userId, since);
      ghostDateMs = ghostRows
        .filter(r => !r.coachOverridden)
        .map(r => new Date(r.resolutionDate + "T12:00:00Z").getTime());
    } catch (e) {
      console.error("[adherence] ghost-mode eval failed:", (e as Error)?.message);
    }

    const workoutDates = logs
      .filter(l => l.completedAt)
      .map(l => new Date(l.completedAt!).getTime())
      .concat(adaptedCheckInDates)
      .concat(ghostDateMs)
      .sort((a, b) => b - a);

    let currentStreak = 0;
    let longestStreak = 0;

    if (workoutDates.length > 0) {
      let weekStart = now.getTime();
      let streak = 0;
      let checking = true;

      while (checking) {
        const weekEnd = weekStart;
        const weekBegin = weekStart - 7 * 24 * 60 * 60 * 1000;
        const hasWorkout = workoutDates.some(d => d >= weekBegin && d < weekEnd);
        if (hasWorkout) {
          streak++;
        } else {
          checking = false;
        }
        weekStart = weekBegin;
      }
      currentStreak = streak;

      let maxStreak = 0;
      const earliest = workoutDates[workoutDates.length - 1];
      let scanStart = now.getTime();
      streak = 0;
      while (scanStart > earliest - 7 * 24 * 60 * 60 * 1000) {
        const scanEnd = scanStart;
        const scanBegin = scanStart - 7 * 24 * 60 * 60 * 1000;
        const hasWorkout = workoutDates.some(d => d >= scanBegin && d < scanEnd);
        if (hasWorkout) {
          streak++;
          maxStreak = Math.max(maxStreak, streak);
        } else {
          streak = 0;
        }
        scanStart = scanBegin;
      }
      longestStreak = Math.max(maxStreak, currentStreak);
    }

    const badges = [
      { id: "first-workout", name: "First Workout", description: "Complete your first workout", unlocked: totalWorkouts >= 1, icon: "Dumbbell" },
      { id: "week-warrior", name: "Week Warrior", description: "Maintain a 1-week streak", unlocked: currentStreak >= 1, icon: "Shield" },
      { id: "month-strong", name: "Month Strong", description: "Maintain a 4-week streak", unlocked: currentStreak >= 4, icon: "Award" },
      { id: "century-club", name: "Century Club", description: "Lift 100+ lbs in a single set", unlocked: hasWeight100, icon: "TrendingUp" },
      { id: "volume-king", name: "Volume King", description: "Accumulate 100,000 lbs total volume", unlocked: totalVolume >= 100000, icon: "Flame" },
      { id: "iron-consistency", name: "Iron Consistency", description: "Achieve 90%+ session completion", unlocked: completionRate >= 90, icon: "Target" },
      { id: "rpe-master", name: "RPE Master", description: "Log RPE on 50+ sets", unlocked: rpeLoggedCount >= 50, icon: "Activity" },
      { id: "pr-hunter", name: "PR Hunter", description: "Complete 10+ workouts", unlocked: totalWorkouts >= 10, icon: "Trophy" },
    ];

    res.json({
      completionRate,
      exerciseCompletionRate,
      currentStreak,
      longestStreak,
      effortScore,
      totalWorkouts,
      totalSets: totalSetsCount,
      totalVolume,
      badges,
    });
  });

  app.get("/api/activity", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const allLogs = await storage.getAllWorkoutLogs(userId);
    const allUserPrograms = await storage.getUserPrograms(userId);
    const upMap = new Map(allUserPrograms.map(up => [up.id, up]));
    const allPrograms = await storage.getPrograms();
    const progMap = new Map(allPrograms.map(p => [p.id, p]));

    let totalMinutes = 0;
    const enriched: any[] = [];

    for (const log of allLogs) {
      const sets = await storage.getSetLogs(log.id);
      const workout = log.programWorkoutId != null ? await storage.getProgramWorkout(log.programWorkoutId) : null;
      const up = log.userProgramId != null ? upMap.get(log.userProgramId) : null;
      const program = up ? progMap.get(up.programId) : null;
      const volume = sets.reduce((sum, s) => sum + ((s.weight || 0) * (s.reps || 0)), 0);
      if (log.duration) totalMinutes += log.duration;

      const isFreeform = log.userProgramId == null;
      enriched.push({
        id: log.id,
        completedAt: log.completedAt,
        duration: log.duration,
        dayLabel: workout?.dayLabel || (isFreeform ? "Freeform Workout" : "Workout"),
        programName: isFreeform ? null : (program?.name || null),
        isFreeform,
        volume,
        totalSets: sets.length,
      });
    }

    res.json({
      totalWorkouts: allLogs.length,
      totalMinutes,
      workouts: enriched,
    });
  });

  app.get("/api/dashboard", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const activeProgram = await storage.getActiveUserProgram(userId);
    const bodyEntries = await storage.getBodyCompositionEntries(userId);
    let totalWorkouts = 0;
    let program = null;
    let recentWorkouts: any[] = [];
    let todayExercises: any[] = [];
    // Weekday-frequency summary across the user's full history so the home
    // week strip can derive real training cadence, not the 5-item recent slice.
    const weekdayCountsAllTime = [0, 0, 0, 0, 0, 0, 0];
    const completedThisWeek: number[] = [];
    if (activeProgram) {
      const logs = await storage.getWorkoutLogs(activeProgram.id);
      totalWorkouts = logs.length;
      program = await storage.getProgram(activeProgram.programId);

      const sunday = new Date();
      sunday.setHours(0, 0, 0, 0);
      sunday.setDate(sunday.getDate() - sunday.getDay());
      const sundayMs = sunday.getTime();
      const weekEndMs = sundayMs + 7 * 24 * 3600 * 1000;
      const seenThisWeek = new Set<number>();
      for (const l of logs) {
        if (!l.completedAt) continue;
        const d = new Date(l.completedAt);
        weekdayCountsAllTime[d.getDay()]++;
        const t = d.getTime();
        if (t >= sundayMs && t < weekEndMs) {
          seenThisWeek.add(d.getDay());
        }
      }
      seenThisWeek.forEach(i => completedThisWeek.push(i));

      const recent = logs.slice(0, 5);
      for (const log of recent) {
        const sets = await storage.getSetLogs(log.id);
        const workout = log.programWorkoutId != null ? await storage.getProgramWorkout(log.programWorkoutId) : null;
        const volume = sets.reduce((sum, s) => sum + ((s.weight || 0) * (s.reps || 0)), 0);
        const totalReps = sets.reduce((sum, s) => sum + (s.reps || 0), 0);
        recentWorkouts.push({
          id: log.id,
          completedAt: log.completedAt,
          duration: log.duration,
          dayLabel: workout?.dayLabel || "Workout",
          volume,
          totalReps,
          totalSets: sets.length,
        });
      }

      if (program) {
        const workouts = await storage.getProgramWorkouts(program.id);
        const currentWeek = activeProgram.currentWeek;
        const currentDay = activeProgram.currentDay;
        let todayWorkout = workouts.find(w => w.weekNumber === currentWeek && w.dayNumber === currentDay);
        if (!todayWorkout) {
          const availableWeeks = Array.from(new Set(workouts.map(w => w.weekNumber))).sort((a, b) => a - b);
          let templateWeek = availableWeeks[0];
          for (const aw of availableWeeks) {
            if (aw <= currentWeek) templateWeek = aw;
          }
          todayWorkout = workouts.find(w => w.weekNumber === templateWeek && w.dayNumber === currentDay);
        }
        if (todayWorkout) {
          const peList = await storage.getProgramExercises(todayWorkout.id);
          const sorted = peList.sort((a, b) => a.orderIndex - b.orderIndex);
          const allExercises = await storage.getExercises();
          const exMap = new Map(allExercises.map(e => [e.id, e]));
          // Overlay any active exercise swaps so the home preview shows the
          // athlete's chosen replacements (not the program defaults). The
          // swap row carries `replacementExerciseId` keyed by `programExerciseId`.
          const activeSwaps = activeProgram
            ? await storage.getExerciseSwaps(activeProgram.id, userId)
            : [];
          const swapByPe = new Map<number, number>();
          for (const s of activeSwaps) swapByPe.set(s.programExerciseId, s.replacementExerciseId);
          // Task #276 — Apply Low-EA volume cap to home preview so the
          // athlete sees the SAME reduced set count on the home card as
          // they will when they tap into the workout. Single lookup per
          // dashboard load (uses the latest persisted EA snapshot).
          const lowEaCap = await getActiveLowEaCapForUser(userId);
          todayExercises = sorted.map(pe => {
            const effectiveExerciseId = swapByPe.get(pe.id) ?? pe.exerciseId;
            const ex = exMap.get(effectiveExerciseId);
            return {
              id: pe.id,
              exerciseId: effectiveExerciseId,
              originalExerciseId: pe.exerciseId,
              isSwapped: swapByPe.has(pe.id),
              name: ex?.name || "Exercise",
              muscleGroup: ex?.muscleGroup || "",
              sets: applyLowEaCapToSets(pe.sets ?? 0, lowEaCap),
              reps: pe.reps,
            };
          });
        }
      }
    }
    // ── Personal records: top 3 e1RM PRs across all completed sets. We
    //    compute Brzycki e1RM client-friendly server-side so the home
    //    widget can render lift / weight / reps without extra fetches.
    const allSets = await storage.getAllSetLogs(userId);
    const allExercises = await storage.getExercises();
    const exMap = new Map(allExercises.map(e => [e.id, e]));
    const bestByExercise = new Map<number, { weight: number; reps: number; e1rm: number; date: Date | null }>();
    for (const s of allSets) {
      const w = s.weight ?? 0, r = s.reps ?? 0;
      if (w <= 0 || r <= 0 || r > 30) continue;
      const e1rmResult = ensemble1RM(w, r);
      const e1rm = e1rmResult ? e1rmResult.estimated1RM : w * (36 / Math.max(1, 37 - r));
      const cur = bestByExercise.get(s.exerciseId);
      if (!cur || e1rm > cur.e1rm) {
        // SetLog doesn't carry completedAt directly — date provenance is on
        // the parent workoutLog. We store null here and reconcile in callers.
        bestByExercise.set(s.exerciseId, { weight: w, reps: r, e1rm, date: null as Date | null });
      }
    }
    const personalRecords = Array.from(bestByExercise.entries())
      .map(([exerciseId, v]) => ({
        exerciseId,
        name: exMap.get(exerciseId)?.name || "Exercise",
        weight: Math.round(v.weight),
        reps: v.reps,
        e1rm: Math.round(v.e1rm),
        date: v.date,
      }))
      .sort((a, b) => b.e1rm - a.e1rm)
      .slice(0, 3);

    // Build best-per-day e1rm time-series for the top lift so the strength
    // trend chart gets temporal data instead of a single snapshot point.
    const topLiftId = personalRecords[0]?.exerciseId;
    const topLiftTrend: { date: string; e1rm: number }[] = [];
    if (topLiftId !== undefined) {
      const dayBest = new Map<string, number>();
      for (const s of allSets) {
        if (s.exerciseId !== topLiftId) continue;
        const w = s.weight ?? 0, r = s.reps ?? 0;
        if (w <= 0 || r <= 0 || r > 30) continue;
        const e1rmCalc = ensemble1RM(w, r);
        const e1rm = e1rmCalc ? e1rmCalc.estimated1RM : w * (36 / Math.max(1, 37 - r));
        // SetLog has no completedAt; trend lookup uses the workout date when
        // available. Day-bucketing relies on parent log iteration above.
        const day = (s as any).completedAt ? new Date((s as any).completedAt).toISOString().split("T")[0] : null;
        if (!day) continue;
        if (!dayBest.has(day) || e1rm > dayBest.get(day)!) dayBest.set(day, e1rm);
      }
      Array.from(dayBest.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .forEach(([date, e1rm]) => topLiftTrend.push({ date, e1rm: Math.round(e1rm) }));
    }

    res.json({
      activeProgram,
      program,
      totalWorkouts,
      recentWorkouts,
      todayExercises,
      weekdayCountsAllTime,
      completedThisWeek,
      latestBody: bodyEntries[0] || null,
      bodyEntries: bodyEntries.slice(0, 10),
      personalRecords,
      topLiftTrend,
    });
  });

  app.get("/api/cardio/modalities", async (_req, res) => {
    res.json(listModalities());
  });

  app.get("/api/cardio/tests", async (_req, res) => {
    res.json(listTests());
  });

  app.get("/api/cardio/profile", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const profile = await storage.getCardioProfile(userId);
    res.json(profile || null);
  });

  app.post("/api/cardio/profile", isAuthenticated, async (req, res) => {
    const parsed = insertCardioProfileSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    const profile = await storage.upsertCardioProfile({ ...parsed.data, userId });
    res.json(profile);
  });

  const runTestBodySchema = z.object({
    testId: z.string(),
    inputs: z.record(z.unknown()),
  });

  app.post("/api/cardio/run-test", isAuthenticated, async (req, res) => {
    const parsed = runTestBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

    const userId = getUserId(req);

    try {
      const result = runTest(parsed.data.testId, parsed.data.inputs);

      await storage.createVo2TestResult({
        userId,
        testId: result.testId,
        testName: result.name,
        estimatedVo2: result.estimatedVo2,
        inputs: parsed.data.inputs,
      });

      if (result.estimatedVo2 != null) {
        const profile = await storage.getCardioProfile(userId);
        if (profile) {
          await storage.upsertCardioProfile({
            userId,
            equipment: profile.equipment,
            preferredModality: profile.preferredModality,
            hrMax: profile.hrMax,
            hrRest: profile.hrRest,
            currentVo2: result.estimatedVo2,
            goalVo2: profile.goalVo2,
            daysPerWeek: profile.daysPerWeek,
            age: profile.age,
            sex: profile.sex,
            weightLb: profile.weightLb,
          });
        }
      }

      res.json(result);
    } catch (err: any) {
      res.status(400).json({ message: err.message });
    }
  });

  app.get("/api/cardio/test-results", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const results = await storage.getVo2TestResults(userId);
    res.json(results);
  });

  app.post("/api/cardio/generate-plan", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const profile = await storage.getCardioProfile(userId);
    if (!profile) return res.status(400).json({ message: "No cardio profile found. Create a profile first." });

    // Task #344 — pull the latest measured VT thresholds (if any) so every
    // generated session inherits VT-anchored HR/pace bands rather than
    // pure %HRmax math. Same source as /api/cardio/zones.
    const vt = await getLatestMeasuredVtThresholds(userId);
    const result = generateVo2Program({
      currentVo2: profile.currentVo2,
      goalVo2: profile.goalVo2,
      daysPerWeek: profile.daysPerWeek,
      equipment: profile.equipment,
      preferModalityId: profile.preferredModality,
      hrMax: profile.hrMax,
      hrRest: profile.hrRest,
      vt1Hr: vt.vt1Hr,
      vt2Hr: vt.vt2Hr,
    });

    const plan = await storage.createCardioPlan({
      userId,
      profileId: profile.id,
      plan: result.program,
      meta: result.meta,
      isActive: true,
    });

    res.json(plan);
  });

  app.get("/api/cardio/plan", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const plan = await storage.getActiveCardioPlan(userId);
    res.json(plan || null);
  });

  app.get("/api/cardio/zones", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const profile = await storage.getCardioProfile(userId);
    // Task #344 — pull the most recent measured VO2 max test (if any) and
    // pass its VT1/VT2 HRs into buildZones so the cardio engine prescribes
    // off ventilatory thresholds when available, falling back to %HRmax
    // bands when not.
    const vt = await getLatestMeasuredVtThresholds(userId);
    if (!profile) return res.json(buildZones({ hrMax: null, hrRest: null, vt1Hr: vt.vt1Hr, vt2Hr: vt.vt2Hr }));
    res.json(buildZones({
      hrMax: profile.hrMax,
      hrRest: profile.hrRest,
      vt1Hr: vt.vt1Hr,
      vt2Hr: vt.vt2Hr,
    }));
  });

  // Task #344 — Recency window for measured RMR. RMR drifts as body
  // composition / metabolic state change, so an indirect-calorimetry test
  // older than this window should not silently override the
  // Mifflin-St Jeor estimate. The athlete is still free to re-upload to
  // refresh — we just stop trusting stale lab values for engine math.
  // Constant centralized in shared/schema.ts to avoid drift.
  function effectiveMeasuredRmr(p: { measuredRmrKcal?: number | null; measuredRmrDate?: string | null } | null | undefined): number | null {
    if (!p?.measuredRmrKcal) return null;
    if (!p.measuredRmrDate) return null;
    const d = new Date(p.measuredRmrDate);
    if (Number.isNaN(d.getTime())) return null;
    const ageDays = (Date.now() - d.getTime()) / 86_400_000;
    if (ageDays > MEASURED_RMR_FRESHNESS_DAYS) return null;
    return p.measuredRmrKcal;
  }

  // Task #344 — Pull the latest measured VO2 max row's VT1/VT2 HRs.
  // We prefer the most recently recorded `source = "measured"` entry; if
  // none exists, returns nulls and the cardio engine falls back to %HRmax.
  async function getLatestMeasuredVtThresholds(userId: string): Promise<{ vt1Hr: number | null; vt2Hr: number | null }> {
    try {
      const all = await storage.getVo2TestResults(userId);
      const measured = all.filter((r) => r.source === "measured" && (r.vt1Hr || r.vt2Hr));
      if (measured.length === 0) return { vt1Hr: null, vt2Hr: null };
      // getVo2TestResults already returns newest-first.
      const latest = measured[0];
      return { vt1Hr: latest.vt1Hr ?? null, vt2Hr: latest.vt2Hr ?? null };
    } catch {
      return { vt1Hr: null, vt2Hr: null };
    }
  }

  // Task #271 — ACSM-derived treadmill / leg-ergometer prescription.
  // Athlete or coach posts a target intensity; we return the matching
  // speed + grade (or watts), HR cap when HTN/T2D flags are set, and the
  // estimated kcal expenditure for the prescribed duration.
  const prescribeBodySchema = z.object({
    targetVo2Pct: z.number().min(0.4).max(1.0),
    durationMinutes: z.number().int().min(5).max(180),
    modalityId: z.enum(["treadmill", "walkingPad", "outdoorWalkRun", "bike", "assaultBike"]).optional(),
    preferGradePct: z.number().min(0).max(15).nullable().optional(),
    // Coach can run a what-if for any client by passing clientUserId.
    // The route enforces the coach↔client relationship via authorizeCoachForClient.
    clientUserId: z.string().optional(),
  });
  app.post("/api/cardio/prescribe", isAuthenticated, async (req, res) => {
    const parsed = prescribeBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const callerId = getUserId(req);
    let targetUserId = callerId;
    if (parsed.data.clientUserId && parsed.data.clientUserId !== callerId) {
      const rel = await storage.getCoachClient(callerId, parsed.data.clientUserId);
      if (!rel) return res.status(403).json({ message: "Not your client" });
      targetUserId = parsed.data.clientUserId;
    }

    const cardio = await storage.getCardioProfile(targetUserId);
    const userProfile = await storage.getUserProfile(targetUserId);
    const currentVo2 = cardio?.currentVo2 ?? null;
    if (!currentVo2) {
      return res.status(400).json({
        message: "No VO2max on file — run a fitness test first to enable speed/grade prescription.",
      });
    }

    // Narrow the free-form `preferredModality` text column to the engine's
    // typed union so we can pass it without weakening type-safety.
    type SupportedModalityId = "treadmill" | "walkingPad" | "outdoorWalkRun" | "bike" | "assaultBike";
    const SUPPORTED_MODALITIES: readonly SupportedModalityId[] = [
      "treadmill", "walkingPad", "outdoorWalkRun", "bike", "assaultBike",
    ];
    const isSupportedModality = (v: string | null | undefined): v is SupportedModalityId =>
      !!v && (SUPPORTED_MODALITIES as readonly string[]).includes(v);
    const preferred = cardio?.preferredModality ?? null;
    const modalityId: SupportedModalityId = parsed.data.modalityId
      ?? (isSupportedModality(preferred) ? preferred : "treadmill");

    const result = prescribeCardio({
      modalityId,
      targetVo2Pct: parsed.data.targetVo2Pct,
      durationMinutes: parsed.data.durationMinutes,
      currentVo2,
      weightLb: cardio?.weightLb ?? userProfile?.currentWeightLb ?? null,
      hrMax: cardio?.hrMax ?? null,
      hasHypertension: !!userProfile?.hasHypertension,
      hasType2Diabetes: !!userProfile?.hasType2Diabetes,
      preferGradePct: parsed.data.preferGradePct ?? null,
      // Task #415 — pathway hint enables Z2 floor for healthspan athletes.
      pathway: userProfile?.pathway ?? null,
    });

    res.json(result);
  });

  // Returns the per-client weekly aerobic-minute breakdown for the active
  // cardio plan: total minutes vs MICT 150–300 window, plus a diabetic-gap
  // flag for any week prescribing fewer than 4 cardio sessions for a T2D
  // client. Powers the coach schedule's MICT panel.
  app.get("/api/coach/aerobic-overview", isAuthenticated, async (req, res) => {
    const coachUserId = getUserId(req);
    const meProfile = await storage.getUserProfile(coachUserId);
    if (meProfile?.role !== "coach") {
      return res.status(403).json({ message: "Coach only" });
    }
    const clients = await storage.getCoachClients(coachUserId);
    const out = await Promise.all(clients.map(async (c) => {
      const [profile, cardio, plan, clientUser] = await Promise.all([
        storage.getUserProfile(c.clientUserId),
        storage.getCardioProfile(c.clientUserId),
        storage.getActiveCardioPlan(c.clientUserId),
        authStorage.getUser(c.clientUserId),
      ]);
      const hasType2Diabetes = !!profile?.hasType2Diabetes;
      const hasHypertension = !!profile?.hasHypertension;
      const guard = safetyGuardrails({
        hasHypertension, hasType2Diabetes,
        hrMax: cardio?.hrMax ?? null,
        currentVo2: cardio?.currentVo2 ?? null,
      });
      // The engine returns `status: "below"|"in_range"|"above"`; map to
      // explicit `meetsFloor` / `exceedsCeiling` booleans here so the
      // coach UI can render against a stable, self-documenting contract.
      const rawWeeks = plan ? summarizeWeeklyAerobic({ plan: plan.plan, hasType2Diabetes }) : [];
      const weeks = rawWeeks.map(w => ({
        ...w,
        meetsFloor: w.status !== "below",
        exceedsCeiling: w.status === "above",
      }));
      const currentWeek = weeks[0] ?? null;
      const displayName = profile?.name
        || (clientUser?.firstName ? `${clientUser.firstName} ${clientUser.lastName || ""}`.trim() : null)
        || "Client";
      return {
        clientUserId: c.clientUserId,
        displayName,
        hasHypertension,
        hasType2Diabetes,
        hrCapBpm: guard.hrCapBpm,
        currentWeek,
        weeks,
        hasActivePlan: !!plan,
      };
    }));
    res.json({
      mictFloor: MICT_MIN_PER_WEEK_FLOOR,
      mictCeil: MICT_MIN_PER_WEEK_CEIL,
      clients: out,
    });
  });

  app.get("/api/creatine/logs", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const logs = await storage.getCreatineLogs(userId);
    res.json(logs);
  });

  app.post("/api/creatine/log", isAuthenticated, async (req, res) => {
    const parsed = insertCreatineLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid creatine log data", errors: parsed.error.errors });
    const userId = getUserId(req);
    const log = await storage.upsertCreatineLog({ ...parsed.data, userId });
    res.json(log);
  });

  app.delete("/api/creatine/logs/:id", isAuthenticated, async (req, res) => {
    // Ownership-scoped delete: storage.deleteCreatineLog verifies the row
    // belongs to the calling user and returns false for missing/foreign
    // rows. Without this scoping a guessed id could let any authenticated
    // user delete another athlete's creatine logs (and skew their phase
    // classification).
    const userId = getUserId(req);
    const id = Number(String(req.params.id));
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "Invalid id" });
    const deleted = await storage.deleteCreatineLog(id, userId);
    if (!deleted) return res.status(404).json({ message: "Creatine log not found" });
    res.json({ success: true });
  });

  app.get("/api/creatine/saturation", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const logs = await storage.getCreatineLogs(userId);
    const dailyDoses = buildDailyDosesFromLogs(logs, 90);
    const simulation = simulateCreatineSaturation(dailyDoses);
    const current = simulation[simulation.length - 1] || { muscle: 0, brain: 0, doseG: 0, date: "", day: 0 };
    const status = getCreatineStatus(current.muscle);
    res.json({
      current,
      status,
      history: simulation.slice(-30),
      totalDays: logs.length,
    });
  });

  // Task #275 — Hypertrophy pathway: live creatine phase classification.
  // When a persisted protocol exists (creatine_protocols row), it drives
  // phase + recommended dose; logs reduce to adherence input. When no
  // protocol is set, the classifier falls back to the log-derived
  // heuristic so prospective athletes still get a useful recommendation.
  app.get("/api/creatine/phase", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const [logs, protocol] = await Promise.all([
      storage.getCreatineLogs(userId),
      storage.getCreatineProtocol(userId),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const phase = classifyCreatinePhase(
      logs.map((l) => ({ logDate: l.logDate, doseG: Number(l.doseG) || 0 })),
      today,
      protocol
        ? {
            startDate: protocol.startDate,
            loadingDays: protocol.loadingDays,
            loadingDoseG: Number(protocol.loadingDoseG),
            maintenanceDoseG: Number(protocol.maintenanceDoseG),
          }
        : null,
    );
    res.json({ ...phase, protocol: protocol ?? null });
  });

  // GET own creatine protocol (or null if none persisted).
  app.get("/api/creatine/protocol", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const protocol = await storage.getCreatineProtocol(userId);
    res.json(protocol ?? null);
  });

  // POST: athlete starts (or updates) their own creatine protocol. Coach
  // overrides go through the coach-scoped endpoint below; this route only
  // ever writes the caller's own row.
  app.post("/api/creatine/protocol", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const parsed = insertCreatineProtocolSchema.safeParse({
      userId,
      startDate: req.body?.startDate || new Date().toISOString().slice(0, 10),
      loadingDays: req.body?.loadingDays ?? 7,
      loadingDoseG: req.body?.loadingDoseG ?? 20,
      maintenanceDoseG: req.body?.maintenanceDoseG ?? 5,
    });
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues.map((i) => i.message).join("; ") });
    }
    // Force userId back to the caller — Zod's parsed payload took it from
    // the body, but the caller can't write a protocol for someone else.
    const protocol = await storage.upsertCreatineProtocol({ ...parsed.data, userId });
    res.json(protocol);
  });

  app.post("/api/creatine/loading-plan", isAuthenticated, async (req, res) => {
    const schema = z.object({
      loadingDays: z.number().int().min(1).max(14).optional(),
      loadingDoseG: z.number().min(1).max(40).optional(),
      maintenanceDays: z.number().int().min(1).max(90).optional(),
      maintenanceDoseG: z.number().min(1).max(20).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid plan options" });

    const plan = makeLoadingPlan({
      ...parsed.data,
      startDate: new Date().toISOString().split("T")[0],
    });
    const simulation = simulateCreatineSaturation(plan);
    res.json({ plan, simulation });
  });

  app.get("/api/profile", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const profile = await storage.getUserProfile(userId);
    res.json(profile || null);
  });

  app.post("/api/profile", isAuthenticated, async (req, res) => {
    // Constrain pathway at the API boundary so an arbitrary client can't
    // persist a free-form value into the text column.
    const parsed = insertUserProfileSchema
      // `aclProtocol` is a coach-managed clinical flag — athletes must
      // not be able to disable their own ACL return-to-sport gate by
      // posting a profile update. Same advisor-only contract applies to
      // the Task #269 rehab sub-pathway (`rehabPathway`) and DRA
      // tracker (`draPhase`, `draPhaseUpdatedAt`) — these are mutated
      // exclusively through the coach-only PATCH/POST routes guarded
      // by `authorizeCoachForClient`.
      .omit({
        role: true,
        aclProtocol: true,
        rehabPathway: true,
        draPhase: true,
        draPhaseUpdatedAt: true,
      })
      .extend({ pathway: z.enum(PATHWAY_KEYS as [PathwayKey, ...PathwayKey[]]).nullable().optional() })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    const existingProfile = await storage.getUserProfile(userId);
    // Task #278 — server-side guard for the wedding pathway. Evaluate
    // the *effective* pathway/date state after merging the request body
    // with the existing profile. Onboarding enforces this in the UI,
    // but a non-UI client could otherwise leave an existing
    // `pathway:"wedding"` row in place and PATCH `weddingEventDate:null`
    // without re-sending `pathway`, which would silently disable the
    // entire peaking calendar (the timeline endpoint and progression
    // modulators all self-gate on `weddingEventDate` being a valid
    // date). Reuse the helper's strict round-trip parser so impossible
    // dates like 2026-02-31 are rejected here too.
    const effectivePathway = parsed.data.pathway !== undefined
      ? parsed.data.pathway
      : existingProfile?.pathway ?? null;
    if (effectivePathway === "wedding") {
      const effectiveDate = parsed.data.weddingEventDate !== undefined
        ? parsed.data.weddingEventDate
        : existingProfile?.weddingEventDate ?? null;
      const { parseEventDate } = await import("@shared/wedding-prep");
      const dt = parseEventDate(effectiveDate);
      if (!dt) {
        return res.status(400).json({
          message: "Wedding pathway requires a valid event date (YYYY-MM-DD).",
        });
      }
    }
    // Protect Day-0 snapshot: only write starting* fields when they are not yet set.
    // This prevents re-running onboarding from overwriting the baseline measurements.
    // Destructure then conditionally re-include — avoids 'any' casts.
    const { startingWeightLb, startingBodyFatPercent, startingLeanMassLb, ...restData } = parsed.data;
    const snapshotProtected = {
      ...restData,
      ...(existingProfile?.startingWeightLb == null ? { startingWeightLb } : {}),
      ...(existingProfile?.startingBodyFatPercent == null ? { startingBodyFatPercent } : {}),
      ...(existingProfile?.startingLeanMassLb == null ? { startingLeanMassLb } : {}),
    };
    const profile = await storage.upsertUserProfile({ ...snapshotProtected, userId, role: existingProfile?.role || "athlete" });
    // Task #381 — fan-out cross-domain proposed updates whenever the
    // profile changed in a way that could move calorie / dosing math.
    try {
      const movedKeys = ["currentWeightLb", "heightInches", "age", "sex", "activityLevel", "goalType", "pathway", "fatLossDeficitKcal", "fatFreeMassLb"];
      const moved = movedKeys.some((k) => (parsed.data as any)[k] !== undefined && (parsed.data as any)[k] !== (existingProfile as any)?.[k]);
      if (moved) {
        const { generateProposalForTrigger } = await import("./proposal-generator");
        await generateProposalForTrigger({
          userId,
          trigger: { type: "profile_edited", ref: `profile:${userId}`, label: "Profile updated" },
        });
      }
    } catch (err) {
      console.error("[plan_proposals] generate after profile edit failed:", err);
    }
    res.json(profile);
  });

  // Task #356 — User-initiated pathway change.
  //
  // Distinct from POST /api/profile so the side-effects (re-evaluate active
  // program, invalidate nutrition timers, reset pathway-specific anchors,
  // write a sub_program_transitions audit row) only fire on a deliberate
  // pathway switch and never on an unrelated profile edit.
  //
  // Coach-managed clinical sub-fields (aclProtocol, rehabPathway, draPhase)
  // are NOT touched here — they remain protected via the same coach-only
  // contract enforced on POST /api/profile.
  //
  // Clinical pathways gate on a fresh intake assessment:
  //   • rehab        → requires a `rehab_intake` assessment (status=complete
  //                    OR cleared via /api/rehab-program/generate).
  //   • intrapartum
  //     postpartum   → require a `parq_plus` assessment with no
  //                    unacknowledged disqualifier.
  // When the gate fails the route returns 409 with code "INTAKE_REQUIRED"
  // and an `intakeRoute` the client navigates the user to. The user comes
  // back, re-submits, and the change commits.
  app.post("/api/profile/change-pathway", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const bodySchema = z.object({
        pathway: z.enum(PATHWAY_KEYS as [PathwayKey, ...PathwayKey[]]),
        weddingEventDate: z.string().min(1).optional().nullable(),
        postpartumStartDate: z.string().min(1).optional().nullable(),
        isBreastfeeding: z.boolean().optional().nullable(),
        dueDate: z.string().min(1).optional().nullable(),
        reason: z.string().max(500).optional(),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: parsed.error.message });
      }
      const { pathway: nextPathway } = parsed.data;
      const existingProfile = await storage.getUserProfile(userId);
      if (!existingProfile) {
        return res.status(404).json({ message: "Profile not found" });
      }
      const fromPathway = existingProfile.pathway as PathwayKey | null;
      if (fromPathway === nextPathway) {
        return res.status(400).json({ message: "Already on this pathway" });
      }

      // ── Pathway-specific anchor validation ────────────────────────────
      // Temporal semantics differ by pathway: wedding/intrapartum anchor on a
      // *future* event we're peaking toward; postpartum anchors on a *past*
      // delivery we're recovering from. Server-side enforcement is the source
      // of truth so a direct API call can't bypass the UI's date-picker hint.
      const { parseEventDate } = await import("@shared/wedding-prep");
      const todayMidnight = new Date();
      todayMidnight.setHours(0, 0, 0, 0);
      if (nextPathway === "wedding") {
        const dt = parseEventDate(parsed.data.weddingEventDate ?? null);
        if (!dt) {
          return res.status(400).json({
            message: "Wedding pathway requires a valid event date (YYYY-MM-DD).",
            code: "ANCHOR_REQUIRED",
            field: "weddingEventDate",
          });
        }
        if (dt.getTime() < todayMidnight.getTime()) {
          return res.status(400).json({
            message: "Wedding event date must be today or in the future.",
            code: "ANCHOR_INVALID",
            field: "weddingEventDate",
          });
        }
      }
      if (nextPathway === "intrapartum") {
        const dt = parseEventDate(parsed.data.dueDate ?? null);
        if (!dt) {
          return res.status(400).json({
            message: "Intrapartum pathway requires a valid estimated due date (YYYY-MM-DD).",
            code: "ANCHOR_REQUIRED",
            field: "dueDate",
          });
        }
        if (dt.getTime() < todayMidnight.getTime()) {
          return res.status(400).json({
            message: "Estimated due date must be today or in the future.",
            code: "ANCHOR_INVALID",
            field: "dueDate",
          });
        }
      }
      if (nextPathway === "postpartum") {
        const dt = parseEventDate(parsed.data.postpartumStartDate ?? null);
        if (!dt) {
          return res.status(400).json({
            message: "Postpartum pathway requires a valid delivery date (YYYY-MM-DD).",
            code: "ANCHOR_REQUIRED",
            field: "postpartumStartDate",
          });
        }
        if (dt.getTime() > todayMidnight.getTime()) {
          return res.status(400).json({
            message: "Delivery date can't be in the future.",
            code: "ANCHOR_INVALID",
            field: "postpartumStartDate",
          });
        }
      }

      // ── Clinical intake gate ─────────────────────────────────────────
      // Rehab → requires a rehab_intake row that the user produced via
      // /api/rehab-program/generate (which writes the assessment).
      // Intrapartum / postpartum → require a parq_plus row (any status that
      // isn't an unacknowledged disqualifier).
      if (nextPathway === "rehab") {
        const rehabIntake = await storage.getClinicalAssessment(userId, "rehab_intake");
        const cleared = rehabIntake && (rehabIntake.status === "complete"
          || rehabIntake.acknowledgedByCoach === true);
        if (!cleared) {
          return res.status(409).json({
            message: "Rehab pathway requires the clinical intake before it can be activated.",
            code: "INTAKE_REQUIRED",
            intakeRoute: "/rehab-intake",
            assessmentType: "rehab_intake",
          });
        }
      }
      if (nextPathway === "intrapartum" || nextPathway === "postpartum") {
        const parq = await storage.getClinicalAssessment(userId, "parq_plus");
        const blocked = parq?.hasDisqualifier === true && parq?.acknowledgedByCoach !== true;
        if (!parq || blocked) {
          return res.status(409).json({
            message: parq
              ? "PAR-Q+ flags must be cleared by your coach before this pathway can be activated."
              : "This pathway requires the PAR-Q+ medical readiness screen first.",
            code: "INTAKE_REQUIRED",
            intakeRoute: "/assessments?type=parq_plus",
            assessmentType: "parq_plus",
          });
        }
      }

      // ── Snapshot the active sub-program key BEFORE the reset so we can
      // record it as `from_key` in the audit row.
      const { userPrograms: userProgramsTbl, subProgramTransitions: transitionsTbl } =
        await import("@shared/schema");
      const [activeProgram] = await db
        .select()
        .from(userProgramsTbl)
        .where(and(eq(userProgramsTbl.userId, userId), eq(userProgramsTbl.isActive, true)))
        .limit(1);
      const previousSubProgramKey = activeProgram?.activeSubProgramKey ?? null;

      // ── Build the persisted profile patch ────────────────────────────
      // Reset every pathway-specific anchor unconditionally, then re-set
      // only the one matching the new pathway. Clear the recommended
      // program + Fat-Loss recalibration anchors so nutrition targets are
      // re-derived from the new pathway on the next /api/nutrition/targets
      // request. Clear the deload window so a stale forced-deload from the
      // old pathway doesn't bleed into the new one.
      const { id: _idIgnored, createdAt: _caIgnored, updatedAt: _uaIgnored, ...rest } =
        existingProfile as unknown as { id?: number; createdAt?: unknown; updatedAt?: unknown };
      const patch: Parameters<typeof storage.upsertUserProfile>[0] = {
        ...(rest as Parameters<typeof storage.upsertUserProfile>[0]),
        userId,
        pathway: nextPathway,
        weddingEventDate: nextPathway === "wedding"
          ? (parsed.data.weddingEventDate ?? null)
          : null,
        postpartumStartDate: nextPathway === "postpartum"
          ? (parsed.data.postpartumStartDate ?? null)
          : null,
        isBreastfeeding: nextPathway === "postpartum"
          ? (parsed.data.isBreastfeeding ?? existingProfile.isBreastfeeding ?? null)
          : null,
        dueDate: nextPathway === "intrapartum"
          ? (parsed.data.dueDate ?? null)
          : null,
        recommendedProgramId: null,
        fatLossDeficitKcal: null,
        fatLossTargetWeightLb: null,
        fatLossTargetSetAt: null,
        forcedDeloadUntil: null,
      };
      await storage.upsertUserProfile(patch);

      // ── Reset the active sub-program so evaluateUser re-seeds it from
      // the new pathway's initial key. Clear the wedding peak-week / rehab
      // phase trigger metadata at the same time so the dashboard shows the
      // new graph's seed event rather than a stale trigger.
      if (activeProgram) {
        await db
          .update(userProgramsTbl)
          .set({
            activeSubProgramKey: null,
            subProgramStartedAt: null,
            subProgramTrigger: null,
          })
          .where(eq(userProgramsTbl.id, activeProgram.id));
      }

      // ── Audit row: record the user-initiated change BEFORE the engine
      // re-evaluates so the coach feed shows the user's intent first, then
      // the engine's seed row second. to_key is the new graph's initial
      // key so the audit row points at where the user is *now* heading.
      const { getPathwayGraph } = await import("./state-machine/registry");
      const newGraph = getPathwayGraph(nextPathway);
      await db.insert(transitionsTbl).values({
        userId,
        userProgramId: activeProgram?.id ?? null,
        fromKey: previousSubProgramKey,
        toKey: newGraph.initialKey,
        trigger: "user_pathway_change",
        reason: parsed.data.reason ?? "user-initiated pathway change",
        applied: true,
      });

      // ── Re-evaluate so the engine seeds the new pathway's initial sub-
      // program (writes its own seed row + updates user_programs). Best-
      // effort — the audit row above is the source of truth for the
      // pathway change itself, so an engine error doesn't undo the switch.
      try {
        const { evaluateUser } = await import("./state-machine/engine");
        await evaluateUser(userId);
      } catch (engineErr: unknown) {
        console.warn(
          "[change-pathway] state-machine evaluate failed:",
          (engineErr as Error)?.message,
        );
      }

      const updated = await storage.getUserProfile(userId);
      res.json({
        profile: updated,
        fromPathway,
        toPathway: nextPathway,
      });
    } catch (e: any) {
      console.error("[change-pathway] failed:", e);
      res.status(500).json({ message: e?.message || "Failed to change pathway" });
    }
  });

  app.post("/api/profile/calculate-macros", isAuthenticated, async (req, res) => {
    const schema = z.object({
      sex: z.enum(["male", "female"]),
      age: z.number().int().min(10).max(100),
      heightInches: z.number().min(36).max(96),
      currentWeightLb: z.number().min(50).max(500),
      bodyFatPercent: z.number().min(3).max(60).optional(),
      activityLevel: z.enum(["sedentary", "lightly_active", "moderately_active", "very_active", "extremely_active"]),
      goalType: z.enum(["lose_fat", "gain_muscle", "recomp", "maintain"]),
      targetWeightLb: z.number().min(50).max(500).optional(),
      aggressiveness: z.number().int().min(1).max(5).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

    const { sex, age, heightInches, currentWeightLb, activityLevel, goalType, bodyFatPercent, aggressiveness } = parsed.data;
    const weightKg = currentWeightLb * 0.453592;
    const heightCm = heightInches * 2.54;

    // Task #344 — When the athlete has a measured RMR on file (from an
    // uploaded indirect-calorimetry lab), use it instead of Mifflin-St Jeor.
    const macrosUserId = getUserId(req);
    const macrosUserProfile = await storage.getUserProfile(macrosUserId);
    const measuredRmrKcal = effectiveMeasuredRmr((macrosUserProfile ?? null) as any);

    const tdeeResult = calculateTDEE({
      weightKg,
      heightCm,
      age,
      sex: sex as "male" | "female",
      activityLevel: activityLevel as "sedentary" | "lightly_active" | "moderately_active" | "very_active" | "extremely_active",
      sessionDurationMin: 60,
      measuredRmrKcal,
    });
    const bmr = tdeeResult.bmr;
    const tdee = tdeeResult.tdee;
    const trainingDayTDEE = tdeeResult.trainingDayTDEE;
    const restDayTDEE = tdeeResult.restDayTDEE;

    // Aggressiveness 1-5 maps to caloric offsets.
    // Task #274 — Fat Loss now lives in the 500–1000 kcal/day band per spec.
    // Aggressiveness 1→500, 2→625, 3→750, 4→875, 5→1000 (linear). The
    // engine helper applies the 1200 kcal/day floor so under-light athletes
    // get a smaller *applied* deficit than requested. The legacy
    // [-250, -1250] band has been retired here so 250/1250 selections
    // saved on older clients will be clamped into compliance the next time
    // they re-run macro calc.
    const muscleGainOffsets = [100, 200, 300, 400, 500];
    const level = Math.max(1, Math.min(5, aggressiveness ?? 3)) - 1; // 0-indexed
    const fatLossDeficits = [
      FAT_LOSS_DEFICIT_MIN_KCAL,
      Math.round((FAT_LOSS_DEFICIT_MIN_KCAL * 3 + FAT_LOSS_DEFICIT_MAX_KCAL) / 4),
      Math.round((FAT_LOSS_DEFICIT_MIN_KCAL + FAT_LOSS_DEFICIT_MAX_KCAL) / 2),
      Math.round((FAT_LOSS_DEFICIT_MIN_KCAL + FAT_LOSS_DEFICIT_MAX_KCAL * 3) / 4),
      FAT_LOSS_DEFICIT_MAX_KCAL,
    ];

    let calories: number;
    let proteinG: number;
    let carbsG: number;
    let fatG: number;
    let fatLossEngineResult: ReturnType<typeof computeFatLossTarget> | null = null;
    if (goalType === "lose_fat") {
      // Route Fat Loss through the engine so calories/macros come from the
      // single source of truth used by /api/nutrition/targets and the
      // every-2-weeks recalibrator. Guarantees the 500–1000 deficit band
      // and the 1200 kcal/day floor stay aligned across all entry points.
      fatLossEngineResult = computeFatLossTarget({
        weightLb: currentWeightLb,
        heightInches,
        age,
        sex: sex as "male" | "female",
        activityLevel: activityLevel as "sedentary" | "lightly_active" | "moderately_active" | "very_active" | "extremely_active",
        deficitKcal: fatLossDeficits[level],
        measuredRmrKcal,
      });
      calories = fatLossEngineResult.calories;
      proteinG = fatLossEngineResult.proteinG;
      carbsG = fatLossEngineResult.carbsG;
      fatG = fatLossEngineResult.fatG;
    } else {
      switch (goalType) {
        case "gain_muscle":
          calories = tdee + muscleGainOffsets[level];
          break;
        case "recomp":
        case "maintain":
        default:
          calories = tdee;
          break;
      }
      calories = Math.max(1200, Math.round(calories));
      const macros = macroPartitioning(calories, weightKg, goalType as MesocycleGoal);
      proteinG = macros.proteinG;
      fatG = macros.fatG;
      carbsG = macros.carbsG;
    }

    // Carb cycling: generate training vs rest day macro splits
    const defaultTrainingPattern = [true, true, true, true, false, false, false];
    const carbCycleDays = carbCyclingScheduler({ trainingDayPattern: defaultTrainingPattern, proteinG, carbsG, fatG });
    const trainingDayMacros = carbCycleDays.find(d => d.isTrainingDay);
    const restDayMacros = carbCycleDays.find(d => !d.isTrainingDay);

    const programs = await storage.getPrograms();
    let recommendedProgramId: number | null = null;

    if (programs.length > 0) {
      if (goalType === "gain_muscle") {
        const pb = programs.find(p => p.type === "powerbuilding" || p.name.toLowerCase().includes("powerbuilding"));
        recommendedProgramId = pb?.id || programs[0].id;
      } else if (goalType === "lose_fat") {
        // Task #274 — bias the Fat Loss weekly template toward resistance vs
        // cardio. Lean-mass retention in a calorie deficit is driven almost
        // entirely by resistance-training stimulus, so prefer programs with
        // an explicit resistance type (powerbuilding / upper-lower / PPL)
        // over generic high-frequency programs that may be cardio-heavy.
        const isResistanceProgram = (p: typeof programs[number]) => {
          const name = p.name.toLowerCase();
          const type = (p.type ?? "").toLowerCase();
          return (
            type === "powerbuilding" ||
            type === "hypertrophy" ||
            type === "strength" ||
            name.includes("powerbuilding") ||
            name.includes("upper/lower") ||
            name.includes("upper / lower") ||
            name.includes("push pull legs") ||
            name.includes("ppl")
          );
        };
        const isCardioHeavy = (p: typeof programs[number]) => {
          const name = p.name.toLowerCase();
          const type = (p.type ?? "").toLowerCase();
          return (
            type === "cardio" ||
            type === "conditioning" ||
            type === "hiit" ||
            type === "endurance" ||
            name.includes("cardio") ||
            name.includes("hiit") ||
            name.includes("conditioning")
          );
        };
        const resistance = programs.find(p => isResistanceProgram(p) && p.daysPerWeek >= 4)
          ?? programs.find(p => isResistanceProgram(p));
        const fallback = programs.find(p => p.daysPerWeek >= 4 && !isCardioHeavy(p))
          ?? programs.find(p => !isCardioHeavy(p));
        recommendedProgramId = resistance?.id ?? fallback?.id ?? programs[0].id;
      } else {
        const ul = programs.find(p => p.name.toLowerCase().includes("upper/lower") || p.daysPerWeek === 4);
        recommendedProgramId = ul?.id || programs[0].id;
      }
    }

    const leanMassLb = bodyFatPercent ? currentWeightLb * (1 - bodyFatPercent / 100) : null;

    // Adaptive calorie adjustment: detect plateau using stored weight history
    const userId = getUserId(req);
    const bodyEntries = await storage.getBodyCompositionEntries(userId);
    const weightEntriesForAdj = bodyEntries
      .filter(e => e.weight && e.weight > 0)
      .map(e => ({ date: new Date(e.recordedAt!).toISOString().slice(0, 10), weightLb: e.weight! }));
    const oldestEntry = bodyEntries.length > 0 ? new Date(bodyEntries[bodyEntries.length - 1].recordedAt!) : null;
    const weeksInDeficit = goalType === "lose_fat" && oldestEntry
      ? Math.floor((Date.now() - oldestEntry.getTime()) / (7 * 24 * 60 * 60 * 1000))
      : 0;
    const calorieAdjustment = adaptiveCalorieAdjuster({
      weightEntries: weightEntriesForAdj,
      currentCalories: calories,
      weeksInDeficit,
    });

    // Task #274 — persist Fat Loss tracking columns whenever a Fat Loss
    // athlete commits to a calorie target. The recalibration scheduler keys
    // off these fields (fatLossTargetSetAt + fatLossTargetWeightLb) so the
    // every-2-weeks recompute knows when the *current* target was anchored
    // and which body weight it was anchored against. Skipped silently for
    // non-Fat-Loss goals so the legacy gain_muscle / recomp / maintain
    // pipelines are not affected.
    if (goalType === "lose_fat") {
      try {
        const deficitMagnitude = fatLossEngineResult?.requestedDeficitKcal ?? fatLossDeficits[level];
        await db.update(userProfiles)
          .set({
            fatLossDeficitKcal: deficitMagnitude,
            fatLossTargetWeightLb: currentWeightLb,
            fatLossTargetSetAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(userProfiles.userId, userId));
      } catch (err) {
        console.error("[fat-loss] failed to persist tracking columns:", err);
      }
    }

    // Macro percentages — recompute from final calories/macros so the fat-loss
    // engine path and the legacy macroPartitioning path return the same shape.
    const proteinPct = calories > 0 ? Math.round(((proteinG * 4) / calories) * 100) : 0;
    const fatPct = calories > 0 ? Math.round(((fatG * 9) / calories) * 100) : 0;
    const carbsPct = calories > 0 ? Math.round(((carbsG * 4) / calories) * 100) : 0;

    res.json({
      bmr,
      tdee,
      trainingDayTDEE,
      restDayTDEE,
      calories,
      proteinG,
      carbsG,
      fatG,
      proteinPct,
      fatPct,
      carbsPct,
      recommendedProgramId,
      leanMassLb: leanMassLb ? Math.round(leanMassLb * 10) / 10 : null,
      trainingDayMacros: trainingDayMacros ?? null,
      restDayMacros: restDayMacros ?? null,
      calorieAdjustment,
      // Task #274 — surface engine details for Fat Loss so the client can show
      // "applied vs requested deficit" UX without a second round-trip.
      fatLoss: fatLossEngineResult
        ? {
            deficitKcal: fatLossEngineResult.requestedDeficitKcal,
            appliedDeficitKcal: fatLossEngineResult.appliedDeficitKcal,
            projectedWeeklyChangeLb: fatLossEngineResult.projectedWeeklyChangeLb,
            withinRecommendedBand: fatLossEngineResult.withinRecommendedBand,
          }
        : null,
    });
  });

  app.get("/api/progress-photos", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const photos = await storage.getProgressPhotos(userId);
    res.json(photos);
  });

  app.get("/api/progress-photos/:id", isAuthenticated, async (req, res) => {
    const photo = await storage.getProgressPhoto(Number(String(req.params.id)));
    if (!photo) return res.status(404).json({ message: "Photo not found" });
    res.json(photo);
  });

  app.post("/api/progress-photos", isAuthenticated, async (req, res) => {
    try {
      const data = insertProgressPhotoSchema.parse(req.body);
      const maxSizeBytes = 5 * 1024 * 1024;
      const base64Header = "data:image/";
      if (!data.photoData.startsWith(base64Header)) {
        return res.status(400).json({ message: "Invalid image format. Must be a data URL." });
      }
      const base64Part = data.photoData.split(",")[1] || "";
      const estimatedSize = Math.ceil(base64Part.length * 0.75);
      if (estimatedSize > maxSizeBytes) {
        return res.status(400).json({ message: "Image too large. Maximum 5MB allowed." });
      }
      const userId = getUserId(req);
      const photo = await storage.createProgressPhoto({ ...data, userId });
      res.json(photo);
    } catch (e: any) {
      res.status(400).json({ message: e.message });
    }
  });

  app.delete("/api/progress-photos/:id", isAuthenticated, async (req, res) => {
    await storage.deleteProgressPhoto(Number(String(req.params.id)));
    res.json({ ok: true });
  });

  app.post("/api/progress-photos/:id/analyze", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const photoId = Number(String(req.params.id));
      const photo = await storage.getProgressPhoto(photoId);
      if (!photo) return res.status(404).json({ message: "Photo not found" });

      const allPhotos = await storage.getProgressPhotos(userId);
      const olderPhotos = allPhotos
        .filter(p => p.id !== photoId && p.poseType === photo.poseType && new Date(p.recordedAt!) < new Date(photo.recordedAt!))
        .sort((a, b) => new Date(b.recordedAt!).getTime() - new Date(a.recordedAt!).getTime());
      const previousPhoto = olderPhotos.length > 0 ? olderPhotos[0] : null;

      const messages: any[] = [];
      const imageContent: any[] = [];

      imageContent.push({
        type: "image_url" as const,
        image_url: { url: photo.photoData, detail: "high" as const },
      });

      if (previousPhoto) {
        imageContent.push({
          type: "image_url" as const,
          image_url: { url: previousPhoto.photoData, detail: "high" as const },
        });
      }

      imageContent.push({
        type: "text" as const,
        content: previousPhoto
          ? `Compare these two progress photos (first is newer, second is older). Both are "${photo.poseType}" pose. Analyze visible changes in muscle development and body composition. Respond in JSON with: { "summary": "2-3 sentence overall assessment", "regionHighlights": { "shoulders": { "change": "improved|maintained|declined", "detail": "brief note" }, "chest": {...}, "arms": {...}, "core": {...}, "back": {...}, "legs": {...} }, "overallScore": 1-10, "motivationalNote": "brief encouragement" }`
          : `Analyze this progress photo ("${photo.poseType}" pose) as a baseline. Assess visible muscle development and body composition. Respond in JSON with: { "summary": "2-3 sentence assessment", "regionHighlights": { "shoulders": { "change": "baseline", "detail": "brief note" }, "chest": {...}, "arms": {...}, "core": {...}, "back": {...}, "legs": {...} }, "overallScore": 1-10, "motivationalNote": "brief encouragement" }`,
      });

      messages.push({ role: "user", content: imageContent });

      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { role: "system", content: "You are a fitness body composition analyst. Respond only with valid JSON. Be encouraging but honest about visible changes." },
          ...messages,
        ],
        max_tokens: 1000,
        response_format: { type: "json_object" },
      });

      const analysisText = completion.choices[0]?.message?.content || "{}";
      let analysis;
      try {
        analysis = JSON.parse(analysisText);
      } catch {
        analysis = { summary: analysisText, regionHighlights: {}, overallScore: 5 };
      }

      const updated = await storage.updateProgressPhoto(photoId, {
        aiAnalysis: analysis.summary || analysisText,
        aiRegionHighlights: analysis.regionHighlights || {},
      });

      res.json({ photo: updated, analysis });
    } catch (e: any) {
      console.error("AI analysis error:", e);
      res.status(500).json({ message: "Failed to analyze photo" });
    }
  });

  app.get("/api/recomp-snapshots", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const snapshots = await storage.getRecompSnapshots(userId);
    res.json(snapshots);
  });

  app.post("/api/recomp-snapshots", isAuthenticated, async (req, res) => {
    try {
      const data = insertRecompSnapshotSchema.parse(req.body);
      const userId = getUserId(req);
      const snapshot = await storage.createRecompSnapshot({ ...data, userId });
      res.json(snapshot);
    } catch (e: any) {
      res.status(400).json({ message: e.message });
    }
  });

  app.get("/api/recomp-stats", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const photos = await storage.getProgressPhotos(userId);
    const snapshots = await storage.getRecompSnapshots(userId);
    const workoutLogs = await storage.getAllWorkoutLogs(userId);
    const setLogsList = await Promise.all(
      workoutLogs.slice(0, 50).map(wl => storage.getSetLogs(wl.id))
    );

    const muscleXP: Record<string, number> = {
      shoulders: 0, chest: 0, arms: 0, core: 0, back: 0, legs: 0,
    };

    const muscleGroupMap: Record<string, string> = {
      "Chest": "chest", "Shoulders": "shoulders", "Triceps": "arms", "Biceps": "arms",
      "Back": "back", "Lats": "back", "Quads": "legs", "Hamstrings": "legs",
      "Glutes": "legs", "Calves": "legs", "Core": "core", "Abs": "core",
      "Traps": "back", "Forearms": "arms", "Full Body": "core",
    };

    const allExercises = await storage.getExercises();
    const exerciseMap = new Map(allExercises.map(e => [e.id, e]));

    for (const logs of setLogsList) {
      for (const set of logs) {
        if (set.completed && set.weight && set.reps) {
          const exercise = exerciseMap.get(set.exerciseId);
          if (exercise) {
            const region = muscleGroupMap[exercise.muscleGroup] || "core";
            muscleXP[region] += Math.round(set.weight * set.reps * 0.1);
          }
        }
      }
    }

    const totalXP = Object.values(muscleXP).reduce((a, b) => a + b, 0);
    const recompLevel = Math.floor(Math.sqrt(totalXP / 100)) + 1;

    const streakDays = workoutLogs.length > 0
      ? Math.min(workoutLogs.length, 30)
      : 0;
    const streakMultiplier = 1 + Math.min(streakDays * 0.02, 0.5);

    const achievements: Array<{ id: string; name: string; description: string; unlocked: boolean }> = [
      { id: "first_photo", name: "First Snapshot", description: "Upload your first progress photo", unlocked: photos.length >= 1 },
      { id: "five_photos", name: "Consistency King", description: "Upload 5 progress photos", unlocked: photos.length >= 5 },
      { id: "first_analysis", name: "AI Insight", description: "Get your first AI analysis", unlocked: photos.some(p => p.aiAnalysis !== null) },
      { id: "ten_workouts", name: "Iron Regular", description: "Complete 10 workouts", unlocked: workoutLogs.length >= 10 },
      { id: "fifty_workouts", name: "Beast Mode", description: "Complete 50 workouts", unlocked: workoutLogs.length >= 50 },
      { id: "level_5", name: "Rising Star", description: "Reach Recomp Level 5", unlocked: recompLevel >= 5 },
      { id: "level_10", name: "Transformation", description: "Reach Recomp Level 10", unlocked: recompLevel >= 10 },
      { id: "chest_1000", name: "Chest Champion", description: "Earn 1000 Chest XP", unlocked: muscleXP.chest >= 1000 },
      { id: "back_1000", name: "Back Builder", description: "Earn 1000 Back XP", unlocked: muscleXP.back >= 1000 },
      { id: "legs_1000", name: "Leg Legend", description: "Earn 1000 Leg XP", unlocked: muscleXP.legs >= 1000 },
    ];

    res.json({
      muscleXP,
      totalXP,
      recompLevel,
      streakDays,
      streakMultiplier: Math.round(streakMultiplier * 100) / 100,
      achievements,
      photoCount: photos.length,
      workoutCount: workoutLogs.length,
      latestSnapshot: snapshots[0] || null,
    });
  });

  const aiProgramQuizSchema = z.object({
    experienceLevel: z.enum(["beginner", "intermediate", "advanced"]),
    primaryGoal: z.enum(["strength", "hypertrophy", "recomp", "fat_loss", "general_fitness"]),
    daysPerWeek: z.number().int().min(2).max(6),
    sessionLengthMin: z.number().int().min(20).max(120),
    equipment: z.array(z.string()).min(1),
    includeCardio: z.boolean(),
    cardioGoal: z.enum(["vo2max", "endurance", "general", "none"]).optional(),
    cardioDaysPerWeek: z.number().int().min(0).max(5).optional(),
    currentLifts: z.object({
      benchPress: z.number().optional(),
      squat: z.number().optional(),
      deadlift: z.number().optional(),
      ohp: z.number().optional(),
    }).optional(),
    currentVo2max: z.number().optional(),
    weakPoints: z.array(z.string()).optional(),
    injuries: z.string().optional(),
  });

  app.post("/api/ai-program/generate", isAuthenticated, async (req, res) => {
    try {
      const quiz = aiProgramQuizSchema.parse(req.body);

      // Pull the athlete's selected pathway so the AI plan respects clinical
      // guardrails (red flags, contraindications, default goal type).
      const userId = getUserId(req);
      const profileForAi = await storage.getUserProfile(userId);
      const pathwayKey = profileForAi?.pathway as PathwayKey | null | undefined;
      const pathwayDef = pathwayKey ? PATHWAYS[pathwayKey] : null;

      // PAR-Q+ medical-clearance gate. If the athlete has a flagged disqualifier
      // and no coach has acknowledged it, block plan generation.
      const parq = await storage.getClinicalAssessment(userId, "parq_plus");
      if (parq?.hasDisqualifier && !parq.acknowledgedByCoach) {
        return res.status(403).json({
          message: "Medical clearance required",
          code: "PARQ_GATE",
          detail: "Your PAR-Q+ flagged a contraindication. A coach must acknowledge clearance before a program can be generated. Please consult your physician.",
        });
      }

      // Pull all assessments to inject as a structured summary for the AI prompt.
      const assessments = await storage.getClinicalAssessments(userId);
      const assessmentContraindications = Array.from(new Set(
        assessments.flatMap((a) => a.contraindications || [])
      ));
      const assessmentBlock = assessments.length
        ? `

CLINICAL ASSESSMENT SUMMARY (athlete-reported, not a substitute for medical exam):
${assessments.map((a) => {
  const label = ({
    nasm_opt: "NASM OPT Postural",
    fms: "Functional Movement Screen",
    parq_plus: "PAR-Q+",
    y_balance: "Y-Balance Test",
    rom: "Range of Motion",
    adaptive: "Disability/Adaptive Profile",
  } as Record<string, string>)[a.assessmentType] || a.assessmentType;
  const rj = (a.resultJson ?? {}) as { summary?: unknown };
  const summary = typeof rj.summary === "string" ? rj.summary : JSON.stringify(a.resultJson);
  return `- ${label}: ${summary}`;
}).join("\n")}
${assessmentContraindications.length ? `\nASSESSMENT CONTRAINDICATIONS (must avoid): ${assessmentContraindications.join(", ")}` : ""}
You MUST honor every assessment-based contraindication. In the program description, briefly cite which contraindications shaped exercise selection.`
        : "";

      const pathwayBlock = pathwayDef
        ? `

PATHWAY GUARDRAILS — ${pathwayDef.label.toUpperCase()}${pathwayDef.badge ? ` (${pathwayDef.badge})` : ""}:
${pathwayDef.description} Ideal for: ${pathwayDef.idealFor}
- Contraindications (avoid these movements/loading patterns): ${pathwayDef.contraindications.join(", ") || "none"}
- Hard red flags (regress / refer if present): ${pathwayDef.redFlags.join(", ") || "none"}
You MUST honor these guardrails: never program movements that could trigger any of the contraindications or red flags listed above. ${pathwayDef.clinical ? "This is a CLINICAL pathway — start conservative, prefer regressions, and progress only when symptoms are absent." : "Prefer regressions when in doubt."}`
        : "";

      // Task #415 — Healthspan programming bias. Inject the cardio/
      // resistance bias contract into the prompt so the AI builder
      // produces VO2-interval + Z2 weeks and prioritizes bone-loading
      // compounds while excluding the loaded-spinal-flexion list.
      let healthspanBiasBlock = "";
      if (pathwayKey === "healthspan") {
        const { getHealthspanProgrammingBias } = await import("./healthspan-service");
        const bias = getHealthspanProgrammingBias();
        healthspanBiasBlock = `

HEALTHSPAN PROGRAMMING BIAS (mandatory for longevity pathway):
- Cardio week MUST include exactly ${bias.cardioWeek.zone2SessionsPerWeek}× Zone-2 sessions @ ${bias.cardioWeek.zone2MinutesPerSession} min minimum each, plus ${bias.cardioWeek.vo2IntervalsPerWeek}× VO2 interval session using protocol: ${bias.cardioWeek.vo2IntervalProtocol}.
- Resistance program MUST include at least ${bias.resistanceBias.minHeavyLowerBodySessionsPerWeek}× heavy lower-body sessions per week prioritizing these bone-loading lifts: ${bias.resistanceBias.preferredLifts.join(", ")}.
- Resistance program MUST NEVER include any of: ${bias.resistanceBias.avoidLifts.join(", ")} (loaded spinal flexion is contraindicated for at-risk lumbar discs).
- Rationale: ${bias.cardioWeek.rationale} ${bias.resistanceBias.rationale}`;
      }

      const prompt = `You are an expert strength and conditioning coach. Based on the following client profile, create a complete training program.

CLIENT PROFILE:
- Experience: ${quiz.experienceLevel}
- Primary Goal: ${quiz.primaryGoal}
- Training Days/Week: ${quiz.daysPerWeek}
- Session Length: ${quiz.sessionLengthMin} minutes
- Equipment: ${quiz.equipment.join(", ")}
- Include Cardio: ${quiz.includeCardio}
${quiz.cardioGoal ? `- Cardio Goal: ${quiz.cardioGoal}` : ""}
${quiz.cardioDaysPerWeek ? `- Cardio Days/Week: ${quiz.cardioDaysPerWeek}` : ""}
${quiz.currentLifts ? `- Current Lifts (lbs): Bench ${quiz.currentLifts.benchPress || "unknown"}, Squat ${quiz.currentLifts.squat || "unknown"}, Deadlift ${quiz.currentLifts.deadlift || "unknown"}, OHP ${quiz.currentLifts.ohp || "unknown"}` : ""}
${quiz.currentVo2max ? `- Current VO2max: ${quiz.currentVo2max}` : ""}
${quiz.weakPoints?.length ? `- Weak Points: ${quiz.weakPoints.join(", ")}` : ""}
${quiz.injuries ? `- Injuries/Limitations: ${quiz.injuries}` : ""}${pathwayBlock}${healthspanBiasBlock}${assessmentBlock}

Generate a ${quiz.daysPerWeek}-day program for 8 weeks. For each training day, specify exercises with sets, reps, and RPE.

RESPOND IN THIS EXACT JSON FORMAT:
{
  "programName": "string - creative program name",
  "description": "string - 2-3 sentence program description",
  "totalWeeks": 8,
  "type": "${quiz.primaryGoal}",
  "workouts": [
    {
      "dayNumber": 1,
      "dayLabel": "string - e.g. Upper Body A",
      "exercises": [
        {
          "name": "string - exercise name",
          "muscleGroup": "string - one of: ${MUSCLE_GROUP_KEYS.map((k) => MUSCLE_GROUPS[k].displayName).join(", ")}",
          "equipment": "string - one of: Barbell, Dumbbell, Cable, Machine, Bodyweight, Band",
          "sets": 3,
          "reps": "8-10",
          "rpe": 7.5,
          "restTime": "90s",
          "notes": "optional technique cue"
        }
      ]
    }
  ],
  "cardioSessions": ${quiz.includeCardio ? `[
    {
      "dayLabel": "string",
      "type": "Z2|TEMPO|VO2",
      "modality": "string",
      "durationMin": 30,
      "notes": "string"
    }
  ]` : "[]"},
  "progressionNotes": "string - how to progress week to week"
}

Use evidence-based exercise selection. Include compound movements first, then isolation. RPE should be appropriate for the experience level. Only use exercises that match the available equipment.`;

      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { role: "system", content: "You are an expert strength coach and exercise scientist. Always respond with valid JSON only." },
          { role: "user", content: prompt },
        ],
        max_tokens: 4000,
        response_format: { type: "json_object" },
      });

      const resultText = completion.choices[0]?.message?.content || "{}";
      let program;
      try {
        program = JSON.parse(resultText);
      } catch {
        return res.status(500).json({ message: "AI returned invalid program data" });
      }

      res.json({ program, quiz });
    } catch (e: any) {
      if (e instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid quiz data", errors: e.errors });
      }
      console.error("AI program generation error:", e);
      res.status(500).json({ message: "Failed to generate program" });
    }
  });

  app.post("/api/ai-program/save", isAuthenticated, async (req, res) => {
    try {
      const { program } = req.body;
      if (!program || !program.programName || !Array.isArray(program.workouts) || program.workouts.length === 0) {
        return res.status(400).json({ message: "Invalid program data" });
      }
      for (const w of program.workouts) {
        if (!w.dayLabel || !Array.isArray(w.exercises)) {
          return res.status(400).json({ message: "Each workout day must have a label and exercises" });
        }
        for (const ex of w.exercises) {
          if (!ex.name) {
            return res.status(400).json({ message: "Each exercise must have a name" });
          }
        }
      }

      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);

      const createdProgram = await storage.createProgram({
        name: program.programName,
        description: program.description || "",
        daysPerWeek: program.workouts.length,
        totalWeeks: program.totalWeeks || 8,
        type: program.type || "custom",
        pathway: profile?.pathway || null,
      });

      for (const workout of program.workouts) {
        const createdWorkout = await storage.createProgramWorkout({
          programId: createdProgram.id,
          weekNumber: 1,
          dayNumber: workout.dayNumber,
          dayLabel: workout.dayLabel,
        });

        for (let i = 0; i < workout.exercises.length; i++) {
          const ex = workout.exercises[i];

          let exercise = await storage.getExerciseByName(ex.name);
          if (!exercise) {
            exercise = await storage.createExercise({
              name: ex.name,
              muscleGroup: ex.muscleGroup || "Full Body",
              equipment: ex.equipment || "Barbell",
              description: ex.notes || null,
              instructions: null,
              videoUrl: null,
              notes: null,
              alternatives: null,
            });
          }

          await storage.createProgramExercise({
            programWorkoutId: createdWorkout.id,
            exerciseId: exercise.id,
            orderIndex: i,
            sets: ex.sets || 3,
            reps: ex.reps || "8-10",
            rpe: ex.rpe || null,
            restTime: ex.restTime || null,
            notes: ex.notes || null,
          });
        }
      }

      res.json({ programId: createdProgram.id, program: createdProgram });
    } catch (e: any) {
      console.error("Save AI program error:", e);
      res.status(500).json({ message: "Failed to save program" });
    }
  });

  app.post("/api/programs/import", isAuthenticated, async (req, res) => {
    try {
      const body = req.body;
      if (!body || !body.name || !Array.isArray(body.workouts) || body.workouts.length === 0) {
        return res.status(400).json({ message: "Invalid program data. Must include name and workouts array." });
      }
      for (const w of body.workouts) {
        if (!w.dayLabel || !Array.isArray(w.exercises)) {
          return res.status(400).json({ message: "Each workout day must have a dayLabel and exercises array" });
        }
        for (const ex of w.exercises) {
          if (!ex.name) {
            return res.status(400).json({ message: "Each exercise must have a name" });
          }
        }
      }

      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);

      const createdProgram = await storage.createProgram({
        name: body.name,
        description: body.description || "",
        daysPerWeek: body.daysPerWeek || body.workouts.length,
        totalWeeks: body.totalWeeks || 8,
        type: body.type || "custom",
        pathway: profile?.pathway || null,
      });

      for (const workout of body.workouts) {
        const createdWorkout = await storage.createProgramWorkout({
          programId: createdProgram.id,
          weekNumber: 1,
          dayNumber: workout.dayNumber || 1,
          dayLabel: workout.dayLabel,
        });

        for (let i = 0; i < workout.exercises.length; i++) {
          const ex = workout.exercises[i];

          let exercise = await storage.getExerciseByName(ex.name);
          if (!exercise) {
            exercise = await storage.createExercise({
              name: ex.name,
              muscleGroup: ex.muscleGroup || "Full Body",
              equipment: ex.equipment || "Barbell",
              description: ex.notes || null,
              instructions: null,
              videoUrl: null,
              notes: null,
              alternatives: null,
            });
          }

          await storage.createProgramExercise({
            programWorkoutId: createdWorkout.id,
            exerciseId: exercise.id,
            orderIndex: i,
            sets: ex.sets || 3,
            reps: ex.reps || "8-10",
            rpe: ex.rpe || null,
            restTime: ex.restTime || null,
            notes: ex.notes || null,
          });
        }
      }

      res.json({ programId: createdProgram.id, program: createdProgram });
    } catch (e: any) {
      console.error("Import program error:", e);
      res.status(500).json({ message: "Failed to import program" });
    }
  });

  // --------------------------------------------------------------------------
  // Document import: PDF / DOCX / TXT → AI-extracted program JSON (preview only)
  // --------------------------------------------------------------------------
  {
    const multerMod = await import("multer");
    const multer = (multerMod as unknown as { default: typeof import("multer") }).default;
    const docUpload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    });

    app.post("/api/programs/import-document", isAuthenticated, docUpload.single("file"), async (req, res) => {
      try {
        const file = (req as any).file as Express.Multer.File | undefined;
        if (!file) return res.status(400).json({ message: "No file uploaded." });
        const { extractTextFromBuffer, extractProgramFromText } = await import("./program-document-extractor");
        const text = await extractTextFromBuffer(file.buffer, file.mimetype, file.originalname);
        const program = await extractProgramFromText(text);
        res.json({ program });
      } catch (e: any) {
        console.error("Document import error:", e);
        res.status(400).json({ message: e?.message || "Failed to extract program from document." });
      }
    });
  }

  // --------------------------------------------------------------------------
  // Rehab Pathway: clinically-validated intake → tailored program
  // --------------------------------------------------------------------------
  app.post("/api/rehab-program/review", isAuthenticated, async (req, res) => {
    try {
      const { REHAB_INTAKE_SCHEMA, reviewIntake } = await import("./rehab-program-service");
      const intake = REHAB_INTAKE_SCHEMA.parse(req.body);
      const review = reviewIntake(intake);
      res.json(review);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid intake", errors: e.errors });
      console.error("Rehab review error:", e);
      res.status(500).json({ message: e?.message || "Failed to review intake" });
    }
  });

  app.post("/api/rehab-program/generate", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { REHAB_INTAKE_SCHEMA, reviewIntake, generateRehabProgram } = await import("./rehab-program-service");
      const intake = REHAB_INTAKE_SCHEMA.parse(req.body);
      const review = reviewIntake(intake);

      // Persist intake regardless of gate outcome — referral state is part of the record.
      await storage.upsertClinicalAssessment({
        userId,
        assessmentType: "rehab_intake",
        resultJson: { intake, review } as any,
        contraindications: review.redFlagReasons,
        hasDisqualifier: review.redFlagReasons.length > 0 || review.parqFlags.length > 0,
        acknowledgedByCoach: false,
        status: review.cleared ? "complete" : "needs_clearance",
      });

      if (!review.cleared) {
        return res.status(403).json({
          message: review.gateMessage,
          code: "REHAB_GATE",
          review,
        });
      }

      const program = await generateRehabProgram(review);

      // Mark the user's pathway as rehab so downstream guardrails apply.
      try {
        const profile = await storage.getUserProfile(userId);
        if (profile && profile.pathway !== "rehab") {
          const { id: _omit, createdAt: _c, updatedAt: _u, ...rest } = profile as Record<string, unknown> as { id?: number; createdAt?: unknown; updatedAt?: unknown };
          await storage.upsertUserProfile({ ...rest, userId, pathway: "rehab" } as Parameters<typeof storage.upsertUserProfile>[0]);
        }
      } catch (e) {
        console.warn("Could not set rehab pathway on profile:", e);
      }

      res.json({ program, review });
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid intake", errors: e.errors });
      console.error("Rehab generate error:", e);
      res.status(500).json({ message: e?.message || "Failed to generate rehab program" });
    }
  });

  app.get("/api/nutrition-logs", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const date = req.query.date as string | undefined;
    if (date) {
      const logs = await storage.getNutritionLogsByDate(date, userId);
      return res.json(logs);
    }
    const logs = await storage.getAllNutritionLogs(userId);
    res.json(logs);
  });

  app.post("/api/nutrition-logs", isAuthenticated, async (req, res) => {
    const parsed = insertNutritionLogSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const userId = getUserId(req);
    const created = await storage.createNutritionLog({ ...parsed.data, userId });
    fireInboxGenerate(userId, "nutrition");
    res.json(created);
  });

  app.delete("/api/nutrition-logs/:id", isAuthenticated, async (req, res) => {
    await storage.deleteNutritionLog(Number(String(req.params.id)));
    res.json({ success: true });
  });

  // ─── Task #265: Energy Availability + extended nutrition targets ───
  // The EA snapshot computation lives in `energy-availability-service.ts`
  // so it can be reused by the coach-alert-engine without depending on
  // the request layer. Aliased locally so the existing call sites read the
  // same way they did before.
  const computeEnergyAvailability = computeEnergyAvailabilityForUser;

  app.get("/api/nutrition/energy-availability", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const result = await computeEnergyAvailability(userId);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to compute EA" });
    }
  });

  // Pathway-adjusted target context for downstream consumers (the
  // Dietitian system prompt). Uses the same primitive functions as
  // /api/nutrition/targets — recompTargets, postpartumNutrition,
  // computeFatLossTarget, computeEnergyAvailability — so the Dietitian
  // sees the *real* pathway-specific numbers (today's recomp training
  // vs rest day, postpartum kcal/protein add, fat-loss recalibration
  // result, low-EA caps) instead of just the persisted recommended*
  // columns. Side-effect-free: never recalibrates or emits
  // notifications. Best-effort — falls back to standard recommendations
  // on any single-pathway compute error.
  async function computeDietitianTargetContext(userId: string): Promise<{
    mode: string;
    calories: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
    dayType?: string;
    pathwayNotes: string[];
  }> {
    const profile = await storage.getUserProfile(userId);
    if (!profile) return { mode: "standard", calories: null, proteinG: null, carbsG: null, fatG: null, pathwayNotes: [] };

    const baseStandard = {
      calories: profile.recommendedCalories ?? null,
      proteinG: profile.recommendedProteinG ?? null,
      carbsG: profile.recommendedCarbsG ?? null,
      fatG: profile.recommendedFatG ?? null,
    };
    const haveBasics = !!(profile.currentWeightLb && profile.heightInches && profile.age && profile.sex);
    const ACTIVITY_LEVELS = ["sedentary", "lightly_active", "moderately_active", "very_active", "extremely_active"] as const;
    type ActivityLevel = typeof ACTIVITY_LEVELS[number];
    const rawActivity = profile.activityLevel ?? "";
    const activityLevel: ActivityLevel = (ACTIVITY_LEVELS as readonly string[]).includes(rawActivity)
      ? (rawActivity as ActivityLevel)
      : "moderately_active";
    const notes: string[] = [];
    const mode = (profile.nutritionMode as "standard" | "recomp" | "postpartum_lactating" | null) || "standard";

    // Recomp: today's training-day pick drives calories/carbs.
    if (mode === "recomp" && haveBasics) {
      try {
        const tdee = calculateTDEE({
          weightKg: profile.currentWeightLb! * 0.453592,
          heightCm: profile.heightInches! * 2.54,
          age: profile.age!,
          sex: profile.sex as "male" | "female",
          activityLevel,
          sessionDurationMin: 60,
          measuredRmrKcal: effectiveMeasuredRmr(profile as any),
        }).tdee;
        const trainingDayPattern: boolean[] = Array.isArray(profile.trainingDayPattern) && profile.trainingDayPattern.length === 7
          ? profile.trainingDayPattern as boolean[]
          : [true, true, true, true, false, true, false];
        const useLbmAnchor = !!profile.useLbmAnchorProtein && (profile.fatFreeMassLb ?? 0) > 0;
        const result = recompTargets({
          tdee,
          weightLb: profile.currentWeightLb!,
          trainingDayPattern,
          useLbmAnchor,
          fatFreeMassLb: profile.fatFreeMassLb ?? null,
        });
        const todayIdx = (new Date().getDay() + 6) % 7; // Mon-anchored
        const isTraining = trainingDayPattern[todayIdx] === true;
        const todayCarbs = isTraining ? result?.trainingDayCarbsG : result?.restDayCarbsG;
        const todayCalories = isTraining ? result?.trainingDayCalories : result?.restDayCalories;
        notes.push(`Recomp pathway · today is a ${isTraining ? "TRAINING" : "REST"} day. Anchor today's macros to the day-specific carbs.`);
        const todayFat = isTraining ? result?.trainingDayFatG : result?.restDayFatG;
        return {
          mode,
          calories: todayCalories ?? result?.baseCalories ?? baseStandard.calories,
          proteinG: result?.proteinG ?? baseStandard.proteinG,
          carbsG: todayCarbs ?? result?.carbsG ?? baseStandard.carbsG,
          fatG: todayFat ?? result?.fatG ?? baseStandard.fatG,
          dayType: isTraining ? "training" : "rest",
          pathwayNotes: notes,
        };
      } catch (err) {
        console.warn("[dietitian targets] recomp compute failed", err);
      }
    }

    // Postpartum/lactating: female physiology only; lactation-stage adds.
    if (mode === "postpartum_lactating" && haveBasics && profile.sex === "female") {
      try {
        const stage = (profile.lactationStage as LactationStage | null) || "exclusive";
        const monthsPp = monthsPostpartum(profile.postpartumStartDate ?? null);
        const result = postpartumNutrition({
          weightKg: profile.currentWeightLb! * 0.453592,
          heightCm: profile.heightInches! * 2.54,
          age: profile.age!,
          lactationStage: stage,
          monthsPostpartum: monthsPp,
          isBreastfeeding: profile.isBreastfeeding ?? null,
          baselineProteinG: profile.recommendedProteinG ?? null,
        });
        notes.push(`Postpartum/lactating pathway · stage=${stage}. Calories include the lactation kcal add; never recommend deficits.`);
        return {
          mode,
          calories: result?.calories ?? baseStandard.calories,
          proteinG: result?.proteinG ?? baseStandard.proteinG,
          carbsG: result?.carbsG ?? baseStandard.carbsG,
          fatG: result?.fatG ?? baseStandard.fatG,
          pathwayNotes: notes,
        };
      } catch (err) {
        console.warn("[dietitian targets] postpartum compute failed", err);
      }
    }

    // Fat Loss layer (applies to standard mode — same trigger as the
    // /api/nutrition/targets endpoint). Surfaces the recalibrated
    // deficit/projection so the Dietitian's plans match the in-app card.
    const isFatLoss = profile.pathway === "fatLoss" || profile.goalType === "lose_fat" || profile.goalSubType === "lose_fat";
    if (isFatLoss && haveBasics) {
      try {
        const fatLossResult = computeFatLossTarget({
          weightLb: profile.currentWeightLb!,
          heightInches: profile.heightInches!,
          age: profile.age!,
          sex: profile.sex as "male" | "female",
          activityLevel,
          deficitKcal: profile.fatLossDeficitKcal ?? 750,
          measuredRmrKcal: effectiveMeasuredRmr(profile as any),
        });
        notes.push(`Fat loss pathway · applied deficit ${fatLossResult.appliedDeficitKcal} kcal/day · projected ${fatLossResult.projectedWeeklyChangeLb.toFixed(1)} lb/week. Stay above the floor — do not recommend deeper deficits.`);
        return {
          mode: "standard",
          calories: fatLossResult.calories,
          proteinG: fatLossResult.proteinG,
          carbsG: fatLossResult.carbsG,
          fatG: fatLossResult.fatG,
          pathwayNotes: notes,
        };
      } catch (err) {
        console.warn("[dietitian targets] fat-loss compute failed", err);
      }
    }

    // Low-EA layer — always check, regardless of mode.
    try {
      const eaSnap = await computeEnergyAvailability(userId);
      if (eaSnap?.tier === "low_clinical") {
        notes.push(`LOW ENERGY AVAILABILITY (${eaSnap.ea ?? "?"} kcal/kg FFM). Prioritize +calories. ${eaSnap.recommendation}`);
      }
    } catch { /* EA layer is best-effort */ }

    return { mode, ...baseStandard, pathwayNotes: notes };
  }

  // Returns the full nutrition-target payload — branches on the user's
  // nutritionMode (standard | recomp | postpartum_lactating). Read-only;
  // does NOT overwrite the persisted recommended* columns set during
  // onboarding/goal-projection.
  app.get("/api/nutrition/targets", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      let profile = await storage.getUserProfile(userId);
      if (!profile) return res.json({ mode: "standard", configured: false });

      // Task #274 — opportunistic 14-day recalibration. Spec calls for
      // BMR/TDEE recompute "every 2-4 weeks" without requiring an explicit
      // trigger. The body-comp POST handler covers the common case, but if
      // an athlete logs weight via another surface (or recalibration was
      // missed for any reason), reading nutrition targets is the next
      // most-frequent visit and a natural catch-up point. The helper
      // gracefully no-ops when there's no fresh weight or the 14-day
      // window hasn't elapsed, and the notification is gated on an actual
      // calorie-target change so this never produces stray toasts.
      try {
        const recal = await storage.recalibrateFatLossTargetIfDue(userId);
        if (recal.recalibrated) {
          if (
            recal.newCalories &&
            recal.previousCalories &&
            recal.newCalories !== recal.previousCalories
          ) {
            await storage.createClientNotification({
              userId,
              type: "fat_loss_recalibration",
              message: `Updated for your new weight — calorie target adjusted from ${recal.previousCalories} to ${recal.newCalories} kcal/day.`,
              link: "/nutrition",
              payload: {
                previousCalories: recal.previousCalories,
                newCalories: recal.newCalories,
                previousWeightLb: recal.previousWeightLb ?? null,
                newWeightLb: recal.newWeightLb ?? null,
              },
            });
          }
          // Re-read so the response reflects the freshly persisted macros.
          profile = (await storage.getUserProfile(userId)) ?? profile;
        }
      } catch (recalErr) {
        // Don't fail the targets fetch if recalibration errors — log and
        // continue with the existing persisted values.
        console.error("[fat-loss] opportunistic recalibration failed", recalErr);
      }

      const mode = (profile.nutritionMode as "standard" | "recomp" | "postpartum_lactating" | null) || "standard";
      const trainingDayPattern: boolean[] = Array.isArray(profile.trainingDayPattern) && profile.trainingDayPattern.length === 7
        ? profile.trainingDayPattern as boolean[]
        : [true, true, true, true, false, true, false];

      // Need TDEE inputs from profile to recompute pathway-specific targets.
      const haveBasics = profile.currentWeightLb && profile.heightInches && profile.age && profile.sex;
      let tdee: number | null = null;
      if (haveBasics) {
        const ACTIVITY_LEVELS = [
          "sedentary",
          "lightly_active",
          "moderately_active",
          "very_active",
          "extremely_active",
        ] as const;
        type ActivityLevel = typeof ACTIVITY_LEVELS[number];
        const rawActivity = profile.activityLevel ?? "";
        const activityLevel: ActivityLevel = (ACTIVITY_LEVELS as readonly string[]).includes(rawActivity)
          ? (rawActivity as ActivityLevel)
          : "moderately_active";
        const tdeeResult = calculateTDEE({
          weightKg: profile.currentWeightLb! * 0.453592,
          heightCm: profile.heightInches! * 2.54,
          age: profile.age!,
          sex: profile.sex as "male" | "female",
          activityLevel,
          sessionDurationMin: 60,
          // Task #344 — prefer measured RMR over Mifflin-St Jeor when set
          // *and* the lab is recent (else fall back to estimated BMR).
          measuredRmrKcal: effectiveMeasuredRmr(profile as any),
        });
        tdee = tdeeResult.tdee;
      }

      const baseStandard = {
        calories: profile.recommendedCalories ?? null,
        proteinG: profile.recommendedProteinG ?? null,
        carbsG: profile.recommendedCarbsG ?? null,
        fatG: profile.recommendedFatG ?? null,
      };

      // Task #280 — Phase-aware cycle modulator. Computed ONCE here and then
      // layered onto whichever mode wins (standard / recomp / postpartum /
      // fatLoss). Read-only: never mutates persisted recommendedCarbsG.
      // Always computed against the *winning mode's* base carbs so the
      // delta is proportional to the actual prescription. Returns null
      // when tracking is off, phase is unknown, or sex is not female.
      let cycleAdjustment: {
        phase: "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown";
        carbsDeltaG: number;
        intensityBias: "increase" | "maintain" | "reduce";
        rationale: string;
      } | null = null;
      const cycleTrackingOn = !!profile.cycleTrackingOptIn && profile.sex === "female";
      let cyclePhaseForAdjustment: "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown" = "unknown";
      if (cycleTrackingOn) {
        try {
          const { computeCyclePhase } = await import("@shared/cycle-phase");
          const latestStart = await storage.getLatestMenstrualPeriodStart(userId);
          const phaseResult = computeCyclePhase({
            periodStartDate: latestStart?.periodStartDate ?? null,
            cycleLengthDays: latestStart?.cycleLengthDays ?? null,
          });
          cyclePhaseForAdjustment = phaseResult.phase;
        } catch (cycleErr) {
          console.error("[nutrition/targets] cycle phase lookup failed", cycleErr);
        }
      }
      // ESM-safe: this endpoint runs as an ES module (package.json
      // type=module), so a top-of-handler dynamic import is used instead
      // of `require`. Awaited once and reused by buildCycleAdjustment so
      // each call doesn't pay the resolution cost.
      const cyclePhaseModule = await import("@shared/cycle-phase");
      // Helper: returns the cycleAdjustment block for a given winning carb
      // base. Null when phase is unknown or no carb base is available.
      const buildCycleAdjustment = (winningCarbsG: number | null | undefined) => {
        if (!cycleTrackingOn) return null;
        if (cyclePhaseForAdjustment === "unknown") return null;
        if (!winningCarbsG || !Number.isFinite(Number(winningCarbsG))) return null;
        const carb = cyclePhaseModule.cycleCarbAdjustmentG(cyclePhaseForAdjustment, Number(winningCarbsG));
        let intensityBias: "increase" | "maintain" | "reduce" = "maintain";
        if (cyclePhaseForAdjustment === "follicular" || cyclePhaseForAdjustment === "ovulatory") intensityBias = "increase";
        else if (cyclePhaseForAdjustment === "luteal" || cyclePhaseForAdjustment === "menstrual") intensityBias = "reduce";
        return {
          phase: cyclePhaseForAdjustment,
          carbsDeltaG: carb.deltaG,
          intensityBias,
          rationale: carb.rationale || "Phase-aware modulator applied to today's macros.",
        };
      };

      // Apply the cycle carb delta to whichever mode-specific block is being
      // returned so the athlete actually *eats* the adjusted carbs — not
      // just sees a callout. Recomputes calories accordingly (carbs at
      // 4 kcal/g). Idempotent and non-mutating: we only adjust the
      // response-shaped object, never the persisted profile columns.
      //
      // Idempotency note: when a single block has multiple carb fields
      // (e.g. recomp's trainingDayCarbsG / restDayCarbsG / carbsG), the
      // helper is called once per field. We only bump `calories` on the
      // FIRST application — detected via the marker key — so the same
      // delta isn't compounded N times into the calorie total. Per-field
      // carb math still updates each pass.
      const applyCycleCarbsToBlock = <T extends Record<string, unknown>>(
        block: T,
        carbField: keyof T,
        adj: { carbsDeltaG: number } | null,
      ): T => {
        if (!adj || !adj.carbsDeltaG) return block;
        const baseCarbs = Number(block[carbField]);
        if (!Number.isFinite(baseCarbs) || baseCarbs <= 0) return block;
        const newCarbs = baseCarbs + adj.carbsDeltaG;
        const out: Record<string, unknown> = { ...block, [carbField]: newCarbs };
        const alreadyApplied = typeof block.cycleCarbDeltaAppliedG === "number";
        if (
          !alreadyApplied &&
          typeof block.calories === "number" &&
          Number.isFinite(block.calories)
        ) {
          out.calories = block.calories + adj.carbsDeltaG * 4;
        }
        out.cycleCarbDeltaAppliedG = adj.carbsDeltaG;
        return out as T;
      };

      // Task #276 — Energy Availability snapshot + Recomp volume cap.
      // Computed once here and layered onto every mode response so the
      // athlete sees the Low EA banner regardless of which nutrition mode
      // their coach has configured. The volume cap is Recomp-specific
      // (other pathways have their own deload mechanics).
      let lowEaBlock: {
        tier: string;
        ea: number | null;
        recommendation: string;
        volumeCap: RecompVolumeCap | null;
      } | null = null;
      try {
        const eaSnap = await computeEnergyAvailability(userId);
        if (eaSnap.tier === "low_clinical") {
          lowEaBlock = {
            tier: eaSnap.tier,
            ea: eaSnap.ea,
            recommendation: eaSnap.recommendation,
            volumeCap: recompVolumeCapForLowEa(profile.pathway, eaSnap.tier),
          };
        }
      } catch (eaErr) {
        console.warn("[nutrition/targets] EA snapshot failed", eaErr);
      }

      // Task #274 — Fat Loss block. Computed BEFORE the mode-specific
      // returns so it layers onto every nutrition mode (standard / recomp /
      // postpartum). Coach-configured modes still drive the daily macro
      // display, but the Fat Loss card surfaces the dynamic-TDEE deficit /
      // projection / recalibration UX whenever the athlete is on the Fat
      // Loss pathway. Detected via the new pathway field or legacy
      // goalType / goalSubType so onboarding flows that haven't migrated
      // to pathway tagging still surface the card.
      const isFatLoss =
        profile.pathway === "fatLoss" ||
        profile.goalType === "lose_fat" ||
        profile.goalSubType === "lose_fat";
      let fatLoss: {
        bmr: number;
        tdee: number;
        // Provenance label so the Dietitian card can show "measured" vs
        // "Mifflin-St Jeor" alongside the calorie target.
        bmrSource?: "measured" | "mifflin_st_jeor";
        deficitKcal: number;
        appliedDeficitKcal: number;
        calories: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        projectedWeeklyChangeLb: number;
        withinRecommendedBand: boolean;
        targetWeightLb: number | null;
        lastRecalibrationAt: string | null;
        recommendedDeficitMinKcal: number;
        recommendedDeficitMaxKcal: number;
        recalibrationIntervalDays: number;
        weeklyTrainingMix: { resistanceSessions: number; cardioSessions: number; rationale: string };
      } | null = null;
      if (isFatLoss && haveBasics) {
        const ACTIVITY_LEVELS = [
          "sedentary",
          "lightly_active",
          "moderately_active",
          "very_active",
          "extremely_active",
        ] as const;
        type ActivityLevel = typeof ACTIVITY_LEVELS[number];
        const rawActivity = profile.activityLevel ?? "";
        const fatLossActivityLevel: ActivityLevel = (ACTIVITY_LEVELS as readonly string[]).includes(rawActivity)
          ? (rawActivity as ActivityLevel)
          : "moderately_active";
        const deficitKcal = profile.fatLossDeficitKcal ?? 750;
        const fatLossResult = computeFatLossTarget({
          weightLb: profile.currentWeightLb!,
          heightInches: profile.heightInches!,
          age: profile.age!,
          sex: profile.sex as "male" | "female",
          activityLevel: fatLossActivityLevel,
          deficitKcal,
          // Task #344 — Use measured RMR when present and the lab is recent.
          measuredRmrKcal: effectiveMeasuredRmr(profile as any),
        });
        fatLoss = {
          bmr: fatLossResult.bmr,
          tdee: fatLossResult.tdee,
          bmrSource: fatLossResult.bmrSource,
          deficitKcal: fatLossResult.requestedDeficitKcal,
          appliedDeficitKcal: fatLossResult.appliedDeficitKcal,
          calories: fatLossResult.calories,
          proteinG: fatLossResult.proteinG,
          carbsG: fatLossResult.carbsG,
          fatG: fatLossResult.fatG,
          projectedWeeklyChangeLb: fatLossResult.projectedWeeklyChangeLb,
          withinRecommendedBand: fatLossResult.withinRecommendedBand,
          targetWeightLb: profile.fatLossTargetWeightLb ?? profile.currentWeightLb ?? null,
          lastRecalibrationAt: profile.fatLossTargetSetAt
            ? new Date(profile.fatLossTargetSetAt).toISOString()
            : null,
          recommendedDeficitMinKcal: FAT_LOSS_DEFICIT_MIN_KCAL,
          recommendedDeficitMaxKcal: FAT_LOSS_DEFICIT_MAX_KCAL,
          recalibrationIntervalDays: FAT_LOSS_RECALIBRATION_INTERVAL_DAYS,
          weeklyTrainingMix: { ...fatLossResult.weeklyTrainingMix },
        };
      }

      if (mode === "recomp") {
        if (tdee && profile.currentWeightLb) {
          const useLbmAnchor = !!profile.useLbmAnchorProtein
            && (profile.fatFreeMassLb ?? 0) > 0;
          const result = recompTargets({
            tdee,
            weightLb: profile.currentWeightLb,
            trainingDayPattern,
            useLbmAnchor,
            fatFreeMassLb: profile.fatFreeMassLb ?? null,
          });
          // Recomp returns separate trainingDay/restDay carb fields (and
          // a flat carbsG fallback). Build the adjustment off the higher
          // training-day base so the +g delta is meaningful, then apply
          // it to *both* day buckets so the athlete actually consumes
          // the higher carbs whichever day they land on.
          const recompCarbBase = result?.trainingDayCarbsG ?? result?.carbsG ?? baseStandard.carbsG;
          cycleAdjustment = buildCycleAdjustment(recompCarbBase);
          let adjustedRecomp = result as unknown as Record<string, unknown> | null;
          if (adjustedRecomp && cycleAdjustment) {
            if (typeof adjustedRecomp.trainingDayCarbsG === "number") {
              adjustedRecomp = applyCycleCarbsToBlock(adjustedRecomp, "trainingDayCarbsG", cycleAdjustment);
            }
            if (typeof adjustedRecomp.restDayCarbsG === "number") {
              adjustedRecomp = applyCycleCarbsToBlock(adjustedRecomp, "restDayCarbsG", cycleAdjustment);
            }
            if (typeof adjustedRecomp.carbsG === "number") {
              adjustedRecomp = applyCycleCarbsToBlock(adjustedRecomp, "carbsG", cycleAdjustment);
            }
          }
          return res.json({
            mode,
            configured: true,
            trainingDayPattern,
            useLbmAnchorProtein: !!profile.useLbmAnchorProtein,
            fatFreeMassLb: profile.fatFreeMassLb ?? null,
            standard: applyCycleCarbsToBlock(baseStandard, "carbsG", cycleAdjustment),
            recomp: adjustedRecomp,
            fatLoss,
            cycleAdjustment,
            lowEnergyAvailability: lowEaBlock,
          });
        }
        // Mode is coach-configured but profile is missing inputs needed
        // to compute recomp targets — preserve the selected mode and
        // surface the reason rather than collapsing to "standard".
        cycleAdjustment = buildCycleAdjustment(baseStandard.carbsG);
        return res.json({
          mode,
          configured: false,
          reason: "Add age, sex, height, and weight to compute recomp targets.",
          trainingDayPattern,
          useLbmAnchorProtein: !!profile.useLbmAnchorProtein,
          fatFreeMassLb: profile.fatFreeMassLb ?? null,
          standard: applyCycleCarbsToBlock(baseStandard, "carbsG", cycleAdjustment),
          fatLoss,
          cycleAdjustment,
          lowEnergyAvailability: lowEaBlock,
        });
      }

      if (mode === "postpartum_lactating") {
        const stage = (profile.lactationStage as LactationStage | null) || "exclusive";
        // Postpartum/lactating macros are calibrated for female physiology
        // (Mifflin-St Jeor uses a -161 constant). Surface a clear advisory
        // rather than silently computing male-baseline targets.
        if (profile.sex && profile.sex !== "female") {
          cycleAdjustment = buildCycleAdjustment(baseStandard.carbsG);
          return res.json({
            mode,
            configured: false,
            reason: "Postpartum/Lactating mode is calibrated for female physiology. Confirm the athlete's profile or switch to a different mode.",
            lactationStage: stage,
            standard: baseStandard,
            fatLoss,
            cycleAdjustment,
            lowEnergyAvailability: lowEaBlock,
          });
        }
        if (haveBasics) {
          // Task #279 — derive months postpartum + breastfeeding flag from
          // the new profile fields (fall back to legacy stage map inside
          // postpartumNutrition when null). Pass the standard-mode protein
          // recommendation as the baseline so the floor never dips below
          // baseline + 20 g.
          const monthsPp = monthsPostpartum(profile.postpartumStartDate ?? null);
          const result = postpartumNutrition({
            weightKg: profile.currentWeightLb! * 0.453592,
            heightCm: profile.heightInches! * 2.54,
            age: profile.age!,
            lactationStage: stage,
            monthsPostpartum: monthsPp,
            isBreastfeeding: profile.isBreastfeeding ?? null,
            baselineProteinG: profile.recommendedProteinG ?? null,
          });
          cycleAdjustment = buildCycleAdjustment(result?.carbsG ?? baseStandard.carbsG);
          return res.json({
            mode,
            configured: true,
            lactationStage: stage,
            isBreastfeeding: profile.isBreastfeeding ?? null,
            postpartumStartDate: profile.postpartumStartDate ?? null,
            monthsPostpartum: monthsPp,
            standard: applyCycleCarbsToBlock(baseStandard, "carbsG", cycleAdjustment),
            postpartum: result
              ? applyCycleCarbsToBlock(result as unknown as Record<string, unknown>, "carbsG", cycleAdjustment)
              : result,
            fatLoss,
            cycleAdjustment,
            lowEnergyAvailability: lowEaBlock,
          });
        }
        cycleAdjustment = buildCycleAdjustment(baseStandard.carbsG);
        return res.json({
          mode,
          configured: false,
          reason: "Add age, sex, height, and weight to compute postpartum targets.",
          lactationStage: stage,
          standard: applyCycleCarbsToBlock(baseStandard, "carbsG", cycleAdjustment),
          fatLoss,
          cycleAdjustment,
          lowEnergyAvailability: lowEaBlock,
        });
      }

      cycleAdjustment = buildCycleAdjustment(fatLoss?.carbsG ?? baseStandard.carbsG);
      const adjustedFatLoss = fatLoss
        ? applyCycleCarbsToBlock(fatLoss as unknown as Record<string, unknown>, "carbsG", cycleAdjustment)
        : null;
      return res.json({
        mode: "standard",
        configured: !!profile.recommendedCalories,
        trainingDayPattern,
        standard: applyCycleCarbsToBlock(baseStandard, "carbsG", cycleAdjustment),
        fatLoss: adjustedFatLoss,
        cycleAdjustment,
        lowEnergyAvailability: lowEaBlock,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to compute targets" });
    }
  });

  // Coach updates the nutrition mode + supporting fields on a client profile.
  // FFM is required for EA tracking; trainingDayPattern feeds carb cycling;
  // lactationStage drives postpartum macros. All fields optional individually
  // so coaches can incrementally configure.
  app.patch("/api/coach/clients/:clientId/nutrition-mode", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const clientId = String(req.params.clientId);
      const me = await storage.getUserProfile(userId);
      if (me?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(userId, clientId);
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });

      const schema = z.object({
        nutritionMode: z.enum(["standard", "recomp", "postpartum_lactating"]).optional(),
        fatFreeMassLb: z.number().min(40).max(400).nullable().optional(),
        trainingDayPattern: z.array(z.boolean()).length(7).optional(),
        lactationStage: z.enum(["exclusive", "partial", "weaning"]).nullable().optional(),
        // Task #276 — opt the athlete into LBM-anchored protein on Recomp.
        useLbmAnchorProtein: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      const existing = await storage.getUserProfile(clientId);
      if (!existing) return res.status(404).json({ message: "Client profile not found" });

      const updated = await storage.upsertUserProfile({
        ...existing,
        ...parsed.data,
      });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to update nutrition mode" });
    }
  });

  // ─── Task #279 — Postpartum core-block lock + doming self-check ───
  // Returns the weeks-postpartum derived lock state for the current user so
  // the dashboard / workout pages can render the explainer + allowed drills
  // for weeks 0-6 without re-deriving the math on the client.
  app.get("/api/postpartum/core-block", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      // Pathway gate — the lock-state explainer should only ever surface
      // for athletes actively on the postpartum pathway. Without this a
      // pathway switch could leave a stale postpartumStartDate on the
      // profile and the dashboard would show a misleading "core block"
      // banner even though /api/set-logs no longer enforces it.
      if (profile?.pathway !== "postpartum") {
        return res.json({
          weeksPostpartum: null,
          locked: false,
          allowedDrills: [],
          explainer: "",
          monthsPostpartum: null,
          postpartumStartDate: null,
          isBreastfeeding: null,
        });
      }
      const weeks = weeksPostpartum(profile?.postpartumStartDate ?? null);
      const months = monthsPostpartum(profile?.postpartumStartDate ?? null);
      const state = coreBlockLockState(weeks);
      res.json({
        ...state,
        monthsPostpartum: months,
        postpartumStartDate: profile?.postpartumStartDate ?? null,
        isBreastfeeding: profile?.isBreastfeeding ?? null,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load core-block state" });
    }
  });

  // Athlete logs a "doming/sinking?" self-check during a set. We look up
  // the regression dictionary, persist the flag (so the coach can review
  // it later), and return the regression name. The client uses this to
  // immediately swap the exercise card and toast the user.
  const domingFlagSchema = z.object({
    workoutLogId: z.number().int().positive().nullable().optional(),
    exerciseId: z.number().int().positive().nullable().optional(),
    exerciseName: z.string().min(1).max(200),
    notes: z.string().max(2000).optional(),
    // Task #300 — vision-detected reports come from the client-side
    // MediaPipe trunk-curvature detector. Default to self_report when
    // omitted so legacy callers keep working.
    source: z.enum(["self_report", "vision"]).optional(),
  });
  app.post("/api/postpartum/doming-flag", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = domingFlagSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const { workoutLogId, exerciseId, exerciseName, notes } = parsed.data;
      // Defense-in-depth — only postpartum-pathway athletes should be able
      // to record a doming/sinking flag at all. The athlete UI already
      // gates the button on /api/postpartum/doming-candidates, but a
      // direct POST from anyone else would otherwise pollute the table.
      const callerProfile = await storage.getUserProfile(userId);
      if (callerProfile?.pathway !== "postpartum") {
        return res.status(403).json({ message: "Doming flag is only available on the postpartum pathway." });
      }
      // IDOR guard — if the client sent a workoutLogId, it must belong to
      // the caller (or to a user_program the caller owns). Without this,
      // any authenticated user could attribute a doming flag to another
      // athlete's session.
      if (workoutLogId != null) {
        const log = await storage.getWorkoutLog(workoutLogId);
        if (!log) return res.status(404).json({ message: "Workout log not found" });
        let ownerId: string | null = null;
        if (log.userProgramId != null) {
          const up = await storage.getUserProgram(log.userProgramId);
          ownerId = up?.userId ?? null;
        } else {
          ownerId = log.userId ?? null;
        }
        if (ownerId !== userId) {
          return res.status(403).json({ message: "Workout log does not belong to caller" });
        }
      }
      const regression = domingRegressionFor(exerciseName);
      // When we have a regression match we resolve it to an exercise row by
      // name (best-effort) so the coach can deep-link. If no match, we fall
      // back to acknowledged-only and tell the UI to stop the set.
      let regressedToExerciseId: number | null = null;
      if (regression) {
        try {
          const match = await storage.getExerciseByName(regression.regressionName);
          regressedToExerciseId = match?.id ?? null;
        } catch {
          regressedToExerciseId = null;
        }
      }
      const flag = await storage.recordDomingFlag({
        userId,
        workoutLogId: workoutLogId ?? null,
        exerciseId: exerciseId ?? null,
        exerciseName,
        action: regression ? "regressed" : "acknowledged",
        regressedToExerciseId,
        regressedToExerciseName: regression?.regressionName ?? null,
        notes: notes ?? null,
        source: parsed.data.source ?? "self_report",
      });
      // Task #300 — kick the state machine so a doming flag immediately
      // shows up in the engine's transition feed (and regresses Phase 2 →
      // Phase 1 if applicable). Best-effort; we don't want a transient
      // engine error to fail the user's flag write.
      try {
        const { evaluateUser } = await import("./state-machine/engine");
        await evaluateUser(userId);
      } catch (engineErr: unknown) {
        console.warn("[doming-flag] state-machine evaluate failed:", (engineErr as Error)?.message);
      }
      res.json({
        ok: true,
        flag,
        regression: regression
          ? {
              id: regressedToExerciseId,
              name: regression.regressionName,
              rationale: regression.rationale,
            }
          : null,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to log doming flag" });
    }
  });

  // Athlete-side feature gate: tells the workout UI which exercises in the
  // current session should expose the doming-check button. Centralised so
  // we only have to update the rule list in one place.
  app.get("/api/postpartum/doming-candidates", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const enabled = profile?.pathway === "postpartum";
      // Resolve the pathway so the client doesn't have to re-fetch the
      // profile to gate the button.
      res.json({ enabled, pathway: profile?.pathway ?? null });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load doming candidate state" });
    }
  });

  // Task #300 — Coach-side read of the state-machine snapshot for one of
  // their clients. Mirrors the athlete-side /api/state-machine/me payload
  // exactly so the coach client-detail page can re-use the same shape.
  // Roster-guarded — coach can only read clients on their roster.
  app.get("/api/coach/clients/:clientId/state-machine", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const { getStateMachineSnapshot } = await import("./state-machine/engine");
      res.json(await getStateMachineSnapshot(clientId));
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load state-machine snapshot" });
    }
  });

  // Coach reads recent doming flags for one of their clients. Roster guard
  // mirrors the other coach-only routes (authorizeCoachForClient).
  app.get("/api/coach/clients/:clientId/doming-flags", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "10"), 10) || 10));
      const flags = await storage.getRecentDomingFlags(clientId, limit);
      res.json({ flags });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load doming flags" });
    }
  });

  // Task #275 — Hypertrophy pathway: coach summary card data.
  // Returns APRE adoption (across the client's active hypertrophy program),
  // main-lift candidate count, and the client's current creatine phase. The
  // coach client-detail HypertrophyAutoregCard renders this verbatim.
  app.get("/api/coach/clients/:clientId/hypertrophy-summary", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;

      const profile = await storage.getUserProfile(clientId);
      const pathway = profile?.pathway ?? null;

      // Active program lookup. Surface the result even when not on
      // hypertrophy so the UI can decide whether to render the card; the
      // coach detail page already gates rendering on pathway === "hypertrophy".
      const activeProgram = await storage.getActiveUserProgram(clientId);
      type TaggedMainLift = {
        programExerciseId: number;
        name: string;
        muscleGroup: string;
        mode: "apre-3" | "apre-6" | "apre-10" | "vbt";
      };
      let programInfo: {
        userProgramId: number;
        programId: number;
        programName: string;
        programPathway: string | null;
        apreModeCount: number;
        vbtModeCount: number;
        // Per-protocol breakdown so the coach card can show "APRE-10 × 13"
        // instead of a single aggregate count. APRE-3/6/10 are distinct
        // matrices in the engine (see server/algorithms.ts:1591) so the
        // coach needs to see WHICH variant is active per main lift.
        apreModeBreakdown: { "apre-3": number; "apre-6": number; "apre-10": number };
        mainLiftCandidateCount: number;
        untaggedMainLifts: Array<{ programExerciseId: number; name: string; muscleGroup: string }>;
        taggedMainLifts: Array<TaggedMainLift>;
      } | null = null;

      if (activeProgram) {
        const program = await storage.getProgram(activeProgram.programId);
        const workouts = await storage.getProgramWorkouts(activeProgram.programId);
        let apreModeCount = 0;
        let vbtModeCount = 0;
        const apreModeBreakdown = { "apre-3": 0, "apre-6": 0, "apre-10": 0 };
        let mainLiftCandidateCount = 0;
        const untaggedMainLifts: Array<{ programExerciseId: number; name: string; muscleGroup: string }> = [];
        const taggedMainLifts: Array<TaggedMainLift> = [];

        for (const w of workouts) {
          const pes = await storage.getProgramExercises(w.id);
          for (const pe of pes) {
            const ex = await storage.getExercise(pe.exerciseId);
            if (!ex) continue;
            const mode = pe.progressionMode || null;
            if (mode && mode.startsWith("apre-")) {
              apreModeCount++;
              if (mode === "apre-3" || mode === "apre-6" || mode === "apre-10") {
                apreModeBreakdown[mode]++;
              }
            }
            if (mode === "vbt") vbtModeCount++;
            if (isMainCompoundLift(ex.name, ex.muscleGroup)) {
              mainLiftCandidateCount++;
              if (!mode || mode === "rpe") {
                untaggedMainLifts.push({
                  programExerciseId: pe.id,
                  name: ex.name,
                  muscleGroup: ex.muscleGroup,
                });
              } else if (mode === "apre-3" || mode === "apre-6" || mode === "apre-10" || mode === "vbt") {
                // Coach needs the per-lift mode (not just an aggregate
                // count) so they can spot mismatches like "OHP on apre-10
                // but everything else on apre-6".
                taggedMainLifts.push({
                  programExerciseId: pe.id,
                  name: ex.name,
                  muscleGroup: ex.muscleGroup,
                  mode,
                });
              }
            }
          }
        }

        programInfo = {
          userProgramId: activeProgram.id,
          programId: activeProgram.programId,
          programName: program?.name || "Active program",
          programPathway: program?.pathway ?? null,
          apreModeCount,
          vbtModeCount,
          apreModeBreakdown,
          mainLiftCandidateCount,
          untaggedMainLifts,
          taggedMainLifts,
        };
      }

      const [logs, protocol] = await Promise.all([
        storage.getCreatineLogs(clientId),
        storage.getCreatineProtocol(clientId),
      ]);
      const today = new Date().toISOString().slice(0, 10);
      const creatinePhase = classifyCreatinePhase(
        logs.map((l) => ({ logDate: l.logDate, doseG: Number(l.doseG) || 0 })),
        today,
        protocol
          ? {
              startDate: protocol.startDate,
              loadingDays: protocol.loadingDays,
              loadingDoseG: Number(protocol.loadingDoseG),
              maintenanceDoseG: Number(protocol.maintenanceDoseG),
            }
          : null,
      );
      // Last-7-day raw log entries for the small adherence list in the UI.
      const sevenAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const recentLogsLast7 = logs
        .filter((l) => l.logDate >= sevenAgo && l.logDate <= today)
        .map((l) => ({ logDate: l.logDate, doseG: Number(l.doseG) || 0 }));

      res.json({
        pathway,
        program: programInfo,
        creatinePhase,
        creatineProtocol: protocol ?? null,
        recentLogsLast7,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load hypertrophy summary" });
    }
  });

  // Task #275 — One-click "Tag main lifts with APRE-10" for a client's
  // active hypertrophy program. Idempotent: only flips exercises that are
  // currently on the default RPE engine; existing APRE/VBT tags are left
  // alone so a coach who has hand-picked APRE-3 or VBT for one lift won't
  // get clobbered. Note: progressionMode lives on the SHARED program
  // template (program_exercises.progression_mode) — tagging affects every
  // athlete on the same program, mirroring the per-exercise mode dropdown
  // in the existing program-builder page.
  app.post("/api/coach/clients/:clientId/programs/:userProgramId/apply-apre-defaults", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;

      const userProgramId = parseInt(String(req.params.userProgramId), 10);
      if (!Number.isFinite(userProgramId)) return res.status(400).json({ message: "Invalid program id" });

      const userProgram = await storage.getUserProgram(userProgramId);
      if (!userProgram) return res.status(404).json({ message: "Program not found" });
      if (userProgram.userId !== clientId) {
        return res.status(403).json({ message: "Program does not belong to this client" });
      }

      const program = await storage.getProgram(userProgram.programId);
      if (!program) return res.status(404).json({ message: "Underlying program template missing" });
      if (program.pathway !== "hypertrophy") {
        return res.status(400).json({
          message: `APRE bulk-tag is restricted to hypertrophy programs (this program is "${program.pathway || "untagged"}").`,
        });
      }

      // Cross-tenant safety: programs are a shared catalog (no
      // owner/creator column on the table — see shared/schema.ts:30).
      // Mutating program_exercises.progression_mode here would silently
      // change autoregulation for every other athlete (and every other
      // coach) currently running this template. Refuse the bulk-tag when
      // anyone outside this client is on the same program. The coach can
      // still set per-exercise APRE modes individually via the existing
      // PATCH /api/coach/program-exercises/:id/progression-mode flow if
      // they truly intend a global change to a shared template.
      const activeUserIds = await storage.getActiveUserIdsForProgram(userProgram.programId);
      const otherUsers = activeUserIds.filter((u) => u !== clientId);
      if (otherUsers.length > 0) {
        return res.status(409).json({
          message:
            `This program is shared by ${otherUsers.length} other active athlete(s). ` +
            `Bulk APRE tagging would change their autoregulation too. ` +
            `Tag main lifts individually for this client, or duplicate the program first.`,
          sharedWith: otherUsers.length,
        });
      }

      const workouts = await storage.getProgramWorkouts(userProgram.programId);
      const updates: Array<{ id: number; name: string; mode: string }> = [];
      let skipped = 0;

      for (const w of workouts) {
        const pes = await storage.getProgramExercises(w.id);
        for (const pe of pes) {
          const ex = await storage.getExercise(pe.exerciseId);
          if (!ex) continue;
          const recommended = defaultApreProtocolForExercise(ex.name, ex.muscleGroup);
          if (!recommended) continue;
          // Idempotency: only touch exercises currently on the RPE default.
          const currentMode = pe.progressionMode || null;
          if (currentMode && currentMode !== "rpe") {
            skipped++;
            continue;
          }
          const updated = await storage.setProgramExerciseProgressionMode(pe.id, recommended);
          if (updated) {
            updates.push({ id: pe.id, name: ex.name, mode: recommended });
          }
        }
      }

      res.json({
        updated: updates.length,
        skipped,
        exercisesUpdated: updates,
        programName: program.name,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to apply APRE defaults" });
    }
  });

  // ─── Photo-based meal logging via Claude Vision ───
  app.post("/api/nutrition/photo-analyze", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      imageBase64: z.string().min(50),
      mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
      hint: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const profile = await storage.getUserProfile(userId);
    const pathway = profile?.pathway || "general";
    try {
      const sys = `You are VOLT AI nutrition vision. Analyze the meal photo and estimate macros. The user's pathway is "${pathway}". Respond ONLY with strict JSON matching this shape, no prose, no fence:
{"foodName":"<short descriptive name 2-5 words>","calories":<int>,"proteinG":<int>,"carbsG":<int>,"fatG":<int>,"context":"<one sentence why this fits/doesn't fit the pathway>"}`;
      const completion = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 700,
        system: sys,
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: parsed.data.mediaType, data: parsed.data.imageBase64 } },
            { type: "text", text: parsed.data.hint ? `Hint from user: ${parsed.data.hint}` : "Analyze this meal." },
          ],
        }],
      });
      const raw = extractAnthropicText(completion).trim();
      const j0 = raw.indexOf("{"); const j1 = raw.lastIndexOf("}");
      const slice = j0 >= 0 && j1 > j0 ? raw.slice(j0, j1 + 1) : raw;
      const obj = JSON.parse(slice) as { foodName?: string; calories?: number; proteinG?: number; carbsG?: number; fatG?: number; context?: string };
      res.json({
        foodName: (obj.foodName || "Meal").slice(0, 80),
        calories: Math.max(0, Math.round(Number(obj.calories) || 0)),
        proteinG: Math.max(0, Math.round(Number(obj.proteinG) || 0)),
        carbsG: Math.max(0, Math.round(Number(obj.carbsG) || 0)),
        fatG: Math.max(0, Math.round(Number(obj.fatG) || 0)),
        context: (obj.context || "").slice(0, 280),
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Vision analysis failed";
      res.status(502).json({ message });
    }
  });

  // ─── Predictive quick-add tiles based on past patterns ───
  app.get("/api/nutrition/quick-add", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const all = await storage.getAllNutritionLogs(userId);
    const hour = new Date().getHours();
    const bucket = hour < 10 ? "Breakfast" : hour < 14 ? "Lunch" : hour < 18 ? "Snack" : "Dinner";
    const inBucket = all.filter(l => l.mealType === bucket);
    const counts = new Map<string, { log: typeof all[number]; count: number }>();
    for (const l of inBucket) {
      const key = l.foodName.toLowerCase().trim();
      const cur = counts.get(key);
      if (cur) cur.count += 1;
      else counts.set(key, { log: l, count: 1 });
    }
    const top = Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 4)
      .map(({ log, count }) => ({
        foodName: log.foodName,
        calories: log.calories,
        proteinG: log.proteinG,
        carbsG: log.carbsG,
        fatG: log.fatG,
        mealType: bucket,
        count,
      }));
    res.json({ bucket, items: top });
  });

  // ─── Task #361 — Persisted Dietitian / Meal Plan / Shopping List ───
  // The mockup called Anthropic from the browser. That is unsafe (the
  // API key would have to be shipped to the client) and inconsistent
  // with the rest of the app, where every Claude call goes through the
  // server-side `anthropic` instance. All of these endpoints persist
  // their state in Postgres so the experience survives reloads and
  // device switches.

  // Helper — pull the chunk between ``` fences for a given tag
  function extractFenced(text: string, tag: string): unknown | null {
    const re = new RegExp("```" + tag + "\\n([\\s\\S]*?)```", "i");
    const m = text.match(re);
    if (!m) return null;
    try { return JSON.parse(m[1].trim()); } catch { return null; }
  }

  // Strip both fence types so the chat bubble only renders prose.
  function stripFences(text: string): string {
    return text
      .replace(/```mealplan[\s\S]*?```/gi, "")
      .replace(/```shoppinglist[\s\S]*?```/gi, "")
      .trim();
  }

  function normalizePlanTo7Days(planRaw: unknown): unknown {
    const ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const EMPTY_MEALS = () => [
      { name: "Breakfast", items: [] },
      { name: "Lunch", items: [] },
      { name: "Dinner", items: [] },
      { name: "Snacks", items: [] },
    ];
    if (!planRaw || typeof planRaw !== "object") return planRaw;
    const plan = planRaw as Record<string, unknown>;
    const rawDays = Array.isArray(plan.days) ? plan.days : [];
    const byName = new Map<string, Record<string, unknown>>();
    for (const d of rawDays) {
      if (d && typeof d === "object") {
        const dd = d as Record<string, unknown>;
        const name = typeof dd.day === "string" ? dd.day : "";
        if (ORDER.includes(name) && !byName.has(name)) byName.set(name, dd);
      }
    }
    const days = ORDER.map(name => {
      const found = byName.get(name);
      if (!found) return { day: name, meals: EMPTY_MEALS() };
      const meals = Array.isArray(found.meals) && (found.meals as unknown[]).length > 0
        ? found.meals
        : EMPTY_MEALS();
      return { ...found, day: name, meals };
    });
    return { ...plan, days };
  }

  app.get("/api/nutrition/dietitian/messages", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const rows = await storage.getDietitianMessages(userId);
    const messages = rows.map(m => {
      if (m.role !== "assistant") return { ...m, proposedPlan: null, proposedShop: null };
      // Prefer the persisted jsonb columns (task #363). Fall back to
      // re-parsing fences from `content` for legacy rows written before
      // the columns existed.
      let proposedPlan: unknown = m.proposedPlan ?? null;
      let proposedShop: unknown = m.proposedShop ?? null;
      if (!proposedPlan) {
        const raw = extractFenced(m.content, "mealplan");
        proposedPlan = raw ? normalizePlanTo7Days(raw) : null;
      }
      if (!proposedShop) {
        proposedShop = extractFenced(m.content, "shoppinglist");
      }
      return { ...m, content: stripFences(m.content) || m.content, proposedPlan, proposedShop };
    });
    res.json({ messages });
  });

  // DELETE — clear the transcript (used by "Reset chat")
  app.delete("/api/nutrition/dietitian/messages", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    await storage.clearDietitianMessages(userId);
    res.json({ success: true });
  });

  app.post("/api/nutrition/dietitian/message", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      content: z.string().min(1).max(4000).optional(),
      messages: z.array(z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      })).min(1).max(40).optional(),
      requestPlan: z.boolean().optional(),
      requestShopping: z.boolean().optional(),
      // When true, generate a reply but DO NOT persist either turn into the
      // dietitian transcript. Used by the Meal Plan Wizard so internal
      // generation prompts don't pollute Dietitian Chat history.
      silent: z.boolean().optional(),
    }).refine(d => !!d.content || !!d.messages, "content or messages required");
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    // The latest user turn we'll persist (and replay-build off of) — last
    // message in `messages` if provided, else `content`. Validates that
    // the trailing message is from the user when in messages-mode.
    let userTurn: string;
    if (parsed.data.messages) {
      const last = parsed.data.messages[parsed.data.messages.length - 1];
      if (last.role !== "user") {
        return res.status(400).json({ message: "messages must end with a user turn" });
      }
      userTurn = last.content;
    } else {
      userTurn = parsed.data.content!;
    }
    const requestPlan = !!parsed.data.requestPlan;
    const requestShopping = !!parsed.data.requestShopping;
    const silent = !!parsed.data.silent;

    try {
      const profile = await storage.getUserProfile(userId);
      const prefs = (profile?.dietaryPrefs ?? []) as string[];
      const restrictions = (profile?.dietaryRestrictions ?? []) as string[];

      const goalLine = profile?.goalType
        ? `${profile.goalType}${profile.goalSubType ? ` (${profile.goalSubType})` : ""}`
        : "general";
      const wt = profile?.currentWeightLb ? `${profile.currentWeightLb} lbs` : "unknown";

      // Live pathway-adjusted targets — same primitive functions the
      // /api/nutrition/targets endpoint uses, so plans/lists track today's
      // recomp training-vs-rest pick, postpartum lactation kcal add,
      // fat-loss recalibration, and low-EA caps instead of just the
      // persisted recommended* columns.
      const ctx = await computeDietitianTargetContext(userId);
      const cal = ctx.calories ?? "n/a";
      const pro = ctx.proteinG ?? "n/a";
      const carb = ctx.carbsG ?? "n/a";
      const fat = ctx.fatG ?? "n/a";
      const pathwayLines: string[] = [...ctx.pathwayNotes];
      if (profile?.pathway) pathwayLines.unshift(`- Active pathway tag: ${profile.pathway}${ctx.dayType ? ` · today is a ${ctx.dayType} day` : ""}.`);
      if (profile?.weddingEventDate) {
        pathwayLines.push(`- Wedding peak date: ${profile.weddingEventDate}.`);
      }
      if (profile?.cycleTrackingOptIn) {
        pathwayLines.push(`- Cycle tracking is ON. Adjust carbs/calories per luteal vs follicular bias when relevant.`);
      }

      // Today's log totals for the "consumed / remaining" line
      const today = new Date().toISOString().slice(0, 10);
      const todayLogs = await storage.getNutritionLogsByDate(today, userId);
      const consumed = todayLogs.reduce((acc, l) => ({
        cal: acc.cal + (l.calories || 0),
        p: acc.p + (l.proteinG || 0),
        c: acc.c + (l.carbsG || 0),
        f: acc.f + (l.fatG || 0),
      }), { cal: 0, p: 0, c: 0, f: 0 });

      const systemPrompt = `You are VOLT's AI Dietitian — a world-class sports nutritionist and registered dietitian. Your name is "VOLT Dietitian." You specialize in performance nutrition for strength athletes and bodybuilders.

USER PROFILE:
- Goal: ${goalLine}
- Body weight: ${wt}
- Calorie target (today, pathway-adjusted): ${cal} kcal/day
- Protein target: ${pro}g/day
- Carb target: ${carb}g/day
- Fat target: ${fat}g/day
- Dietary preferences: ${prefs.length ? prefs.join(", ") : "none specified"}
- Restrictions: ${restrictions.length ? restrictions.join(", ") : "none"}
${pathwayLines.length ? `\nPATHWAY CONTEXT:\n${pathwayLines.map(l => l.startsWith("-") ? l : "- " + l).join("\n")}` : ""}

TODAY'S LOG:
- Consumed: ${consumed.cal} kcal | Protein: ${consumed.p}g | Carbs: ${consumed.c}g | Fat: ${consumed.f}g

You are direct, evidence-based, and precise. Give specific numbers, foods, and timing. Never be vague. When the user asks for a meal plan, output it in this JSON format wrapped in a code block:
\`\`\`mealplan
{ "days": [ { "day": "Monday", "meals": [ { "name": "Breakfast", "items": [ { "name": "Oats", "qty": "1 cup" } ] } ], "macros": { "p": 180, "c": 240, "f": 70, "cal": 2200 } } ] }
\`\`\`

When asked for a shopping list, output JSON in a code block:
\`\`\`shoppinglist
{ "categories": { "Produce": [ { "name": "Bananas", "qty": "6" } ], "Protein": [], "Grains": [], "Other": [] } }
\`\`\`

Be conversational but precise. Max 3 sentences for casual replies. For plans and lists, be comprehensive.${requestPlan ? `

EXPLICIT PLAN REQUEST: The athlete is asking for a meal plan. You MUST emit a complete 7-day plan inside a single \`\`\`mealplan\`\`\` JSON fence. The "days" array MUST contain exactly 7 entries with day names "Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday" in that order. Each day MUST include Breakfast, Lunch, Dinner and Snacks. Every day's macros must sum to roughly today's pathway-adjusted calorie target.` : ""}${requestShopping ? `

EXPLICIT SHOPPING LIST REQUEST: The athlete is asking for a shopping list. You MUST emit it inside a single \`\`\`shoppinglist\`\`\` JSON fence with categories Produce, Protein, Grains, Other (each an array of {name, qty}). Aggregate quantities sensibly across the week.` : ""}`;

      // Persist user turn first so it shows up even on AI failure.
      // Wizard generation passes `silent: true` to skip persistence so its
      // internal prompts never leak into Dietitian Chat history.
      if (!silent) {
        await storage.appendDietitianMessage({
          userId, role: "user", content: userTurn,
          hasPlan: false, hasShop: false,
        });
      }

      // Build the API replay. Prefer the client-supplied transcript when
      // present (lets the UI hold the source of truth); fall back to the
      // last ~20 persisted turns so the legacy `{ content }` shape still
      // works. In silent mode we skip persistence above, so the current
      // userTurn must be explicitly appended here or the model would
      // never see the wizard's prompt.
      let apiMsgs: Array<{ role: "user" | "assistant"; content: string }>;
      if (parsed.data.messages) {
        apiMsgs = parsed.data.messages;
      } else {
        const history = await storage.getDietitianMessages(userId, 20);
        apiMsgs = history.map(m => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          content: m.content,
        }));
        if (silent) {
          apiMsgs.push({ role: "user", content: userTurn });
        }
      }

      const completion = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 1500,
        system: systemPrompt,
        messages: apiMsgs,
      });
      const raw = extractAnthropicText(completion);
      const planJsonRaw = extractFenced(raw, "mealplan");
      const shopJson = extractFenced(raw, "shoppinglist");
      const planJson = planJsonRaw ? normalizePlanTo7Days(planJsonRaw) : null;
      const cleanReply = stripFences(raw) || "(no response)";

      // Persist the *raw* assistant text (fences included) so we can
      // re-parse the plan/shop JSON on every transcript reload — that
      // keeps the in-message approval cards alive across hard refreshes
      // (otherwise hasPlan/hasShop flags would be set on a row whose
      // structured payload is no longer recoverable). Wizard ("silent")
      // requests skip persistence entirely.
      const saved = silent ? null : await storage.appendDietitianMessage({
        userId, role: "assistant", content: raw,
        hasPlan: !!planJson, hasShop: !!shopJson,
        proposedPlan: planJson ?? null,
        proposedShop: (shopJson as object | null) ?? null,
      });

      res.json({
        message: saved ? { ...saved, content: cleanReply } : null,
        proposedPlan: planJson,
        proposedShop: shopJson,
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Dietitian request failed";
      res.status(502).json({ message });
    }
  });

  // GET / PUT meal plan
  app.get("/api/nutrition/meal-plan", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const row = await storage.getMealPlan(userId);
    res.json(row ?? null);
  });

  app.put("/api/nutrition/meal-plan", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      days: z.array(z.object({
        day: z.string(),
        meals: z.array(z.object({
          name: z.string(),
          items: z.array(z.object({
            name: z.string(),
            qty: z.string().optional(),
            note: z.string().optional(),
            locked: z.boolean().optional(),
          })),
        })),
        macros: z.object({
          p: z.number(), c: z.number(), f: z.number(), cal: z.number(),
        }).optional(),
      })),
      source: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const saved = await storage.upsertMealPlan(userId, parsed.data.days, parsed.data.source ?? "manual");
    res.json(saved);
  });

  // GET / PUT shopping list
  app.get("/api/nutrition/shopping-list", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const row = await storage.getShoppingList(userId);
    res.json(row ?? null);
  });

  app.put("/api/nutrition/shopping-list", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      mode: z.enum(["weekly", "biweekly", "freezer"]).optional(),
      categories: z.record(z.array(z.object({
        name: z.string(),
        qty: z.string().optional(),
      }))).optional(),
      checkedKeys: z.array(z.string()).optional(),
      source: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const saved = await storage.upsertShoppingList(userId, parsed.data);
    res.json(saved);
  });

  // POST — derive a fresh shopping list from the persisted meal plan.
  // Aggregates each item across the week into the closest category. The
  // mockup already maps qty strings as-is; coalescing exact duplicates
  // is enough to keep it tidy without overreaching.
  app.post("/api/nutrition/shopping-list/from-plan", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const plan = await storage.getMealPlan(userId);
    if (!plan) return res.status(400).json({ message: "No meal plan to derive from" });
    const days = (plan.days as Array<{ meals: Array<{ items: Array<{ name: string; qty?: string }> }> }>) || [];

    const PROTEIN_RE = /chicken|beef|salmon|tuna|turkey|egg|whey|protein|yogurt|cottage|fish|pork|tofu|tempeh|shrimp/i;
    const PRODUCE_RE = /banana|berry|berries|apple|spinach|broccoli|kale|pepper|tomato|onion|garlic|carrot|cucumber|lettuce|avocado|mango|peach|orange/i;
    const GRAINS_RE = /oat|rice|bread|tortilla|pasta|quinoa|cereal|granola|bagel|noodle/i;

    // Aggregate quantities across the whole week — the previous version
    // deduped by name and kept the *first* qty, so a plan that called for
    // chicken 5×/week showed up as a single 4 oz portion. We now parse
    // each qty into (number, unit) and sum compatible units; mixed or
    // unparseable units fall back to "N× (qty1, qty2, ...)".
    const parseQty = (q?: string): { num: number; unit: string } | null => {
      if (!q) return null;
      const m = q.trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
      if (!m) return null;
      return { num: parseFloat(m[1]), unit: m[2].trim().toLowerCase() };
    };
    const fmtNum = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(1);
    const aggregate = (qtys: Array<string | undefined>): string | undefined => {
      const present = qtys.filter((q): q is string => !!q && q.trim().length > 0);
      if (present.length === 0) return undefined;
      const parsed = present.map(parseQty);
      if (parsed.every(p => p !== null)) {
        const units = new Set(parsed.map(p => p!.unit));
        if (units.size === 1) {
          const total = parsed.reduce((s, p) => s + p!.num, 0);
          const unit = parsed[0]!.unit;
          return unit ? `${fmtNum(total)} ${unit}` : fmtNum(total);
        }
      }
      const total = present.length + qtys.length - present.length; // count includes blank-qty items too
      return `${total}× (${present.join(", ")})`;
    };

    type Bucket = Map<string, string[]>; // key=name → array of qty strings (one per occurrence)
    const buckets: Record<string, Bucket> = {
      Produce: new Map(), Protein: new Map(), Grains: new Map(), Other: new Map(),
    };
    for (const d of days) {
      for (const m of d.meals || []) {
        for (const it of m.items || []) {
          const cat = PROTEIN_RE.test(it.name) ? "Protein"
            : PRODUCE_RE.test(it.name) ? "Produce"
            : GRAINS_RE.test(it.name) ? "Grains"
            : "Other";
          const key = it.name.toLowerCase().trim();
          const existing = buckets[cat].get(key) ?? [];
          existing.push(it.qty || "");
          buckets[cat].set(key, existing);
        }
      }
    }
    const categories: Record<string, Array<{ name: string; qty?: string }>> = {};
    for (const [cat, m] of Object.entries(buckets)) {
      categories[cat] = Array.from(m.entries()).map(([name, qtys]) => ({
        name: name.replace(/\b\w/g, c => c.toUpperCase()),
        qty: aggregate(qtys),
      }));
    }
    const saved = await storage.upsertShoppingList(userId, {
      categories,
      checkedKeys: [],
      mealPlanId: plan.id,
      source: "from-plan",
    });
    res.json(saved);
  });

  // PATCH dietary preferences
  app.patch("/api/user-profile/dietary-preferences", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      prefs: z.array(z.string().max(40)).max(20).default([]),
      restrictions: z.array(z.string().max(40)).max(20).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const updated = await storage.updateDietaryPreferences(userId, parsed.data.prefs, parsed.data.restrictions);
    res.json({
      dietaryPrefs: updated.dietaryPrefs ?? [],
      dietaryRestrictions: updated.dietaryRestrictions ?? [],
    });
  });

  // GET 7-day kcal summary (for the Today-tab weekly bar chart). Window
  // ends on `?date=YYYY-MM-DD` (defaults to today) so prev/next-day
  // navigation on the page slides the chart in lockstep with the rest of
  // the Today readouts.
  app.get("/api/nutrition/week-summary", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const dateParam = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);
    const anchor = new Date(dateParam + "T00:00:00");
    const days: Array<{ date: string; label: string; calories: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(anchor);
      d.setDate(d.getDate() - i);
      const date = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", { weekday: "short" }).slice(0, 1);
      days.push({ date, label, calories: 0 });
    }
    const start = days[0].date;
    const end = days[days.length - 1].date;
    const logs = await storage.getNutritionLogsBetween(userId, start, end);
    for (const l of logs) {
      const slot = days.find(d => d.date === l.logDate);
      if (slot) slot.calories += l.calories || 0;
    }
    res.json({ days });
  });

  // ─── Clinical Assessments (NASM OPT, FMS, PAR-Q+, Y-Balance, ROM, Adaptive) ───
  const assessmentTypeSchema = z.enum(["nasm_opt", "fms", "parq_plus", "y_balance", "rom", "adaptive", "rehab_intake"]);
  const upsertAssessmentSchema = z.object({
    resultJson: z.record(z.any()),
    contraindications: z.array(z.string()).optional().default([]),
    hasDisqualifier: z.boolean().optional().default(false),
    // Audit metadata: how the row was captured + the disclaimer acknowledgment
    // timestamp the client recorded when the user pressed "Save assessment".
    capturedVia: z.enum(["manual", "ai_vision"]).optional().default("manual"),
    acceptedDisclaimerAt: z.union([z.string().datetime(), z.literal("")]).optional(),
  }).strict();

  const PARQ_QUESTION_IDS = [
    "heartCondition",
    "chestPainActivity",
    "chestPainRest",
    "balanceLoss",
    "boneJointProblem",
    "bloodPressureMeds",
    "otherReason",
  ] as const;
  const parqAnswerSchema = z.enum(["yes", "no"]);
  const parqResultSchema = z.object({
    heartCondition: parqAnswerSchema,
    chestPainActivity: parqAnswerSchema,
    chestPainRest: parqAnswerSchema,
    balanceLoss: parqAnswerSchema,
    boneJointProblem: parqAnswerSchema,
    bloodPressureMeds: parqAnswerSchema,
    otherReason: parqAnswerSchema,
    notes: z.string().max(2000).optional().default(""),
  }).passthrough();

  const NASM_CHECK_IDS = [
    "feetTurnOut", "kneesMoveInward", "lowBackArches",
    "armsFallForward", "shouldersElevate", "headForward",
  ] as const;
  const nasmResultSchema = z.object({
    feetTurnOut: z.boolean(),
    kneesMoveInward: z.boolean(),
    lowBackArches: z.boolean(),
    armsFallForward: z.boolean(),
    shouldersElevate: z.boolean(),
    headForward: z.boolean(),
    notes: z.string().max(2000).optional().default(""),
  }).passthrough();

  // Canonical FMS pattern IDs (used by current client); legacy display labels
  // are still accepted so historic records and any older client builds keep
  // working until the next breaking release.
  const FMS_PATTERN_IDS = [
    "deepSquat", "hurdleStep", "inlineLunge", "shoulderMobility",
    "alr", "trunkPushup", "rotaryStability",
  ] as const;
  const FMS_LEGACY_LABELS = [
    "Deep Squat", "Hurdle Step", "Inline Lunge",
    "Shoulder Mobility", "Active Straight-Leg Raise",
    "Trunk Stability Push-up", "Rotary Stability",
  ] as const;
  const fmsScoreSchema = z.number().int().min(0).max(3);
  const fmsConfSchema = z.number().min(0).max(1);
  const fmsResultSchema = z.object({
    scores: z.record(fmsScoreSchema).refine(
      (v) =>
        FMS_PATTERN_IDS.every((p) => typeof v[p] === "number") ||
        FMS_LEGACY_LABELS.every((p) => typeof v[p] === "number"),
      "All 7 FMS patterns must be scored",
    ),
    pain: z.record(z.boolean()),
    total: z.number().int().min(0).max(21).optional(),
    aiConfidence: z.record(fmsConfSchema).optional(),
  }).passthrough();

  // Y-Balance numerics arrive as strings from numeric inputs (incl. ""). Coerce.
  const ybField = z.union([z.literal(""), z.coerce.number().min(0).max(200)]);
  const ybSideSchema = z.object({
    anterior: ybField.optional(),
    posteromedial: ybField.optional(),
    posterolateral: ybField.optional(),
  });
  const yBalanceResultSchema = z.object({
    limbLengthCm: ybField.optional(),
    left: ybSideSchema,
    right: ybSideSchema,
  }).passthrough().refine(
    (v) => {
      const sides = [v.left, v.right] as const;
      return sides.some((s) =>
        (["anterior", "posteromedial", "posterolateral"] as const).some((d) => {
          const x = s?.[d];
          return typeof x === "number";
        }),
      );
    },
    { message: "At least one Y-Balance reach distance is required" },
  );

  const ROM_JOINT_IDS = [
    "shoulderFlexL", "shoulderFlexR",
    "hipFlexL", "hipFlexR",
    "ankleDorsiL", "ankleDorsiR",
    "thoracicRotL", "thoracicRotR",
  ] as const;
  // ROM values come from numeric <input> fields as strings (incl. empty for
  // "not measured"). Coerce numerics, allow "" through unchanged.
  const romDegree = z.union([
    z.literal(""),
    z.coerce.number().min(0).max(360),
  ]);
  const romResultSchema = z.object({
    values: z.record(romDegree)
      .refine(
        (v) => ROM_JOINT_IDS.every((j) => j in v),
        "All ROM joints must be present",
      )
      .refine(
        (v) => ROM_JOINT_IDS.some((j) => typeof v[j] === "number"),
        "At least one ROM measurement is required",
      ),
  }).passthrough();

  const adaptiveResultSchema = z.object({
    classification: z.enum([
      "none", "mobility_lower", "mobility_upper", "wheelchair",
      "amputee", "vision", "hearing", "neurological", "other",
    ]),
    accommodations: z.string().max(2000).optional().default(""),
    equipment: z.string().max(2000).optional().default(""),
    contraindications: z.string().max(2000).optional().default(""),
  }).passthrough();

  app.get("/api/assessments", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const items = await storage.getClinicalAssessments(userId);
      res.json(items);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/assessments/:type", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const type = assessmentTypeSchema.parse(String(req.params.type));
      const item = await storage.getClinicalAssessment(userId, type);
      res.json(item || null);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid assessment type" });
      res.status(500).json({ message: e.message });
    }
  });

  app.put("/api/assessments/:type", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const type = assessmentTypeSchema.parse(String(req.params.type));
      const body = upsertAssessmentSchema.parse(req.body);

      let resultJson: Record<string, unknown> = body.resultJson;
      let contraindications = body.contraindications;
      let hasDisqualifier = body.hasDisqualifier;

      // Per-assessment server-side validation: each type has a strict schema for
      // required fields/ranges so the client can't persist arbitrary payloads.
      switch (type) {
        case "nasm_opt":
          resultJson = nasmResultSchema.parse(body.resultJson);
          break;
        case "fms":
          resultJson = fmsResultSchema.parse(body.resultJson);
          break;
        case "y_balance":
          resultJson = yBalanceResultSchema.parse(body.resultJson);
          break;
        case "rom":
          resultJson = romResultSchema.parse(body.resultJson);
          break;
        case "adaptive":
          resultJson = adaptiveResultSchema.parse(body.resultJson);
          break;
        // parq_plus handled below with its own re-derivation logic.
      }

      // Server-side derivation for medically gated assessments. Never trust the
      // client to set hasDisqualifier on PAR-Q+ — recompute from validated answers.
      if (type === "parq_plus") {
        const parq = parqResultSchema.parse(body.resultJson);
        const flagged = PARQ_QUESTION_IDS.filter((q) => parq[q] === "yes");
        const yesCount = flagged.length;
        hasDisqualifier = yesCount > 0;

        // Sticky-flag enforcement: once flagged and unacknowledged, the athlete
        // cannot self-clear by resubmitting all "no". The flag persists until
        // either (a) the coach acknowledges medical clearance, or (b) the coach
        // explicitly requests a reassessment (status === "needs_reassessment").
        const existing = await storage.getClinicalAssessment(userId, "parq_plus");
        if (
          existing &&
          existing.hasDisqualifier &&
          !existing.acknowledgedByCoach &&
          existing.status !== "needs_reassessment"
        ) {
          return res.status(409).json({
            message: "Medical clearance required",
            code: "PARQ_LOCKED",
            detail:
              "Your PAR-Q+ has unresolved risk flags. Your coach must acknowledge clearance or request a reassessment before you can update this form.",
          });
        }

        contraindications = hasDisqualifier ? ["medical-clearance-needed"] : [];
        resultJson = {
          ...parq,
          flagged,
          summary: hasDisqualifier
            ? `${yesCount} risk flag(s) identified`
            : "Cleared, no risk flags",
        };
      }

      if (!body.acceptedDisclaimerAt || body.acceptedDisclaimerAt.length === 0) {
        return res.status(400).json({
          message: "Disclaimer acceptance required",
          code: "DISCLAIMER_REQUIRED",
          detail: "You must accept the educational-tool disclaimer before saving an assessment.",
        });
      }
      const acceptedDisclaimerAt = new Date(body.acceptedDisclaimerAt);

      const saved = await storage.upsertClinicalAssessment({
        userId,
        assessmentType: type,
        resultJson,
        contraindications,
        hasDisqualifier,
        acknowledgedByCoach: false,
        status: "complete",
        capturedVia: body.capturedVia ?? "manual",
        acceptedDisclaimerAt,
      });
      res.json(saved);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid data", errors: e.errors });
      res.status(500).json({ message: e.message });
    }
  });

  // Versioned history: every prior submission of this assessment, newest first.
  app.get("/api/assessments/:type/history", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const type = assessmentTypeSchema.parse(String(req.params.type));
      const items = await storage.getClinicalAssessmentHistory(userId, type);
      res.json(items);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid assessment type" });
      res.status(500).json({ message: e.message });
    }
  });

  // Confirm-and-apply pathway recommendation. Athletes always confirm — we
  // never silently overwrite their pathway. We also refuse to overwrite
  // postpartum/rehab pathways automatically; those require explicit user intent.
  app.post("/api/assessments/apply-pathway", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({
        pathway: z.enum(["fatLoss", "hypertrophy", "recomp", "rehab", "wedding", "postpartum"]),
        reason: z.string().max(500).optional(),
      }).parse(req.body);

      const profile = await storage.getUserProfile(userId);
      if (!profile) return res.status(404).json({ message: "Profile not found" });

      // Refined-pathway protection: never auto-replace these two with a
      // generic recommendation; the user must change them through their own
      // profile flow if they truly want to switch away.
      if ((profile.pathway === "postpartum" || profile.pathway === "rehab") &&
          body.pathway !== profile.pathway) {
        return res.status(409).json({
          message: "Refined pathway protected",
          code: "REFINED_PATHWAY_LOCKED",
          detail: `Your current ${profile.pathway} pathway is intentionally specialized. Update it from your profile if you want to switch.`,
        });
      }

      const updated = await storage.upsertUserProfile({
        ...profile,
        pathway: body.pathway,
      });
      res.json({ pathway: updated.pathway, reason: body.reason ?? null });
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid pathway", errors: e.errors });
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: list a client's assessments
  app.get("/api/coach/clients/:clientId/assessments", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const items = await storage.getClinicalAssessments(String(req.params.clientId));
      res.json(items);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: request re-assessment (flips status to 'needs_reassessment')
  app.post("/api/coach/clients/:clientId/assessments/:type/request-reassessment", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const type = assessmentTypeSchema.parse(String(req.params.type));
      const updated = await storage.setAssessmentStatus(String(req.params.clientId), type, "needs_reassessment");
      if (!updated) return res.status(404).json({ message: "Assessment not found" });
      res.json(updated);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid assessment type" });
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: acknowledge a PAR-Q+ disqualifier so client can proceed with plan generation.
  // Body accepts an optional free-form `note` (max 2000 chars) that is stored
  // on the live row + the history snapshot. The note is liability-relevant
  // ("why I felt comfortable clearing this") and surfaces on both the coach
  // audit list and the athlete's own assessments page. On a first-time
  // acknowledgement we also fan out an in-app notification so the athlete
  // sees "you've been cleared to train by Coach X" the next time they load.
  const ackBodySchema = z.object({
    note: z.string().max(2000).optional().nullable(),
  });
  app.post("/api/coach/clients/:clientId/assessments/:type/acknowledge", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const type = assessmentTypeSchema.parse(String(req.params.type));
      // Acknowledgement only makes sense for the medically gated assessment.
      if (type !== "parq_plus") {
        return res.status(400).json({ message: "Only PAR-Q+ disqualifiers can be acknowledged" });
      }
      const body = ackBodySchema.parse(req.body ?? {});
      // Idempotent: if the assessment is already acknowledged we just return
      // the live row. We avoid writing a second history snapshot in that case
      // so the audit trail tracks distinct clearance events only.
      const existing = await storage.getClinicalAssessment(String(req.params.clientId), type);
      if (!existing) return res.status(404).json({ message: "Assessment not found" });
      if (!existing.hasDisqualifier) {
        return res.status(409).json({ message: "Nothing to acknowledge — no PAR-Q+ flags on this assessment" });
      }
      if (existing.acknowledgedByCoach) {
        return res.json(existing);
      }
      const updated = await storage.acknowledgeAssessmentDisqualifier(
        String(req.params.clientId),
        type,
        coachId,
        body.note ?? null,
      );
      if (!updated) return res.status(404).json({ message: "Assessment not found" });
      // Fan out an in-app notification for the athlete. We compute the coach's
      // display name with the same fallback chain used on the marketplace
      // listings (businessName → "First Last" → "your coach") so the message
      // stays readable when a coach hasn't filled in their profile.
      try {
        const coachUser = await authStorage.getUser(coachId);
        // businessName lives on coach_profiles (not user_profiles), so we
        // fetch it explicitly. Fallback chain mirrors the coach marketplace
        // listings so the message reads naturally regardless of how complete
        // the coach's profile is.
        const coachBiz = await storage.getCoachProfile(coachId);
        const coachDisplayName = coachBiz?.businessName
          || (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "")
          || coachUser?.email
          || "your coach";
        await storage.createClientNotification({
          userId: String(req.params.clientId),
          type: "parq_cleared",
          message: `You've been cleared to train by ${coachDisplayName}.`,
          link: "/assessments",
          payload: {
            assessmentType: type,
            coachUserId: coachId,
            coachDisplayName,
            note: updated.clearanceNote ?? null,
          },
        });
      } catch (notifyErr) {
        // Notification failure is non-fatal — the clearance itself succeeded.
        console.error("[parq_plus] failed to write athlete clearance notification:", notifyErr);
      }
      res.json(updated);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: e.errors?.[0]?.message || "Invalid request" });
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: full clearance audit history for a client's assessment. Returns
  // every row ever written via "coach_acknowledgement", enriched with the
  // coach's display name so the UI can render without a second lookup.
  app.get("/api/coach/clients/:clientId/assessments/:type/clearance-history", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const type = assessmentTypeSchema.parse(String(req.params.type));
      const rows = await storage.getClearanceHistory(String(req.params.clientId), type);
      // Resolve coach display names in one batch (small N — usually 1).
      const coachIds = Array.from(new Set(rows.map(r => r.acknowledgedByUserId).filter((x): x is string => !!x)));
      const nameMap = new Map<string, string>();
      for (const id of coachIds) {
        const u = await authStorage.getUser(id);
        // businessName lives on coach_profiles, not user_profiles — see the
        // notification handler above for the same fallback chain.
        const cp = await storage.getCoachProfile(id);
        const display = cp?.businessName
          || (u?.firstName ? `${u.firstName} ${u.lastName || ""}`.trim() : "")
          || u?.email
          || "Coach";
        nameMap.set(id, display);
      }
      const enriched = rows.map(r => ({
        id: r.id,
        recordedAt: r.recordedAt,
        version: r.version,
        acknowledgedByUserId: r.acknowledgedByUserId,
        coachDisplayName: r.acknowledgedByUserId ? (nameMap.get(r.acknowledgedByUserId) ?? "Coach") : "Coach",
        clearanceNote: r.clearanceNote,
        contraindications: r.contraindications ?? [],
      }));
      res.json(enriched);
    } catch (e: any) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid assessment type" });
      res.status(500).json({ message: e.message });
    }
  });

  // ─── Task #266: Biomarker triage (coach-entered lab panels) ───
  // Coaches manually enter free testosterone, cortisol, ferritin, vitamin D
  // 25(OH)D, hs-CRP and hemoglobin per client per date. The compute layer in
  // server/biomarker-triage.ts derives a 5-tier Free T:C traffic light plus
  // micronutrient flags. The endpoints below preserve panel history and
  // enforce coach-roster ownership on every read/write.
  function panelDateSchema() {
    return z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "lab_date must be YYYY-MM-DD");
  }
  // Task #272 — canonical supplement keys accepted by the dosing engine.
  // Free-form rows (legacy supplements without ISSN dosing) leave this
  // null. Hoisted up here so both athlete and coach routes can reference it.
  const SUPPLEMENT_KEY_VALUES = ["creatine", "caffeine", "beta_alanine", "citrulline", "protein", "omega_3"] as const;
  const supplementKeyEnum = z.enum(SUPPLEMENT_KEY_VALUES);
  const biomarkerCreateSchema = z.object({
    labDate: panelDateSchema(),
    sex: z.enum(["male", "female"]).nullable().optional(),
    freeTestosteroneNgDl: z.number().min(0).max(10000).nullable().optional(),
    cortisolUgDl: z.number().min(0).max(1000).nullable().optional(),
    ferritinNgMl: z.number().min(0).max(10000).nullable().optional(),
    vitaminDNgMl: z.number().min(0).max(500).nullable().optional(),
    hsCrpMgL: z.number().min(0).max(500).nullable().optional(),
    hemoglobinGDl: z.number().min(0).max(30).nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
  });

  async function authorizeCoachForClient(req: any, res: any, clientId: string): Promise<string | null> {
    const userId = getUserId(req);
    const me = await storage.getUserProfile(userId);
    if (me?.role !== "coach") {
      res.status(403).json({ message: "Not a coach" });
      return null;
    }
    const rel = await storage.getCoachClient(userId, clientId);
    if (!rel) {
      res.status(403).json({ message: "Client not in your roster" });
      return null;
    }
    return userId;
  }

  app.post("/api/coach/clients/:clientId/biomarker-panels", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const parsed = biomarkerCreateSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      const { labDate, sex, freeTestosteroneNgDl, cortisolUgDl, ferritinNgMl, vitaminDNgMl, hsCrpMgL, hemoglobinGDl, notes } = parsed.data;
      // Require at least one numeric field so empty submissions don't pollute
      // the timeline. The triage view becomes meaningless without any data.
      const hasAny = [freeTestosteroneNgDl, cortisolUgDl, ferritinNgMl, vitaminDNgMl, hsCrpMgL, hemoglobinGDl]
        .some(v => v != null);
      if (!hasAny) return res.status(400).json({ message: "Enter at least one lab value." });

      const panel = await storage.createBiomarkerPanel({
        clientUserId: clientId,
        coachUserId: coachId,
        labDate,
        sex: sex ?? null,
        freeTestosteroneNgDl: freeTestosteroneNgDl ?? null,
        cortisolUgDl: cortisolUgDl ?? null,
        ferritinNgMl: ferritinNgMl ?? null,
        vitaminDNgMl: vitaminDNgMl ?? null,
        hsCrpMgL: hsCrpMgL ?? null,
        hemoglobinGDl: hemoglobinGDl ?? null,
        notes: notes ?? null,
      });

      // If the new (latest) panel lands in an alertable tier, emit/refresh a
      // coach alert so the client surfaces in the at-risk triage view. We
      // resolve any prior open biomarker alert first so the new tier wins.
      const triage = buildTriageResult(panel);
      const isLatest = (await storage.getLatestBiomarkerPanel(clientId))?.id === panel.id;
      if (isLatest) {
        const existing = await storage.findOpenAlertByTypeClient(coachId, clientId, "biomarker");
        if (existing) {
          await storage.resolveCoachAlert(existing.id, coachId, "Superseded by new panel");
        }
        if (ALERTABLE_TIERS.has(triage.tier)) {
          await storage.createCoachAlert({
            coachUserId: coachId,
            clientUserId: clientId,
            type: "biomarker",
            severity: tierToAlertSeverity(triage.tier),
            message: `Biomarker triage: ${triage.tierLabel} — ${triage.rationale}`,
            suggestedAction: triage.recommendedAction,
            payload: {
              panelId: panel.id,
              labDate: panel.labDate,
              tier: triage.tier,
              tcRatio: triage.tcRatio,
            },
            resolved: false,
          });
        }
      }

      res.status(201).json({ panel, triage });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to create biomarker panel" });
    }
  });

  app.get("/api/coach/clients/:clientId/biomarker-panels", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const panels = await storage.getBiomarkerPanels(clientId);
      res.json(panels);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load biomarker panels" });
    }
  });

  app.get("/api/coach/clients/:clientId/biomarker-triage", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const latest = await storage.getLatestBiomarkerPanel(clientId);
      if (!latest) return res.json({ latest: null, triage: null });
      const triage = buildTriageResult(latest);
      res.json({ latest, triage });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load biomarker triage" });
    }
  });

  app.delete("/api/coach/clients/:clientId/biomarker-panels/:panelId", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const panelId = Number(String(req.params.panelId));
      if (!Number.isFinite(panelId)) return res.status(400).json({ message: "Invalid panel id" });
      // Only allow delete when the panel belongs to this client (defensive).
      const panels = await storage.getBiomarkerPanels(clientId);
      if (!panels.some(p => p.id === panelId)) {
        return res.status(404).json({ message: "Panel not found" });
      }
      const wasLatest = panels[0]?.id === panelId;
      await storage.deleteBiomarkerPanel(panelId);

      // Reconcile any open biomarker alert against the new latest panel so we
      // don't leave a stale alert pointing at a deleted panel. If the deleted
      // panel was the latest, the next-most-recent panel becomes "current":
      //   - no remaining panels  → resolve open alert
      //   - new latest non-alertable → resolve open alert
      //   - new latest alertable    → resolve old + emit fresh alert
      if (wasLatest) {
        const existing = await storage.findOpenAlertByTypeClient(coachId, clientId, "biomarker");
        const newLatest = await storage.getLatestBiomarkerPanel(clientId);
        if (existing) {
          await storage.resolveCoachAlert(existing.id, coachId, "Panel deleted by coach");
        }
        if (newLatest) {
          const triage = buildTriageResult(newLatest);
          if (ALERTABLE_TIERS.has(triage.tier)) {
            await storage.createCoachAlert({
              coachUserId: coachId,
              clientUserId: clientId,
              type: "biomarker",
              severity: tierToAlertSeverity(triage.tier),
              message: `Biomarker triage: ${triage.tierLabel} — ${triage.rationale}`,
              suggestedAction: triage.recommendedAction,
              payload: {
                panelId: newLatest.id,
                labDate: newLatest.labDate,
                tier: triage.tier,
                tcRatio: triage.tcRatio,
              },
              resolved: false,
            });
          }
        }
      }

      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to delete biomarker panel" });
    }
  });

  // ─── Task #344 — Lab/Test report uploads (DEXA / RMR / VO2max / blood) ──
  // Athletes upload PDF/image reports for self; coaches can upload on behalf
  // of any client in their roster. Flow:
  //   1. POST /upload  → run AI extraction, persist a `draft` lab_report
  //                      with the parsed JSON + needsReviewFields list.
  //   2. POST /:id/confirm → user (or coach) submits the verified values;
  //                      we create the matching downstream record(s) —
  //                      body_composition for DEXA, vo2_test_results for
  //                      VO2 max (with VT thresholds), biomarker_panels for
  //                      blood, plus userProfile.measuredRmrKcal for RMR.
  //                      Then re-fire the calorie/macro recalibrator (force)
  //                      so the engines pick up the new physiology now
  //                      instead of waiting for the 14-day window.
  //   3. GET /          → history list, newest first.
  //   4. DELETE /:id    → only deletes the lab_reports row (downstream
  //                      records are kept so deleting an upload doesn't
  //                      retroactively wipe an athlete's body-comp history).
  {
    const labMulterMod = await import("multer");
    const labMulter = (labMulterMod as unknown as { default: typeof import("multer") }).default;
    const labUpload = labMulter({
      storage: labMulter.memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    });

    const LAB_TYPE_VALUES = ["dexa", "rmr", "vo2max", "blood_panel"] as const;
    type LabType = typeof LAB_TYPE_VALUES[number];

    // Sniff a canonical MIME type from the file's magic bytes. We *only*
    // trust this — never the client-supplied multer mimetype or the
    // filename extension — when persisting `fileDataUrl` and when handing
    // bytes to the AI extractor. Returning null means the file failed
    // every signature check and the upload is rejected.
    function sniffLabFileMime(buf: Buffer): "application/pdf" | "image/png" | "image/jpeg" | "image/webp" | "image/gif" | null {
      if (buf.length < 12) return null;
      // %PDF-
      if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d) return "application/pdf";
      // PNG: 89 50 4E 47 0D 0A 1A 0A
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "image/png";
      // JPEG: FF D8 FF
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
      // GIF87a / GIF89a
      if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38 && (buf[4] === 0x37 || buf[4] === 0x39) && buf[5] === 0x61) return "image/gif";
      // WEBP: "RIFF" .... "WEBP"
      if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return "image/webp";
      return null;
    }

    // POST body shape for confirmation. Each shape's fields are validated
    // server-side again so a coach can't smuggle extra fields by patching
    // the client. All numeric fields are nullable — the user may have left
    // a "needs review" field intentionally blank.
    const dexaConfirmSchema = z.object({
      testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      weightLb: z.number().min(50).max(700).nullable().optional(),
      bodyFatPercent: z.number().min(2).max(70).nullable().optional(),
      fatMassLb: z.number().min(0).max(500).nullable().optional(),
      leanMassLb: z.number().min(0).max(500).nullable().optional(),
      visceralFatRating: z.number().min(0).max(50).nullable().optional(),
      boneDensityGCm2: z.number().min(0).max(3).nullable().optional(),
      // Task #415 — DEXA T-score (vs young-adult mean) and Z-score (vs
      // age-matched mean). T ≤ -2.5 = osteoporosis; Z ≤ -2.0 = unexpected
      // loss for age. Bounded to the clinically reportable range.
      tScore: z.number().min(-6).max(6).nullable().optional(),
      zScore: z.number().min(-6).max(6).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
    });
    const rmrConfirmSchema = z.object({
      testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      measuredRmrKcal: z.number().min(600).max(5000),
      rerRq: z.number().min(0.5).max(1.3).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
    });
    const vo2maxConfirmSchema = z.object({
      testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      vo2maxMlKgMin: z.number().min(10).max(95),
      maxHr: z.number().int().min(80).max(230).nullable().optional(),
      vt1Hr: z.number().int().min(60).max(220).nullable().optional(),
      vt1PaceSecPerMile: z.number().int().min(180).max(2400).nullable().optional(),
      vt1Watts: z.number().int().min(20).max(800).nullable().optional(),
      vt2Hr: z.number().int().min(60).max(230).nullable().optional(),
      vt2PaceSecPerMile: z.number().int().min(120).max(2400).nullable().optional(),
      vt2Watts: z.number().int().min(20).max(900).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
    });
    const bloodConfirmSchema = z.object({
      testDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      sex: z.enum(["male", "female"]).nullable().optional(),
      freeTestosteroneNgDl: z.number().min(0).max(2000).nullable().optional(),
      cortisolUgDl: z.number().min(0).max(100).nullable().optional(),
      ferritinNgMl: z.number().min(0).max(3000).nullable().optional(),
      vitaminDNgMl: z.number().min(0).max(200).nullable().optional(),
      hsCrpMgL: z.number().min(0).max(200).nullable().optional(),
      hemoglobinGDl: z.number().min(2).max(25).nullable().optional(),
      // Task #415 — Healthspan lipid panel.
      apoBMgDl: z.number().min(0).max(400).nullable().optional(),
      ldlMgDl: z.number().min(0).max(500).nullable().optional(),
      hdlMgDl: z.number().min(0).max(200).nullable().optional(),
      triglyceridesMgDl: z.number().min(0).max(2000).nullable().optional(),
      lpAMgDl: z.number().min(0).max(500).nullable().optional(),
      notes: z.string().max(2000).nullable().optional(),
    });

    function confirmSchemaFor(type: LabType) {
      return type === "dexa" ? dexaConfirmSchema
        : type === "rmr" ? rmrConfirmSchema
        : type === "vo2max" ? vo2maxConfirmSchema
        : bloodConfirmSchema;
    }

    // Shared upload handler used by both the self and coach routes.
    async function handleLabUpload(opts: {
      ownerUserId: string;          // athlete the lab belongs to
      uploadedByCoachUserId: string | null; // coach uploader, null for self
      file: Express.Multer.File;
      type: LabType;
    }) {
      const { extractLabReport } = await import("./lab-report-extractor");
      // Trust only the file's actual signature, never the client-provided
      // mimetype or filename extension. This blocks data-URL spoofs that
      // would otherwise execute when a downstream viewer renders the file.
      const sniffedMime = sniffLabFileMime(opts.file.buffer);
      if (!sniffedMime) {
        throw new Error("Unsupported file type. Please upload a PDF or image (PNG/JPG/WebP/GIF).");
      }
      const safeFileName = opts.file.originalname.replace(/[\r\n\x00-\x1f]/g, "").slice(0, 255) || "lab-report";
      const result = await extractLabReport({
        buf: opts.file.buffer,
        mimeType: sniffedMime,
        filename: safeFileName,
        type: opts.type,
      });
      const dataUrl = `data:${sniffedMime};base64,${opts.file.buffer.toString("base64")}`;
      const created = await storage.createLabReport({
        userId: opts.ownerUserId,
        uploadedByCoachUserId: opts.uploadedByCoachUserId,
        type: opts.type,
        status: "draft",
        testDate: result.parsed.values.testDate ?? null,
        fileName: safeFileName,
        fileMimeType: sniffedMime,
        fileDataUrl: dataUrl,
        rawText: result.rawText || null,
        // The parser union (Dexa|Rmr|Vo2max|BloodPanel) is narrower than the
        // storage column's `LabParsedValues` index-signature shape; cast at
        // the boundary since each variant is a valid concrete LabParsedValues.
        parsedValues: result.parsed.values as any,
        needsReviewFields: result.needsReviewFields,
      });
      return created;
    }

    // Apply confirmed values to downstream tables and return the change
    // summary the UI shows after save. Same code path for self + coach.
    async function applyConfirmation(opts: {
      report: import("@shared/schema").LabReport;
      ownerUserId: string;
      uploadedByCoachUserId: string | null;
      values: any;
    }) {
      const { report, ownerUserId, uploadedByCoachUserId, values } = opts;
      const changeSummary: any = { type: report.type, items: [] as Array<{ label: string; from: any; to: any }> };
      let bodyCompositionId: number | null = null;
      let vo2TestResultId: number | null = null;
      let biomarkerPanelId: number | null = null;
      let measuredRmrAfter: number | null = null;
      let measuredRmrBefore: number | null = null;
      let recalibration: { previousCalories?: number; newCalories?: number } | null = null;
      const profileBefore = await storage.getUserProfile(ownerUserId);

      if (report.type === "dexa") {
        const v = values as z.infer<typeof dexaConfirmSchema>;
        const created = await storage.createBodyComposition({
          userId: ownerUserId,
          weight: v.weightLb ?? null,
          bodyFatPercent: v.bodyFatPercent ?? null,
          fatMassLb: v.fatMassLb ?? null,
          leanMassLb: v.leanMassLb ?? null,
          visceralFatRating: v.visceralFatRating ?? null,
          boneDensityGCm2: v.boneDensityGCm2 ?? null,
          bmdTScore: v.tScore ?? null,
          bmdZScore: v.zScore ?? null,
          source: "dexa",
          notes: v.notes ?? null,
        });
        bodyCompositionId = created.id;
        // Task #415 — DEXA bone density into Healthspan history.
        if (v.boneDensityGCm2 != null) {
          try {
            const { upsertBiomarkerHistory } = await import("./healthspan-service");
            await upsertBiomarkerHistory({
              userId: ownerUserId, key: "bmd", value: v.boneDensityGCm2,
              unit: "g/cm²", observedDate: v.testDate, source: "dexa",
              labReportId: report.id, biomarkerPanelId: null, notes: null,
            });
          } catch (e) { console.error("[healthspan] dexa→history failed:", (e as Error).message); }
        }
        // Mirror weight + body fat into the live profile so all downstream
        // calculators (TDEE, macros, training-load) see the latest scan
        // values without waiting on a separate weigh-in. We also push
        // DEXA-measured lean mass into `fatFreeMassLb` so the recomp /
        // protein-on-LBM (use_lbm_anchor_protein) and energy-availability
        // engines anchor on the scanned FFM rather than a body-fat-derived
        // estimate.
        if (profileBefore && (v.weightLb || v.bodyFatPercent != null || v.leanMassLb != null)) {
          await storage.upsertUserProfile({
            userId: ownerUserId,
            role: profileBefore.role || "athlete",
            ...(v.weightLb ? { currentWeightLb: v.weightLb } : {}),
            ...(v.bodyFatPercent != null ? { bodyFatPercent: v.bodyFatPercent } : {}),
            ...(v.leanMassLb != null ? { fatFreeMassLb: v.leanMassLb } : {}),
          });
          if (v.weightLb && profileBefore.currentWeightLb !== v.weightLb) {
            changeSummary.items.push({ label: "Body weight (lb)", from: profileBefore.currentWeightLb, to: v.weightLb });
          }
          if (v.bodyFatPercent != null && profileBefore.bodyFatPercent !== v.bodyFatPercent) {
            changeSummary.items.push({ label: "Body fat %", from: profileBefore.bodyFatPercent, to: v.bodyFatPercent });
          }
          if (v.leanMassLb != null && profileBefore.fatFreeMassLb !== v.leanMassLb) {
            changeSummary.items.push({ label: "Lean mass (lb)", from: profileBefore.fatFreeMassLb, to: v.leanMassLb });
          }
        }
        // Force the fat-loss recalibrator to re-anchor against the new
        // weight/composition. No-op for non-fat-loss athletes.
        const r = await storage.recalibrateFatLossTargetIfDue(ownerUserId, { force: true });
        if (r.recalibrated) {
          recalibration = { previousCalories: r.previousCalories, newCalories: r.newCalories };
          changeSummary.items.push({ label: "Daily calorie target", from: r.previousCalories, to: r.newCalories });
        }
      } else if (report.type === "rmr") {
        const v = values as z.infer<typeof rmrConfirmSchema>;
        measuredRmrBefore = profileBefore?.measuredRmrKcal ?? null;
        measuredRmrAfter = v.measuredRmrKcal;
        await storage.upsertUserProfile({
          userId: ownerUserId,
          role: profileBefore?.role || "athlete",
          measuredRmrKcal: v.measuredRmrKcal,
          measuredRmrDate: v.testDate ? new Date(v.testDate) : null,
        });
        changeSummary.items.push({
          label: "Measured RMR (kcal/day)",
          from: measuredRmrBefore,
          to: measuredRmrAfter,
        });
        // Task #415 — RMR into Healthspan history.
        try {
          const { upsertBiomarkerHistory } = await import("./healthspan-service");
          await upsertBiomarkerHistory({
            userId: ownerUserId, key: "rmr", value: v.measuredRmrKcal,
            unit: "kcal/day", observedDate: v.testDate, source: "rmr",
            labReportId: report.id, biomarkerPanelId: null, notes: null,
          });
        } catch (e) { console.error("[healthspan] rmr→history failed:", (e as Error).message); }
        const r = await storage.recalibrateFatLossTargetIfDue(ownerUserId, { force: true });
        if (r.recalibrated) {
          recalibration = { previousCalories: r.previousCalories, newCalories: r.newCalories };
          changeSummary.items.push({ label: "Daily calorie target", from: r.previousCalories, to: r.newCalories });
        }
      } else if (report.type === "vo2max") {
        const v = values as z.infer<typeof vo2maxConfirmSchema>;
        const created = await storage.createVo2TestResult({
          userId: ownerUserId,
          testId: "lab_vo2max",
          testName: "Lab VO2 Max",
          estimatedVo2: v.vo2maxMlKgMin,
          inputs: { source: "lab_report", labReportId: report.id, testDate: v.testDate },
          notes: v.notes ?? null,
          source: "measured",
          vt1Hr: v.vt1Hr ?? null,
          vt1PaceSecPerMile: v.vt1PaceSecPerMile ?? null,
          vt1Watts: v.vt1Watts ?? null,
          vt2Hr: v.vt2Hr ?? null,
          vt2PaceSecPerMile: v.vt2PaceSecPerMile ?? null,
          vt2Watts: v.vt2Watts ?? null,
        });
        vo2TestResultId = created.id;
        // Task #415 — VO2 max into Healthspan history (the cornerstone
        // longevity biomarker — every 1 ml/kg/min of VO2 max ≈ ~9% lower
        // all-cause mortality at the population level).
        try {
          const { upsertBiomarkerHistory } = await import("./healthspan-service");
          await upsertBiomarkerHistory({
            userId: ownerUserId, key: "vo2max", value: v.vo2maxMlKgMin,
            unit: "ml/kg/min", observedDate: v.testDate, source: "vo2max",
            labReportId: report.id, biomarkerPanelId: null, notes: null,
          });
        } catch (e) { console.error("[healthspan] vo2max→history failed:", (e as Error).message); }
        // Refresh cardio profile baseline so the engine prescribes off the
        // measured VO2 / HRmax instead of stale field-test estimates.
        const cardio = await storage.getCardioProfile(ownerUserId);
        const beforeVo2 = cardio?.currentVo2 ?? null;
        const beforeHrMax = cardio?.hrMax ?? null;
        if (cardio) {
          await storage.upsertCardioProfile({
            ...cardio,
            currentVo2: v.vo2maxMlKgMin,
            ...(v.maxHr ? { hrMax: v.maxHr } : {}),
          });
        }
        if (beforeVo2 !== v.vo2maxMlKgMin) {
          changeSummary.items.push({ label: "VO₂max (ml/kg/min)", from: beforeVo2, to: v.vo2maxMlKgMin });
        }
        if (v.maxHr && beforeHrMax !== v.maxHr) {
          changeSummary.items.push({ label: "HRmax (bpm)", from: beforeHrMax, to: v.maxHr });
        }
        if (v.vt1Hr) changeSummary.items.push({ label: "VT1 HR (bpm)", from: null, to: v.vt1Hr });
        if (v.vt2Hr) changeSummary.items.push({ label: "VT2 HR (bpm)", from: null, to: v.vt2Hr });
        // Task #344 — surface cardio-zone changes in the coach alert feed
        // so the assigned coach knows the engine just rebuilt this
        // athlete's HR / pace prescription off measured lab data.
        const zoneAffectingChange =
          beforeVo2 !== v.vo2maxMlKgMin ||
          (v.maxHr != null && beforeHrMax !== v.maxHr) ||
          v.vt1Hr != null ||
          v.vt2Hr != null;
        if (zoneAffectingChange) {
          const coachUserIdForAlert =
            uploadedByCoachUserId ||
            (await storage.getCoachForClient(ownerUserId).catch(() => undefined))?.coachUserId ||
            null;
          if (coachUserIdForAlert) {
            const existing = await storage.findOpenAlertByTypeClient(coachUserIdForAlert, ownerUserId, "cardio_zones");
            if (existing) {
              await storage.resolveCoachAlert(existing.id, coachUserIdForAlert, "Superseded by new VO₂max lab");
            }
            const usingVt = v.vt1Hr != null || v.vt2Hr != null;
            await storage.createCoachAlert({
              coachUserId: coachUserIdForAlert,
              clientUserId: ownerUserId,
              type: "cardio_zones",
              severity: "info",
              message: usingVt
                ? `Cardio zones rebuilt from measured VO₂max (${v.vo2maxMlKgMin} ml/kg/min) and lab VT thresholds.`
                : `Cardio zones rebuilt from measured VO₂max (${v.vo2maxMlKgMin} ml/kg/min).`,
              suggestedAction: "Review the athlete's updated HR / pace bands before the next cardio session.",
              payload: {
                labReportId: report.id,
                vo2maxMlKgMin: v.vo2maxMlKgMin,
                hrMaxBefore: beforeHrMax,
                hrMaxAfter: v.maxHr ?? beforeHrMax,
                vt1Hr: v.vt1Hr ?? null,
                vt2Hr: v.vt2Hr ?? null,
                intensityMethod: usingVt ? "vt_thresholds" : "hr_max",
              },
              resolved: false,
            });
          }
        }
      } else if (report.type === "blood_panel") {
        const v = values as z.infer<typeof bloodConfirmSchema>;
        const hasAny = [
          v.freeTestosteroneNgDl, v.cortisolUgDl, v.ferritinNgMl, v.vitaminDNgMl,
          v.hsCrpMgL, v.hemoglobinGDl,
          v.apoBMgDl, v.ldlMgDl, v.hdlMgDl, v.triglyceridesMgDl, v.lpAMgDl,
        ].some((x) => x != null);
        if (!hasAny) throw new Error("Enter at least one lab value before saving.");
        // Resolve the alerting coach — when a coach uploaded the panel we
        // alert that coach directly; for athlete self-uploads we look up
        // the athlete's assigned coach so the new panel still surfaces in
        // the coach's existing biomarker triage feed (the coach-only
        // triage view filters by the assigned coach). If the athlete has
        // no coach, we simply skip the alert and store the panel under
        // their own user id to satisfy the not-null constraint.
        const assignedCoach = uploadedByCoachUserId
          ? null
          : await storage.getCoachForClient(ownerUserId).catch(() => undefined);
        const alertingCoachUserId =
          uploadedByCoachUserId || assignedCoach?.coachUserId || null;
        const coachIdForPanel = alertingCoachUserId || ownerUserId;
        const panel = await storage.createBiomarkerPanel({
          clientUserId: ownerUserId,
          coachUserId: coachIdForPanel,
          labDate: v.testDate,
          sex: v.sex ?? null,
          freeTestosteroneNgDl: v.freeTestosteroneNgDl ?? null,
          cortisolUgDl: v.cortisolUgDl ?? null,
          ferritinNgMl: v.ferritinNgMl ?? null,
          vitaminDNgMl: v.vitaminDNgMl ?? null,
          hsCrpMgL: v.hsCrpMgL ?? null,
          hemoglobinGDl: v.hemoglobinGDl ?? null,
          apoBMgDl: v.apoBMgDl ?? null,
          ldlMgDl: v.ldlMgDl ?? null,
          hdlMgDl: v.hdlMgDl ?? null,
          triglyceridesMgDl: v.triglyceridesMgDl ?? null,
          lpAMgDl: v.lpAMgDl ?? null,
          notes: v.notes ?? null,
        });
        biomarkerPanelId = panel.id;
        // Task #415 — Mirror the confirmed values into the Healthspan
        // longitudinal store so trajectory charts populate immediately.
        try {
          const { ingestPanelIntoHistory } = await import("./healthspan-service");
          await ingestPanelIntoHistory(ownerUserId, panel, report.id);
        } catch (histErr) {
          console.error("[healthspan] panel→history ingest failed:", (histErr as Error).message);
        }
        // Triage + alert mirroring the coach-uploaded biomarker route.
        const triage = buildTriageResult(panel);
        changeSummary.items.push({ label: "Biomarker triage tier", from: null, to: triage.tierLabel });
        if (alertingCoachUserId) {
          const isLatest = (await storage.getLatestBiomarkerPanel(ownerUserId))?.id === panel.id;
          if (isLatest) {
            const existing = await storage.findOpenAlertByTypeClient(alertingCoachUserId, ownerUserId, "biomarker");
            if (existing) {
              await storage.resolveCoachAlert(existing.id, alertingCoachUserId, "Superseded by new panel");
            }
            if (ALERTABLE_TIERS.has(triage.tier)) {
              await storage.createCoachAlert({
                coachUserId: alertingCoachUserId,
                clientUserId: ownerUserId,
                type: "biomarker",
                severity: tierToAlertSeverity(triage.tier),
                message: `Biomarker triage: ${triage.tierLabel} — ${triage.rationale}`,
                suggestedAction: triage.recommendedAction,
                payload: { panelId: panel.id, labDate: panel.labDate, tier: triage.tier, tcRatio: triage.tcRatio },
                resolved: false,
              });
            }
          }
        }
      }

      // Task #344 — surface calorie recalibrations driven by a confirmed
      // DEXA or RMR lab in the coach alert feed. We only fire when the
      // fat-loss recalibrator actually moved the daily target so coaches
      // aren't paged for no-op confirmations.
      if (
        (report.type === "dexa" || report.type === "rmr") &&
        recalibration &&
        recalibration.previousCalories != null &&
        recalibration.newCalories != null &&
        recalibration.previousCalories !== recalibration.newCalories
      ) {
        const coachUserIdForAlert =
          uploadedByCoachUserId ||
          (await storage.getCoachForClient(ownerUserId).catch(() => undefined))?.coachUserId ||
          null;
        if (coachUserIdForAlert) {
          const existing = await storage.findOpenAlertByTypeClient(
            coachUserIdForAlert,
            ownerUserId,
            "calorie_recalibration",
          );
          if (existing) {
            await storage.resolveCoachAlert(existing.id, coachUserIdForAlert, "Superseded by new lab confirmation");
          }
          const delta = recalibration.newCalories - recalibration.previousCalories;
          const sign = delta > 0 ? "+" : "";
          const sourceLabel = report.type === "dexa" ? "DEXA scan" : "RMR test";
          await storage.createCoachAlert({
            coachUserId: coachUserIdForAlert,
            clientUserId: ownerUserId,
            type: "calorie_recalibration",
            severity: "info",
            message: `Daily calorie target recalibrated from confirmed ${sourceLabel}: ${recalibration.previousCalories} → ${recalibration.newCalories} kcal (${sign}${delta}).`,
            suggestedAction: "Review the athlete's updated nutrition plan and macros.",
            payload: {
              labReportId: report.id,
              labType: report.type,
              previousCalories: recalibration.previousCalories,
              newCalories: recalibration.newCalories,
              deltaCalories: delta,
              measuredRmrBefore,
              measuredRmrAfter,
            },
            resolved: false,
          });
        }
      }

      const updated = await storage.updateLabReport(report.id, {
        status: "confirmed",
        testDate: values.testDate,
        parsedValues: values,
        needsReviewFields: [],
        bodyCompositionId,
        vo2TestResultId,
        biomarkerPanelId,
        changeSummary,
        confirmedAt: new Date(),
      });
      return { report: updated, changeSummary, recalibration };
    }

    // ── Athlete self routes ────────────────────────────────────────────
    app.post("/api/lab-reports/upload", isAuthenticated, labUpload.single("file"), async (req, res) => {
      try {
        const userId = getUserId(req);
        const file = (req as any).file as Express.Multer.File | undefined;
        if (!file) return res.status(400).json({ message: "No file uploaded." });
        const typeRaw = String((req.body?.type ?? "")).toLowerCase();
        if (!(LAB_TYPE_VALUES as readonly string[]).includes(typeRaw)) {
          return res.status(400).json({ message: "Invalid lab type." });
        }
        const created = await handleLabUpload({
          ownerUserId: userId,
          uploadedByCoachUserId: null,
          file,
          type: typeRaw as LabType,
        });
        res.status(201).json(created);
      } catch (e: any) {
        console.error("Lab upload error:", e);
        res.status(400).json({ message: e?.message || "Failed to extract lab report." });
      }
    });

    app.post("/api/lab-reports/:id/confirm", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const id = Number(String(req.params.id));
        if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
        const report = await storage.getLabReport(id);
        if (!report || report.userId !== userId) return res.status(404).json({ message: "Lab report not found" });
        if (report.status === "confirmed") return res.status(400).json({ message: "Already confirmed" });
        const schema = confirmSchemaFor(report.type as LabType);
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
        const out = await applyConfirmation({
          report,
          ownerUserId: userId,
          uploadedByCoachUserId: report.uploadedByCoachUserId ?? null,
          values: parsed.data,
        });
        // Task #381 — fan-out cross-domain proposed updates after confirm.
        try {
          const { generateProposalForTrigger } = await import("./proposal-generator");
          await generateProposalForTrigger({
            userId,
            trigger: {
              type: "lab_confirmed",
              ref: `lab_report:${report.id}`,
              label: `${report.type.toUpperCase()} confirmed`,
            },
          });
        } catch (err) {
          console.error("[plan_proposals] generate after lab confirm failed:", err);
        }
        res.json(out);
      } catch (e: any) {
        console.error("Lab confirm error:", e);
        res.status(400).json({ message: e?.message || "Failed to confirm lab report." });
      }
    });

    app.get("/api/lab-reports", isAuthenticated, async (req, res) => {
      const userId = getUserId(req);
      const reports = await storage.getLabReports(userId);
      // Strip the heavy file data URL from the list response — the detail
      // route still serves it for review/preview.
      res.json(reports.map((r) => ({ ...r, fileDataUrl: undefined })));
    });

    app.get("/api/lab-reports/:id", isAuthenticated, async (req, res) => {
      const userId = getUserId(req);
      const id = Number(String(req.params.id));
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
      const report = await storage.getLabReport(id);
      if (!report || report.userId !== userId) return res.status(404).json({ message: "Not found" });
      res.json(report);
    });

    app.delete("/api/lab-reports/:id", isAuthenticated, async (req, res) => {
      const userId = getUserId(req);
      const id = Number(String(req.params.id));
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
      const report = await storage.getLabReport(id);
      if (!report || report.userId !== userId) return res.status(404).json({ message: "Not found" });
      await storage.deleteLabReport(id);
      res.json({ ok: true });
    });

    // ── Coach-on-behalf-of-client routes ───────────────────────────────
    app.post("/api/coach/clients/:clientId/lab-reports/upload", isAuthenticated, labUpload.single("file"), async (req, res) => {
      try {
        const clientId = String(req.params.clientId);
        const coachId = await authorizeCoachForClient(req, res, clientId);
        if (!coachId) return;
        const file = (req as any).file as Express.Multer.File | undefined;
        if (!file) return res.status(400).json({ message: "No file uploaded." });
        const typeRaw = String((req.body?.type ?? "")).toLowerCase();
        if (!(LAB_TYPE_VALUES as readonly string[]).includes(typeRaw)) {
          return res.status(400).json({ message: "Invalid lab type." });
        }
        const created = await handleLabUpload({
          ownerUserId: clientId,
          uploadedByCoachUserId: coachId,
          file,
          type: typeRaw as LabType,
        });
        res.status(201).json(created);
      } catch (e: any) {
        console.error("Coach lab upload error:", e);
        res.status(400).json({ message: e?.message || "Failed to extract lab report." });
      }
    });

    app.post("/api/coach/clients/:clientId/lab-reports/:id/confirm", isAuthenticated, async (req, res) => {
      try {
        const clientId = String(req.params.clientId);
        const coachId = await authorizeCoachForClient(req, res, clientId);
        if (!coachId) return;
        const id = Number(String(req.params.id));
        if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
        const report = await storage.getLabReport(id);
        if (!report || report.userId !== clientId) return res.status(404).json({ message: "Lab report not found" });
        if (report.status === "confirmed") return res.status(400).json({ message: "Already confirmed" });
        const schema = confirmSchemaFor(report.type as LabType);
        const parsed = schema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
        const out = await applyConfirmation({
          report,
          ownerUserId: clientId,
          uploadedByCoachUserId: coachId,
          values: parsed.data,
        });
        try {
          const { generateProposalForTrigger } = await import("./proposal-generator");
          await generateProposalForTrigger({
            userId: clientId,
            trigger: {
              type: "lab_confirmed",
              ref: `lab_report:${report.id}`,
              label: `${report.type.toUpperCase()} confirmed by coach`,
            },
          });
        } catch (err) {
          console.error("[plan_proposals] generate after coach lab confirm failed:", err);
        }
        res.json(out);
      } catch (e: any) {
        console.error("Coach lab confirm error:", e);
        res.status(400).json({ message: e?.message || "Failed to confirm lab report." });
      }
    });

    app.get("/api/coach/clients/:clientId/lab-reports", isAuthenticated, async (req, res) => {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const reports = await storage.getLabReports(clientId);
      res.json(reports.map((r) => ({ ...r, fileDataUrl: undefined })));
    });

    app.get("/api/coach/clients/:clientId/lab-reports/:id", isAuthenticated, async (req, res) => {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const id = Number(String(req.params.id));
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
      const report = await storage.getLabReport(id);
      if (!report || report.userId !== clientId) return res.status(404).json({ message: "Not found" });
      res.json(report);
    });

    app.delete("/api/coach/clients/:clientId/lab-reports/:id", isAuthenticated, async (req, res) => {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const id = Number(String(req.params.id));
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
      const report = await storage.getLabReport(id);
      if (!report || report.userId !== clientId) return res.status(404).json({ message: "Not found" });
      await storage.deleteLabReport(id);
      res.json({ ok: true });
    });
  }

  // ─── Task #272 — Coach view + override of client supplement dosing ──────
  // Coaches need to inspect each client's recommended ISSN dose, the
  // override (if any) currently in effect, and adjust per-client deviations
  // (e.g. 2 g creatine for a low-tolerance athlete). Athletes still own
  // CRUD on their own list — this route only mutates dosing fields.

  app.get("/api/coach/clients/:clientId/supplements", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const items = await storage.getUserSupplements(clientId);
      const ctx = await buildDosingContext(clientId);
      const todayStr = ymdUTC(todayUTC());
      const enriched = items.map((s) => ({
        ...s,
        dosing: dosingFor(s, ctx, todayStr),
      }));
      res.json({
        items: enriched,
        context: {
          hasBodyWeight: ctx.bodyWeightKg != null,
          bodyWeightKg: ctx.bodyWeightKg,
          isTrainingDayToday: ctx.isTrainingDayToday,
        },
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load client supplements" });
    }
  });

  app.patch("/api/coach/clients/:clientId/supplements/:id/dosing", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const id = Number(String(req.params.id));
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid supplement id" });
      const existing = await storage.getUserSupplement(id);
      if (!existing || existing.userId !== clientId) {
        return res.status(404).json({ message: "Supplement not on this client" });
      }
      const bodySchema = z.object({
        // Send null to clear the override and revert to the formula.
        overrideDailyDoseG: z.number().min(0).max(100).nullable().optional(),
        overrideReason: z.string().max(500).nullable().optional(),
        // Coach can also reset/restart the loading window manually
        // (e.g. athlete missed a week and is restarting). Send null to clear.
        loadingStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").nullable().optional(),
        // Coach can canonicalise a free-form row (e.g. mark a row "Creatine
        // 5g" as supplementKey=creatine so the engine takes over).
        supplementKey: supplementKeyEnum.nullable().optional(),
      }).strict();
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Invalid override", errors: parsed.error.flatten() });
      const data: Partial<UserSupplement> = { ...parsed.data };
      // Stamp the audit trail when an override is being touched so the
      // athlete sees who set the value.
      if ("overrideDailyDoseG" in parsed.data || "overrideReason" in parsed.data) {
        data.overrideSetBy = `coach:${coachId}`;
        data.overrideSetAt = new Date();
      }
      const updated = await storage.updateUserSupplement(id, clientId, data);
      const ctx = await buildDosingContext(clientId);
      const todayStr = ymdUTC(todayUTC());
      res.json({ ...updated, dosing: dosingFor(updated, ctx, todayStr) });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to update supplement dosing" });
    }
  });

  // ─── Task #277 — Rehab pathway: 24-h pain rule + ACL gate ───────────────
  // Athlete-facing endpoints (`/api/rehab/...`) drive the dashboard
  // prompt + decision card + unlock checklist. Coach-facing endpoints
  // (`/api/coach/clients/:clientId/...`) drive the rehab section in the
  // coach client detail view (toggle, record tests, view progression).

  const painCheckinSchema = z.object({
    workoutLogId: z.number().int().positive().nullable().optional(),
    painLevel: z.number().int().min(0).max(10),
    painDuringSession: z.boolean().optional().default(false),
    notes: z.string().max(2000).optional(),
  });

  // POST /api/rehab/pain-checkin — athlete logs the 24-h post-session
  // NPRS score. Re-submitting for the same workoutLogId overwrites via
  // the storage UPSERT path.
  app.post("/api/rehab/pain-checkin", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = painCheckinSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      // Task #269 / #299 — Pathway guard. Originally Rehab-only because the
      // 24h NPRS prompt was a Rehab-pathway feature. Task #299 extends the
      // 24h pain rule across ALL pathways: any pathway can now write a
      // pain check-in and the state-machine `pain24h` trigger picks it up
      // for advance/hold/regress decisions. The Rehab-specific
      // traffic-light queueing branch below remains pathway-gated.
      const profile = await storage.getUserProfile(userId);
      const isRehab = profile?.pathway === "rehab";

      // Ownership check: if the athlete is anchoring this check-in to a
      // specific workout log, that log must belong to them. Without this,
      // any authenticated user could write a check-in tagged with another
      // athlete's workoutLogId and corrupt the unique-key timeline.
      if (parsed.data.workoutLogId != null) {
        const log = await storage.getWorkoutLog(parsed.data.workoutLogId);
        if (!log) return res.status(404).json({ message: "Workout log not found" });
        let ownerId = log.userId ?? null;
        if (!ownerId && log.userProgramId) {
          const up = await storage.getUserProgram(log.userProgramId);
          ownerId = up?.userId ?? null;
        }
        if (ownerId !== userId) return res.status(403).json({ message: "Forbidden" });
      }

      // Defensive: the unique index on (userId, workoutLogId) only fires
      // when workoutLogId is non-null. For ad-hoc entries we still allow
      // multiple inserts so coaches can backfill several missed days.
      // Preserve any in-session level the athlete may have already logged
      // for this workout (Task #269) when overwriting via UPSERT.
      const existing = parsed.data.workoutLogId
        ? await storage.getRehabPainCheckinByWorkout(userId, parsed.data.workoutLogId)
        : null;
      const inSessionLevel = existing?.painDuringSessionLevel ?? null;
      const duringSessionFlag = !!parsed.data.painDuringSession || (inSessionLevel != null && inSessionLevel > 0);
      const checkin = await storage.upsertRehabPainCheckin({
        userId,
        workoutLogId: parsed.data.workoutLogId ?? null,
        painLevel: parsed.data.painLevel,
        painDuringSession: duringSessionFlag,
        painDuringSessionLevel: inSessionLevel,
        notes: parsed.data.notes ?? null,
      });
      // Task #299 — fire-and-forget state-machine evaluation runs for ALL
      // pathways. The pain24h trigger reads the freshly-written check-in
      // and routes advance / hold / regress + sets forcedRestUntil when
      // ≥6/10. Rehab keeps its existing traffic-light queueing below.
      try {
        const { scheduleEvaluation } = await import("./state-machine/scheduler");
        scheduleEvaluation(userId);
      } catch (err) { console.error("[state-machine] schedule on pain-checkin failed:", err); }

      // Non-rehab pathways stop here — they don't have a traffic-light
      // approvals queue. Return the check-in alone.
      if (!isRehab) {
        return res.status(201).json({ checkin, decision: null, approvalSuggestionId: null });
      }

      const { decideNextSession } = await import("./rehab-progression");
      const decision = decideNextSession(checkin);

      // Task #269 — Push every traffic-light tier (Green / Yellow / Red)
      // into the coach's approvals queue so the coach signs off on the
      // next-session prescription before the athlete starts it.
      // Advisor-only by design — these rows have no weight/rep target,
      // they represent a load adjustment recommendation (advance /
      // hold / regress + active recovery).
      // Idempotent on (coach, client, workoutLogId, exerciseId=0); a
      // higher severity tier dismisses + replaces the existing row so
      // the coach always sees the latest urgency.
      let approvalSuggestionId: number | null = null;
      try {
        // Task #269 — Only queue when this check-in is anchored to a
        // specific workout. Without `workoutLogId` we have no stable
        // dedupe key (every ad-hoc check-in would collapse onto the same
        // (coach, client, exerciseId=0, programExerciseId=null) row and
        // either silently no-op or stomp on an unrelated open suggestion).
        if (parsed.data.workoutLogId != null) {
          const coachRel = await storage.getClientCoach(userId);
          if (coachRel?.coachUserId) {
            const suggestionType = decision.trafficLight === "red"
              ? "pain_rule_red"
              : decision.trafficLight === "yellow"
                ? "pain_rule_yellow"
                : "pain_rule_green";
            const confidenceByTier: Record<string, number> = {
              pain_rule_green: 75,
              pain_rule_yellow: 85,
              pain_rule_red: 95,
            };
            const open = await storage.findOpenSuggestion(
              coachRel.coachUserId,
              userId,
              parsed.data.workoutLogId ?? null,
              0,
            );
            const newPayload = {
              coachUserId: coachRel.coachUserId,
              clientUserId: userId,
              programExerciseId: parsed.data.workoutLogId ?? null,
              exerciseId: 0,
              liftLabel: "Rehab — next session",
              suggestionType,
              currentWeight: null,
              currentReps: null,
              currentSets: null,
              proposedWeight: null,
              proposedReps: null,
              proposedSets: null,
              reasoning: decision.reasoning,
              confidence: confidenceByTier[suggestionType] ?? 80,
              status: "pending" as const,
              edited: false,
              reEvaluateAfter: null,
            };
            if (!open) {
              const created = await storage.createProgressionSuggestion(newPayload);
              approvalSuggestionId = created.id;
            } else {
              // Task #269 — Severity-aware dedupe. If a later check-in
              // changes the tier (e.g. green → yellow, yellow → red, or
              // red → green after recovery) we dismiss the existing row
              // and write a fresh one at the new tier so the coach
              // always sees the latest signal. Same tier reuses the
              // open row (idempotent).
              const openType = open.suggestionType ?? "";
              const tierChanged = openType !== suggestionType
                && (openType === "pain_rule_green" || openType === "pain_rule_yellow" || openType === "pain_rule_red");
              if (tierChanged) {
                await storage.updateProgressionSuggestion(open.id, coachRel.coachUserId, { status: "dismissed" });
                const created = await storage.createProgressionSuggestion(newPayload);
                approvalSuggestionId = created.id;
              } else {
                approvalSuggestionId = open.id;
              }
            }
          }
        }
      } catch (queueErr) {
        // Non-fatal — never block the athlete's check-in if the coach
        // queue write fails. Surface in logs so we can investigate.
        console.error("[rehab] approvals-queue write failed:", queueErr);
      }
      res.status(201).json({ checkin, decision, approvalSuggestionId });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to record pain check-in" });
    }
  });

  // Task #269 — In-session NPRS recorded at the end of a Rehab session.
  // Athlete-only. Upserts into the same rehab_pain_checkins row so the
  // 24-h follow-up can later attach without losing this number.
  const inSessionPainSchema = z.object({
    workoutLogId: z.number().int().positive(),
    painDuringSessionLevel: z.number().int().min(0).max(10),
  });
  app.post("/api/rehab/in-session-pain", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = inSessionPainSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      // Task #269 — Defensive pathway guard. The in-session NPRS prompt
      // is only rendered for athletes on the Rehab pathway, but a user
      // who switches off the rehab pathway between starting + finishing
      // a session could otherwise persist an orphan check-in that would
      // never feed back into a (now non-existent) traffic-light flow.
      const profile = await storage.getUserProfile(userId);
      if (profile?.pathway !== "rehab") {
        return res.status(409).json({ message: "In-session pain logging is only available on the Rehab pathway." });
      }

      const log = await storage.getWorkoutLog(parsed.data.workoutLogId);
      if (!log) return res.status(404).json({ message: "Workout log not found" });
      let ownerId = log.userId ?? null;
      if (!ownerId && log.userProgramId) {
        const up = await storage.getUserProgram(log.userProgramId);
        ownerId = up?.userId ?? null;
      }
      if (ownerId !== userId) return res.status(403).json({ message: "Forbidden" });

      const checkin = await storage.recordInSessionPain(
        userId,
        parsed.data.workoutLogId,
        parsed.data.painDuringSessionLevel,
      );
      const { decideNextSession } = await import("./rehab-progression");
      res.status(201).json({ checkin, decision: decideNextSession(checkin) });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to record in-session pain" });
    }
  });

  app.get("/api/rehab/pain-checkins", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      const list = await storage.getRehabPainCheckins(userId, { limit });
      res.json(list);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load pain check-ins" });
    }
  });

  // GET /api/rehab/next-session-decision — athlete dashboard reads this
  // to render the next-session card (load %, reasoning, rest days). Also
  // bundles a `pendingPrompt` flag so the dashboard can surface the
  // 24-h prompt when the most recent completed workout is 18-30h old
  // and no check-in is on file yet.
  app.get("/api/rehab/next-session-decision", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const isRehab = profile?.pathway === "rehab";
      const latest = await storage.getLatestRehabPainCheckin(userId);
      const { decideNextSession } = await import("./rehab-progression");
      const decision = decideNextSession(latest);

      // Compute pending-prompt window. We surface the prompt for the most
      // recent completed workout log when the athlete hasn't logged a
      // pain score for it AND the session ended ≥ 18 hours ago AND ≤ 48
      // hours ago (slightly wider than 24h so the prompt has a usable
      // window even with timezone drift / late evening sessions).
      let pendingPrompt: { workoutLogId: number; completedAt: string | Date } | null = null;
      if (isRehab) {
        const active = await storage.getActiveUserProgram(userId);
        if (active) {
          const logs = await storage.getWorkoutLogs(active.id);
          const lastCompleted = logs.find(l => l.completedAt);
          if (lastCompleted?.completedAt) {
            const ageMs = Date.now() - new Date(lastCompleted.completedAt).getTime();
            const minMs = 18 * 3600 * 1000;
            const maxMs = 48 * 3600 * 1000;
            // Task #269 — A row may already exist for this workout from
            // the in-session NPRS write (painLevel = -1 sentinel). That
            // does NOT count as a 24h follow-up — only treat the prompt
            // as cleared when an actual non-negative painLevel is on
            // file. Otherwise we'd silently skip the 24h prompt for any
            // athlete who logged in-session pain at workout end.
            const has24hLogged = latest?.workoutLogId === lastCompleted.id
              && (latest?.painLevel ?? -1) >= 0;
            if (!has24hLogged && ageMs >= minMs && ageMs <= maxMs) {
              pendingPrompt = {
                workoutLogId: lastCompleted.id,
                completedAt: lastCompleted.completedAt,
              };
            }
          }
        }
      }

      res.json({ pathway: profile?.pathway || null, isRehab, decision, pendingPrompt });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to compute next-session decision" });
    }
  });

  app.get("/api/rehab/acl-gate", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const tests = await storage.getAclTestResults(userId);
      const { computeAclGate } = await import("./rehab-progression");
      const gate = computeAclGate(!!profile?.aclProtocol, tests);
      res.json({ gate, tests });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load ACL gate" });
    }
  });

  // ── Coach-facing rehab endpoints ────────────────────────────────────

  // Task #268 — coach intake for squat-coaching anthropometry. Stored on
  // the athlete's user_profiles row so the form-audit pipeline can pick
  // up femur:torso ratio without an extra join. Lengths are in inches.
  // Sending null clears the value.
  const anthropometrySchema = z.object({
    femurLengthIn: z.number().min(8).max(40).nullable().optional(),
    torsoLengthIn: z.number().min(8).max(40).nullable().optional(),
    tibiaLengthIn: z.number().min(8).max(40).nullable().optional(),
  });

  // Task #271 — Coach-side editor for cardiometabolic safety flags. Mirrors
  // the anthropometry PATCH pattern: re-spread the existing profile so the
  // upsert doesn't blank unrelated columns. The athlete sets these from the
  // Cardio settings panel; coaches need to be able to set them during
  // intake before the athlete logs in.
  const healthFlagsSchema = z.object({
    hasHypertension: z.boolean().optional(),
    hasType2Diabetes: z.boolean().optional(),
  });
  // Athlete-self health flags (Task #271). Dedicated PATCH so the cardio
  // settings page can update HTN/T2D without round-tripping the entire
  // user-profile row — the prior approach (POST /api/profile with a
  // re-spread payload) created a clobber risk if local state hadn't
  // hydrated from /api/profile before the user clicked Save.
  app.get("/api/profile/health-flags", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user?.claims?.sub;
      if (!userId) return res.status(401).json({ message: "Unauthenticated" });
      const profile = await storage.getUserProfile(userId);
      res.json({
        hasHypertension: !!profile?.hasHypertension,
        hasType2Diabetes: !!profile?.hasType2Diabetes,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load health flags" });
    }
  });
  app.patch("/api/profile/health-flags", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user?.claims?.sub;
      if (!userId) return res.status(401).json({ message: "Unauthenticated" });
      const parsed = healthFlagsSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const existing = await storage.getUserProfile(userId);
      const base: InsertUserProfile = existing
        ? (() => {
            const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = existing;
            return { ...rest, userId };
          })()
        : { userId };
      const updated = await storage.upsertUserProfile({
        ...base,
        ...(parsed.data.hasHypertension !== undefined ? { hasHypertension: parsed.data.hasHypertension } : {}),
        ...(parsed.data.hasType2Diabetes !== undefined ? { hasType2Diabetes: parsed.data.hasType2Diabetes } : {}),
      });
      res.json({
        ok: true,
        hasHypertension: !!updated.hasHypertension,
        hasType2Diabetes: !!updated.hasType2Diabetes,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to save health flags" });
    }
  });

  app.get("/api/coach/clients/:clientId/health-flags", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const profile = await storage.getUserProfile(clientId);
      res.json({
        hasHypertension: !!profile?.hasHypertension,
        hasType2Diabetes: !!profile?.hasType2Diabetes,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load health flags" });
    }
  });
  app.patch("/api/coach/clients/:clientId/health-flags", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const parsed = healthFlagsSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const existing = await storage.getUserProfile(clientId);
      const base: InsertUserProfile = existing
        ? (() => {
            const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = existing;
            return { ...rest, userId: clientId };
          })()
        : { userId: clientId };
      const updated = await storage.upsertUserProfile({
        ...base,
        ...(parsed.data.hasHypertension !== undefined ? { hasHypertension: parsed.data.hasHypertension } : {}),
        ...(parsed.data.hasType2Diabetes !== undefined ? { hasType2Diabetes: parsed.data.hasType2Diabetes } : {}),
      });
      res.json({
        ok: true,
        hasHypertension: !!updated.hasHypertension,
        hasType2Diabetes: !!updated.hasType2Diabetes,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to save health flags" });
    }
  });

  app.get("/api/coach/clients/:clientId/anthropometry", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const profile = await storage.getUserProfile(clientId);
      const femur = profile?.femurLengthIn ?? null;
      const torso = profile?.torsoLengthIn ?? null;
      const tibia = profile?.tibiaLengthIn ?? null;
      const ratio = femur != null && torso != null && torso > 0
        ? +(femur / torso).toFixed(2)
        : null;
      res.json({
        femurLengthIn: femur,
        torsoLengthIn: torso,
        tibiaLengthIn: tibia,
        femurTorsoRatio: ratio,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load anthropometry" });
    }
  });

  app.patch("/api/coach/clients/:clientId/anthropometry", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const parsed = anthropometrySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      // Mirror the acl-protocol handler: re-spread the existing profile so
      // upsertUserProfile (which overwrites every column it receives) does
      // not blank unrelated fields.
      const existing = await storage.getUserProfile(clientId);
      const base: InsertUserProfile = existing
        ? (() => {
            const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = existing;
            return { ...rest, userId: clientId };
          })()
        : { userId: clientId };
      const updated = await storage.upsertUserProfile({
        ...base,
        ...(parsed.data.femurLengthIn !== undefined ? { femurLengthIn: parsed.data.femurLengthIn } : {}),
        ...(parsed.data.torsoLengthIn !== undefined ? { torsoLengthIn: parsed.data.torsoLengthIn } : {}),
        ...(parsed.data.tibiaLengthIn !== undefined ? { tibiaLengthIn: parsed.data.tibiaLengthIn } : {}),
      });
      const ratio = updated.femurLengthIn != null && updated.torsoLengthIn != null && updated.torsoLengthIn > 0
        ? +(updated.femurLengthIn / updated.torsoLengthIn).toFixed(2)
        : null;
      res.json({
        ok: true,
        femurLengthIn: updated.femurLengthIn ?? null,
        torsoLengthIn: updated.torsoLengthIn ?? null,
        tibiaLengthIn: updated.tibiaLengthIn ?? null,
        femurTorsoRatio: ratio,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to save anthropometry" });
    }
  });

  app.patch("/api/coach/clients/:clientId/acl-protocol", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const enabled = !!req.body?.enabled;
      // upsertUserProfile preserves the rest of the profile (it loads
      // existing → spreads new fields). Drop the auto-generated columns
      // so the spread matches InsertUserProfile's shape.
      const existing = await storage.getUserProfile(clientId);
      const base: InsertUserProfile = existing
        ? (() => {
            const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = existing;
            return { ...rest, userId: clientId };
          })()
        : { userId: clientId };
      const updated = await storage.upsertUserProfile({
        ...base,
        aclProtocol: enabled,
      });
      res.json({ ok: true, aclProtocol: updated?.aclProtocol ?? enabled });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to toggle ACL protocol" });
    }
  });

  const aclTestSchema = z.object({
    lsiPercent: z.number().min(0).max(200).nullable().optional(),
    hopTestType: z.string().max(120).optional(),
    hqRatioPercent: z.number().min(0).max(200).nullable().optional(),
    notes: z.string().max(2000).optional(),
  });

  app.post("/api/coach/clients/:clientId/acl-tests", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const parsed = aclTestSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      // Require at least one numeric value — empty rows aren't useful.
      if (parsed.data.lsiPercent == null && parsed.data.hqRatioPercent == null) {
        return res.status(400).json({ message: "Enter LSI %, H:Q ratio %, or both." });
      }
      const test = await storage.createAclTestResult({
        userId: clientId,
        coachUserId: coachId,
        lsiPercent: parsed.data.lsiPercent ?? null,
        hopTestType: parsed.data.hopTestType ?? null,
        hqRatioPercent: parsed.data.hqRatioPercent ?? null,
        notes: parsed.data.notes ?? null,
      });
      const profile = await storage.getUserProfile(clientId);
      const tests = await storage.getAclTestResults(clientId);
      const { computeAclGate } = await import("./rehab-progression");
      const gate = computeAclGate(!!profile?.aclProtocol, tests);
      res.status(201).json({ test, gate });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to record ACL test" });
    }
  });

  app.get("/api/coach/clients/:clientId/acl-tests", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const tests = await storage.getAclTestResults(clientId);
      const profile = await storage.getUserProfile(clientId);
      const { computeAclGate } = await import("./rehab-progression");
      const gate = computeAclGate(!!profile?.aclProtocol, tests);
      res.json({ tests, gate, aclProtocol: !!profile?.aclProtocol });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load ACL tests" });
    }
  });

  // GET coach view of an athlete's rehab progression — pain history +
  // current next-session decision. Used by the rehab section of the
  // coach client detail page. Task #269 also surfaces the rehab sub-pathway
  // (rehabPathway) so the DRA tracker card knows whether to render.
  app.get("/api/coach/clients/:clientId/rehab-progression", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const profile = await storage.getUserProfile(clientId);
      const checkins = await storage.getRehabPainCheckins(clientId, { limit: 20 });
      const latest = checkins[0];
      const { decideNextSession } = await import("./rehab-progression");
      const decision = decideNextSession(latest);
      res.json({
        pathway: profile?.pathway || null,
        isRehab: profile?.pathway === "rehab",
        rehabPathway: profile?.rehabPathway ?? null,
        draPhase: profile?.draPhase ?? null,
        checkins,
        decision,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load rehab progression" });
    }
  });

  // ── Task #269 — Rehab sub-pathway + DRA phase tracker ─────────────────

  const rehabPathwaySchema = z.object({
    rehabPathway: z.enum(["none", "post-acl", "postpartum-dra", "general"]),
  });

  // PATCH coach sets the athlete's rehab sub-pathway. Selecting
  // "post-acl" also forces aclProtocol on (handled by storage); selecting
  // "postpartum-dra" auto-enrols the athlete at Phase 1 if no phase set.
  app.patch("/api/coach/clients/:clientId/rehab-pathway", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const parsed = rehabPathwaySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      // Task #269 — Block sub-pathway assignment on athletes whose
      // top-level pathway is set to something other than "rehab" (avoids
      // orphan post-acl/postpartum-dra rows on aesthetics athletes).
      // Missing profile is allowed — upsertRehabPathway will create one.
      // "none" is always allowed so coaches can clear stale state.
      if (parsed.data.rehabPathway !== "none") {
        const target = await storage.getUserProfile(clientId);
        if (target && target.pathway && target.pathway !== "rehab") {
          return res.status(409).json({ message: "Athlete must be on the Rehab pathway before assigning a rehab sub-pathway." });
        }
      }

      const updated = await storage.upsertRehabPathway(clientId, parsed.data.rehabPathway);
      // Auto-enrolment: first time we flip to postpartum-dra, set Phase 1
      // and write the audit trail entry. Subsequent toggles (off → on)
      // preserve any existing phase.
      if (parsed.data.rehabPathway === "postpartum-dra" && (updated?.draPhase ?? null) == null) {
        await storage.setDraPhase(clientId, 1);
        await storage.recordDraPhaseChange({
          userId: clientId,
          recordedBy: coachId,
          fromPhase: null,
          toPhase: 1,
          action: "set",
          criteriaConfirmed: null,
          note: "Auto-enrolled at Phase 1 on pathway flip.",
        });
      }
      const fresh = await storage.getUserProfile(clientId);
      res.json({
        ok: true,
        rehabPathway: fresh?.rehabPathway ?? null,
        draPhase: fresh?.draPhase ?? null,
        aclProtocol: !!fresh?.aclProtocol,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to set rehab pathway" });
    }
  });

  const draPhaseActionSchema = z.object({
    action: z.enum(["set", "promote", "regress"]),
    toPhase: z.number().int().min(1).max(4),
    criteriaConfirmed: z.object({
      noDoming:            z.boolean().optional(),
      controlledIap:       z.boolean().optional(),
      noSymptomRegression: z.boolean().optional(),
    }).optional(),
    note: z.string().max(2000).optional(),
  });

  app.post("/api/coach/clients/:clientId/dra-phase", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const parsed = draPhaseActionSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });

      const profile = await storage.getUserProfile(clientId);
      const fromPhase = profile?.draPhase ?? null;
      const { evaluateDraPromotion, getDraPhase } = await import("./rehab-progression");

      // Task #269 — Pathway guard. The DRA tracker only makes sense for
      // athletes on the postpartum-DRA sub-pathway. The UI hides the
      // tracker for any other pathway, but a coach who calls this route
      // directly (or whose client got switched off the pathway between
      // page-load and submit) should be rejected so we don't leave
      // orphan phase numbers / audit rows on a non-DRA athlete.
      if (profile?.rehabPathway !== "postpartum-dra") {
        return res.status(409).json({
          message: "Athlete is not on the postpartum-DRA pathway. Switch their sub-pathway first.",
        });
      }

      // Promotion guard: must move strictly up by exactly one phase AND
      // pass the criteria checklist. Other actions (set / regress) skip
      // the checklist but still validate the bounds.
      if (parsed.data.action === "promote") {
        if (fromPhase == null) return res.status(400).json({ message: "Athlete has no current DRA phase to promote from. Set Phase 1 first." });
        if (parsed.data.toPhase !== fromPhase + 1) return res.status(400).json({ message: "Promotions advance exactly one phase at a time." });
        const evalResult = evaluateDraPromotion(fromPhase, parsed.data.criteriaConfirmed ?? {});
        if (!evalResult.eligible) return res.status(400).json({ message: "Promotion criteria not met", missing: evalResult.missing });
      }
      if (parsed.data.action === "regress" && fromPhase != null && parsed.data.toPhase >= fromPhase) {
        return res.status(400).json({ message: "Regress must drop to a lower phase." });
      }
      if (parsed.data.action === "set") {
        if (parsed.data.toPhase < 1 || parsed.data.toPhase > 4) {
          return res.status(400).json({ message: "toPhase must be 1-4." });
        }
        // Task #269 — `set` is intentionally narrow: it's the
        // initialization/recovery path (no current phase yet), or it
        // re-asserts the same phase. Any upward jump (e.g. straight to
        // Phase 3) must go through `promote` so the criteria checklist
        // is enforced. Downward moves use `regress`. This prevents the
        // criteria gate from being bypassed by sending action="set".
        if (fromPhase != null && parsed.data.toPhase > fromPhase) {
          return res.status(400).json({
            message: "Use action=\"promote\" to advance phases — set cannot skip the criteria checklist.",
          });
        }
        if (fromPhase != null && parsed.data.toPhase < fromPhase) {
          return res.status(400).json({
            message: "Use action=\"regress\" to drop a phase.",
          });
        }
      }
      if (!getDraPhase(parsed.data.toPhase)) return res.status(400).json({ message: "Unknown phase" });

      await storage.setDraPhase(clientId, parsed.data.toPhase);
      const record = await storage.recordDraPhaseChange({
        userId: clientId,
        recordedBy: coachId,
        fromPhase,
        toPhase: parsed.data.toPhase,
        action: parsed.data.action,
        criteriaConfirmed: parsed.data.criteriaConfirmed ?? null,
        note: parsed.data.note ?? null,
      });
      const fresh = await storage.getUserProfile(clientId);
      res.status(201).json({
        ok: true,
        draPhase: fresh?.draPhase ?? null,
        record,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to update DRA phase" });
    }
  });

  app.get("/api/coach/clients/:clientId/dra-phase", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const profile = await storage.getUserProfile(clientId);
      const history = await storage.getDraPhaseHistory(clientId, { limit: 30 });
      const { DRA_PHASES, getDraPhase } = await import("./rehab-progression");
      const currentDef = getDraPhase(profile?.draPhase ?? null);
      res.json({
        rehabPathway: profile?.rehabPathway ?? null,
        draPhase: profile?.draPhase ?? null,
        draPhaseUpdatedAt: profile?.draPhaseUpdatedAt ?? null,
        currentDef,
        phases: DRA_PHASES,
        history,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load DRA phase" });
    }
  });

  // Athlete-facing DRA card. Returns enrolment + current phase + the
  // do/don't lists. Always 200 even when the athlete isn't enrolled —
  // the UI hides the card when `enrolled === false`.
  app.get("/api/rehab/dra-phase", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const { getDraPhase, DRA_PHASES } = await import("./rehab-progression");
      const enrolled = profile?.rehabPathway === "postpartum-dra" && (profile?.draPhase ?? null) != null;
      const currentDef = enrolled ? getDraPhase(profile?.draPhase ?? null) : null;
      // Task #269 — Flatten the response so the athlete dashboard card
      // can read `label`, `entryGoal`, `allowedFamilies`, `avoidFamilies`
      // directly without having to reach into `currentDef`. Keep the
      // raw `currentDef` + `phases` fields too so any other consumer
      // (or a future "all phases" picker) still has access to them.
      res.json({
        enrolled,
        rehabPathway: profile?.rehabPathway ?? null,
        draPhase: profile?.draPhase ?? null,
        label: currentDef?.label ?? null,
        entryGoal: currentDef?.entryGoal ?? null,
        allowedFamilies: currentDef?.allowedFamilies ?? [],
        avoidFamilies: currentDef?.avoidFamilies ?? [],
        currentDef,
        phases: DRA_PHASES,
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load DRA phase" });
    }
  });

  // ─── Supplements CRUD ───
  // UTC-day helpers used to compute adherence stats consistently with `logDate`
  // strings (which are written as `new Date().toISOString().split("T")[0]`).
  const ymdUTC = (d: Date) => d.toISOString().split("T")[0];
  const todayUTC = () => {
    const t = new Date();
    t.setUTCHours(0, 0, 0, 0);
    return t;
  };
  const addDaysUTC = (base: Date, delta: number) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + delta);
    return d;
  };
  // Walks back from today (or yesterday if today not yet logged) and counts
  // consecutive days of doses. Yesterday-fallback prevents the streak from
  // resetting before the athlete has logged today.
  const computeSupplementStreak = (taken: Set<string>): number => {
    const today = todayUTC();
    const todayStr = ymdUTC(today);
    let cursor: Date;
    if (taken.has(todayStr)) {
      cursor = today;
    } else {
      const yesterday = addDaysUTC(today, -1);
      if (taken.has(ymdUTC(yesterday))) cursor = yesterday;
      else return 0;
    }
    let streak = 0;
    while (taken.has(ymdUTC(cursor))) {
      streak++;
      cursor = addDaysUTC(cursor, -1);
    }
    return streak;
  };
  const countTakenInWindow = (taken: Set<string>, days: number): number => {
    const today = todayUTC();
    let n = 0;
    for (let i = 0; i < days; i++) {
      if (taken.has(ymdUTC(addDaysUTC(today, -i)))) n++;
    }
    return n;
  };
  const buildHistoryWindow = (taken: Set<string>, days: number) => {
    const today = todayUTC();
    const out: { date: string; taken: boolean }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = addDaysUTC(today, -i);
      const s = ymdUTC(d);
      out.push({ date: s, taken: taken.has(s) });
    }
    return out;
  };

  // We compute streak from a 2-year lookup so the value isn't artificially
  // clipped by the 7-day / 30-day / 90-day adherence-window choices. Anything
  // beyond 2 years rolls up into "730+" on the frontend — vanishingly rare in
  // practice and still cheap (one supplement = at most ~730 rows).
  const STREAK_LOOKUP_DAYS = 730;

  // Builds the dosing context for a given user: body weight in kg, lean
  // body mass in kg (when known), and whether today is a training day per
  // the user's weekly pattern. Returns null pieces when data is missing so
  // the dosing engine can short-circuit and the UI can prompt for inputs.
  async function buildDosingContext(userId: string) {
    const profile = await storage.getUserProfile(userId);
    const weightLb = profile?.currentWeightLb ?? null;
    const ffmLb = profile?.fatFreeMassLb ?? null;
    const bodyWeightKg = weightLb && weightLb > 0 ? lbToKg(weightLb) : null;
    const leanBodyMassKg = ffmLb && ffmLb > 0 ? lbToKg(ffmLb) : null;
    const pattern: boolean[] = Array.isArray(profile?.trainingDayPattern) && profile?.trainingDayPattern.length === 7
      ? profile?.trainingDayPattern as boolean[]
      : [true, true, true, true, false, true, false];
    // Mon=0..Sun=6 in our trainingDayPattern; JS getUTCDay returns Sun=0..Sat=6
    const jsDay = new Date().getUTCDay();
    const monIndex = (jsDay + 6) % 7;
    const isTrainingDayToday = !!pattern[monIndex];
    const nextWorkoutAt = await resolveNextWorkoutAt(userId, pattern);
    return { bodyWeightKg, leanBodyMassKg, isTrainingDayToday, nextWorkoutAt };
  }

  // Resolves the next scheduled training instance for an athlete so the
  // dosing engine can emit pre-workout timing relative to the actual
  // session (caffeine 30–45 min before, citrulline ~60 min before).
  // Preference order:
  //   1. Earliest confirmed coach_session with scheduledAt > now (real
  //      booked sessions take priority over self-scheduled patterns).
  //   2. Otherwise the next true day in the user's trainingDayPattern,
  //      defaulted to 17:00 local-clock as a sensible "after work" slot.
  // Returns an ISO timestamp or null when no session is on the calendar.
  async function resolveNextWorkoutAt(userId: string, pattern: boolean[]): Promise<string | null> {
    const now = new Date();
    // Look two weeks out so we cover anyone with a once-a-week pattern.
    const horizon = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const upcoming = await storage.getUpcomingSessionsForReminder(now, horizon);
    const mine = upcoming
      .filter((s) => s.athleteUserId === userId && s.scheduledAt && s.scheduledAt.getTime() > now.getTime())
      .sort((a, b) => (a.scheduledAt!.getTime() - b.scheduledAt!.getTime()));
    if (mine.length > 0) return mine[0]!.scheduledAt!.toISOString();

    // Fall back: scan forward up to 7 days for the next training-day
    // flag in the pattern, anchor at 5pm. We start at *today* so a
    // training day that hasn't reached 5pm yet still counts as "next".
    for (let offset = 0; offset < 8; offset++) {
      const candidate = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
      const monIdx = ((candidate.getDay() + 6) % 7);
      if (!pattern[monIdx]) continue;
      candidate.setHours(17, 0, 0, 0);
      if (candidate.getTime() > now.getTime()) return candidate.toISOString();
    }
    return null;
  }

  // Computes the dosing payload for one user_supplements row given an
  // already-resolved dosing context. Returns null for free-form rows or
  // when body weight is missing.
  function dosingFor(
    s: { supplementKey: string | null; loadingStartDate: string | null; overrideDailyDoseG: number | null },
    ctx: { bodyWeightKg: number | null; leanBodyMassKg: number | null; isTrainingDayToday: boolean; nextWorkoutAt: string | null },
    todayStr: string,
  ) {
    return computeDosing({
      supplementKey: (s.supplementKey ?? null) as SupplementKey | null,
      bodyWeightKg: ctx.bodyWeightKg,
      leanBodyMassKg: ctx.leanBodyMassKg,
      isTrainingDayToday: ctx.isTrainingDayToday,
      nextWorkoutAt: ctx.nextWorkoutAt,
      loadingDaysElapsed: loadingDaysElapsedFromDate(s.loadingStartDate ?? null, todayStr),
      overrideDailyDoseG: s.overrideDailyDoseG ?? null,
    });
  }

  // ── Task #381 — Cross-domain proposed updates ─────────────────────
  app.get("/api/proposals", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const status = String(req.query.status ?? "pending");
    const list = status === "all"
      ? await storage.listAllPlanProposals(userId, { limit: 50 })
      : await storage.listPendingPlanProposals(userId);
    res.json(list);
  });

  // Atomic multi-bundle resolve. Selected changes across N bundles commit
  // in a single DB transaction — any guard failure (stale bundle, missing
  // supplement target, etc.) rolls back the entire batch so the athlete
  // never lands in a partially applied state.
  app.post("/api/proposals/resolve-batch", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      bundles: z.array(z.object({
        id: z.number().int(),
        resolution: z.record(z.string(), z.enum(["accepted", "rejected"])),
        note: z.string().optional().nullable(),
      })).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    try {
      const updated = await storage.resolvePlanProposalsBatch(
        userId, `user:${userId}`, parsed.data.bundles,
      );
      res.json(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to resolve proposals";
      res.status(400).json({ message });
    }
  });

  app.post("/api/proposals/:id/resolve", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const id = Number(String(req.params.id));
    if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
    const schema = z.object({
      resolution: z.record(z.string(), z.enum(["accepted", "rejected"])),
      note: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    try {
      const updated = await storage.resolvePlanProposal({
        id, userId,
        resolvedBy: `user:${userId}`,
        resolution: parsed.data.resolution,
        note: parsed.data.note ?? null,
      });
      res.json(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to resolve proposal";
      res.status(400).json({ message });
    }
  });

  // Coach-on-behalf-of-client variant. Mirrors the athlete contract but
  // stamps the resolvedBy field with the coach id so the audit trail
  // distinguishes the two paths.
  app.get("/api/coach/clients/:clientId/proposals", isAuthenticated, async (req, res) => {
    const clientId = String(req.params.clientId);
    const coachId = await authorizeCoachForClient(req, res, clientId);
    if (!coachId) return;
    res.json(await storage.listPendingPlanProposals(clientId));
  });

  app.post("/api/coach/clients/:clientId/proposals/:id/resolve", isAuthenticated, async (req, res) => {
    const clientId = String(req.params.clientId);
    const coachId = await authorizeCoachForClient(req, res, clientId);
    if (!coachId) return;
    const id = Number(String(req.params.id));
    if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
    const schema = z.object({
      resolution: z.record(z.string(), z.enum(["accepted", "rejected"])),
      note: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    try {
      const updated = await storage.resolvePlanProposal({
        id, userId: clientId,
        resolvedBy: `coach:${coachId}`,
        resolution: parsed.data.resolution,
        note: parsed.data.note ?? "Resolved by coach",
      });
      res.json(updated);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to resolve proposal";
      res.status(400).json({ message });
    }
  });

  app.get("/api/supplements", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const items = await storage.getUserSupplements(userId);
    // Pull the streak-lookup window per supplement so we can surface today,
    // last-7 adherence, the back-log picker's recentLogDates (last 7 days),
    // and the current (unclipped) streak in a single round-trip per row.
    const today = todayUTC();
    const sinceDate = ymdUTC(addDaysUTC(today, -(STREAK_LOOKUP_DAYS - 1)));
    const todayStr = ymdUTC(today);
    const sevenAgoStr = ymdUTC(addDaysUTC(today, -6));
    const ctx = await buildDosingContext(userId);
    const enriched = await Promise.all(items.map(async (s) => {
      // Pull the full streak-lookup window once per supplement; from it we
      // derive `takenToday`, `last7Taken`, and an unclipped `currentStreak`
      // without any extra round-trips.
      const logs = await storage.getSupplementLogs(s.id, sinceDate);
      const takenSet = new Set(logs.map(l => l.logDate));
      const recentLogDates = Array.from(takenSet)
        .filter(d => d >= sevenAgoStr)
        .sort();
      return {
        ...s,
        takenToday: takenSet.has(todayStr),
        recentLogDates,
        last7Taken: countTakenInWindow(takenSet, 7),
        currentStreak: computeSupplementStreak(takenSet),
        // Computed weight-based dose for canonical rows. Null when the row
        // is free-form or body weight is not on file — the UI handles both.
        dosing: dosingFor(s, ctx, todayStr),
      };
    }));
    res.json(enriched);
  });

  // Surfaces the dosing context (body weight on file, training-day-today)
  // so UIs can render an "add weight to enable dosing" hint without
  // pulling the full /api/profile payload. Returned alongside a slim
  // catalog of canonical supplements so the editor can offer a picker.
  app.get("/api/supplements/dosing-context", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const ctx = await buildDosingContext(userId);
    res.json({
      hasBodyWeight: ctx.bodyWeightKg != null,
      bodyWeightKg: ctx.bodyWeightKg,
      leanBodyMassKg: ctx.leanBodyMassKg,
      isTrainingDayToday: ctx.isTrainingDayToday,
      nextWorkoutAt: ctx.nextWorkoutAt,
      catalog: SUPPLEMENT_CATALOG,
    });
  });

  // Per-supplement adherence history: returns one entry per UTC day for the
  // requested window so the client can render a calendar / sparkline. Always
  // ordered oldest → newest. `days` is clamped to [7, 365]. Streak is always
  // computed from the wider STREAK_LOOKUP_DAYS window so it isn't truncated
  // when the user picks a shorter visual range.
  app.get("/api/supplements/:id/history", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const id = Number(String(req.params.id));
    if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
    const existing = await storage.getUserSupplement(id);
    if (!existing || existing.userId !== userId) {
      return res.status(404).json({ message: "Not found" });
    }
    const rawDays = Number(req.query.days ?? 90);
    const days = Math.min(365, Math.max(7, Number.isFinite(rawDays) ? Math.floor(rawDays) : 90));
    const today = todayUTC();
    const lookupDays = Math.max(days, STREAK_LOOKUP_DAYS);
    const sinceDate = ymdUTC(addDaysUTC(today, -(lookupDays - 1)));
    const logs = await storage.getSupplementLogs(id, sinceDate);
    const takenSet = new Set(logs.map(l => l.logDate));
    const window = buildHistoryWindow(takenSet, days);
    res.json({
      supplementId: id,
      days,
      windowStart: window[0]?.date ?? sinceDate,
      windowEnd: window[window.length - 1]?.date ?? ymdUTC(today),
      takenInWindow: window.filter(d => d.taken).length,
      currentStreak: computeSupplementStreak(takenSet),
      last7Taken: countTakenInWindow(takenSet, 7),
      last30Taken: countTakenInWindow(takenSet, 30),
      history: window,
    });
  });

  app.post("/api/supplements", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const parsed = insertUserSupplementSchema.safeParse({ ...req.body, userId });
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    // Auto-stamp loadingStartDate to today when the row is a creatine /
    // beta-alanine entry that doesn't already have one — that's how the
    // engine knows when the loading window started so it can flip to
    // maintenance when the window expires.
    const data = { ...parsed.data } as typeof parsed.data & { loadingStartDate?: string };
    if (
      (data.supplementKey === "creatine" || data.supplementKey === "beta_alanine") &&
      !data.loadingStartDate
    ) {
      data.loadingStartDate = new Date().toISOString().split("T")[0];
    }
    const created = await storage.createUserSupplement(data);
    res.json(created);
  });

  app.patch("/api/supplements/:id", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const id = Number(String(req.params.id));
    const existing = await storage.getUserSupplement(id);
    if (!existing || existing.userId !== userId) return res.status(404).json({ message: "Not found" });
    const updateSchema = z.object({
      name: z.string().min(1).max(120).optional(),
      dose: z.string().max(60).nullish(),
      schedule: z.string().max(60).nullish(),
      timing: z.string().max(120).nullish(),
      notes: z.string().max(500).nullish(),
      isActive: z.boolean().optional(),
      // Task #272 — canonical type + dosing override. supplementKey can be
      // explicitly cleared by sending null. overrideDailyDoseG cleared by
      // sending null as well; the engine reverts to the formula default.
      supplementKey: supplementKeyEnum.nullable().optional(),
      loadingStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").nullable().optional(),
      overrideDailyDoseG: z.number().min(0).max(100).nullable().optional(),
      overrideReason: z.string().max(500).nullable().optional(),
      // Task #401 — per-intake scheduling. Allow editing for both catalog and
      // custom entries so any supplement can flow through the timeline.
      catalogKey: z.string().min(1).max(80).nullable().optional(),
      dosageAmount: z.number().min(0).max(100000).nullable().optional(),
      dosageUnit: z.string().max(20).nullable().optional(),
      frequencyPerDay: z.number().int().min(1).max(8).nullable().optional(),
      timingRule: z.object({
        type: z.enum(["clock", "preWorkout", "postWorkout", "preSleep", "withMeal"]),
        offsetMin: z.number().int().min(0).max(720).optional(),
        clockTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        mealAnchor: z.enum(["breakfast", "lunch", "dinner"]).optional(),
      }).nullable().optional(),
    }).strict();
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid update", errors: parsed.error.flatten() });
    const data: Partial<UserSupplement> = { ...parsed.data };
    // When the user (self) sets/changes their own override, stamp the
    // audit trail. Coach overrides go through the coach route below.
    if ("overrideDailyDoseG" in parsed.data) {
      data.overrideSetBy = `user:${userId}`;
      data.overrideSetAt = new Date();
    }
    const updated = await storage.updateUserSupplement(id, userId, data);
    res.json(updated);
  });

  app.delete("/api/supplements/:id", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    await storage.deleteUserSupplement(Number(String(req.params.id)), userId);
    res.json({ success: true });
  });

  app.post("/api/supplements/:id/log", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const id = Number(String(req.params.id));
    if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
    const existing = await storage.getUserSupplement(id);
    if (!existing || existing.userId !== userId) return res.status(404).json({ message: "Not found" });

    const today = new Date().toISOString().split("T")[0];
    // Allow back-logging up to 6 days before today (7-day window inclusive of today).
    const earliest = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000)
      .toISOString().split("T")[0];

    const bodySchema = z.object({
      logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date").optional(),
    });
    const parsed = bodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ message: "Invalid date" });
    }
    const logDate = parsed.data.logDate ?? today;
    // Verify the YYYY-MM-DD string corresponds to a real calendar date
    // (e.g. rejects 2026-02-30) by round-tripping through UTC.
    const parsedDate = new Date(`${logDate}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().split("T")[0] !== logDate) {
      return res.status(400).json({ message: "Invalid date" });
    }
    if (logDate > today) {
      return res.status(400).json({ message: "Cannot log a future date" });
    }
    if (logDate < earliest) {
      return res.status(400).json({ message: "Can only back-log within the last 7 days" });
    }

    try {
      const log = await storage.logSupplementTaken({ userSupplementId: id, userId, logDate });
      if (log) return res.json({ logged: true, logDate });
      const isToday = logDate === today;
      return res.status(200).json({
        logged: false,
        alreadyLogged: true,
        logDate,
        message: isToday ? "Already logged today" : `Already logged on ${logDate}`,
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to log supplement";
      res.status(500).json({ message });
    }
  });

  // ── Task #401 — Catalog + per-intake timeline ─────────────────────
  // Curated supplement catalog. Returned in alphabetical order so the
  // editor can render a search-as-you-type picker without sorting.
  app.get("/api/supplements/catalog", isAuthenticated, async (_req, res) => {
    const rows = await storage.getSupplementCatalog();
    res.json(rows);
  });

  // Single evidence card payload (mechanism, grade, dose, contraindications,
  // citations, default timing rule). Used by the per-supplement drawer.
  app.get("/api/supplements/catalog/:key", isAuthenticated, async (req, res) => {
    const row = await storage.getSupplementCatalogEntry(String(req.params.key));
    if (!row) return res.status(404).json({ message: "Not found" });
    res.json(row);
  });

  // Add a supplement straight from the catalog. Pre-fills name + dose +
  // timing rule from the catalog defaults, leaving the per-user editor for
  // tweaks. Returns the freshly-created user_supplements row.
  app.post("/api/supplements/from-catalog", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const schema = z.object({
      catalogKey: z.string().min(1).max(80),
      dosageAmount: z.number().min(0).max(100000).optional(),
      dosageUnit: z.string().max(20).optional(),
      frequencyPerDay: z.number().int().min(1).max(8).optional(),
      timingRule: z.object({
        type: z.enum(["clock", "preWorkout", "postWorkout", "preSleep", "withMeal"]),
        offsetMin: z.number().int().min(0).max(720).optional(),
        clockTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        mealAnchor: z.enum(["breakfast", "lunch", "dinner"]).optional(),
      }).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    const entry = await storage.getSupplementCatalogEntry(parsed.data.catalogKey);
    if (!entry) return res.status(404).json({ message: "Unknown catalog key" });
    const created = await storage.createUserSupplement({
      userId,
      name: entry.name,
      dose: parsed.data.dosageAmount != null
        ? `${parsed.data.dosageAmount} ${parsed.data.dosageUnit ?? entry.typicalDoseUnit ?? ""}`.trim()
        : entry.typicalDoseText,
      schedule: null,
      timing: null,
      notes: null,
      isActive: true,
      supplementKey: entry.defaultSupplementKey ?? null,
      catalogKey: entry.key,
      dosageAmount: parsed.data.dosageAmount ?? entry.typicalDoseAmount ?? null,
      dosageUnit: parsed.data.dosageUnit ?? entry.typicalDoseUnit ?? null,
      frequencyPerDay: parsed.data.frequencyPerDay ?? entry.defaultFrequencyPerDay,
      timingRule: parsed.data.timingRule ?? entry.defaultTimingRule ?? null,
    } as InsertUserSupplement);
    res.json(created);
  });

  // Today's supplement timeline — materialises any missing intake rows for
  // today's anchors (workout start, bedtime, meal slots), fires inbox
  // reminders for any intakes whose scheduledAt is now-or-past + still
  // pending, and returns the merged timeline ordered by clock time.
  app.get("/api/supplements/today", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const today = ymdUTC(todayUTC());
    try {
      const items = await storage.getUserSupplements(userId);
      const { materializeDayIntakes, sweepMissedIntakes } = await import("./supplement-scheduler");
      await materializeDayIntakes(userId, today, items);
      // Stamp prior pending rows that ran past their scheduledAt + grace
      // window as "missed" so 30-day adherence stops accumulating phantom
      // pending counts. Cheap; runs on every page open.
      try { await sweepMissedIntakes(); } catch { /* best-effort */ }
      const intakes = await storage.getSupplementIntakesForDate(userId, today);
      // Inbox reminders for due intakes (signal hash per intake → no
      // re-fire). We fan out asynchronously so the response stays snappy.
      const { emitInsight } = await import("./ai-notifications");
      const now = Date.now();
      const supplementsById = new Map(items.map((s) => [s.id, s] as const));
      for (const intake of intakes) {
        if (intake.status !== "pending") continue;
        if (!intake.scheduledAt || intake.scheduledAt.getTime() > now) continue;
        if (intake.notifiedAt) continue;
        const sup = supplementsById.get(intake.userSupplementId);
        if (!sup) continue;
        const headline = `${sup.name} — time to take ${intake.doseLabel ?? "your dose"}`;
        // Atomic claim eliminates the read-then-insert race: only the
        // request that wins the UPDATE proceeds to emit. The stamp is
        // applied unconditionally so a deduped emit (e.g. an existing
        // recent inbox row from yesterday's signal) does not loop us
        // through the same row on every poll.
        storage.claimSupplementIntakeForNotification(intake.id).then((claimed) => {
          if (!claimed) return;
          return emitInsight(userId, {
            category: "supplements",
            severity: "low",
            headline,
            body: `Tap to log this dose now or skip it. We'll keep you accountable to your stack.`,
            sourceSignal: "Supplement timing scheduler",
            signalHash: `supp-intake:${intake.id}`,
            deepLink: "/supplements",
            payload: { intakeId: intake.id, supplementId: sup.id },
          });
        }).catch(() => { /* swallow */ });
      }
      res.json({
        date: today,
        intakes: intakes.map((i) => {
          const sup = supplementsById.get(i.userSupplementId);
          return {
            id: i.id,
            userSupplementId: i.userSupplementId,
            name: sup?.name ?? "Supplement",
            catalogKey: sup?.catalogKey ?? null,
            scheduledAt: i.scheduledAt,
            takenAt: i.takenAt,
            status: i.status,
            doseLabel: i.doseLabel,
            doseAmount: i.doseAmount,
            doseUnit: i.doseUnit,
          };
        }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load timeline";
      res.status(500).json({ message });
    }
  });

  // Mark an intake taken or skipped. Taking an intake also writes the
  // legacy supplement_logs row for backward compat with the streak engine
  // and the existing creatine page. Skipping just stamps status=skipped.
  app.post("/api/supplements/intake/:id/:action", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const id = Number(String(req.params.id));
    const action = String(req.params.action);
    if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
    if (action !== "take" && action !== "skip") {
      return res.status(400).json({ message: "Invalid action" });
    }
    const intake = await storage.getSupplementIntake(id);
    if (!intake || intake.userId !== userId) return res.status(404).json({ message: "Not found" });
    const status = action === "take" ? "taken" : "skipped";
    const updated = await storage.markSupplementIntake(id, userId, status);
    if (action === "take" && updated) {
      // Backward compat: keep supplementLogs in sync so the existing
      // streak/correlation/dashboard surfaces stay accurate.
      try {
        await storage.logSupplementTaken({
          userSupplementId: intake.userSupplementId,
          userId,
          logDate: intake.scheduledFor,
        });
      } catch { /* unique constraint = already logged */ }
    }
    res.json(updated);
  });

  // 30-day adherence summary across the entire stack. Returns daily
  // totals (taken/skipped/missed/pending) so the UI can render the stacked
  // bar chart without a second round-trip.
  app.get("/api/supplements/adherence", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const rawDays = Number(req.query.days ?? 30);
    const days = Math.min(90, Math.max(7, Number.isFinite(rawDays) ? Math.floor(rawDays) : 30));
    const today = todayUTC();
    const sinceYmd = ymdUTC(addDaysUTC(today, -(days - 1)));
    const intakes = await storage.getSupplementIntakesSince(userId, sinceYmd);
    const byDate = new Map<string, { date: string; taken: number; skipped: number; missed: number; pending: number }>();
    for (let i = days - 1; i >= 0; i--) {
      const d = ymdUTC(addDaysUTC(today, -i));
      byDate.set(d, { date: d, taken: 0, skipped: 0, missed: 0, pending: 0 });
    }
    for (const i of intakes) {
      const bucket = byDate.get(i.scheduledFor);
      if (!bucket) continue;
      if (i.status === "taken") bucket.taken++;
      else if (i.status === "skipped") bucket.skipped++;
      else if (i.status === "missed") bucket.missed++;
      else bucket.pending++;
    }
    const series = Array.from(byDate.values());
    const totalScheduled = series.reduce((acc, d) => acc + d.taken + d.skipped + d.missed + d.pending, 0);
    const totalTaken = series.reduce((acc, d) => acc + d.taken, 0);
    res.json({
      days,
      adherencePct: totalScheduled > 0 ? Math.round((totalTaken / totalScheduled) * 100) : null,
      totalTaken,
      totalScheduled,
      series,
    });
  });

  // Per-user only — refresh insights for the current user's own supplements.
  app.post("/api/supplements/refresh-correlations", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const { computeSupplementCorrelation } = await import("./supplement-correlation");
    const items = await storage.getUserSupplements(userId);
    let updated = 0;
    for (const s of items) {
      try {
        const insight = await computeSupplementCorrelation(userId, s.id);
        await storage.updateUserSupplement(s.id, userId, { insightText: insight, insightUpdatedAt: new Date() });
        if (insight) updated++;
      } catch { /* continue */ }
    }
    res.json({ updated, scanned: items.length });
  });

  // Top supplement insight (highest absolute lift) for surfacing on dashboard.
  app.get("/api/supplements/top-insight", isAuthenticated, async (req, res) => {
    const userId = getUserId(req);
    const items = await storage.getUserSupplements(userId);
    const withInsight = items.filter(s => s.insightText && /[-+]?\d+%/.test(s.insightText));
    if (withInsight.length === 0) return res.json({ insight: null });
    const score = (s: typeof withInsight[number]) => {
      const m = s.insightText?.match(/([-+]?)(\d+)%/);
      return m ? parseInt(m[2], 10) : 0;
    };
    withInsight.sort((a, b) => score(b) - score(a));
    const top = withInsight[0];
    res.json({
      insight: {
        supplementId: top.id,
        supplementName: top.name,
        text: top.insightText,
        updatedAt: top.insightUpdatedAt,
      },
    });
  });

  // ── Task #405 — Goal milestone tracker ────────────────────────────────
  // GET returns every goal for the user with computed progress + milestones.
  // Order: active first (closest-to-completion ranked highest), completed/abandoned last.
  app.get("/api/goals", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { evaluateAndEmitForUser } = await import("./goal-tracker");
      const progress = await evaluateAndEmitForUser(userId);
      progress.sort((a, b) => {
        const sa = a.goal.status === "active" ? 0 : 1;
        const sb = b.goal.status === "active" ? 0 : 1;
        if (sa !== sb) return sa - sb;
        return b.percent - a.percent;
      });
      res.json(progress);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load goals" });
    }
  });

  // Closest-to-completion active goal — surfaced on the home dashboard.
  app.get("/api/goals/closest", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { evaluateAndEmitForUser } = await import("./goal-tracker");
      const progress = await evaluateAndEmitForUser(userId);
      const active = progress.filter(p => p.goal.status === "active");
      if (active.length === 0) return res.json(null);
      active.sort((a, b) => b.percent - a.percent);
      res.json(active[0]);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load closest goal" });
    }
  });

  app.post("/api/goals", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { insertGoalSchema } = await import("@shared/schema");
      const parsed = insertGoalSchema.safeParse({ ...req.body, userId });
      if (!parsed.success) return res.status(400).json({ message: "Invalid goal", errors: parsed.error.flatten() });
      // Direction sanity — block goals where startValue already equals target.
      if (parsed.data.startValue === parsed.data.targetValue) {
        return res.status(400).json({ message: "Start and target values can't match" });
      }
      const { createGoalWithMilestones, evaluateAndEmitForUser } = await import("./goal-tracker");
      const created = await createGoalWithMilestones(parsed.data);
      // Re-evaluate so any milestones the athlete is already past get
      // stamped immediately (e.g. they're already 30% of the way there).
      await evaluateAndEmitForUser(userId);
      res.status(201).json(created);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to create goal" });
    }
  });

  app.delete("/api/goals/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Bad id" });
      const { deleteGoal } = await import("./goal-tracker");
      await deleteGoal(id, userId);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to delete goal" });
    }
  });

  // Coach read-only goals panel for one of their athletes.
  app.get("/api/coach/clients/:clientId/goals", isAuthenticated, async (req, res) => {
    try {
      const clientId = String(req.params.clientId);
      const coachId = await authorizeCoachForClient(req, res, clientId);
      if (!coachId) return;
      const { readProgressForUser } = await import("./goal-tracker");
      const progress = await readProgressForUser(clientId);
      res.json(progress);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed to load client goals" });
    }
  });

  app.get("/api/personal-records", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const allSets = await storage.getAllSetLogs(userId);
      const allExercises = await storage.getExercises();
      const allWorkoutLogs = await storage.getAllWorkoutLogs(userId);
      const exMap = new Map(allExercises.map(e => [e.id, e]));
      const wlMap = new Map(allWorkoutLogs.map(wl => [wl.id, wl]));

      const exercisePRs: Record<number, {
        exercise: { id: number; name: string; muscleGroup: string; equipment: string };
        best1RM: { weight: number; reps: number; e1rm: number; date: string | null } | null;
        best3RM: { weight: number; reps: number; e1rm: number; date: string | null } | null;
        best5RM: { weight: number; reps: number; e1rm: number; date: string | null } | null;
        bestVolume: { weight: number; reps: number; volume: number; date: string | null } | null;
      }> = {};

      const userWorkoutLogIds = new Set(allWorkoutLogs.map(wl => wl.id));

      for (const set of allSets) {
        if (!set.completed || !set.weight || !set.reps || set.weight <= 0) continue;
        if (!userWorkoutLogIds.has(set.workoutLogId)) continue;
        const exercise = exMap.get(set.exerciseId);
        if (!exercise) continue;

        if (!exercisePRs[set.exerciseId]) {
          exercisePRs[set.exerciseId] = {
            exercise: { id: exercise.id, name: exercise.name, muscleGroup: exercise.muscleGroup, equipment: exercise.equipment },
            best1RM: null, best3RM: null, best5RM: null, bestVolume: null,
          };
        }

        const pr = exercisePRs[set.exerciseId];
        const wl = wlMap.get(set.workoutLogId);
        const date = wl?.completedAt ? new Date(wl.completedAt).toISOString().slice(0, 10) : null;
        const e1rmResult = ensemble1RM(set.weight, set.reps);
        const e1rm = e1rmResult ? e1rmResult.estimated1RM : Math.round(set.weight * (1 + set.reps / 30) * 10) / 10;
        const volume = set.weight * set.reps;

        if (!pr.best1RM || e1rm > pr.best1RM.e1rm) {
          pr.best1RM = { weight: set.weight, reps: set.reps, e1rm, date };
        }
        if (set.reps <= 3 && (!pr.best3RM || set.weight > pr.best3RM.weight)) {
          pr.best3RM = { weight: set.weight, reps: set.reps, e1rm, date };
        }
        if (set.reps <= 5 && (!pr.best5RM || set.weight > pr.best5RM.weight)) {
          pr.best5RM = { weight: set.weight, reps: set.reps, e1rm, date };
        }
        if (!pr.bestVolume || volume > pr.bestVolume.volume) {
          pr.bestVolume = { weight: set.weight, reps: set.reps, volume, date };
        }
      }

      res.json(Object.values(exercisePRs));
    } catch (e: any) {
      console.error("PR error:", e);
      res.status(500).json({ message: "Failed to load PRs" });
    }
  });

  app.get("/api/report-card", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const period = (req.query.period as string) || "weekly";
      const now = new Date();
      const startDate = new Date(now);
      if (period === "monthly") {
        startDate.setDate(startDate.getDate() - 30);
      } else {
        startDate.setDate(startDate.getDate() - 7);
      }

      const allLogs = await storage.getAllWorkoutLogs(userId);
      const allSets = await storage.getAllSetLogs(userId);
      const allExercises = await storage.getExercises();
      const bodyEntries = await storage.getBodyCompositionEntries(userId);
      const activeProgram = await storage.getActiveUserProgram(userId);
      const exMap = new Map(allExercises.map(e => [e.id, e]));

      const periodLogs = allLogs.filter(l => l.completedAt && new Date(l.completedAt) >= startDate);
      const prevStart = new Date(startDate);
      if (period === "monthly") prevStart.setDate(prevStart.getDate() - 30);
      else prevStart.setDate(prevStart.getDate() - 7);
      const prevLogs = allLogs.filter(l => l.completedAt && new Date(l.completedAt) >= prevStart && new Date(l.completedAt) < startDate);

      const setsByWorkout = new Map<number, typeof allSets>();
      for (const s of allSets) {
        if (!setsByWorkout.has(s.workoutLogId)) setsByWorkout.set(s.workoutLogId, []);
        setsByWorkout.get(s.workoutLogId)!.push(s);
      }

      let periodVolume = 0, prevVolume = 0, periodSets = 0, completedSets = 0;
      for (const log of periodLogs) {
        const sets = setsByWorkout.get(log.id) || [];
        for (const s of sets) {
          periodSets++;
          if (s.completed) { completedSets++; periodVolume += (s.weight || 0) * (s.reps || 0); }
        }
      }
      for (const log of prevLogs) {
        const sets = setsByWorkout.get(log.id) || [];
        for (const s of sets) {
          if (s.completed) prevVolume += (s.weight || 0) * (s.reps || 0);
        }
      }

      const program = activeProgram ? await storage.getProgram(activeProgram.programId) : null;
      const expectedWorkouts = program ? (period === "monthly" ? program.daysPerWeek * 4 : program.daysPerWeek) : (period === "monthly" ? 16 : 4);
      const adherenceRate = Math.min(100, Math.round((periodLogs.length / Math.max(1, expectedWorkouts)) * 100));
      const setCompletionRate = periodSets > 0 ? Math.round((completedSets / periodSets) * 100) : 0;
      const volumeChange = prevVolume > 0 ? Math.round(((periodVolume - prevVolume) / prevVolume) * 100) : 0;

      const letterGrade = (pct: number) => pct >= 90 ? "A" : pct >= 80 ? "B" : pct >= 70 ? "C" : pct >= 60 ? "D" : "F";

      const recentBody = bodyEntries.filter(b => b.recordedAt && new Date(b.recordedAt) >= startDate);
      const prevBody = bodyEntries.filter(b => b.recordedAt && new Date(b.recordedAt) >= prevStart && new Date(b.recordedAt) < startDate);
      const avgWeight = recentBody.length > 0 ? recentBody.reduce((s, b) => s + (b.weight || 0), 0) / recentBody.length : null;
      const prevAvgWeight = prevBody.length > 0 ? prevBody.reduce((s, b) => s + (b.weight || 0), 0) / prevBody.length : null;
      const weightChange = avgWeight && prevAvgWeight ? Math.round((avgWeight - prevAvgWeight) * 10) / 10 : null;

      const overallScore = Math.round((adherenceRate * 0.4 + setCompletionRate * 0.3 + Math.min(100, 50 + volumeChange) * 0.3));

      res.json({
        period,
        workouts: periodLogs.length,
        expectedWorkouts,
        adherenceRate,
        adherenceGrade: letterGrade(adherenceRate),
        setCompletionRate,
        completionGrade: letterGrade(setCompletionRate),
        totalVolume: Math.round(periodVolume),
        volumeChange,
        volumeGrade: volumeChange >= 5 ? "A" : volumeChange >= 0 ? "B" : volumeChange >= -5 ? "C" : "D",
        weightChange,
        overallScore,
        overallGrade: letterGrade(overallScore),
      });
    } catch (e: any) {
      console.error("Report card error:", e);
      res.status(500).json({ message: "Failed to generate report card" });
    }
  });

  app.post("/api/streak-freeze", isAuthenticated, async (_req, res) => {
    res.json({ success: true, message: "Streak freeze activated" });
  });

  const customProgramSchema = z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    daysPerWeek: z.number().int().min(1).max(7),
    totalWeeks: z.number().int().min(1).max(52),
    days: z.array(z.object({
      dayNumber: z.number().int().min(1),
      dayLabel: z.string().optional(),
      exercises: z.array(z.object({
        exerciseId: z.number().int(),
        sets: z.number().int().min(1).max(20).default(3),
        reps: z.string().default("8-12"),
        rpe: z.number().min(0).max(10).nullable().optional(),
        restTime: z.string().nullable().optional(),
        orderIndex: z.number().int().default(0),
        notes: z.string().nullable().optional(),
        // Task #267 — opt-in autoregulation per exercise.
        progressionMode: z.enum(["rpe", "apre-3", "apre-6", "apre-10", "vbt"]).nullable().optional(),
        vbtMvtMps: z.number().positive().nullable().optional(),
        vbtTargetVelocityMps: z.number().positive().nullable().optional(),
      })).optional().default([]),
    })).min(1),
  });

  app.post("/api/custom-program", isAuthenticated, async (req, res) => {
    const parsed = customProgramSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
    try {
      const { name, description, daysPerWeek, totalWeeks, days } = parsed.data;
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);

      // ACL return-to-sport gate: block jump/run/agility movements in the
      // builder until the athlete has cleared LSI ≥ 90% AND H:Q ≥ 60%.
      if (profile?.aclProtocol) {
        const { computeAclGate, isAclLockedMovement } = await import("./rehab-progression");
        const tests = await storage.getAclTestResults(userId);
        const gate = computeAclGate(true, tests);
        if (!gate.unlocked) {
          const allExerciseIds = Array.from(
            new Set(days.flatMap((d) => d.exercises.map((e) => e.exerciseId))),
          );
          const lookups = await Promise.all(
            allExerciseIds.map((id) => storage.getExercise(id)),
          );
          const blocked: Array<{ id: number; name: string; keyword: string }> = [];
          for (const ex of lookups) {
            if (!ex) continue;
            const kw = isAclLockedMovement({
              name: ex.name,
              muscleGroup: ex.muscleGroup,
              description: ex.description,
            });
            if (kw) blocked.push({ id: ex.id, name: ex.name, keyword: kw });
          }
          if (blocked.length > 0) {
            return res.status(409).json({
              message:
                "ACL return-to-sport gate not yet cleared — jump/run/agility movements are locked. Record a hop-test LSI ≥ 90% and an isokinetic H:Q ≥ 60% to unlock.",
              code: "acl_gate_locked",
              blocked,
              gate,
            });
          }
        }
      }

      const program = await storage.createProgram({
        name,
        description: description || "Custom program",
        daysPerWeek,
        totalWeeks,
        type: "custom",
        pathway: profile?.pathway || null,
      });
      for (const day of days) {
        const workout = await storage.createProgramWorkout({
          programId: program.id,
          weekNumber: 1,
          dayNumber: day.dayNumber,
          dayLabel: day.dayLabel || `Day ${day.dayNumber}`,
        });
        for (const ex of day.exercises) {
          await storage.createProgramExercise({
            programWorkoutId: workout.id,
            exerciseId: ex.exerciseId,
            orderIndex: ex.orderIndex,
            sets: ex.sets,
            reps: ex.reps,
            rpe: ex.rpe ?? null,
            restTime: ex.restTime ?? null,
            notes: ex.notes ?? null,
            supersetGroup: null,
            // Task #267 — persist autoregulation opt-in. "rpe" / null → default engine.
            progressionMode: ex.progressionMode && ex.progressionMode !== "rpe" ? ex.progressionMode : null,
            vbtMvtMps: ex.progressionMode === "vbt" ? (ex.vbtMvtMps ?? null) : null,
            vbtTargetVelocityMps: ex.progressionMode === "vbt" ? (ex.vbtTargetVelocityMps ?? null) : null,
          });
        }
      }
      res.json(program);
    } catch (e: any) {
      res.status(500).json({ message: e.message || "Failed to create program" });
    }
  });

  app.get("/api/subscription", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      // Auto-downgrade expired trials and lift expired pauses before reading.
      await stripeSvc.reconcileAthleteTier(userId);
      const profile = await storage.getUserProfile(userId);
      const tier = profile?.subscriptionTier || "free";
      const status = profile?.subscriptionStatus || "inactive";
      const lastFormCheck = profile?.lastFormCheckDate || null;
      const paid = tier === "pro" || tier === "elite" || tier === "lifetime" || tier === "starter";

      // Pro+ tiers (and the starter tier on the new model) all get nutrition;
      // analytics / programs / recomp stay gated to Pro+ as before. Trial
      // users count as Pro for feature access.
      const proPlus = tier === "pro" || tier === "elite" || tier === "lifetime";

      res.json({
        tier,
        status,
        billingInterval: profile?.billingInterval || null,
        currentPeriodEnd: profile?.currentPeriodEnd || null,
        trialEndsAt: profile?.trialEndsAt || null,
        subscriptionPausedUntil: profile?.subscriptionPausedUntil || null,
        grandfatheredPricing: profile?.grandfatheredPricing || false,
        hasStripeCustomer: !!profile?.stripeCustomerId,
        hasActiveSubscription: !!profile?.stripeSubscriptionId,
        // Legacy fields preserved for back-compat with the old Elite weekly
        // form check-in UI (still referenced in some screens).
        lastFormCheckDate: lastFormCheck,
        formCheckCredits: 0,
        nextCheckAvailable: null,
        canUseFormCheck: tier === "elite",
        features: {
          workoutLogging: true,
          restTimers: true,
          exerciseLibrary: true,
          oneRepMax: true,
          nutritionLogging: paid,
          analytics: proPlus,
          aiProgramGeneration: proPlus,
          bodyRecomp: proPlus,
          videoCoach: tier === "elite",
          aiSpotter: tier === "elite",
        },
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Dev-only manual tier override. Production users go through the Stripe
  // checkout / portal endpoints below — this PATCH stays available so the
  // dev seed account can flip tiers without hitting Stripe.
  app.patch("/api/subscription", isAuthenticated, async (req, res) => {
    try {
      if (process.env.NODE_ENV === "production") {
        return res.status(403).json({ message: "Tier changes must go through Stripe checkout in production" });
      }
      const userId = getUserId(req);
      const { tier } = req.body;
      if (!["free", "starter", "pro", "elite", "lifetime"].includes(tier)) {
        return res.status(400).json({ message: "Invalid tier" });
      }
      const profile = await storage.updateUserSubscriptionTier(userId, tier);
      res.json({ tier: profile.subscriptionTier });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Athlete Stripe billing (mirrors coach billing flow) ─────────────────
  app.get("/api/subscription/tiers", async (_req, res) => {
    const { ATHLETE_TIERS } = await import("@shared/schema");
    const stripeSvc = await import("./stripe-service");
    res.json({ tiers: ATHLETE_TIERS, configured: stripeSvc.isStripeConfigured() });
  });

  app.post("/api/subscription/checkout", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const { tier, interval } = req.body || {};
      const validTiers = ["starter", "pro", "elite", "lifetime"];
      if (!validTiers.includes(tier)) return res.status(400).json({ message: "Invalid tier" });
      const billingInterval: "month" | "year" = interval === "year" ? "year" : "month";
      const origin = `${req.protocol}://${req.get("host")}`;
      // Server-side attribution fallback: if the client never managed to hit
      // /api/affiliate/resolve (race conditions, blocked third-party JS,
      // OAuth round-trip glitches) we still honor the 60-day cookie before
      // the Stripe checkout is created so the discount + commission attach.
      await tryAttributeFromCookie(req, userId);
      const result = await stripeSvc.createAthleteCheckoutSession(userId, tier, billingInterval, origin);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/subscription/portal", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const origin = `${req.protocol}://${req.get("host")}`;
      const result = await stripeSvc.createAthleteBillingPortalSession(userId, origin);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/subscription/trial", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const result = await stripeSvc.startAthleteTrial(userId);
      if (!result.ok) return res.status(400).json({ message: result.message });
      res.json({ ok: true, trialEndsAt: result.trialEndsAt });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/subscription/pause", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const months = req.body?.months;
      if (![1, 2, 3].includes(months)) return res.status(400).json({ message: "months must be 1, 2, or 3" });
      // Block pause-spam: only an active, non-paused subscription can be paused.
      // Without this an attacker could repeatedly extend their pause window.
      const profile = await storage.getUserProfile(userId);
      if (!profile?.stripeSubscriptionId) return res.status(400).json({ message: "No active subscription to pause" });
      if (profile.subscriptionStatus === "paused") return res.status(400).json({ message: "Already paused" });
      if (profile.subscriptionStatus !== "active" && profile.subscriptionStatus !== "trialing") {
        return res.status(400).json({ message: "Subscription must be active to pause" });
      }
      const result = await stripeSvc.pauseAthleteSubscription(userId, months);
      if (!result.ok) return res.status(400).json({ message: result.message });
      res.json({ ok: true, pausedUntil: result.pausedUntil });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/subscription/resume", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const result = await stripeSvc.resumeAthleteSubscription(userId);
      if (!result.ok) return res.status(400).json({ message: result.message });
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/subscription/retention-discount", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      // Anti-abuse: only an active subscription with no pending discount may
      // claim the retention coupon. We also persist `lastRetentionAppliedAt`
      // semantically through the subscription's discount field on Stripe — a
      // second call would just no-op overwrite the existing coupon, so we
      // guard with a soft 30-day local cooldown via current_period_end.
      const profile = await storage.getUserProfile(userId);
      if (!profile?.stripeSubscriptionId || profile.subscriptionStatus !== "active") {
        return res.status(400).json({ message: "Retention discount only available for active subscriptions" });
      }
      const stripeSvc = await import("./stripe-service");
      const result = await stripeSvc.applyAthleteRetentionDiscount(userId);
      if (!result.ok) return res.status(400).json({ message: result.message });
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #413 — Equipment-aware swap recommendations.
  // Given a target exerciseId and the athlete's current equipment context
  // (named environment OR ad-hoc equipment list), return a ranked list of
  // alternatives scored by biomechanical similarity (primary mover / plane
  // / force curve / joint actions) with a load-equivalent recommendation
  // computed from the athlete's most recent estimated 1RM on the target.
  app.get("/api/exercise-swaps/recommendations", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const exerciseId = parseInt(req.query.exerciseId as string);
      if (isNaN(exerciseId)) return res.status(400).json({ message: "exerciseId required" });
      const target = await storage.getExercise(exerciseId);
      if (!target) return res.status(404).json({ message: "Exercise not found" });

      // Equipment context: ?environmentId=<id> picks a saved env; ?equipment=barbell,dumbbells
      // overrides ad-hoc. When both are absent the engine returns recs across
      // the whole catalog with no equipment filter.
      const profile = await storage.getUserProfile(userId);
      const envId = (req.query.environmentId as string | undefined) || null;
      let availableEquipment: string[] | undefined;
      // Use `in` rather than truthiness so an empty `equipment=` value
      // is treated as a constrained (bodyweight-only) environment — not
      // accidentally collapsed into the unfiltered branch.
      if ("equipment" in req.query) {
        availableEquipment = String(req.query.equipment ?? "")
          .split(",").map(s => s.trim()).filter(Boolean);
      } else if (envId && profile?.equipmentEnvironments) {
        const env = (profile.equipmentEnvironments as any[]).find(e => e.id === envId);
        if (env) availableEquipment = env.equipment ?? [];
      }

      // Estimate target 1RM from the athlete's most recent loaded set
      // on this lift. getExerciseSetHistory already returns newest-first
      // (orderBy desc(setLogs.id)); we re-sort defensively in case the
      // storage contract ever changes, then pick the first set with
      // both weight and reps recorded.
      const history = await storage.getExerciseSetHistory(exerciseId, userId);
      const recent = [...history]
        .sort((a, b) => (b.id ?? 0) - (a.id ?? 0))
        .find(s => (s.weight ?? 0) > 0 && (s.reps ?? 0) > 0);
      const e1rm = recent
        ? ensemble1RM(recent.weight!, recent.reps!)?.estimated1RM ?? null
        : null;

      const all = await storage.getExercises();
      const candidates: EquipmentSwapCandidate[] = all.map(e => ({
        exerciseId: e.id,
        name: e.name,
        muscleGroup: e.muscleGroup,
        equipment: e.equipment,
        primaryMover: e.primaryMover ?? null,
        secondaryMovers: e.secondaryMovers ?? null,
        plane: e.plane ?? null,
        forceCurve: e.forceCurve ?? null,
        jointActions: e.jointActions ?? null,
        unilateral: e.unilateral ?? null,
        requiredEquipment: e.requiredEquipment ?? null,
        contraindicatedFor: e.contraindicatedFor ?? null,
      }));
      const targetCandidate: EquipmentSwapCandidate = {
        exerciseId: target.id,
        name: target.name,
        muscleGroup: target.muscleGroup,
        equipment: target.equipment,
        primaryMover: target.primaryMover ?? null,
        secondaryMovers: target.secondaryMovers ?? null,
        plane: target.plane ?? null,
        forceCurve: target.forceCurve ?? null,
        jointActions: target.jointActions ?? null,
        unilateral: target.unilateral ?? null,
        requiredEquipment: target.requiredEquipment ?? null,
      };

      // Pull active pain reports so the engine can refuse swaps that
      // would load the injured area. Locations are collapsed to a unique
      // set of tokens (knee/shoulder/etc.) the algorithm maps to muscle
      // groups + joint actions via INJURY_TO_TOKENS.
      const activePain = await storage.getActivePainReports(userId);
      const injuryLocations = Array.from(new Set(activePain.map(p => p.location)));

      const detailed = scoreEquipmentAwareSwapsDetailed({
        target: targetCandidate,
        candidates,
        availableEquipment,
        pathway: profile?.pathway ?? null,
        targetEstimated1RmLb: e1rm,
        injuryLocations,
        limit: 12,
      });
      res.json({
        target: { id: target.id, name: target.name, equipment: target.equipment },
        availableEquipment: availableEquipment ?? null,
        targetEstimated1RmLb: e1rm,
        recommendations: detailed.recommendations,
        // Structured refusal explanation. Empty array when no active
        // pain reports OR when none of the candidates conflict.
        refusedForInjury: detailed.refusedForInjury,
        injuryLocations,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/user-programs/:userProgramId/swaps", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProgramId = parseInt(String(req.params.userProgramId) as string);
      if (isNaN(userProgramId)) return res.status(400).json({ message: "Invalid user program ID" });
      const userProgram = await storage.getUserProgram(userProgramId);
      if (!userProgram || userProgram.userId !== userId) {
        return res.status(404).json({ message: "Program not found" });
      }
      const swaps = await storage.getExerciseSwaps(userProgramId, userId);
      res.json(swaps);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/user-programs/:userProgramId/swaps", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProgramId = parseInt(String(req.params.userProgramId) as string);
      if (isNaN(userProgramId)) return res.status(400).json({ message: "Invalid user program ID" });
      const userProgram = await storage.getUserProgram(userProgramId);
      if (!userProgram || userProgram.userId !== userId) {
        return res.status(404).json({ message: "Program not found" });
      }
      const { programExerciseId, originalExerciseId, replacementExerciseId, reason, equipmentContext } = req.body;
      if (!programExerciseId || !originalExerciseId || !replacementExerciseId) {
        return res.status(400).json({ message: "programExerciseId, originalExerciseId, and replacementExerciseId are required" });
      }
      // Task #413 — equipmentContext is optional and free-form (env name,
      // ad-hoc equipment list, recommended load). Persisted verbatim so the
      // coach view can render exactly what drove the swap decision.
      const swap = await storage.createExerciseSwap({
        userId,
        userProgramId,
        programExerciseId,
        originalExerciseId,
        replacementExerciseId,
        reason: reason || null,
        equipmentContext: equipmentContext ?? null,
      });
      res.json(swap);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.delete("/api/user-programs/:userProgramId/swaps/:programExerciseId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProgramId = parseInt(String(req.params.userProgramId) as string);
      const programExerciseId = parseInt(String(req.params.programExerciseId) as string);
      if (isNaN(userProgramId) || isNaN(programExerciseId)) {
        return res.status(400).json({ message: "Invalid IDs" });
      }
      const userProgram = await storage.getUserProgram(userProgramId);
      if (!userProgram || userProgram.userId !== userId) {
        return res.status(404).json({ message: "Program not found" });
      }
      await storage.deleteExerciseSwapByProgramExercise(programExerciseId, userProgramId, userId);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/video-coach/usage", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const quota = await getVideoCoachQuota(userId);
      const hasHistoricalUsage = await storage.hasVideoCoachUsageHistory(userId);
      res.json({
        tier: quota.tier,
        limit: quota.limit,
        used: quota.used,
        remaining: quota.remaining,
        resetsAt: quota.resetsAt,
        hasHistoricalUsage,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/video-coach/analyze", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);

      // Light per-user rate limit: at most one analyze call every 10s.
      // The previous Elite-tier gate and 7-day cooldown have been removed —
      // form analysis is available to any signed-in athlete. We set the
      // timestamp BEFORE awaiting any I/O so concurrent bursts from the same
      // account can't all slip past the check before the map is updated.
      const now = Date.now();
      const last = videoCoachLastAnalyzeAt.get(userId) || 0;
      if (now - last < 10_000) {
        const retryAfter = Math.ceil((10_000 - (now - last)) / 1000);
        return res.status(429).json({
          message: `Slow down — try again in ${retryAfter}s.`,
          retryAfterSeconds: retryAfter,
        });
      }
      videoCoachLastAnalyzeAt.set(userId, now);

      // Validate request payload BEFORE touching the daily counter so a
      // malformed client request can't burn through the user's quota.
      const { exercise, reps, frameData } = req.body;
      if (!exercise || typeof exercise !== "string" || reps === undefined || typeof reps !== "number") {
        return res.status(400).json({ message: "Exercise name (string) and reps (number) required" });
      }
      const MAX_FRAME_SIZE = 2 * 1024 * 1024;
      if (frameData && (typeof frameData !== "string" || frameData.length > MAX_FRAME_SIZE)) {
        return res.status(400).json({ message: "Frame data too large or invalid" });
      }

      // Daily per-user cap so a single account can't run up the OpenAI bill.
      // Resolve the tier first, then atomically check-and-increment in one SQL
      // statement so concurrent requests can't exceed the limit.
      const profile = await storage.getUserProfile(userId);
      const tier = profile?.subscriptionTier || "free";
      const limit = VIDEO_COACH_DAILY_LIMITS[tier] ?? VIDEO_COACH_DEFAULT_DAILY_LIMIT;
      const usageDate = getUtcDateString();
      const resetsAt = new Date(Date.now() + msUntilNextUtcMidnight()).toISOString();

      // Pricing model (Task #64): coach-rostered athletes whose coach is on a
      // **new** tier consume the coach's pooled monthly AI counter as the
      // PRIMARY mechanism (not per-athlete daily caps). Per-athlete daily caps
      // remain the gate for solo athletes and athletes whose coach is on a
      // legacy plan. Resolution order:
      //   • New-tier coach client → coach pool, then coach overage.
      //   • Solo / legacy-coach client → athlete daily cap, then athlete
      //     overage (Elite/Lifetime only).
      const coach = await storage.getCoachForClient(userId);
      const { COACH_TIERS, LEGACY_COACH_TIERS } = await import("@shared/schema");
      const coachTier = coach?.billingTier
        ? COACH_TIERS.find(t => t.id === coach.billingTier)
        : undefined;
      const isLegacyCoach = !!(coach?.billingTier && LEGACY_COACH_TIERS[coach.billingTier]);
      const useCoachPool = !!coach
        && !isLegacyCoach
        && !!coachTier
        && coachTier.pooledAiCap > 0
        && !!coach.stripeCustomerId
        && coach.billingStatus === "active";

      let overageCharged = false;
      let coachPoolUsed = false;
      let coachPoolOverageCents = 0;
      // Quota response surfaced to the client. The semantics depend on the
      // path that served the analysis:
      //   • Athlete daily-cap path: `limit/used/remaining` describe the
      //     athlete's per-day counter (athletes see "3/5 today").
      //   • Coach-pool path: we re-point them at the coach's monthly pool
      //     so the athlete UI can show "12/300 of coach plan" instead of
      //     a meaningless saturated daily counter.
      let limitOut: number = limit;
      let remainingAfter: number = Math.max(0, limit);
      let usedAfter: number = 0;

      if (useCoachPool && coach && coachTier) {
        // Pool-first: try atomic pool decrement.
        const poolResult = await storage.incrementCoachAiPoolIfUnderCap(coach.coachUserId, coachTier.pooledAiCap);
        if (poolResult) {
          coachPoolUsed = true;
          limitOut = coachTier.pooledAiCap;
          usedAfter = poolResult.used;
          remainingAfter = Math.max(0, coachTier.pooledAiCap - poolResult.used);
        } else {
          try {
            const { recordCoachAiOverage } = await import("./stripe-service");
            const charge = await recordCoachAiOverage(coach.coachUserId, coach.stripeCustomerId!, coachTier.id);
            const ov = await storage.incrementCoachAiOverage(coach.coachUserId);
            coachPoolUsed = true;
            coachPoolOverageCents = charge.amountCents;
            overageCharged = true;
            // Pool is saturated; report cap=cap, used=cap+overage, remaining=0.
            limitOut = coachTier.pooledAiCap;
            usedAfter = coachTier.pooledAiCap + ov.overage;
            remainingAfter = 0;
          } catch (e: any) {
            return res.status(429).json({
              message: `Coach pool exhausted and overage billing failed: ${e.message}`,
              dailyLimitReached: true, limit: coachTier.pooledAiCap, used: coachTier.pooledAiCap, remaining: 0, resetsAt, tier,
            });
          }
        }
      } else {
        const newCount = await storage.incrementVideoCoachUsageIfUnderLimit(userId, usageDate, limit);
        if (newCount === null) {
          const athleteOverageEligible = (tier === "elite" || tier === "lifetime") && !!profile?.stripeCustomerId;
          if (athleteOverageEligible) {
            try {
              const { recordVideoCoachOverage } = await import("./stripe-service");
              await recordVideoCoachOverage(userId, profile!.stripeCustomerId!);
              await storage.incrementVideoCoachUsageIfUnderLimit(userId, usageDate, Number.MAX_SAFE_INTEGER);
              overageCharged = true;
              remainingAfter = 0;
              usedAfter = limit;
            } catch (e: any) {
              return res.status(429).json({
                message: `Limit reached and overage billing failed: ${e.message}`,
                dailyLimitReached: true, limit, used: limit, remaining: 0, resetsAt, tier,
              });
            }
          } else {
            return res.status(429).json({
              message: `Daily form-check limit reached (${limit}/day). Resets at midnight UTC.`,
              dailyLimitReached: true, limit, used: limit, remaining: 0, resetsAt, tier,
            });
          }
        } else {
          remainingAfter = Math.max(0, limit - newCount);
          usedAfter = newCount;
        }
      }

      // Task #268 — for squat-pattern lifts inject the athlete's
      // leverage bucket so the single-frame OpenAI prompt also produces
      // build-specific cues. We can't run per-rep angle analysis from
      // one frame, so we pass the rules-based framing only (uses the
      // unknown-anthropometry / no-rep branches in buildCoachingNote
      // when measurements aren't recorded).
      let anthropometryFraming = "";
      if (isSquatPatternExercise(exercise)) {
        const { computeFemurTorsoRatio, bucketForFemurTorso, buildCoachingNote } =
          await import("@shared/squat-anthropometry");
        const ratio = computeFemurTorsoRatio({
          femurLengthIn: profile?.femurLengthIn ?? null,
          torsoLengthIn: profile?.torsoLengthIn ?? null,
        });
        const bucket = bucketForFemurTorso(ratio);
        const note = buildCoachingNote({
          bucket, femurTorsoRatio: ratio, meanTrunk: null, meanTibia: null, meanRatio: null,
        });
        anthropometryFraming = `\n\nAthlete leverage context (use this; do NOT issue a generic "knees over toes" warning):\n${note}`;
      }

      const prompt = `You are an expert strength coach analyzing a ${exercise} set of ${reps} reps from a video frame. Provide form feedback in JSON format with exactly these fields:
- "analysis": A 2-3 sentence overall assessment of the lift technique
- "score": A number from 1-10 rating the form quality
- "goodPoints": An array of 1-3 specific things done well
- "tips": An array of 1-3 specific actionable improvements

Consider: range of motion, bar/body path, joint alignment, tempo control, and muscle engagement.${anthropometryFraming}
Return ONLY valid JSON, no markdown.`;

      const messages: any[] = [{ role: "user", content: [] as any[] }];

      if (frameData && frameData.startsWith("data:image")) {
        messages[0].content.push({
          type: "image_url",
          image_url: { url: frameData, detail: "low" },
        });
      }

      messages[0].content.push({ type: "text", text: prompt });

      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages,
        max_tokens: 500,
        temperature: 0.7,
      });

      const raw = completion.choices[0]?.message?.content || "";
      let feedback;
      try {
        const cleaned = raw.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
        feedback = JSON.parse(cleaned);
      } catch {
        feedback = {
          analysis: `Good effort on ${reps} reps of ${exercise}. Focus on maintaining consistent form throughout each rep.`,
          score: 7,
          goodPoints: ["Completed the set", "Maintained control"],
          tips: ["Focus on full range of motion", "Control the eccentric phase"],
        };
      }

      feedback.score = Math.max(1, Math.min(10, Math.round(feedback.score || 7)));
      feedback.goodPoints = Array.isArray(feedback.goodPoints) ? feedback.goodPoints.slice(0, 3) : [];
      feedback.tips = Array.isArray(feedback.tips) ? feedback.tips.slice(0, 3) : [];
      feedback.quota = {
        // `limitOut` is the cap that applied to this analysis: the athlete's
        // daily limit when served from the per-athlete counter, or the
        // coach's monthly pool cap when served from the coach pool.
        limit: limitOut,
        used: usedAfter,
        remaining: remainingAfter,
        resetsAt,
        overageCharged,
        // When the analysis was served from the coach's pooled allowance,
        // surface that fact so the UI can show "Used coach plan" instead of
        // "1 less in your daily cap" — and report the per-analysis overage
        // amount if the coach pool was exhausted and the coach was billed.
        coachPoolUsed,
        coachPoolOverageCents,
      };

      res.json(feedback);
    } catch (e: any) {
      console.error("Video coach analysis error:", e);
      res.json({
        analysis: `Set completed with ${req.body?.reps || 0} reps of ${req.body?.exercise || "exercise"}. Keep working on your form consistency.`,
        score: 7,
        goodPoints: ["Set completed successfully", "Good effort"],
        tips: ["Focus on controlled movement", "Maintain proper breathing"],
      });
    }
  });

  // ── FORM AUDIT PIPELINE ───────────────────────────────────────
  const formAuditCreateSchema = z.object({
    exerciseName: z.string().min(1).max(120),
    weightLb: z.number().min(0).max(2000).optional().nullable(),
    reps: z.number().int().min(1).max(100).optional().nullable(),
    videoDurationSec: z.number().min(0).max(600).optional().nullable(),
    athleteNote: z.string().max(500).optional().nullable(),
    thumbnailDataUrl: z.string().max(800_000).optional().nullable(),
    angleSeriesJson: z.any(),
  });

  function buildFormAuditPrompt(
    exercise: string,
    reps: number | null | undefined,
    weight: number | null | undefined,
    angles: any,
    anthropometryNote: string | null,
  ) {
    const sample = (() => {
      try {
        if (!angles?.frames || !Array.isArray(angles.frames)) return "(no angle samples)";
        const total = angles.frames.length;
        const stride = Math.max(1, Math.floor(total / 8));
        return angles.frames.filter((_: any, i: number) => i % stride === 0).slice(0, 10)
          .map((f: any, i: number) => `t=${(f.t ?? i).toFixed?.(2) ?? f.t ?? i}s knee=${f.kneeMin ?? "—"}° hip=${f.hipMin ?? "—"}° elbow=${f.elbowMin ?? "—"}° torso=${f.torso ?? "—"}° tibia=${f.tibia ?? "—"}°`)
          .join("\n");
      } catch { return "(angle parse failed)"; }
    })();
    const dur = angles?.durationSec ?? null;
    const minKnee = angles?.summary?.minKnee ?? null;
    const minHip = angles?.summary?.minHip ?? null;
    const tempoCadence = angles?.summary?.cadenceSec ?? null;
    // Task #268 — pass through anthropometric framing for squat-pattern
    // lifts so the LLM can produce build-specific cues instead of the
    // generic "knees over toes" warning.
    const anthroBlock = anthropometryNote
      ? `\n\nAnthropometric context (use this — do NOT issue a generic "knees over toes" warning):\n${anthropometryNote}`
      : "";
    return `You are VOLT AI, an elite strength-coaching form analysis engine reviewing a video of a ${exercise} set${reps ? ` (${reps} reps)` : ""}${weight ? ` at ${weight} lb` : ""}.

Joint angle data extracted via MediaPipe Pose:
- Duration: ${dur ?? "?"}s
- Min knee angle: ${minKnee ?? "?"}°
- Min hip angle: ${minHip ?? "?"}°
- Estimated cadence: ${tempoCadence ?? "?"}s/rep
- Frame samples:
${sample}${anthroBlock}

Return ONLY valid JSON (no markdown) with this exact shape:
{
  "tempo": "1-2 sentence tempo analysis (eccentric/concentric speed, control)",
  "barPath": "1-2 sentence bar/body path observation",
  "depthRom": "1-2 sentence depth and ROM assessment, reference angle data",
  "cues": ["First specific cue", "Second specific cue", "Third specific cue"],
  "confidence": 78,
  "summary": "2-3 sentence overall verdict for the trainer"
}
Be technical, specific, and identify 2-3 actionable issues a real lifter might have. Confidence 0-100 reflects the data quality.`;
  }

  app.post("/api/form-audits", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const parsed = formAuditCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: "Invalid payload", errors: parsed.error.errors });
      }
      const rel = await storage.getClientCoach(userId);
      if (!rel) {
        return res.status(400).json({ message: "Connect with a coach before submitting a form audit." });
      }

      // Task #268 — derive anthropometry-aware analysis up-front so we can
      // both inject it into the LLM prompt and persist per-rep peaks +
      // the rules-based coaching note alongside the raw frames. Only
      // squat-pattern lifts trigger the analysis; bench / rows / overhead
      // pressing fall through to the generic flow.
      const athleteProfile = await storage.getUserProfile(userId);
      const isSquat = isSquatPatternExercise(parsed.data.exerciseName);
      const frames = parsed.data.angleSeriesJson?.frames as SquatFrameSample[] | undefined;
      const squatAnalysis = isSquat
        ? analyzeSquatAudit(frames ?? null, {
            femurLengthIn: athleteProfile?.femurLengthIn ?? null,
            torsoLengthIn: athleteProfile?.torsoLengthIn ?? null,
            tibiaLengthIn: athleteProfile?.tibiaLengthIn ?? null,
          })
        : null;

      // Persist the per-rep breakdown + leverage summary inside the angle
      // series so the coach review screen can render it without
      // recomputing — and so historical audits keep their analysis even
      // if rules change later.
      const enrichedAngleSeries = parsed.data.angleSeriesJson && squatAnalysis
        ? {
            ...parsed.data.angleSeriesJson,
            summary: {
              ...(parsed.data.angleSeriesJson.summary ?? {}),
              repBreakdown: squatAnalysis.reps,
              peakTrunk: squatAnalysis.peakTrunk,
              peakTibia: squatAnalysis.peakTibia,
              meanTrunkTibiaRatio: squatAnalysis.meanTrunkTibiaRatio,
              femurTorsoRatio: squatAnalysis.femurTorsoRatio,
              leverageBucket: squatAnalysis.leverageBucket,
              anthropometryNote: squatAnalysis.coachingNote,
            },
          }
        : parsed.data.angleSeriesJson ?? null;

      const audit = await storage.createVideoAudit({
        athleteUserId: userId,
        coachUserId: rel.coachUserId,
        exerciseName: parsed.data.exerciseName,
        weightLb: parsed.data.weightLb ?? null,
        reps: parsed.data.reps ?? null,
        videoDurationSec: parsed.data.videoDurationSec ?? null,
        athleteNote: parsed.data.athleteNote ?? null,
        status: "analyzing",
        thumbnailDataUrl: parsed.data.thumbnailDataUrl ?? null,
        angleSeriesJson: enrichedAngleSeries,
        reportJson: null,
        coachReportJson: null,
        confidence: null,
        failureReason: null,
      });

      // Fire-and-forget Claude analysis so the upload returns fast.
      (async () => {
        try {
          const prompt = buildFormAuditPrompt(
            parsed.data.exerciseName,
            parsed.data.reps,
            parsed.data.weightLb,
            enrichedAngleSeries,
            squatAnalysis?.coachingNote ?? null,
          );
          const completion = await anthropic.messages.create({
            model: "claude-sonnet-4-6",
            max_tokens: 700,
            messages: [{ role: "user", content: prompt }],
          });
          const raw = extractAnthropicText(completion).trim();
          const cleaned = raw.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
          let report: any;
          try { report = JSON.parse(cleaned); } catch {
            report = {
              tempo: "Tempo data unavailable.",
              barPath: "Bar path data unavailable.",
              depthRom: "ROM data unavailable.",
              cues: ["Confirm full ROM each rep", "Brace before initiating descent", "Maintain neutral spine"],
              confidence: 50,
              summary: raw.slice(0, 400) || "Pre-report generated. Review with the lifter.",
            };
          }
          report.cues = Array.isArray(report.cues) ? report.cues.slice(0, 3) : [];
          report.confidence = Math.max(0, Math.min(100, Math.round(Number(report.confidence) || 60)));

          // Task #268 — pre-fill the coach's feedback draft with the
          // anthropometry-aware note for squat-pattern lifts. We slot it
          // in at position 0 of `cues` so the generic LLM cues are still
          // available but the build-specific guidance is what the coach
          // sends if they hit "Send" without editing.
          const coachReportJson = squatAnalysis?.coachingNote
            ? {
                ...report,
                cues: [squatAnalysis.coachingNote, ...report.cues].slice(0, 3),
                anthropometryNote: squatAnalysis.coachingNote,
              }
            : report;

          await storage.updateVideoAudit(audit.id, {
            status: "ready",
            reportJson: report,
            coachReportJson,
            confidence: report.confidence,
            readyAt: new Date(),
          });
          await storage.createClientNotification({
            userId: rel.coachUserId,
            type: "form_audit_ready",
            message: `New form audit: ${parsed.data.exerciseName}`,
            link: `/coach/form-audit/${audit.id}`,
            payload: { auditId: audit.id, athleteUserId: userId },
          });
        } catch (err) {
          console.error("[form-audit] analysis failed", err);
          await storage.updateVideoAudit(audit.id, {
            status: "failed",
            failureReason: (err as Error).message?.slice(0, 200) ?? "analysis error",
          });
        }
      })();

      res.json(audit);
    } catch (e: any) {
      console.error("create form audit error", e);
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/form-audits", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getCoachProfile(coachId);
      if (!profile) return res.status(403).json({ message: "Coach profile required" });
      const audits = await storage.getVideoAuditsForCoach(coachId);
      const enriched = await Promise.all(audits.map(async (a) => {
        const ath = await storage.getUserProfile(a.athleteUserId);
        const auth = await authStorage.getUser(a.athleteUserId);
        return {
          ...a,
          athleteName: ath?.name || auth?.firstName || auth?.email || "Athlete",
          athleteAvatarUrl: auth?.profileImageUrl ?? null,
        };
      }));
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/form-audits/:id", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const id = parseInt(String(req.params.id));
      const audit = await storage.getVideoAudit(id);
      if (!audit || audit.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      const ath = await storage.getUserProfile(audit.athleteUserId);
      const auth = await authStorage.getUser(audit.athleteUserId);
      res.json({
        ...audit,
        athleteName: ath?.name || auth?.firstName || auth?.email || "Athlete",
        athleteAvatarUrl: auth?.profileImageUrl ?? null,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  const formAuditEditSchema = z.object({
    coachReportJson: z.object({
      tempo: z.string().max(800).optional(),
      barPath: z.string().max(800).optional(),
      depthRom: z.string().max(800).optional(),
      cues: z.array(z.string().max(300)).max(5).optional(),
      summary: z.string().max(1200).optional(),
      confidence: z.number().min(0).max(100).optional(),
    }),
  });

  app.patch("/api/coach/form-audits/:id", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const id = parseInt(String(req.params.id));
      const audit = await storage.getVideoAudit(id);
      if (!audit || audit.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      if (audit.status !== "ready") return res.status(409).json({ message: "Audit not ready to edit" });
      const parsed = formAuditEditSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: "Invalid payload" });
      const merged = { ...(audit.coachReportJson as object || {}), ...parsed.data.coachReportJson };
      const updated = await storage.updateVideoAudit(id, { coachReportJson: merged });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/form-audits/:id/send", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const id = parseInt(String(req.params.id));
      const sent = await storage.markVideoAuditSent(id, coachId);
      if (!sent) return res.status(409).json({ message: "Audit cannot be sent (not ready or not yours)" });
      await storage.createClientNotification({
        userId: sent.athleteUserId,
        type: "form_audit_delivered",
        message: `New form review: ${sent.exerciseName}`,
        link: `/coach-feedback/${sent.id}`,
        payload: { auditId: sent.id },
      });
      res.json(sent);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/form-audits/mine", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const audits = await storage.getVideoAuditsForAthlete(userId);
      res.json(audits.filter(a => a.status === "sent"));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/form-audits/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id));
      const audit = await storage.getVideoAudit(id);
      if (!audit) return res.status(404).json({ message: "Not found" });
      if (audit.athleteUserId !== userId && audit.coachUserId !== userId) {
        return res.status(403).json({ message: "Forbidden" });
      }
      if (audit.athleteUserId === userId && audit.status !== "sent") {
        // Athlete can only see sent audits (hide pre-report draft).
        return res.status(404).json({ message: "Not yet delivered" });
      }
      if (audit.athleteUserId === userId && !audit.athleteSeenAt) {
        await storage.updateVideoAudit(id, { athleteSeenAt: new Date() });
      }
      res.json(audit);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/upgrade", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.upgradeUserToCoach(userId);
      await storage.upsertCoachProfile({ coachUserId: userId });
      res.json(profile);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/profile", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getCoachProfile(userId);
      res.json(profile || null);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.patch("/api/coach/profile", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { coachUserId: _ignored, ...bodyRest } = req.body;
      const parsed = insertCoachProfileSchema.partial().extend({
        coachingStyle: z.enum(["online", "inperson", "hybrid"]).nullable().optional(),
        specialties: z.array(z.string().max(60)).max(6).nullable().optional(),
        certifications: z.array(z.string().max(60)).max(20).nullable().optional(),
        yearsExperience: z.number().int().min(0).max(80).nullable().optional(),
        // Task #260 — scheduling preferences. Coerce so number inputs from
        // the settings sheet are accepted as strings or numbers.
        defaultBufferMinutes: z.coerce.number().int().min(0).max(180).optional(),
        minLeadHours: z.coerce.number().int().min(0).max(168).optional(),
      }).safeParse(bodyRest);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const profile = await storage.upsertCoachProfile({ ...parsed.data, coachUserId: userId });
      res.json(profile);
    } catch (e: any) {
      if (e.code === "23505" && e.constraint?.includes("slug")) {
        return res.status(409).json({ message: "That URL slug is already taken. Please choose a different one." });
      }
      res.status(500).json({ message: e.message });
    }
  });

  // ── Task #195: coach pricing & credentials ────────────────────────────────
  // All endpoints below require an authenticated coach. Each one validates
  // the coachUserId on every write so a coach can never modify another's data.
  async function requireCoach(req: any, res: any): Promise<string | null> {
    const userId = getUserId(req);
    const profile = await storage.getUserProfile(userId);
    if (profile?.role !== "coach") {
      res.status(403).json({ message: "Not a coach" });
      return null;
    }
    return userId;
  }

  // -- Rates ----------------------------------------------------------------
  app.get("/api/coach/rates", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      res.json(await storage.listCoachRates(userId));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.post("/api/coach/rates", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const parsed = insertCoachRateSchema.omit({ coachUserId: true }).extend({
        kind: z.enum(["single", "pack", "monthly", "custom"]).default("single"),
        cadence: z.enum(["per_session", "per_pack", "per_month", "one_time"]).default("per_session"),
        title: z.string().trim().min(1).max(80),
        description: z.string().trim().max(280).nullable().optional(),
        priceCents: z.number().int().min(0).max(10_000_00),
      }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const row = await storage.createCoachRate({ ...parsed.data, coachUserId: userId });
      res.json(row);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.patch("/api/coach/rates/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
      const parsed = insertCoachRateSchema.omit({ coachUserId: true }).partial().extend({
        kind: z.enum(["single", "pack", "monthly", "custom"]).optional(),
        cadence: z.enum(["per_session", "per_pack", "per_month", "one_time"]).optional(),
        priceCents: z.number().int().min(0).max(10_000_00).optional(),
      }).safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const row = await storage.updateCoachRate(id, userId, parsed.data);
      if (!row) return res.status(404).json({ message: "Rate not found" });
      res.json(row);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.delete("/api/coach/rates/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const ok = await storage.deleteCoachRate(id, userId);
      if (!ok) return res.status(404).json({ message: "Rate not found" });
      res.json({ ok: true });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // -- Exercise pathway tags (Task #226) ------------------------------------
  // Lets a coach attach clinician-reviewed pathway flags to any exercise
  // in the shared library. Body shape:
  //   { contraindicatedFor: PathwayKey[] | null }
  //     null  → mark unreviewed (UI re-enables keyword fallback)
  //     []    → reviewed safe (clears any false-positive keyword flag)
  //     [...] → flagged for those pathways only
  // The library is global today (no per-coach copies) so any coach can
  // edit. Auth gate keeps random athletes out.
  // Only clinical pathways (rehab, postpartum) carry contraindications today —
  // restrict accepted tags to those keys so a coach can't accidentally tag an
  // exercise against a non-clinical pathway like "fatLoss" where the warning
  // copy in PATHWAYS[…].contraindications is empty.
  const exercisePathwayTagsSchema = z.object({
    contraindicatedFor: z.union([
      z.null(),
      z.array(z.enum(CLINICAL_PATHWAY_KEYS as [PathwayKey, ...PathwayKey[]])).max(CLINICAL_PATHWAY_KEYS.length),
    ]),
  });
  app.patch("/api/coach/exercises/:id/pathway-tags", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });
      const parsed = exercisePathwayTagsSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      // Dedupe to keep the row tidy if a client submits duplicates.
      const tags = parsed.data.contraindicatedFor === null
        ? null
        : Array.from(new Set(parsed.data.contraindicatedFor));
      const updated = await storage.setExerciseContraindications(id, tags);
      if (!updated) return res.status(404).json({ message: "Exercise not found" });
      res.json(updated);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // -- Promos ---------------------------------------------------------------
  // Light coercion for date strings so the JSON-friendly client payload can be
  // ingested by the timestamp columns. Empty strings → null.
  const promoBodySchema = z.object({
    headline: z.string().trim().min(1).max(120),
    description: z.string().trim().max(400).nullable().optional(),
    discountPercent: z.number().int().min(0).max(100).nullable().optional(),
    startsAt: z.union([z.string(), z.null()]).optional(),
    endsAt: z.union([z.string(), z.null()]).optional(),
    isActive: z.boolean().optional(),
  });
  function normalizeDates<T extends { startsAt?: string | null; endsAt?: string | null }>(b: T) {
    const out: any = { ...b };
    if (out.startsAt !== undefined) out.startsAt = out.startsAt ? new Date(out.startsAt) : null;
    if (out.endsAt !== undefined) out.endsAt = out.endsAt ? new Date(out.endsAt) : null;
    return out;
  }
  app.get("/api/coach/promos", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      res.json(await storage.listCoachPromos(userId));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.post("/api/coach/promos", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const parsed = promoBodySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const row = await storage.createCoachPromo({ ...normalizeDates(parsed.data), coachUserId: userId });
      res.json(row);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.patch("/api/coach/promos/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const parsed = promoBodySchema.partial().safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const row = await storage.updateCoachPromo(id, userId, normalizeDates(parsed.data));
      if (!row) return res.status(404).json({ message: "Promo not found" });
      res.json(row);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.delete("/api/coach/promos/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const ok = await storage.deleteCoachPromo(id, userId);
      if (!ok) return res.status(404).json({ message: "Promo not found" });
      res.json({ ok: true });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // -- Discount codes -------------------------------------------------------
  // Base shape — kept as a plain ZodObject so `.partial()` is available
  // for the PATCH route. The cross-field "percent ≤ 100" check is layered
  // on top via `.refine()` for the POST route. Both routes share the same
  // field definitions; only the create route enforces the cross-field rule
  // (PATCH validates per-field updates).
  const discountCodeBaseSchema = z.object({
    code: z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, dashes or underscores only"),
    discountType: z.enum(["percent", "fixed"]).default("percent"),
    discountValue: z.number().int().min(1).max(1_000_000),
    maxRedemptions: z.number().int().min(1).nullable().optional(),
    expiresAt: z.union([z.string(), z.null()]).optional(),
    isActive: z.boolean().optional(),
  });
  const discountCodeBodySchema = discountCodeBaseSchema.refine(
    (d) => d.discountType !== "percent" || d.discountValue <= 100,
    { message: "Percent discount must be 1–100", path: ["discountValue"] },
  );
  app.get("/api/coach/discount-codes", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      res.json(await storage.listCoachDiscountCodes(userId));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.post("/api/coach/discount-codes", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const parsed = discountCodeBodySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const data = { ...parsed.data, expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null };
      const row = await storage.createCoachDiscountCode({ ...data, coachUserId: userId });
      res.json(row);
    } catch (e: any) {
      if (e?.code === "23505") return res.status(409).json({ message: "You already have a code with that name" });
      res.status(500).json({ message: e?.message || "Failed" });
    }
  });
  app.patch("/api/coach/discount-codes/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const parsed = discountCodeBaseSchema.partial().safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const data: any = { ...parsed.data };
      if (data.expiresAt !== undefined) data.expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
      const row = await storage.updateCoachDiscountCode(id, userId, data);
      if (!row) return res.status(404).json({ message: "Code not found" });
      res.json(row);
    } catch (e: any) {
      if (e?.code === "23505") return res.status(409).json({ message: "You already have a code with that name" });
      res.status(500).json({ message: e?.message || "Failed" });
    }
  });
  app.delete("/api/coach/discount-codes/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const ok = await storage.deleteCoachDiscountCode(id, userId);
      if (!ok) return res.status(404).json({ message: "Code not found" });
      res.json({ ok: true });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // Athlete-facing: validate a discount code against a coach + amount.
  // Returns the discount preview without consuming the code (consumption
  // happens at session-checkout time so we don't decrement on cart abandon).
  app.post("/api/coach/:coachUserId/discount-codes/validate", isAuthenticated, async (req, res) => {
    try {
      const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
      const amountCents = Number.isFinite(req.body?.amountCents) ? Math.round(req.body.amountCents) : 0;
      if (!code) return res.status(400).json({ message: "Enter a discount code" });
      if (amountCents <= 0) return res.status(400).json({ message: "Invalid amount" });
      const coachUserId = String(req.params.coachUserId);
      const dc = await storage.findCoachDiscountCode(coachUserId, code);
      if (!dc || !dc.isActive) return res.status(404).json({ message: "Code not found" });
      if (dc.expiresAt && dc.expiresAt < new Date()) return res.status(410).json({ message: "This code has expired" });
      if (dc.maxRedemptions && dc.redemptionCount >= dc.maxRedemptions) {
        return res.status(410).json({ message: "This code has reached its limit" });
      }
      const discountCents = dc.discountType === "percent"
        ? Math.round(amountCents * (dc.discountValue / 100))
        : Math.min(amountCents, dc.discountValue);
      const finalCents = Math.max(0, amountCents - discountCents);
      res.json({
        id: dc.id,
        code: dc.code,
        discountType: dc.discountType,
        discountValue: dc.discountValue,
        discountCents,
        finalCents,
      });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // -- Accolades ------------------------------------------------------------
  const accoladeBodySchema = z.object({
    title: z.string().trim().min(1).max(120),
    year: z.number().int().min(1900).max(2100).nullable().optional(),
    fileUrl: z.string().nullable().optional(),
    fileName: z.string().max(200).nullable().optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
  });
  app.get("/api/coach/accolades", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      res.json(await storage.listCoachAccolades(userId));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.post("/api/coach/accolades", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const parsed = accoladeBodySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      res.json(await storage.createCoachAccolade({ ...parsed.data, coachUserId: userId }));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.patch("/api/coach/accolades/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const parsed = accoladeBodySchema.partial().safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const row = await storage.updateCoachAccolade(id, userId, parsed.data);
      if (!row) return res.status(404).json({ message: "Accolade not found" });
      res.json(row);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.delete("/api/coach/accolades/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const ok = await storage.deleteCoachAccolade(id, userId);
      if (!ok) return res.status(404).json({ message: "Accolade not found" });
      res.json({ ok: true });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // -- Certifications (richer replacement for legacy text[] field) ----------
  const certBodySchema = z.object({
    title: z.string().trim().min(1).max(120),
    issuer: z.string().trim().max(120).nullable().optional(),
    year: z.number().int().min(1900).max(2100).nullable().optional(),
    fileUrl: z.string().nullable().optional(),
    fileName: z.string().max(200).nullable().optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
  });
  app.get("/api/coach/credentials", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      res.json(await storage.listCoachCertifications(userId));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.post("/api/coach/credentials", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const parsed = certBodySchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      res.json(await storage.createCoachCertification({ ...parsed.data, coachUserId: userId }));
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.patch("/api/coach/credentials/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const parsed = certBodySchema.partial().safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const row = await storage.updateCoachCertification(id, userId, parsed.data);
      if (!row) return res.status(404).json({ message: "Credential not found" });
      res.json(row);
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });
  app.delete("/api/coach/credentials/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const id = parseInt(String(req.params.id), 10);
      const ok = await storage.deleteCoachCertification(id, userId);
      if (!ok) return res.status(404).json({ message: "Credential not found" });
      res.json({ ok: true });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Failed" }); }
  });

  // Reusable upload endpoint for accolade & certification proof files.
  // Returns { fileUrl, fileName } so the client can attach it to a row via
  // the regular create/patch endpoints. Files are returned as data URIs so
  // we don't need an external object store; the 3 MB cap keeps the row small.
  const credUploadAllowed = new Set([
    "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "application/pdf",
  ]);
  const credMulterMod = await import("multer");
  const credMulter = (credMulterMod as unknown as { default: typeof import("multer") }).default;
  const credUpload = credMulter({
    storage: credMulter.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024 },
  });
  app.post("/api/coach/uploads/credential", isAuthenticated, credUpload.single("file"), async (req, res) => {
    try {
      const userId = await requireCoach(req, res); if (!userId) return;
      const file = (req as unknown as { file?: { originalname: string; buffer: Buffer; mimetype: string } }).file;
      if (!file) return res.status(400).json({ message: "No file uploaded" });
      if (!credUploadAllowed.has(file.mimetype)) {
        return res.status(415).json({ message: "Only images and PDFs are supported" });
      }
      const dataUri = `data:${file.mimetype};base64,${file.buffer.toString("base64")}`;
      res.json({ fileUrl: dataUri, fileName: file.originalname });
    } catch (e: unknown) { res.status(500).json({ message: e instanceof Error ? e.message : "Upload failed" }); }
  });

  app.patch("/api/coach/onboarding-complete", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      // Atomic conditional update: returns the row only if THIS call was
      // the one that flipped onboardingComplete false→true. Concurrent
      // requests, double-clicks, and React strict-mode double-mounts will
      // therefore receive `null` and skip the welcome email entirely.
      const flipped = await storage.completeCoachOnboardingIfPending(userId);
      if (flipped) {
        // Fire-and-forget — mailer hiccups must never block the redirect to
        // the command center. Errors are logged inside the helper.
        sendCoachWelcomeEmail({
          coachUserId: userId,
          profile: flipped,
          // Canonical origin: prefer APP_URL/PUBLIC_APP_URL so links resolve
          // to the public domain in production rather than the internal
          // proxy host. Falls back to the request host for local dev.
          origin: process.env.PUBLIC_APP_URL || process.env.APP_URL || `${req.protocol}://${req.get("host")}`,
        }).catch(() => undefined);
        return res.json(flipped);
      }
      // Already complete (or no profile row yet — extremely unlikely since
      // the wizard creates one on Step 2). Idempotent upsert keeps prior
      // behavior of always returning a coach profile to the client.
      const profile = await storage.upsertCoachProfile({ coachUserId: userId, onboardingComplete: true });
      res.json(profile);
    } catch (e: unknown) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Unknown error" });
    }
  });

  // Slug availability check for the onboarding wizard and settings page.
  // Returns { available: boolean } — 200 even when slug is taken so the
  // client can render an inline error without treating it as a fetch failure.
  app.get("/api/coach/slug-check", isAuthenticated, async (req, res) => {
    try {
      const slug = typeof req.query.slug === "string" ? req.query.slug.trim() : "";
      if (!slug || slug.length < 2) return res.json({ available: false });
      const existing = await storage.getCoachProfileBySlug(slug);
      if (!existing) return res.json({ available: true });
      // A slug that belongs to the current coach is still "available" for them.
      const userId = getUserId(req);
      res.json({ available: existing.coachUserId === userId });
    } catch (e: unknown) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Unknown error" });
    }
  });

  app.get("/api/coach/branding", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const coachProfile = await storage.getCoachForClient(userId);
      if (!coachProfile) return res.json(null);
      const { coachUserId, id, createdAt, updatedAt, ...branding } = coachProfile;
      res.json(branding);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/c/:slug", async (req, res) => {
    try {
      const profile = await storage.getCoachProfileBySlug(String(req.params.slug));
      if (!profile) return res.status(404).json({ message: "Coach not found" });
      const coachUser = await authStorage.getUser(profile.coachUserId);
      const displayName = profile.businessName ||
        (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Coach");

      // Pull pricing & credentials added in task #195. Fail-soft: if any one
      // table is empty/missing, we still render the rest of the profile.
      // Task #260 also includes weekly availability windows so the public
      // landing page can show prospective athletes when this coach is free.
      const [rates, activePromo, accolades, certifications, availability] = await Promise.all([
        storage.listCoachRates(profile.coachUserId).catch(() => []),
        storage.getActiveCoachPromo(profile.coachUserId).catch(() => undefined),
        storage.listCoachAccolades(profile.coachUserId).catch(() => []),
        storage.listCoachCertifications(profile.coachUserId).catch(() => []),
        storage.getCoachAvailability(profile.coachUserId).catch(() => []),
      ]);

      res.json({
        coachUserId: profile.coachUserId,
        displayName,
        slug: profile.slug,
        bio: profile.bio,
        tagline: profile.tagline,
        logoUrl: profile.logoUrl,
        brandColorHex: profile.brandColorHex,
        accentColorHex: profile.accentColorHex,
        heroImageUrl: profile.heroImageUrl,
        // Marketplace fields — always included; null when not set
        specialties: profile.specialties ?? [],
        coachingStyle: profile.coachingStyle ?? null,
        sessionRateCents: profile.sessionRateCents ?? null,
        // Legacy text[]; kept for backwards compatibility but UI prefers the
        // structured `certifications` array below.
        certificationsLegacy: profile.certifications ?? [],
        location: profile.location ?? null,
        pronouns: profile.pronouns ?? null,
        yearsExperience: profile.yearsExperience ?? null,
        // Task #195
        rates: rates.filter((r) => r.isActive),
        promo: activePromo ?? null,
        accolades,
        certifications,
        // Task #260 — public scheduling info for landing-page display
        availability,
        defaultBufferMinutes: profile.defaultBufferMinutes ?? 0,
        minLeadHours: profile.minLeadHours ?? 0,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/c/:slug/join", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getCoachProfileBySlug(String(req.params.slug));
      if (!profile) return res.status(404).json({ message: "Coach not found" });
      if (profile.coachUserId === userId) return res.status(400).json({ message: "Cannot join your own roster" });
      const result = await enforceAndAddCoachClient(profile.coachUserId, userId);
      if (!result.ok) return res.status(402).json({ message: result.message, code: "SLOT_LIMIT" });
      if (result.alreadyJoined) return res.json({ message: "Already on this coach's roster", alreadyJoined: true });
      res.json({ message: "Successfully joined coach roster" });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Coach Marketplace / Directory ─────────────────────────────────────────
  // Public coach directory — returns up to 50 coaches with isPubliclyListed=true.
  // Query params: q (keyword), style (online|inperson|hybrid), specialties
  // (comma-separated), pronouns. Requires athlete role.
  app.get("/api/coaches", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const q = typeof req.query.q === "string" ? req.query.q.trim() : undefined;
      const style = typeof req.query.style === "string" ? req.query.style.trim() : undefined;
      const pronouns = typeof req.query.pronouns === "string" ? req.query.pronouns.trim() : undefined;
      const specialtiesRaw = typeof req.query.specialties === "string" ? req.query.specialties : "";
      const specialties = specialtiesRaw ? specialtiesRaw.split(",").map((s) => s.trim()).filter(Boolean) : [];

      // Fetch coaches from storage (style/pronouns/specialties filtered there; q deferred to route)
      const [coaches, savedIds] = await Promise.all([
        storage.getPublicCoaches({ style: style || undefined, specialties: specialties.length ? specialties : undefined, pronouns: pronouns || undefined }),
        storage.getSavedCoachIds(userId),
      ]);
      const savedSet = new Set(savedIds);

      // Build display names — batch auth user lookup for coaches without businessName
      const missingNameIds = coaches.filter((c) => !c.businessName).map((c) => c.coachUserId);
      const nameMap = new Map<string, string>();
      if (missingNameIds.length > 0) {
        await Promise.all(missingNameIds.map(async (id) => {
          try {
            const u = await authStorage.getUser(id);
            if (u?.firstName) {
              nameMap.set(id, `${u.firstName} ${u.lastName || ""}`.trim());
            }
          } catch { /* skip */ }
        }));
      }

      let result = coaches.map((c) => ({
        coachUserId: c.coachUserId,
        displayName: c.businessName || nameMap.get(c.coachUserId) || "Coach",
        slug: c.slug,
        logoUrl: c.logoUrl,
        tagline: c.tagline,
        specialties: c.specialties,
        coachingStyle: c.coachingStyle,
        sessionRateCents: c.sessionRateCents,
        location: c.location,
        pronouns: c.pronouns,
        yearsExperience: c.yearsExperience,
        isSaved: savedSet.has(c.coachUserId),
      }));

      // Keyword filter applied here so it works against the computed displayName (not just businessName)
      if (q) {
        const lq = q.toLowerCase();
        result = result.filter((c) => {
          return (
            c.displayName.toLowerCase().includes(lq) ||
            c.specialties.some((s) => s.toLowerCase().includes(lq)) ||
            (c.tagline || "").toLowerCase().includes(lq)
          );
        });
      }

      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/coaches/saved — the current athlete's saved coach list (athlete only, no 50-cap)
  app.get("/api/coaches/saved", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      // Uses a direct join — not subject to the 50-result browse cap
      const coaches = await storage.getSavedCoachProfiles(userId);
      if (coaches.length === 0) return res.json([]);

      // Enrich display names for coaches without businessName
      const missingNameIds = coaches.filter((c) => !c.businessName).map((c) => c.coachUserId);
      const nameMap = new Map<string, string>();
      if (missingNameIds.length > 0) {
        await Promise.all(missingNameIds.map(async (id) => {
          try {
            const u = await authStorage.getUser(id);
            if (u?.firstName) nameMap.set(id, `${u.firstName} ${u.lastName || ""}`.trim());
          } catch { /* skip */ }
        }));
      }

      const result = coaches.map((c) => ({
        coachUserId: c.coachUserId,
        displayName: c.businessName || nameMap.get(c.coachUserId) || "Coach",
        slug: c.slug,
        logoUrl: c.logoUrl,
        tagline: c.tagline,
        specialties: c.specialties,
        coachingStyle: c.coachingStyle,
        sessionRateCents: c.sessionRateCents,
        location: c.location,
        pronouns: c.pronouns,
        yearsExperience: c.yearsExperience,
        isSaved: true,
      }));
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // POST /api/coaches/:coachUserId/save — bookmark a coach (athlete only)
  app.post("/api/coaches/:coachUserId/save", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const coachUserId = String(req.params.coachUserId);
      if (coachUserId === userId) return res.status(400).json({ message: "Cannot save yourself" });

      // Verify target is a real, publicly-listed coach profile
      const coachProfile = await storage.getCoachProfile(coachUserId);
      if (!coachProfile || !coachProfile.isPubliclyListed) {
        return res.status(404).json({ message: "Coach not found in directory" });
      }

      await storage.saveCoach(userId, coachUserId);
      res.json({ saved: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // DELETE /api/coaches/:coachUserId/save — unbookmark a coach (athlete only)
  app.delete("/api/coaches/:coachUserId/save", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const coachUserId = String(req.params.coachUserId);
      await storage.unsaveCoach(userId, coachUserId);
      res.json({ saved: false });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ─── Session Booking ────────────────────────────────────────────────────────

  // POST /api/sessions — athlete requests a session with a coach they're connected to
  app.post("/api/sessions", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const { coachUserId, type, note, scheduledAt } = req.body;
      if (!coachUserId) return res.status(400).json({ message: "coachUserId is required" });

      // Rate-limit: don't allow a new request if one is already pending/confirmed
      const existing = await storage.getSessionsForAthlete(userId);
      const activeWithCoach = existing.find(
        (s) => s.coachUserId === coachUserId && (s.status === "requested" || s.status === "confirmed")
      );
      if (activeWithCoach) return res.status(409).json({ message: "You already have an active session request with this coach" });

      // Pull the rate from the coach profile (display-only) — also validates coachUserId is a real coach
      const coachProfile = await storage.getCoachProfile(coachUserId);
      if (!coachProfile) return res.status(400).json({ message: "Coach not found" });
      // Task #195: fall back to the cheapest active coach_rates row when the
      // legacy sessionRateCents is unset, so coaches who only use the new
      // pricing UI (e.g. onboarding-path) still trigger paid checkout.
      let rateCents: number | null = coachProfile?.sessionRateCents ?? null;
      if (!rateCents || rateCents <= 0) {
        try {
          const rates = await storage.listCoachRates(coachUserId);
          const activePrices = rates.filter((r) => r.isActive).map((r) => r.priceCents);
          if (activePrices.length > 0) rateCents = Math.min(...activePrices);
        } catch { /* non-blocking */ }
      }

      // Validate scheduledAt against coach availability + Task #260 buffer
      // and minimum-lead-time. Reject (don't silently strip) when the
      // requested time would violate either, so the athlete gets a clear
      // 409 instead of silently submitting a time-less request.
      let resolvedScheduledAt: Date | undefined;
      if (scheduledAt) {
        const requestedDate = new Date(scheduledAt);
        if (isNaN(requestedDate.getTime())) {
          return res.status(400).json({ message: "Invalid scheduledAt" });
        }

        const minLeadHours = coachProfile.minLeadHours ?? 0;
        const bufferMinutes = coachProfile.defaultBufferMinutes ?? 0;
        const minLeadMs = minLeadHours * 60 * 60 * 1000;
        const earliest = Date.now() + minLeadMs;
        if (requestedDate.getTime() < earliest) {
          return res.status(409).json({
            message: minLeadHours > 0
              ? `This coach requires at least ${minLeadHours} hour${minLeadHours === 1 ? "" : "s"} lead time before booking.`
              : "Requested time is in the past.",
          });
        }

        const coachSlots = await storage.getCoachAvailability(coachUserId);
        if (coachSlots.length === 0) {
          // Coach has no availability set — accept the provided time as-is
          resolvedScheduledAt = requestedDate;
        } else {
          // Verify the requested time falls within a valid availability window
          const dayOfWeek = requestedDate.getDay();
          const hour = requestedDate.getHours();
          const validWindow = coachSlots.find(
            (s) => s.dayOfWeek === dayOfWeek && hour >= s.startHour && hour < s.endHour
          );
          if (!validWindow) {
            return res.status(409).json({ message: "Requested time is outside the coach's availability." });
          }
          resolvedScheduledAt = requestedDate;
        }

        // Buffer-aware overlap check: treat each existing live session as
        // occupying [scheduledAt - buffer, scheduledAt + duration + buffer]
        // so we never book an athlete back-to-back when the coach wants
        // breathing room between sessions.
        // Window must cover the worst case: an existing session that
        // started up to (MAX_DURATION + buffer) ago could still extend
        // into the requested slot, and one starting (60min + buffer)
        // after the request could still bump it. Using a fixed ±6h
        // window would miss conflicts for long sessions (up to 480min)
        // or large buffers (up to 180min).
        const MAX_SESSION_MS = 8 * 60 * 60 * 1000; // 480-min cap on durationMinutes
        const bufferMs = bufferMinutes * 60 * 1000;
        const requestedEndMs = requestedDate.getTime() + 60 * 60 * 1000; // assume 60-min request
        const liveSessions = await storage.getSessionsForCoachInRange(
          coachUserId,
          new Date(requestedDate.getTime() - MAX_SESSION_MS - bufferMs),
          new Date(requestedEndMs + bufferMs),
        );
        const conflict = liveSessions.find((s) => {
          if (!s.scheduledAt) return false;
          if (s.status === "cancelled" || s.status === "declined") return false;
          const start = new Date(s.scheduledAt).getTime() - bufferMinutes * 60 * 1000;
          const end = new Date(s.scheduledAt).getTime()
            + (s.durationMinutes ?? 60) * 60 * 1000
            + bufferMinutes * 60 * 1000;
          return requestedDate.getTime() < end && requestedEndMs > start;
        });
        if (conflict) {
          return res.status(409).json({
            message: bufferMinutes > 0
              ? `That time conflicts with another session (this coach keeps a ${bufferMinutes}-minute buffer between sessions).`
              : "That time is already booked.",
          });
        }
      }

      const session = await storage.createCoachSession({
        coachUserId,
        athleteUserId: userId,
        type: type === "inperson" ? "inperson" : "online",
        status: "requested",
        note: note?.trim() || null,
        rateCents,
        durationMinutes: 60,
        scheduledAt: resolvedScheduledAt,
      });

      // Notify coach of new session request
      try {
        const athleteUser = await authStorage.getUser(userId);
        const athleteName = athleteUser?.firstName
          ? `${athleteUser.firstName} ${athleteUser.lastName || ""}`.trim()
          : "An athlete";
        await storage.createCoachAlert({
          coachUserId,
          clientUserId: userId,
          type: "session_request",
          severity: "info",
          message: `${athleteName} requested a ${session.type === "inperson" ? "in-person" : "online"} session.`,
          suggestedAction: "Review and confirm in Command Center.",
          payload: { sessionId: session.id },
        });
      } catch { /* non-blocking */ }

      res.json(session);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // POST /api/sessions/:id/checkout — athlete initiates Stripe payment for a paid session
  // Optional body.discountCode lets the athlete apply one of the coach's promo
  // codes. The discount is computed against `session.rateCents`, the session
  // amount is updated in our DB to match what Stripe will charge, and the
  // discount code id is forwarded in Stripe metadata so the webhook can
  // increment the redemption counter only after the charge succeeds.
  app.post("/api/sessions/:id/checkout", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });

      const session = await storage.getCoachSessionById(id);
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.athleteUserId !== userId) return res.status(403).json({ message: "Not your session" });
      if (!session.rateCents || session.rateCents <= 0) return res.status(400).json({ message: "This session has no charge" });
      if (session.paymentStatus === "paid") return res.status(409).json({ message: "Session already paid" });

      // Optional discount code — validate up-front (no DB mutations yet so
      // we can short-circuit to an existing Stripe session if no code was
      // applied).
      const rawCode = typeof req.body?.discountCode === "string" ? req.body.discountCode.trim() : "";
      let chargeAmount = session.rateCents;
      let appliedDiscountId: number | null = null;
      if (rawCode) {
        const dc = await storage.findCoachDiscountCode(session.coachUserId, rawCode);
        if (!dc || !dc.isActive) return res.status(400).json({ message: "Invalid discount code" });
        if (dc.expiresAt && dc.expiresAt < new Date()) return res.status(400).json({ message: "This code has expired" });
        if (dc.maxRedemptions && dc.redemptionCount >= dc.maxRedemptions) {
          return res.status(400).json({ message: "This code has reached its limit" });
        }
        const off = dc.discountType === "percent"
          ? Math.round(session.rateCents * (dc.discountValue / 100))
          : Math.min(session.rateCents, dc.discountValue);
        chargeAmount = Math.max(50, session.rateCents - off); // 50¢ Stripe minimum
        appliedDiscountId = dc.id;
      }

      const { createSessionPaymentCheckout } = await import("./stripe-service");

      // Idempotency: if a checkout session was already created and is still
      // open, reuse it ONLY when the price (and discount selection) hasn't
      // changed. If the user has now applied a discount (or removed one), we
      // must expire the stale session and create a fresh one — otherwise
      // they'd be redirected to a checkout that charges the wrong amount and
      // bypasses redemption metadata.
      if (session.stripeCheckoutSessionId) {
        try {
          const { default: StripeCtor } = await import("stripe");
          if (process.env.STRIPE_SECRET_KEY) {
            const stripe = new StripeCtor(process.env.STRIPE_SECRET_KEY);
            const existing = await stripe.checkout.sessions.retrieve(session.stripeCheckoutSessionId);
            if (existing.status === "open" && existing.url) {
              const sameAmount = (existing.amount_total ?? null) === chargeAmount;
              const sameDiscount = (existing.metadata?.discountCodeId ?? null) ===
                (appliedDiscountId != null ? String(appliedDiscountId) : null);
              if (sameAmount && sameDiscount) {
                return res.json({ url: existing.url });
              }
              // Otherwise expire so the old link cannot be paid at the wrong
              // amount or without the new discount metadata.
              try { await stripe.checkout.sessions.expire(existing.id); } catch { /* best-effort */ }
            }
            // Session expired or completed — fall through to create a fresh one
          }
        } catch { /* fall through to create a new checkout */ }
      }

      // NOTE: `session.rateCents` is intentionally NOT mutated to
      // `chargeAmount`. It stays as the immutable base price the coach
      // listed. Discount math is always computed from this base, so
      // reapplying the same code (or retrying /checkout) cannot
      // compound the discount and ratchet the charge down toward zero.
      // The actual amount charged lives on the Stripe checkout/payment
      // intent (and is recoverable from Stripe at any time).
      const origin = `${req.protocol}://${req.get("host")}`;

      // Fetch coach name for the line item label
      let coachLabel = "1:1 Coaching Session";
      try {
        const cp = await storage.getCoachProfile(session.coachUserId);
        if (cp?.businessName) {
          coachLabel = `1:1 Session with ${cp.businessName}`;
        } else {
          const coachUser = await authStorage.getUser(session.coachUserId);
          if (coachUser?.firstName) {
            coachLabel = `1:1 Session with ${coachUser.firstName} ${coachUser.lastName || ""}`.trim();
          }
        }
      } catch { /* keep default label */ }

      const result = await createSessionPaymentCheckout({
        athleteUserId: userId,
        coachUserId: session.coachUserId,
        sessionId: id,
        rateCents: chargeAmount,
        sessionLabel: coachLabel,
        origin,
        discountCodeId: appliedDiscountId,
      });

      if (!result.configured || !result.url) {
        // 502 = Stripe not yet configured (key/price missing) — expected fallback.
        // 503 = Stripe API error — transient failure; must not silently book unpaid.
        const httpStatus = result.reason === "stripe_error" ? 503 : 502;
        return res.status(httpStatus).json({ message: result.message || "Payment not configured" });
      }

      // Persist the Stripe checkout session ID so the webhook can reconcile
      // using a stable Stripe identifier rather than trusting only metadata.
      if (result.checkoutSessionId) {
        await storage.updateCoachSession(id, { stripeCheckoutSessionId: result.checkoutSessionId });
      }

      res.json({ url: result.url });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/sessions — athlete fetches their own sessions enriched with coach display name
  app.get("/api/sessions", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const sessions = await storage.getSessionsForAthlete(userId);

      // Enrich each session with the coach's display name
      const coachNameCache = new Map<string, string>();
      const enriched = await Promise.all(
        sessions.map(async (s) => {
          let coachDisplayName = coachNameCache.get(s.coachUserId);
          if (!coachDisplayName) {
            try {
              const cp = await storage.getCoachProfile(s.coachUserId);
              if (cp?.businessName) {
                coachDisplayName = cp.businessName;
              } else {
                const u = await authStorage.getUser(s.coachUserId);
                coachDisplayName = u?.firstName
                  ? `${u.firstName} ${u.lastName || ""}`.trim()
                  : "Coach";
              }
            } catch {
              coachDisplayName = "Coach";
            }
            coachNameCache.set(s.coachUserId, coachDisplayName!);
          }
          // Strip private coach notes — athletes only see athleteRecap
          const { coachNotes: _private, ...safeSession } = s;
          return { ...safeSession, coachDisplayName };
        })
      );
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // DELETE /api/sessions/:id — athlete cancels their own pending (requested) session
  app.delete("/api/sessions/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });

      const existing = await storage.getCoachSessionById(id);
      if (!existing) return res.status(404).json({ message: "Session not found" });
      if (existing.athleteUserId !== userId) return res.status(403).json({ message: "Not your session" });
      if (existing.status !== "requested") return res.status(409).json({ message: "Only pending (requested) sessions can be cancelled" });

      await storage.updateCoachSession(id, { status: "cancelled" });

      // Task #260 — surface athlete-initiated cancellation in the coach's
      // command-center inbox so the coach knows the slot freed up. We don't
      // emit an alert when the cancellation was already coach-driven; this
      // path is athlete-only by the role check above.
      try {
        const athleteUser = await authStorage.getUser(userId);
        const athleteName = athleteUser?.firstName
          ? `${athleteUser.firstName} ${athleteUser.lastName || ""}`.trim()
          : "Your athlete";
        await storage.createCoachAlert({
          coachUserId: existing.coachUserId,
          clientUserId: userId,
          type: "session_cancelled",
          severity: "info",
          message: `${athleteName} cancelled their pending session request.`,
          suggestedAction: "No action needed — the slot is free again.",
          payload: { sessionId: id },
        });
      } catch { /* non-blocking */ }

      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // POST /api/sessions/:id/reschedule-request — athlete proposes a new time
  // for a confirmed session. The session itself stays at its current time;
  // we just stash the proposal on the row and surface it to the coach as an
  // alert. Coach can Accept (which moves the session) or Decline.
  app.post("/api/sessions/:id/reschedule-request", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });

      const existing = await storage.getCoachSessionById(id);
      if (!existing) return res.status(404).json({ message: "Session not found" });
      if (existing.athleteUserId !== userId) return res.status(403).json({ message: "Not your session" });
      if (existing.status !== "confirmed") {
        return res.status(409).json({ message: "Only confirmed sessions can be rescheduled" });
      }
      if (existing.proposedScheduledAt) {
        return res.status(409).json({ message: "A reschedule request is already pending" });
      }

      const { proposedScheduledAt, proposedDurationMinutes, proposedNote } = req.body ?? {};
      if (!proposedScheduledAt) return res.status(400).json({ message: "proposedScheduledAt is required" });
      const date = new Date(proposedScheduledAt);
      if (isNaN(date.getTime())) return res.status(400).json({ message: "Invalid proposedScheduledAt" });
      if (date.getTime() <= Date.now()) return res.status(400).json({ message: "Proposed time must be in the future" });

      // Reject a no-op proposal where neither time nor duration changes.
      const sameTime = existing.scheduledAt && new Date(existing.scheduledAt).getTime() === date.getTime();
      const incomingDuration = typeof proposedDurationMinutes === "number" && proposedDurationMinutes > 0
        ? Math.min(480, Math.round(proposedDurationMinutes))
        : (existing.durationMinutes ?? 60);
      const sameDuration = incomingDuration === (existing.durationMinutes ?? 60);
      if (sameTime && sameDuration) {
        return res.status(400).json({ message: "Proposed time matches the current session" });
      }

      const trimmedNote = typeof proposedNote === "string" ? proposedNote.trim().slice(0, 500) : "";

      // Atomic conditional update so two concurrent requests can't both win
      // and double-fire the coach alert. Only one row will match
      // (status=confirmed AND no existing proposal) and `returning()` lets
      // us detect the loser.
      const [claimed] = await db
        .update(coachSessions)
        .set({
          proposedScheduledAt: date,
          proposedDurationMinutes: incomingDuration,
          proposedNote: trimmedNote || null,
        })
        .where(
          and(
            eq(coachSessions.id, id),
            eq(coachSessions.athleteUserId, userId),
            eq(coachSessions.status, "confirmed"),
            isNull(coachSessions.proposedScheduledAt),
          ),
        )
        .returning();
      if (!claimed) {
        return res.status(409).json({ message: "A reschedule request is already pending" });
      }

      // Surface to the coach via the existing alerts inbox.
      try {
        const athleteUser = await authStorage.getUser(userId);
        const athleteName = athleteUser?.firstName
          ? `${athleteUser.firstName} ${athleteUser.lastName || ""}`.trim()
          : "Your athlete";
        const friendly = date.toLocaleDateString("en-US", {
          weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        });
        await storage.createCoachAlert({
          coachUserId: existing.coachUserId,
          clientUserId: userId,
          type: "session_reschedule",
          severity: "info",
          message: `${athleteName} requested to reschedule a session to ${friendly}.`,
          suggestedAction: "Open the session and Accept or Decline the new time.",
          payload: {
            sessionId: id,
            proposedScheduledAt: date.toISOString(),
            proposedDurationMinutes: incomingDuration,
          },
        });
      } catch { /* non-blocking */ }

      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // DELETE /api/sessions/:id/reschedule-request — athlete withdraws a
  // pending reschedule proposal before the coach has acted on it.
  app.delete("/api/sessions/:id/reschedule-request", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });

      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });

      const existing = await storage.getCoachSessionById(id);
      if (!existing) return res.status(404).json({ message: "Session not found" });
      if (existing.athleteUserId !== userId) return res.status(403).json({ message: "Not your session" });
      if (!existing.proposedScheduledAt) return res.status(409).json({ message: "No pending reschedule request" });

      await storage.updateCoachSession(id, {
        proposedScheduledAt: null,
        proposedDurationMinutes: null,
        proposedNote: null,
      });

      // Resolve the open coach alert tied to *this* session so the
      // command-center inbox stays accurate when the athlete withdraws.
      // Match by sessionId (not just type+client) so an athlete with
      // multiple pending reschedules doesn't have the wrong alert closed.
      try {
        const open = await storage.findOpenAlertBySessionId(
          existing.coachUserId, id, "session_reschedule",
        );
        if (open) {
          await storage.resolveCoachAlert(open.id, existing.coachUserId, "Athlete withdrew the request");
        }
      } catch { /* non-blocking */ }

      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/coach/sessions/:id — coach fetches a single session by id.
  // Used by /coach/schedule to deep-link into a session modal even when the
  // session is outside the currently-viewed calendar month.
  app.get("/api/coach/sessions/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });

      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });

      const session = await storage.getCoachSessionById(id);
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.coachUserId !== userId) return res.status(403).json({ message: "Not your session" });

      let athleteDisplayName = "Athlete";
      try {
        const u = await authStorage.getUser(session.athleteUserId);
        if (u?.firstName) athleteDisplayName = `${u.firstName} ${u.lastName || ""}`.trim();
      } catch { /* skip */ }

      res.json({ ...session, athleteDisplayName });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ─── Calendar (.ics) endpoints — Task #178 ─────────────────────────────
  // Resolves a coach's display name (preferring business name, then user's
  // first/last name, then the literal "Coach"). Used to label calendar events.
  async function resolveCoachName(coachUserId: string): Promise<string> {
    try {
      const cp = await storage.getCoachProfile(coachUserId);
      if (cp?.businessName) return cp.businessName;
      const u = await authStorage.getUser(coachUserId);
      if (u?.firstName) return `${u.firstName} ${u.lastName || ""}`.trim();
    } catch { /* fall through */ }
    return "Coach";
  }
  async function resolveAthleteName(athleteUserId: string): Promise<string> {
    try {
      const u = await authStorage.getUser(athleteUserId);
      if (u?.firstName) return `${u.firstName} ${u.lastName || ""}`.trim();
    } catch { /* fall through */ }
    return "Athlete";
  }

  function originFor(req: import("express").Request): string {
    return process.env.APP_URL ?? `${req.protocol}://${req.get("host")}`;
  }

  // GET /api/sessions/:id/calendar.ics — athlete download of a single
  // confirmed session as an .ics file. Cancelled/declined sessions still
  // download but are emitted as METHOD:CANCEL so the client removes them.
  app.get("/api/sessions/:id/calendar.ics", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "athlete") return res.status(403).json({ message: "Athlete account required" });
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });
      const session = await storage.getCoachSessionById(id);
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.athleteUserId !== userId) return res.status(403).json({ message: "Not your session" });
      if (!session.scheduledAt) return res.status(409).json({ message: "Session has no scheduled time yet" });

      const counterpartName = await resolveCoachName(session.coachUserId);
      const ics = buildSingleSessionIcs({
        session,
        counterpartName,
        appUrl: originFor(req),
      });
      if (!ics) return res.status(409).json({ message: "Cannot build calendar event" });
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="volt-session-${session.id}.ics"`);
      res.setHeader("Cache-Control", "no-store");
      res.send(ics);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/coach/sessions/:id/calendar.ics — coach download of a single
  // session as an .ics file (mirrors the athlete endpoint, opposite role).
  app.get("/api/coach/sessions/:id/calendar.ics", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });
      const session = await storage.getCoachSessionById(id);
      if (!session) return res.status(404).json({ message: "Session not found" });
      if (session.coachUserId !== userId) return res.status(403).json({ message: "Not your session" });
      if (!session.scheduledAt) return res.status(409).json({ message: "Session has no scheduled time yet" });

      const counterpartName = await resolveAthleteName(session.athleteUserId);
      const ics = buildSingleSessionIcs({
        session,
        counterpartName,
        appUrl: originFor(req),
      });
      if (!ics) return res.status(409).json({ message: "Cannot build calendar event" });
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="volt-session-${session.id}.ics"`);
      res.setHeader("Cache-Control", "no-store");
      res.send(ics);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // POST /api/sessions/calendar/token — issue (or fetch) the long-lived
  // opaque token used for the per-user subscription feed. Idempotent: a
  // user that already has a token gets the same one back so existing
  // calendar subscriptions keep working.
  app.post("/api/sessions/calendar/token", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (!userProfile) return res.status(404).json({ message: "Profile not found" });
      const token = await storage.ensureCalendarFeedToken(userId);
      const url = `${originFor(req)}/api/sessions/calendar.ics?token=${encodeURIComponent(token)}`;
      const webcalUrl = url.replace(/^https?:/, "webcal:");
      res.json({ token, url, webcalUrl });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/sessions/calendar.ics?token=... — public (token-gated) feed
  // of confirmed upcoming sessions for one user. Routed by token alone so
  // Google/Apple/Outlook can poll it without a session cookie. Cancelled
  // and declined sessions are intentionally excluded; the same UID is used
  // across reschedules so the calendar updates in place.
  app.get("/api/sessions/calendar.ics", async (req, res) => {
    try {
      const token = typeof req.query.token === "string" ? req.query.token : "";
      if (!token) return res.status(401).json({ message: "Missing token" });
      const profile = await storage.getUserProfileByCalendarToken(token);
      if (!profile?.userId) return res.status(401).json({ message: "Invalid token" });

      const userId = profile.userId;
      const role = profile.role;
      const allSessions = role === "coach"
        ? await storage.getSessionsForCoach(userId)
        : await storage.getSessionsForAthlete(userId);

      // Skip placeholder rows + terminal-negative outcomes from the feed.
      const feedable = allSessions.filter((s) =>
        s.scheduledAt != null
        && s.status !== "cancelled"
        && s.status !== "declined"
      );

      // Resolve counterpart names with a small in-flight cache so we don't
      // round-trip the auth/coach-profile tables once per session.
      const nameCache = new Map<string, string>();
      const events: { session: typeof feedable[number]; counterpartName: string; appUrl: string }[] = [];
      const appUrl = originFor(req);
      for (const s of feedable) {
        const counterpartId = role === "coach" ? s.athleteUserId : s.coachUserId;
        let counterpartName = nameCache.get(counterpartId);
        if (!counterpartName) {
          counterpartName = role === "coach"
            ? await resolveAthleteName(counterpartId)
            : await resolveCoachName(counterpartId);
          nameCache.set(counterpartId, counterpartName);
        }
        events.push({ session: s, counterpartName, appUrl });
      }

      const ics = buildSessionsFeedIcs(
        events,
        role === "coach" ? "VOLT Coaching Schedule" : "VOLT Coaching Sessions",
      );
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Content-Disposition", `inline; filename="volt-sessions.ics"`);
      // Allow short-lived caching so calendar pollers (every ~hour) don't
      // hammer the DB but still see fresh changes within a poll cycle.
      res.setHeader("Cache-Control", "private, max-age=300");
      res.send(ics);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/coach/sessions — coach fetches sessions enriched with athlete display name.
  // Optional query params `from` and `to` (ISO date strings) filter by scheduledAt range
  // — used by the calendar view at /coach/schedule to fetch a month at a time.
  app.get("/api/coach/sessions", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });

      const { from, to } = req.query;
      let sessions;
      if (typeof from === "string" && typeof to === "string") {
        const fromDate = new Date(from);
        const toDate = new Date(to);
        if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
          return res.status(400).json({ message: "Invalid from/to date" });
        }
        sessions = await storage.getSessionsForCoachInRange(userId, fromDate, toDate);
      } else {
        sessions = await storage.getSessionsForCoach(userId);
      }

      // Enrich with athlete display name
      const enriched = await Promise.all(
        sessions.map(async (s) => {
          let athleteDisplayName = "Athlete";
          try {
            const u = await authStorage.getUser(s.athleteUserId);
            if (u?.firstName) athleteDisplayName = `${u.firstName} ${u.lastName || ""}`.trim();
          } catch { /* skip */ }
          return { ...s, athleteDisplayName };
        })
      );
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Reject anything that isn't an http(s) URL — guards against javascript:, data:, etc.
  // being persisted and later rendered as a clickable Join Meeting link.
  function safeMeetingUrl(raw: unknown): string | null {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const u = new URL(trimmed);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      return trimmed;
    } catch {
      return null;
    }
  }

  // POST /api/coach/sessions — coach proactively schedules an event with an athlete on
  // their roster. Used by the schedule manager at /coach/schedule. Unlike POST /api/sessions
  // (athlete-initiated), the result starts as "confirmed" and skips the request flow.
  app.post("/api/coach/sessions", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });

      const {
        athleteUserId,
        type,
        scheduledAt,
        durationMinutes,
        meetingUrl,
        location,
        note,
      } = req.body;

      if (!athleteUserId) return res.status(400).json({ message: "athleteUserId is required" });
      if (!scheduledAt) return res.status(400).json({ message: "scheduledAt is required" });
      const date = new Date(scheduledAt);
      if (isNaN(date.getTime())) return res.status(400).json({ message: "Invalid scheduledAt" });

      const ALLOWED_TYPES = [
        "checkin",
        "virtual_training",
        "inperson_training",
        "onboarding",
        "consultation",
      ];
      if (!type || !ALLOWED_TYPES.includes(type)) {
        return res.status(400).json({ message: `type must be one of ${ALLOWED_TYPES.join(", ")}` });
      }

      // Verify the athlete is actually on this coach's roster.
      const rel = await storage.getCoachClient(userId, athleteUserId);
      if (!rel) return res.status(403).json({ message: "Athlete is not on your roster" });

      // Type-specific required fields
      const trimmedLocation = typeof location === "string" ? location.trim() : "";
      const safeUrl = safeMeetingUrl(meetingUrl);
      const VIRTUAL_TYPES = new Set(["virtual_training", "onboarding", "consultation"]);
      if (type === "inperson_training" && !trimmedLocation) {
        return res.status(400).json({ message: "Location is required for in-person training" });
      }
      if (VIRTUAL_TYPES.has(type) && !safeUrl) {
        return res.status(400).json({ message: "A valid http(s) meeting link is required for this event type" });
      }

      const duration = typeof durationMinutes === "number" && durationMinutes > 0
        ? Math.min(480, Math.round(durationMinutes))
        : 60;

      // Block double-booking: reject if this overlaps any existing non-cancelled
      // session for the same coach. The client can surface conflictingSessions
      // inline to point at the offending event(s).
      const conflicts = await storage.findCoachSessionConflicts(userId, date, duration);
      if (conflicts.length > 0) {
        const enriched = await Promise.all(
          conflicts.map(async (c) => {
            let athleteDisplayName = "Athlete";
            try {
              const u = await authStorage.getUser(c.athleteUserId);
              if (u?.firstName) athleteDisplayName = `${u.firstName} ${u.lastName || ""}`.trim();
            } catch { /* skip */ }
            return {
              id: c.id,
              type: c.type,
              status: c.status,
              scheduledAt: c.scheduledAt,
              durationMinutes: c.durationMinutes,
              athleteUserId: c.athleteUserId,
              athleteDisplayName,
            };
          }),
        );
        return res.status(409).json({
          message: "This time overlaps an existing event on your schedule.",
          conflict: true,
          conflictingSessions: enriched,
        });
      }

      const session = await storage.createCoachSession({
        coachUserId: userId,
        athleteUserId,
        type,
        status: "confirmed",
        coachInitiated: true,
        scheduledAt: date,
        durationMinutes: duration,
        meetingUrl: safeMeetingUrl(meetingUrl),
        location: typeof location === "string" && location.trim() ? location.trim() : null,
        note: typeof note === "string" && note.trim() ? note.trim() : null,
      });

      // Notify the athlete that their coach scheduled an event
      try {
        const coachProfile = await storage.getCoachProfile(userId);
        const coachUser = await authStorage.getUser(userId);
        const coachName = coachProfile?.businessName ||
          (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Your coach");
        const typeLabel: Record<string, string> = {
          checkin: "check-in",
          virtual_training: "virtual training session",
          inperson_training: "in-person training session",
          onboarding: "onboarding call",
          consultation: "consultation",
        };
        await storage.createClientNotification({
          userId: athleteUserId,
          type: "session_scheduled",
          message: `${coachName} scheduled a ${typeLabel[type]} with you for ${date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`,
          link: "/sessions",
          payload: { sessionId: session.id, type },
        });
      } catch { /* non-blocking */ }

      res.json(session);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // PATCH /api/coach/sessions/:id — coach confirms, declines, or completes a session
  app.patch("/api/coach/sessions/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });

      const id = parseInt(String(req.params.id), 10);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid session id" });

      const existing = await storage.getCoachSessionById(id);
      if (!existing) return res.status(404).json({ message: "Session not found" });
      if (existing.coachUserId !== userId) return res.status(403).json({ message: "Not your session" });

      // Short-circuit: athlete-proposed reschedule accept/decline.
      // Lives on the same PATCH endpoint so the existing edit modal can
      // continue to use one route for all session mutations.
      const { rescheduleAction } = req.body ?? {};
      if (rescheduleAction === "accept" || rescheduleAction === "decline") {
        if (!existing.proposedScheduledAt) {
          return res.status(409).json({ message: "No pending reschedule request" });
        }
        // Lifecycle guard: only act on a still-confirmed session. If the
        // session has since been cancelled / declined / completed, the
        // proposal is stale and should be cleared, not acted on.
        if (existing.status !== "confirmed") {
          await storage.updateCoachSession(id, {
            proposedScheduledAt: null,
            proposedDurationMinutes: null,
            proposedNote: null,
          });
          return res.status(409).json({
            message: "This session is no longer confirmed; the reschedule request was cleared.",
          });
        }

        if (rescheduleAction === "accept") {
          const newDate = new Date(existing.proposedScheduledAt);
          const newDuration = existing.proposedDurationMinutes ?? existing.durationMinutes ?? 60;
          // Reject acceptance of a proposal that has since drifted into the past.
          if (newDate.getTime() <= Date.now()) {
            await storage.updateCoachSession(id, {
              proposedScheduledAt: null,
              proposedDurationMinutes: null,
              proposedNote: null,
            });
            return res.status(409).json({
              message: "The proposed time is in the past. The reschedule request was cleared — ask the athlete to send a new one.",
            });
          }
          // Re-check conflicts on accept so the coach can't double-book by
          // accepting a stale proposal.
          const conflicts = await storage.findCoachSessionConflicts(userId, newDate, newDuration, id);
          if (conflicts.length > 0) {
            const enriched = await Promise.all(
              conflicts.map(async (c) => {
                let athleteDisplayName = "Athlete";
                try {
                  const u = await authStorage.getUser(c.athleteUserId);
                  if (u?.firstName) athleteDisplayName = `${u.firstName} ${u.lastName || ""}`.trim();
                } catch { /* skip */ }
                return {
                  id: c.id,
                  type: c.type,
                  status: c.status,
                  scheduledAt: c.scheduledAt,
                  durationMinutes: c.durationMinutes,
                  athleteUserId: c.athleteUserId,
                  athleteDisplayName,
                };
              }),
            );
            return res.status(409).json({
              message: "The proposed time overlaps another event on your schedule.",
              conflict: true,
              conflictingSessions: enriched,
            });
          }

          const updated = await storage.updateCoachSession(id, {
            scheduledAt: newDate,
            durationMinutes: newDuration,
            // Reset reminders so the standard scheduler will re-fire for the new time.
            remindersSent: [],
            proposedScheduledAt: null,
            proposedDurationMinutes: null,
            proposedNote: null,
          });

          try {
            const coachProfile = await storage.getCoachProfile(userId);
            const coachUser = await authStorage.getUser(userId);
            const coachName = coachProfile?.businessName ||
              (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Your coach");
            const friendly = newDate.toLocaleDateString("en-US", {
              weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
            });
            await storage.createClientNotification({
              userId: existing.athleteUserId,
              type: "session_update",
              message: `${coachName} accepted your reschedule. Your session is now on ${friendly}.`,
              link: "/schedule",
              payload: { sessionId: id, status: "confirmed", rescheduled: true },
            });
          } catch { /* non-blocking */ }

          // Resolve the matching open command-center alert (by sessionId
          // so we don't accidentally close an alert for a different
          // pending reschedule from the same athlete).
          try {
            const open = await storage.findOpenAlertBySessionId(
              userId, id, "session_reschedule",
            );
            if (open) {
              await storage.resolveCoachAlert(open.id, userId, "Accepted the new time");
            }
          } catch { /* non-blocking */ }

          return res.json(updated);
        }

        // decline
        const updated = await storage.updateCoachSession(id, {
          proposedScheduledAt: null,
          proposedDurationMinutes: null,
          proposedNote: null,
        });
        try {
          const coachProfile = await storage.getCoachProfile(userId);
          const coachUser = await authStorage.getUser(userId);
          const coachName = coachProfile?.businessName ||
            (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Your coach");
          await storage.createClientNotification({
            userId: existing.athleteUserId,
            type: "session_update",
            message: `${coachName} declined your reschedule request. The session time is unchanged.`,
            link: "/schedule",
            payload: { sessionId: id, status: existing.status, rescheduleDeclined: true },
          });
        } catch { /* non-blocking */ }

        // Resolve the matching open command-center alert (by sessionId).
        try {
          const open = await storage.findOpenAlertBySessionId(
            userId, id, "session_reschedule",
          );
          if (open) {
            await storage.resolveCoachAlert(open.id, userId, "Declined the new time");
          }
        } catch { /* non-blocking */ }

        return res.json(updated);
      }

      const { status, type, scheduledAt, durationMinutes, meetingUrl, location, note, coachNotes, athleteRecap } = req.body;
      const allowed = ["confirmed", "declined", "completed", "cancelled"];
      if (status && !allowed.includes(status)) return res.status(400).json({ message: `status must be one of ${allowed.join(", ")}` });

      const ALLOWED_TYPES = [
        "online", "inperson",
        "checkin", "virtual_training", "inperson_training",
        "onboarding", "consultation",
      ];
      if (type && !ALLOWED_TYPES.includes(type)) {
        return res.status(400).json({ message: `type must be one of ${ALLOWED_TYPES.join(", ")}` });
      }

      const isCompleting = status === "completed" && existing.status !== "completed";
      const trimmedCoachNotes = typeof coachNotes === "string" ? coachNotes.trim() : undefined;
      const trimmedAthleteRecap = typeof athleteRecap === "string" ? athleteRecap.trim() : undefined;
      const sendingRecap = (isCompleting || !status) && trimmedAthleteRecap != null && trimmedAthleteRecap !== (existing.athleteRecap ?? "");

      let parsedScheduledAt: Date | undefined;
      if (scheduledAt) {
        const d = new Date(scheduledAt);
        if (isNaN(d.getTime())) return res.status(400).json({ message: "Invalid scheduledAt" });
        parsedScheduledAt = d;
      }

      // Type-aware required-field check, using the resulting (possibly updated) type
      // and the resulting field values (incoming wins, otherwise existing).
      const effectiveType = type ?? existing.type;
      const incomingTrimmedLocation = typeof location === "string" ? location.trim() : undefined;
      const effectiveLocation = incomingTrimmedLocation !== undefined
        ? incomingTrimmedLocation
        : (existing.location ?? "");
      const incomingSafeUrl = meetingUrl !== undefined ? safeMeetingUrl(meetingUrl) : undefined;
      const effectiveUrl = incomingSafeUrl !== undefined ? incomingSafeUrl : existing.meetingUrl;
      const VIRTUAL_TYPES_PATCH = new Set(["virtual_training", "onboarding", "consultation"]);
      // Don't block cancellations / completions / declines from clearing fields
      const blockingStatus = !status || status === "confirmed";
      if (blockingStatus && effectiveType === "inperson_training" && !effectiveLocation) {
        return res.status(400).json({ message: "Location is required for in-person training" });
      }
      if (blockingStatus && VIRTUAL_TYPES_PATCH.has(effectiveType) && !effectiveUrl) {
        return res.status(400).json({ message: "A valid http(s) meeting link is required for this event type" });
      }

      const trimmedNote = typeof note === "string" ? note.trim() : undefined;

      // Block double-booking on reschedule: when the time/duration of a live
      // session changes (or a previously cancelled/declined session is being
      // reactivated), make sure the new slot doesn't overlap another live
      // session for this coach. Pure status flips like `confirmed -> completed`
      // and notes/location/url-only edits skip the check so they always go
      // through, even if legacy overlaps exist on the calendar.
      const effectiveStatus = status ?? existing.status;
      const wasLive = existing.status !== "cancelled" && existing.status !== "declined";
      const willBeLive = effectiveStatus !== "cancelled" && effectiveStatus !== "declined";
      const effectiveScheduledAt = parsedScheduledAt ?? existing.scheduledAt;
      const effectiveDuration = (typeof durationMinutes === "number" && durationMinutes > 0)
        ? Math.min(480, Math.round(durationMinutes))
        : (existing.durationMinutes ?? 60);
      const timeOrDurationChanged =
        parsedScheduledAt !== undefined ||
        (typeof durationMinutes === "number" && durationMinutes !== existing.durationMinutes);
      const reactivating = !wasLive && willBeLive;

      if (willBeLive && effectiveScheduledAt && (timeOrDurationChanged || reactivating)) {
        const conflicts = await storage.findCoachSessionConflicts(
          userId,
          new Date(effectiveScheduledAt),
          effectiveDuration,
          id,
        );
        if (conflicts.length > 0) {
          const enriched = await Promise.all(
            conflicts.map(async (c) => {
              let athleteDisplayName = "Athlete";
              try {
                const u = await authStorage.getUser(c.athleteUserId);
                if (u?.firstName) athleteDisplayName = `${u.firstName} ${u.lastName || ""}`.trim();
              } catch { /* skip */ }
              return {
                id: c.id,
                type: c.type,
                status: c.status,
                scheduledAt: c.scheduledAt,
                durationMinutes: c.durationMinutes,
                athleteUserId: c.athleteUserId,
                athleteDisplayName,
              };
            }),
          );
          return res.status(409).json({
            message: "This time overlaps another event on your schedule.",
            conflict: true,
            conflictingSessions: enriched,
          });
        }
      }

      // If the status is moving away from `confirmed`, any pending athlete
      // reschedule proposal becomes meaningless — clear it so it doesn't
      // linger on a cancelled/declined/completed session.
      const clearProposal =
        status &&
        status !== "confirmed" &&
        existing.status === "confirmed" &&
        existing.proposedScheduledAt != null;

      const updated = await storage.updateCoachSession(id, {
        ...(status ? { status } : {}),
        ...(type ? { type } : {}),
        ...(parsedScheduledAt ? { scheduledAt: parsedScheduledAt } : {}),
        ...(typeof durationMinutes === "number" && durationMinutes > 0
          ? { durationMinutes: Math.min(480, Math.round(durationMinutes)) }
          : {}),
        ...(incomingSafeUrl !== undefined ? { meetingUrl: incomingSafeUrl } : {}),
        ...(incomingTrimmedLocation !== undefined ? { location: incomingTrimmedLocation || null } : {}),
        ...(trimmedNote !== undefined ? { note: trimmedNote || null } : {}),
        ...(trimmedCoachNotes !== undefined ? { coachNotes: trimmedCoachNotes || null } : {}),
        ...(trimmedAthleteRecap !== undefined ? { athleteRecap: trimmedAthleteRecap || null } : {}),
        ...(sendingRecap ? { recapSentAt: new Date() } : {}),
        ...(clearProposal
          ? { proposedScheduledAt: null, proposedDurationMinutes: null, proposedNote: null }
          : {}),
      });

      // Notify athlete of status change or when a new recap is published
      try {
        const coachProfile = await storage.getCoachProfile(userId);
        const coachUser = await authStorage.getUser(userId);
        const coachName = coachProfile?.businessName ||
          (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Your coach");

        if (sendingRecap && trimmedAthleteRecap) {
          await storage.createClientNotification({
            userId: existing.athleteUserId,
            type: "session_recap",
            message: `${coachName} sent you a session recap: "${trimmedAthleteRecap.slice(0, 120)}${trimmedAthleteRecap.length > 120 ? "…" : ""}"`,
            link: "/sessions",
            payload: { sessionId: id, status: updated.status },
          });
        } else if (status && status !== existing.status) {
          const msgMap: Record<string, string> = {
            confirmed: `${coachName} confirmed your session request.`,
            declined: `${coachName} declined your session request.`,
            completed: `${coachName} marked your session as completed.`,
            cancelled: `${coachName} cancelled your scheduled session.`,
          };
          const msg = msgMap[status];
          if (msg) {
            await storage.createClientNotification({
              userId: existing.athleteUserId,
              type: "session_update",
              message: msg,
              link: "/sessions",
              payload: { sessionId: id, status },
            });
          }
        } else if (
          // Task #260 — coach moved a still-confirmed session in time or
          // changed its duration without changing status. Without this the
          // athlete had no way to know the meeting time had moved.
          !status &&
          timeOrDurationChanged &&
          existing.status === "confirmed" &&
          updated.scheduledAt
        ) {
          const friendly = new Date(updated.scheduledAt).toLocaleDateString("en-US", {
            weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
          });
          await storage.createClientNotification({
            userId: existing.athleteUserId,
            type: "session_update",
            message: `${coachName} rescheduled your session to ${friendly}.`,
            link: "/sessions",
            payload: { sessionId: id, status: existing.status, rescheduled: true },
          });
        }
      } catch { /* non-blocking */ }

      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/coach/availability — coach fetches their own weekly availability
  app.get("/api/coach/availability", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const slots = await storage.getCoachAvailability(userId);
      res.json(slots);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // POST /api/coach/availability — coach replaces their weekly availability
  app.post("/api/coach/availability", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });

      const { slots } = req.body;
      if (!Array.isArray(slots)) return res.status(400).json({ message: "slots must be an array" });

      const validated = slots.map((s: any) => {
        const day = parseInt(s.dayOfWeek, 10);
        const start = parseInt(s.startHour, 10);
        const end = parseInt(s.endHour, 10);
        if (isNaN(day) || day < 0 || day > 6) throw new Error("dayOfWeek must be 0-6");
        if (isNaN(start) || start < 0 || start > 23) throw new Error("startHour must be 0-23");
        if (isNaN(end) || end < 1 || end > 24) throw new Error("endHour must be 1-24");
        if (end <= start) throw new Error("endHour must be after startHour");
        return { coachUserId: userId, dayOfWeek: day, startHour: start, endHour: end };
      });

      const result = await storage.setCoachAvailability(userId, validated);
      res.json(result);
    } catch (e: any) {
      res.status(e.message.includes("must be") ? 400 : 500).json({ message: e.message });
    }
  });

  // GET /api/availability/:coachUserId — public endpoint for athletes to fetch a coach's availability
  app.get("/api/availability/:coachUserId", isAuthenticated, async (req, res) => {
    try {
      const slots = await storage.getCoachAvailability(String(req.params.coachUserId));
      res.json(slots);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // GET /api/coach/:coachUserId/booking-info — single fetch the athlete
  // booking modal uses to render the week/day calendar (Task #260). Returns
  // weekly availability windows, busy intervals for the next 28 days
  // (PII-stripped — only scheduledAt + durationMinutes), and the coach's
  // buffer + lead-time preferences so the client can color-code slots
  // green=open / grey=booked without leaking other athletes' identities.
  app.get("/api/coach/:coachUserId/booking-info", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = String(req.params.coachUserId);
      const profile = await storage.getCoachProfile(coachUserId);
      if (!profile) return res.status(404).json({ message: "Coach not found" });

      const from = new Date();
      const to = new Date(Date.now() + 28 * 24 * 60 * 60 * 1000);
      const [availability, sessions] = await Promise.all([
        storage.getCoachAvailability(coachUserId),
        storage.getSessionsForCoachInRange(coachUserId, from, to).catch(() => []),
      ]);

      const bookedSlots = sessions
        .filter(
          (s) =>
            s.scheduledAt &&
            s.status !== "cancelled" &&
            s.status !== "declined",
        )
        .map((s) => ({
          scheduledAt: s.scheduledAt!.toISOString(),
          durationMinutes: s.durationMinutes ?? 60,
        }));

      res.json({
        availability,
        bookedSlots,
        bufferMinutes: profile.defaultBufferMinutes ?? 0,
        minLeadHours: profile.minLeadHours ?? 0,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/invite", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const slot = await checkCoachSlotAvailability(userId);
      if (!slot.ok) return res.status(402).json({ message: slot.message, code: "SLOT_LIMIT" });
      const crypto = await import("crypto");
      const token = crypto.randomBytes(16).toString("hex");
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const invite = await storage.createClientInvite({ coachUserId: userId, token, expiresAt });
      res.json(invite);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/invite/:token", async (req, res) => {
    try {
      const invite = await storage.getClientInvite(String(req.params.token));
      if (!invite) return res.status(404).json({ message: "Invite not found" });
      if (invite.usedAt) return res.status(410).json({ message: "Invite already used" });
      if (new Date() > new Date(invite.expiresAt)) return res.status(410).json({ message: "Invite expired" });
      const coachProfile = await storage.getCoachProfile(invite.coachUserId);
      res.json({ invite, coachProfile });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/invite/:token/accept", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const invite = await storage.getClientInvite(String(req.params.token));
      if (!invite) return res.status(404).json({ message: "Invite not found" });
      if (invite.usedAt) return res.status(410).json({ message: "Invite already used" });
      if (new Date() > new Date(invite.expiresAt)) return res.status(410).json({ message: "Invite expired" });
      const result = await enforceAndAddCoachClient(invite.coachUserId, userId);
      if (!result.ok) return res.status(402).json({ message: result.message, code: "SLOT_LIMIT" });
      await storage.acceptClientInvite(String(req.params.token), userId);
      res.json({ success: true, coachUserId: invite.coachUserId });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/clients", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const clients = await storage.getCoachClients(userId);
      // Pull all churn-risk snapshots for this coach in one query so the per-
      // client enrichment doesn't fan out an extra read each. Snapshot may be
      // missing for clients who joined since the last scheduled scan — UI
      // treats that as "low (insufficient data)".
      const churnSnapshots = await storage.getChurnRiskSnapshotsForCoach(userId);
      const churnByClient = new Map(churnSnapshots.map((s) => [s.clientUserId, s]));
      const enriched = await Promise.all(clients.map(async (c) => {
        const [workoutLogs, activeProgram, clientUser, clientProfile, latestCheckIn] = await Promise.all([
          storage.getAllWorkoutLogs(c.clientUserId),
          storage.getActiveUserProgram(c.clientUserId),
          authStorage.getUser(c.clientUserId),
          storage.getUserProfile(c.clientUserId),
          storage.getLatestCheckIn(c.clientUserId),
        ]);
        let programName: string | null = null;
        if (activeProgram) {
          const prog = await storage.getProgram(activeProgram.programId);
          programName = prog?.name || null;
        }
        const displayName = clientProfile?.name ||
          (clientUser?.firstName ? `${clientUser.firstName} ${clientUser.lastName || ""}`.trim() : null);
        const avatarUrl = clientUser?.profileImageUrl || null;
        const lastWorkout = workoutLogs[0]?.completedAt || null;
        const pathway = (clientProfile?.pathway as PathwayKey | null | undefined) ?? null;
        let latestAdaptation: { type: string; reason: string; recordedAt: string | null } | null = null;
        if (latestCheckIn?.adaptedSessionType && latestCheckIn.adaptedSessionType !== "proceed") {
          latestAdaptation = {
            type: latestCheckIn.adaptedSessionType,
            reason: latestCheckIn.adaptationReason || "",
            recordedAt: latestCheckIn.recordedAt ? new Date(latestCheckIn.recordedAt).toISOString() : null,
          };
        }
        const snap = churnByClient.get(c.clientUserId);
        const churnRisk = snap
          ? {
              level: snap.riskLevel,
              score: snap.score,
              insufficientData: snap.insufficientData,
              computedAt: snap.computedAt ? new Date(snap.computedAt).toISOString() : null,
            }
          : null;
        return { ...c, lastWorkout, programName, totalWorkouts: workoutLogs.length, displayName, avatarUrl, pathway, latestAdaptation, churnRisk };
      }));
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #273 — Coach business KPIs (Command Center top strip).
  // Task #281 — Same payload now also carries churnRate30/90, ARPA, LTV,
  // grossMarginPct, and a 6-period churn sparkline used by the Business
  // Analytics panel.
  app.get("/api/coach/kpis", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { computeCoachKpis } = await import("./coach-kpis");
      const kpis = await computeCoachKpis(userId);
      res.json(kpis);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #281 — Update the coach's editable gross-margin% used as the
  // multiplier in the LTV formula. Body: { grossMarginPct: 0..100 }. Echoes
  // the recomputed KPIs so the panel can re-render LTV without a 2nd round
  // trip. The /api/coach/kpis cache is invalidated on the client.
  app.patch("/api/coach/business-analytics/margin", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const raw = (req.body as { grossMarginPct?: unknown } | undefined)?.grossMarginPct;
      const num = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        return res.status(400).json({ message: "grossMarginPct must be a number 0–100" });
      }
      const updated = await storage.updateCoachGrossMargin(userId, num);
      if (!updated) return res.status(404).json({ message: "Coach profile not found" });
      const { computeCoachKpis } = await import("./coach-kpis");
      const kpis = await computeCoachKpis(userId);
      res.json(kpis);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #273 — All persisted churn-risk snapshots for the coach's roster.
  // Used by the at-risk-clients section on the Command Center. Joins display
  // metadata (name) so the UI can render directly without N+1 lookups.
  app.get("/api/coach/churn-risk", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const snapshots = await storage.getChurnRiskSnapshotsForCoach(userId);
      const enriched = await Promise.all(snapshots.map(async (s) => {
        const [profile, user] = await Promise.all([
          storage.getUserProfile(s.clientUserId),
          authStorage.getUser(s.clientUserId),
        ]);
        const displayName = profile?.name
          || (user?.firstName ? `${user.firstName} ${user.lastName || ""}`.trim() : null)
          || `Client ${s.clientUserId.slice(0, 6)}`;
        return {
          clientUserId: s.clientUserId,
          displayName,
          riskLevel: s.riskLevel,
          score: s.score,
          insufficientData: s.insufficientData,
          signals: s.signals,
          computedAt: s.computedAt ? new Date(s.computedAt).toISOString() : null,
        };
      }));
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #273 — Per-client churn-risk drill-down (signal breakdown). Returns
  // the persisted snapshot if present; if missing or older than 6h, recomputes
  // on demand so coaches always see fresh signals when they open a client.
  app.get("/api/coach/clients/:clientId/churn-risk", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const clientId = String(req.params.clientId);
      const rel = await storage.getCoachClient(userId, clientId);
      if (!rel) return res.status(404).json({ message: "Client not on your roster" });
      const STALE_MS = 6 * 60 * 60 * 1000;
      let snap = await storage.getChurnRiskSnapshot(userId, clientId);
      const ageMs = snap?.computedAt ? Date.now() - new Date(snap.computedAt).getTime() : Infinity;
      if (!snap || ageMs > STALE_MS) {
        const { computeChurnRiskForClient } = await import("./coach-churn-risk");
        const result = await computeChurnRiskForClient(clientId, rel.joinedAt);
        snap = await storage.upsertChurnRiskSnapshot({
          coachUserId: userId,
          clientUserId: clientId,
          riskLevel: result.riskLevel,
          score: result.score,
          insufficientData: result.insufficientData,
          signals: result.signals,
        });
      }
      res.json({
        clientUserId: snap.clientUserId,
        riskLevel: snap.riskLevel,
        score: snap.score,
        insufficientData: snap.insufficientData,
        signals: snap.signals,
        computedAt: snap.computedAt ? new Date(snap.computedAt).toISOString() : null,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #273 — Manual rescan trigger (used by the "Refresh" affordance on
  // the at-risk section + by future ops tooling). Refreshes every snapshot
  // for the coach's roster.
  app.post("/api/coach/churn-risk/scan", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { scanCoachChurnRisk } = await import("./coach-churn-risk");
      const results = await scanCoachChurnRisk(userId);
      res.json({ scanned: results.length, high: results.filter(r => r.riskLevel === "high").length });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Roster-wide AI form-check usage rollup. Powers the coach AI usage page so
  // coaches/admins can spot abusive accounts and roughly forecast OpenAI spend
  // before the bill lands. Aggregates the per-user daily counters captured by
  // /api/video-coach/analyze. Days are UTC (matching the daily cap reset).
  //
  // Authz scopes:
  //   • role === "coach"  → restricted to that coach's roster (coach_clients).
  //   • platform admin    → all users with usage in the window, regardless of
  //                         coach assignment. Reuses the AFFILIATE_ADMIN_USERS
  //                         env-var allowlist (the only platform-admin signal
  //                         we have today). Surfaces `scope: "admin"` so the
  //                         UI can label the view.
  app.get("/api/coach/video-coach-usage", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      const { isAffiliateAdmin } = await import("./affiliate-service");
      const isAdmin = isAffiliateAdmin(userId);
      const isCoach = userProfile?.role === "coach";
      if (!isCoach && !isAdmin) {
        return res.status(403).json({ message: "Coach or admin access required" });
      }

      // Window: trailing 7 days inclusive of today (UTC).
      const days = 7;
      const today = new Date();
      const windowDates: string[] = [];
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setUTCDate(d.getUTCDate() - i);
        windowDates.push(getUtcDateString(d));
      }
      const sinceDate = windowDates[0];

      // Resolve the set of users to summarize and pull usage rows for them.
      // Admin privileges take precedence so a user who is both allowlisted
      // admin AND a coach still gets the global firehose (otherwise platform
      // admins who happen to coach would silently get under-scoped data).
      let userIds: string[];
      let usageRows: Awaited<ReturnType<typeof storage.getAllVideoCoachUsageSince>>;
      if (isAdmin) {
        usageRows = await storage.getAllVideoCoachUsageSince(sinceDate);
        userIds = Array.from(new Set(usageRows.map(r => r.userId)));
      } else {
        const clients = await storage.getCoachClients(userId);
        userIds = clients.map(c => c.clientUserId);
        usageRows = await storage.getVideoCoachUsageForUsersSince(userIds, sinceDate);
      }

      // Bucket usage rows by user.
      const byUser = new Map<string, Map<string, number>>();
      for (const row of usageRows) {
        let m = byUser.get(row.userId);
        if (!m) { m = new Map(); byUser.set(row.userId, m); }
        m.set(row.usageDate, row.count);
      }

      const enriched = await Promise.all(userIds.map(async (clientUserId) => {
        const [clientUser, clientProfile] = await Promise.all([
          authStorage.getUser(clientUserId),
          storage.getUserProfile(clientUserId),
        ]);
        const tier = clientProfile?.subscriptionTier || "free";
        const dailyLimit = VIDEO_COACH_DAILY_LIMITS[tier] ?? VIDEO_COACH_DEFAULT_DAILY_LIMIT;
        const dayMap = byUser.get(clientUserId) || new Map<string, number>();
        const dayBuckets = windowDates.map(date => {
          const count = dayMap.get(date) ?? 0;
          return { date, count, atCap: count >= dailyLimit };
        });
        const last7Days = dayBuckets.reduce((sum, d) => sum + d.count, 0);
        const capHits = dayBuckets.filter(d => d.atCap && d.count > 0).length;
        const estimatedCostCents = last7Days * VIDEO_COACH_COST_PER_CHECK_CENTS;
        const displayName = clientProfile?.name ||
          (clientUser?.firstName ? `${clientUser.firstName} ${clientUser.lastName || ""}`.trim() : null) ||
          clientUser?.email || clientUserId;
        return {
          clientUserId,
          displayName,
          avatarUrl: clientUser?.profileImageUrl || null,
          tier,
          dailyLimit,
          last7Days,
          capHits,
          estimatedCostCents,
          days: dayBuckets,
        };
      }));

      const totalUsage = enriched.reduce((s, c) => s + c.last7Days, 0);
      const totalEstimatedCostCents = totalUsage * VIDEO_COACH_COST_PER_CHECK_CENTS;
      res.json({
        scope: isAdmin ? "admin" : "coach",
        windowDays: days,
        sinceDate,
        costPerCheckCents: VIDEO_COACH_COST_PER_CHECK_CENTS,
        totalUsage,
        totalEstimatedCostCents,
        clients: enriched,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/clients/:clientId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const userProfile = await storage.getUserProfile(userId);
      if (userProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(userId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const clientId = String(req.params.clientId);
      const [profile, workoutLogs, checkIns, bodyComp, nutritionLogs, activeProgram, clientUser] = await Promise.all([
        storage.getUserProfile(clientId),
        storage.getAllWorkoutLogs(clientId),
        storage.getDailyCheckIns(clientId),
        storage.getBodyCompositionEntries(clientId),
        storage.getAllNutritionLogs(clientId),
        storage.getActiveUserProgram(clientId),
        authStorage.getUser(clientId),
      ]);
      let programName: string | null = null;
      if (activeProgram) {
        const prog = await storage.getProgram(activeProgram.programId);
        programName = prog?.name || null;
      }
      const recentWorkouts = workoutLogs.slice(0, 10);
      const recentCheckIns = checkIns.slice(0, 7);
      const recentBodyComp = bodyComp.slice(0, 5);
      const recentNutrition = nutritionLogs.slice(0, 14);
      const recentSetLogs = await Promise.all(
        recentWorkouts.slice(0, 5).map(async (w) => {
          const sets = await storage.getSetLogs(w.id);
          return { workoutLogId: w.id, completedAt: w.completedAt, sets };
        })
      );
      // Task #413 — recent equipment-aware swaps for the coach panel.
      // Hydrate the original/replacement exercise names so the UI can
      // render "Bench Press → Dumbbell Bench Press" without an extra
      // round-trip per row.
      const rawSwaps = await storage.getRecentExerciseSwapsForUser(clientId, 20);
      const recentSwaps = await Promise.all(rawSwaps.map(async (s) => {
        const [orig, repl] = await Promise.all([
          storage.getExercise(s.originalExerciseId),
          storage.getExercise(s.replacementExerciseId),
        ]);
        return {
          id: s.id,
          createdAt: s.createdAt,
          reason: s.reason,
          equipmentContext: s.equipmentContext,
          originalExerciseName: orig?.name ?? null,
          replacementExerciseName: repl?.name ?? null,
        };
      }));
      const displayName = profile?.name ||
        (clientUser?.firstName ? `${clientUser.firstName} ${clientUser.lastName || ""}`.trim() : null);
      const avatarUrl = clientUser?.profileImageUrl || null;
      const pathway = (profile?.pathway as PathwayKey | null | undefined) ?? null;
      const latestCheckInForAdapt = recentCheckIns[0];
      const latestAdaptation = latestCheckInForAdapt?.adaptedSessionType && latestCheckInForAdapt.adaptedSessionType !== "proceed"
        ? {
            type: latestCheckInForAdapt.adaptedSessionType,
            reason: latestCheckInForAdapt.adaptationReason || "",
            recordedAt: latestCheckInForAdapt.recordedAt ? new Date(latestCheckInForAdapt.recordedAt).toISOString() : null,
          }
        : null;

      // Task #265: EA snapshot for coach triage. Wrapped in a try so a bad
      // EA calc (e.g. corrupt log dates) never breaks the whole client view.
      let energyAvailabilitySnapshot: Awaited<ReturnType<typeof computeEnergyAvailability>> | null = null;
      try { energyAvailabilitySnapshot = await computeEnergyAvailability(clientId); }
      catch (eaErr: any) { console.warn(`[coach-client-detail] EA calc failed for ${clientId}:`, eaErr?.message); }

      // Task #414 — surface live shift / circadian state on the coach view
      // so the chip + adaptation reason render without an extra round-trip.
      let shiftStatus: any = null;
      try {
        const { detectCircadianDisruption, SHIFT_TYPE_LABELS } = await import("@shared/circadian");
        const todayCheckIn = recentCheckIns[0];
        const isToday = todayCheckIn?.recordedAt
          && new Date(todayCheckIn.recordedAt).toDateString() === new Date().toDateString();
        const disruption = detectCircadianDisruption({
          defaultShiftSchedule: profile?.defaultShiftSchedule ?? null,
          currentShiftType: profile?.currentShiftType ?? null,
          currentShiftStartedAt: profile?.currentShiftStartedAt ?? null,
          currentShiftEndsAt: profile?.currentShiftEndsAt ?? null,
          lastLongHaulTravelAt: profile?.lastLongHaulTravelAt ?? null,
          // Toggle drives disruption immediately even without a check-in row
          // (see /api/shift/status for matching fallback).
          onShift: (isToday ? todayCheckIn?.onShift ?? null : null) ?? !!profile?.currentShiftStartedAt,
          shiftSleepStart: isToday ? todayCheckIn?.shiftSleepStart ?? null : null,
          shiftSleepEnd: isToday ? todayCheckIn?.shiftSleepEnd ?? null : null,
          crossedTimezones: isToday ? todayCheckIn?.crossedTimezones ?? null : null,
          sleepHours: isToday ? todayCheckIn?.sleepHours ?? null : null,
        });
        const currentType = profile?.currentShiftType ?? null;
        shiftStatus = {
          currentShiftType: currentType,
          currentShiftLabel: currentType ? SHIFT_TYPE_LABELS[currentType as keyof typeof SHIFT_TYPE_LABELS] ?? currentType : null,
          currentShiftStartedAt: profile?.currentShiftStartedAt ?? null,
          currentShiftEndsAt: profile?.currentShiftEndsAt ?? null,
          lastLongHaulTravelAt: profile?.lastLongHaulTravelAt ?? null,
          disruption,
        };
      } catch (sErr: any) {
        console.warn(`[coach-client-detail] shift status failed for ${clientId}:`, sErr?.message);
      }

      res.json({
        rel,
        profile,
        displayName,
        avatarUrl,
        pathway,
        latestAdaptation,
        energyAvailability: energyAvailabilitySnapshot,
        shiftStatus,
        recentWorkouts,
        recentSetLogs,
        recentSwaps,
        recentCheckIns,
        recentBodyComp,
        recentNutrition,
        activeProgram: activeProgram ? { ...activeProgram, programName } : null,
        stats: {
          totalWorkouts: workoutLogs.length,
          lastWorkout: workoutLogs[0]?.completedAt || null,
          avgSleep: recentCheckIns.length > 0
            ? recentCheckIns.reduce((s, c) => s + (c.sleepHours || 0), 0) / recentCheckIns.length
            : null,
          avgMood: recentCheckIns.length > 0
            ? recentCheckIns.reduce((s, c) => s + (c.mood || 0), 0) / recentCheckIns.length
            : null,
        }
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/me/coach", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const rel = await storage.getClientCoach(userId);
      if (!rel) return res.json(null);
      const coachProfile = await storage.getCoachProfile(rel.coachUserId);
      res.json({ rel, coachProfile });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/me/daily-read", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = (req.body ?? {}) as {
        firstName?: string; pathway?: string;
        streak?: number; volWk?: number; volPrev?: number;
        hrv?: number | null; readiness?: number | null;
        sleep?: number | null; nextSession?: string;
      };
      const [profile, latestCheckIn, bodyEntries, activeProgram, allLogs] = await Promise.all([
        storage.getUserProfile(userId),
        storage.getLatestCheckIn(userId),
        storage.getBodyCompositionEntries(userId),
        storage.getActiveUserProgram(userId),
        storage.getAllWorkoutLogs(userId),
      ]);

      const firstName = body.firstName || profile?.name?.split(" ")[0] || "Athlete";
      const pathway = body.pathway || profile?.pathway || "general";

      const now = Date.now();
      const day = 24 * 60 * 60 * 1000;

      let volWk = body.volWk ?? null;
      let volPrev = body.volPrev ?? null;
      if (volWk == null || volPrev == null) {
        const recentLogs = allLogs.filter(l => l.completedAt && now - new Date(l.completedAt).getTime() < 14 * day);
        const setBundles = await Promise.all(recentLogs.map(l => storage.getSetLogs(l.id)));
        let w = 0, p = 0;
        recentLogs.forEach((log, i) => {
          const t = new Date(log.completedAt!).getTime();
          const v = setBundles[i].reduce((s, x) => s + ((x.weight || 0) * (x.reps || 0)), 0);
          if (t >= now - 7 * day) w += v; else p += v;
        });
        volWk = w; volPrev = p;
      }
      const volDelta = volPrev > 0 ? Math.round(((volWk - volPrev) / volPrev) * 100) : null;

      let streak = body.streak;
      if (streak == null) {
        const dates = new Set(
          allLogs.filter(l => l.completedAt).map(l => new Date(l.completedAt!).toISOString().slice(0, 10))
        );
        streak = 0;
        for (let i = 0; i < 365; i++) {
          const d = new Date(now - i * day).toISOString().slice(0, 10);
          if (dates.has(d)) streak++;
          else if (i > 0) break;
        }
      }

      const sleep = body.sleep ?? latestCheckIn?.sleepHours ?? null;
      const hrv = body.hrv ?? null;
      const recoveryScore = body.readiness ?? (() => {
        if (!latestCheckIn) return null;
        const sleepScore = sleep == null ? 50 : sleep >= 7 && sleep <= 9 ? 100 : sleep >= 6 ? 60 : 20;
        const inv = (v: number | null) => v == null ? 50 : Math.round(((5 - v) / 4) * 100);
        const dir = (v: number | null) => v == null ? 50 : Math.round(((v - 1) / 4) * 100);
        return Math.round(
          sleepScore * 0.3 +
          inv(latestCheckIn.stressLevel) * 0.2 +
          inv(latestCheckIn.sorenessLevel) * 0.2 +
          dir(latestCheckIn.mood) * 0.15 +
          dir(latestCheckIn.energy) * 0.15
        );
      })();

      const latestBody = bodyEntries[0];
      const fourWeeksAgoBody = bodyEntries.find(b => b.recordedAt && now - new Date(b.recordedAt).getTime() >= 21 * day);
      const weightDelta = (latestBody?.weight && fourWeeksAgoBody?.weight)
        ? +(latestBody.weight - fourWeeksAgoBody.weight).toFixed(1)
        : null;

      const fallback = `${firstName}, ${
        recoveryScore != null
          ? `recovery is at ${recoveryScore}/100 today.`
          : streak > 0
            ? `you're ${streak} days into your streak.`
            : `let's get a session in today.`
      } ${
        volDelta != null
          ? `Weekly volume ${volDelta >= 0 ? "+" : ""}${volDelta}% vs last week — keep the trajectory.`
          : `Open a workout when you're ready.`
      }`;

      // No Anthropic key configured → return rule-based line so the UI never breaks.
      if (!process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY) {
        return res.json({ text: fallback, source: "fallback" });
      }

      const sys = `You are VOLT AI — the intelligence layer of a $100/month elite fitness platform. You write the first thing a serious athlete reads when they open the app. Rules: 2 sentences only. Reference exactly one specific data point. No greetings. No emojis. No filler phrases ("Great job", "Keep it up"). Write like a world-class coach who has studied their data and is giving a direct, insightful observation. Start with the user's first name.`;
      const userMsg = [
        `Athlete: ${firstName}. Pathway: ${pathway}.`,
        `Streak: ${streak} days.`,
        volWk > 0 ? `Weekly volume: ${Math.round(volWk)} lbs${volDelta != null ? `, ${volDelta >= 0 ? "+" : ""}${volDelta}% vs prior week` : ""}.` : `No completed sessions in last 7 days.`,
        recoveryScore != null ? `Recovery: ${recoveryScore}/100.` : `No recovery check-in logged.`,
        sleep != null ? `Sleep last night: ${sleep}h.` : "",
        weightDelta != null ? `Body weight 4-week delta: ${weightDelta >= 0 ? "+" : ""}${weightDelta} lbs.` : "",
        activeProgram ? `Active program: week ${activeProgram.currentWeek}, day ${activeProgram.currentDay}.` : `No active program.`,
      ].filter(Boolean).join(" ");

      try {
        const r = await anthropic.messages.create({
          model: "claude-sonnet-4-20250514",
          max_tokens: 240,
          system: sys,
          messages: [{ role: "user", content: userMsg }],
        });
        const block = r.content[0];
        const text = (block && block.type === "text") ? block.text.trim() : fallback;
        res.json({ text: text || fallback, source: "anthropic" });
      } catch (err: any) {
        console.warn(`daily-read: anthropic call failed: ${err.message}`);
        res.json({ text: fallback, source: "fallback" });
      }
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/me/role", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      let profile = await storage.getUserProfile(userId);
      // Ensure a profile row always exists (covers returnTo flows that bypass /api/post-login)
      if (!profile) {
        profile = await storage.upsertUserProfile({ userId, role: "athlete" });
      }
      res.json({ role: profile.role || "athlete" });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Post-login redirect handler: assigns role for new users based on login intent
  // then redirects to the appropriate app experience
  app.get("/api/post-login", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const intent: string | undefined = (req.session as any).loginIntent;
      delete (req.session as any).loginIntent;

      const existingProfile = await storage.getUserProfile(userId);
      if (!existingProfile) {
        // Brand new user — if no role intent was captured (e.g. Google sign-in
        // from the generic button), send them to the role-selection screen
        // instead of silently defaulting to "athlete".
        if (!intent) {
          // Set a session flag so /api/auth/pick-role only accepts the choice
          // during this specific first-login window.
          (req.session as any).pendingRolePick = true;
          return res.redirect("/login-choice?pick=role");
        }

        // Apply the role they chose at login. Athletes are auto-enrolled in a
        // 14-day no-card Pro trial so the first session already has full Pro
        // features unlocked. Trial expiry is enforced by `reconcileAthleteTier`
        // in GET /api/subscription.
        const role = intent === "coach" ? "coach" : "athlete";
        if (role === "athlete") {
          const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
          await storage.upsertUserProfile({
            userId, role,
            subscriptionTier: "pro",
            subscriptionStatus: "trialing",
            trialEndsAt,
          } as Parameters<typeof storage.upsertUserProfile>[0]);
        } else {
          await storage.upsertUserProfile({ userId, role });
        }
        if (role === "coach") {
          return res.redirect("/coach");
        }
        return res.redirect("/");
      }

      // Existing user — honour their stored role, ignore the intent
      if (existingProfile.role === "coach") {
        return res.redirect("/coach");
      }
      if (existingProfile.role === "affiliate") {
        // Affiliate-only accounts (created via /affiliate-program sign-up)
        // skip the fitness home and land on their dashboard.
        return res.redirect("/affiliate");
      }
      return res.redirect("/");
    } catch (e: any) {
      return res.redirect("/");
    }
  });

  // Role picker used after Google sign-in when no intent was captured.
  // The user is already authenticated at this point; we just need to create
  // their profile with the selected role and redirect them to their dashboard.
  app.get("/api/auth/pick-role", isAuthenticated, async (req, res) => {
    try {
      // Only honour the pick if the user arrived here from the first-login
      // redirect (flagged by /api/post-login). This prevents any authenticated
      // user from arbitrarily overwriting their established role.
      if (!(req.session as any).pendingRolePick) {
        // Not a first-login context — ignore and send them to their dashboard
        const userId = getUserId(req);
        const profile = await storage.getUserProfile(userId);
        return res.redirect(profile?.role === "coach" ? "/coach" : "/");
      }
      delete (req.session as any).pendingRolePick;

      const userId = getUserId(req);
      const rawRole = req.query.role as string | undefined;
      const role = rawRole === "coach" ? "coach" : "athlete";

      // Always write the chosen role — /api/me/role may have auto-created an
      // "athlete" profile as a fallback, so we must overwrite it with the
      // user's actual selection.
      if (role === "athlete") {
        const existingProfile = await storage.getUserProfile(userId);
        if (!existingProfile || !existingProfile.subscriptionTier) {
          const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
          await storage.upsertUserProfile({
            userId, role,
            subscriptionTier: "pro",
            subscriptionStatus: "trialing",
            trialEndsAt,
          } as Parameters<typeof storage.upsertUserProfile>[0]);
        } else {
          await storage.upsertUserProfile({ userId, role });
        }
      } else {
        await storage.upsertUserProfile({ userId, role });
      }

      if (role === "coach") {
        return res.redirect("/coach");
      }
      return res.redirect("/");
    } catch (e: any) {
      return res.redirect("/login-choice?pick=role");
    }
  });

  app.get("/api/coach/clients/:clientId/exercises/:exerciseId/history", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });

      const clientId = String(req.params.clientId);
      const exerciseId = Number(String(req.params.exerciseId));
      if (isNaN(exerciseId)) return res.status(400).json({ message: "Invalid exerciseId" });

      const exercise = await storage.getExercise(exerciseId);
      if (!exercise) return res.status(404).json({ message: "Exercise not found" });

      const allLogs = await storage.getAllWorkoutLogs(clientId);
      if (allLogs.length === 0) {
        return res.json({ exerciseName: exercise.name, sessions: [] });
      }

      const logDateMap = new Map<number, string>(allLogs.map(l => [l.id, l.completedAt ? l.completedAt.toISOString() : ""]));
      const recentLogIds = allLogs.slice(0, 100).map(l => l.id);

      const allSets = await storage.getSetLogsByWorkoutLogIds(exerciseId, recentLogIds);
      if (allSets.length === 0) {
        return res.json({ exerciseName: exercise.name, sessions: [] });
      }

      const sessionMap = new Map<number, typeof allSets>();
      for (const s of allSets) {
        const arr = sessionMap.get(s.workoutLogId) || [];
        arr.push(s);
        sessionMap.set(s.workoutLogId, arr);
      }

      let globalMaxWeight = 0;
      let globalMaxRepsAtMaxWeight = 0;
      for (const s of allSets) {
        const w = s.weight ?? 0;
        const r = s.reps ?? 0;
        if (w > globalMaxWeight || (w === globalMaxWeight && r > globalMaxRepsAtMaxWeight)) {
          globalMaxWeight = w;
          globalMaxRepsAtMaxWeight = r;
        }
      }
      const globalMaxBW = allSets.filter(s => !s.weight || s.weight === 0).reduce((mx, s) => Math.max(mx, s.reps ?? 0), 0);

      const sessions = Array.from(sessionMap.entries())
        .sort((a, b) => {
          const da = logDateMap.get(a[0]) || "";
          const db2 = logDateMap.get(b[0]) || "";
          return db2.localeCompare(da);
        })
        .slice(0, 10)
        .map(([workoutLogId, sets]) => {
          const date = logDateMap.get(workoutLogId) || null;
          const sortedSets = sets.sort((a, b) => a.setNumber - b.setNumber).map(s => {
            const w = s.weight ?? 0;
            const r = s.reps ?? 0;
            const isBW = w === 0;
            const isPR = isBW
              ? r > 0 && r >= globalMaxBW && globalMaxBW > 0
              : w > 0 && w >= globalMaxWeight && r >= globalMaxRepsAtMaxWeight;
            return {
              setNumber: s.setNumber,
              weight: w,
              reps: r,
              rpe: s.rpe ?? null,
              isPR,
            };
          });
          return { workoutLogId, date, sets: sortedSets };
        });

      return res.json({ exerciseName: exercise.name, sessions });
    } catch (e: any) {
      console.error(e);
      return res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/clients/:clientId/assignments", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const { programId, customWorkoutJson, note } = req.body;
      if (!programId && !customWorkoutJson) {
        return res.status(400).json({ message: "Either programId or customWorkoutJson must be provided" });
      }
      if (programId && customWorkoutJson) {
        return res.status(400).json({ message: "Provide either programId or customWorkoutJson, not both" });
      }
      const existingActive = await storage.getCoachAssignments(coachId, String(req.params.clientId));
      for (const a of existingActive.filter(a => a.isActive)) {
        await storage.deactivateCoachAssignment(a.id, coachId);
      }
      if (programId) {
        const prog = await storage.getProgram(Number(programId));
        if (!prog) return res.status(404).json({ message: "Program not found" });
        await storage.deactivateAllUserPrograms(String(req.params.clientId));
        await storage.createUserProgram({
          userId: String(req.params.clientId),
          programId: Number(programId),
          isActive: true,
          currentWeek: 1,
          currentDay: 1,
        });
      }
      const assignment = await storage.createCoachAssignment({
        coachUserId: coachId,
        clientUserId: String(req.params.clientId),
        programId: programId ? Number(programId) : null,
        customWorkoutJson: customWorkoutJson || null,
        note: note || null,
        isActive: true,
        seenByClient: false,
      });
      res.json(assignment);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/clients/:clientId/assignments", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const assignments = await storage.getCoachAssignments(coachId, String(req.params.clientId));
      const enriched = await Promise.all(assignments.map(async (a) => {
        let programName: string | null = null;
        if (a.programId) {
          const prog = await storage.getProgram(a.programId);
          programName = prog?.name || null;
        }
        return { ...a, programName };
      }));
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.delete("/api/coach/clients/:clientId/assignments/:id", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      await storage.deactivateCoachAssignment(Number(String(req.params.id)), coachId);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/me/assignments", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const assignments = await storage.getClientAssignments(userId);
      const enriched = await Promise.all(assignments.map(async (a) => {
        let programName: string | null = null;
        if (a.programId) {
          const prog = await storage.getProgram(a.programId);
          programName = prog?.name || null;
        }
        const coachUser = await authStorage.getUser(a.coachUserId);
        const coachProfile = await storage.getCoachProfile(a.coachUserId);
        const coachName = coachProfile?.businessName ||
          (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Your Coach");
        return { ...a, programName, coachName };
      }));
      res.json(enriched);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.patch("/api/me/assignments/:id/seen", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const assignments = await storage.getClientAssignments(userId);
      const assignment = assignments.find(a => a.id === Number(String(req.params.id)));
      if (!assignment) return res.status(404).json({ message: "Assignment not found" });
      if (assignment.clientUserId !== userId) return res.status(403).json({ message: "Forbidden" });
      const updated = await storage.markAssignmentSeen(Number(String(req.params.id)));
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/clients/:clientId/nutrition-logs", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const parsed = insertNutritionLogSchema.safeParse({ ...req.body, userId: String(req.params.clientId), loggedBy: "trainer", source: req.body.source || "manual" });
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const created = await storage.createNutritionLog(parsed.data);
      res.json(created);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message });
    }
  });

  app.post("/api/coach/clients/:clientId/ai-report", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });

      const clientId = String(req.params.clientId);
      const fourWeeksAgo = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000);

      const [allWorkouts, allSetLogs, checkIns, bodyComps, nutritionLogs, userProgs, exerciseList, clientUser, clientProfile] = await Promise.all([
        storage.getAllWorkoutLogs(clientId),
        storage.getAllSetLogs(clientId),
        storage.getDailyCheckIns(clientId),
        storage.getBodyCompositionEntries(clientId),
        storage.getAllNutritionLogs(clientId),
        storage.getUserPrograms(clientId),
        storage.getExercises(),
        authStorage.getUser(clientId),
        storage.getUserProfile(clientId),
      ]);

      const recentWorkouts = allWorkouts.filter(w => w.completedAt && new Date(w.completedAt) >= fourWeeksAgo);
      const recentCheckIns = checkIns.filter(c => c.recordedAt && new Date(c.recordedAt) >= fourWeeksAgo);
      const recentNutrition = nutritionLogs.filter(n => n.logDate && new Date(n.logDate) >= fourWeeksAgo);
      const latestBodyComp = bodyComps[0];
      const activeProgram = userProgs.find(p => p.isActive);

      const exerciseMap = new Map(exerciseList.map(e => [e.id, e]));

      const recentWorkoutIds = new Set(recentWorkouts.map(w => w.id));
      const recentSetLogs = allSetLogs.filter((s) => s.workoutLogId && recentWorkoutIds.has(s.workoutLogId));

      const muscleGroupVolume: Record<string, { sets: number; totalReps: number; maxWeight: number }> = {};
      for (const s of recentSetLogs) {
        if (!s.exerciseId || !s.completed) continue;
        const ex = exerciseMap.get(s.exerciseId);
        if (!ex) continue;
        const mg = ex.muscleGroup;
        if (!muscleGroupVolume[mg]) muscleGroupVolume[mg] = { sets: 0, totalReps: 0, maxWeight: 0 };
        muscleGroupVolume[mg].sets += 1;
        muscleGroupVolume[mg].totalReps += s.reps ?? 0;
        if ((s.weight ?? 0) > muscleGroupVolume[mg].maxWeight) muscleGroupVolume[mg].maxWeight = s.weight ?? 0;
      }

      const avgSleep = recentCheckIns.length ? (recentCheckIns.reduce((s, c) => s + (c.sleepHours ?? 0), 0) / recentCheckIns.length).toFixed(1) : "N/A";
      const avgMood = recentCheckIns.length ? (recentCheckIns.reduce((s, c) => s + (c.mood ?? 0), 0) / recentCheckIns.length).toFixed(1) : "N/A";
      const avgStress = recentCheckIns.length ? (recentCheckIns.reduce((s, c) => s + (c.stressLevel ?? 0), 0) / recentCheckIns.length).toFixed(1) : "N/A";
      const avgSoreness = recentCheckIns.length ? (recentCheckIns.reduce((s, c) => s + (c.sorenessLevel ?? 0), 0) / recentCheckIns.length).toFixed(1) : "N/A";

      const avgCalories = recentNutrition.length ? Math.round(recentNutrition.reduce((s, n) => s + (n.calories ?? 0), 0) / recentNutrition.length) : null;
      const avgProtein = recentNutrition.length ? Math.round(recentNutrition.reduce((s, n) => s + (n.proteinG ?? 0), 0) / recentNutrition.length) : null;

      const clientName = clientUser?.firstName
        ? `${clientUser.firstName} ${clientUser.lastName || ""}`.trim()
        : clientProfile?.name || "the client";

      const dataWindow = `${fourWeeksAgo.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;

      const prompt = `You are an expert strength coach. Analyze this athlete's training data for the last 4 weeks and return a structured JSON coaching report.

ATHLETE: ${clientName}
Goal: ${clientProfile?.goalType?.replace(/_/g, " ") || "general fitness"}
Current weight: ${latestBodyComp?.weight ? `${latestBodyComp.weight} lbs` : "unknown"}
Body fat: ${latestBodyComp?.bodyFatPercent ? `${latestBodyComp.bodyFatPercent}%` : "unknown"}
Active program: ${activeProgram ? `Program ID ${activeProgram.programId}, Week ${activeProgram.currentWeek}` : "none"}

TRAINING (last 4 weeks, ${recentWorkouts.length} sessions):
${Object.entries(muscleGroupVolume).map(([mg, v]) => `- ${mg}: ${v.sets} sets, max ${v.maxWeight} lbs`).join("\n") || "No set data available"}

RECOVERY (${recentCheckIns.length} check-ins):
- Avg sleep: ${avgSleep}h
- Avg mood: ${avgMood}/5
- Avg stress: ${avgStress}/10
- Avg soreness: ${avgSoreness}/10

NUTRITION (${recentNutrition.length} log entries):
- Avg calories: ${avgCalories ?? "N/A"}
- Avg protein: ${avgProtein ? `${avgProtein}g` : "N/A"}

Return ONLY valid JSON with this exact structure:
{
  "progressSummary": "2-3 sentence overall progress summary",
  "volumeTrends": [
    { "muscleGroup": "string", "trend": "increasing|maintaining|declining", "detail": "one sentence" }
  ],
  "recoveryStatus": "2 sentence assessment of recovery quality and sleep",
  "potentialPlateaus": ["specific concern as a string"],
  "injuryRiskFlags": ["specific risk flag or 'None identified' if none"],
  "recommendations": ["specific actionable recommendation (3-5 total)"],
  "dataWindow": "${dataWindow}"
}`;

      const completion = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { role: "system", content: "You are an expert strength coach and exercise scientist. Always respond with valid JSON only, no markdown." },
          { role: "user", content: prompt },
        ],
        max_tokens: 1500,
        temperature: 0.5,
        response_format: { type: "json_object" },
      });

      const raw = completion.choices[0]?.message?.content || "{}";
      type AiReportJson = {
        progressSummary: string;
        volumeTrends: Array<{ muscleGroup: string; trend: string; detail: string }>;
        recoveryStatus: string;
        potentialPlateaus: string[];
        injuryRiskFlags: string[];
        recommendations: string[];
        dataWindow: string;
      };
      let reportJson: AiReportJson;
      try {
        reportJson = JSON.parse(raw) as AiReportJson;
      } catch {
        reportJson = { progressSummary: raw, volumeTrends: [], recoveryStatus: "", potentialPlateaus: [], injuryRiskFlags: [], recommendations: [], dataWindow };
      }

      const report = await storage.createCoachAiReport({
        coachUserId: coachId,
        clientUserId: clientId,
        reportJson,
        coachNotes: null,
      });

      res.json(report);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/clients/:clientId/ai-reports", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const reports = await storage.getCoachAiReports(coachId, String(req.params.clientId));
      res.json(reports);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.patch("/api/coach/ai-reports/:reportId/notes", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { notes } = req.body;
      if (typeof notes !== "string") return res.status(400).json({ message: "notes must be a string" });
      const updated = await storage.updateCoachAiReportNotes(Number(String(req.params.reportId)), coachId, notes);
      if (!updated) return res.status(404).json({ message: "Report not found" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Coach weekly check-ins ──────────────────────────────────────────────────

  // Coach sends a weekly check-in to one of their athletes
  app.post("/api/coach/clients/:clientId/checkins", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const { customNote } = req.body;
      const checkin = await storage.createCoachCheckin({
        coachUserId: coachId,
        athleteUserId: String(req.params.clientId),
        customNote: customNote || null,
        status: "pending",
      });
      res.json(checkin);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach fetches check-in history for one athlete
  app.get("/api/coach/clients/:clientId/checkins", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const coachProfile = await storage.getUserProfile(coachId);
      if (coachProfile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Client not in your roster" });
      const checkins = await storage.listCoachCheckinsForAthlete(coachId, String(req.params.clientId));
      // attach response to each checkin
      const withResponses = await Promise.all(
        checkins.map(async (c) => {
          const response = await storage.getCheckinResponse(c.id);
          return { ...c, response: response || null };
        })
      );
      res.json(withResponses);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: get/set per-client check-in template note
  app.get("/api/coach/clients/:clientId/checkin-template", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      res.json({ checkinTemplateNote: rel.checkinTemplateNote ?? null });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.put("/api/coach/clients/:clientId/checkin-template", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const { checkinTemplateNote } = req.body;
      const updated = await storage.updateCoachClient(coachId, String(req.params.clientId), {
        checkinTemplateNote: typeof checkinTemplateNote === "string" ? checkinTemplateNote.trim() || null : null,
      });
      res.json({ checkinTemplateNote: updated?.checkinTemplateNote ?? null });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete fetches their pending check-ins
  app.get("/api/checkins/pending", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const pending = await storage.getPendingCheckinsForAthlete(userId);
      res.json(pending);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete responds to a check-in
  app.post("/api/checkins/:id/respond", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const checkinId = Number(String(req.params.id));
      const checkin = await storage.getCoachCheckin(checkinId);
      if (!checkin) return res.status(404).json({ message: "Check-in not found" });
      if (checkin.athleteUserId !== userId) return res.status(403).json({ message: "Not your check-in" });
      if (checkin.status !== "pending") return res.status(409).json({ message: "Already responded" });

      const { adherenceScore, bodyWeightLb, energyScore, notes, photoUrl } = req.body;
      if (adherenceScore != null && (typeof adherenceScore !== "number" || adherenceScore < 1 || adherenceScore > 5 || !Number.isInteger(adherenceScore))) {
        return res.status(400).json({ message: "adherenceScore must be an integer 1–5" });
      }
      if (energyScore != null && (typeof energyScore !== "number" || energyScore < 1 || energyScore > 5 || !Number.isInteger(energyScore))) {
        return res.status(400).json({ message: "energyScore must be an integer 1–5" });
      }
      if (bodyWeightLb != null && (typeof bodyWeightLb !== "number" || bodyWeightLb <= 0 || bodyWeightLb > 2000)) {
        return res.status(400).json({ message: "bodyWeightLb must be a positive number under 2000" });
      }
      const response = await storage.createCoachCheckinResponse({
        checkinId,
        adherenceScore: adherenceScore ?? null,
        bodyWeightLb: bodyWeightLb ?? null,
        energyScore: energyScore ?? null,
        notes: typeof notes === "string" ? notes.trim() || null : null,
        photoUrl: typeof photoUrl === "string" && photoUrl.startsWith("data:image/") ? photoUrl : null,
      });
      await storage.updateCoachCheckin(checkinId, { status: "responded" });

      // emit coach alert
      try {
        await storage.createCoachAlert({
          coachUserId: checkin.coachUserId,
          clientUserId: userId,
          type: "checkin_response",
          severity: "info",
          message: `Athlete submitted their weekly check-in. Adherence: ${adherenceScore ?? "—"}/5, Energy: ${energyScore ?? "—"}/5.`,
          suggestedAction: "Review check-in and update programming if needed.",
          payload: { checkinId, adherenceScore, energyScore, bodyWeightLb, notes },
        });
      } catch (alertErr) {
        console.error("Failed to emit checkin_response alert:", alertErr);
      }

      res.json({ checkin: { ...checkin, status: "responded" }, response });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/ai-reports/share/:token", async (req, res) => {
    try {
      const report = await storage.getCoachAiReportByToken(String(req.params.token));
      if (!report) return res.status(404).json({ message: "Report not found" });
      const [clientUser, clientProfile, coachProfileData, coachUser] = await Promise.all([
        authStorage.getUser(report.clientUserId),
        storage.getUserProfile(report.clientUserId),
        storage.getCoachProfile(report.coachUserId),
        authStorage.getUser(report.coachUserId),
      ]);
      const clientName = clientUser?.firstName
        ? `${clientUser.firstName} ${clientUser.lastName || ""}`.trim()
        : clientProfile?.name || "Client";
      const coachName = coachProfileData?.businessName ||
        (coachUser?.firstName ? `${coachUser.firstName} ${coachUser.lastName || ""}`.trim() : "Coach");
      res.json({ ...report, clientName, coachName });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Revenue tracker. Returns the coach's manually-tracked client payments
  // plus the platform AI overage total for the current cycle so the UI can
  // surface both income and platform-side cost in a single payload.
  app.get("/api/coach/revenue", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const payments = await storage.getCoachPayments(coachId);
      const coachProfile = await storage.getCoachProfile(coachId);
      const { COACH_TIERS } = await import("@shared/schema");
      const tier = coachProfile?.billingTier
        ? COACH_TIERS.find(t => t.id === coachProfile.billingTier)
        : undefined;
      const pool = tier ? await storage.getCoachAiPool(coachId) : null;
      const aiOverage = pool && tier
        ? {
            count: pool.overage,
            rateCents: tier.overageCents,
            chargedCents: (pool.overage || 0) * tier.overageCents,
            cycleStart: pool.cycleStart,
          }
        : null;
      // Back-compat: legacy clients consume `payments` directly as an array.
      // Newer clients may read `payments` + `aiOverage` from the object form.
      // Surface both shapes by returning the array with metadata attached as
      // a non-enumerable property is not JSON-friendly, so we return a small
      // envelope and keep the array under `payments`.
      res.json({ payments, aiOverage });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/revenue", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const parsed = insertCoachPaymentSchema.safeParse({ ...req.body, coachUserId: coachId });
      if (!parsed.success) return res.status(400).json({ message: "Invalid data", errors: parsed.error.errors });
      const payment = await storage.createCoachPayment(parsed.data);
      res.json(payment);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ─── Triage Inbox & Broadcast Channel (Task #12) ───────────────────────────

  const sendMessageSchema = z.object({
    body: z.string().trim().min(1).max(2000),
  });

  const coachReplySchema = z.object({
    body: z.string().trim().min(1).max(2000),
  });

  const broadcastAudienceSchema = z.enum(["all", "active", "atrisk", "pathway", "manual"]);

  const broadcastDraftSchema = z.object({
    audience: broadcastAudienceSchema.optional(),
    pathway: z.enum(PATHWAY_KEYS as [PathwayKey, ...PathwayKey[]]).optional(),
    clientIds: z.array(z.string()).optional(),
    prompt: z.string().trim().max(500).optional(),
  });

  const broadcastSendSchema = z.object({
    audience: broadcastAudienceSchema,
    pathway: z.enum(PATHWAY_KEYS as [PathwayKey, ...PathwayKey[]]).optional(),
    clientIds: z.array(z.string()).optional(),
    body: z.string().trim().min(1).max(2000),
  });

  async function pickAudienceClientIds(
    coachUserId: string,
    audience: z.infer<typeof broadcastAudienceSchema>,
    opts: { pathway?: PathwayKey; clientIds?: string[] } = {},
  ): Promise<string[]> {
    const rels = await storage.getCoachClients(coachUserId);
    const ids = rels.map(r => r.clientUserId);
    if (audience === "all") return ids;
    if (ids.length === 0) return [];
    if (audience === "manual") {
      const allowed = new Set(ids);
      return (opts.clientIds ?? []).filter(id => allowed.has(id));
    }
    if (audience === "pathway") {
      if (!opts.pathway) return [];
      const filtered: string[] = [];
      for (const id of ids) {
        const profile = await storage.getUserProfile(id);
        if (profile?.pathway === opts.pathway) filtered.push(id);
      }
      return filtered;
    }
    const since = new Date(Date.now() - 14 * 86400000);
    const filtered: string[] = [];
    for (const id of ids) {
      const logs = await storage.getAllWorkoutLogs(id);
      const lastWorkout = logs[0]?.completedAt ? new Date(logs[0].completedAt) : null;
      if (audience === "active" && lastWorkout && lastWorkout >= since) filtered.push(id);
      if (audience === "atrisk" && (!lastWorkout || lastWorkout < since)) filtered.push(id);
    }
    return filtered;
  }

  app.get("/api/coach/broadcasts/audience-preview", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const audience = broadcastAudienceSchema.parse(req.query.audience);
      const pathway = req.query.pathway ? (req.query.pathway as PathwayKey) : undefined;
      const clientIdsRaw = typeof req.query.clientIds === "string" ? req.query.clientIds : "";
      const clientIds = clientIdsRaw ? clientIdsRaw.split(",").filter(Boolean) : undefined;
      const ids = await pickAudienceClientIds(coachId, audience, { pathway, clientIds });
      res.json({ count: ids.length, clientIds: ids });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Preview failed";
      res.status(400).json({ message: msg });
    }
  });

  async function classifyClientMessage(body: string, philosophy: string | null): Promise<{
    classification: "auto_handled" | "escalated";
    reasoning: string;
    autoReply: string | null;
  }> {
    const fallback = {
      classification: "escalated" as const,
      reasoning: "Unable to classify automatically; routed to coach.",
      autoReply: null,
    };
    try {
      const sys = `You are a fitness coaching triage assistant. Classify a client message as either AUTO_HANDLED (simple/logistical/motivational — you can answer directly using the coach's philosophy) or ESCALATED (injury concern, program change, payment, emotional distress, anything ambiguous — coach must respond). Coach philosophy: ${philosophy || "Be direct, supportive, evidence-based."} Respond in strict JSON only, no prose, no code fence: {"classification":"auto_handled"|"escalated","reasoning":"<one short sentence>","autoReply":"<2-3 sentence reply in coach's voice if auto_handled, else null>"}`;
      const completion = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 600,
        system: sys,
        messages: [{ role: "user", content: body }],
      });
      const raw = extractAnthropicText(completion).trim();
      const jsonStart = raw.indexOf("{");
      const jsonEnd = raw.lastIndexOf("}");
      const jsonSlice = jsonStart >= 0 && jsonEnd > jsonStart ? raw.slice(jsonStart, jsonEnd + 1) : raw;
      const parsed = JSON.parse(jsonSlice) as { classification?: string; reasoning?: string; autoReply?: string | null };
      const cls = parsed.classification === "auto_handled" ? "auto_handled" : "escalated";
      return {
        classification: cls,
        reasoning: parsed.reasoning?.slice(0, 240) || "Classified by VOLT AI.",
        autoReply: cls === "auto_handled" ? (parsed.autoReply?.slice(0, 800) || null) : null,
      };
    } catch {
      return fallback;
    }
  }

  // Client posts a message to their coach
  app.post("/api/client/messages", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { body } = sendMessageSchema.parse(req.body);
      const rel = await storage.getClientCoach(userId);
      if (!rel) return res.status(400).json({ message: "No coach assigned." });
      const coachProfile = await storage.getCoachProfile(rel.coachUserId);

      const triage = await classifyClientMessage(body, coachProfile?.philosophy ?? null);

      const thread = await storage.createMessageThread({
        coachUserId: rel.coachUserId,
        clientUserId: userId,
        subject: body.slice(0, 80),
        status: triage.classification,
        origin: "client",
        broadcastId: null,
        classification: triage.classification,
        classificationReason: triage.reasoning,
      });
      await storage.appendMessage({
        threadId: thread.id,
        senderRole: "client",
        body,
        isAiDraft: false,
      });
      if (triage.autoReply) {
        await storage.appendMessage({
          threadId: thread.id,
          senderRole: "ai",
          body: triage.autoReply,
          isAiDraft: false,
        });
        await storage.createClientNotification({
          userId,
          type: "coach_reply",
          message: `Reply from your coach: "${triage.autoReply.slice(0, 80)}"`,
          link: `/messages/${thread.id}`,
          payload: { threadId: thread.id, sender: "ai" },
        });
      }
      res.json({ thread, autoReplied: !!triage.autoReply });
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid body", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Send failed";
      res.status(500).json({ message: msg });
    }
  });

  // Client list of own threads
  app.get("/api/client/messages", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const threads = await storage.getMessageThreadsForClient(userId);
      res.json(threads);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  app.get("/api/client/messages/:threadId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const threadId = parseInt(String(req.params.threadId), 10);
      if (Number.isNaN(threadId)) return res.status(400).json({ message: "Invalid thread id" });
      const thread = await storage.getMessageThread(threadId);
      if (!thread || thread.clientUserId !== userId) return res.status(404).json({ message: "Not found" });
      const messages = await storage.getMessagesForThread(threadId);
      res.json({ thread, messages });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  app.post("/api/client/messages/:threadId/reply", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const threadId = parseInt(String(req.params.threadId), 10);
      if (Number.isNaN(threadId)) return res.status(400).json({ message: "Invalid thread id" });
      const { body } = sendMessageSchema.parse(req.body);
      const thread = await storage.getMessageThread(threadId);
      if (!thread || thread.clientUserId !== userId) return res.status(404).json({ message: "Not found" });

      const message = await storage.appendMessage({
        threadId, senderRole: "client", body, isAiDraft: false,
      });

      // Re-classify each follow-up client message so simple follow-ups can still
      // be auto-handled and risky ones get re-escalated.
      const coachProfile = await storage.getCoachProfile(thread.coachUserId);
      const triage = await classifyClientMessage(body, coachProfile?.philosophy ?? null);

      let nextStatus: "auto_handled" | "escalated" = triage.classification;
      // A previously-escalated thread that the coach hasn't replied to yet must
      // stay in the coach's lane regardless of triage.
      if (thread.status === "escalated") nextStatus = "escalated";

      await storage.updateMessageThread(threadId, {
        status: nextStatus,
        classification: triage.classification,
        classificationReason: triage.reasoning,
      });

      if (nextStatus === "auto_handled" && triage.autoReply) {
        await storage.appendMessage({
          threadId,
          senderRole: "ai",
          body: triage.autoReply,
          isAiDraft: false,
        });
        await storage.createClientNotification({
          userId,
          type: "message",
          message: "VOLT (on behalf of your coach) replied to your message.",
          link: `/messages/${threadId}`,
          payload: { threadId },
        });
      }

      res.json(message);
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid body", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  // Coach Triage Inbox
  app.get("/api/coach/inbox", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const threads = await storage.getMessageThreadsForCoach(coachId, status ? { status } : undefined);
      const enriched = await Promise.all(threads.map(async (t) => {
        const messages = await storage.getMessagesForThread(t.id);
        const profile = await storage.getUserProfile(t.clientUserId);
        return {
          ...t,
          clientName: profile?.name || `Client ${t.clientUserId.slice(0, 6)}`,
          messageCount: messages.length,
          lastMessage: messages[messages.length - 1] ?? null,
        };
      }));
      res.json(enriched);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  app.get("/api/coach/inbox/:threadId", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const threadId = parseInt(String(req.params.threadId), 10);
      if (Number.isNaN(threadId)) return res.status(400).json({ message: "Invalid thread id" });
      const thread = await storage.getMessageThread(threadId);
      if (!thread || thread.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      const messages = await storage.getMessagesForThread(threadId);
      const profile = await storage.getUserProfile(thread.clientUserId);
      res.json({
        thread, messages,
        clientName: profile?.name || `Client ${thread.clientUserId.slice(0, 6)}`,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  app.post("/api/coach/inbox/:threadId/reply", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const threadId = parseInt(String(req.params.threadId), 10);
      if (Number.isNaN(threadId)) return res.status(400).json({ message: "Invalid thread id" });
      const { body } = coachReplySchema.parse(req.body);
      const thread = await storage.getMessageThread(threadId);
      if (!thread || thread.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      const message = await storage.appendMessage({
        threadId, senderRole: "coach", body, isAiDraft: false,
      });
      await storage.updateMessageThread(threadId, { status: "resolved" });
      await storage.createClientNotification({
        userId: thread.clientUserId,
        type: "coach_reply",
        message: `Reply from your coach: "${body.slice(0, 80)}"`,
        link: `/messages/${threadId}`,
        payload: { threadId, sender: "coach" },
      });
      res.json(message);
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid body", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  app.post("/api/coach/inbox/:threadId/resolve", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const threadId = parseInt(String(req.params.threadId), 10);
      if (Number.isNaN(threadId)) return res.status(400).json({ message: "Invalid thread id" });
      const thread = await storage.getMessageThread(threadId);
      if (!thread || thread.coachUserId !== coachId) return res.status(404).json({ message: "Not found" });
      const updated = await storage.updateMessageThread(threadId, { status: "resolved" });
      res.json(updated);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  // Broadcast: AI draft
  app.post("/api/coach/broadcasts/draft", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const { prompt } = broadcastDraftSchema.parse(req.body ?? {});
      const profile = await storage.getCoachProfile(coachId);
      const sys = `You are a strength coach writing a daily broadcast tip to all clients. Voice/philosophy: ${profile?.philosophy || "Direct, motivating, evidence-based."}. Be punchy, motivating, evidence-based, 2-3 sentences max. No emojis unless essential.`;
      const userPrompt = prompt?.trim() || "Write a Monday morning broadcast tip about consistency and showing up, even on low-energy days.";
      const completion = await anthropic.messages.create({
        model: "claude-sonnet-4-6",
        max_tokens: 400,
        system: sys,
        messages: [{ role: "user", content: userPrompt }],
      });
      const draft = extractAnthropicText(completion).trim();
      res.json({ draft });
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid body", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Draft failed";
      res.status(500).json({ message: msg });
    }
  });

  // Broadcast: send
  app.post("/api/coach/broadcasts", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const { audience, body, pathway, clientIds: manualIds } = broadcastSendSchema.parse(req.body);
      const clientIds = await pickAudienceClientIds(coachId, audience, { pathway, clientIds: manualIds });
      if (clientIds.length === 0) return res.status(400).json({ message: "No clients in selected audience." });
      const broadcast = await storage.createBroadcast({
        coachUserId: coachId,
        audience,
        audienceClientIds: clientIds,
        body,
        recipientCount: clientIds.length,
      });
      await storage.createBroadcastDeliveries(broadcast.id, clientIds);
      await Promise.all(clientIds.map(cid => storage.createClientNotification({
        userId: cid,
        type: "broadcast",
        message: body.length > 100 ? `${body.slice(0, 100)}…` : body,
        link: `/messages/broadcast/${broadcast.id}`,
        payload: { broadcastId: broadcast.id },
      })));
      res.json(broadcast);
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid body", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Broadcast failed";
      res.status(500).json({ message: msg });
    }
  });

  app.get("/api/coach/broadcasts", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const list = await storage.getBroadcasts(coachId);
      const enriched = await Promise.all(list.map(async (b) => {
        const deliveries = await storage.getBroadcastDeliveries(b.id);
        const sentAt = b.sentAt ? new Date(b.sentAt).getTime() : null;
        const window24h = sentAt ? sentAt + 24 * 60 * 60 * 1000 : null;
        const opens24h = sentAt && window24h
          ? deliveries.filter(d => d.openedAt && new Date(d.openedAt).getTime() <= window24h).length
          : 0;
        return {
          ...b,
          opens: deliveries.filter(d => d.openedAt).length,
          opens24h,
          replies: deliveries.filter(d => d.repliedAt).length,
        };
      }));
      res.json(enriched);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  // Client: list broadcasts received
  app.get("/api/client/broadcasts", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const list = await storage.getBroadcastsForClient(userId);
      res.json(list);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  // Client: mark broadcast opened
  app.post("/api/client/broadcasts/:id/open", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const broadcastId = parseInt(String(req.params.id), 10);
      if (Number.isNaN(broadcastId)) return res.status(400).json({ message: "Invalid broadcast id" });
      const delivery = await storage.getBroadcastDelivery(broadcastId, userId);
      if (!delivery) return res.status(404).json({ message: "Not delivered" });
      await storage.markBroadcastOpened(broadcastId, userId);
      res.json({ ok: true });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  // Client: reply to a broadcast → routed into Triage Inbox as a new thread
  app.post("/api/client/broadcasts/:id/reply", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const broadcastId = parseInt(String(req.params.id), 10);
      if (Number.isNaN(broadcastId)) return res.status(400).json({ message: "Invalid broadcast id" });
      const { body } = sendMessageSchema.parse(req.body);
      const broadcast = await storage.getBroadcast(broadcastId);
      const delivery = await storage.getBroadcastDelivery(broadcastId, userId);
      if (!broadcast || !delivery) return res.status(404).json({ message: "Not delivered" });

      const coachProfile = await storage.getCoachProfile(broadcast.coachUserId);
      const triage = await classifyClientMessage(body, coachProfile?.philosophy ?? null);
      const thread = await storage.createMessageThread({
        coachUserId: broadcast.coachUserId,
        clientUserId: userId,
        subject: `Re: ${broadcast.body.slice(0, 60)}`,
        status: triage.classification,
        origin: "broadcast",
        broadcastId,
        classification: triage.classification,
        classificationReason: triage.reasoning,
      });
      await storage.appendMessage({
        threadId: thread.id, senderRole: "client", body, isAiDraft: false,
      });
      if (triage.autoReply) {
        await storage.appendMessage({
          threadId: thread.id, senderRole: "ai", body: triage.autoReply, isAiDraft: false,
        });
        await storage.createClientNotification({
          userId, type: "coach_reply",
          message: `Reply from your coach: "${triage.autoReply.slice(0, 80)}"`,
          link: `/messages/${thread.id}`,
          payload: { threadId: thread.id, sender: "ai" },
        });
      }
      await storage.markBroadcastReplied(broadcastId, userId, thread.id);
      res.json({ thread, autoReplied: !!triage.autoReply });
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid body", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Reply failed";
      res.status(500).json({ message: msg });
    }
  });

  // ── Task #13: Non-Scale Victories ────────────────────────────────────────
  app.get("/api/me/nsvs", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const limit = Math.min(Number(req.query.limit) || 25, 100);
      const list = await storage.getNonScaleVictories(userId, limit);
      res.json(list);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/me/nsvs/:id/share", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(String(req.params.id));
      const nsv = await storage.getNonScaleVictory(id);
      if (!nsv || nsv.userId !== userId) return res.status(404).json({ message: "Not found" });
      const updated = await storage.markNonScaleVictoryShared(id, userId);
      res.json(updated);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.get("/api/coach/clients/:clientId/nsvs", isAuthenticated, async (req, res) => {
    try {
      const coachId = getUserId(req);
      const profile = await storage.getUserProfile(coachId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const clientId = String(req.params.clientId);
      const rel = await storage.getCoachClient(coachId, clientId);
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const limit = Math.min(Number(req.query.limit) || 25, 100);
      const list = await storage.getNonScaleVictories(clientId, limit);
      res.json(list);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // ── Task #13: Micro-workout generator (Claude) ───────────────────────────
  const microGenSchema = z.object({
    durationMinutes: z.union([z.literal(10), z.literal(15), z.literal(20)]),
    intent: z.enum(["mobility", "strength", "cardio"]),
    equipment: z.array(z.enum(["bodyweight", "dumbbells", "bands", "kettlebell", "bench"])).min(1),
  });

  const microPlanSchema = z.object({
    name: z.string(),
    summary: z.string(),
    exercises: z.array(z.object({
      name: z.string(),
      sets: z.number().int().min(1).max(10),
      reps: z.string(),
      restSeconds: z.number().int().min(0).max(300),
      notes: z.string().optional().default(""),
    })).min(2).max(8),
  });

  app.post("/api/workouts/micro-session", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const input = microGenSchema.parse(req.body);

      // Pull user pathway + recent fatigue (sleep/mood from latest 3 check-ins)
      const profile = await storage.getUserProfile(userId);
      const pathway = profile?.pathway ?? "general";
      const recentCheckIns = (await storage.getDailyCheckIns(userId)).slice(0, 3);
      const sleepAvg = recentCheckIns.length
        ? recentCheckIns.reduce((s, c) => s + (c.sleepHours ?? 0), 0) / recentCheckIns.length
        : null;
      const moodAvg = recentCheckIns.length
        ? recentCheckIns.reduce((s, c) => s + (c.mood ?? 0), 0) / recentCheckIns.length
        : null;
      const fatigueLine = sleepAvg !== null
        ? `Recent fatigue: avg sleep ${sleepAvg.toFixed(1)}h, avg mood ${moodAvg?.toFixed(1) ?? "?"}/5.${(sleepAvg < 6 || (moodAvg ?? 5) < 3) ? " User is run down — favor lighter loads, more mobility, shorter intervals." : ""}`
        : "Recent fatigue: unknown — assume average readiness.";

      const sys = `You are VOLT AI building a focused micro-workout. Output STRICT JSON only matching this shape:\n{ "name": string, "summary": string, "exercises": [{ "name": string, "sets": int, "reps": string, "restSeconds": int, "notes": string }] }\nNo prose, no markdown, no code fences. 2-6 exercises that fit the time budget (each set ~45s + rest). Use only the provided equipment. Reps may be a range like "8-12" or duration like "30s". Match the requested intent: mobility = flow/stretch/control, strength = compound resistance, cardio = HR-elevating intervals.`;
      const usr = `Build a ${input.durationMinutes}-minute ${input.intent} micro-session.\nEquipment available: ${input.equipment.join(", ")}.\nUser pathway: ${pathway}.\n${fatigueLine}`;

      let parsedPlan: z.infer<typeof microPlanSchema>;
      try {
        const msg = await anthropic.messages.create({
          model: "claude-sonnet-4-5",
          max_tokens: 800,
          system: sys,
          messages: [{ role: "user", content: usr }],
        });
        const text = extractAnthropicText(msg);
        const start = text.indexOf("{");
        const end = text.lastIndexOf("}");
        const json = start >= 0 && end > start ? text.slice(start, end + 1) : text;
        parsedPlan = microPlanSchema.parse(JSON.parse(json));
      } catch (err) {
        console.error("micro generation failed, using fallback:", err);
        const fallbacks: Record<string, z.infer<typeof microPlanSchema>> = {
          mobility: {
            name: `${input.durationMinutes}-min mobility flow`,
            summary: "Open up hips, t-spine, and shoulders. Slow, controlled, deep breaths.",
            exercises: [
              { name: "World's greatest stretch", sets: 2, reps: "5/side", restSeconds: 15, notes: "Pause at end range" },
              { name: "Cat-cow", sets: 2, reps: "10", restSeconds: 15, notes: "Sync breath" },
              { name: "90/90 hip switches", sets: 2, reps: "8/side", restSeconds: 20, notes: "Stay tall" },
            ],
          },
          strength: {
            name: `${input.durationMinutes}-min strength burst`,
            summary: "Hard sets. Quality over quantity. Brace, breathe, repeat.",
            exercises: [
              { name: "Goblet squat", sets: 3, reps: "8-10", restSeconds: 45, notes: "Drive through heels" },
              { name: "Push-up", sets: 3, reps: "AMRAP-2", restSeconds: 45, notes: "Tight body" },
              { name: "Romanian deadlift", sets: 3, reps: "8-10", restSeconds: 45, notes: "Hinge, not squat" },
            ],
          },
          cardio: {
            name: `${input.durationMinutes}-min cardio circuit`,
            summary: "HR up, no breaks. Move efficiently, control breathing.",
            exercises: [
              { name: "Jumping jacks", sets: 4, reps: "40s", restSeconds: 20, notes: "Light feet" },
              { name: "Mountain climbers", sets: 4, reps: "30s", restSeconds: 20, notes: "Plank tight" },
              { name: "Burpees", sets: 4, reps: "8-10", restSeconds: 30, notes: "Full extension" },
            ],
          },
        };
        parsedPlan = fallbacks[input.intent];
      }

      const created = await storage.createMicroSession({
        userId,
        durationMinutes: input.durationMinutes,
        intent: input.intent,
        focus: null,
        equipment: input.equipment,
        plan: parsedPlan,
      });
      res.json({ session: created, plan: parsedPlan });
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid input", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Generation failed";
      res.status(500).json({ message: msg });
    }
  });

  app.get("/api/workouts/micro-session/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const session = await storage.getMicroSession(Number(String(req.params.id)), userId);
      if (!session) return res.status(404).json({ message: "Not found" });
      res.json(session);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/workouts/micro-session/:id/complete", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(String(req.params.id));
      const schema = z.object({
        durationSeconds: z.number().int().min(0),
        notes: z.string().max(500).optional(),
      });
      const input = schema.parse(req.body);
      const session = await storage.getMicroSession(id, userId);
      if (!session) return res.status(404).json({ message: "Not found" });
      if (session.workoutLogId) return res.json({ session, idempotent: true });

      // Persist as a workout log so micros always count toward streak/adherence.
      // Attach to the user's active program when present; otherwise the log carries
      // null user_program / program_workout references (schema permits this for
      // sessionType="micro").
      const active = await storage.getActiveUserProgram(userId);
      let userProgramId: number | null = null;
      let programWorkoutId: number | null = null;
      if (active) {
        userProgramId = active.id;
        const workouts = await storage.getProgramWorkouts(active.programId);
        if (workouts[0]) programWorkoutId = workouts[0].id;
      }
      const planMeta = (session.plan ?? {}) as { name?: unknown };
      const planName = typeof planMeta.name === "string" ? planMeta.name : null;
      const log = await storage.createWorkoutLog({
        userId,
        userProgramId,
        programWorkoutId,
        duration: Math.round(input.durationSeconds / 60),
        notes: input.notes ?? `Micro: ${planName ?? session.intent}`,
        sessionType: "micro",
      });
      const workoutLogId = log.id;

      const completed = await storage.completeMicroSession(id, userId, workoutLogId);

      // Trigger NSV scan even for micros so streak milestones fire.
      try {
        const { scanWorkoutCompletion } = await import("./nsv-engine");
        await scanWorkoutCompletion(userId, workoutLogId);
      } catch (err) { console.error("nsv micro scan failed:", err); }

      res.json({ session: completed, workoutLogId });
    } catch (e: unknown) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid input", errors: e.errors });
      const msg = e instanceof Error ? e.message : "Failed";
      res.status(500).json({ message: msg });
    }
  });

  // ============================================================================
  // Bulk Client Import Wizard (Task #16)
  // ============================================================================
  await registerImportRoutes(app);

  // ============================================================================
  // Wearables, biometrics & trainer billing (Task #18)
  // ============================================================================
  await registerWearableAndBillingRoutes(app, getUserId);

  // ============================================================================
  // Marketing leads (public landing email capture) — Task #69
  // ============================================================================
  const leadRateLimit = new Map<string, { count: number; windowStart: number }>();
  const LEAD_WINDOW_MS = 60_000;
  const LEAD_MAX_PER_WINDOW = 5;
  function leadIp(req: any): string {
    const fwd = (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim();
    return fwd || req.ip || req.socket?.remoteAddress || "unknown";
  }
  function leadRateOk(ip: string): boolean {
    const now = Date.now();
    const cur = leadRateLimit.get(ip);
    if (!cur || now - cur.windowStart > LEAD_WINDOW_MS) {
      leadRateLimit.set(ip, { count: 1, windowStart: now });
      return true;
    }
    cur.count += 1;
    return cur.count <= LEAD_MAX_PER_WINDOW;
  }

  app.post("/api/leads", async (req, res) => {
    try {
      const ip = leadIp(req);
      if (!leadRateOk(ip)) return res.status(429).json({ message: "Too many requests" });
      const { insertLeadSchema } = await import("@shared/schema");
      const parsed = insertLeadSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: parsed.error.message });
      const existing = await storage.getLeadByEmail(parsed.data.email);
      if (existing) return res.status(200).json({ ok: true, duplicate: true });
      const created = await storage.createLead(parsed.data);
      res.status(201).json({ ok: true, lead: { id: created.id, email: created.email } });
    } catch (e) {
      console.error("POST /api/leads error", e);
      res.status(500).json({ message: "Failed to capture lead" });
    }
  });

  // Admin gating reuses the affiliate admin allowlist (env AFFILIATE_ADMIN_USERS)
  // since the platform has no separate isPlatformAdmin flag yet.
  async function requireAdmin(req: any, res: any): Promise<string | null> {
    if (!req.user?.claims?.sub) {
      res.status(401).json({ message: "Not authenticated" });
      return null;
    }
    const userId = req.user.claims.sub as string;
    const { isAffiliateAdmin } = await import("./affiliate-service");
    if (!isAffiliateAdmin(userId)) {
      res.status(403).json({ message: "Admin only" });
      return null;
    }
    return userId;
  }

  app.get("/api/admin/leads", isAuthenticated, async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const all = await storage.listLeads({ limit: 5000 });
    res.json(all);
  });

  // Task #437 — Admin-only wger backfill trigger. Returns counts after
  // both passes (enrich existing + import new). Idempotent — safe to
  // call repeatedly. For day-to-day ops prefer the CLI:
  //   npx tsx server/scripts/backfill-wger.ts
  app.post("/api/admin/exercises/backfill-wger", isAuthenticated, async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    try {
      // Optional `{ threshold: 0.55 }` payload lets the operator drive
      // the cutoff straight from the dry-run report.
      const raw = (req.body as { threshold?: unknown })?.threshold;
      const threshold = typeof raw === "number" && raw > 0 && raw <= 1 ? raw : undefined;
      const { default: runBackfill } = await import("./scripts/backfill-wger-runner");
      const summary = await runBackfill({ threshold });
      res.json({ ok: true, threshold: threshold ?? "default", ...summary });
    } catch (err) {
      console.error("[wger] backfill endpoint error:", err);
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get("/api/admin/leads.csv", isAuthenticated, async (req, res) => {
    if (!(await requireAdmin(req, res))) return;
    const all = await storage.listLeads({ limit: 5000 });
    const csvEscape = (s: string) => `"${(s ?? "").replace(/"/g, '""')}"`;
    const lines = ["id,email,source,captured_at"];
    for (const l of all) {
      lines.push(`${l.id},${csvEscape(l.email)},${csvEscape(l.source)},${l.capturedAt instanceof Date ? l.capturedAt.toISOString() : l.capturedAt}`);
    }
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="volt-leads-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(lines.join("\n"));
  });

  // ============================================================================
  // Audio cue library + voice prefs + TTS proxy.
  // GET /api/cues?context=exercise:squat&context=exercise:default
  // → returns the merged, owner-resolved cue list for the current user.
  // The merge order is: system entries → coach overrides for this user
  // (the user's coach, scoped to this user OR coach-wide) → user overrides.
  // Disabled overrides hide the underlying cue; non-empty `text` replaces it.
  app.get("/api/cues", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const raw = req.query.context;
      const contextKeys = (Array.isArray(raw) ? raw : raw ? [raw] : [])
        .map((c: unknown) => String(c))
        .filter((c: string) => c.length > 0);
      if (contextKeys.length === 0) {
        return res.json({ entries: [], overrides: [], coachOverrides: [] });
      }
      // The user's coach for cue curation is the most-recent active link.
      // We don't enumerate every historical coach to keep the merge
      // deterministic (last coach wins).
      const coachProfile = await storage.getCoachForClient(userId).catch(() => undefined);
      const coachId = coachProfile?.coachUserId;
      const [systemEntries, userOverrides, coachOverrides] = await Promise.all([
        storage.listCueLibraryEntries(contextKeys),
        storage.listCueOverridesForUser(userId, contextKeys),
        coachId
          ? storage.listCueOverridesForCoach(coachId, userId, contextKeys)
          : Promise.resolve([]),
      ]);
      res.json({ entries: systemEntries, overrides: userOverrides, coachOverrides });
    } catch (e: any) {
      console.error("[cues] list failed:", e?.message ?? e);
      res.status(500).json({ message: "Failed to load cues" });
    }
  });

  // POST /api/cues/user — upsert one of the requesting user's cue overrides.
  // Body must match insertCueOverrideSchema with ownerType="user" and
  // ownerUserId=current user. Allows the user to: edit a default line,
  // mute it (enabled=false), or add a custom one (parentEntryId=null).
  app.post("/api/cues/user", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { insertCueOverrideSchema } = await import("@shared/schema");
      const parsed = insertCueOverrideSchema.parse({
        ...req.body,
        ownerType: "user",
        ownerUserId: userId,
        clientUserId: null,
      });
      const row = await storage.upsertCueOverride(parsed);
      res.json(row);
    } catch (e: any) {
      console.error("[cues] user upsert failed:", e?.message ?? e);
      res.status(400).json({ message: e?.message ?? "Failed to save cue override" });
    }
  });

  app.delete("/api/cues/user/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Bad id" });
      const ok = await storage.deleteCueOverride(id, userId);
      res.json({ ok });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to delete" });
    }
  });

  // POST /api/coach/clients/:clientId/cues — coach upsert of a client-scoped
  // (or coach-wide if clientId=all) cue override. Auth check: caller must
  // own a coach-client relationship with `clientId`, or pass clientId="all"
  // to author a coach-wide default for every athlete on their roster.
  app.post("/api/coach/clients/:clientId/cues", isAuthenticated, async (req: any, res) => {
    try {
      const coachUserId = getUserId(req);
      const rawClientId = String(req.params.clientId);
      const clientUserId = rawClientId === "all" ? null : rawClientId;
      if (clientUserId) {
        const link = await storage.getCoachClient(coachUserId, clientUserId);
        if (!link) return res.status(403).json({ message: "Not your client" });
      } else {
        // Authoring a coach-wide cue requires coach role at minimum.
        const profile = await storage.getUserProfile(coachUserId);
        if (profile?.role !== "coach") return res.status(403).json({ message: "Coach only" });
      }
      const { insertCueOverrideSchema } = await import("@shared/schema");
      const parsed = insertCueOverrideSchema.parse({
        ...req.body,
        ownerType: "coach",
        ownerUserId: coachUserId,
        clientUserId,
      });
      const row = await storage.upsertCueOverride(parsed);
      res.json(row);
    } catch (e: any) {
      console.error("[cues] coach upsert failed:", e?.message ?? e);
      res.status(400).json({ message: e?.message ?? "Failed to save coach cue override" });
    }
  });

  app.delete("/api/coach/clients/:clientId/cues/:id", isAuthenticated, async (req: any, res) => {
    try {
      const coachUserId = getUserId(req);
      const rawClientId = String(req.params.clientId);
      const clientUserId = rawClientId === "all" ? null : rawClientId;
      // Mirror POST authorization so callers can't probe other coaches'
      // overrides via this path even if storage already scopes by ownerUserId.
      if (clientUserId) {
        const link = await storage.getCoachClient(coachUserId, clientUserId);
        if (!link) return res.status(403).json({ message: "Not your client" });
      } else {
        const profile = await storage.getUserProfile(coachUserId);
        if (profile?.role !== "coach") return res.status(403).json({ message: "Coach only" });
      }
      const id = parseInt(String(req.params.id), 10);
      if (!Number.isFinite(id)) return res.status(400).json({ message: "Bad id" });
      const ok = await storage.deleteCueOverride(id, coachUserId);
      res.json({ ok });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to delete" });
    }
  });

  // GET /api/cues/coach/:clientId — list all coach overrides this coach has
  // authored for the given client (or "all" for coach-wide). Used by the
  // coach curation screen.
  app.get("/api/cues/coach/:clientId", isAuthenticated, async (req: any, res) => {
    try {
      const coachUserId = getUserId(req);
      const rawClientId = String(req.params.clientId);
      const clientUserId = rawClientId === "all" ? null : rawClientId;
      // Mirror POST authorization so the catalog endpoint refuses to enumerate
      // overrides for a client the caller doesn't actually coach.
      if (clientUserId) {
        const link = await storage.getCoachClient(coachUserId, clientUserId);
        if (!link) return res.status(403).json({ message: "Not your client" });
      } else {
        const profile = await storage.getUserProfile(coachUserId);
        if (profile?.role !== "coach") return res.status(403).json({ message: "Coach only" });
      }
      const raw = req.query.context;
      const contextKeys = (Array.isArray(raw) ? raw : raw ? [raw] : [])
        .map((c: unknown) => String(c)).filter((c: string) => c.length > 0);
      const overrides = await storage.listCueOverridesForCoach(coachUserId, clientUserId, contextKeys);
      const entries = await storage.listCueLibraryEntries(contextKeys);
      res.json({ entries, overrides });
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed to load coach cues" });
    }
  });

  // GET/PATCH /api/voice-prefs — current user's voice/playback prefs.
  app.get("/api/voice-prefs", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const prefs = await storage.getCueVoicePrefs(userId);
      res.json(prefs);
    } catch (e: any) {
      res.status(500).json({ message: e?.message ?? "Failed" });
    }
  });

  app.patch("/api/voice-prefs", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const { insertCueVoicePrefsSchema } = await import("@shared/schema");
      // Build a Partial<InsertCueVoicePrefs>-shaped patch by validating each
      // submitted field against the insert schema's per-field shape. The
      // primary key (userId) is forced to the auth principal regardless of
      // body contents and accepts ISO strings or Date for introCompletedAt.
      const partialSchema = insertCueVoicePrefsSchema
        .omit({ userId: true })
        .extend({
          introCompletedAt: z
            .union([z.string().datetime(), z.date()])
            .transform((v) => (v instanceof Date ? v : new Date(v)))
            .optional()
            .nullable(),
        })
        .partial();
      const patch = partialSchema.parse(req.body);
      const row = await storage.upsertCueVoicePrefs(userId, patch);
      res.json(row);
    } catch (e: any) {
      console.error("[voice-prefs] patch failed:", e?.message ?? e);
      res.status(400).json({ message: e?.message ?? "Failed" });
    }
  });

  // POST /api/cues/tts — synthesise a single line via OpenAI TTS, cached
  // by sha256(text|voice|speed). Returns audio bytes inline so the client
  // can preload the Audio element. ~10–30 KB per cue line; well under the
  // typical Express body limit. We keep this as POST (not GET) so we don't
  // surface user voice text in URL access logs.
  app.post("/api/cues/tts", isAuthenticated, async (req: any, res) => {
    try {
      const userId = getUserId(req);
      const text = String(req.body?.text ?? "").trim();
      if (!text || text.length > 600) {
        return res.status(400).json({ message: "Text required (≤ 600 chars)" });
      }
      const prefs = await storage.getCueVoicePrefs(userId);
      const voice = String(req.body?.voice ?? prefs.voice);
      const speed = Number.isFinite(+req.body?.speed) ? +req.body.speed : prefs.speed;
      const speedClamped = Math.max(0.5, Math.min(1.5, speed));
      const { createHash } = await import("node:crypto");
      const hash = createHash("sha256")
        .update(`${text}|${voice}|${speedClamped.toFixed(2)}`)
        .digest("hex");
      const cached = await storage.getTtsCache(hash);
      if (cached) {
        await storage.touchTtsCache(hash);
        const buf = Buffer.from(cached.audio, "base64");
        res.setHeader("Content-Type", cached.contentType);
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        res.setHeader("X-Cache", "HIT");
        return res.send(buf);
      }
      // Cache miss — call the OpenAI TTS endpoint via our proxy client.
      const { openai } = await import("./replit_integrations/image/client");
      const speech = await openai.audio.speech.create({
        model: "gpt-4o-mini-tts",
        voice,
        input: text,
        speed: speedClamped,
      });
      const arrayBuf = await speech.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      await storage.putTtsCache({
        hash,
        text,
        voice,
        speed: speedClamped,
        audio: buf.toString("base64"),
        contentType: "audio/mpeg",
        byteSize: buf.byteLength,
      });
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("X-Cache", "MISS");
      res.send(buf);
    } catch (e: any) {
      console.error("[tts] synth failed:", e?.message ?? e);
      res.status(500).json({ message: e?.message ?? "TTS failed" });
    }
  });

  return httpServer;
}

// ----------------------------------------------------------------------------
// Bulk import wizard routes (extracted for clarity)
// ----------------------------------------------------------------------------
async function registerImportRoutes(app: Express): Promise<void> {
  const multerMod = await import("multer");
  const multer = (multerMod as unknown as { default: typeof import("multer") }).default;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  });
  const {
    parseCsv, parseXlsx, fetchGoogleSheet, aiMapColumns,
    issueMagicLink, verifyMagicLink, sendSms, renderSmsTemplate,
    DEFAULT_SMS_TEMPLATE, normalizePhone, translateHistoricalProgram,
  } = await import("./import-service");
  const {
    CLIENT_IMPORT_FIELDS, CLIENT_IMPORT_GROUPS,
  } = await import("@shared/schema");

  // Resolve the authenticated user id from the session. Throws if claims are
  // missing — the previous fallback to DEV_USER_ID was a defense-in-depth
  // hole because in prod a misconfigured route or middleware skip would
  // silently impersonate the dev-test-user. In dev, the auth bypass
  // middleware sets claims.sub on every request so the fallback was
  // unnecessary anyway.
  function getUid(req: any): string {
    const sub = req.user?.claims?.sub;
    if (!sub) throw new Error("Unauthorized: No user ID found");
    return sub;
  }

  async function ensureCoach(userId: string): Promise<boolean> {
    const p = await storage.getUserProfile(userId);
    return p?.role === "coach";
  }

  async function getImportOrFail(id: number, coachUserId: string, res: any) {
    const imp = await storage.getClientImport(id, coachUserId);
    if (!imp) { res.status(404).json({ message: "Import not found" }); return null; }
    return imp;
  }

  // Create draft import
  app.post("/api/coach/imports", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      if (!await ensureCoach(userId)) return res.status(403).json({ message: "Not a coach" });
      const profile = await storage.getCoachProfile(userId);
      const imp = await storage.createClientImport({
        coachUserId: userId,
        status: "draft",
        smsTemplate: DEFAULT_SMS_TEMPLATE,
        brandName: profile?.businessName ?? "your coach",
      });
      res.json(imp);
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // List
  app.get("/api/coach/imports", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      if (!await ensureCoach(userId)) return res.status(403).json({ message: "Not a coach" });
      res.json(await storage.listClientImports(userId));
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // Get import + rows + status counts
  app.get("/api/coach/imports/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const rows = await storage.getImportRows(id);
      const counts: Record<string, number> = { pending: 0, scheduled: 0, sent: 0, opened: 0, activated: 0, failed: 0, skipped: 0 };
      for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
      res.json({ import: imp, rows, counts });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // Delete
  app.delete("/api/coach/imports/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const ok = await storage.deleteClientImport(id, userId);
      if (!ok) return res.status(404).json({ message: "Import not found" });
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // Upload CSV / XLSX
  app.post("/api/coach/imports/:id/upload", isAuthenticated, upload.single("file"), async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const file = (req as unknown as { file?: { originalname: string; buffer: Buffer; mimetype: string } }).file;
      if (!file) return res.status(400).json({ message: "No file uploaded" });
      const ext = file.originalname.split(".").pop()?.toLowerCase() ?? "";
      let parsed;
      let source: "csv" | "xlsx";
      if (ext === "csv" || file.mimetype.includes("csv")) {
        parsed = parseCsv(file.buffer);
        source = "csv";
      } else if (ext === "xlsx" || ext === "xls" || file.mimetype.includes("sheet")) {
        parsed = parseXlsx(file.buffer);
        source = "xlsx";
      } else {
        return res.status(400).json({ message: "Only CSV or XLSX files are supported" });
      }
      if (parsed.rows.length === 0) return res.status(400).json({ message: "No data rows found in file" });
      await storage.deleteImportRows(id);
      const updated = await storage.updateClientImport(id, userId, {
        source,
        fileName: file.originalname,
        rawHeaders: parsed.headers,
        rawSampleRows: parsed.rows.slice(0, 5),
        totalRows: parsed.rows.length,
        mapping: null,
        status: "uploaded",
      });
      await storage.bulkInsertImportRows(parsed.rows.map((r, idx) => ({
        importId: id, rowIndex: idx, raw: r, status: "pending" as const,
      })));
      res.json({ import: updated, totalRows: parsed.rows.length });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Upload failed" });
    }
  });

  // Ingest from Google Sheet URL
  app.post("/api/coach/imports/:id/google-sheet", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const url = z.string().url().parse(req.body?.url);
      const parsed = await fetchGoogleSheet(url);
      if (parsed.rows.length === 0) return res.status(400).json({ message: "Sheet has no data rows" });
      await storage.deleteImportRows(id);
      const updated = await storage.updateClientImport(id, userId, {
        status: "uploaded",
        source: "google_sheet",
        sourceUrl: url,
        fileName: "Google Sheet",
        rawHeaders: parsed.headers,
        rawSampleRows: parsed.rows.slice(0, 5),
        totalRows: parsed.rows.length,
        mapping: null,
      });
      await storage.bulkInsertImportRows(parsed.rows.map((r, idx) => ({
        importId: id, rowIndex: idx, raw: r, status: "pending" as const,
      })));
      res.json({ import: updated, totalRows: parsed.rows.length });
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid URL" });
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // AI auto-map columns
  app.post("/api/coach/imports/:id/auto-map", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const headers = imp.rawHeaders ?? [];
      const samples = (imp.rawSampleRows as Record<string, string>[] | null) ?? [];
      const mapping = await aiMapColumns(headers, samples);
      const updated = await storage.updateClientImport(id, userId, { mapping, status: "mapped" });
      // Apply mapping to all rows
      await applyMappingToRows(id, mapping);
      res.json({ import: updated, mapping });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Mapping failed" });
    }
  });

  // Manual mapping override
  const mappingPatchSchema = z.object({
    mapping: z.record(z.string(), z.object({
      sourceColumn: z.string().nullable(),
      confidence: z.number().min(0).max(1),
    })),
  });
  app.patch("/api/coach/imports/:id/mapping", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const { mapping: m } = mappingPatchSchema.parse(req.body);
      // filter to known canonical fields
      const clean: Record<string, { sourceColumn: string | null; confidence: number }> = {};
      for (const k of Object.keys(m)) {
        if ((CLIENT_IMPORT_FIELDS as readonly string[]).includes(k)) clean[k] = m[k];
      }
      const updated = await storage.updateClientImport(id, userId, { mapping: clean, status: "mapped" });
      await applyMappingToRows(id, clean as Record<string, { sourceColumn: string | null; confidence: number }>);
      res.json(updated);
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid mapping" });
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // Translate one row's historical program text via Claude
  // Paste-historical-notes workflow: coach pastes free-text notes, optionally
  // requests an immediate Claude translation. Used in the Translate step when
  // historical context didn't come through CSV/Sheet columns.
  const pasteHistoricalSchema = z.object({
    historicalProgram: z.string().min(1).max(20000),
    translateNow: z.boolean().optional(),
  });
  app.patch("/api/coach/imports/:id/rows/:rowId/historical", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const rowId = parseInt(String(req.params.rowId), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const row = await storage.getImportRow(rowId);
      if (!row || row.importId !== id) return res.status(404).json({ message: "Row not found" });
      const data = pasteHistoricalSchema.parse(req.body);
      let updated = await storage.updateImportRow(rowId, { historicalProgram: data.historicalProgram });
      let translated: unknown = null;
      if (data.translateNow) {
        translated = await translateHistoricalProgram(data.historicalProgram);
        // Cast: storage update accepts `Json` for translatedProgramJson;
        // `translated` is typed `unknown` because the LLM translator's
        // return shape is intentionally opaque at this boundary.
        updated = await storage.updateImportRow(rowId, { translatedProgramJson: translated as any });
      }
      res.json({ row: updated, translated });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Update failed" });
    }
  });

  app.post("/api/coach/imports/:id/rows/:rowId/translate", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const rowId = parseInt(String(req.params.rowId), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const row = await storage.getImportRow(rowId);
      if (!row || row.importId !== id) return res.status(404).json({ message: "Row not found" });
      if (!row.historicalProgram) return res.status(400).json({ message: "No historical program text on row" });
      const translated = await translateHistoricalProgram(row.historicalProgram);
      const updated = await storage.updateImportRow(rowId, { translatedProgramJson: translated });
      res.json({ row: updated, translated });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Translation failed" });
    }
  });

  // Schedule send: assign groups + dates
  const scheduleSchema = z.object({
    template: z.string().max(320).optional(),
    groups: z.object({
      A: z.object({ scheduledAt: z.string().datetime() }),
      B: z.object({ scheduledAt: z.string().datetime() }),
      C: z.object({ scheduledAt: z.string().datetime() }),
    }),
    // Per-row overrides: { rowId: "A" | "B" | "C" | "skip" }
    overrides: z.record(z.string(), z.enum(["A", "B", "C", "skip"])).optional(),
  });
  app.post("/api/coach/imports/:id/schedule", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const data = scheduleSchema.parse(req.body);
      const rows = await storage.getImportRows(id);
      const overrides = data.overrides ?? {};

      // Spec staggered-deploy strategy:
      //   Wave A: first 4–5 sendable clients (immediate canaries)
      //   Wave B: next ~50% of remainder (~+2 days)
      //   Wave C: trailing remainder (~+4 days)
      // Per-row overrides win and "skip" excludes a row entirely.
      const sendable = rows.filter((r) => !!r.phone && overrides[String(r.id)] !== "skip");
      const waveACap = Math.min(5, Math.max(4, Math.ceil(sendable.length * 0.1)));
      const remainderAfterA = Math.max(0, sendable.length - waveACap);
      const waveBCap = Math.ceil(remainderAfterA / 2);
      let aIdx = 0, bIdx = 0;
      let queued = 0;
      for (const row of rows) {
        const override = overrides[String(row.id)];
        if (override === "skip") {
          await storage.updateImportRow(row.id, { status: "skipped", group: null });
          continue;
        }
        if (!row.phone) {
          await storage.updateImportRow(row.id, { status: "skipped", smsError: "missing phone" });
          continue;
        }
        let grp: "A" | "B" | "C";
        if (override === "A" || override === "B" || override === "C") {
          grp = override;
        } else if (aIdx < waveACap) {
          grp = "A"; aIdx++;
        } else if (bIdx < waveBCap) {
          grp = "B"; bIdx++;
        } else {
          grp = "C";
        }
        const scheduledAt = new Date(data.groups[grp].scheduledAt);
        await storage.updateImportRow(row.id, {
          group: grp,
          status: "scheduled",
          scheduledAt,
          smsError: null,
        });
        queued++;
      }
      const updated = await storage.updateClientImport(id, userId, {
        scheduleConfig: data.groups as unknown as Record<string, unknown>,
        smsTemplate: data.template ?? imp.smsTemplate ?? DEFAULT_SMS_TEMPLATE,
        status: "scheduled",
      });
      res.json({ import: updated, queued });
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ message: "Invalid schedule", errors: e.errors });
      res.status(500).json({ message: e instanceof Error ? e.message : "Scheduling failed" });
    }
  });

  // Manual flush: send all due rows now
  app.post("/api/coach/imports/:id/flush", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const sent = await flushDueRowsForImport(id, baseUrl);
      res.json({ sent });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // ---- Magic link public endpoints ----

  // Inspect token (also marks "opened" if not yet)
  app.get("/api/migrate/:token", async (req, res) => {
    try {
      const payload = verifyMagicLink(String(req.params.token));
      if (!payload) return res.status(410).json({ message: "Link invalid or expired" });
      const dbToken = await storage.getMagicLinkToken(payload.jti);
      if (!dbToken) return res.status(410).json({ message: "Link not recognized" });
      if (dbToken.usedAt) return res.status(410).json({ message: "Link already used" });
      if (new Date() > new Date(dbToken.expiresAt)) return res.status(410).json({ message: "Link expired" });
      const row = await storage.getImportRow(dbToken.importRowId);
      if (!row) return res.status(404).json({ message: "Import row not found" });
      if (!row.openedAt) await storage.updateImportRow(row.id, { openedAt: new Date(), status: row.status === "sent" ? "opened" : row.status });
      const coachProfile = await storage.getCoachProfile(payload.coachUserId);
      res.json({
        ok: true,
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        phone: row.phone,
        goal: row.goal,
        coach: { businessName: coachProfile?.businessName ?? null, logoUrl: coachProfile?.logoUrl ?? null },
        expiresAt: dbToken.expiresAt,
      });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });
    }
  });

  // Activate via magic link — establishes the user session itself (passwordless).
  // The token is the auth: verifying it grants a logged-in session, joins the
  // coach's roster, and marks the import row activated. Subsequent requests use
  // the standard passport session cookie set here via req.login.
  app.post("/api/migrate/:token/activate", async (req, res) => {
    try {
      const payload = verifyMagicLink(String(req.params.token));
      if (!payload) return res.status(410).json({ message: "Link invalid or expired" });
      const dbToken = await storage.getMagicLinkToken(payload.jti);
      if (!dbToken) return res.status(410).json({ message: "Link not recognized" });
      if (dbToken.usedAt) return res.status(410).json({ message: "Link already used" });
      if (new Date() > new Date(dbToken.expiresAt)) return res.status(410).json({ message: "Link expired" });
      const row = await storage.getImportRow(dbToken.importRowId);
      if (!row) return res.status(404).json({ message: "Import row not found" });

      // Deterministic user id keyed off the import row so re-clicks land the
      // same user. In dev the bypass middleware always returns DEV_USER_ID, so
      // we mirror that to keep the dev experience consistent.
      const isDev = process.env.NODE_ENV !== "production";
      const userId = isDev ? DEV_USER_ID : `magic-row-${row.id}`;

      await authStorage.upsertUser({
        id: userId,
        email: row.email ?? null,
        firstName: row.firstName ?? null,
        lastName: row.lastName ?? null,
        profileImageUrl: null,
      });

      // Order matters: establish the session FIRST so a transient req.login
      // failure (lost session store, cookie write failure, etc.) does not burn
      // the single-use token. We only mark the token consumed once we know the
      // client actually has a logged-in cookie. If the atomic consume then
      // races against another in-flight click, we destroy the session we just
      // created so the user is left clean instead of half-authed.
      if (!isDev) {
        await new Promise<void>((resolve, reject) => {
          const sessionUser = {
            claims: {
              sub: userId,
              email: row.email ?? undefined,
              first_name: row.firstName ?? undefined,
              last_name: row.lastName ?? undefined,
              exp: Math.floor((Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000),
            },
            expires_at: Math.floor((Date.now() + 30 * 24 * 60 * 60 * 1000) / 1000),
          };
          (req as unknown as { login: (u: unknown, cb: (err?: Error | null) => void) => void })
            .login(sessionUser, (err) => err ? reject(err) : resolve());
        });
      }

      const consumed = await storage.consumeMagicLinkToken(payload.jti, userId);
      if (!consumed) {
        // Lost the race — another concurrent click consumed it. Roll back the
        // session we just created so the user isn't left logged in via a
        // half-completed activation.
        if (!isDev) {
          await new Promise<void>((resolve) => {
            (req as unknown as { logout: (cb: (err?: Error | null) => void) => void })
              .logout(() => resolve());
          });
        }
        return res.status(409).json({ message: "Link already used" });
      }

      // Token now belongs to this session — finish provisioning.
      const slotResult = await enforceAndAddCoachClient(payload.coachUserId, userId);
      if (!slotResult.ok) {
        await storage.updateImportRow(row.id, { status: "failed", smsError: slotResult.message });
        return res.status(402).json({ message: slotResult.message, code: "SLOT_LIMIT" });
      }
      await storage.updateImportRow(row.id, {
        status: "activated",
        activatedAt: new Date(),
        activatedUserId: userId,
      });

      res.json({ ok: true, coachUserId: payload.coachUserId, redirectTo: "/" });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Activation failed" });
    }
  });

  // Bulk historical translation — runs Claude on every row that has historical
  // program text but no translated_program_json yet. Optional wizard step.
  app.post("/api/coach/imports/:id/translate-all", isAuthenticated, async (req, res) => {
    try {
      const userId = getUid(req);
      const id = parseInt(String(req.params.id), 10);
      const imp = await getImportOrFail(id, userId, res);
      if (!imp) return;
      const rows = await storage.getImportRows(id);
      let translated = 0; let skipped = 0; let failed = 0;
      for (const r of rows) {
        if (!r.historicalProgram) { skipped++; continue; }
        if (r.translatedProgramJson) { skipped++; continue; }
        try {
          const t = await translateHistoricalProgram(r.historicalProgram);
          await storage.updateImportRow(r.id, { translatedProgramJson: t });
          translated++;
        } catch {
          failed++;
        }
      }
      res.json({ translated, skipped, failed });
    } catch (e) {
      res.status(500).json({ message: e instanceof Error ? e.message : "Bulk translate failed" });
    }
  });

  // Internal helpers

  async function applyMappingToRows(importId: number, mapping: Record<string, { sourceColumn: string | null; confidence: number }>): Promise<void> {
    const rows = await storage.getImportRows(importId);
    for (const row of rows) {
      const raw = row.raw as Record<string, string>;
      const get = (field: string): string | null => {
        const m = mapping[field];
        if (!m || !m.sourceColumn) return null;
        const v = raw?.[m.sourceColumn];
        return v ? String(v).trim() : null;
      };
      let firstName = get("firstName");
      let lastName = get("lastName");
      const fullName = get("fullName");
      if (!firstName && fullName) {
        const parts = fullName.split(/\s+/);
        firstName = parts[0] ?? null;
        lastName = parts.slice(1).join(" ") || null;
      }
      const phoneRaw = get("phone");
      const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
      await storage.updateImportRow(row.id, {
        firstName,
        lastName,
        email: get("email"),
        phone,
        goal: get("goal"),
        notes: get("notes"),
        historicalProgram: get("historicalProgram"),
      });
    }
  }

  async function flushDueRowsForImport(importId: number, baseUrl: string): Promise<number> {
    const all = await storage.getImportRows(importId);
    const now = new Date();
    let sent = 0;
    for (const row of all) {
      if (row.status !== "scheduled") continue;
      if (!row.scheduledAt || new Date(row.scheduledAt) > now) continue;
      // Atomic conditional claim — if the background scheduler already
      // claimed this row, skip it so we never double-send.
      const claimed = await storage.claimScheduledImportRow(row.id);
      if (!claimed) continue;
      sent += await sendRowAfterClaim(claimed, baseUrl) ? 1 : 0;
    }
    return sent;
  }

  // Used after claimScheduledImportRow / claimDueImportRows has flipped the row
  // to 'sending'. Caller must guarantee that only one process owns the row.
  async function sendRowAfterClaim(row: import("@shared/schema").ClientImportRow, baseUrl: string): Promise<boolean> {
    const rowId = row.id;
    if (!row.phone) {
      await storage.updateImportRow(rowId, { status: "failed", smsError: "missing phone" });
      return false;
    }
    const fullImp = await storage.getClientImportById(row.importId);
    if (!fullImp) {
      await storage.updateImportRow(rowId, { status: "failed", smsError: "import missing" });
      return false;
    }
    const link = issueMagicLink(rowId, fullImp.coachUserId, baseUrl);
    await storage.createMagicLinkToken({
      jti: link.jti,
      importRowId: rowId,
      coachUserId: fullImp.coachUserId,
      expiresAt: link.expiresAt,
    });
    const body = renderSmsTemplate(fullImp.smsTemplate ?? DEFAULT_SMS_TEMPLATE, {
      firstName: row.firstName ?? "there",
      brandName: fullImp.brandName ?? "your coach",
      url: link.url,
    });
    const result = await sendSms(row.phone, body);
    if (result.ok) {
      await storage.updateImportRow(rowId, {
        status: "sent",
        sentAt: new Date(),
        magicLinkJti: link.jti,
        magicLinkExpiresAt: link.expiresAt,
        smsError: null,
        // Capture body for preview-mode display in the coach UI when Twilio is
        // not configured. Coaches can copy/paste from the dashboard manually.
        previewBody: result.preview ? body : null,
      });
      return true;
    }
    await storage.updateImportRow(rowId, { status: "failed", smsError: result.error ?? "send failed" });
    return false;
  }

  // Background scheduler — runs every 60s, processes any scheduled rows whose time is due
  const SCHEDULER_INTERVAL_MS = 60 * 1000;
  setInterval(async () => {
    try {
      // Atomic claim flips status scheduled→sending in one statement; concurrent
      // ticks will not pick up the same row twice.
      const claimed = await storage.claimDueImportRows(new Date(), 25);
      if (claimed.length === 0) return;
      const baseUrl = process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 5000}`;
      for (const r of claimed) await sendRowAfterClaim(r, baseUrl);
      console.log(`[import:scheduler] processed ${claimed.length} due row(s)`);
    } catch (e) {
      console.error("[import:scheduler] error", e);
    }
  }, SCHEDULER_INTERVAL_MS);
  console.log(`[import:scheduler] started (every ${SCHEDULER_INTERVAL_MS / 1000}s)`);
}

// ----------------------------------------------------------------------------
// Wearables, biometrics & trainer billing routes (Task #18)
// ----------------------------------------------------------------------------
async function registerWearableAndBillingRoutes(
  app: Express,
  getUserId: (req: any) => string,
): Promise<void> {
  const { storage } = await import("./storage");
  const {
    WEARABLE_PROVIDERS, TRAINER_TIERS, WEARABLE_METRICS,
    insertBiometricSchema,
  } = await import("@shared/schema");
  const wearables = await import("./wearables-service");
  const stripeSvc = await import("./stripe-service");
  // Lightweight log helper — avoids importing the express logger from
  // server/index.ts to sidestep a circular import with this module.
  const log = (msg: string, source = "wearables-billing") => console.log(`[${source}] ${msg}`);

  const isProvider = (p: string): p is "garmin" | "whoop" | "healthkit" | "manual" =>
    (WEARABLE_PROVIDERS as readonly string[]).includes(p);
  const isMetric = (m: string): m is "steps" | "heart_rate" | "sleep" =>
    (WEARABLE_METRICS as readonly string[]).includes(m);

  // ── Athlete: list providers + their connection state ──────────────────────
  // Returns sync visibility data (lastSuccessfulSyncAt, deviceLabel,
  // backfillStatus) so the connections page can surface failing-sync chips
  // and the dashboard can render the "backfilling your last week" banner.
  app.get("/api/wearables/connections", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const conns = await storage.listWearableConnections(userId);
      const providers = wearables.getProviderStatus().map(p => {
        const conn = conns.find(c => c.provider === p.id);
        return {
          ...p,
          connected: !!conn && conn.status === "connected",
          status: conn?.status || "disconnected",
          lastSyncAt: conn?.lastSyncAt || null,
          lastSuccessfulSyncAt: conn?.lastSuccessfulSyncAt || null,
          lastError: conn?.lastError || null,
          deviceLabel: conn?.deviceLabel || null,
          backfillStatus: conn?.backfillStatus || null,
        };
      });
      res.json({ providers });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Helper: kicks off the 7-day backfill in the background. Errors are
  // logged but never propagated — the connect call itself must return
  // promptly so the user isn't stuck on a spinner waiting for a slow
  // provider API.
  function startBackfill(userId: string, provider: "garmin" | "whoop" | "healthkit" | "manual") {
    void wearables.backfillConnectionWindow(userId, provider).catch((e: Error) =>
      log(`backfill spawn failed (${provider}): ${e.message}`, "wearables"),
    );
  }

  // ── Athlete: connect a wearable provider ──────────────────────────────────
  // For Garmin/WHOOP: returns OAuth URL (or unconfigured stub).
  // For HealthKit/manual: instantly creates a connection.
  app.post("/api/wearables/:provider/connect", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const provider = String(req.params.provider);
      if (!isProvider(provider)) return res.status(400).json({ message: "Unknown provider" });
      const cfg = wearables.WEARABLE_PROVIDER_CONFIGS[provider];

      // First-time connect detection: if there's no prior connection row,
      // mark backfillStatus="running" so the dashboard banner appears
      // immediately while the 7-day pull happens in the background.
      const existing = await storage.getWearableConnection(userId, provider);
      const isFirstConnect = !existing;
      const backfillFields = isFirstConnect
        ? { backfillStatus: "running" as const, backfillRequestedAt: new Date() }
        : {};

      if (provider === "healthkit" || provider === "manual") {
        await storage.upsertWearableConnection({
          userId, provider, status: "connected", lastSyncAt: new Date(),
          ...backfillFields,
        });
        if (isFirstConnect) startBackfill(userId, provider);
        return res.json({ configured: true, ok: true, backfillStarted: isFirstConnect });
      }

      if (!cfg.configured) {
        // Allow demo connection even without OAuth creds, but flag clearly.
        await storage.upsertWearableConnection({
          userId, provider, status: "connected",
          lastError: "Demo mode — provider OAuth keys not configured",
          ...backfillFields,
        });
        await wearables.syncConnectionData(userId, provider);
        if (isFirstConnect) startBackfill(userId, provider);
        return res.json({
          configured: false,
          ok: true,
          backfillStarted: isFirstConnect,
          message: `${cfg.label} OAuth keys are not yet configured. Connected in demo mode with sample data.`,
        });
      }

      const origin = `${req.protocol}://${req.get("host")}`;
      const redirectUri = `${origin}/api/wearables/${provider}/callback`;
      // OAuth state binds the callback to this user/provider so a stolen code
      // can't be redeemed against a different account. Stored in the session
      // so the callback can verify it server-side.
      const crypto = await import("crypto");
      const stateNonce = crypto.randomBytes(16).toString("hex");
      const state = `${userId}.${provider}.${stateNonce}`;
      (req.session as any).wearableOauthState = { state, userId, provider, issuedAt: Date.now() };
      const url = cfg.authorizeUrl(state, redirectUri);
      res.json({ configured: true, authorizeUrl: url });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // OAuth callback — verifies state, exchanges code for tokens (when keys
  // are present) and stores the connection. State validation prevents CSRF
  // and account-cross-binding attacks.
  app.get("/api/wearables/:provider/callback", isAuthenticated, async (req, res) => {
    const provider = String(req.params.provider);
    if (!isProvider(provider)) return res.redirect("/connections?error=unknown_provider");
    const userId = getUserId(req);
    const stored = (req.session as any).wearableOauthState as { state: string; userId: string; provider: string; issuedAt: number } | undefined;
    const incomingState = String(req.query.state || "");
    if (!stored || stored.state !== incomingState || stored.userId !== userId || stored.provider !== provider) {
      return res.redirect("/connections?error=invalid_state");
    }
    if (Date.now() - stored.issuedAt > 10 * 60 * 1000) {
      return res.redirect("/connections?error=state_expired");
    }
    delete (req.session as any).wearableOauthState;

    const code = String(req.query.code || "");
    const cfg = wearables.WEARABLE_PROVIDER_CONFIGS[provider];
    let connectionUpdate: { accessToken?: string; refreshToken?: string; expiresAt?: Date | null } = {};
    if (code && cfg.configured) {
      try {
        connectionUpdate = await wearables.exchangeOAuthCode(provider, code, `${req.protocol}://${req.get("host")}/api/wearables/${provider}/callback`);
      } catch (e: any) {
        log(`wearables: token exchange failed (${provider}): ${e.message}`, "wearables");
      }
    }
    // Re-check the existing row: the connect endpoint may have created a
    // stub with backfillStatus="running" already; we keep that flag so the
    // banner stays up until the backfill itself completes.
    const existingConn = await storage.getWearableConnection(userId, provider);
    const wasFreshlyMarkedForBackfill =
      existingConn?.backfillStatus === "running" || !existingConn;
    await storage.upsertWearableConnection({
      userId, provider, status: "connected", lastSyncAt: new Date(),
      ...connectionUpdate,
      ...(wasFreshlyMarkedForBackfill
        ? { backfillStatus: "running", backfillRequestedAt: existingConn?.backfillRequestedAt ?? new Date() }
        : {}),
    });
    if (wasFreshlyMarkedForBackfill) startBackfill(userId, provider);
    res.redirect("/connections?connected=" + provider);
  });

  app.delete("/api/wearables/connections/:provider", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const provider = String(req.params.provider);
      if (!isProvider(provider)) return res.status(400).json({ message: "Unknown provider" });
      await storage.deleteWearableConnection(userId, provider);
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/wearables/sync", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const conns = await storage.listWearableConnections(userId);
      let synced = 0;
      for (const c of conns) {
        if (c.status === "connected" && isProvider(c.provider)) {
          synced += await wearables.syncConnectionData(userId, c.provider);
        }
      }
      // Task #299 — biometric sync is an event source for the state
      // machine (sleep, HRV, weight all feed lowEa / weightLossPlateau
      // detectors). Schedule an evaluation when fresh rows came in so
      // the engine reacts within the same minute instead of waiting for
      // the nightly sweep.
      if (synced > 0) {
        const { scheduleEvaluation } = await import("./state-machine/scheduler");
        scheduleEvaluation(userId);
        fireInboxGenerate(userId, "wearableSync");
      }
      res.json({ ok: true, synced });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Manual upload — used by the HealthKit shortcut bridge or manual entry form.
  app.post("/api/wearables/manual", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = insertBiometricSchema.parse({
        ...req.body,
        userId,
        source: req.body.source || "manual",
        recordedDate: req.body.recordedDate || new Date().toISOString().slice(0, 10),
      });
      const row = await storage.upsertBiometric(body);
      // Task #299 — same event-driven hook as /sync above. A manual
      // weight or sleep entry should re-evaluate the state machine
      // immediately so the athlete sees a coach alert / state change
      // within the same session.
      const { scheduleEvaluation } = await import("./state-machine/scheduler");
      scheduleEvaluation(userId);
      res.json(row);
    } catch (e: any) {
      if (e?.errors) return res.status(400).json({ message: "Invalid input", errors: e.errors });
      res.status(500).json({ message: e.message });
    }
  });

  // Apply per-metric source-of-truth preferences to a list of biometric rows.
  // Each metric maps to one nullable column on the biometrics table; for rows
  // whose source is NOT the user's preferred provider for that metric, we
  // null out that column so downstream consumers (dashboard charts, coach
  // view) only see the picked source. Steps aren't yet stored on the biometrics
  // table so the preference is forward-compatible only.
  async function applyMetricPreferences<T extends { source: string; restingHrBpm: number | null; sleepHours: number | null }>(
    userId: string,
    rows: T[],
  ): Promise<T[]> {
    if (rows.length === 0) return rows;
    const [prefs, conns] = await Promise.all([
      storage.listMetricPreferences(userId),
      storage.listWearableConnections(userId),
    ]);
    if (prefs.length === 0) return rows;
    // Ignore preferences whose preferred provider is no longer connected.
    // Otherwise the user's data would be silently suppressed (no values from
    // the remaining provider would render) until they reconnected the
    // disconnected device — a worse UX than just falling back to "show all".
    const connectedProviders = new Set(
      conns.filter(c => c.status === "connected").map(c => c.provider),
    );
    const activePrefs = prefs.filter(p => connectedProviders.has(p.provider));
    if (activePrefs.length === 0) return rows;
    const prefByMetric = new Map(activePrefs.map(p => [p.metric, p.provider]));
    const hrPref = prefByMetric.get("heart_rate");
    const sleepPref = prefByMetric.get("sleep");
    return rows.map(r => ({
      ...r,
      restingHrBpm: hrPref && r.source !== hrPref ? null : r.restingHrBpm,
      sleepHours: sleepPref && r.source !== sleepPref ? null : r.sleepHours,
    }));
  }

  // Athlete biometrics history
  app.get("/api/biometrics/me", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rows = await storage.getBiometricsForUser(userId, since);
      const filtered = await applyMetricPreferences(userId, rows);
      res.json(filtered);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // Task #412 — Ghost Mode adherence
  // ────────────────────────────────────────────────────────────────────────
  // Athlete-side: lazily re-evaluate the trailing window so the dashboard
  // badge reflects last night's wearable data, then return the recent
  // resolution rows. Evidence is included so the badge can render the
  // "45 min Zone 2 • 480 kcal" chips inline without a second request.
  app.get("/api/ghost-mode/recent", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { evaluateGhostModeWindow } = await import("./ghost-mode-service");
      const evalResult = await evaluateGhostModeWindow(userId, 14).catch(e => {
        console.error("[ghost-mode/recent] eval:", e?.message);
        return { evaluatedDays: 0, resolutionsCreated: 0, resolutions: [] };
      });
      const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rows = await storage.getDayResolutions(userId, since);
      res.json({
        resolutions: rows,
        latest: rows.find(r => !r.coachOverridden) ?? null,
        justCreated: evalResult.resolutionsCreated,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach-side: list recent ghost days for a client with full evidence so
  // the coach can sanity-check the auto-resolution before trusting it.
  app.get("/api/coach/clients/:clientId/ghost-mode", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const rel = await storage.getCoachClient(coachUserId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const { evaluateGhostModeWindow } = await import("./ghost-mode-service");
      await evaluateGhostModeWindow(String(req.params.clientId), 14).catch(() => undefined);
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rows = await storage.getDayResolutions(String(req.params.clientId), since);
      res.json({ resolutions: rows });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // One-click coach override: marks the resolution as `coach_overridden`
  // so the day reverts to "missed" for streak/alert purposes. We keep
  // the row (rather than deleting) so the audit trail survives.
  app.post("/api/coach/clients/:clientId/ghost-mode/:date/override", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const rel = await storage.getCoachClient(coachUserId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const updated = await storage.setDayResolutionCoachOverride(
        String(req.params.clientId),
        String(req.params.date),
        coachUserId,
      );
      if (!updated) return res.status(404).json({ message: "No ghost-mode resolution found for that date" });
      res.json(updated);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach view of a client's biometrics
  app.get("/api/coach/clients/:clientId/biometrics", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const rel = await storage.getCoachClient(coachUserId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const rows = await storage.getBiometricsForUser(String(req.params.clientId), since);
      // Apply the client's own preferences so the coach sees the same canonical
      // metric they do.
      const filtered = await applyMetricPreferences(String(req.params.clientId), rows);
      res.json(filtered);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // Task #415 — Healthspan / Longevity dashboard
  // ────────────────────────────────────────────────────────────────────────
  // Returns the trajectory cards (VO2 max, ApoB, hs-CRP, BMD, RMR, lipids)
  // built from the longitudinal `biomarker_history` store. The athlete sees
  // each card as a small area chart with the longevity-optimal target line
  // overlaid + a status chip (optimal / warn / off-target).
  app.get("/api/healthspan/dashboard", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { buildHealthspanDashboard } = await import("./healthspan-service");
      const dashboard = await buildHealthspanDashboard(userId);
      res.json(dashboard);
    } catch (e: any) {
      console.error("[healthspan/dashboard]", e?.message);
      res.status(500).json({ message: e?.message || "Failed to build dashboard" });
    }
  });

  // Per-key history endpoint — used by the "expand" view on a trajectory
  // card so we don't ship the full 5-year series for every key in the
  // dashboard payload.
  app.get("/api/healthspan/history/:key", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const key = String(req.params.key);
      const { HEALTHSPAN_BIOMARKER_KEYS } = await import("@shared/schema");
      if (!(HEALTHSPAN_BIOMARKER_KEYS as readonly string[]).includes(key)) {
        return res.status(400).json({ message: "Unknown biomarker key" });
      }
      const rows = await storage.getBiomarkerHistory(userId, key);
      res.json({ key, rows });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed" });
    }
  });

  // Programming bias for the healthspan pathway. Athletes see this in the
  // dashboard so they understand why their plan is Zone-2 heavy with one
  // weekly VO2 session + bone-loading lift preference; the resistance/
  // cardio engines also consume this when a profile is on the pathway.
  app.get("/api/healthspan/programming-bias", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const { getHealthspanProgrammingBias } = await import("./healthspan-service");
      res.json({
        active: profile?.pathway === "healthspan",
        bias: getHealthspanProgrammingBias(),
      });
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed" });
    }
  });

  // Coach view — same dashboard payload but for one of the coach's clients.
  // Reuses the existing roster guard so a coach can only inspect their own
  // assigned athletes.
  app.get("/api/coach/clients/:clientId/healthspan-dashboard", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const clientId = String(req.params.clientId);
      const roster = await storage.getCoachClients(coachUserId);
      if (!roster.find(c => c.clientUserId === clientId)) {
        return res.status(403).json({ message: "Not your client" });
      }
      const { buildHealthspanDashboard } = await import("./healthspan-service");
      const dashboard = await buildHealthspanDashboard(clientId);
      res.json(dashboard);
    } catch (e: any) {
      res.status(500).json({ message: e?.message || "Failed" });
    }
  });

  // Manual entry — for athletes who already have older lab values they
  // want to backfill before they accumulate new uploads.
  app.post("/api/healthspan/manual", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { HEALTHSPAN_BIOMARKER_KEYS } = await import("@shared/schema");
      const schema = z.object({
        key: z.enum(HEALTHSPAN_BIOMARKER_KEYS as unknown as [string, ...string[]]),
        value: z.number().finite(),
        unit: z.string().min(1).max(40),
        observedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        notes: z.string().max(500).nullable().optional(),
      });
      const v = schema.parse(req.body);
      const { upsertBiomarkerHistory } = await import("./healthspan-service");
      await upsertBiomarkerHistory({
        userId, key: v.key, value: v.value, unit: v.unit,
        observedDate: v.observedDate, source: "manual",
        labReportId: null, biomarkerPanelId: null, notes: v.notes ?? null,
      });
      res.json({ ok: true });
    } catch (e: any) {
      const status = e?.name === "ZodError" ? 400 : 500;
      res.status(status).json({ message: e?.message || "Failed" });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // Task #398 — Sleep Optimization Hub
  // ────────────────────────────────────────────────────────────────────────
  // Returns the canonical "/sleep" payload: last night, 7/30/90-day trend,
  // tonight's plan, and the sleep→readiness delta. Self-syncs from biometrics
  // for any wearable rows that haven't yet produced a sleep_logs row, so a
  // freshly-connected wearable shows last night without waiting for the
  // next poll.
  app.get("/api/sleep/summary", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { syncSleepFromBiometrics, getSleepTrend, getSleepReadinessDelta, get7dHrvBaseline } = await import("./sleep-service");
      // Heal: ensure we have sleep_logs rows for any biometrics nights in the
      // last 7 days that have sleepHours but no derived sleep_log yet.
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const recentBio = await storage.getBiometricsForUser(userId, since);
      const dates = Array.from(new Set(recentBio.filter(b => b.sleepHours).map(b => b.recordedDate)));
      for (const d of dates) {
        const existing = await storage.getSleepLog(userId, d);
        if (!existing || existing.source === "wearable") {
          // Re-sync wearable rows so score reflects the latest baseline.
          // Log failures so DB/service errors stay visible — the response
          // itself can still succeed with the rows that did materialize.
          try { await syncSleepFromBiometrics(userId, d); }
          catch (syncErr) {
            console.error(`[sleep/summary] heal sync failed ${userId}/${d}:`, (syncErr as Error).message);
          }
        }
      }
      const [trend, latest, delta, hrvBaseline] = await Promise.all([
        getSleepTrend(userId, 90),
        storage.getLatestSleepLog(userId),
        getSleepReadinessDelta(userId),
        get7dHrvBaseline(userId, new Date()),
      ]);
      const wearables = await storage.listWearableConnections(userId);
      const hasWearableSleep = wearables.some(w => w.status === "connected");
      res.json({
        latest: latest ?? null,
        trend,
        delta,
        hrvBaseline,
        hasWearableSleep,
      });
    } catch (e: any) {
      console.error("[sleep/summary]", e);
      res.status(500).json({ message: e.message });
    }
  });

  // Tonight's plan: bedtime window + cutoffs + supplement timing + pathway notes.
  app.get("/api/sleep/tonight", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { buildTonightsPlan } = await import("./sleep-service");
      const plan = await buildTonightsPlan(userId);
      res.json(plan);
    } catch (e: any) {
      console.error("[sleep/tonight]", e);
      res.status(500).json({ message: e.message });
    }
  });

  // Hygiene checklist catalog (server-driven so weights stay in one place).
  app.get("/api/sleep/hygiene-items", isAuthenticated, async (_req, res) => {
    try {
      const { HYGIENE_ITEMS } = await import("./sleep-service");
      res.json(HYGIENE_ITEMS);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Manual log creation/update — bedtime, waketime, quality rating, hygiene.
  // Recomputes hygieneScore + composite score on every write so trends update
  // immediately. (date, userId) is unique → idempotent upsert.
  app.post("/api/sleep/manual", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { computeHygieneScore, computeSleepScore, get7dHrvBaseline } = await import("./sleep-service");
      const body = req.body as {
        date?: string;
        bedtime?: string | null;
        waketime?: string | null;
        durationHours?: number | null;
        qualityRating?: number | null;
        hygiene?: Record<string, boolean> | null;
        notes?: string | null;
      };
      const date = (body.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
      // Compute duration from bedtime/waketime when not explicitly provided.
      let durationHours = body.durationHours ?? null;
      if (durationHours == null && body.bedtime && body.waketime) {
        const [bh, bm] = body.bedtime.split(":").map(Number);
        const [wh, wm] = body.waketime.split(":").map(Number);
        if (![bh, bm, wh, wm].some(isNaN)) {
          let mins = (wh * 60 + wm) - (bh * 60 + bm);
          if (mins <= 0) mins += 24 * 60; // crossed midnight
          durationHours = Math.round((mins / 60) * 10) / 10;
        }
      }
      const hygiene = body.hygiene ?? null;
      const hygieneScore = hygiene ? computeHygieneScore(hygiene) : null;
      const baseline = await get7dHrvBaseline(userId, new Date(date));
      // Pull the morning's HRV from biometrics if available so the score has
      // a third signal even on manual logs.
      const dayBio = await storage.getBiometricsForUser(userId, date);
      const hrvMs = dayBio.find(b => b.recordedDate === date)?.hrvMs ?? null;
      const score = computeSleepScore({
        durationHours,
        hrvMs,
        hrvBaseline: baseline,
        hygieneScore,
        qualityRating: body.qualityRating ?? null,
      });
      const existing = await storage.getSleepLog(userId, date);
      // Don't downgrade a wearable-sourced row to manual; only allow manual
      // edits to layer hygiene/quality on top.
      const source = existing?.source === "wearable" ? "wearable" : "manual";
      const saved = await storage.upsertSleepLog({
        userId,
        date,
        source,
        durationHours: durationHours ?? existing?.durationHours ?? null,
        bedtime: body.bedtime ?? existing?.bedtime ?? null,
        waketime: body.waketime ?? existing?.waketime ?? null,
        qualityRating: body.qualityRating ?? existing?.qualityRating ?? null,
        hrvMs: hrvMs ?? existing?.hrvMs ?? null,
        stages: existing?.stages ?? null,
        hygiene,
        hygieneScore,
        score,
        notes: body.notes ?? existing?.notes ?? null,
      });
      res.json(saved);
    } catch (e: any) {
      console.error("[sleep/manual]", e);
      res.status(500).json({ message: e.message });
    }
  });

  app.delete("/api/sleep/manual/:date", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      await storage.deleteSleepLog(userId, String(req.params.date));
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // Task #270 — Cycle tracking (athlete-only) + AI training emphasis (coach)
  // ────────────────────────────────────────────────────────────────────────

  // Athlete: read both opt-in flags + last log + computed phase. Tracking and
  // sharing are independent: tracking gates the athlete UI; sharing gates
  // whether the coach receives a derived recommendation. Coach never hits
  // this endpoint — they have their own scrubbed projection below.
  app.get("/api/cycle/me", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      const trackingOptIn = !!profile?.cycleTrackingOptIn;
      const coachShareOptIn = !!profile?.cycleCoachShareOptIn;
      if (!trackingOptIn) {
        return res.json({
          trackingOptIn: false,
          coachShareOptIn,
          phase: null,
          latestLog: null,
          recentLogs: [],
        });
      }
      const { computeCyclePhase } = await import("@shared/cycle-phase");
      const [latestStart, latestLog, recentLogs] = await Promise.all([
        storage.getLatestMenstrualPeriodStart(userId),
        storage.getLatestMenstrualCycleLog(userId),
        storage.getMenstrualCycleLogs(userId, { limit: 60 }),
      ]);
      const phase = computeCyclePhase({
        periodStartDate: latestStart?.periodStartDate ?? null,
        cycleLengthDays: latestStart?.cycleLengthDays ?? null,
      });
      // Task #280 — Surface today's symptom severity if a row exists for
      // today; the athlete UI uses this to pre-fill the slider on the
      // Luteal-day check-in card.
      const todayStr = new Date().toISOString().slice(0, 10);
      const todayLog = (recentLogs ?? []).find(l => l?.logDate === todayStr) ?? null;
      const todayLutealSymptomSeverity =
        todayLog && typeof todayLog.lutealSymptomSeverity === "number"
          ? todayLog.lutealSymptomSeverity
          : null;
      res.json({
        trackingOptIn,
        coachShareOptIn,
        phase,
        latestLog,
        recentLogs,
        todayLutealSymptomSeverity,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Athlete: toggle tracking and/or sharing opt-ins. Sharing requires
  // tracking to be on; turning tracking off implicitly turns sharing off.
  app.patch("/api/cycle/opt-ins", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { z } = await import("zod");
      const schema = z.object({
        trackingOptIn: z.boolean().optional(),
        coachShareOptIn: z.boolean().optional(),
      });
      const parsed = schema.parse(req.body ?? {});
      const profile = await storage.getUserProfile(userId);
      const currentTracking = !!profile?.cycleTrackingOptIn;
      const currentShare = !!profile?.cycleCoachShareOptIn;
      const nextTracking = parsed.trackingOptIn ?? currentTracking;
      // Coach sharing collapses with tracking — you cannot share data you
      // aren't logging.
      const nextShare = nextTracking ? (parsed.coachShareOptIn ?? currentShare) : false;
      await storage.setCycleOptIns(userId, {
        trackingOptIn: nextTracking,
        coachShareOptIn: nextShare,
      });
      res.json({ trackingOptIn: nextTracking, coachShareOptIn: nextShare });
    } catch (e: any) {
      res.status(400).json({ message: e.message });
    }
  });

  // Athlete: log a cycle entry for a given day (defaults to today). Returns
  // 403 if the athlete hasn't opted in to tracking — guarding both the data
  // shape and the UX expectation that the form shouldn't be reachable.
  app.post("/api/cycle/logs", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      if (!profile?.cycleTrackingOptIn) {
        return res.status(403).json({ message: "Cycle tracking is not enabled for your account." });
      }
      const { insertMenstrualCycleLogSchema } = await import("@shared/schema");
      const parsed = insertMenstrualCycleLogSchema.parse({
        ...req.body,
        userId,
        logDate: req.body?.logDate || new Date().toISOString().slice(0, 10),
      });
      const row = await storage.upsertMenstrualCycleLog(parsed);
      res.status(201).json(row);
    } catch (e: any) {
      res.status(400).json({ message: e.message });
    }
  });

  // Athlete: full readiness payload (HRV + ACWR + verdict + reasons).
  app.get("/api/readiness/me", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { computeReadinessForUser } = await import("./readiness-engine");
      const result = await computeReadinessForUser(userId);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Task #371 — Recovery Hub. All AI calls are server-side.
  {
    const {
      ALL_TOOLS, MODALITY_BY_ID, MODALITIES, READINESS_RECS,
      getReadinessLevel, generateTodaysPlan, buildCoachSystemPrompt,
    } = await import("@shared/recovery-modalities");
    const { computeCyclePhase } = await import("@shared/cycle-phase");

    type CyclePhase = "menstrual" | "follicular" | "ovulation" | "luteal" | null;

    const todayStr = () => new Date().toISOString().slice(0, 10);

    async function loadHubContext(userId: string) {
      const [profile, latestCheckIn, toolRow, latestBio, latestCycleLog, periodStart, recentLogs] =
        await Promise.all([
          storage.getUserProfile(userId).catch(() => undefined),
          storage.getLatestCheckIn(userId).catch(() => undefined),
          storage.getRecoveryToolInventory(userId).catch(() => undefined),
          storage.getLatestBiometric(userId).catch(() => undefined),
          storage.getLatestMenstrualCycleLog(userId).catch(() => undefined),
          storage.getLatestMenstrualPeriodStart(userId).catch(() => undefined),
          storage.getAllWorkoutLogs(userId).catch(() => []),
        ]);

      // Readiness score (0–100). Prefer the HRV/ACWR engine when it can
      // produce a real verdict (mapped to a numeric score); otherwise
      // fall back to the wellness check-in formula already used by
      // /api/recovery-status. Only null when neither is available.
      let readinessScoreVal: number | null = null;
      try {
        const { computeReadinessForUser } = await import("./readiness-engine");
        const r = await computeReadinessForUser(userId);
        if (r.verdict === "green") readinessScoreVal = 85;
        else if (r.verdict === "caution") readinessScoreVal = 55;
        else if (r.verdict === "stop") readinessScoreVal = 25;
      } catch {}
      if (readinessScoreVal == null && latestCheckIn) {
        const sleepScore = latestCheckIn.sleepHours == null ? 50
          : (latestCheckIn.sleepHours >= 7 && latestCheckIn.sleepHours <= 9) ? 100
          : (latestCheckIn.sleepHours >= 6 && latestCheckIn.sleepHours < 7) ? 60
          : (latestCheckIn.sleepHours > 9 && latestCheckIn.sleepHours <= 10) ? 70
          : 20;
        const inv = (v: number | null) => v == null ? 50 : Math.round(((5 - v) / 4) * 100);
        const dir = (v: number | null) => v == null ? 50 : Math.round(((v - 1) / 4) * 100);
        readinessScoreVal = Math.round(
          sleepScore * 0.3
          + inv(latestCheckIn.stressLevel) * 0.2
          + inv(latestCheckIn.sorenessLevel) * 0.2
          + dir(latestCheckIn.mood) * 0.15
          + dir(latestCheckIn.energy) * 0.15,
        );
      }

      let lastSession: string | null = null;
      try {
        const last = recentLogs?.[0];
        if (last) {
          if (last.programWorkoutId) {
            const pw = await storage.getProgramWorkout(last.programWorkoutId).catch(() => undefined);
            // ProgramWorkout has `dayLabel`, not `name` — readiness summary
            // shows the day label so it matches what the athlete saw.
            lastSession = (pw as any)?.name ?? pw?.dayLabel ?? last.sessionType ?? null;
          } else {
            lastSession = last.sessionType ?? null;
          }
        }
      } catch {}

      const fdu = profile?.forcedDeloadUntil ?? null;
      const inForcedDeload = !!fdu && new Date(fdu).getTime() > Date.now();
      // Only consult cycle symptom severity when the user has opted in
      // to cycle tracking — otherwise we'd surface health data the user
      // never agreed to expose.
      const lutealSev = profile?.cycleTrackingOptIn
        ? (latestCycleLog?.lutealSymptomSeverity ?? null)
        : null;
      const passiveOnly = inForcedDeload || (typeof lutealSev === "number" && lutealSev >= 4);

      let cyclePhase: CyclePhase = null;
      if (profile?.cycleTrackingOptIn && periodStart?.periodStartDate) {
        const phase = computeCyclePhase({
          periodStartDate: periodStart.periodStartDate,
          cycleLengthDays: periodStart.cycleLengthDays,
        });
        if (phase.phase === "menstrual" || phase.phase === "follicular"
          || phase.phase === "ovulatory" || phase.phase === "luteal") {
          cyclePhase = phase.phase as any;
        }
      }

      const trainingGoal = profile?.pathway
        ? profile.pathway.charAt(0).toUpperCase() + profile.pathway.slice(1)
        : "Hypertrophy";

      const score = readinessScoreVal;
      const sorenessLocation = latestCheckIn?.painLocation ?? null;
      const sorenessScore = latestCheckIn?.sorenessLevel ?? null;
      const hrv = latestBio?.hrvMs ?? null;
      const sleep = latestBio?.sleepHours ?? latestCheckIn?.sleepHours ?? null;

      const today = todayStr();
      const checkInDate = latestCheckIn?.recordedAt
        ? new Date(latestCheckIn.recordedAt).toISOString().slice(0, 10)
        : null;
      const hasCheckInToday = checkInDate === today;

      return {
        toolIds: toolRow?.toolIds ?? [],
        readiness: score,
        readinessLevel: getReadinessLevel(score),
        hrv,
        sleep,
        sorenessLocation,
        sorenessScore,
        lastSession,
        passiveOnly,
        inForcedDeload,
        lutealHigh: typeof lutealSev === "number" && lutealSev >= 4,
        cyclePhase,
        trainingGoal,
        hasCheckInToday,
      };
    }

    app.get("/api/recovery/tools", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const row = await storage.getRecoveryToolInventory(userId);
        if (!row) return res.json({ toolIds: null });
        res.json({ toolIds: row.toolIds, updatedAt: row.updatedAt });
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.put("/api/recovery/tools", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const knownIds = new Set(ALL_TOOLS.map(t => t.id));
        const parsed = z.object({
          toolIds: z.array(z.string().refine(s => knownIds.has(s), {
            message: "Unknown tool id",
          })).min(1),
        }).safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ message: "Invalid tool selection", errors: parsed.error.errors });
        }
        const row = await storage.upsertRecoveryToolInventory({
          userId, toolIds: parsed.data.toolIds,
        });
        res.json({ toolIds: row.toolIds, updatedAt: row.updatedAt });
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.get("/api/recovery/modalities", (_req, res) => {
      res.set("Cache-Control", "public, max-age=3600");
      res.json({ tools: ALL_TOOLS, modalities: MODALITIES, readinessRecs: READINESS_RECS });
    });

    app.get("/api/recovery/today", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const ctx = await loadHubContext(userId);
        const plan = generateTodaysPlan({
          toolIds: ctx.toolIds,
          readinessLevel: ctx.readinessLevel,
          passiveOnly: ctx.passiveOnly,
          cyclePhase: ctx.cyclePhase,
        });
        const completions = await storage.getRecoveryCompletionsForDate(userId, todayStr());
        const completedIds = completions.map(c => c.modalityId);
        res.json({
          date: todayStr(),
          context: ctx,
          plan,
          completedModalityIds: completedIds,
          recommendation: ctx.passiveOnly
            ? {
                ...READINESS_RECS.low,
                desc: ctx.inForcedDeload
                  ? "Forced deload in effect — passive recovery only. Mobility, breathwork, and nervous-system work."
                  : "High luteal symptom severity — passive recovery only. Mobility, breathwork, and nervous-system work.",
              }
            : READINESS_RECS[ctx.readinessLevel],
        });
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.get("/api/recovery/completions", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const since = typeof req.query.since === "string" ? req.query.since : null;
        const rows = since
          ? await storage.getRecoveryCompletionsSince(userId, since)
          : await storage.getRecoveryCompletionsForDate(userId, todayStr());
        res.json(rows);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.post("/api/recovery/completions", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const parsed = z.object({
          modalityId: z.string(),
          durationSec: z.number().int().nonnegative().optional(),
          completedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        }).safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ message: "Invalid payload" });
        }
        const modality = MODALITY_BY_ID[parsed.data.modalityId];
        if (!modality) return res.status(404).json({ message: "Unknown modality" });
        const category = (Object.entries(MODALITIES).find(
          ([, list]) => list.some(m => m.id === parsed.data.modalityId),
        )?.[0]) ?? "unknown";
        const row = await storage.upsertRecoveryCompletion({
          userId,
          modalityId: parsed.data.modalityId,
          category,
          completedDate: parsed.data.completedDate ?? todayStr(),
          durationSec: parsed.data.durationSec ?? modality.duration,
        });
        res.json(row);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.delete("/api/recovery/completions/:modalityId", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const date = typeof req.query.date === "string" ? req.query.date : todayStr();
        await storage.deleteRecoveryCompletion(userId, String(req.params.modalityId), date);
        res.status(204).end();
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    // Task #378 — streak + weekly compliance for the Recovery Hub hero.
    // Aggregates the existing recovery_modality_completions rows: a "day"
    // counts the moment the athlete completes any recovery modality on
    // that calendar date. Returns the current consecutive-day streak,
    // this week's completion %, and the last 28 days as a flat day list
    // so the client can render a 4-week heatmap without further math.
    app.get("/api/recovery/streak", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const today = todayStr();
        const yesterday = (() => {
          const d = new Date();
          d.setUTCDate(d.getUTCDate() - 1);
          return d.toISOString().slice(0, 10);
        })();

        // Streak — walk distinct completion dates DESC, unbounded, so a
        // streak longer than the heatmap window is reported correctly.
        // Streak preservation: if today isn't done yet but yesterday is,
        // start counting at yesterday so the streak doesn't drop until
        // the day actually elapses without a completion.
        const allDatesDesc = await storage.getRecoveryCompletionDatesDesc(userId);
        const dateSet = new Set(allDatesDesc);
        let currentStreak = 0;
        let cursor: string | null =
          dateSet.has(today) ? today
          : dateSet.has(yesterday) ? yesterday
          : null;
        while (cursor && dateSet.has(cursor)) {
          currentStreak++;
          const c = new Date(cursor + "T00:00:00Z");
          c.setUTCDate(c.getUTCDate() - 1);
          cursor = c.toISOString().slice(0, 10);
        }

        // Heatmap — independent 28-day window (oldest → newest).
        const heatmapDays: { date: string; done: boolean }[] = [];
        for (let i = 27; i >= 0; i--) {
          const d = new Date();
          d.setUTCDate(d.getUTCDate() - i);
          const ds = d.toISOString().slice(0, 10);
          heatmapDays.push({ date: ds, done: dateSet.has(ds) });
        }

        // Weekly completion % — last 7 days (inclusive of today).
        const last7 = heatmapDays.slice(-7);
        const last7Done = last7.filter(d => d.done).length;
        const weekCompletionPct = Math.round((last7Done / 7) * 100);

        res.json({
          currentStreak,
          weekCompletionPct,
          weekDoneCount: last7Done,
          weekTotalDays: 7,
          days: heatmapDays,
        });
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.get("/api/recovery/chat", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const rows = await storage.getRecoveryChatMessages(userId, 50);
        res.json(rows);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.post("/api/recovery/chat", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const parsed = z.object({
          content: z.string().trim().min(1).max(4000),
        }).safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ message: "Invalid payload" });
        }

        await storage.appendRecoveryChatMessage({
          userId, role: "user", content: parsed.data.content,
        });

        const ctx = await loadHubContext(userId);
        const history = await storage.getRecoveryChatMessages(userId, 20);
        const messages = history.map(m => ({
          role: m.role === "assistant" ? "assistant" as const : "user" as const,
          content: m.content,
        }));

        const system = buildCoachSystemPrompt({
          readiness: ctx.readiness,
          hrvMs: ctx.hrv,
          sleepHours: ctx.sleep,
          sorenessLocation: ctx.sorenessLocation,
          sorenessScore: ctx.sorenessScore,
          lastSession: ctx.lastSession,
          toolIds: ctx.toolIds,
          passiveOnly: ctx.passiveOnly,
          trainingGoal: ctx.trainingGoal,
          cyclePhase: ctx.cyclePhase,
        });

        let assistantText = "";
        try {
          const response = await anthropic.messages.create({
            model: "claude-sonnet-4-5",
            max_tokens: 1000,
            system,
            messages,
          });
          assistantText = response.content
            .flatMap(b => (b.type === "text" ? [b.text] : []))
            .join("\n")
            .trim()
            || "I had trouble responding. Please try again.";
        } catch (aiErr: any) {
          console.error("[recovery/chat] Anthropic call failed:", aiErr?.message || aiErr);
          assistantText = "Connection issue. Please try again.";
        }

        const saved = await storage.appendRecoveryChatMessage({
          userId, role: "assistant", content: assistantText,
        });
        res.json({ message: saved, passiveOnly: ctx.passiveOnly });
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.post("/api/recovery/chat-error", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const parsed = z.object({ content: z.string().trim().min(1).max(500) }).safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ message: "Invalid payload" });
        const saved = await storage.appendRecoveryChatMessage({
          userId, role: "assistant", content: parsed.data.content,
        });
        res.json(saved);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.delete("/api/recovery/chat", isAuthenticated, async (req, res) => {
      try {
        await storage.clearRecoveryChat(getUserId(req));

        res.status(204).end();
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    // ── Task #377 — Custom recovery routines ────────────────────────
    app.get("/api/recovery/routines", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const rows = await storage.getRecoveryRoutines(userId);
        res.json(rows);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.post("/api/recovery/routines", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const parsed = z.object({
          name: z.string().trim().min(1).max(80),
          modalityIds: z.array(z.string()).min(1).max(20),
        }).safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ message: "Invalid payload", errors: parsed.error.errors });
        }
        // Drop unknown ids and de-dupe (preserve order).
        const seen = new Set<string>();
        const ids: string[] = [];
        for (const id of parsed.data.modalityIds) {
          if (MODALITY_BY_ID[id] && !seen.has(id)) { seen.add(id); ids.push(id); }
        }
        if (ids.length === 0) {
          return res.status(400).json({ message: "No valid modality ids" });
        }
        const row = await storage.createRecoveryRoutine({
          userId, name: parsed.data.name, modalityIds: ids,
        });
        res.status(201).json(row);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.delete("/api/recovery/routines/:id", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const id = Number(String(req.params.id));
        if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
        await storage.deleteRecoveryRoutine(userId, id);
        res.status(204).end();
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });
  }

  // ── Task #402 — Pain reports (athlete) ────────────────────────────────────
  {
    const { insertPainReportSchema } = await import("@shared/schema");
    const { triagePainReport, shouldHandoffToRehab, applyPainModificationsToActiveSession } = await import("./pain-triage");

    app.post("/api/pain-reports", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const parsed = insertPainReportSchema.safeParse({ ...req.body, userId });
        if (!parsed.success) {
          return res.status(400).json({ message: "Invalid payload", errors: parsed.error.errors });
        }
        const plan = triagePainReport({
          location: parsed.data.location,
          severity: parsed.data.severity,
          painType: parsed.data.painType ?? null,
          aggravators: parsed.data.aggravators ?? [],
          onset: parsed.data.onset ?? null,
        });
        const row = await storage.createPainReport({
          ...parsed.data,
          outcome: plan.outcome,
          modificationsApplied: plan,
        });
        // Apply the plan to today's session and queue the next
        // windowDays of program workouts (swap affected exercises to
        // safer alternatives via exercise_alternatives → muscle-group
        // fallback). Best-effort; never blocks the outcome screen.
        let applied = { swapsCreated: 0, programWorkoutsTouched: 0 };
        try {
          applied = await applyPainModificationsToActiveSession({
            userId, painReportId: row.id, plan,
          });
        } catch (err) {
          console.warn("[pain-triage] apply failed:", (err as Error).message);
        }
        // Rehab handoff (T8). For rest / see_professional outcomes the
        // engine triggers the rehab-program-service intake gate so the
        // athlete is routed into the clinical/regression flow. Best-effort:
        // never blocks the athlete's outcome screen if the handoff fails.
        if (shouldHandoffToRehab(plan)) {
          try {
            const { notifyRehabHandoffFromPain } = await import("./rehab-program-service");
            await notifyRehabHandoffFromPain({
              userId,
              painReportId: row.id,
              outcome: plan.outcome,
              location: parsed.data.location,
              severity: parsed.data.severity,
              redFlags: plan.redFlags,
              reasoning: plan.reasoning,
            });
          } catch (err) {
            console.warn("[pain-triage] handoff failed:", (err as Error).message);
          }
        }
        res.status(201).json({ ...row, applied });
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.get("/api/pain-reports", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const rows = await storage.getPainReports(userId, 50);
        res.json(rows);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.get("/api/pain-reports/active", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const rows = await storage.getActivePainReports(userId);
        res.json(rows);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    // Aggregated, ready-to-apply modification plan for today's session and
    // the next windowDays. Consumed by client/src/pages/workout.tsx so the
    // athlete sees swap warnings and reduced target loads inline. This is
    // the actionable read endpoint — `/active` returns raw report rows.
    app.get("/api/pain-modifications/active", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const agg = await storage.getActivePainModifications(userId);
        res.json(agg);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.get("/api/pain-reports/:id", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const id = Number(String(req.params.id));
        if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
        const row = await storage.getPainReport(id);
        if (!row || row.userId !== userId) return res.status(404).json({ message: "Not found" });
        res.json(row);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    app.patch("/api/pain-reports/:id/resolve", isAuthenticated, async (req, res) => {
      try {
        const userId = getUserId(req);
        const id = Number(String(req.params.id));
        if (!Number.isFinite(id)) return res.status(400).json({ message: "Invalid id" });
        const existing = await storage.getPainReport(id);
        if (!existing || existing.userId !== userId) {
          return res.status(404).json({ message: "Not found" });
        }
        const updated = await storage.resolvePainReport(id);
        res.json(updated);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });

    // Coach: read-only pain log for a client.
    app.get("/api/coach/clients/:clientId/pain-reports", isAuthenticated, async (req, res) => {
      try {
        const coachId = getUserId(req);
        const rel = await storage.getCoachClient(coachId, String(req.params.clientId));
        if (!rel) return res.status(403).json({ message: "Client not in your roster" });
        const rows = await storage.getPainReports(String(req.params.clientId), 30);
        res.json(rows);
      } catch (e: any) {
        res.status(500).json({ message: e.message });
      }
    });
  }

  // Coach: AI training emphasis — fully scrubbed of cycle terminology. Returns
  // null when the athlete hasn't opted in to share, when their tracking is
  // off, or when their phase can't be determined. The coach never sees raw
  // cycle data — only the platform-AI label/emphasis projection.
  app.get("/api/coach/clients/:clientId/training-emphasis", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const rel = await storage.getCoachClient(coachUserId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const profile = await storage.getUserProfile(String(req.params.clientId));
      // Hard gate — both flags must be set. Tracking-only is NOT enough.
      if (!profile?.cycleTrackingOptIn || !profile?.cycleCoachShareOptIn) {
        return res.json({ emphasis: null });
      }
      const [{ computeCyclePhase, coachTrainingEmphasisFor }, latestStart] = await Promise.all([
        import("@shared/cycle-phase"),
        storage.getLatestMenstrualPeriodStart(String(req.params.clientId)),
      ]);
      const phase = computeCyclePhase({
        periodStartDate: latestStart?.periodStartDate ?? null,
        cycleLengthDays: latestStart?.cycleLengthDays ?? null,
      });
      const emphasis = coachTrainingEmphasisFor(phase.phase);
      res.json({
        emphasis,
        // Generic source attribution — never mentions cycle.
        source: emphasis ? "platform_ai" : null,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: readiness verdict for a client. Coach-neutral payload only —
  // verdict, summary, and reasons. Reasons are HRV/workload framed (no cycle).
  app.get("/api/coach/clients/:clientId/readiness", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const rel = await storage.getCoachClient(coachUserId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const { computeReadinessForUser } = await import("./readiness-engine");
      const result = await computeReadinessForUser(String(req.params.clientId));
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach: route a "Recommend deload" click through to the existing
  // approvals queue. Mirrors the existing `progressionSuggestions` flow.
  app.post("/api/coach/clients/:clientId/readiness/recommend-deload", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const rel = await storage.getCoachClient(coachUserId, String(req.params.clientId));
      if (!rel) return res.status(403).json({ message: "Not your client" });
      const { computeReadinessForUser, emitReadinessDeload } = await import("./readiness-engine");
      const readiness = await computeReadinessForUser(String(req.params.clientId));
      // Server-side guard: only allow deload recommendations when readiness
      // actually warrants one. UI already hides the button on green, but the
      // API enforces it independently to prevent accidental/manual misuse.
      if (readiness.verdict === "green" && req.body?.override !== true) {
        return res.status(409).json({
          message: "Readiness is green — deload not recommended.",
          readiness,
        });
      }
      const reductionPct = Number.isFinite(req.body?.volumeReductionPct)
        ? Number(req.body.volumeReductionPct)
        : (readiness.verdict === "stop" ? 30 : 20);
      const result = await emitReadinessDeload({
        coachUserId,
        clientUserId: String(req.params.clientId),
        triggeredBy: coachUserId,
        readiness,
        volumeReductionPct: reductionPct,
      });
      res.json({ ...result, readiness });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Source-of-truth picker (per-metric) ──────────────────────────────────
  // Athlete chooses which provider to trust per metric (steps / heart_rate /
  // sleep) when multiple wearables are connected. Conflicts are computed by
  // looking at the trailing-7-day biometrics window: a metric is "in conflict"
  // when 2+ providers have non-null readings AND the user hasn't yet picked.
  // Steps aren't currently captured by our fetchers but the metric is exposed
  // anyway so the picker UI is forward-compatible without another schema
  // change once a steps fetcher lands.
  app.get("/api/wearables/metric-preferences", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const prefs = await storage.listMetricPreferences(userId);
      res.json({ preferences: prefs });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.put("/api/wearables/metric-preferences", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const { metric, provider } = req.body ?? {};
      if (typeof metric !== "string" || !isMetric(metric)) {
        return res.status(400).json({ message: "Unknown metric" });
      }
      if (typeof provider !== "string" || !isProvider(provider)) {
        return res.status(400).json({ message: "Unknown provider" });
      }
      // The picked provider must currently be a connected wearable for this
      // user — otherwise the preference references a source that will never
      // emit data and effectively hides the metric.
      const conn = await storage.getWearableConnection(userId, provider);
      if (!conn || conn.status !== "connected") {
        return res.status(400).json({ message: "That provider isn't connected for your account." });
      }
      const pref = await storage.setMetricPreference({ userId, metric, provider });
      res.json(pref);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/wearables/conflicts", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const [allRows, prefs, conns] = await Promise.all([
        storage.getBiometricsForUser(userId, since),
        storage.listMetricPreferences(userId),
        storage.listWearableConnections(userId),
      ]);
      const prefByMetric = new Map(prefs.map(p => [p.metric, p.provider]));
      // Only consider data from currently connected providers — historical
      // overlap from a since-disconnected device would otherwise keep
      // prompting for a pick that no longer matters.
      const connectedProviders = new Set(
        conns.filter(c => c.status === "connected").map(c => c.provider),
      );
      const rows = allRows.filter(r => connectedProviders.has(r.source));

      // Tolerances express "values that disagree enough to matter to a coach."
      // Heart-rate readings within 3 bpm of each other and sleep within 0.5 h
      // are treated as agreement (sensor variance, not a real conflict).
      type ConflictMetric = "heart_rate" | "sleep";
      type ReadingRow = { source: string; recordedDate: string; restingHrBpm: number | null; sleepHours: number | null };
      const METRIC_DEFS: Record<ConflictMetric, {
        accessor: (b: ReadingRow) => number | null;
        tolerance: number;
      }> = {
        heart_rate: { accessor: (b) => b.restingHrBpm, tolerance: 3 },
        sleep:      { accessor: (b) => b.sleepHours,   tolerance: 0.5 },
      };

      // Conflict requires *aligned* disagreement — i.e. on the same calendar
      // day, two providers reported values that differ by more than the
      // tolerance. Comparing only "latest per provider" causes false positives
      // when one device hasn't synced today and the other has (normal day-to-
      // day physiological drift would otherwise trip the alarm).
      type Sample = { provider: string; recordedDate: string; value: number };
      const conflicts: Array<{ metric: ConflictMetric; samples: Sample[] }> = [];
      for (const metric of ["heart_rate", "sleep"] as const) {
        if (prefByMetric.has(metric)) continue;
        const def = METRIC_DEFS[metric];
        // date -> provider -> value
        const byDate = new Map<string, Map<string, number>>();
        for (const r of rows) {
          const v = def.accessor(r);
          if (v == null) continue;
          let providerMap = byDate.get(r.recordedDate);
          if (!providerMap) {
            providerMap = new Map();
            byDate.set(r.recordedDate, providerMap);
          }
          providerMap.set(r.source, Number(v));
        }
        // Find the most recent overlapping day with disagreement above tolerance.
        const overlappingDates = Array.from(byDate.entries())
          .filter(([, providers]) => providers.size >= 2)
          .sort(([a], [b]) => (a < b ? 1 : -1)); // newest first
        let conflictDate: string | null = null;
        let conflictProviders: Map<string, number> | null = null;
        for (const [date, providers] of overlappingDates) {
          const values = Array.from(providers.values());
          const spread = Math.max(...values) - Math.min(...values);
          if (spread > def.tolerance) {
            conflictDate = date;
            conflictProviders = providers;
            break;
          }
        }
        if (!conflictDate || !conflictProviders) continue;
        const samples: Sample[] = Array.from(conflictProviders.entries())
          .map(([provider, value]) => ({ provider, recordedDate: conflictDate!, value }))
          .sort((a, b) => a.provider.localeCompare(b.provider));
        conflicts.push({ metric, samples });
      }
      res.json({ conflicts });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Coach: roster wearable sync status (Task #262 part a) ─────────────────
  // Returns one row per athlete whose most recent sync attempt errored OR
  // whose connected wearable hasn't synced in the last 36h. Includes the
  // human-readable device label (provider label fallback) and the last
  // successful sync time so the coach UI can surface "Wearable sync failing
  // — Garmin · last good sync 2d ago".
  app.get("/api/coach/wearable-sync-status", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const profile = await storage.getUserProfile(coachUserId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const clients = await storage.getCoachClients(coachUserId);
      const clientIds = clients.map(c => c.clientUserId);
      const conns = await storage.listWearableConnectionsForUsers(clientIds);
      const STALE_MS = 36 * 60 * 60 * 1000;
      const now = Date.now();
      type FailingClient = {
        clientUserId: string;
        displayName: string | null;
        provider: string;
        deviceLabel: string;
        lastSuccessfulSyncAt: string | null;
        lastError: string | null;
        reason: "error" | "stale";
      };
      const PROVIDER_LABEL: Record<string, string> = {
        garmin: "Garmin", whoop: "WHOOP", healthkit: "Apple Health", manual: "Manual entry",
      };
      const failing: FailingClient[] = [];
      // Build a quick lookup so we can fall back to the coach-clients
      // displayName resolver for human-readable names.
      const clientById = new Map(clients.map(c => [c.clientUserId, c]));
      const usersWithProfiles = await Promise.all(clientIds.map(async (id) => {
        const [user, prof] = await Promise.all([
          authStorage.getUser(id),
          storage.getUserProfile(id),
        ]);
        const name = prof?.name
          || (user?.firstName ? `${user.firstName} ${user.lastName || ""}`.trim() : null);
        return [id, name] as const;
      }));
      const nameById = new Map(usersWithProfiles);
      for (const c of conns) {
        if (c.status !== "connected") continue;
        const lastAttempt = c.lastSyncAt ? new Date(c.lastSyncAt).getTime() : null;
        const isErrored = !!c.lastError;
        const isStale = lastAttempt != null && now - lastAttempt > STALE_MS;
        if (!isErrored && !isStale) continue;
        if (!clientById.has(c.userId)) continue;
        failing.push({
          clientUserId: c.userId,
          displayName: nameById.get(c.userId) ?? null,
          provider: c.provider,
          deviceLabel: c.deviceLabel || PROVIDER_LABEL[c.provider] || c.provider,
          lastSuccessfulSyncAt: c.lastSuccessfulSyncAt
            ? new Date(c.lastSuccessfulSyncAt).toISOString() : null,
          lastError: c.lastError || null,
          reason: isErrored ? "error" : "stale",
        });
      }
      res.json({ failing });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Coach billing ────────────────────────────────────────────────────────
  app.get("/api/coach/billing/tiers", isAuthenticated, async (_req, res) => {
    const { COACH_TIERS, LEGACY_COACH_TIERS, COACH_ACTIVE_CLIENT_WINDOW_DAYS } = await import("@shared/schema");
    res.json({
      tiers: COACH_TIERS,
      legacyTiers: LEGACY_COACH_TIERS,
      activeWindowDays: COACH_ACTIVE_CLIENT_WINDOW_DAYS,
      configured: stripeSvc.isStripeConfigured(),
    });
  });

  app.get("/api/coach/billing/status", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { COACH_TIERS, LEGACY_COACH_TIERS, COACH_ACTIVE_CLIENT_WINDOW_DAYS } = await import("@shared/schema");
      const coach = await storage.getCoachProfile(userId);
      const billingTier = coach?.billingTier || "solo";
      const grandfathered = coach?.grandfatheredPricing || !!LEGACY_COACH_TIERS[billingTier];
      const tier = COACH_TIERS.find(t => t.id === billingTier);
      const legacy = LEGACY_COACH_TIERS[billingTier];

      // Roster counts: total = anyone invited/joined; active = logged a workout
      // in the trailing window. Inactive invites no longer block roster ops on
      // new tiers — only the active count is checked against the cap.
      const totalClients = await storage.getCoachClientCount(userId);
      const activeClients = await storage.getCoachActiveClientCount(userId, COACH_ACTIVE_CLIENT_WINDOW_DAYS);

      // Pooled AI usage for current cycle (resets monthly).
      const pool = await storage.getCoachAiPool(userId);
      const pooledCap = tier?.pooledAiCap ?? 0;
      const overageRateCents = tier?.overageCents ?? 0;
      const projectedOverageCents = pool.overage * overageRateCents;

      // Active-client cap. For grandfathered coaches we keep the legacy slot
      // count as a hard cap on roster size; for new tiers we use the new
      // active-client cap (informational — not enforced as a hard block).
      const activeCap = grandfathered
        ? (coach?.clientSlotLimit ?? legacy?.clientSlots ?? 5)
        : (tier?.activeClientCap ?? 5);

      // Agency tier supports buying additional active-seat capacity above 75
      // at $5/seat/month. Other tiers don't have extras.
      const extraSeats = coach?.extraSeats ?? 0;
      const extraSeatCents = (tier?.extraSeatCents ?? 0) * extraSeats;
      const effectiveActiveCap = activeCap + extraSeats;

      res.json({
        configured: stripeSvc.isStripeConfigured(),
        billingTier,
        billingStatus: coach?.billingStatus || "inactive",
        billingInterval: coach?.billingInterval || null,
        currentPeriodEnd: coach?.currentPeriodEnd || null,
        grandfathered,
        legacyTier: grandfathered ? legacy ?? null : null,
        // Active-client info (new pricing model)
        activeClients,
        activeCap: effectiveActiveCap,
        atActiveLimit: activeClients >= effectiveActiveCap,
        activeWindowDays: COACH_ACTIVE_CLIENT_WINDOW_DAYS,
        // Roster info (informational)
        totalClients,
        // Pooled AI Video Coach usage (informational + overage projection)
        pooledAi: {
          cap: pooledCap,
          used: pool.used,
          remaining: Math.max(0, pooledCap - pool.used),
          overageCount: pool.overage,
          overageRateCents,
          projectedOverageCents,
          cycleStart: pool.cycleStart,
        },
        // Agency seats
        extraSeats,
        extraSeatCents,
        // Legacy field — back-compat for older UI; equals effectiveActiveCap
        // for new tiers, slot limit for grandfathered coaches.
        clientSlotLimit: effectiveActiveCap,
        clientCount: totalClients,
        atLimit: grandfathered ? totalClients >= effectiveActiveCap : false,
        hasStripeCustomer: !!coach?.stripeCustomerId,
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/billing/checkout", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const profile = await storage.getUserProfile(userId);
      if (profile?.role !== "coach") return res.status(403).json({ message: "Not a coach" });
      const { COACH_TIERS } = await import("@shared/schema");
      const tierId = req.body?.tierId;
      const interval = req.body?.interval === "year" ? "year" : "month";
      if (!COACH_TIERS.find(t => t.id === tierId)) return res.status(400).json({ message: "Invalid tier" });
      const origin = `${req.protocol}://${req.get("host")}`;
      // Server-side attribution fallback (see /api/subscription/checkout
      // for the full rationale).
      await tryAttributeFromCookie(req, userId);
      const result = await stripeSvc.createCheckoutSession(userId, tierId, interval, origin);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/billing/portal", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const origin = `${req.protocol}://${req.get("host")}`;
      const result = await stripeSvc.createBillingPortalSession(userId, origin);
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Affiliate program ───────────────────────────────────────────────────────
  // Public referral landing: sets attribution cookie + records click, then
  // redirects to the right onboarding surface.
  // Allow-list of deep-link destinations. Strict whitelist prevents the
  // `?to=` parameter from being weaponized as an open redirect or to bounce
  // users to malicious external URLs / app routes that bypass attribution.
  // Mirrors DEEP_LINK_PATHS in client/src/pages/affiliate.tsx LinksTab.
  const ALLOWED_DEEP_LINK_PATHS = new Set<string>([
    "/", "/pricing", "/programs", "/coaches", "/coach", "/about", "/affiliate-program",
  ]);
  app.get("/r/:code", async (req, res) => {
    try {
      const code = String(req.params.code || "").trim();
      // Whitelist code shape so the redirect can never be coerced into an
      // open-redirect (e.g. `//evil.com`) via path traversal or unicode.
      if (!code || !/^[A-Z0-9-]{3,32}$/.test(code)) return res.redirect("/");
      const aff = await import("./affiliate-service");
      const ipHash = req.ip ? crypto.createHash("sha256").update(req.ip).digest("hex").slice(0, 32) : undefined;
      // Optional sub-ID for per-campaign tracking (`?sid=spring2026`).
      // Validated centrally so /r/:code, the resolve path, and the cookie
      // restore all enforce the same shape.
      const subId = aff.sanitizeSubId(req.query.sid);
      // Optional deep-link destination (`?to=/pricing`). Validated against a
      // strict allow-list to prevent open-redirect abuse. Falls back to "/".
      const toRaw = String(req.query.to || "").trim();
      const destination = ALLOWED_DEEP_LINK_PATHS.has(toRaw) ? toRaw : "/";
      // Persist the NORMALIZED destination as landingPath so per-link click
      // rollups (LinksTab "Your Links" rows) match exactly. Storing the raw
      // /r/:code?... URL would never align with the displayed deep-link rows.
      const click = await aff.recordReferralClick({
        code,
        ipHash,
        userAgent: req.get("user-agent") || undefined,
        landingPath: destination,
        referer: req.get("referer") || undefined,
        subId,
      });
      const sessionId = (req as any).sessionID as string | undefined;
      if (sessionId && click.affiliate) {
        await aff.setPendingAttribution(sessionId, code);
      }
      // First-party 60-day attribution cookie. The Express session cookie
      // is too short-lived (~7d) to satisfy the 60-day spec window, so we
      // write a dedicated `volt_ref` cookie on this top-level navigation.
      // httpOnly + sameSite=lax keeps it out of XSS reach while still
      // letting it ride along on the OAuth round-trip / checkout.
      if (click.affiliate) {
        res.cookie("volt_ref", code, {
          maxAge: 60 * 24 * 60 * 60 * 1000, // 60 days
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
        });
        // Persist the sub-ID alongside the code so it survives the OAuth
        // round-trip into attribution. Same lifetime + flags as volt_ref.
        if (subId) {
          res.cookie("volt_ref_sid", subId, {
            maxAge: 60 * 24 * 60 * 60 * 1000,
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            path: "/",
          });
        } else {
          // No sid on this click — explicitly clear any stale volt_ref_sid
          // cookie from a prior campaign-tagged click so it can't bleed into
          // attribution for this fresh visit. Without this, a user who
          // first hit /r/CODE?sid=spring2026 and later /r/CODE would still
          // be attributed to the spring2026 campaign.
          res.clearCookie("volt_ref_sid", { path: "/" });
        }
      }
      // Build the destination URL: send the visitor to the requested
      // deep-link page (or `/`) with `?ref` (and `?sid` if present) so the
      // SPA can also surface them in the pricing-page input (defense in
      // depth) and restore the sub-ID if the cookie is blocked.
      const qs = new URLSearchParams();
      qs.set("ref", code);
      if (subId) qs.set("sid", subId);
      const target = `${destination}${destination.includes("?") ? "&" : "?"}${qs.toString()}`;
      res.redirect(target);
    } catch (e: any) {
      res.redirect("/");
    }
  });

  // Public feature-flag probe — used by the SPA to gate the
  // /affiliate-program marketing page and the /affiliate dashboard. Cached
  // briefly client-side; safe to leave unauthenticated since the value is
  // already inferable from the marketing surface anyway.
  app.get("/api/affiliate/feature-flag", async (_req, res) => {
    const aff = await import("./affiliate-service");
    res.json({ enabled: aff.isAffiliateProgramEnabled() });
  });

  // Affiliate dashboard data for the signed-in user.
  app.get("/api/affiliate/me", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      // Feature flag: when off, the dashboard is hidden behind a 404 just
      // like the rest of the marketing surface. Admins still see it via
      // the admin tools (which never gate on this flag).
      const userIdEarly = getUserId(req);
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userIdEarly)) {
        return res.status(404).json({ error: "Not found" });
      }
      const userId = userIdEarly;
      // Open enrollment: every signed-in user gets an affiliate row on
      // first dashboard visit. Paid users (athlete subscription or coach
      // billing in active/trialing) get the Platinum floor (vetted=true)
      // applied automatically by ensureAffiliateAndApplyPaidFloor. The
      // helper falls back to a code derived from userId when no display
      // name is supplied, so we don't need to fetch the user record here.
      const coach = await storage.getCoachProfile(userId).catch(() => null);
      await aff.ensureAffiliateAndApplyPaidFloor({
        userId,
        isCoach: !!coach,
      });
      const existing = await storage.getAffiliateByUserId(userId);
      if (!existing) {
        // Defensive — should never trip after the ensure call above.
        return res.status(500).json({ error: "Affiliate enrollment failed" });
      }
      const data = await aff.getAffiliateDashboard(userId);
      // Surface the tax-form status alongside the dashboard payload so the
      // UI can render the W-9/W-8BEN form section without a second round
      // trip. The full TIN never leaves the server — only last-4.
      const tax = aff.getAffiliateTaxStatus(existing);
      const isPaid = await aff.userIsPaid(userId);
      // The affiliate program is open to every signed-in user — subscribers,
      // free users, and affiliate-only accounts alike. The dashboard returns
      // their working share URL regardless of subscription status; isPaid
      // remains on the response so the UI can show a non-blocking upsell
      // strip and the existing paid-floor logic can pin paying users to the
      // Platinum tier.
      res.json({ ...data, tax, isPaid });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Public sign-up for affiliate-only accounts. Used by the apply form on
  // the public /affiliate-program page. Creates a user record (email +
  // password), tags the profile role as "affiliate" so the post-login
  // routing sends them straight to /affiliate, runs the standard affiliate
  // enrollment, and signs the session in. The optional `pitch` field is
  // accepted by the schema (so the form submits without a 400) but is
  // intentionally not persisted — auto-enrollment matches today's
  // behavior for app users and we don't currently expose a notes column
  // for ops review.
  app.post("/api/affiliate/signup", async (req: any, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled()) {
        return res.status(404).json({ error: "Not found" });
      }
      const Schema = z.object({
        name: z.string().trim().min(1, "Name is required").max(120),
        email: z.string().trim().toLowerCase().email("Enter a valid email"),
        password: z.string().min(8, "Password must be at least 8 characters"),
        pitch: z.string().trim().max(2000).optional().default(""),
      });
      const parsed = Schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.errors[0]?.message ?? "Invalid input" });
      }
      const { name, email, password } = parsed.data;
      const { authStorage, toPublicUser } = await import("./replit_integrations/auth/storage");
      const existing = await authStorage.getUserByEmail(email);
      if (existing) {
        // Generic message — we deliberately do not confirm whether an
        // account exists, to avoid handing attackers an enumeration oracle.
        // Legitimate users with an existing account can use the "Sign in"
        // affordance on the same form.
        return res.status(400).json({ error: "We couldn't create that account. Try a different email or sign in." });
      }
      const bcrypt = await import("bcryptjs");
      const passwordHash = await bcrypt.hash(password, 12);
      const [firstName, ...rest] = name.split(/\s+/);
      const lastName = rest.join(" ") || null;
      const newUser = await authStorage.upsertUser({
        email,
        firstName: firstName || null,
        lastName,
        passwordHash,
      });
      // Tag the profile as an affiliate-only account. This drives the
      // post-login redirect (→ /affiliate) and the trimmed app-shell nav
      // so they aren't shown fitness-only sections they'll never use.
      await storage.upsertUserProfile({
        userId: newUser.id,
        role: "affiliate",
      } as Parameters<typeof storage.upsertUserProfile>[0]);
      // Run the standard affiliate enrollment so they have a working code
      // and dashboard the moment they land on /affiliate.
      await aff.ensureAffiliateAndApplyPaidFloor({
        userId: newUser.id,
        displayName: name,
        isCoach: false,
      });
      // The optional `pitch` field is accepted by the schema (so the form
      // can submit it without a 400) but intentionally not persisted —
      // affiliate auto-enrolment matches today's behavior for app users,
      // and we don't currently expose a notes column for ops review.
      // Sign the session in so the next /api/affiliate/me request from the
      // dashboard is authenticated.
      req.login({ claims: { sub: newUser.id }, authMethod: "local" }, (err: any) => {
        if (err) {
          console.error("[affiliate/signup] login after register failed:", err);
          return res.status(500).json({ error: "Account created — please sign in to continue." });
        }
        res.json({ user: toPublicUser(newUser), redirect: "/affiliate" });
      });
    } catch (e: any) {
      // Log the underlying error server-side for debugging, but never
      // surface raw exception text to the client (DB errors can leak
      // schema/constraint details).
      console.error("[affiliate/signup] error:", e);
      res.status(500).json({ error: "We couldn't complete sign-up. Please try again." });
    }
  });

  // Explicit self-enroll endpoint. /api/affiliate/me already auto-enrolls
  // on first visit via ensureAffiliateAndApplyPaidFloor — this route
  // exists so the marketing surfaces ("Become an affiliate") can post and
  // get the same effect without loading the dashboard.
  app.post("/api/affiliate/enroll", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      const coach = await storage.getCoachProfile(userId).catch(() => null);
      const a = await aff.ensureAffiliateAndApplyPaidFloor({
        userId,
        isCoach: !!coach,
      });
      res.json({ affiliate: a });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Cross-table activity feed for the dashboard "Activity" tab.
  app.get("/api/affiliate/activity", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      const a = await storage.getAffiliateByUserId(userId);
      const sinceRaw = String(req.query.since || "").trim();
      const sinceParsed = sinceRaw ? new Date(sinceRaw) : undefined;
      const since = sinceParsed && !isNaN(sinceParsed.getTime()) ? sinceParsed : undefined;
      if (!a) return res.json({ entries: [], cursor: since ? since.toISOString() : null });
      const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));
      const r = await aff.getAffiliateActivityWithMeta(a.id, limit, since);
      // Service walks events ASC from `since` when polling so we never skip
      // older events on burst >cap. We always advance the cursor to the
      // NEWEST returned event (entries are re-sorted newest-first for the UI).
      // When empty, keep caller's cursor so events created mid-query aren't
      // skipped. `more` signals the client to poll again immediately to drain.
      let cursor: string | null = since ? since.toISOString() : null;
      if (r.entries.length > 0) {
        cursor = r.entries[0].ts;
      }
      res.json({ entries: r.entries, cursor, more: r.capped });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Daily-bucket time series powering the dashboard sparkline charts.
  app.get("/api/affiliate/timeseries", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      const a = await storage.getAffiliateByUserId(userId);
      if (!a) return res.json({ rows: [] });
      const days = Math.max(7, Math.min(180, Number(req.query.days) || 30));
      const rows = await aff.getAffiliateTimeseries(a.id, days);
      res.json({ rows, days });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Campaign rollup by sub-ID for the "Links & Campaigns" tab.
  app.get("/api/affiliate/campaigns", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      const a = await storage.getAffiliateByUserId(userId);
      if (!a) return res.json({ rows: [] });
      const rows = await aff.getAffiliateCampaigns(a.id);
      res.json({ rows });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Creatives manifest + brand kit. Banner SVGs are personalised
  // server-side with the requesting affiliate's code so the asset itself
  // carries attribution if the surrounding copy gets stripped on the way
  // to a social platform. Text creatives still use the {{shareUrl}}
  // placeholder which the UI swaps client-side.
  app.get("/api/affiliate/creatives", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      const a = await storage.getAffiliateByUserId(userId);
      // Empty code → unbranded preview (admin / not-yet-enrolled paths).
      const creatives = aff.buildAffiliateCreatives(a?.code ?? "");
      res.json({ creatives, brand: aff.VOLT_BRAND_KIT });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Filterable / paginated commission ledger + CSV export. Drives the
  // "Commissions" tab. CSV mode streams a downloadable file.
  app.get("/api/affiliate/commissions", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      const a = await storage.getAffiliateByUserId(userId);
      if (!a) return res.json({ rows: [], total: 0 });
      // Strict typed unions — listing the values once, then narrowing via
      // type predicates so the filter object satisfies CommissionFilter
      // without any `as any` escape hatches.
      const STATUSES = ["pending", "paid", "clawed_back"] as const;
      const KINDS = ["recurring", "lifetime", "trial_bonus", "override", "adjustment"] as const;
      type CommissionStatus = typeof STATUSES[number];
      type CommissionKind = typeof KINDS[number];
      const isStatus = (s: string): s is CommissionStatus => (STATUSES as readonly string[]).includes(s);
      const isKind = (s: string): s is CommissionKind => (KINDS as readonly string[]).includes(s);
      const rawStatus = String(req.query.status || "").trim();
      const rawKind = String(req.query.kind || "").trim();
      const fromIso = String(req.query.from || "").trim();
      const toIso = String(req.query.to || "").trim();
      const filter = {
        status: isStatus(rawStatus) ? rawStatus : undefined,
        kind: isKind(rawKind) ? rawKind : undefined,
        from: fromIso ? new Date(fromIso) : undefined,
        to: toIso ? new Date(toIso) : undefined,
        limit: Math.max(1, Math.min(500, Number(req.query.limit) || 100)),
        offset: Math.max(0, Number(req.query.offset) || 0),
      };
      const { rows, total } = await aff.listAffiliateCommissions(a.id, filter);
      if (req.query.format === "csv") {
        res.setHeader("Content-Type", "text/csv");
        res.setHeader("Content-Disposition", `attachment; filename="affiliate-commissions-${new Date().toISOString().slice(0,10)}.csv"`);
        return res.send(aff.commissionsToCsv(rows));
      }
      res.json({ rows, total });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Submit / update tax info. Required before payouts can be released.
  app.post("/api/affiliate/tax", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateProgramEnabled() && !aff.isAffiliateAdmin(userId)) {
        return res.status(404).json({ error: "Not found" });
      }
      // Validate the request body with Zod so the form fields are
      // typed end-to-end without `any` escapes. The schema mirrors the
      // server-side TaxSubmission interface.
      const formSchema = z.object({
        formType: z.enum(["w9", "w8ben"]),
        legalName: z.string().min(1).max(200),
        address: z.string().min(1).max(500),
        country: z.string().min(2).max(2),
        classification: z.string().min(1).max(40),
        taxId: z.string().max(32).optional(),
        certified: z.literal(true, {
          errorMap: () => ({ message: "Certification is required" }),
        }),
      });
      const parsed = formSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid tax submission" });
      }
      const result = await aff.submitAffiliateTaxInfo(userId, parsed.data);
      if (!result.ok) return res.status(400).json({ error: result.reason });
      res.json({ ok: true, tax: aff.getAffiliateTaxStatus(result.affiliate) });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Resolve any pending attribution for the current session → first authed
  // request after the OAuth round trip. Idempotent.
  app.post("/api/affiliate/resolve", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const sessionId = (req as any).sessionID as string | null;
      const aff = await import("./affiliate-service");
      // Priority: explicit body code (user typed) > 60-day cookie >
      // pending session attribution. Cookie wins over the short-lived
      // session because it survives the OAuth round-trip and matches the
      // 60-day spec window. Cookie shape is regex-validated so a tampered
      // value can't slip past attributeUserToCode.
      const bodyCode = (req.body?.code as string | undefined)?.trim();
      const bodySid = aff.sanitizeSubId(req.body?.sid);
      // Parse the volt_ref / volt_ref_sid cookies inline — we don't carry
      // cookie-parser in the middleware stack, but the header is trivial
      // to walk. decodeURIComponent throws on malformed input (e.g. a lone
      // `%` from a tampered cookie), which would otherwise 500 this whole
      // attribution-resolution call. Catch per-cookie and treat unparseable
      // values as missing so we degrade gracefully.
      const safeDecode = (raw: string | undefined): string => {
        if (!raw) return "";
        try { return decodeURIComponent(raw); } catch { return ""; }
      };
      const rawCookie = req.headers.cookie || "";
      const parts = rawCookie.split(/;\s*/);
      const codeMatch = parts.find(p => p.startsWith("volt_ref="));
      const sidMatch = parts.find(p => p.startsWith("volt_ref_sid="));
      const cookieCode = safeDecode(codeMatch?.slice("volt_ref=".length)).toUpperCase();
      const cookieSid = safeDecode(sidMatch?.slice("volt_ref_sid=".length));
      const safeCookie = /^[A-Z0-9-]{3,32}$/.test(cookieCode) ? cookieCode : "";
      const safeCookieSid = aff.sanitizeSubId(cookieSid);
      const code = bodyCode || safeCookie;
      const subId = bodySid ?? safeCookieSid;
      if (code) await aff.attributeUserToCode({ userId, code, subId });
      await aff.resolvePendingAttribution({ userId, sessionId, subId });
      // Once attribution is locked into attributed_signups, the cookies'
      // job is done — clear them so they can't accidentally re-attribute
      // on a different account on the same browser.
      if (safeCookie) res.clearCookie("volt_ref", { path: "/" });
      if (safeCookieSid) res.clearCookie("volt_ref_sid", { path: "/" });
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Begin Stripe Connect Express onboarding.
  app.post("/api/affiliate/connect", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      const a = await storage.getAffiliateByUserId(userId);
      if (!a) return res.status(400).json({ error: "Affiliate row not initialized" });
      const user = await authStorage.getUser(userId);
      // Optional landing-page application fields. Persisted as a lead row so
      // the team has the applicant's name + pitch alongside the Stripe
      // onboarding flow. Errors here never block onboarding.
      const body = (req.body ?? {}) as { name?: unknown; email?: unknown; pitch?: unknown };
      const application = {
        name: typeof body.name === "string" ? body.name.trim().slice(0, 200) : "",
        email: typeof body.email === "string" ? body.email.trim().slice(0, 320) : (user?.email ?? ""),
        pitch: typeof body.pitch === "string" ? body.pitch.trim().slice(0, 2000) : "",
      };
      if (application.email && (application.name || application.pitch)) {
        try {
          await storage.createLead({
            email: application.email,
            source: "affiliate",
            meta: { name: application.name, pitch: application.pitch, userId },
          });
        } catch (e) {
          console.warn("affiliate connect: failed to capture application lead", e);
        }
      }
      const origin = `${req.protocol}://${req.get("host")}`;
      const link = await aff.createConnectOnboardingLink({
        userId, affiliateId: a.id, email: user?.email || application.email || null, origin,
      });
      if (!link.url) return res.status(503).json({ error: link.message || "Stripe Connect unavailable" });
      res.json({ url: link.url });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Stripe Connect callback — sync the latest payouts_enabled flag.
  app.post("/api/affiliate/connect/sync", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const aff = await import("./affiliate-service");
      const a = await storage.getAffiliateByUserId(userId);
      if (!a) return res.status(404).json({ error: "Not found" });
      await aff.syncConnectStatus(a.id);
      const fresh = await storage.getAffiliateByUserId(userId);
      res.json({ affiliate: fresh });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin-only: list all affiliates + manual payout trigger. Each row
  // includes a `tax` summary (cleared / form / last4) so admins can see
  // at a glance which affiliates are payout-blocked on tax compliance.
  app.get("/api/affiliate/admin/list", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateAdmin(getUserId(req))) return res.status(403).json({ error: "Forbidden" });
      const list = await storage.listAffiliates({ limit: 500 });
      const enriched = list.map(a => ({ ...a, tax: aff.getAffiliateTaxStatus(a) }));
      res.json({ affiliates: enriched });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin-only: Top-10 affiliates by trailing-30d MRR + acquisition funnel
  // (clicks → signups → paid → commission $). Drives the launch panels.
  app.get("/api/affiliate/admin/insights", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateAdmin(getUserId(req))) return res.status(403).json({ error: "Forbidden" });
      const windowDays = Math.max(1, Math.min(365, Number(req.query.windowDays) || 30));
      const insights = await aff.getAdminInsights(windowDays);
      res.json(insights);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/affiliate/admin/run-payouts", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateAdmin(getUserId(req))) return res.status(403).json({ error: "Forbidden" });
      const result = await aff.runMonthlyPayouts();
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin: disable / re-enable an affiliate.
  app.post("/api/affiliate/admin/:id/status", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateAdmin(getUserId(req))) return res.status(403).json({ error: "Forbidden" });
      const id = Number(String(req.params.id));
      const status = req.body?.status === "disabled" ? "disabled" : "active";
      const updated = await aff.setAffiliateStatus(id, status);
      if (!updated) return res.status(404).json({ error: "Not found" });
      res.json({ affiliate: updated });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin: write a manual commission adjustment (positive bonus or negative
  // correction). Body: { amountCents, note, status? }.
  app.post("/api/affiliate/admin/:id/adjust", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateAdmin(getUserId(req))) return res.status(403).json({ error: "Forbidden" });
      const affiliateId = Number(String(req.params.id));
      const amountCents = Number(req.body?.amountCents);
      const note = String(req.body?.note || "").trim();
      const status = req.body?.status === "paid" ? "paid" : "pending";
      if (!Number.isFinite(amountCents) || !note) {
        return res.status(400).json({ error: "amountCents and note required" });
      }
      const row = await aff.recordManualAdjustment({ affiliateId, amountCents, note, status });
      res.json({ event: row });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Admin: payout export — returns CSV by default, JSON with ?format=json.
  app.get("/api/affiliate/admin/payouts/export", isAuthenticated, async (req, res) => {
    try {
      const aff = await import("./affiliate-service");
      if (!aff.isAffiliateAdmin(getUserId(req))) return res.status(403).json({ error: "Forbidden" });
      const rows = await aff.exportPayoutReport();
      if (req.query.format === "json") return res.json({ rows });
      const header = "payout_id,affiliate_code,user_id,amount_cents,status,period_start,period_end,paid_at,stripe_transfer_id\n";
      const csv = rows.map(r => [
        r.payoutId, r.affiliateCode, r.userId, r.amountCents, r.status,
        r.periodStart, r.periodEnd, r.paidAt || "", r.stripeTransferId || "",
      ].map(v => String(v).replace(/[",\n]/g, " ")).join(",")).join("\n");
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="affiliate-payouts-${new Date().toISOString().slice(0,10)}.csv"`);
      res.send(header + csv);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Validate an affiliate code at checkout time. Used by the pricing page to
  // show a green check + 20%-off-3-months hint when the code is recognized,
  // and to attribute the user *before* they're sent to Stripe.
  app.post("/api/affiliate/validate", isAuthenticated, async (req, res) => {
    try {
      const code = String(req.body?.code || "").trim();
      if (!/^[A-Z0-9-]{3,32}$/.test(code)) return res.json({ valid: false });
      const a = await storage.getAffiliateByCode(code);
      if (!a || a.status !== "active") return res.json({ valid: false });
      const userId = getUserId(req);
      if (a.userId === userId) return res.json({ valid: false, error: "Cannot use your own code" });
      const aff = await import("./affiliate-service");
      await aff.attributeUserToCode({ userId, code });
      res.json({ valid: true, code: a.code, discountPct: 20, discountMonths: 3 });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Task #419 — Commitment Contract Staking ────────────────────────────
  app.get("/api/commitment-contract/charities", async (_req, res) => {
    const { COMMITMENT_CHARITIES } = await import("@shared/commitment-charities");
    res.json({ charities: COMMITMENT_CHARITIES });
  });

  // Active contract for the signed-in athlete + live adherence snapshot.
  // Returns { contract: null } when nothing is in flight so the wizard can
  // render without a loading→empty flicker.
  app.get("/api/commitment-contract", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const contract = await storage.getActiveCommitmentContract(userId);
      if (!contract) return res.json({ contract: null });
      const svc = await import("./commitment-contract-service");
      const adherence = contract.status === "active"
        ? await svc.computeContractAdherence(contract)
        : null;
      res.json({ contract, adherence });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Settled-history for the signed-in athlete (excludes the in-flight one
  // so the dashboard and history list don't double-count it).
  app.get("/api/commitment-contract/history", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const all = await storage.getCommitmentContractsForUser(userId);
      const history = all.filter(c => ["succeeded", "failed", "cancelled"].includes(c.status));
      res.json({ contracts: history });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/commitment-contract", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const stripeSvc = await import("./stripe-service");
      const { isCommitmentCharityKey } = await import("@shared/commitment-charities");

      // Reject a second active contract up front — the partial unique
      // index would also catch this, but a 400 is a much friendlier
      // failure than a 500 from the unique-violation.
      const existing = await storage.getActiveCommitmentContract(userId);
      if (existing) return res.status(400).json({ message: "You already have an active commitment contract." });

      const body = req.body || {};
      const blockWeeks = Math.max(1, Math.min(52, parseInt(body.blockWeeks, 10) || 12));
      const targetPct = Math.max(50, Math.min(100, parseInt(body.targetPct, 10) || 90));
      const stakeCents = parseInt(body.stakeCents, 10);
      if (!Number.isFinite(stakeCents) || stakeCents < 1000 || stakeCents > 500000) {
        return res.status(400).json({ message: "Stake must be between $10 and $5,000." });
      }
      const forfeitDestination = body.forfeitDestination === "coach" ? "coach" : "charity";
      let charityKey: string | null = null;
      if (forfeitDestination === "charity") {
        if (!isCommitmentCharityKey(body.charityKey)) {
          return res.status(400).json({ message: "Pick a charity from the provided list." });
        }
        charityKey = body.charityKey;
      }

      let coachUserId: string | null = null;
      if (forfeitDestination === "coach") {
        const link = await storage.getClientCoach(userId);
        if (!link) return res.status(400).json({ message: "You don't have a coach linked — pick a charity instead." });
        coachUserId = link.coachUserId;
      }

      const start = new Date();
      const end = new Date(start.getTime() + blockWeeks * 7 * 24 * 60 * 60 * 1000);
      const startDate = start.toISOString().slice(0, 10);
      const endDate = end.toISOString().slice(0, 10);

      const contract = await storage.createCommitmentContract({
        userId,
        coachUserId,
        startDate,
        endDate,
        blockWeeks,
        targetPct,
        stakeCents,
        forfeitDestination,
        charityKey,
      });

      const origin = `${req.protocol}://${req.get("host")}`;
      const result = await stripeSvc.createCommitmentContractCheckout({
        userId,
        contractId: contract.id,
        stakeCents,
        blockWeeks,
        targetPct,
        origin,
      });
      // If checkout creation fails we roll back the contract row so the
      // user isn't stuck with a phantom pending_payment that blocks the
      // partial unique index.
      if (!result.configured || !result.url) {
        await storage.updateCommitmentContract(contract.id, { status: "cancelled" });
        return res.status(400).json({ message: result.message || "Stripe checkout could not be created." });
      }
      res.json({ url: result.url, contractId: contract.id });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Cancel a not-yet-paid contract. Active (paid) contracts cannot be
  // cancelled — the whole point is loss aversion, so allowing a free
  // bail-out post-payment would defeat the feature.
  //
  // RACE GUARD: between Stripe charge and our webhook landing the local
  // status sits at `pending_payment`. A naive cancel here would flip the
  // row to `cancelled` AND the late webhook can't reactivate it (the
  // webhook only updates rows still at `pending_payment`), leaving the
  // athlete charged with no contract to settle/refund. Before flipping
  // we fetch the Stripe session: if `payment_status=paid` we promote
  // the contract to `active` and refuse the cancel. Stripe is the
  // source of truth for "did money move".
  app.post("/api/commitment-contract/cancel", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const contract = await storage.getActiveCommitmentContract(userId);
      if (!contract) return res.status(404).json({ message: "No active contract." });
      if (contract.status !== "pending_payment") {
        return res.status(400).json({ message: "Active contracts can't be cancelled — they settle on their end date." });
      }
      const stripeSvc = await import("./stripe-service");
      // Verify with Stripe before cancelling, to plug the webhook-delay
      // race window. If Stripe isn't configured (dev path with no key),
      // retrieveCheckoutSession returns null and we proceed to cancel
      // since no real charge could have occurred.
      if (contract.stripeCheckoutSessionId) {
        try {
          const session = await stripeSvc.retrieveCheckoutSession(contract.stripeCheckoutSessionId);
          if (session && session.payment_status === "paid") {
            // Athlete paid, webhook just hasn't landed yet. Promote
            // via the conditional helper (WHERE status='pending_payment')
            // so a concurrent webhook can't double-write, then refuse
            // the cancel.
            const pi = session.payment_intent;
            const paymentIntentId = !pi ? null : typeof pi === "string" ? pi : pi.id;
            await storage.transitionCommitmentContractStatus(contract.id, "pending_payment", {
              status: "active",
              stripePaymentIntentId: paymentIntentId,
            });
            return res.status(400).json({ message: "Your payment already went through — the contract is now active and can't be cancelled." });
          }
        } catch (e: any) {
          // If Stripe call fails, refuse cancel rather than risk the
          // race. User can retry once Stripe is reachable.
          return res.status(503).json({ message: "Couldn't verify payment status with Stripe. Try again in a moment." });
        }
      }
      await stripeSvc.expireCommitmentCheckout(contract.stripeCheckoutSessionId);
      // Conditional flip: only cancel if still pending_payment. If a
      // racing webhook just activated the contract we leave it active.
      const cancelled = await storage.transitionCommitmentContractStatus(contract.id, "pending_payment", {
        status: "cancelled",
      });
      if (!cancelled) {
        return res.status(400).json({ message: "Your payment already activated the contract — cancel no longer applies." });
      }
      res.json({ ok: true });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Post-checkout reconciliation. The athlete is redirected back from
  // Stripe with ?session_id=... while our webhook may still be in flight
  // (or, in rare cases, never lands). This endpoint verifies the
  // session with Stripe and promotes the contract to `active` if the
  // payment_status is paid. Idempotent: only flips pending_payment →
  // active, so a webhook racing this endpoint can't double-process.
  app.post("/api/commitment-contract/reconcile", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const sessionId = String(req.body?.sessionId || req.query?.sessionId || "");
      if (!sessionId) return res.status(400).json({ message: "sessionId required" });
      const contract = await storage.getCommitmentContractByCheckoutSession(sessionId);
      if (!contract) return res.status(404).json({ message: "Contract not found for that checkout session." });
      if (contract.userId !== userId) return res.status(403).json({ message: "Not your contract." });
      if (contract.status !== "pending_payment") {
        return res.json({ status: contract.status, alreadyResolved: true });
      }
      const stripeSvc = await import("./stripe-service");
      const session = await stripeSvc.retrieveCheckoutSession(sessionId);
      if (!session) return res.json({ status: contract.status, alreadyResolved: false });
      if (session.payment_status === "paid") {
        const pi = session.payment_intent;
        const paymentIntentId = !pi ? null : typeof pi === "string" ? pi : pi.id;
        // Conditional transition so a racing webhook can't double-write.
        const updated = await storage.transitionCommitmentContractStatus(contract.id, "pending_payment", {
          status: "active",
          stripePaymentIntentId: paymentIntentId,
        });
        return res.json({ status: updated?.status ?? "active", alreadyResolved: !updated });
      }
      return res.json({ status: contract.status, paymentStatus: session.payment_status });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Coach view: every contract (active + settled) for athletes the coach
  // owns, with the live adherence snapshot for active rows. Coach-only.
  app.get("/api/coach/commitment-contracts", isAuthenticated, async (req, res) => {
    try {
      const coachUserId = getUserId(req);
      const profile = await storage.getCoachProfile(coachUserId);
      if (!profile) return res.status(403).json({ message: "Coach access required." });
      const contracts = await storage.getCommitmentContractsForCoach(coachUserId);
      const svc = await import("./commitment-contract-service");
      const enriched = await Promise.all(contracts.map(async (c) => {
        if (c.status !== "active") return { ...c, adherence: null };
        try {
          const adherence = await svc.computeContractAdherence(c);
          return { ...c, adherence };
        } catch {
          return { ...c, adherence: null };
        }
      }));
      // Forfeit summary: total cents routed to this coach across all
      // failed contracts. Surfaces in the coach billing / earnings UI.
      const forfeitsToCoachCents = contracts
        .filter(c => c.status === "failed" && c.forfeitDestination === "coach")
        .reduce((s, c) => s + c.stakeCents, 0);
      res.json({ contracts: enriched, forfeitsToCoachCents });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // Stripe webhook — uses the raw body captured by the global json verify hook
  // (server/index.ts) so signature verification works without re-registering
  // a route-level raw parser (which would lose the body to the global parser).
  app.post("/api/stripe/webhook", async (req, res) => {
    try {
      const sig = req.headers["stripe-signature"] as string;
      const raw = (req as any).rawBody as Buffer | undefined;
      if (!raw) return res.status(400).send("missing raw body");
      const event = await stripeSvc.verifyWebhookSignature(raw, sig);
      if (!event) return res.status(400).send("invalid signature or stripe not configured");
      await stripeSvc.applyStripeEvent(event);
      res.json({ received: true });
    } catch (e: any) {
      res.status(400).send(`Webhook error: ${e.message}`);
    }
  });
}

// Module-scope slot enforcement helper. Used by both registerRoutes and
// registerImportRoutes to gate any path that adds a coach-client relationship.
//
// New pricing model: invites are unlimited and inactive clients no longer
// count against the cap. We only hard-block coach-client adds for legacy
// (grandfathered) coaches still on starter/professional/elite/enterprise —
// they keep their original slot caps until they manually upgrade. New-tier
// coaches always pass this check; the active-client cap surfaces in the
// billing dashboard as informational pressure to upgrade.
async function checkCoachSlotAvailability(coachUserId: string): Promise<{ ok: boolean; message?: string; count?: number; limit?: number }> {
  const { LEGACY_COACH_TIERS, COACH_TIERS, COACH_ACTIVE_CLIENT_WINDOW_DAYS } = await import("@shared/schema");
  const profile = await storage.getCoachProfile(coachUserId);
  const isGrandfathered = !!profile?.grandfatheredPricing
    || !!LEGACY_COACH_TIERS[profile?.billingTier || ""];
  if (isGrandfathered) {
    // Legacy hard cap on total roster.
    const limit = await getCoachSlotLimit(coachUserId);
    const count = await storage.getCoachClientCount(coachUserId);
    if (count >= limit) {
      return { ok: false, count, limit, message: `Client slot limit reached (${count}/${limit}). Upgrade your plan to add more athletes.` };
    }
    return { ok: true, count, limit };
  }
  // New-tier coaches: invites are NEVER blocked. Two reasons:
  //   1. A newly-added client is inactive by definition (no workouts yet),
  //      so adding them cannot push activeCount over the cap.
  //   2. Monetization for over-cap usage is handled by **metered AI
  //      overage** (Stripe usage records billed at tier.overageCents per
  //      analysis once the pooled monthly cap is exhausted), not by seat
  //      blocking. A coach who exceeds the active cap simply pays for the
  //      additional AI usage their extra clients generate, while the
  //      dashboard surfaces upgrade pressure.
  // We still return current counts so the caller can render an
  // informational badge ("8/10 active in last 14d").
  const tierId = profile?.billingTier || "solo";
  const tier = COACH_TIERS.find(t => t.id === tierId) || COACH_TIERS[0];
  const extras = profile?.extraSeats ?? 0;
  const activeLimit = tier.activeClientCap + extras;
  const activeCount = await storage.getCoachActiveClientCount(coachUserId, COACH_ACTIVE_CLIENT_WINDOW_DAYS);
  return { ok: true, count: activeCount, limit: activeLimit };
}

// Resolve a coach's effective client slot limit. For grandfathered coaches
// this is the legacy tier cap (or custom override). For new-tier coaches we
// return the active-client cap as a soft target — the value still appears in
// dashboards and is what `tryAddCoachClientAtomic` uses, but the gate above
// short-circuits to ok=true so adds never actually fail on new tiers.
async function getCoachSlotLimit(coachUserId: string): Promise<number> {
  const { COACH_TIERS, LEGACY_COACH_TIERS } = await import("@shared/schema");
  const profile = await storage.getCoachProfile(coachUserId);
  const tierId = profile?.billingTier || "solo";
  const legacy = LEGACY_COACH_TIERS[tierId];
  if (legacy) return profile?.clientSlotLimit ?? legacy.clientSlots;
  const newTier = COACH_TIERS.find(t => t.id === tierId) || COACH_TIERS[0];
  const extras = profile?.extraSeats ?? 0;
  return (profile?.clientSlotLimit ?? newTier.activeClientCap) + extras;
}

// Atomically reserve a slot and insert the coach-client relationship inside a
// single transaction guarded by a per-coach advisory lock. This prevents two
// concurrent invite/accept/join requests for the same coach from racing past
// the cap. Returns a result whose shape mirrors the existing 402 SLOT_LIMIT
// response so callers can preserve the established UI contract.
async function enforceAndAddCoachClient(
  coachUserId: string,
  clientUserId: string,
): Promise<
  | { ok: true; alreadyJoined: boolean; count: number }
  | { ok: false; message: string; count: number; limit: number }
> {
  // Two-tier enforcement:
  //   • Grandfathered (legacy) coaches keep the hard total-roster cap so
  //     existing customers don't lose features mid-cycle. The atomic insert
  //     enforces this via `limit` below and rejects when over.
  //   • New-tier coaches: invites are unblocked. The active-client cap is
  //     monetized via metered AI overage (see checkCoachSlotAvailability
  //     comment for the rationale) — newly added clients are inactive by
  //     definition and contribute zero seat pressure until they log work.
  const { LEGACY_COACH_TIERS } = await import("@shared/schema");
  const profile = await storage.getCoachProfile(coachUserId);
  const isGrandfathered = !!profile?.grandfatheredPricing
    || !!LEGACY_COACH_TIERS[profile?.billingTier || ""];
  const limit = isGrandfathered
    ? await getCoachSlotLimit(coachUserId)
    : Number.MAX_SAFE_INTEGER;
  const result = await storage.tryAddCoachClientAtomic(coachUserId, clientUserId, limit);
  if (!result.ok) {
    return {
      ok: false,
      count: result.count,
      limit: result.limit,
      message: `Client slot limit reached (${result.count}/${result.limit}). Upgrade your plan to add more athletes.`,
    };
  }
  return { ok: true, alreadyJoined: result.alreadyJoined, count: result.count };
}
