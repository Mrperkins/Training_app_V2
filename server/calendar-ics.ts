/**
 * server/calendar-ics.ts
 *
 * ICS-feed generator. Renders the user's training schedule as an iCalendar feed served at /api/calendar/:token.
 */

import type { CoachSession } from "@shared/schema";

const TYPE_LABELS: Record<string, string> = {
  online: "Virtual Training",
  inperson: "In-Person Training",
  virtual_training: "Virtual Training",
  inperson_training: "In-Person Training",
  checkin: "Check-In",
  onboarding: "Onboarding",
  consultation: "Consultation",
};

function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? "Coaching Session";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function fmtIcsDateUtc(d: Date): string {
  return (
    `${d.getUTCFullYear()}` +
    `${pad2(d.getUTCMonth() + 1)}` +
    `${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}` +
    `${pad2(d.getUTCMinutes())}` +
    `${pad2(d.getUTCSeconds())}Z`
  );
}

function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

// RFC 5545 line folding: wrap each logical content line to <=75 octets;
// continuation lines start with a single space. We use a UTF-8 byte length
// approximation by splitting at safe character boundaries.
function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const out: string[] = [];
  let i = 0;
  let first = true;
  while (i < line.length) {
    const max = first ? 75 : 74;
    const chunk = line.slice(i, i + max);
    out.push(first ? chunk : ` ${chunk}`);
    i += max;
    first = false;
  }
  return out.join("\r\n");
}

function joinLines(lines: string[]): string {
  return lines.map(foldLine).join("\r\n");
}
export interface SessionEventOpts {
  session: CoachSession;
  // Counterpart name shown in the SUMMARY (e.g. coach name when the
  // calendar event is for the athlete, athlete name when for the coach).
  counterpartName: string;
  // Absolute origin (e.g. https://app.example.com) used for the back-link
  // in DESCRIPTION and the URL property when no meeting URL is set.
  appUrl: string;
}

// Builds a single VEVENT block for one coach session. Returns null when the
// session has no scheduledAt (it can't be put on a calendar yet).
//
// UID is stable across reschedules — same session id, same UID — so calendar
// clients update the existing event in place rather than duplicating it.
export function buildSessionVEvent(opts: SessionEventOpts): string | null {
  const { session, counterpartName, appUrl } = opts;
  if (!session.scheduledAt) return null;

  const start = new Date(session.scheduledAt);
  if (isNaN(start.getTime())) return null;
  const dur = session.durationMinutes ?? 60;
  const end = new Date(start.getTime() + dur * 60_000);

  const uid = `volt-session-${session.id}@volt.app`;
  const dtstamp = fmtIcsDateUtc(new Date());
  const dtstart = fmtIcsDateUtc(start);
  const dtend = fmtIcsDateUtc(end);

  // SEQUENCE bumps when the scheduled time moves. Many clients also use
  // DTSTAMP to decide whether to refresh; we provide both.
  const SEQ_ANCHOR = Date.UTC(2020, 0, 1);
  const sequence = Math.max(
    0,
    Math.floor((start.getTime() - SEQ_ANCHOR) / 60_000),
  );

  const isCancelled =
    session.status === "cancelled" || session.status === "declined";
  const status = isCancelled ? "CANCELLED" : "CONFIRMED";

  const titleType = typeLabel(session.type);
  const summary = counterpartName
    ? `${titleType}: ${counterpartName}`
    : titleType;

  const descParts: string[] = [];
  if (counterpartName) descParts.push(`With ${counterpartName}`);
  if (session.meetingUrl) descParts.push(`Meeting link: ${session.meetingUrl}`);
  if (session.location) descParts.push(`Location: ${session.location}`);
  if (session.note) descParts.push(`Note: ${session.note}`);
  descParts.push(`Manage in Aithos.Fit: ${appUrl}/schedule`);
  const description = descParts.map(escapeText).join("\\n");

  const url = session.meetingUrl ?? `${appUrl}/schedule`;

  const lines: string[] = [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${dtstart}`,
    `DTEND:${dtend}`,
    `SEQUENCE:${sequence}`,
    `STATUS:${status}`,
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${description}`,
  ];
  if (session.location) lines.push(`LOCATION:${escapeText(session.location)}`);
  lines.push(`URL:${url}`);
  lines.push("END:VEVENT");

  return joinLines(lines);
}
export interface CalendarOpts {
  events: string[]; // pre-built VEVENT blocks
  method?: "PUBLISH" | "REQUEST" | "CANCEL";
  calendarName?: string;
}
export function wrapCalendar(opts: CalendarOpts): string {
  const { events, method = "PUBLISH", calendarName = "Aithos.Fit Coaching Sessions" } =
    opts;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Aithos.Fit//Schedule//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    `X-WR-CALNAME:${escapeText(calendarName)}`,
  ];
  const folded = lines.map(foldLine).join("\r\n");
  return `${folded}\r\n${events.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
}

// Convenience: build a complete .ics text for a single session.
export function buildSingleSessionIcs(opts: SessionEventOpts): string | null {
  const ev = buildSessionVEvent(opts);
  if (!ev) return null;
  const cancelled =
    opts.session.status === "cancelled" || opts.session.status === "declined";
  return wrapCalendar({
    events: [ev],
    method: cancelled ? "CANCEL" : "PUBLISH",
    calendarName: `Aithos.Fit — ${typeLabel(opts.session.type)}`,
  });
}

// Convenience: build a feed of multiple sessions for a single user.
export function buildSessionsFeedIcs(
  sessions: SessionEventOpts[],
  calendarName = "Aithos.Fit Coaching Sessions",
): string {
  const events: string[] = [];
  for (const s of sessions) {
    const ev = buildSessionVEvent(s);
    if (ev) events.push(ev);
  }
  return wrapCalendar({ events, method: "PUBLISH", calendarName });
}
