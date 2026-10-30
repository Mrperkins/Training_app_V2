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
import { consecutiveLowEaDays, describeSafety, safetyConstraints, type SafetyConstraint } from "@shared/coach-safety";
import { labelForLocation } from "./pain-triage";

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
    if (!p?.recommendedCalories) {
      out.push(`- nutrition targets: not set yet (no height/weight/goal on file) — don't quote calorie or macro targets; suggest setting them in the profile`);
    }
    if (ctx.activeSupplements?.length) out.push(`- supplements: ${ctx.activeSupplements.filter((s: any) => s.isActive !== false).map((s: any) => s.name).slice(0, 8).join(", ")}`);
    if (ctx.recentPainReports?.length) out.push(`- pain reports in last 14 days: ${ctx.recentPainReports.length}`);
    if (ctx.cyclePhase) out.push(`- cycle phase: ${ctx.cyclePhase}`);
    // Specialist tool results the whole team should know about.
    const lab: any = ctx.latestLabReport;
    if (lab && lab.status === "confirmed") {
      const changes = (lab.changeSummary?.items ?? []).slice(0, 4)
        .map((i: any) => `${i.label} ${i.from ?? "—"} → ${i.to ?? "—"}`).join("; ");
      out.push(`- latest lab (${String(lab.type).replace(/_/g, " ")}${lab.testDate ? `, ${lab.testDate}` : ""})${changes ? `: ${changes}` : ""}`);
    }
    try {
      const audits = (await storage.getVideoAuditsForAthlete(userId))
        .filter((a: any) => (a.status === "ready" || a.status === "sent") && a.reportJson)
        .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      const a: any = audits[0];
      if (a) {
        const r = a.coachReportJson ?? a.reportJson;
        const cues = Array.isArray(r?.cues) ? r.cues.slice(0, 2).join("; ") : "";
        out.push(`- latest form check (${a.exerciseName}, ${new Date(a.createdAt).toDateString()}): ${clip(String(r?.summary ?? ""), 160)}${cues ? ` Cues: ${cues}` : ""}`);
      }
    } catch { /* best-effort */ }
    return out.length ? `LIVE SIGNALS:\n${out.join("\n")}` : "";
  } catch {
    return "";
  }
}

/**
 * Deterministic safety constraints for this athlete (see shared/coach-safety).
 * Computed from logged data, never by the model.
 */
export async function getSafetyConstraints(userId: string): Promise<SafetyConstraint[]> {
  try {
    const [profile, snaps, pains, bios] = await Promise.all([
      storage.getUserProfile(userId).catch(() => undefined),
      storage.getEnergyAvailabilitySnapshots(userId, 14).catch(() => []),
      storage.getPainReports(userId).catch(() => [] as any[]),
      storage.getBiometricsForUser(userId, new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10)).catch(() => [] as any[]),
    ]);
    const p: any = profile ?? {};
    const now = Date.now();
    let weeksPostpartum: number | null = null;
    if (p.postpartumStartDate) {
      const t = Date.parse(`${p.postpartumStartDate}T00:00:00`);
      if (Number.isFinite(t) && t <= now) weeksPostpartum = Math.floor((now - t) / (7 * 86_400_000));
    }
    let isPregnant = false;
    if (p.dueDate && p.pathway === "intrapartum") {
      const t = Date.parse(`${p.dueDate}T00:00:00`);
      isPregnant = Number.isFinite(t) && t > now - 14 * 86_400_000;
    }
    const since = now - 14 * 86_400_000;
    const flagged = (pains as any[])
      .filter((r) => r.outcome === "see_professional" && !r.resolvedAt && new Date(r.createdAt).getTime() >= since)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
    const latestBio = (bios as any[])
      .filter((b) => b.restingHrBpm != null)
      .sort((a, b) => String(b.recordedDate).localeCompare(String(a.recordedDate)))[0];
    const recentBio = latestBio && Date.parse(`${latestBio.recordedDate}T00:00:00`) >= now - 3 * 86_400_000 ? latestBio : null;
    const constraints = safetyConstraints({
      lowEaConsecutiveDays: consecutiveLowEaDays(snaps as any[]),
      latestEaTier: (snaps as any[])[0]?.tier ?? null,
      latestEa: (snaps as any[])[0]?.ea ?? null,
      weeksPostpartum,
      isPregnant,
      restingHrBpm: recentBio?.restingHrBpm ?? null,
      painRedFlag: flagged ? { locationLabel: labelForLocation(flagged.location), flags: flagged.modificationsApplied?.redFlags ?? [] } : null,
    });
    // Audit: a stop-level safety hold applied to the coaches.
    for (const c of constraints.filter((x) => x.severity === "stop")) {
      void import("./plan-change-log").then(({ logPlanChange }) => logPlanChange({
        userId, domain: "safety", rule: c.id, dedupeHours: 24,
        change: c.id === "pain_red_flag" ? "Coaches told not to load the flagged area; in-person assessment advised" : "Coaches told: no calorie deficit; weight loss paused",
        trigger: { rule: c.rule },
      }));
    }
    return constraints;
  } catch (e) {
    console.error("[team] safety constraints failed:", (e as Error).message);
    return [];
  }
}

