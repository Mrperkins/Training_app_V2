// Task #401 — Supplement scheduler.
// Resolves each user_supplements row's `timingRule` for a given date into
// concrete scheduledAt timestamps and materialises them as
// supplement_intake_logs rows (idempotent per (userSupplementId,
// scheduledFor, scheduledAt)).
//
// Anchors:
//   - Workout window: pulled via storage.getUpcomingSessionsForReminder
//     for the requested day; falls back to the user's training-day pattern
//     anchored to 17:00 local-clock when no booked session exists.
//   - Bedtime: 22:30 anchor by default (we don't yet capture per-user
//     bedtime — when the sleep-prefs settings ship this is the single
//     spot to swap in profile.targetBedtime).
//
// All clock math uses the server timezone for now (UTC). We surface a
// pre-rendered `doseLabel` like "5 g — 30 min before workout" so the UI
// timeline never has to recompute the rule.

import { db } from "./db";
import { and, eq, sql } from "drizzle-orm";
import {
  supplementIntakeLogs,
  type UserSupplement,
  type SupplementTimingRule,
} from "@shared/schema";

const DEFAULT_BEDTIME_HHMM = "22:30";
const DEFAULT_WORKOUT_HOUR = 17; // 5pm anchor when no session is booked
const MEAL_ANCHORS: Record<string, string> = {
  breakfast: "08:00",
  lunch: "12:30",
  dinner: "19:00",
};

function ymd(d: Date): string { return d.toISOString().split("T")[0]; }

function withTime(dayYmd: string, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
  return new Date(`${dayYmd}T${String(h).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}:00.000Z`);
}

function offsetMinutes(base: Date, deltaMin: number): Date {
  return new Date(base.getTime() + deltaMin * 60 * 1000);
}

function unitLabel(amount: number | null | undefined, unit: string | null | undefined): string {
  if (amount == null || !isFinite(amount)) return "";
  return `${amount} ${unit ?? ""}`.trim();
}

function ruleSummary(rule: SupplementTimingRule): string {
  switch (rule.type) {
    case "clock": return `at ${rule.clockTime ?? "—"}`;
    case "preWorkout": return `${rule.offsetMin ?? 0} min before workout`;
    case "postWorkout": return `${rule.offsetMin ?? 0} min after workout`;
    case "preSleep": return `${rule.offsetMin ?? 0} min before bed`;
    case "withMeal": return `with ${rule.mealAnchor ?? "meal"}`;
  }
}

export interface SchedulerAnchors {
  workoutAt: Date | null;   // start of athlete's planned workout for this day, or null on rest days
  bedtime: Date;            // bedtime for this day (defaults to 22:30 UTC)
}

/** Resolve a single timing rule against the day's anchors. */
export function resolveTiming(
  dayYmd: string,
  rule: SupplementTimingRule,
  anchors: SchedulerAnchors,
): Date | null {
  switch (rule.type) {
    case "clock":
      return withTime(dayYmd, rule.clockTime ?? "08:00");
    case "preWorkout":
      if (!anchors.workoutAt) return null;
      return offsetMinutes(anchors.workoutAt, -(rule.offsetMin ?? 30));
    case "postWorkout":
      if (!anchors.workoutAt) return null;
      return offsetMinutes(anchors.workoutAt, rule.offsetMin ?? 30);
    case "preSleep":
      return offsetMinutes(anchors.bedtime, -(rule.offsetMin ?? 30));
    case "withMeal":
      return withTime(dayYmd, MEAL_ANCHORS[rule.mealAnchor ?? "breakfast"] ?? "08:00");
  }
}

