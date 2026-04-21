import { storage } from "./storage";
import { log } from "./index";
import type { InsertCoachAlert } from "@shared/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

type RuleResult = Omit<InsertCoachAlert, "coachUserId" | "clientUserId">;

async function ruleMissedSessions(clientUserId: string): Promise<RuleResult | null> {
  const logs = await storage.getAllWorkoutLogs(clientUserId);
  const last = logs[0];
  const now = Date.now();
  const lastTs = last?.completedAt ? new Date(last.completedAt).getTime() : 0;
  const daysSince = lastTs ? Math.floor((now - lastTs) / DAY_MS) : 999;
  if (daysSince >= 4) {
    return {
      type: "missed",
      severity: daysSince >= 7 ? "high" : "medium",
      message: `No completed sessions in ${daysSince === 999 ? "the last 30+" : daysSince} days`,
      suggestedAction: "Send a check-in message and confirm scheduling",
      payload: { daysSince },
      resolved: false,
    };
  }
  return null;
}

async function rulePoorRecovery(clientUserId: string): Promise<RuleResult | null> {
  const checks = await storage.getDailyCheckIns(clientUserId);
  const recent = checks.slice(0, 3);
  if (recent.length < 2) return null;
  const avgSleep = recent.reduce((s, c) => s + (c.sleepHours || 0), 0) / recent.length;
  const avgStress = recent.reduce((s, c) => s + (c.stressLevel || 0), 0) / recent.length;
  const avgSoreness = recent.reduce((s, c) => s + (c.sorenessLevel || 0), 0) / recent.length;
  const flagged = avgSleep > 0 && avgSleep < 5.5;
  const highStrain = avgStress >= 7 || avgSoreness >= 7;
  if (flagged || highStrain) {
    return {
      type: "hrv",
      severity: "medium",
      message: flagged
        ? `Avg sleep ${avgSleep.toFixed(1)}h over last ${recent.length} check-ins`
        : `Stress ${avgStress.toFixed(0)}/10, soreness ${avgSoreness.toFixed(0)}/10`,
      suggestedAction: "Schedule a deload day or reduce intensity 20%",
      payload: { avgSleep, avgStress, avgSoreness },
      resolved: false,
    };
  }
  return null;
}

// HRV-drop rule (Task #18): if recent 3-day HRV avg is ≥20% below the
// baseline (days 7-14), emit a high-severity recovery alert.
async function ruleHrvDrop(clientUserId: string): Promise<RuleResult | null> {
  const since = new Date(Date.now() - 14 * DAY_MS).toISOString().slice(0, 10);
  const rows = await storage.getBiometricsForUser(clientUserId, since);
  const withHrv = rows.filter(r => typeof r.hrvMs === "number" && r.hrvMs! > 0);
  if (withHrv.length === 0) return null;

  // Day-normalize: average all sources per calendar day so multi-source athletes
  // (e.g. WHOOP + Garmin) don't double-count or skew the recent/baseline window.
  const byDay = new Map<string, { sum: number; n: number }>();
  for (const r of withHrv) {
    const d = byDay.get(r.recordedDate) || { sum: 0, n: 0 };
    d.sum += r.hrvMs!; d.n += 1;
    byDay.set(r.recordedDate, d);
  }
  const dailyHrv = Array.from(byDay.entries())
    .map(([date, v]) => ({ date, hrv: v.sum / v.n }))
    .sort((a, b) => (a.date < b.date ? 1 : -1)); // newest first
  if (dailyHrv.length < 7) return null;

  const recent = dailyHrv.slice(0, 3);
  const baseline = dailyHrv.slice(6, 14);
  if (recent.length < 3 || baseline.length < 4) return null;
  const avg = (xs: typeof dailyHrv) => xs.reduce((s, r) => s + r.hrv, 0) / xs.length;
  const recentAvg = avg(recent);
  const baselineAvg = avg(baseline);
  if (baselineAvg <= 0) return null;
  const dropPct = (baselineAvg - recentAvg) / baselineAvg;
  if (dropPct < 0.2) return null;
  return {
    type: "hrv",
    severity: dropPct >= 0.3 ? "high" : "medium",
    message: `HRV down ${Math.round(dropPct * 100)}% (${recentAvg.toFixed(0)}ms vs ${baselineAvg.toFixed(0)}ms baseline)`,
    suggestedAction: "Add a recovery day or reduce intensity 20–30% this week",
    payload: { recentAvg, baselineAvg, dropPct, sampleCount: withHrv.length },
    resolved: false,
  };
}

