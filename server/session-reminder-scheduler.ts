/**
 * server/session-reminder-scheduler.ts
 *
 * Background scheduler that emits session-reminder notifications on the cadence defined in the user's reminder settings (24h/60m intervals).
 */

import { log } from "./index";
import { storage } from "./storage";
import { authStorage } from "./replit_integrations/auth/storage";
import type { CoachSession } from "@shared/schema";

const TYPE_LABELS: Record<string, string> = {
  checkin: "check-in",
  virtual_training: "virtual training session",
  inperson_training: "in-person training session",
  online: "online session",
  inperson: "in-person session",
  onboarding: "onboarding call",
  consultation: "consultation",
};

function parseIntervals(raw: string | undefined): number[] {
  // SESSION_REMINDER_INTERVALS_MINUTES, comma-separated, e.g. "1440,60".
  // Defaults to 24h + 1h before the session.
  const fallback = [1440, 60];
  if (!raw) return fallback;
  const parsed = raw
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  return parsed.length ? parsed : fallback;
}

const INTERVALS_MIN = parseIntervals(process.env.SESSION_REMINDER_INTERVALS_MINUTES);
const TICK_MS = Number.parseInt(
  process.env.SESSION_REMINDER_TICK_MS || `${5 * 60 * 1000}`,
  10,
);

function describeInterval(minutes: number): string {
  if (minutes >= 1440 && minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? "in 24 hours" : `in ${days} days`;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "in 1 hour" : `in ${hours} hours`;
  }
  return `in ${minutes} minutes`;
}

function formatWhen(date: Date): string {
  return date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

async function getCoachDisplayName(coachUserId: string): Promise<string> {
  try {
    const profile = await storage.getCoachProfile(coachUserId);
    if (profile?.businessName) return profile.businessName;
    const user = await authStorage.getUser(coachUserId);
    if (user) {
      const name = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
      if (name) return name;
      if (user.email) return user.email;
    }
  } catch {
    /* fall through */
  }
  return "Your coach";
}

async function sendEmailReminder(
  toEmail: string,
  subject: string,
  body: string,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // Email infrastructure not configured in this environment — log a preview
    // so the dev console still shows that a reminder would have been emailed.
    log(`session-reminder: email preview to=${toEmail} subject="${subject}"`, "session-reminder");
    return;
  }
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM || "Aithos.Fit <sessions@aithos.fit>",
        to: toEmail,
        subject,
        text: body,
      }),
    });
  } catch (e) {
    log(`session-reminder: email send failed (${(e as Error).message})`, "session-reminder");
  }
}

