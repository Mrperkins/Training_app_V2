/**
 * server/ai-notifications.ts
 *
 * Ai Notifications module. See AUDIT_REPORT.md for the pre-launch audit
 * notes that cover this file.
 */

/**
 * Task #396 — AI Notifications Inbox generation pipeline
 * ─────────────────────────────────────────────────────
 * Fans out to existing engines (readiness, progression, nutrition,
 * supplement-correlation, PR detection) and writes proactive insight rows
 * into `ai_notifications`. Triggered after key events (workout completion,
 * check-in, meal log, wearable sync) and from a periodic sweep.
 *
 * Each generator returns 0..1 candidate per athlete per call. Dedup is a
 * rolling window only — every emit() checks hasRecentAiNotification(userId,
 * category, signalHash, SIGNAL_DEDUP_WINDOW_DAYS) before insert, so the
 * same condition can re-fire after the window expires (e.g. a recurring
 * protein deficit) instead of being permanently suppressed. There is NO
 * DB unique constraint on (userId, category, signalHash).
 *
 * Per-category mute/snooze preferences (userProfiles.inboxMutedCategories /
 * inboxSnoozedCategories) are honored here so the future Settings UI can
 * flip those flags without changing this code.
 */

import { storage } from "./storage";
import { formatLoad } from "@shared/weight-entry";
import { computeReadinessForUser } from "./readiness-engine";
import type {
  AiNotificationCategory,
  AiNotificationPayload,
  AiNotificationSeverity,
  InsertAiNotification,
  NutritionLog,
} from "@shared/schema";

const SIGNAL_DEDUP_WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

interface InsightCandidate {
  category: AiNotificationCategory;
  severity: AiNotificationSeverity;
  headline: string;
  body: string;
  sourceSignal?: string;
  signalHash: string;
  deepLink?: string;
  payload?: AiNotificationPayload;
}

/** Resolve per-category prefs from the athlete profile. */
async function categoryAllowed(userId: string, category: AiNotificationCategory): Promise<boolean> {
  try {
    const profile = await storage.getUserProfile(userId);
    if (!profile) return true;
    const muted: string[] = profile.inboxMutedCategories ?? [];
    if (muted.includes(category)) return false;
    const snoozed = profile.inboxSnoozedCategories ?? null;
    const until = snoozed?.[category];
    if (until) {
      const ms = new Date(until).getTime();
      if (Number.isFinite(ms) && ms > Date.now()) return false;
    }
    return true;
  } catch {
    return true;
  }
}

/** Persist a candidate, skipping if recently emitted or category disabled. */
async function emit(userId: string, c: InsightCandidate): Promise<boolean> {
  if (!(await categoryAllowed(userId, c.category))) return false;
  if (await storage.hasRecentAiNotification(userId, c.category, c.signalHash, SIGNAL_DEDUP_WINDOW_DAYS)) {
    return false;
  }
  const data: InsertAiNotification = {
    userId,
    category: c.category,
    severity: c.severity,
    headline: c.headline,
    body: c.body,
    sourceSignal: c.sourceSignal ?? null,
    signalHash: c.signalHash,
    deepLink: c.deepLink ?? null,
    payload: c.payload ?? null,
  };
  const row = await storage.upsertAiNotification(data);
  return !!row;
}

// ── Generators ──────────────────────────────────────────────────────────────

/** Recovery: low HRV / readiness verdict→stop or caution. */
async function generateRecovery(userId: string): Promise<InsightCandidate | null> {
  try {
    const r = await computeReadinessForUser(userId);
    if (r.verdict === "unknown") return null;
    if (r.verdict === "green") return null;
    const acwr = r.acwr != null ? r.acwr.toFixed(2) : null;
    const z = r.lnRmssdZ != null ? r.lnRmssdZ.toFixed(2) : null;
    const isStop = r.verdict === "stop";
    return {
      category: "recovery",
      severity: isStop ? "high" : "medium",
      headline: isStop ? "Recovery alert — back off today" : "Recovery trending down",
      body: r.coachSummary || (isStop
        ? "Your readiness is in the stop zone. Consider a deload or skip session."
        : "Readiness is amber — drop volume ~20% today."),
      sourceSignal: `Readiness verdict: ${r.verdict}${acwr ? ` · ACWR ${acwr}` : ""}${z ? ` · HRV z ${z}` : ""}`,
      signalHash: `readiness:${r.verdict}`,
      deepLink: "/recovery-score",
      payload: { verdict: r.verdict, acwr: r.acwr, lnRmssdZ: r.lnRmssdZ, reasons: r.reasons },
    };
  } catch {
    return null;
  }
}