async function rulePainReported(clientUserId: string): Promise<RuleResult | null> {
  const checks = await storage.getDailyCheckIns(clientUserId);
  const latest = checks[0];
  if (!latest?.painLocation) return null;
  const ageMs = latest.recordedAt ? Date.now() - new Date(latest.recordedAt).getTime() : DAY_MS * 99;
  if (ageMs > 3 * DAY_MS) return null;
  return {
    type: "pain",
    severity: "high",
    message: `Pain reported: ${latest.painLocation}`,
    suggestedAction: "Swap loaded compounds and consider mobility focus",
    payload: { painLocation: latest.painLocation, recordedAt: latest.recordedAt },
    resolved: false,
  };
}

async function ruleNutritionGap(clientUserId: string): Promise<RuleResult | null> {
  const profile = await storage.getUserProfile(clientUserId);
  const target = profile?.recommendedProteinG;
  if (!target || target < 50) return null;
  const today = new Date().toISOString().slice(0, 10);
  let totalProtein = 0;
  let daysWithLogs = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(Date.now() - i * DAY_MS).toISOString().slice(0, 10);
    const logs = await storage.getNutritionLogsByDate(d, clientUserId);
    if (logs.length > 0) {
      daysWithLogs += 1;
      totalProtein += logs.reduce((s, l) => s + (l.proteinG || 0), 0);
    }
  }
  if (daysWithLogs < 2) return null;
  const avgProtein = totalProtein / daysWithLogs;
  const pctOfTarget = avgProtein / target;
  if (pctOfTarget < 0.7) {
    const shortPct = Math.round((1 - pctOfTarget) * 100);
    return {
      type: "nutrition",
      severity: "medium",
      message: `Protein ${shortPct}% below target (${avgProtein.toFixed(0)}g vs ${target}g)`,
      suggestedAction: "Send protein-rich meal templates",
      payload: { avgProtein, targetProtein: target, daysAnalyzed: daysWithLogs },
      resolved: false,
    };
  }
  return null;
}

async function rulePersonalRecord(clientUserId: string): Promise<RuleResult | null> {
  const logs = await storage.getAllWorkoutLogs(clientUserId);
  const lastLog = logs[0];
  if (!lastLog?.completedAt) return null;
  const ageMs = Date.now() - new Date(lastLog.completedAt).getTime();
  if (ageMs > 3 * DAY_MS) return null;
  const lastSets = await storage.getSetLogs(lastLog.id);
  const completedSets = lastSets.filter(s => s.completed && s.weight && s.reps);
  if (completedSets.length === 0) return null;
  const epley = (w: number, r: number) => w * (1 + r / 30);
  const exerciseIds = Array.from(new Set(completedSets.map(s => s.exerciseId)));
  for (const exId of exerciseIds) {
    const recentForEx = completedSets.filter(s => s.exerciseId === exId);
    const recentMax = Math.max(...recentForEx.map(s => epley(s.weight!, s.reps!)));
    const history = await storage.getExerciseSetHistory(exId, clientUserId);
    const priorOnly = history.filter(s => s.workoutLogId !== lastLog.id && s.weight && s.reps);
    if (priorOnly.length < 3) continue;
    const priorMax = Math.max(...priorOnly.map(s => epley(s.weight!, s.reps!)));
    if (recentMax >= priorMax + 2.5) {
      const exercise = await storage.getExercise(exId);
      return {
        type: "pr",
        severity: "info",
        message: `New ${exercise?.name || "lift"} PR — estimated 1RM ${recentMax.toFixed(0)} lbs (prev ${priorMax.toFixed(0)})`,
        suggestedAction: "Send a congratulations note and consider planning the next progression",
        payload: { exerciseId: exId, exerciseName: exercise?.name, recentE1rm: recentMax, priorE1rm: priorMax, workoutLogId: lastLog.id },
        workoutLogId: lastLog.id,
        resolved: false,
      };
    }
  }
  return null;
}

