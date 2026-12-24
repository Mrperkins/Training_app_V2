/**
 * server/coaching-memory-service.ts
 *
 * Builds persistent AI context from a user's coaching memory store.
 * Called before every AI interaction so the model has a compact, up-to-date
 * snapshot of the athlete — goals, injuries, recent performance, recovery.
 */

import { storage } from "./storage";
import { GOAL_PROFILES, goalOfProfile, secondaryGoalOf } from "@shared/training-goals";
import { labelForLocation } from "./pain-triage";
import type { CoachingMemory, UserProfile, WorkoutLog, BodyComposition, DailyCheckIn, MentalPerformanceLog, PainReport } from "@shared/schema";

// ── Internal helpers ──────────────────────────────────────────────────────────

/** Compute a short human-readable label for a workout rating score. */
function describeRatingTrend(logs: WorkoutLog[]): string {
  const scored = logs
    .filter(l => l.ratingScore != null)
    .slice(0, 10)
    .map(l => l.ratingScore as number);
  if (scored.length < 2) return "insufficient data";
  const avg = scored.reduce((s, n) => s + n, 0) / scored.length;
  const recent = scored.slice(0, Math.ceil(scored.length / 2));
  const older = scored.slice(Math.ceil(scored.length / 2));
  const recentAvg = recent.reduce((s, n) => s + n, 0) / recent.length;
  const olderAvg = older.reduce((s, n) => s + n, 0) / older.length;
  const delta = recentAvg - olderAvg;
  if (delta > 0.5) return `improving (avg ${avg.toFixed(1)}/5)`;
  if (delta < -0.5) return `declining (avg ${avg.toFixed(1)}/5)`;
  return `stable (avg ${avg.toFixed(1)}/5)`;
}

/** Compute average sleep quality label from recent check-ins. */
function describeSleepTrend(checkIns: DailyCheckIn[]): string {
  const recent = checkIns
    .slice(0, 14)
    .filter(c => c.sleepHours != null)
    .map(c => c.sleepHours as number);
  if (recent.length === 0) return "no data";
  const avg = recent.reduce((s, n) => s + n, 0) / recent.length;
  if (avg >= 7.5) return `good (avg ${avg.toFixed(1)}h)`;
  if (avg >= 6) return `moderate (avg ${avg.toFixed(1)}h)`;
  return `poor (avg ${avg.toFixed(1)}h)`;
}

/** Compute average mental performance metrics from the last 7 logs. */
function describeMentalPerformance(logs: MentalPerformanceLog[]): string {
  const recent = logs.slice(0, 7);
  if (recent.length === 0) return "no data";
  const avg = (field: keyof MentalPerformanceLog) => {
    const vals = recent.map(l => l[field] as number | null).filter(v => v != null) as number[];
    return vals.length ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(1) : null;
  };
  const parts: string[] = [];
  const c = avg("confidence"); if (c) parts.push(`confidence ${c}/5`);
  const f = avg("focus"); if (f) parts.push(`focus ${f}/5`);
  const m = avg("motivation"); if (m) parts.push(`motivation ${m}/5`);
  const a = avg("anxiety"); if (a) parts.push(`anxiety ${a}/5`);
  return parts.join(", ") || "no data";
}

/** Describe current recovery/readiness from the latest check-in. */
function describeRecovery(latest: DailyCheckIn | undefined): string {
  if (!latest) return "unknown";
  const parts: string[] = [];
  if (latest.sorenessLevel != null) parts.push(`soreness ${latest.sorenessLevel}/10`);
  if (latest.stressLevel != null) parts.push(`stress ${latest.stressLevel}/10`);
  if (latest.energy != null) parts.push(`energy ${latest.energy}/5`);
  if (parts.length === 0) return "no recent check-in";
  return parts.join(", ");
}

/** Derive a human-readable goal string from user profile. */
function describeGoal(profile: UserProfile | undefined): string {
  if (!profile) return "not set";
  const parts: string[] = [];
  // Canonical goal first, so the AI coaches the goal the athlete chose
  // (e.g. maximal strength), not the calorie-math bucket it maps to.
  parts.push(GOAL_PROFILES[goalOfProfile(profile)].label.toLowerCase());
  // Only a secondary goal in force: none on a clinical pathway or when it
  // equals the main goal (secondaryGoalOf).
  const secondary = secondaryGoalOf(profile);
  if (secondary) parts.push(`(secondary: ${GOAL_PROFILES[secondary].label.toLowerCase()})`);
  if (profile.goalSubType) parts.push(`(${profile.goalSubType.replace(/_/g, " ")})`);
  if (profile.pathway) parts.push(`— ${profile.pathway} pathway`);
  return parts.join(" ") || "not set";
}

/** Summarise injury history from the profile's injury array. */
function describeInjuries(profile: UserProfile | undefined): string {
  if (!profile) return "none on record";
  const list = profile.injuries;
  if (!list || list.length === 0) return "none on record";
  return list.join("; ");
}

/**
 * Summarise the athlete's recent pain reports (trailing window) so every AI
 * surface — dietitian, briefing, coach report, recovery chat — "remembers"
 * that, e.g., the right shoulder has flared 3× this fortnight. Static
 * `injury_summary` comes off the profile; this is the live signal from the
 * pain-triage flow.
 */