/** Build the day's anchors from storage. */
export async function buildDayAnchors(userId: string, dayYmd: string): Promise<SchedulerAnchors> {
  const { storage } = await import("./storage");
  const dayStart = new Date(`${dayYmd}T00:00:00.000Z`);
  const dayEnd = new Date(`${dayYmd}T23:59:59.999Z`);
  let workoutAt: Date | null = null;
  try {
    const upcoming = await storage.getUpcomingSessionsForReminder(dayStart, dayEnd);
    const mine = upcoming
      .filter((s) => s.athleteUserId === userId && s.scheduledAt)
      .sort((a, b) => a.scheduledAt!.getTime() - b.scheduledAt!.getTime());
    if (mine.length > 0) workoutAt = mine[0]!.scheduledAt!;
  } catch { /* fall through */ }
  if (!workoutAt) {
    // Fall back to the athlete's training-day pattern.
    try {
      const profile = await storage.getUserProfile(userId);
      const pattern: boolean[] = Array.isArray(profile?.trainingDayPattern) && profile?.trainingDayPattern.length === 7
        ? profile?.trainingDayPattern as boolean[]
        : [true, true, true, true, false, true, false];
      const dow = new Date(`${dayYmd}T00:00:00.000Z`).getUTCDay();
      const monIdx = (dow + 6) % 7;
      if (pattern[monIdx]) {
        workoutAt = withTime(dayYmd, `${DEFAULT_WORKOUT_HOUR}:00`);
      }
    } catch { /* leave null */ }
  }
  return { workoutAt, bedtime: withTime(dayYmd, DEFAULT_BEDTIME_HHMM) };
}

/** Frequency expansion: if frequencyPerDay > 1, replicate the resolved
 * time across the day, evenly spaced (4-hour gaps for split doses). */
function expandFrequency(base: Date, frequency: number): Date[] {
  if (frequency <= 1) return [base];
  const out: Date[] = [base];
  for (let i = 1; i < frequency; i++) {
    out.push(offsetMinutes(base, i * 4 * 60));
  }
  return out;
}

/** Materialise today's planned intakes for all of a user's active
 * supplements with a timing rule. Idempotent — duplicates skipped via
 * the unique (userSupplementId, scheduledFor, scheduledAt) constraint.
 * Returns the freshly-loaded set of intake rows for the day. */
export async function materializeDayIntakes(
  userId: string,
  dayYmd: string,
  supplements: UserSupplement[],
): Promise<void> {
  const anchors = await buildDayAnchors(userId, dayYmd);
  const candidates: Array<{
    userSupplementId: number;
    scheduledAt: Date;
    doseAmount: number | null;
    doseUnit: string | null;
    doseLabel: string;
  }> = [];
  for (const s of supplements) {
    if (s.isActive === false) continue;
    if (!s.timingRule) continue;
    const baseAt = resolveTiming(dayYmd, s.timingRule, anchors);
    if (!baseAt) continue; // e.g. pre-workout on rest day
    const times = expandFrequency(baseAt, Math.max(1, s.frequencyPerDay ?? 1));
    const dose = s.dosageAmount ?? null;
    const unit = s.dosageUnit ?? null;
    const ruleSummaryStr = ruleSummary(s.timingRule);
    for (const at of times) {
      candidates.push({
        userSupplementId: s.id,
        scheduledAt: at,
        doseAmount: dose,
        doseUnit: unit,
        doseLabel: `${unitLabel(dose, unit) || s.dose || s.name} — ${ruleSummaryStr}`,
      });
    }
  }
  if (candidates.length === 0) return;
  // Insert rows ignoring duplicates (unique index handles idempotency).
  for (const c of candidates) {
    await db.insert(supplementIntakeLogs).values({
      userId,
      userSupplementId: c.userSupplementId,
      scheduledFor: dayYmd,
      scheduledAt: c.scheduledAt,
      doseAmount: c.doseAmount,
      doseUnit: c.doseUnit,
      doseLabel: c.doseLabel,
    }).onConflictDoNothing();
  }
}

/** Convenience: load today's intakes for a user, materialising first. */
export async function getOrMaterializeToday(userId: string): Promise<void> {
  const { storage } = await import("./storage");
  const today = ymd(new Date());
  const items = await storage.getUserSupplements(userId);
  await materializeDayIntakes(userId, today, items);
}

/** Mark intakes whose scheduledAt is more than `lateMin` minutes past as missed. */
export async function sweepMissedIntakes(lateMin: number = 240): Promise<number> {
  const cutoff = new Date(Date.now() - lateMin * 60 * 1000);
  const result = await db
    .update(supplementIntakeLogs)
    .set({ status: "missed" })
    .where(and(
      eq(supplementIntakeLogs.status, "pending"),
      sql`${supplementIntakeLogs.scheduledAt} < ${cutoff}`,
    ))
    .returning({ id: supplementIntakeLogs.id });
  return result.length;
}