async function ruleBilling(coachUserId: string, clientUserId: string): Promise<RuleResult | null> {
  const payments = await storage.getCoachPayments(coachUserId);
  const recent = payments.filter(p => p.clientUserId === clientUserId).slice(0, 5);
  const failed = recent.find(p => p.status === "failed");
  if (!failed) return null;
  return {
    type: "billing",
    severity: "high",
    message: `Last invoice failed${failed.note ? `: ${failed.note}` : ""}`,
    suggestedAction: "Retry payment or message client to update card",
    payload: { paymentId: failed.id, amountCents: failed.amountCents },
    resolved: false,
  };
}

async function emitIfNew(coachUserId: string, clientUserId: string, rule: RuleResult): Promise<boolean> {
  const existing = await storage.findOpenAlertByTypeClient(coachUserId, clientUserId, rule.type);
  if (existing) return false;
  await storage.createCoachAlert({ ...rule, coachUserId, clientUserId });
  return true;
}

export async function scanCoachRoster(coachUserId: string): Promise<{ scanned: number; emitted: number }> {
  const clients = await storage.getCoachClients(coachUserId);
  let emitted = 0;
  for (const c of clients) {
    const cid = c.clientUserId;
    const rules: Array<Promise<RuleResult | null>> = [
      ruleMissedSessions(cid),
      rulePoorRecovery(cid),
      ruleHrvDrop(cid),
      rulePainReported(cid),
      ruleNutritionGap(cid),
      ruleBilling(coachUserId, cid),
      rulePersonalRecord(cid),
    ];
    const results = await Promise.all(rules);
    for (const r of results) {
      if (r && (await emitIfNew(coachUserId, cid, r))) emitted += 1;
    }
  }
  return { scanned: clients.length, emitted };
}

export async function scanAllCoaches(): Promise<void> {
  const { db } = await import("./db");
  const { coachProfiles } = await import("@shared/schema");
  const coaches = await db.select().from(coachProfiles);
  let totalEmitted = 0;
  for (const coach of coaches) {
    try {
      const r = await scanCoachRoster(coach.coachUserId);
      totalEmitted += r.emitted;
    } catch (e) {
      log(`alert-engine: error scanning coach ${coach.coachUserId}: ${(e as Error).message}`, "alert-engine");
    }
  }
  log(`alert-engine: scanned ${coaches.length} coaches, emitted ${totalEmitted} new alerts`, "alert-engine");
}

let intervalHandle: NodeJS.Timeout | null = null;

export function startAlertEngineScheduler(intervalMs: number = 15 * 60 * 1000): void {
  if (intervalHandle) return;
  if (process.env.NODE_ENV === "test") return;
  log(`alert-engine: scheduler starting (every ${Math.round(intervalMs / 60000)}m)`, "alert-engine");
  setTimeout(() => {
    scanAllCoaches().catch(e => log(`alert-engine: initial scan failed: ${e.message}`, "alert-engine"));
  }, 30 * 1000);
  intervalHandle = setInterval(() => {
    scanAllCoaches().catch(e => log(`alert-engine: scan failed: ${e.message}`, "alert-engine"));
  }, intervalMs);
}