function describeRecentPain(reports: PainReport[]): string {
  if (!reports.length) return "no pain reported recently";
  type Agg = { count: number; maxSeverity: number; latest: Date; outcome: string };
  const byLocation = new Map<string, Agg>();
  for (const r of reports) {
    const key = r.location;
    const created = r.createdAt ? new Date(r.createdAt) : new Date(0);
    const cur = byLocation.get(key);
    if (!cur) {
      byLocation.set(key, { count: 1, maxSeverity: r.severity, latest: created, outcome: r.outcome });
    } else {
      cur.count += 1;
      cur.maxSeverity = Math.max(cur.maxSeverity, r.severity);
      if (created.getTime() >= cur.latest.getTime()) { cur.latest = created; cur.outcome = r.outcome; }
    }
  }
  const parts = [...byLocation.entries()]
    .sort((a, b) => b[1].latest.getTime() - a[1].latest.getTime())
    .map(([loc, a]) => {
      const label = labelForLocation(loc as PainReport["location"]);
      const times = a.count > 1 ? ` ×${a.count}` : "";
      return `${label}${times} (max ${a.maxSeverity}/10, latest: ${a.outcome.replace(/_/g, " ")})`;
    });
  return parts.join("; ");
}

/** Map trainingExperience / experienceTier to a readable string. */
function describeExperience(profile: UserProfile | undefined): string {
  if (!profile) return "unknown";
  if (profile.experienceTier) return profile.experienceTier;
  if (profile.trainingExperience) return profile.trainingExperience;
  return "unknown";
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Auto-derives and upserts a fixed set of semantic memory keys from the latest
 * user data. Should be called periodically (e.g. after a workout completes, or
 * once per day on first AI call).
 *
 * Keys updated: injury_summary, recent_pain_history, primary_goal,
 *               experience_level, recent_performance_trend,
 *               sleep_quality_trend, recovery_status
 */
export async function refreshCoachingMemory(userId: string): Promise<void> {
  const painSince = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000);
  const [profile, workoutLogs, bodyEntries, latestCheckIn, allCheckIns, mentalLogs, recentPain] = await Promise.all([
    storage.getUserProfile(userId),
    storage.getAllWorkoutLogs(userId),
    storage.getBodyCompositionEntries(userId),
    storage.getLatestCheckIn(userId),
    storage.getDailyCheckIns(userId),
    storage.getMentalPerformanceLogs(userId, 7),
    storage.getRecentPainReports(userId, painSince).catch(() => [] as PainReport[]),
  ]);

  const keysToUpdate: Record<string, string> = {
    injury_summary: describeInjuries(profile),
    recent_pain_history: describeRecentPain(recentPain),
    primary_goal: describeGoal(profile),
    experience_level: describeExperience(profile),
    recent_performance_trend: describeRatingTrend(workoutLogs),
    sleep_quality_trend: describeSleepTrend(allCheckIns),
    recovery_status: describeRecovery(latestCheckIn),
    mental_performance_trend: describeMentalPerformance(mentalLogs),
  };

  // Write all keys in parallel; each upsert is idempotent on key collision.
  await Promise.all(
    Object.entries(keysToUpdate).map(([key, value]) =>
      storage.upsertCoachingMemory(userId, key, value),
    ),
  );
}

/**
 * Builds a concise system-prompt context block from the stored memory keys.
 * The returned string is ready to be prepended to an AI system message.
 *
 * Example output:
 *   ATHLETE CONTEXT:
 *   - primary_goal: Build strength for powerlifting competition
 *   - injury_summary: Left shoulder impingement (resolved 3mo ago)
 *   - experience_level: intermediate
 *   - recent_performance_trend: improving (avg 4.1/5)
 *   - sleep_quality_trend: moderate (avg 6.4h)
 *   - recovery_status: soreness 4/10, stress 3/10, energy 3/5
 */
export async function buildMemoryContext(userId: string): Promise<string> {
  const entries: CoachingMemory[] = await storage.getCoachingMemory(userId);
  if (entries.length === 0) return "";

  // Prioritise a canonical order; append any extra keys alphabetically after.
  const PRIORITY_KEYS = [
    "primary_goal",
    "injury_summary",
    "recent_pain_history",
    "experience_level",
    "recent_performance_trend",
    "sleep_quality_trend",
    "recovery_status",
  ];

  const map = new Map(entries.map(e => [e.key, e.value]));

  const ordered: string[] = [];
  for (const key of PRIORITY_KEYS) {
    if (map.has(key)) {
      ordered.push(`- ${key}: ${map.get(key)}`);
      map.delete(key);
    }
  }
  // Remaining custom keys in alphabetical order.
  for (const [key, value] of [...map.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    ordered.push(`- ${key}: ${value}`);
  }

  return `ATHLETE CONTEXT:\n${ordered.join("\n")}`;
}

/**
 * Upserts a single memory key. Can be called from AI response post-processing
 * or from user-facing settings to store a correction.
 */
export async function setMemoryKey(userId: string, key: string, value: string): Promise<void> {
  await storage.upsertCoachingMemory(userId, key, value);
}

/**
 * Returns all memory entries for a user as a plain key-value object.
 * Useful for admin views, export, or building custom prompt fragments.
 */
export async function getMemoryMap(userId: string): Promise<Record<string, string>> {
  const entries: CoachingMemory[] = await storage.getCoachingMemory(userId);
  return Object.fromEntries(entries.map(e => [e.key, e.value]));
}
