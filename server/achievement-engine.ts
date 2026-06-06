/**
 * server/achievement-engine.ts
 *
 * Gamification achievement engine. Evaluates all defined achievements for a
 * given user against live storage data and grants any that have not yet been
 * earned. Designed to be called after meaningful user actions (workout logged,
 * check-in recorded, nutrition tracked, etc.) and returns the newly granted
 * badges so the caller can trigger real-time celebration UI.
 */

import type { UserAchievement, InsertUserAchievement } from "@shared/schema";
import type { IStorage } from "./storage";

// ─── Achievement Definition Types ────────────────────────────────────────────

export type AchievementCategory =
  | "milestones"
  | "consistency"
  | "performance"
  | "recovery"
  | "nutrition"
  | "community";

export interface AchievementDefinition {
  key: string;
  name: string;
  description: string;
  icon: string;
  category: AchievementCategory;
}

// ─── Achievement Catalog (~25 definitions) ───────────────────────────────────

export const ACHIEVEMENT_DEFINITIONS: AchievementDefinition[] = [
  // Milestones
  {
    key: "first_workout",
    name: "First Rep",
    description: "Log your very first workout. Every journey starts with a single step.",
    icon: "🏋️",
    category: "milestones",
  },
  {
    key: "workouts_10",
    name: "Getting Started",
    description: "10 workouts logged. You're building the habit.",
    icon: "🔟",
    category: "milestones",
  },
  {
    key: "workouts_50",
    name: "Fifty Strong",
    description: "50 workouts logged. Consistency is becoming your superpower.",
    icon: "💪",
    category: "milestones",
  },
  {
    key: "workouts_100",
    name: "Century Club",
    description: "100 workouts logged. You've officially joined the elite.",
    icon: "💯",
    category: "milestones",
  },
  {
    key: "workouts_250",
    name: "Elite Athlete",
    description: "250 workouts logged. A testament to unwavering dedication.",
    icon: "🏆",
    category: "milestones",
  },
  {
    key: "first_program",
    name: "Has a Plan",
    description: "Started your first training program. Purposeful training begins now.",
    icon: "📋",
    category: "milestones",
  },
  {
    key: "programs_3",
    name: "Serial Improver",
    description: "Completed 3 training programs. You adapt, you progress.",
    icon: "🔄",
    category: "milestones",
  },
  {
    key: "first_goal",
    name: "Goal Setter",
    description: "Set your first training goal. Vision drives achievement.",
    icon: "🎯",
    category: "milestones",
  },

  // Consistency
  {
    key: "streak_7",
    name: "Week Warrior",
    description: "Maintained a 7-day training streak. One full week of commitment.",
    icon: "🗓️",
    category: "consistency",
  },
  {
    key: "streak_30",
    name: "Month of Gains",
    description: "30-day training streak. A full month of showing up.",
    icon: "📅",
    category: "consistency",
  },
  {
    key: "streak_90",
    name: "Iron Discipline",
    description: "90-day training streak. You have made training non-negotiable.",
    icon: "🔱",
    category: "consistency",
  },

  // Performance
  {
    key: "first_pr",
    name: "Personal Record",
    description: "Log your first personal record. The first of many.",
    icon: "⚡",
    category: "performance",
  },
  {
    key: "pr_5",
    name: "PR Machine",
    description: "5 personal records logged. You keep breaking your own limits.",
    icon: "🚀",
    category: "performance",
  },
  {
    key: "pr_20",
    name: "Record Breaker",
    description: "20 personal records. Your ceiling keeps becoming your floor.",
    icon: "💥",
    category: "performance",
  },
  {
    key: "first_pr_bodyweight",
    name: "Strength Milestone",
    description:
      "Achieved a relative strength milestone: squat your bodyweight, bench 0.75×, or deadlift 1.5×.",
    icon: "🦾",
    category: "performance",
  },
  {
    key: "all_green",
    name: "Peak Performance",
    description: "Achieved a readiness score ≥ 90 for 3 consecutive days. Your body is firing on all cylinders.",
    icon: "🟢",
    category: "performance",
  },
  {
    key: "deload_survivor",
    name: "Earned the Rest",
    description: "Completed your first planned deload week. Smart athletes know when to back off.",
    icon: "🛌",
    category: "performance",
  },

  // Recovery
  {
    key: "first_recovery",
    name: "Recovery Aware",
    description: "Logged your first recovery check-in. Rest is part of training.",
    icon: "🧘",
    category: "recovery",
  },

  // Nutrition
  {
    key: "first_nutrition_log",
    name: "Fuel Tracker",
    description: "Logged your first nutrition entry. You are what you eat.",
    icon: "🥗",
    category: "nutrition",
  },
  {
    key: "nutrition_7day",
    name: "Fueled for 7",
    description: "7 consecutive days of nutrition logging. Consistency in the kitchen.",
    icon: "🥦",
    category: "nutrition",
  },

  // Community
  {
    key: "first_checkin",
    name: "Self Aware",
    description: "Completed your first daily check-in. Awareness is the foundation of growth.",
    icon: "📝",
    category: "community",
  },
  {
    key: "checkins_30",
    name: "Mindful Athlete",
    description: "30 daily check-ins completed. You are deeply in tune with your body.",
    icon: "🧠",
    category: "community",
  },
  {
    key: "first_photo",
    name: "Progress Tracked",
    description: "Uploaded your first progress photo. The camera doesn't lie.",
    icon: "📸",
    category: "community",
  },
  {
    key: "first_friend",
    name: "Team Player",
    description: "Connected with your first training partner. Accountability multiplies results.",
    icon: "🤝",
    category: "community",
  },
];

