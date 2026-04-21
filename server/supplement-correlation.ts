import { storage } from "./storage";
import { db } from "./db";
import { userSupplements } from "@shared/schema";
import { eq } from "drizzle-orm";

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split("T")[0];
}

interface CheckInRow {
  date: string;
  recoveryScore: number | null;
  energyLevel: number | null;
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
  if (den === 0) return 0;
  return num / den;
}

export async function computeSupplementCorrelation(userId: string, supplementId: number): Promise<string | null> {
  const supplement = await storage.getUserSupplement(supplementId);
  if (!supplement || supplement.userId !== userId) return null;

  const since = daysAgoIso(28);
  const logs = await storage.getSupplementLogs(supplementId, since);
  const checkInsRaw = await storage.getRecentCheckIns(userId, 28);
  if (logs.length < 5 || checkInsRaw.length < 7) return null;

  const checkIns: CheckInRow[] = checkInsRaw
    .map(c => ({
      date: c.recordedAt ? new Date(c.recordedAt).toISOString().split("T")[0] : "",
      // Recovery proxy: lower soreness + lower stress + adequate sleep = better recovery
      recoveryScore: (c.sorenessLevel != null || c.stressLevel != null || c.sleepHours != null)
        ? (10 - (c.sorenessLevel ?? 5)) + (10 - (c.stressLevel ?? 5)) + Math.min(10, (c.sleepHours ?? 0))
        : null,
      energyLevel: c.energy ?? c.mood ?? null,
    }))
    .filter(c => c.date && (c.recoveryScore != null || c.energyLevel != null));

  const takenSet = new Set(logs.map(l => l.logDate));
  const taken: number[] = [];
  const recovery: number[] = [];
  const energy: number[] = [];
  for (const c of checkIns) {
    taken.push(takenSet.has(c.date) ? 1 : 0);
    recovery.push(c.recoveryScore ?? 0);
    energy.push(c.energyLevel ?? 0);
  }

  const recR = pearson(taken, recovery);
  const enR = pearson(taken, energy);

  // Compute simple lift: avg metric on taken-days vs not-taken-days
  const recOn: number[] = [], recOff: number[] = [];
  const enOn: number[] = [], enOff: number[] = [];
  for (let i = 0; i < taken.length; i++) {
    if (taken[i]) { recOn.push(recovery[i]); enOn.push(energy[i]); }
    else { recOff.push(recovery[i]); enOff.push(energy[i]); }
  }
  const avg = (a: number[]) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const recLift = recOff.length && recOn.length ? ((avg(recOn) - avg(recOff)) / Math.max(avg(recOff), 1)) * 100 : 0;
  const enLift = enOff.length && enOn.length ? ((avg(enOn) - avg(enOff)) / Math.max(avg(enOff), 1)) * 100 : 0;

  let insight: string | null = null;
  if (Math.abs(recR) >= 0.25 && Math.abs(recLift) >= 5) {
    const sign = recLift >= 0 ? "+" : "";
    insight = `${sign}${Math.round(recLift)}% recovery score on days you take this`;
  } else if (Math.abs(enR) >= 0.25 && Math.abs(enLift) >= 5) {
    const sign = enLift >= 0 ? "+" : "";
    insight = `${sign}${Math.round(enLift)}% energy on days you take this`;
  } else if (logs.length >= 14) {
    insight = `Logged ${logs.length}× in last 28 days — consistency building`;
  }
  return insight;
}

export async function refreshAllSupplementCorrelations(): Promise<{ updated: number }> {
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
  return { updated };
}

let intervalHandle: NodeJS.Timeout | null = null;
export function startSupplementCorrelationScheduler(intervalMs: number = 24 * 60 * 60 * 1000): void {
  if (intervalHandle) return;
  // Run after 60s on boot then daily
  setTimeout(() => { refreshAllSupplementCorrelations().catch(() => {}); }, 60 * 1000);
  intervalHandle = setInterval(() => {
    refreshAllSupplementCorrelations().catch(() => {});
  }, intervalMs);
}