/** Nutrition: protein-target deficit on 3+ of last 5 days. */
async function generateNutrition(userId: string): Promise<InsightCandidate | null> {
  try {
    const profile = await storage.getUserProfile(userId);
    const target = profile?.recommendedProteinG;
    if (!target || target < 50) return null;
    const today = new Date();
    const days: string[] = [];
    for (let i = 0; i < 5; i++) {
      const d = new Date(today.getTime() - i * DAY_MS);
      days.push(d.toISOString().slice(0, 10));
    }
    const start = days[days.length - 1];
    const end = days[0];
    const logs = await storage.getNutritionLogsBetween(userId, start, end);
    if (!logs || logs.length === 0) return null;
    const byDate = new Map<string, number>();
    for (const l of logs as NutritionLog[]) {
      if (!l.logDate) continue;
      byDate.set(l.logDate, (byDate.get(l.logDate) ?? 0) + (l.proteinG ?? 0));
    }
    let missCount = 0;
    let loggedCount = 0;
    for (const d of days) {
      if (!byDate.has(d)) continue;
      loggedCount++;
      if ((byDate.get(d) ?? 0) < target * 0.85) missCount++;
    }
    if (loggedCount < 3 || missCount < 3) return null;
    return {
      category: "nutrition",
      severity: missCount >= 4 ? "medium" : "low",
      headline: `Protein under target ${missCount} of last ${loggedCount} days`,
      body: `You're averaging below your ${target} g daily protein goal. Consider a higher-protein breakfast or a shake.`,
      sourceSignal: `Last ${loggedCount} logged days vs ${target} g target`,
      signalHash: `protein-deficit:5day`,
      deepLink: "/nutrition",
      payload: { target, missCount, loggedCount },
    };
  } catch {
    return null;
  }
}

/** Supplements: surface a strong correlation insight when available. */
async function generateSupplements(userId: string): Promise<InsightCandidate | null> {
  try {
    const sups = await storage.getUserSupplements(userId);
    const withInsight = sups.find(s => s.isActive && s.insightText && s.insightText.includes("%"));
    if (!withInsight || !withInsight.insightText) return null;
    return {
      category: "supplements",
      severity: "low",
      headline: `${withInsight.name}: ${withInsight.insightText}`,
      body: `Based on your last 30 days of logs, ${withInsight.name.toLowerCase()} is showing a measurable effect.`,
      sourceSignal: "Supplement correlation engine",
      signalHash: `supp-correlation:${withInsight.id}:${withInsight.insightText.slice(0, 24)}`,
      deepLink: "/nutrition?tab=supplements",
      payload: { supplementId: withInsight.id, insight: withInsight.insightText },
    };
  } catch {
    return null;
  }
}

/** PR detection: most recent finished workout that beat any previous lift. */
async function generatePr(userId: string): Promise<InsightCandidate | null> {
  try {
    const inProgress = await storage.getInProgressWorkoutLog(userId);
    if (inProgress) return null; // mid-session — wait until they finish
    // getAllWorkoutLogs orders by desc(completedAt), so .find() walks
    // newest-first and lands on the most recent finished session.
    const all = await storage.getAllWorkoutLogs(userId);
    const last = all.find(w => w.isFinished && w.completedAt);
    if (!last) return null;
    const sets = await storage.getSetLogs(last.id);
    if (!sets || sets.length === 0) return null;
    // Group by exercise and pick the heaviest weight × reps top-set.
    const topByExercise = new Map<number, { weight: number; reps: number }>();
    for (const s of sets) {
      if (!s.exerciseId || !s.weight || !s.reps) continue;
      const cur = topByExercise.get(s.exerciseId);
      const score = s.weight * Math.max(1, s.reps);
      const curScore = cur ? cur.weight * Math.max(1, cur.reps) : 0;
      if (score > curScore) topByExercise.set(s.exerciseId, { weight: s.weight, reps: s.reps });
    }
    if (topByExercise.size === 0) return null;
    // Pick the exercise with the largest top-set weight as the candidate PR.
    let bestExId: number | null = null;
    let best: { weight: number; reps: number } | null = null;
    topByExercise.forEach((v, k) => {
      if (!best || v.weight > best.weight) { best = v; bestExId = k; }
    });
    if (!best || !bestExId) return null;
    const ex = await storage.getExercise(bestExId);
    if (!ex) return null;
    // Capture into local for TS narrowing — control-flow analysis loses
    // the non-null guarantee through the Map.forEach callback boundary.
    const b: { weight: number; reps: number } = best;
    // Her unit: a kg athlete's 60 kg read "You hit 132.277 lb".
    const unit: "kg" | "lb" = (await storage.getUserProfile(userId))?.unitWeight === "kg" ? "kg" : "lb";
    return {
      category: "pr",
      severity: "low",
      headline: `Strong session on ${ex.name}`,
      body: `You hit ${formatLoad(b.weight, unit)} ${unit} × ${b.reps} reps. PR opportunity next time you train this lift.`,
      sourceSignal: "Last completed workout top set",
      signalHash: `pr-opportunity:${bestExId}:${b.weight}x${b.reps}`,
      deepLink: "/records",
      payload: { exerciseId: bestExId, weight: b.weight, reps: b.reps, workoutLogId: last.id },
    };
  } catch {
    return null;
  }
}