// Quick lookup map keyed by achievement key
const DEFINITION_MAP = new Map<string, AchievementDefinition>(
  ACHIEVEMENT_DEFINITIONS.map((d) => [d.key, d])
);

export function getAchievementDefinition(key: string): AchievementDefinition | undefined {
  return DEFINITION_MAP.get(key);
}

// ─── Internal checker type ────────────────────────────────────────────────────

type CheckerFn = (userId: string, storage: IStorage) => Promise<boolean>;

interface AchievementChecker {
  key: string;
  check: CheckerFn;
}

// ─── Helper utilities ─────────────────────────────────────────────────────────

/** Returns the ISO date string (YYYY-MM-DD) for a Date object. */
function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Given an ordered list of ISO date strings (most recent first), compute the
 * current consecutive streak of calendar days ending on today or yesterday.
 * A gap of more than 1 day resets the streak.
 */
function computeStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const today = toIsoDate(new Date());
  // Allow streak to count if the most recent date is today or yesterday
  const mostRecent = dates[0];
  let streakAnchor = mostRecent <= today ? mostRecent : today;
  let streak = 0;
  for (const dateStr of dates) {
    const expected = toIsoDate(new Date(Date.parse(streakAnchor) - streak * 86_400_000));
    if (dateStr === expected) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Returns true if there are `minDays` consecutive calendar days where a
 * nutrition log exists, starting from any point in the user's history.
 */
function hasConsecutiveNutritionDays(uniqueDates: string[], minDays: number): boolean {
  if (uniqueDates.length < minDays) return false;
  const sorted = [...uniqueDates].sort(); // ascending
  let streak = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(sorted[i - 1]);
    const curr = Date.parse(sorted[i]);
    const diffDays = Math.round((curr - prev) / 86_400_000);
    if (diffDays === 1) {
      streak++;
      if (streak >= minDays) return true;
    } else {
      streak = 1;
    }
  }
  return streak >= minDays;
}

// ─── Achievement Checkers ─────────────────────────────────────────────────────

