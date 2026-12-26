/**
 * server/coach-alert-engine.ts
 *
 * Background coach-alert scanner. Every 15 minutes, walks each coach's roster and emits alert rows for clients who breached configured thresholds.
 */

import { dayKeyIn } from "./local-day";
import { storage } from "./storage";
import { clearancePending } from "./training-clearance";
import { LB_PER_KG } from "@shared/weight-entry";
import { log } from "./index";
import type { InsertCoachAlert } from "@shared/schema";
import { muscleBalanceAnalyzer, weakPointIdentifier, inferPattern, type MusclePatternSets } from "./algorithms";
import { buildTriageResult, ALERTABLE_TIERS, tierToAlertSeverity } from "./biomarker-triage";
import {
  computeEnergyAvailabilityForUser,
  recompVolumeCapForLowEa,
  RECOMP_LOW_EA_VOLUME_CAP_PCT,
} from "./energy-availability-service";

const DAY_MS = 24 * 60 * 60 * 1000;

type RuleResult = Omit<InsertCoachAlert, "coachUserId" | "clientUserId">;

async function ruleMissedSessions(clientUserId: string): Promise<RuleResult | null> {
  const logs = await storage.getAllWorkoutLogs(clientUserId);
  const last = logs[0];
  const now = Date.now();
  const lastTs = last?.completedAt ? new Date(last.completedAt).getTime() : 0;
  let daysSince = lastTs ? Math.floor((now - lastTs) / DAY_MS) : 999;

  // Task #412 — Ghost Mode resolutions count as activity for the
  // missed-session detector so an athlete whose wearable already
  // covered the day doesn't get a false-alarm "no completed sessions"
  // alert. We use the most-recent non-overridden ghost day as a
  // virtual "last activity" timestamp.
  const since = new Date(now - 30 * DAY_MS).toISOString().slice(0, 10);
  const ghostDays = await storage.getDayResolutions(clientUserId, since).catch(() => []);
  const lastGhost = ghostDays.find(g => !g.coachOverridden);
  if (lastGhost) {
    const ghostTs = new Date(lastGhost.resolutionDate + "T12:00:00Z").getTime();
    const ghostDaysSince = Math.floor((now - ghostTs) / DAY_MS);
    if (ghostDaysSince < daysSince) daysSince = Math.max(0, ghostDaysSince);
  }

  if (daysSince >= 4) {
    // Tiered severity (Task #257): yellow at 4-6d, orange at 7-8d, red at 9d+.
    // Mirrored visually in the coach command center risk chip + roster card.
    const severity: "low" | "medium" | "high" =
      daysSince >= 9 ? "high" : daysSince >= 7 ? "medium" : "low";
    return {
      type: "missed",
      severity,
      message: `No completed sessions in ${daysSince === 999 ? "the last 30+" : daysSince} days`,
      suggestedAction: "Send a check-in message and confirm scheduling",
      payload: { daysSince, tier: severity },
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

// Task #402 — Severe pain reported via the structured pain decision flow.
// Fires once per open alert when an athlete files a report at severity ≥7
// in the last 3 days. Uses the dedicated pain_reports table rather than the
// daily check-in's painLocation field (which the older `rulePainReported`
// already covers), so coaches see a separate alert when the engine routed
// the athlete to "rest" or "see professional".
async function rulePainSevere(clientUserId: string): Promise<RuleResult | null> {
  const since = new Date(Date.now() - 3 * DAY_MS);
  const reports = await storage.getRecentPainReports(clientUserId, since);
  const severe = reports.find(r => r.severity >= 7);
  if (!severe) return null;
  const isPro = severe.outcome === "see_professional";
  return {
    type: "pain_severe",
    severity: isPro ? "high" : "high",
    message: `Severe pain reported (${severe.severity}/10, ${(severe.location || "").replace(/_/g, " ")}) → ${severe.outcome.replace(/_/g, " ")}`,
    suggestedAction: isPro
      ? "Confirm the athlete is seeing a clinician and pause loaded work"
      : "Plan a recovery week and adjust upcoming sessions",
    payload: {
      painReportId: severe.id, severity: severe.severity,
      location: severe.location, outcome: severe.outcome,
      redFlags: severe.modificationsApplied?.redFlags ?? [],
    },
    resolved: false,
  };
}

// Task #402 — Recurrent pain. ≥3 distinct pain reports in 14 days suggests a
// pattern the coach should address (programming, technique, recovery).
async function rulePainRecurrent(clientUserId: string): Promise<RuleResult | null> {
  const since = new Date(Date.now() - 14 * DAY_MS);
  const reports = await storage.getRecentPainReports(clientUserId, since);
  if (reports.length < 3) return null;
  const locations = Array.from(new Set(reports.map(r => r.location)));
  const maxSeverity = Math.max(...reports.map(r => r.severity));
  return {
    type: "pain_recurrent",
    severity: maxSeverity >= 6 ? "high" : "medium",
    message: `${reports.length} pain reports in 14 days (${locations.map(l => l.replace(/_/g, " ")).join(", ")})`,
    suggestedAction: "Review programming for overload patterns and consider a deload week",
    payload: {
      reportCount: reports.length,
      locations,
      maxSeverity,
      reportIds: reports.map(r => r.id),
    },
    resolved: false,
  };
}

async function ruleNutritionGap(clientUserId: string): Promise<RuleResult | null> {
  const profile = await storage.getUserProfile(clientUserId);
  const target = profile?.recommendedProteinG;
  if (!target || target < 50) return null;
  // Nutrition logs are keyed by the athlete's local day.
  const tz = (profile as any)?.timeZone as string | null | undefined;
  let totalProtein = 0;
  let daysWithLogs = 0;
  for (let i = 0; i < 7; i++) {
    const d = dayKeyIn(tz, new Date(Date.now() - i * DAY_MS));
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
  // The newest *finished* session. A workout still in progress is partial:
  // a "PR" read from its first heavy set understates the session, and the
  // open alert would then block the real one (emitIfNew is one open alert
  // per type per client).
  const lastLog = logs.find(l => l.isFinished === true);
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
    // Prior bests come from finished sessions; today's unfinished workout isn't history yet.
    const history = await storage.getExerciseSetHistory(exId, clientUserId, { finishedOnly: true });
    const priorOnly = history.filter(s => s.workoutLogId !== lastLog.id && s.weight && s.reps);
    if (priorOnly.length < 3) continue;
    const priorMax = Math.max(...priorOnly.map(s => epley(s.weight!, s.reps!)));
    if (recentMax >= priorMax + 2.5) {
      const exercise = await storage.getExercise(exId);
      // In her unit, as her coach sees her loads everywhere else: a kg
      // athlete's 70 kg estimate read "154 lbs (prev 129)".
      const unit: "kg" | "lb" = (await storage.getUserProfile(clientUserId))?.unitWeight === "kg" ? "kg" : "lb";
      const e1rm = (lb: number) => `${(unit === "kg" ? lb / LB_PER_KG : lb).toFixed(0)} ${unit}`;
      return {
        type: "pr",
        severity: "info",
        message: `New ${exercise?.name || "lift"} PR — estimated 1RM ${e1rm(recentMax)} (prev ${e1rm(priorMax)})`,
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

async function ruleMuscleImbalance(clientUserId: string): Promise<RuleResult | null> {
  const allLogs = await storage.getAllWorkoutLogs(clientUserId);
  const recentLogs = allLogs.filter(l => l.completedAt && Date.now() - new Date(l.completedAt).getTime() < 7 * DAY_MS);
  if (recentLogs.length === 0) return null;

  const { db } = await import("./db");
  const { exercises } = await import("@shared/schema");
  const exRows = await db.select({ id: exercises.id, muscleGroup: exercises.muscleGroup }).from(exercises);
  const exMap = new Map(exRows.map(e => [e.id, e.muscleGroup]));

  const patterns: MusclePatternSets = { push: 0, pull: 0, legs: 0, core: 0 };
  for (const log of recentLogs) {
    const sets = await storage.getSetLogs(log.id);
    for (const s of sets) {
      if (!s.completed) continue;
      const mg = exMap.get(s.exerciseId);
      if (!mg) continue;
      const pattern = inferPattern(mg);
      patterns[pattern] += 1;
    }
  }

  const result = muscleBalanceAnalyzer(patterns);
  if (result.isBalanced) return null;

  return {
    type: "muscle_imbalance",
    severity: "medium",
    message: `Muscle imbalance: ${result.dominantPattern} (push:pull = ${result.pushPullRatio.toFixed(2)})`,
    suggestedAction: result.correctionSuggestion,
    payload: { ...result, patterns },
    resolved: false,
  };
}

async function ruleWeakPoints(coachUserId: string, clientUserId: string): Promise<RuleResult | null> {
  const allLogs = await storage.getAllWorkoutLogs(clientUserId);
  if (allLogs.length < 4) return null;

  const { db } = await import("./db");
  const { exercises } = await import("@shared/schema");
  const exRows = await db.select({ id: exercises.id, name: exercises.name, muscleGroup: exercises.muscleGroup }).from(exercises);
  const exMap = new Map(exRows.map(e => [e.id, e]));

  const twoWeeksAgo = new Date(Date.now() - 14 * DAY_MS);
  const fourWeeksAgo = new Date(Date.now() - 28 * DAY_MS);

  const e1rmByExByWindow = new Map<number, { recent: number[]; older: number[]; name: string; muscleGroup: string }>();

  for (const log of allLogs) {
    if (!log.completedAt) continue;
    const logDate = new Date(log.completedAt);
    const isRecent = logDate >= twoWeeksAgo;
    const isOlder = logDate >= fourWeeksAgo && logDate < twoWeeksAgo;
    if (!isRecent && !isOlder) continue;

    const sets = await storage.getSetLogs(log.id);
    for (const s of sets) {
      if (!s.completed || !s.weight || !s.reps || s.reps < 1) continue;
      const e1rm = s.weight * (1 + s.reps / 30);
      const ex = exMap.get(s.exerciseId);
      if (!ex) continue;
      let entry = e1rmByExByWindow.get(s.exerciseId);
      if (!entry) { entry = { recent: [], older: [], name: ex.name, muscleGroup: ex.muscleGroup }; e1rmByExByWindow.set(s.exerciseId, entry); }
      if (isRecent) entry.recent.push(e1rm);
      else entry.older.push(e1rm);
    }
  }

  const progressionsWithId: Array<{ exerciseId: number; exerciseName: string; muscleGroup: string; weeklyGainPct: number }> = [];
  for (const [exId, { recent, older, name, muscleGroup }] of e1rmByExByWindow.entries()) {
    if (recent.length === 0 || older.length === 0) continue;
    const recentMax = Math.max(...recent);
    const olderMax = Math.max(...older);
    if (olderMax <= 0) continue;
    const weeklyGainPct = ((recentMax - olderMax) / olderMax) * 100 / 2;
    progressionsWithId.push({ exerciseId: exId, exerciseName: name, muscleGroup, weeklyGainPct });
  }

  if (progressionsWithId.length < 3) return null;
  const result = weakPointIdentifier(progressionsWithId.map(p => ({ exerciseName: p.exerciseName, muscleGroup: p.muscleGroup, weeklyGainPct: p.weeklyGainPct })));
  if (result.laggingLifts.length === 0) return null;

  // Auto-append 2 accessory sets for each lagging muscle into next week's program
  const laggingIds = new Set(result.laggingLifts.map(l => l.exerciseName));
  for (const p of progressionsWithId) {
    if (!laggingIds.has(p.exerciseName)) continue;
    try {
      await storage.createProgressionSuggestion({
        coachUserId,
        clientUserId,
        programExerciseId: null,
        exerciseId: p.exerciseId,
        liftLabel: p.exerciseName,
        suggestionType: "accessory",
        currentWeight: null,
        currentReps: null,
        currentSets: null,
        proposedWeight: null,
        proposedReps: null,
        proposedSets: 2,
        reasoning: `Weak point auto-prescription: ${p.exerciseName} (${p.muscleGroup}) gaining at ${p.weeklyGainPct.toFixed(1)}%/wk vs ${result.avgGainPct.toFixed(1)}% average. Add 2 accessory sets targeting ${p.muscleGroup} next week.`,
        confidence: 80,
        status: "pending",
        edited: false,
        reEvaluateAfter: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
    } catch (err: any) {
      if (!String(err?.code).startsWith("23")) throw err;
    }
  }

  const names = result.laggingLifts.map(l => l.exerciseName).slice(0, 3).join(", ");
  return {
    type: "weak_point",
    severity: "medium",
    message: `Weak points detected: ${names} gaining at <50% of average rate`,
    suggestedAction: result.laggingLifts[0]?.recommendation ?? "Add 2 accessory sets per lagging lift and review form",
    payload: { laggingLifts: result.laggingLifts, avgGainPct: result.avgGainPct },
    resolved: false,
  };
}

// Task #266: surface biomarker triage tier as a coach alert. We only fire
// when the latest panel lands in an alertable tier (orange/red/hard_stop)
// so green/yellow panels stay silent — the badge on the roster still shows
// them. The post route already emits on create; this rule covers periodic
// scans so the alert is restored if it was previously cleared but the
// athlete's most recent labs still warrant attention.
async function ruleBiomarkerTier(clientUserId: string): Promise<RuleResult | null> {
  const latest = await storage.getLatestBiomarkerPanel(clientUserId);
  if (!latest) return null;
  const triage = buildTriageResult(latest);
  if (!ALERTABLE_TIERS.has(triage.tier)) return null;
  return {
    type: "biomarker",
    severity: tierToAlertSeverity(triage.tier),
    message: `Biomarker triage: ${triage.tierLabel} — ${triage.rationale}`,
    suggestedAction: triage.recommendedAction,
    payload: {
      panelId: latest.id,
      labDate: latest.labDate,
      tier: triage.tier,
      tcRatio: triage.tcRatio,
    },
    resolved: false,
  };
}

// Task #276 — Low Energy Availability (RED-S) clinical alert. Fires when the
// 7-day rolling EA drops below 30 kcal/kg FFM/day (the "low_clinical" tier
// per Loucks 2007 / IOC RED-S consensus 2018). On the Recomp pathway the
// payload also carries the recommended weekly volume cap so the coach can
// see the engine's auto-prescription at a glance.
async function ruleLowEnergyAvailability(clientUserId: string): Promise<RuleResult | null> {
  let snap;
  try {
    snap = await computeEnergyAvailabilityForUser(clientUserId);
  } catch (e) {
    log(`alert-engine: EA snapshot failed for ${clientUserId}: ${(e as Error).message}`, "alert-engine");
    return null;
  }
  if (snap.tier !== "low_clinical" || snap.ea == null) return null;

  const profile = await storage.getUserProfile(clientUserId);
  const cap = recompVolumeCapForLowEa(profile?.pathway, snap.tier);

  // Severity bands: very low (<25 kcal/kg) is "high" (immediate clinical
  // attention); 25-30 is still alertable but rated "medium" so it doesn't
  // crowd out red-line alerts on the coach roster.
  const severity: "low" | "medium" | "high" = snap.ea < 25 ? "high" : "medium";

  const capCopy = cap
    ? ` Weekly resistance volume auto-capped ${cap.pct}% on the Recomp pathway until EA recovers.`
    : "";
  const message = `Low Energy Availability — EA ${snap.ea.toFixed(1)} kcal/kg FFM/day (RED-S risk).${capCopy}`;
  const suggestedAction = "Review intake immediately: pause further restriction, prioritize carbs around training, and rebuild EA toward 45 kcal/kg FFM/day.";

  return {
    type: "low_ea",
    severity,
    message,
    suggestedAction,
    payload: {
      ea: snap.ea,
      tier: snap.tier,
      avgIntakeKcal: snap.avgIntakeKcal,
      avgExerciseKcal: snap.avgExerciseKcal,
      fatFreeMassKg: snap.fatFreeMassKg,
      pathway: profile?.pathway ?? null,
      volumeCapPct: cap?.pct ?? null,
      recommendation: snap.recommendation,
    },
    resolved: false,
  };
}

// Task #415 — Healthspan drift alert. Surfaces adverse 90-day trends in the
// longevity-tracked biomarkers (ApoB, VO2 max, hs-CRP, BMD). Dedupe is by
// alert type, so once an open `healthspan_drift` exists the next sweep
// won't pile on; the coach has to resolve it for a new one to fire.
async function ruleHealthspanDrift(clientUserId: string): Promise<RuleResult | null> {
  const profile = await storage.getUserProfile(clientUserId);
  // Only fire for athletes who have explicitly chosen the healthspan
  // pathway — otherwise an athlete's ApoB drift isn't actionable for the
  // coach's current programming intent.
  if (profile?.pathway !== "healthspan") return null;
  const { detectHealthspanDrift } = await import("./healthspan-service");
  const findings = await detectHealthspanDrift(clientUserId);
  if (findings.length === 0) return null;
  const top = findings.find(f => f.severity === "alert") ?? findings[0];
  const others = findings.filter(f => f !== top).map(f => f.label).join(", ");
  return {
    type: "healthspan_drift",
    severity: top.severity === "alert" ? "high" : "medium",
    message: `Healthspan drift — ${top.message}${others ? ` Also drifting: ${others}.` : ""}`,
    suggestedAction: "Review the athlete's Healthspan trajectories; adjust Zone-2 / VO₂ interval volume, lipid-lowering nutrition, or refer for clinical follow-up.",
    payload: { findings },
    resolved: false,
  };
}

// Task #414 — Shift / circadian disruption surfacing for coaches. Fires once
// per open `shift_disruption` alert; resolved by the coach when the athlete
// rolls off rotation. Severity maps directly off the disruption engine.
async function ruleShiftAdaptation(clientUserId: string): Promise<RuleResult | null> {
  const profile = await storage.getUserProfile(clientUserId);
  const latest = await storage.getLatestCheckIn(clientUserId);
  const { detectCircadianDisruption, SHIFT_TYPE_LABELS } = await import("@shared/circadian");
  const isToday = latest?.recordedAt
    && new Date(latest.recordedAt).toDateString() === new Date().toDateString();
  const disruption = detectCircadianDisruption({
    defaultShiftSchedule: profile?.defaultShiftSchedule ?? null,
    currentShiftType: profile?.currentShiftType ?? null,
    currentShiftStartedAt: profile?.currentShiftStartedAt ?? null,
    currentShiftEndsAt: profile?.currentShiftEndsAt ?? null,
    lastLongHaulTravelAt: profile?.lastLongHaulTravelAt ?? null,
    // Fall back to the profile-level toggle so a coach still sees disruption
    // when the athlete flipped On Shift but hasn't completed a check-in yet.
    onShift: (isToday ? latest?.onShift ?? null : null) ?? !!profile?.currentShiftStartedAt,
    shiftSleepStart: isToday ? latest?.shiftSleepStart ?? null : null,
    shiftSleepEnd: isToday ? latest?.shiftSleepEnd ?? null : null,
    crossedTimezones: isToday ? latest?.crossedTimezones ?? null : null,
    sleepHours: isToday ? latest?.sleepHours ?? null : null,
  });
  if (disruption.severity === "none") return null;
  const shiftType = profile?.currentShiftType ?? null;
  const label = shiftType ? SHIFT_TYPE_LABELS[shiftType as keyof typeof SHIFT_TYPE_LABELS] ?? shiftType : null;
  return {
    type: "shift_disruption",
    severity: disruption.severity === "severe" ? "high" : "medium",
    message: `Circadian disruption (${disruption.severity})${label ? ` — on ${label}` : ""}: ${disruption.reasons.join(" ")}`,
    suggestedAction: disruption.severity === "severe"
      ? "Swap heavy axial lifts for machine / unilateral work this week and downgrade CNS-heavy days. Confirm shift window with athlete."
      : "Lighten today's CNS load and reposition fueling around the active shift window.",
    payload: { disruption, currentShiftType: shiftType },
    resolved: false,
  };
}

async function ruleCyclePhaseLoad(clientUserId: string): Promise<RuleResult | null> {
  const profile = await storage.getUserProfile(clientUserId);
  // Match buildUserContext's gate: opt-in is the signal; exclude only explicit
  // male profiles so opted-in athletes with sex unset/other keep it.
  if (!profile?.cycleTrackingOptIn || profile?.sex === "male") return null;
  const [latestCycle, periodStart] = await Promise.all([
    storage.getLatestMenstrualCycleLog(clientUserId),
    storage.getLatestMenstrualPeriodStart(clientUserId),
  ]);
  if (!latestCycle || !periodStart?.periodStartDate) return null;
  const { computeCyclePhase } = await import("@shared/cycle-phase");
  const { phase } = computeCyclePhase({
    periodStartDate: periodStart.periodStartDate,
    cycleLengthDays: periodStart.cycleLengthDays ?? null,
  });
  if (phase !== "luteal") return null;
  const sev = latestCycle.lutealSymptomSeverity;
  if (typeof sev !== "number" || sev < 4) return null;
  return {
    type: "cycle_load",
    severity: "medium",
    message: `Luteal phase — symptom severity ${sev}/5. Consider reducing training intensity this week.`,
    suggestedAction: "Reduce session volume 10–15% and swap CNS-heavy days for technique work or mobility.",
    payload: { phase, lutealSymptomSeverity: sev },
    resolved: false,
  };
}

async function ruleSupplementAdherence(clientUserId: string): Promise<RuleResult | null> {
  const since = new Date(Date.now() - 7 * DAY_MS).toISOString().slice(0, 10);
  const intakes = await storage.getSupplementIntakesSince(clientUserId, since).catch(() => []);
  if (intakes.length === 0) return null;
  const missed = intakes.filter(i => i.status === "missed");
  if (missed.length < 4) return null;
  return {
    type: "supplement_adherence",
    severity: "low",
    message: `${missed.length} missed supplement doses in the last 7 days.`,
    suggestedAction: "Check in on supplement routine — timing adjustments may improve adherence.",
    payload: { missedCount: missed.length, totalScheduled: intakes.length },
    resolved: false,
  };
}

async function ruleBodyCompGap(clientUserId: string): Promise<RuleResult | null> {
  const profile = await storage.getUserProfile(clientUserId);
  const targetPathways = new Set(["recomp", "fatLoss", "fat_loss"]);
  if (!profile?.pathway || !targetPathways.has(profile.pathway)) return null;
  const entries = await storage.getBodyCompositionEntries(clientUserId);
  if (entries.length === 0) return null;
  const latest = entries[0];
  if (!latest.recordedAt) return null;
  const daysSince = Math.floor((Date.now() - new Date(latest.recordedAt).getTime()) / DAY_MS);
  if (daysSince < 30) return null;
  return {
    type: "body_comp_gap",
    severity: "low",
    message: `No body composition entry in ${daysSince} days. Regular tracking supports ${profile.pathway} pathway adjustments.`,
    suggestedAction: "Prompt the athlete for a weigh-in or body composition check.",
    payload: { daysSince, pathway: profile.pathway },
    resolved: false,
  };
}

// A "yes" on the PAR-Q+ that nobody has cleared. Workouts are paused until
// then, so this outranks everything else on the roster.
async function ruleMedicalClearance(clientUserId: string): Promise<RuleResult | null> {
  if (!(await clearancePending(clientUserId))) return null;
  return {
    type: "medical_clearance",
    severity: "high",
    message: "Health screen flagged a risk. Workouts are paused until you clear them.",
    suggestedAction: "Ask whether they've seen a doctor, then record clearance under Biometrics",
    payload: {},
    resolved: false,
  };
}

/** Right after an athlete saves a flagged screen (the scan runs every 15 minutes). */
export async function emitMedicalClearanceAlert(clientUserId: string): Promise<void> {
  const rel = await storage.getClientCoach(clientUserId);
  if (!rel) return;
  const rule = await ruleMedicalClearance(clientUserId);
  if (rule) await emitIfNew(rel.coachUserId, clientUserId, rule);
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
      ruleMedicalClearance(cid),
      ruleMissedSessions(cid),
      rulePoorRecovery(cid),
      ruleHrvDrop(cid),
      rulePainReported(cid),
      rulePainSevere(cid),
      rulePainRecurrent(cid),
      ruleNutritionGap(cid),
      ruleBilling(coachUserId, cid),
      rulePersonalRecord(cid),
      ruleMuscleImbalance(cid),
      ruleWeakPoints(coachUserId, cid),
      ruleBiomarkerTier(cid),
      ruleLowEnergyAvailability(cid),
      ruleHealthspanDrift(cid),
      ruleShiftAdaptation(cid),
      ruleCyclePhaseLoad(cid),
      ruleSupplementAdherence(cid),
      ruleBodyCompGap(cid),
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
  // Bundle the churn-risk scan into the same cadence so the badges + at-risk
  // list never lag the underlying behavioural signals by more than one cycle.
  // Both scans are wrapped so a failure in one doesn't take out the other.
  const runScan = async () => {
    try { await scanAllCoaches(); } catch (e) {
      log(`alert-engine: scan failed: ${(e as Error).message}`, "alert-engine");
    }
    try {
      const { scanAllCoachesChurnRisk } = await import("./coach-churn-risk");
      await scanAllCoachesChurnRisk();
    } catch (e) {
      log(`churn-risk: scan failed: ${(e as Error).message}`, "churn-risk");
    }
  };
  setTimeout(() => { runScan(); }, 30 * 1000);
  intervalHandle = setInterval(() => { runScan(); }, intervalMs);
}