async function dispatchReminder(
  session: CoachSession,
  intervalMin: number,
): Promise<boolean> {
  if (!session.scheduledAt) return false;
  const intervalKey = String(intervalMin);

  // Atomic dedupe: only the first scheduler run that wins this update will
  // get a row back. Subsequent runs (or parallel app instances) get undefined
  // and skip notification dispatch.
  const claimed = await storage.markCoachSessionReminderSent(session.id, intervalKey);
  if (!claimed) return false;

  const scheduledAt = new Date(session.scheduledAt);
  const coachName = await getCoachDisplayName(session.coachUserId);
  const typeLabel = TYPE_LABELS[session.type] || "session";
  const whenLabel = describeInterval(intervalMin);
  const whenDetail = formatWhen(scheduledAt);
  const message = `Reminder: your ${typeLabel} with ${coachName} starts ${whenLabel} (${whenDetail}).`;

  // The in-app notification is the source of truth, so its failure must
  // release the dedupe marker — otherwise a transient DB hiccup would
  // permanently suppress this reminder.
  try {
    await storage.createClientNotification({
      userId: session.athleteUserId,
      type: "session_reminder",
      message,
      link: "/sessions",
      payload: {
        sessionId: session.id,
        type: session.type,
        intervalMinutes: intervalMin,
        scheduledAt: scheduledAt.toISOString(),
      },
    });
  } catch (e) {
    log(
      `session-reminder: notification create failed session=${session.id}: ${(e as Error).message} — releasing dedupe marker`,
      "session-reminder",
    );
    try {
      await storage.unmarkCoachSessionReminderSent(session.id, intervalKey);
    } catch (rollbackErr) {
      log(
        `session-reminder: rollback failed session=${session.id} interval=${intervalKey}: ${(rollbackErr as Error).message}`,
        "session-reminder",
      );
    }
    return false;
  }

  // Email is best-effort — a failed send must NOT undo the dedupe marker
  // (otherwise we'd spam the in-app inbox on every tick).
  try {
    const athlete = await authStorage.getUser(session.athleteUserId);
    if (athlete?.email) {
      const subject = `[Aithos.Fit] Reminder: ${typeLabel} ${whenLabel}`;
      const lines = [
        `Hi${athlete.firstName ? " " + athlete.firstName : ""},`,
        "",
        message,
      ];
      if (session.meetingUrl) lines.push("", `Join: ${session.meetingUrl}`);
      if (session.location) lines.push("", `Where: ${session.location}`);
      if (session.note) lines.push("", `Note from your coach: ${session.note}`);
      lines.push("", "— Aithos.Fit");
      await sendEmailReminder(athlete.email, subject, lines.join("\n"));
    }
  } catch (e) {
    log(
      `session-reminder: email dispatch failed session=${session.id}: ${(e as Error).message}`,
      "session-reminder",
    );
  }

  log(
    `session-reminder: dispatched ${intervalKey}m notice for session=${session.id} athlete=${session.athleteUserId}`,
    "session-reminder",
  );
  return true;
}
export async function runSessionReminderSweep(now: Date = new Date()): Promise<number> {
  if (INTERVALS_MIN.length === 0) return 0;
  const maxIntervalMin = Math.max(...INTERVALS_MIN);
  // Look at every confirmed session whose start falls between now and the
  // furthest reminder window. This is small enough to scan in a single query.
  const from = now;
  const to = new Date(now.getTime() + maxIntervalMin * 60_000);
  const sessions = await storage.getUpcomingSessionsForReminder(from, to);

  let dispatched = 0;
  for (const session of sessions) {
    if (!session.scheduledAt) continue;
    const minutesUntil = (new Date(session.scheduledAt).getTime() - now.getTime()) / 60_000;
    if (minutesUntil <= 0) continue;
    for (const intervalMin of INTERVALS_MIN) {
      // Fire whenever we're inside the lead-time window. The dedupe column
      // guarantees a given (session, interval) pair only triggers once even
      // if multiple ticks fall inside the window.
      if (minutesUntil > intervalMin) continue;
      try {
        const beforeSent = (session.remindersSent ?? []).includes(String(intervalMin));
        if (beforeSent) continue;
        // Only count when dispatch actually happened — dispatchReminder
        // returns false on dedupe race losses or notification failures, so
        // the metric reflects user-visible reminders, not attempted ones.
        const sent = await dispatchReminder(session, intervalMin);
        if (sent) dispatched += 1;
      } catch (e) {
        log(
          `session-reminder: dispatch error session=${session.id} interval=${intervalMin}: ${(e as Error).message}`,
          "session-reminder",
        );
      }
    }
  }
  if (dispatched > 0) {
    log(
      `session-reminder: swept ${sessions.length} upcoming sessions, dispatched ${dispatched} reminders`,
      "session-reminder",
    );
  }
  return dispatched;
}

let intervalHandle: NodeJS.Timeout | null = null;
export function startSessionReminderScheduler(intervalMs: number = TICK_MS): void {
  if (intervalHandle) return;
  if (process.env.NODE_ENV === "test") return;
  log(
    `session-reminder: scheduler starting (every ${Math.round(intervalMs / 60000)}m, intervals=${INTERVALS_MIN.join(",")}m)`,
    "session-reminder",
  );
  setTimeout(
    () =>
      runSessionReminderSweep().catch((e) =>
        log(`session-reminder: initial sweep failed ${e.message}`, "session-reminder"),
      ),
    45 * 1000,
  );
  intervalHandle = setInterval(() => {
    runSessionReminderSweep().catch((e) =>
      log(`session-reminder: sweep failed ${e.message}`, "session-reminder"),
    );
  }, intervalMs);
}
export function stopSessionReminderScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
