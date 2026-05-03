/**
 * server/supplement-correlation.ts
 *
 * Computes correlations between supplement intake adherence and outcome metrics (sleep, recovery, performance).
 */

import { storage } from "./storage";
import { db } from "./db";
import { userSupplements } from "@shared/schema";
import { eq } from "drizzle-orm";

const WINDOW_DAYS = 28;
const MIN_LOGS = 5;
const MIN_DAYS_WITH_DATA = 7;
const R_THRESHOLD = 0.25;
const LIFT_THRESHOLD_PCT = 5;

function daysAgoIso(days: number): string {
  const d = new Date(); d.setDate(d.getDate() - days);
  return d.toISOString().split("T")[0];
}
function isoFromDate(d: Date | string): string {
  return new Date(d).toISOString().split("T")[0];
}

interface DailyMetric {
  date: string;
  sleepHours: number | null;
  recovery: number | null;
  energy: number | null;
  workoutVolume: number | null;
  adheredToProgram: number | null; // 1 if program-day workout completed, 0 if not, null if no program day
}

function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i]; sy += ys[i];
    sxx += xs[i] * xs[i]; syy += ys[i] * ys[i];
    sxy += xs[i] * ys[i];
  }
  const num = n * sxy - sx * sy;
  const den = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  return den === 0 ? 0 : num / den;
}

function liftPct(taken: number[], values: (number | null)[]): { r: number; lift: number; n: number } {
  const x: number[] = [];
  const y: number[] = [];
  const on: number[] = [];
  const off: number[] = [];
  for (let i = 0; i < taken.length; i++) {
    const v = values[i];
    if (v == null) continue;
    x.push(taken[i]); y.push(v);
    (taken[i] ? on : off).push(v);
  }
  if (x.length < MIN_DAYS_WITH_DATA || on.length === 0 || off.length === 0) return { r: 0, lift: 0, n: x.length };
  const r = pearson(x, y);
  const avg = (a: number[]) => a.reduce((s, n) => s + n, 0) / a.length;
  const offAvg = avg(off);
  const lift = offAvg === 0 ? 0 : ((avg(on) - offAvg) / Math.abs(offAvg)) * 100;
  return { r, lift, n: x.length };
}

