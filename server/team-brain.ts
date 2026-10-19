/**
 * server/team-brain.ts
 *
 * The coaching team's shared brain. Every athlete-facing AI surface — the
 * team chat, the dietitian, the recovery coach, the in-workout coach, the
 * program builder, the daily read — builds its prompt from THIS module, so
 * each specialist sees:
 *
 *   1. who is on the team and what role it is playing right now,
 *   2. the same athlete brief (memory + live signals),
 *   3. the same plan for today (the daily synthesis — the team's decision),
 *   4. what the athlete recently told the OTHER specialists.
 *
 * Point 3 is what stops contradictions: the trainer, dietitian and recovery
 * coach all work from one decision. Point 4 is what makes it a team rather
 * than separate bots: the dietitian knows the athlete told the recovery coach
 * their knee flared up yesterday.
 */

import { storage } from "./storage";
import { buildMemoryContext, refreshCoachingMemory } from "./coaching-memory-service";
import { buildUserContext } from "./user-context";
import { buildToneModifier } from "@shared/coach-agent";
import type { DailySynthesis } from "@shared/daily-synthesis";

import { TEAM_ROLES, teamPreamble, routeSpecialist, type TeamRole } from "@shared/team";
export { TEAM_ROLES, teamPreamble, routeSpecialist, type TeamRole };

/** Which conversation the caller is part of, so its own history isn't duplicated in the shared log. */
export type TeamChannel = "team" | "nutrition" | "recovery" | "workout" | "none";

const MEMORY_STALE_MS = 12 * 60 * 60 * 1000;

function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Keep shared memory fresh enough that every specialist reads the same, current facts. */
async function ensureFreshMemory(userId: string): Promise<void> {
  try {
    const rows = await storage.getCoachingMemory(userId);
    const newest = rows.reduce((m, r) => Math.max(m, new Date(r.updatedAt as any).getTime() || 0), 0);
    if (!rows.length || Date.now() - newest > MEMORY_STALE_MS) await refreshCoachingMemory(userId);
  } catch { /* best-effort */ }
}

/** Today's team decision. Reads the warm row; computes it if missing. */
export async function getTodaysPlan(userId: string): Promise<DailySynthesis | null> {
  try {
    const row = await storage.getDailySynthesis(userId, localDateKey(new Date()));
    if (row?.payload) return row.payload as DailySynthesis;
    const { computeDailySynthesisForUser } = await import("./daily-synthesis-service");
    return await computeDailySynthesisForUser(userId);
  } catch {
    return null;
  }
}

function describePlan(p: DailySynthesis | null): string {
  if (!p) return "";
  const lines = [
    `TODAY'S TEAM PLAN (${p.date}) — every specialist works from this; don't contradict it without saying why:`,
    `- Headline: ${p.headline}`,
    `- Training: ${p.training.directive}${p.training.loadPct && p.training.loadPct !== 100 ? ` at ~${p.training.loadPct}% of normal load` : ""}. ${p.training.note}`,
    `- Nutrition: ${p.nutrition.kcalDelta ? `${p.nutrition.kcalDelta > 0 ? "+" : ""}${p.nutrition.kcalDelta} kcal vs normal. ` : ""}${p.nutrition.note}`,
    `- Recovery: ${p.recovery.note}${p.recovery.modalities?.length ? ` (${p.recovery.modalities.join(", ")})` : ""}`,
  ];
  if (p.hydration?.note) lines.push(`- Hydration: ${p.hydration.note}`);
  if (p.flags?.length) lines.push(`- Flags: ${p.flags.join("; ")}`);
  return lines.join("\n");
}