/** Risk: forced-rest or forced-deload window currently active. */
async function generateRisk(userId: string): Promise<InsightCandidate | null> {
  try {
    const profile = await storage.getUserProfile(userId);
    if (!profile) return null;
    const now = Date.now();
    if (profile.forcedRestUntil && new Date(profile.forcedRestUntil).getTime() > now) {
      const until = new Date(profile.forcedRestUntil);
      return {
        category: "risk",
        severity: "high",
        headline: "Forced rest window active",
        body: `Pain check-in flagged elevated risk. Training is paused until ${until.toLocaleDateString()}.`,
        sourceSignal: "24-h pain rule",
        signalHash: `forced-rest:${until.toISOString().slice(0, 10)}`,
        deepLink: "/recovery-hub",
        payload: { forcedRestUntil: until.toISOString() },
      };
    }
    if (profile.forcedDeloadUntil && new Date(profile.forcedDeloadUntil).getTime() > now) {
      const until = new Date(profile.forcedDeloadUntil);
      return {
        category: "risk",
        severity: "medium",
        headline: "Deload week scheduled",
        body: `Loads are capped at ~70% through ${until.toLocaleDateString()} based on HRV × ACWR.`,
        sourceSignal: "HRV × ACWR auto-deload",
        signalHash: `forced-deload:${until.toISOString().slice(0, 10)}`,
        deepLink: "/recovery-score",
        payload: { forcedDeloadUntil: until.toISOString() },
      };
    }
    return null;
  } catch {
    return null;
  }
}

const TRIGGER_GENERATORS = {
  workout: ["pr", "recovery", "risk"] as const,
  checkIn: ["recovery", "risk"] as const,
  nutrition: ["nutrition"] as const,
  wearableSync: ["recovery", "risk"] as const,
  sweep: ["recovery", "nutrition", "supplements", "pr", "risk"] as const,
};

type TriggerKind = keyof typeof TRIGGER_GENERATORS;

const GENERATORS: Record<string, (userId: string) => Promise<InsightCandidate | null>> = {
  recovery: generateRecovery,
  nutrition: generateNutrition,
  supplements: generateSupplements,
  pr: generatePr,
  risk: generateRisk,
};

/**
 * Run the generators that are relevant for a given trigger event. Designed
 * to be fire-and-forget from request handlers; never throws.
 */
export async function generateForAthlete(userId: string, trigger: TriggerKind): Promise<number> {
  if (!userId) return 0;
  const list = TRIGGER_GENERATORS[trigger];
  let emitted = 0;
  for (const key of list) {
    try {
      const gen = GENERATORS[key];
      if (!gen) continue;
      const candidate = await gen(userId);
      if (candidate && (await emit(userId, candidate))) emitted++;
    } catch (err) {
      console.error(`[ai-notifications] generator ${key} failed for ${userId}:`, (err as Error).message);
    }
  }
  return emitted;
}

/**
 * Task #401 — Ad-hoc emit for supplement intake reminders. The scheduler
 * computes one signalHash per intake (`supp-intake:<id>`) so each due
 * dose fires exactly once even if the timeline is fetched repeatedly
 * across the day.
 */
export async function emitInsight(userId: string, candidate: InsightCandidate): Promise<boolean> {
  return emit(userId, candidate);
}

/** Background-safe wrapper that swallows all errors. */
export function fireAndForgetGenerate(userId: string, trigger: TriggerKind): void {
  generateForAthlete(userId, trigger).catch(err => {
    console.error(`[ai-notifications] fire-and-forget failed:`, err);
  });
}

// ── Periodic sweep ──────────────────────────────────────────────────────────

let sweepHandle: NodeJS.Timeout | null = null;

async function runSweep(): Promise<void> {
  try {
    const { db } = await import("./db");
    const { userProfiles } = await import("@shared/schema");
    const all = await db.select().from(userProfiles);
    let triggered = 0;
    for (const p of all) {
      if (!p?.userId) continue;
      try {
        const n = await generateForAthlete(p.userId, "sweep");
        triggered += n;
      } catch (err) {
        console.error(`[ai-notifications/sweep] failed for ${p.userId}:`, (err as Error).message);
      }
    }
    console.log(`[ai-notifications/sweep] scanned=${all.length} triggered=${triggered}`);
  } catch (err) {
    console.error(`[ai-notifications/sweep] top-level failure:`, (err as Error).message);
  }
}

/**
 * Boots the periodic sweep. Default cadence is 6h with a 90s warm-up so the
 * server has time to register routes + load schedulers before the first run.
 * Skipped under NODE_ENV=test to keep the test suite quiet.
 */
export function startAiNotificationsScheduler(intervalMs: number = 6 * 60 * 60 * 1000): void {
  if (process.env.NODE_ENV === "test") return;
  if (sweepHandle) return;
  setTimeout(() => { runSweep().catch(() => {}); }, 90 * 1000);
  sweepHandle = setInterval(() => { runSweep().catch(() => {}); }, intervalMs);
}