async function buildDailyMetrics(userId: string): Promise<DailyMetric[]> {
  const checkInsRaw = await storage.getRecentCheckIns(userId, WINDOW_DAYS);
  const workoutLogs = await storage.getAllWorkoutLogs(userId);
  const sinceMs = Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const recentWorkouts = workoutLogs.filter(w => w.completedAt && new Date(w.completedAt).getTime() >= sinceMs);

  // Map date → workout volume (sum weight*reps across set logs)
  const volumeByDate = new Map<string, number>();
  for (const w of recentWorkouts) {
    if (!w.completedAt) continue;
    const day = isoFromDate(w.completedAt);
    const sets = await storage.getSetLogs(w.id);
    let v = 0;
    for (const s of sets) {
      if (s.weight != null && s.reps != null) v += s.weight * s.reps;
    }
    volumeByDate.set(day, (volumeByDate.get(day) ?? 0) + v);
  }

  // Active program target days/week → expected workout per day-of-week
  const activeProgram = await storage.getActiveUserProgram(userId);
  let programDayCount = 0;
  if (activeProgram) {
    const program = await storage.getProgram(activeProgram.programId);
    if (program) programDayCount = program.daysPerWeek;
  }

  const byDate = new Map<string, DailyMetric>();
  for (const c of checkInsRaw) {
    if (!c.recordedAt) continue;
    const date = isoFromDate(c.recordedAt);
    const recovery = (c.sorenessLevel != null || c.stressLevel != null || c.sleepHours != null)
      ? (10 - (c.sorenessLevel ?? 5)) + (10 - (c.stressLevel ?? 5)) + Math.min(10, (c.sleepHours ?? 0))
      : null;
    byDate.set(date, {
      date,
      sleepHours: c.sleepHours ?? null,
      recovery,
      energy: c.energy ?? c.mood ?? null,
      workoutVolume: volumeByDate.get(date) ?? 0,
      adheredToProgram: programDayCount > 0 ? (volumeByDate.has(date) ? 1 : 0) : null,
    });
  }
  // Include workout-only days (no check-in)
  for (const [date, vol] of Array.from(volumeByDate.entries())) {
    if (!byDate.has(date)) {
      byDate.set(date, {
        date, sleepHours: null, recovery: null, energy: null,
        workoutVolume: vol,
        adheredToProgram: programDayCount > 0 ? 1 : null,
      });
    }
  }
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
export async function computeSupplementCorrelation(userId: string, supplementId: number): Promise<string | null> {
  const supplement = await storage.getUserSupplement(supplementId);
  if (!supplement || supplement.userId !== userId) return null;

  const since = daysAgoIso(WINDOW_DAYS);
  // Task #401 — Prefer per-intake "taken" rows when present (richer signal,
  // counts split doses correctly). Fall back to the legacy date-based
  // supplement_logs table so creatine + older stacks still get insights.
  const logs = await storage.getSupplementLogs(supplementId, since);
  let intakeDates: string[] = [];
  try {
    const intakes = await storage.getSupplementIntakesSince(userId, since);
    intakeDates = intakes
      .filter((i) => i.userSupplementId === supplementId && i.status === "taken")
      .map((i) => i.scheduledFor);
  } catch { /* table may not exist in some envs — fall back silently */ }
  const datesTaken = new Set<string>([
    ...logs.map((l) => l.logDate),
    ...intakeDates,
  ]);
  if (datesTaken.size < MIN_LOGS) return null;

  const metrics = await buildDailyMetrics(userId);
  if (metrics.length < MIN_DAYS_WITH_DATA) return null;

  const taken = metrics.map(m => datesTaken.has(m.date) ? 1 : 0);

  const recoveryRes = liftPct(taken, metrics.map(m => m.recovery));
  const sleepRes = liftPct(taken, metrics.map(m => m.sleepHours));
  const volumeRes = liftPct(taken, metrics.map(m => m.workoutVolume));
  const energyRes = liftPct(taken, metrics.map(m => m.energy));
  const adherenceRes = liftPct(taken, metrics.map(m => m.adheredToProgram));

  // Pick the strongest signal that meets thresholds
  const candidates = [
    { label: "recovery score", ...recoveryRes },
    { label: "sleep", ...sleepRes },
    { label: "training volume", ...volumeRes },
    { label: "energy", ...energyRes },
    { label: "program adherence", ...adherenceRes },
  ].filter(c => Math.abs(c.r) >= R_THRESHOLD && Math.abs(c.lift) >= LIFT_THRESHOLD_PCT);

  if (candidates.length === 0) {
    if (datesTaken.size >= 14) return `Logged ${datesTaken.size}× in last ${WINDOW_DAYS} days — consistency building`;
    return null;
  }
  candidates.sort((a, b) => Math.abs(b.lift) - Math.abs(a.lift));
  const best = candidates[0];
  const sign = best.lift >= 0 ? "+" : "";
  return `${sign}${Math.round(best.lift)}% ${best.label} on days you take this`;
}
export async function refreshAllSupplementCorrelations(): Promise<{ updated: number; scanned: number }> {
  const all = await db.select().from(userSupplements).where(eq(userSupplements.isActive, true));
  let updated = 0;
  for (const s of all) {
    try {
      const insight = await computeSupplementCorrelation(s.userId, s.id);
      await storage.updateUserSupplement(s.id, s.userId, {
        insightText: insight,
        insightUpdatedAt: new Date(),
      });
      if (insight) updated++;
    } catch {
      /* continue */
    }
  }
  return { updated, scanned: all.length };
}

let intervalHandle: NodeJS.Timeout | null = null;
// Default: weekly
export function startSupplementCorrelationScheduler(intervalMs: number = 7 * 24 * 60 * 60 * 1000): void {
  if (intervalHandle) return;
  setTimeout(() => { refreshAllSupplementCorrelations().catch(() => {}); }, 60 * 1000);
  intervalHandle = setInterval(() => {
    refreshAllSupplementCorrelations().catch(() => {});
  }, intervalMs);
}