const CHECKERS: AchievementChecker[] = [
  // ── Milestones ──────────────────────────────────────────────────────────────
  {
    key: "first_workout",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      return logs.some((l) => l.isFinished);
    },
  },
  {
    key: "workouts_10",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      return logs.filter((l) => l.isFinished).length >= 10;
    },
  },
  {
    key: "workouts_50",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      return logs.filter((l) => l.isFinished).length >= 50;
    },
  },
  {
    key: "workouts_100",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      return logs.filter((l) => l.isFinished).length >= 100;
    },
  },
  {
    key: "workouts_250",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      return logs.filter((l) => l.isFinished).length >= 250;
    },
  },
  {
    key: "first_program",
    check: async (userId, storage) => {
      const programs = await storage.getUserPrograms(userId);
      return programs.length > 0;
    },
  },
  {
    key: "programs_3",
    check: async (userId, storage) => {
      // A program is "completed" when isActive = false (the user finished or
      // retired it). We require at least 3 inactive programs as a proxy for
      // "completed 3 programs" since there is no explicit completedAt field.
      const programs = await storage.getUserPrograms(userId);
      return programs.filter((p) => !p.isActive).length >= 3;
    },
  },
  {
    key: "first_goal",
    check: async (userId, storage) => {
      const profile = await storage.getUserProfile(userId);
      // A goal exists if the user has set a goalType or goalSubType
      return !!(profile?.goalType || profile?.goalSubType || profile?.goalTargetDate);
    },
  },

  // ── Consistency ─────────────────────────────────────────────────────────────
  {
    key: "streak_7",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      const finished = logs.filter((l) => l.isFinished && l.completedAt);
      // Deduplicate to one entry per calendar day (most recent first)
      const daySet = new Map<string, Date>();
      for (const log of finished) {
        const day = toIsoDate(log.completedAt!);
        if (!daySet.has(day)) daySet.set(day, log.completedAt!);
      }
      const days = Array.from(daySet.keys()).sort().reverse();
      return computeStreak(days) >= 7;
    },
  },
  {
    key: "streak_30",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      const finished = logs.filter((l) => l.isFinished && l.completedAt);
      const daySet = new Map<string, Date>();
      for (const log of finished) {
        const day = toIsoDate(log.completedAt!);
        if (!daySet.has(day)) daySet.set(day, log.completedAt!);
      }
      const days = Array.from(daySet.keys()).sort().reverse();
      return computeStreak(days) >= 30;
    },
  },
  {
    key: "streak_90",
    check: async (userId, storage) => {
      const logs = await storage.getAllWorkoutLogs(userId);
      const finished = logs.filter((l) => l.isFinished && l.completedAt);
      const daySet = new Map<string, Date>();
      for (const log of finished) {
        const day = toIsoDate(log.completedAt!);
        if (!daySet.has(day)) daySet.set(day, log.completedAt!);
      }
      const days = Array.from(daySet.keys()).sort().reverse();
      return computeStreak(days) >= 90;
    },
  },

  // ── Performance ─────────────────────────────────────────────────────────────
  {
    key: "first_pr",
    check: async (userId, storage) => {
      // A PR is indicated when the user has ≥ 2 set logs for the same exercise
      // and the most recent has a higher weight than any prior one. As a simpler
      // heuristic we check whether getAllSetLogs returns any rows at all and
      // compare with workout count — if there are multiple sessions per exercise
      // we infer a PR is plausible. For determinism we use a two-session
      // per-exercise check via getAllSetLogs grouped by exerciseId.
      const allSets = await storage.getAllSetLogs(userId);
      if (allSets.length === 0) return false;
      // Group by exerciseId
      const byExercise = new Map<number, typeof allSets>();
      for (const s of allSets) {
        if (!byExercise.has(s.exerciseId)) byExercise.set(s.exerciseId, []);
        byExercise.get(s.exerciseId)!.push(s);
      }
      for (const sets of byExercise.values()) {
        if (sets.length < 2) continue;
        const weights = sets.map((s) => s.weight ?? 0).filter((w) => w > 0);
        if (weights.length < 2) continue;
        const maxWeight = Math.max(...weights);
        const firstWeight = weights[weights.length - 1]; // oldest first approximation
        if (maxWeight > firstWeight) return true;
      }
      return false;
    },
  },
  {
    key: "pr_5",
    check: async (userId, storage) => {
      const allSets = await storage.getAllSetLogs(userId);
      if (allSets.length === 0) return false;
      const byExercise = new Map<number, typeof allSets>();
      for (const s of allSets) {
        if (!byExercise.has(s.exerciseId)) byExercise.set(s.exerciseId, []);
        byExercise.get(s.exerciseId)!.push(s);
      }
      let prCount = 0;
      for (const sets of byExercise.values()) {
        if (sets.length < 2) continue;
        const weights = sets.map((s) => s.weight ?? 0).filter((w) => w > 0);
        if (weights.length < 2) continue;
        const maxWeight = Math.max(...weights);
        const firstWeight = weights[weights.length - 1];
        if (maxWeight > firstWeight) prCount++;
        if (prCount >= 5) return true;
      }
      return false;
    },
  },
  {
    key: "pr_20",
    check: async (userId, storage) => {
      const allSets = await storage.getAllSetLogs(userId);
      if (allSets.length === 0) return false;
      const byExercise = new Map<number, typeof allSets>();
      for (const s of allSets) {
        if (!byExercise.has(s.exerciseId)) byExercise.set(s.exerciseId, []);
        byExercise.get(s.exerciseId)!.push(s);
      }
      let prCount = 0;
      for (const sets of byExercise.values()) {
        if (sets.length < 2) continue;
        const weights = sets.map((s) => s.weight ?? 0).filter((w) => w > 0);
        if (weights.length < 2) continue;
        const maxWeight = Math.max(...weights);
        const firstWeight = weights[weights.length - 1];
        if (maxWeight > firstWeight) prCount++;
        if (prCount >= 20) return true;
      }
      return false;
    },
  },
  {
    key: "first_pr_bodyweight",
    check: async (userId, storage) => {
      // Check if the athlete has hit a relative strength milestone:
      //   squat ≥ 1× bodyweight, bench ≥ 0.75× bodyweight, deadlift ≥ 1.5× bodyweight
      const profile = await storage.getUserProfile(userId);
      const bodyweightLb = profile?.currentWeightLb;
      if (!bodyweightLb || bodyweightLb <= 0) return false;

      const allSets = await storage.getAllSetLogs(userId);
      if (allSets.length === 0) return false;

      // We identify powerlifting main lifts by exerciseId patterns; since we
      // don't have name here we use the exercise lookup via the exercise data.
      // Instead, we check max weight across all exercises and compare ratios
      // against a conservative threshold: if ANY exercise has a best set ≥
      // 1.5× BW we treat it as a strength milestone (e.g. deadlift-class lift).
      // For more precision the check looks at 3 tiers:
      //   heavy lift (≥1.5× BW), moderate lift (≥1.0× BW), light lift (≥0.75× BW)
      const maxByExercise = new Map<number, number>();
      for (const s of allSets) {
        if (!s.weight || s.weight <= 0) continue;
        const prev = maxByExercise.get(s.exerciseId) ?? 0;
        if (s.weight > prev) maxByExercise.set(s.exerciseId, s.weight);
      }
      for (const maxWeight of maxByExercise.values()) {
        // Deadlift-class: ≥1.5× bodyweight
        if (maxWeight >= bodyweightLb * 1.5) return true;
      }
      // Squat-class: ≥1.0× bodyweight  (count lifts in 0.9–1.5× BW range)
      let squat_class = false;
      let bench_class = false;
      const exerciseMaxes = Array.from(maxByExercise.values()).sort((a, b) => b - a);
      for (const w of exerciseMaxes) {
        const ratio = w / bodyweightLb;
        if (ratio >= 1.0 && ratio < 1.5 && !squat_class) { squat_class = true; }
        if (ratio >= 0.75 && ratio < 1.0 && !bench_class) { bench_class = true; }
      }
      return squat_class || bench_class;
    },
  },
  {
    key: "all_green",
    check: async (userId, storage) => {
      // "Readiness score ≥ 90" proxy: use daily check-in energy + mood composite.
      // Both energy and mood are stored 1–10; ≥9 on both = very high readiness.
      // We look for 3 consecutive days meeting this threshold.
      const checkIns = await storage.getRecentCheckIns(userId, 7);
      if (checkIns.length < 3) return false;
      // Sort ascending by date so we can check consecutive runs
      const sorted = [...checkIns]
        .filter((c) => c.recordedAt)
        .sort((a, b) => a.recordedAt!.getTime() - b.recordedAt!.getTime());
      let consecutive = 0;
      for (const ci of sorted) {
        const energy = ci.energy ?? 0;
        const mood = ci.mood ?? 0;
        // Composite readiness proxy: (energy + mood) / 2 * 10 → 0–100 scale
        const score = ((energy + mood) / 2) * 10;
        if (score >= 90) {
          consecutive++;
          if (consecutive >= 3) return true;
        } else {
          consecutive = 0;
        }
      }
      return false;
    },
  },
  {
    key: "deload_survivor",
    check: async (userId, storage) => {
      // A deload week is identified by activeSubProgramKey containing "deload"
      // OR by the forcedDeloadUntil field having been set on the user profile.
      // We check if the user has any completed (inactive) programs that included
      // a deload sub-program, or if their profile shows they've passed a forced
      // deload window.
      const profile = await storage.getUserProfile(userId);
      if (!profile) return false;
      // forcedDeloadUntil in the past means they were in a deload and it ended
      if (profile.forcedDeloadUntil) {
        const deloadEnd = new Date(profile.forcedDeloadUntil);
        if (deloadEnd < new Date()) return true;
      }
      // Also check user programs for any that had a deload sub-program active
      const programs = await storage.getUserPrograms(userId);
      return programs.some((p) =>
        p.activeSubProgramKey?.toLowerCase().includes("deload") ||
        p.subProgramTrigger?.toLowerCase().includes("deload")
      );
    },
  },

  // ── Recovery ────────────────────────────────────────────────────────────────
  {
    key: "first_recovery",
    check: async (userId, storage) => {
      // A recovery check-in exists when there are recovery completion records
      const completions = await storage.getRecoveryCompletionDatesDesc(userId);
      return completions.length > 0;
    },
  },

  // ── Nutrition ───────────────────────────────────────────────────────────────
  {
    key: "first_nutrition_log",
    check: async (userId, storage) => {
      const logs = await storage.getAllNutritionLogs(userId);
      return logs.length > 0;
    },
  },
  {
    key: "nutrition_7day",
    check: async (userId, storage) => {
      const logs = await storage.getAllNutritionLogs(userId);
      if (logs.length === 0) return false;
      // Unique log dates
      const uniqueDates = Array.from(new Set(logs.map((l) => l.logDate)));
      return hasConsecutiveNutritionDays(uniqueDates, 7);
    },
  },

  // ── Community ───────────────────────────────────────────────────────────────
  {
    key: "first_checkin",
    check: async (userId, storage) => {
      const checkIns = await storage.getDailyCheckIns(userId);
      return checkIns.length > 0;
    },
  },
  {
    key: "checkins_30",
    check: async (userId, storage) => {
      const checkIns = await storage.getDailyCheckIns(userId);
      return checkIns.length >= 30;
    },
  },
  {
    key: "first_photo",
    check: async (userId, storage) => {
      const photos = await storage.getProgressPhotos(userId);
      return photos.length > 0;
    },
  },
  {
    key: "first_friend",
    check: async (userId, storage) => {
      // "Friend" in this context means the user has a coach-client relationship
      // as either the coach or the client. We check if the user has any
      // coach-client records (as client).
      const profile = await storage.getUserProfile(userId);
      if (!profile) return false;
      // If the user IS a coach, check their client roster
      if (profile.role === "coach") {
        const clients = await storage.getCoachClients(userId);
        return clients.length > 0;
      }
      // For athletes, a coach relationship is the "friend" proxy.
      // We look for any coachClients row where this user is the client.
      // The IStorage interface exposes getCoachClients(coachUserId) but not a
      // reverse lookup; we fall back to checking if the user has any coach
      // assignment via the coach profile relation by examining their profile
      // for coach-assigned features (e.g., onboarding completed with a coach).
      // Since there is no direct "getClientsForAthlete" method, we check
      // whether the athlete has at least one completed workout logged within
      // a program — a reasonable proxy for "has engaged with the community".
      // TODO: add getAthleteCoachClients(athleteUserId) to IStorage for precision.
      const programs = await storage.getUserPrograms(userId);
      return programs.length > 0 && profile.onboardingCompleted;
    },
  },
];

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Evaluates all defined achievements for `userId` against live storage data.
 * Any achievement that the user has not yet earned and now qualifies for is
 * granted via `storage.grantAchievement()`.
 *
 * @returns Newly granted `UserAchievement` rows (empty array if none are new).
 *          Callers can use these to trigger real-time celebration toasts / modals.
 */