const SOURCE_FOR_CHANNEL: Partial<Record<TeamChannel, string | null>> = {
  team: null, nutrition: "dietitian", recovery: "recovery",
};
const FAILURE_RE = /^Your team couldn't be reached|^Connection issue|^I had trouble responding/;
const titleOf = (s?: string | null) => TEAM_ROLES[(s as TeamRole) || "head"]?.title ?? "Head Coach";

/**
 * What the athlete recently discussed with the team. Every conversation —
 * team chat, the Nutritionist's and Recovery Coach's workspace chats, and the
 * post-workout debrief — lives in ONE stored thread (coach_agent_messages);
 * the calling channel's own turns are skipped because they are already in its
 * model history.
 */
async function describeTeamLog(userId: string, exclude: TeamChannel): Promise<string> {
  let rows: any[] = [];
  try { rows = await storage.getCoachAgentMessages(userId, 30); } catch { return ""; }
  const skip = exclude in SOURCE_FOR_CHANNEL ? SOURCE_FOR_CHANNEL[exclude] : undefined;
  const since = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const recent = rows
    .filter((r) => (skip === undefined || (r.source ?? null) !== skip))
    .filter((r) => new Date(r.createdAt).getTime() >= since && String(r.content || "").trim() && !FAILURE_RE.test(r.content))
    .slice(-12);
  if (!recent.length) return "";
  const where = (src?: string | null) => (src === "dietitian" ? " (meal-plan chat)" : src === "recovery" ? " (recovery chat)" : src === "debrief" ? " (post-workout debrief)" : "");
  return [
    "RECENT CONVERSATIONS WITH THE TEAM (oldest first) — build on these; don't ask the athlete to repeat themselves:",
    ...recent.map((r) => {
      const d = new Date(r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      const who = titleOf(r.specialist);
      const text = clip(String(r.content).replace(/\s+/g, " "), 220);
      return r.role === "user" ? `- [${d}] Athlete → ${who}${where(r.source)}: ${text}` : `- [${d}] ${who}${where(r.source)}: ${text}`;
    }),
  ].join("\n");
}

/** Record a specialist-workspace turn in the one shared team thread. */
export async function mirrorToTeamThread(
  userId: string, role: "user" | "assistant", content: string, specialist: TeamRole, source: "dietitian" | "recovery" | "debrief",
): Promise<void> {
  const text = content.trim();
  if (!text || FAILURE_RE.test(text)) return;
  try {
    await storage.addCoachAgentMessage({ userId, role, content: text, specialist, source, action: null });
  } catch (e) {
    console.error("[team] mirror failed:", (e as Error).message);
  }
}

/**
 * Team-chat exchanges led by the given specialists (user turn + reply), so a
 * specialist workspace shows — and its model sees — what the athlete already
 * discussed with that specialist in the team chat.
 */
export async function teamChatTurnsFor(userId: string, specialists: TeamRole[], limit = 40): Promise<Array<{ id: number; role: "user" | "assistant"; content: string; createdAt: Date; specialist: string | null }>> {
  let rows: any[] = [];
  try { rows = await storage.getCoachAgentMessages(userId, limit); } catch { return []; }
  const out: any[] = [];
  rows.forEach((r, i) => {
    if (r.source || r.role !== "assistant" || !specialists.includes(r.specialist) || FAILURE_RE.test(r.content)) return;
    const prev = rows[i - 1];
    if (prev && prev.role === "user" && !prev.source) out.push(prev);
    out.push(r);
  });
  return out.map((r) => ({ id: r.id, role: r.role, content: r.content, createdAt: r.createdAt, specialist: r.specialist ?? null }));
}

export interface TeamBriefOptions {
  channel?: TeamChannel;
  /** Skip the cross-team conversation log (e.g. one-shot generators). */
  includeTeamLog?: boolean;
}

/** The shared athlete brief: memory + live signals + today's plan + team log. */
export async function buildTeamBrief(userId: string, opts: TeamBriefOptions = {}): Promise<string> {
  await ensureFreshMemory(userId);
  const [safety, memory, live, plan, log] = await Promise.all([
    getSafetyConstraints(userId).then(describeSafety),
    buildMemoryContext(userId).catch(() => ""),
    describeLiveSignals(userId),
    getTodaysPlan(userId).then(describePlan),
    opts.includeTeamLog === false ? Promise.resolve("") : describeTeamLog(userId, opts.channel ?? "none"),
  ]);
  return [safety, memory, live, plan, log].filter(Boolean).join("\n\n");
}

/** Convenience: preamble + persona tone + brief, ready to prepend to a surface's own instructions. */
export async function buildTeamSystemPrompt(userId: string, role: TeamRole, opts: TeamBriefOptions = {}): Promise<string> {
  const [profile, brief, brand] = await Promise.all([
    storage.getUserProfile(userId).catch(() => undefined),
    buildTeamBrief(userId, opts),
    import("./white-label").then((m) => m.teamBrandFor(userId)).catch(() => null),
  ]);
  const tone = buildToneModifier(profile?.motivationStyle, profile?.coachStyle);
  return [teamPreamble(role, brand), tone, brief ? `WHAT THE TEAM KNOWS ABOUT THIS ATHLETE:\n${brief}` : "WHAT THE TEAM KNOWS: nothing logged yet — ask a couple of quick questions before giving specific advice."]
    .filter(Boolean).join("\n\n");
}

