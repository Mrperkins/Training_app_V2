/**
 * server/coach-briefing-service.ts
 *
 * Generates the daily coach-facing client briefing (training, recovery, nutrition, risk highlights). Consumed by the coach dashboard.
 */

import { userDayKey } from "./local-day";
import { storage } from "./storage";
import { openai } from "./replit_integrations/image/client";
import type { CoachBriefing } from "@shared/schema";
import { goalLabelOf } from "@shared/training-goals";

const DAY_MS = 24 * 60 * 60 * 1000;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function buildRosterSummary(coachUserId: string) {
  const clients = await storage.getCoachClients(coachUserId);
  const summary = await Promise.all(clients.map(async (c) => {
    const profile = await storage.getUserProfile(c.clientUserId);
    const checks = await storage.getDailyCheckIns(c.clientUserId);
    const latest = checks[0];
    // A pain report stays open until it is resolved, whatever the last check-in says.
    const pain = (await storage.getActivePainReports(c.clientUserId).catch(() => []))[0];
    const logs = await storage.getAllWorkoutLogs(c.clientUserId);
    const lastLog = logs[0];
    const lastTs = lastLog?.completedAt ? new Date(lastLog.completedAt).getTime() : 0;
    const daysSince = lastTs ? Math.floor((Date.now() - lastTs) / DAY_MS) : null;
    const last30Logs = logs.filter(l => l.completedAt && Date.now() - new Date(l.completedAt).getTime() < 30 * DAY_MS);
    const adherence = Math.min(100, Math.round((last30Logs.length / 12) * 100));
    return {
      name: profile?.name || "Unnamed",
      // Her training goal, not the calorie bucket ("gain_muscle" for a powerlifter).
      goal: goalLabelOf(profile),
      pathway: profile?.pathway || "—",
      daysSinceLastWorkout: daysSince,
      adherencePct: adherence,
      latestSleep: latest?.sleepHours || null,
      latestStress: latest?.stressLevel || null,
      latestSoreness: latest?.sorenessLevel || null,
      painLocation: pain ? `${pain.location} ${pain.severity}/10` : latest?.painLocation || null,
    };
  }));
  return summary;
}

/**
 * The briefing text, and whether it is one (`ok`). A failed or empty model
 * call is not a briefing: it used to be stored as the day's briefing, so a
 * brief outage at 6 am left "Briefing temporarily unavailable" on the coach's
 * dashboard until midnight, and a Refresh during an outage replaced a good
 * briefing with it.
 */
async function generateBriefingText(roster: any[]): Promise<{ text: string; ok: boolean }> {
  if (roster.length === 0) {
    return { ok: true, text: "No clients on roster yet. Once you add clients, Aithōs will write a daily briefing covering priority client, today's actions, and a strategic insight." };
  }
  const summary = roster.map(c =>
    `${c.name} — ${c.goal}, adherence ${c.adherencePct}%, last workout ${c.daysSinceLastWorkout ?? "never"}d ago, sleep ${c.latestSleep ?? "—"}h, stress ${c.latestStress ?? "—"}/5${c.painLocation ? `, PAIN: ${c.painLocation}` : ""}`
  ).join("\n");
  const dayName = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const fallback = `Briefing temporarily unavailable. Roster snapshot: ${roster.length} active client${roster.length === 1 ? "" : "s"}, ${roster.filter(c => c.painLocation).length} flagged with pain reports.`;
  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.1",
      messages: [
        { role: "system", content: "You are Aithos AI, a strength coach's intelligent assistant. Generate a concise morning briefing for the trainer. Format as exactly 3 short labeled paragraphs separated by blank lines: 'PRIORITY CLIENT:', 'TODAY'S ACTIONS:' (2-3 specific items), 'STRATEGIC INSIGHT:' (one observation). Be direct, no fluff. Under 180 words total." },
        { role: "user", content: `Today is ${dayName}. Generate the trainer's morning briefing based on this client roster:\n\n${summary}` },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim();
    return text ? { ok: true, text } : { ok: false, text: fallback };
  } catch {
    return { ok: false, text: fallback };
  }
}

/** A briefing row, or (`unavailable`) a snapshot that was not stored because no briefing could be written. */
export type BriefingResult = CoachBriefing & { unavailable?: boolean };

export async function getOrGenerateBriefing(coachUserId: string, force = false): Promise<BriefingResult> {
  // The coach's own day, so the morning briefing rolls over at their midnight.
  const date = await userDayKey(coachUserId);
  const existing = await storage.getCoachBriefingForDate(coachUserId, date);
  // A stored briefing is only good while the roster it describes still
  // matches: a client who joins (or leaves) after this morning's briefing
  // would otherwise be missing until tomorrow.
  const existingMatches = existing
    ? (Array.isArray(existing.rosterSnapshot) ? (existing.rosterSnapshot as unknown[]).length : -1)
      === (await storage.getCoachClients(coachUserId)).length
    : false;
  if (!force && existing && existingMatches) return existing;
  const roster = await buildRosterSummary(coachUserId);
  const { text, ok } = await generateBriefingText(roster);
  if (!ok) {
    // Keep today's briefing while it still describes her roster (Refresh
    // during an outage); otherwise show the snapshot without storing it, so
    // the next load tries again. An out-of-date one ("No clients on roster
    // yet" after her first client joined) is not shown as current.
    if (existing && existingMatches) return { ...existing, unavailable: true };
    return { id: 0, coachUserId, briefingDate: date, body: text, rosterSnapshot: roster, generatedAt: null, unavailable: true };
  }
  return storage.upsertCoachBriefing({
    coachUserId,
    briefingDate: date,
    body: text,
    rosterSnapshot: roster,
  });
}