async function describeLiveSignals(userId: string): Promise<string> {
  try {
    const ctx = await buildUserContext(userId, { windows: { workloadLookbackDays: 14, nutritionLookbackDays: 1 } });
    const out: string[] = [];
    const p = ctx.profile;
    if (p?.pathway) out.push(`- pathway: ${p.pathway}`);
    if (p?.unitWeight) out.push(`- units: ${p.unitWeight}`);
    if (ctx.readiness?.verdict && ctx.readiness.verdict !== "unknown") {
      out.push(`- readiness today: ${ctx.readiness.verdict}${ctx.readiness.reasons?.length ? ` (${ctx.readiness.reasons.slice(0, 3).join("; ")})` : ""}`);
    }
    const bio = ctx.latestBiometric;
    if (bio?.hrvMs != null || bio?.restingHrBpm != null || bio?.sleepHours != null) {
      out.push(`- latest biometrics (${bio.recordedDate}): ${[bio.hrvMs != null ? `HRV ${Math.round(bio.hrvMs)} ms` : "", bio.restingHrBpm != null ? `RHR ${bio.restingHrBpm}` : "", bio.sleepHours != null ? `sleep ${bio.sleepHours}h` : ""].filter(Boolean).join(", ")}`);
    }
    const logs = ctx.recentWorkoutLogs.filter((l: any) => l.completedAt);
    if (logs.length) {
      const last = logs.map((l: any) => new Date(l.completedAt)).sort((a, b) => b.getTime() - a.getTime())[0];
      out.push(`- training: ${logs.length} session(s) in the last 14 days; last on ${last.toDateString()}`);
    } else {
      out.push(`- training: no sessions logged in the last 14 days`);
    }
    if (ctx.inForcedDeload) out.push(`- in a forced deload`);
    if (ctx.inForcedRest) out.push(`- on forced rest`);
    const today = localDateKey(new Date());
    const eaten = ctx.recentNutritionLogs.filter((n: any) => n.logDate === today);
    if (eaten.length) {
      const sum = (k: string) => Math.round(eaten.reduce((a: number, n: any) => a + (n[k] ?? 0), 0));
      out.push(`- eaten today: ${sum("calories")} kcal, P ${sum("proteinG")} g, C ${sum("carbsG")} g, F ${sum("fatG")} g${p?.recommendedCalories ? ` (target ${p.recommendedCalories} kcal)` : ""}`);
    } else {
      out.push(`- eaten today: nothing logged yet`);
    }
    if (ctx.activeSupplements?.length) out.push(`- supplements: ${ctx.activeSupplements.filter((s: any) => s.isActive !== false).map((s: any) => s.name).slice(0, 8).join(", ")}`);
    if (ctx.recentPainReports?.length) out.push(`- pain reports in last 14 days: ${ctx.recentPainReports.length}`);
    if (ctx.cyclePhase) out.push(`- cycle phase: ${ctx.cyclePhase}`);
    return out.length ? `LIVE SIGNALS:\n${out.join("\n")}` : "";
  } catch {
    return "";
  }
}

/** What the athlete recently discussed with the rest of the team. */
async function describeTeamLog(userId: string, exclude: TeamChannel): Promise<string> {
  type Turn = { at: number; who: string; role: string; text: string };
  const turns: Turn[] = [];
  const add = (rows: any[], who: (r: any) => string) => {
    for (const r of rows) turns.push({ at: new Date(r.createdAt).getTime() || 0, who: who(r), role: r.role, text: String(r.content || "") });
  };
  try {
    if (exclude !== "team") add(await storage.getCoachAgentMessages(userId, 8), (r) => TEAM_ROLES[(r.specialist as TeamRole) || "head"]?.title ?? "Head Coach");
  } catch { /* table may be missing on old DBs */ }
  try { if (exclude !== "nutrition") add(await storage.getDietitianMessages(userId, 6), () => "Nutritionist"); } catch { /* */ }
  try { if (exclude !== "recovery") add(await storage.getRecoveryChatMessages(userId, 6), () => "Recovery Coach"); } catch { /* */ }
  const since = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const recent = turns.filter((t) => t.at >= since && t.text.trim() && !/^Your team couldn't be reached|^Connection issue|^I had trouble responding/.test(t.text)).sort((a, b) => a.at - b.at || (a.role === "user" ? -1 : 1)).slice(-10);
  if (!recent.length) return "";
  return [
    "RECENT CONVERSATIONS WITH THE REST OF THE TEAM (oldest first) — build on these; don't ask the athlete to repeat themselves:",
    ...recent.map((t) => `- [${new Date(t.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}] ${t.role === "user" ? `Athlete → ${t.who}` : t.who}: ${clip(t.text.replace(/\s+/g, " "), 220)}`),
  ].join("\n");
}

export interface TeamBriefOptions {
  channel?: TeamChannel;
  /** Skip the cross-team conversation log (e.g. one-shot generators). */
  includeTeamLog?: boolean;
}

/** The shared athlete brief: memory + live signals + today's plan + team log. */
export async function buildTeamBrief(userId: string, opts: TeamBriefOptions = {}): Promise<string> {
  await ensureFreshMemory(userId);
  const [memory, live, plan, log] = await Promise.all([
    buildMemoryContext(userId).catch(() => ""),
    describeLiveSignals(userId),
    getTodaysPlan(userId).then(describePlan),
    opts.includeTeamLog === false ? Promise.resolve("") : describeTeamLog(userId, opts.channel ?? "none"),
  ]);
  return [memory, live, plan, log].filter(Boolean).join("\n\n");
}

/** Convenience: preamble + persona tone + brief, ready to prepend to a surface's own instructions. */
export async function buildTeamSystemPrompt(userId: string, role: TeamRole, opts: TeamBriefOptions = {}): Promise<string> {
  const [profile, brief] = await Promise.all([
    storage.getUserProfile(userId).catch(() => undefined),
    buildTeamBrief(userId, opts),
  ]);
  const tone = buildToneModifier(profile?.motivationStyle, profile?.coachStyle);
  return [teamPreamble(role), tone, brief ? `WHAT THE TEAM KNOWS ABOUT THIS ATHLETE:\n${brief}` : "WHAT THE TEAM KNOWS: nothing logged yet — ask a couple of quick questions before giving specific advice."]
    .filter(Boolean).join("\n\n");
}