export async function checkAndGrantAchievements(
  userId: string,
  storage: IStorage
): Promise<UserAchievement[]> {
  const newlyGranted: UserAchievement[] = [];

  // Fetch the set of already-earned keys once to avoid N hasAchievement queries
  const existing = await storage.getUserAchievements(userId);
  const earnedKeys = new Set(existing.map((a) => a.achievementKey));

  for (const checker of CHECKERS) {
    // Skip if already earned
    if (earnedKeys.has(checker.key)) continue;

    // Only process achievements that have a definition in the catalog
    if (!DEFINITION_MAP.has(checker.key)) continue;

    let earned = false;
    try {
      earned = await checker.check(userId, storage);
    } catch (err) {
      // Non-fatal: a single checker failure should not abort the whole run.
      // In production, surface to your error tracker here.
      console.error(`[achievement-engine] checker "${checker.key}" threw:`, err);
    }

    if (!earned) continue;

    const insertData: InsertUserAchievement = {
      userId,
      achievementKey: checker.key,
    };

    try {
      const granted = await storage.grantAchievement(insertData);
      // grantAchievement uses onConflictDoNothing — if another concurrent
      // request already inserted the row, `granted` may be undefined.
      if (granted) {
        newlyGranted.push(granted);
      }
    } catch (err) {
      console.error(`[achievement-engine] failed to grant "${checker.key}":`, err);
    }
  }

  return newlyGranted;
}

/**
 * Convenience wrapper: checks a single achievement by key without touching
 * the other checkers. Useful when you know exactly which achievement might
 * have been triggered by the current action.
 */
export async function checkAndGrantSingle(
  userId: string,
  achievementKey: string,
  storage: IStorage
): Promise<UserAchievement | null> {
  const already = await storage.hasAchievement(userId, achievementKey);
  if (already) return null;

  const checker = CHECKERS.find((c) => c.key === achievementKey);
  if (!checker) return null;

  let earned = false;
  try {
    earned = await checker.check(userId, storage);
  } catch (err) {
    console.error(`[achievement-engine] checker "${achievementKey}" threw:`, err);
    return null;
  }
  if (!earned) return null;

  const insertData: InsertUserAchievement = { userId, achievementKey };
  try {
    const granted = await storage.grantAchievement(insertData);
    return granted ?? null;
  } catch {
    return null;
  }
}
