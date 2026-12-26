/**
 * client/src/pages/coach-schedule.tsx
 *
 * Page: Coach Schedule. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link } from "wouter";
import { Calendar, Video, MapPin, X, ChevronLeft, ChevronRight, Plus, User, Pencil, CalendarClock, Settings, Trash2, Heart, AlertTriangle, ShieldAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { C, Ic, Label, tint, Dots } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  EVENT_TYPES,
  type EventTypeKey,
  normalizeType,
  STATUS_LABELS,
  STATUS_COLORS,
  startOfMonth,
  endOfMonth,
  addMonths,
  sameDay,
  fmtTime,
  fmtDayLong,
  toLocalInputValue,
  buildCalendarDays,
  CalendarGrid,
  EventRow,
  AgendaList,
  CalendarSubscribeCard,
} from "@/lib/schedule-shared";

interface CoachSession {
  id: number;
  coachUserId: string;
  athleteUserId: string;
  athleteDisplayName?: string;
  type: string;
  status: string;
  scheduledAt: string | null;
  durationMinutes: number;
  meetingUrl: string | null;
  location: string | null;
  note: string | null;
  coachNotes: string | null;
  coachInitiated: boolean;
  createdAt: string | null;
  // Set when athlete has proposed a new time on a confirmed session
  // and the coach hasn't responded yet.
  proposedScheduledAt: string | null;
  proposedDurationMinutes: number | null;
  proposedNote: string | null;
}

interface CoachClientRow {
  id: number;
  clientUserId: string;
  displayName?: string;
  firstName?: string | null;
  lastName?: string | null;
  joinedAt?: string | null;
}

// Event-type metadata, status labels/colors, and date helpers live in
// `@/lib/schedule-shared` and are re-imported above so the athlete-side
// schedule page can render the same calendar.

// ─── Conflict (double-booking) helpers ──────────────────────────────────────
interface ConflictingSession {
  id: number;
  type: string;
  status: string;
  scheduledAt: string | null;
  durationMinutes: number;
  athleteUserId: string;
  athleteDisplayName?: string;
}
interface ConflictPayload {
  message: string;
  conflictingSessions: ConflictingSession[];
}

// apiRequest throws errors of the shape `${status}: ${responseText}` — peel off
// the status prefix and try to parse the body as our 409 conflict envelope.
function parseConflictError(message: string): ConflictPayload | null {
  const m = message.match(/^409:\s*([\s\S]*)$/);
  if (!m) return null;
  try {
    const body = JSON.parse(m[1]);
    if (body && body.conflict && Array.isArray(body.conflictingSessions)) {
      return { message: body.message ?? "Time conflict", conflictingSessions: body.conflictingSessions };
    }
  } catch { /* not JSON */ }
  return null;
}

function fmtConflictWhen(s: ConflictingSession): string {
  if (!s.scheduledAt) return "—";
  const start = new Date(s.scheduledAt);
  const end = new Date(start.getTime() + (s.durationMinutes ?? 60) * 60_000);
  const sameTimeOfDay = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${start.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${sameTimeOfDay(start)}–${sameTimeOfDay(end)}`;
}

function ConflictBanner({ payload }: { payload: ConflictPayload }) {
  return (
    <div
      data-testid="banner-schedule-conflict"
      style={{
        background: tint(C.crimson, 12),
        border: `1px solid ${tint(C.crimson, 32)}`,
        borderRadius: 10,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <span
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: C.crimson,
        }}
      >
        Time Conflict
      </span>
      <span style={{ fontSize: 12, color: C.t2, lineHeight: 1.4 }}>
        {payload.message}
      </span>
      {payload.conflictingSessions.map((c) => (
        <div
          key={c.id}
          data-testid={`text-conflict-session-${c.id}`}
          style={{
            fontSize: 12,
            color: C.t1,
            background: C.ink3,
            border: `1px solid ${C.seam}`,
            borderRadius: 6,
            padding: "6px 8px",
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <span style={{ fontWeight: 600 }}>
            {c.athleteDisplayName || "Athlete"} · {EVENT_TYPES[normalizeType(c.type)]?.label ?? c.type}
          </span>
          <span style={{ color: C.t3 }}>{fmtConflictWhen(c)}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Form schema ────────────────────────────────────────────────────────────
const VIRTUAL_TYPES_FORM = ["virtual_training", "onboarding", "consultation"] as const;
const eventFormSchema = z.object({
  athleteUserId: z.string().min(1, "Pick a client"),
  type: z.enum(["checkin", "virtual_training", "inperson_training", "onboarding", "consultation"]),
  scheduledAt: z.string().min(1, "Pick a date and time"),
  durationMinutes: z.coerce.number().int().min(5).max(480),
  meetingUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  location: z.string().optional(),
  note: z.string().optional(),
}).superRefine((val, ctx) => {
  if (val.type === "inperson_training" && !val.location?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["location"],
      message: "Location is required for in-person training",
    });
  }
  if ((VIRTUAL_TYPES_FORM as readonly string[]).includes(val.type)) {
    const url = val.meetingUrl?.trim() ?? "";
    if (!url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["meetingUrl"],
        message: "A meeting link is required for this event type",
      });
      return;
    }
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["meetingUrl"],
          message: "Link must start with http:// or https://",
        });
      }
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["meetingUrl"],
        message: "Must be a valid URL",
      });
    }
  }
});
type EventFormValues = z.infer<typeof eventFormSchema>;

// ─── Page ───────────────────────────────────────────────────────────────────
export default function CoachSchedulePage() {
  const [view, setView] = useState<"calendar" | "agenda">("calendar");
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  // Inline-expanded day in the calendar grid: tapping a day with events
  // opens a compact panel directly under that week-row. The full DayPanel
  // below is unchanged so coaches keep their familiar detail surface.
  const [expandedDay, setExpandedDay] = useState<Date | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPrefillDate, setCreatePrefillDate] = useState<Date | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Deep-link support: /coach/schedule?session=<id> from the command-center
  // inbox should auto-open that session's modal so the coach lands directly
  // on the Accept/Decline banner.
  const [deepLinkId, setDeepLinkId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const v = new URLSearchParams(window.location.search).get("session");
    const n = v ? parseInt(v, 10) : NaN;
    return Number.isNaN(n) ? null : n;
  });

  const deepLinkSessionQ = useQuery<CoachSession>({
    queryKey: ["/api/coach/sessions", deepLinkId],
    queryFn: async () => {
      const res = await fetch(`/api/coach/sessions/${deepLinkId}`, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
    enabled: deepLinkId != null,
  });

  useEffect(() => {
    if (deepLinkId == null) return;
    // Wait until the request has settled (success or error) so we don't
    // clear the query string prematurely on first render.
    if (deepLinkSessionQ.isFetching) return;

    const target = deepLinkSessionQ.data;
    if (target) {
      if (target.scheduledAt) {
        const d = new Date(target.scheduledAt);
        setCursor(startOfMonth(d));
        setSelectedDay(d);
      }
      setSelectedSessionId(target.id);
    }
    // Clear the ?session=… param either way so a refresh doesn't loop on
    // a missing/forbidden id, and reset deep-link state.
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("session");
      window.history.replaceState({}, "", url.pathname + (url.search ? url.search : ""));
    }
    setDeepLinkId(null);
  }, [deepLinkId, deepLinkSessionQ.data, deepLinkSessionQ.isFetching]);

  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(cursor);
  // Pad the calendar to align Sunday-start grid + show overflow days
  const gridStart = new Date(monthStart);
  gridStart.setDate(monthStart.getDate() - monthStart.getDay());
  const gridEnd = new Date(monthEnd);
  gridEnd.setDate(monthEnd.getDate() + (6 - monthEnd.getDay()));

  const sessionsQ = useQuery<CoachSession[]>({
    queryKey: ["/api/coach/sessions", { from: gridStart.toISOString(), to: gridEnd.toISOString() }],
    queryFn: async () => {
      const url = `/api/coach/sessions?from=${encodeURIComponent(gridStart.toISOString())}&to=${encodeURIComponent(gridEnd.toISOString())}`;
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
  });

  const sessions = sessionsQ.data ?? [];

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, CoachSession[]>();
    for (const s of sessions) {
      if (!s.scheduledAt) continue;
      if (s.status === "declined") continue; // hide declined from calendar visualization
      const d = new Date(s.scheduledAt);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(s);
    }
    // Sort each day chronologically
    map.forEach((arr) => {
      arr.sort((a: CoachSession, b: CoachSession) =>
        new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime(),
      );
    });
    return map;
  }, [sessions]);

  function dayKey(d: Date) {
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }
  function eventsForDay(d: Date) {
    return sessionsByDay.get(dayKey(d)) ?? [];
  }

  const today = new Date();
  const selected = selectedDay ?? today;
  const selectedDayEvents = eventsForDay(selected);
  const selectedSession = selectedSessionId
    ? sessions.find((s) => s.id === selectedSessionId) ?? null
    : null;

  // Build days array for calendar grid
  const calendarDays: Date[] = [];
  for (let d = new Date(gridStart); d <= gridEnd; d.setDate(d.getDate() + 1)) {
    calendarDays.push(new Date(d));
  }

  function handlePrevMonth() {
    setCursor(addMonths(cursor, -1));
    setSelectedDay(null);
    setSelectedSessionId(null);
    setExpandedDay(null);
  }
  function handleNextMonth() {
    setCursor(addMonths(cursor, 1));
    setSelectedDay(null);
    setSelectedSessionId(null);
    setExpandedDay(null);
  }
  function handleToday() {
    const t = new Date();
    setCursor(startOfMonth(t));
    setSelectedDay(t);
    setSelectedSessionId(null);
    setExpandedDay(null);
  }
  function openCreateForDay(d: Date) {
    setCreatePrefillDate(d);
    setCreateOpen(true);
  }

  const monthLabel = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" }).toUpperCase();

  return (
    <div
      style={{ background: C.ink, minHeight: "100vh", color: C.t1, fontFamily: "var(--font-sans)" }}
      data-testid="page-coach-schedule"
    >
      <div className="max-w-lg mx-auto px-4 pt-6 pb-24" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <div>
            <Label>SCHEDULE</Label>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 36,
                lineHeight: 0.95,
                letterSpacing: "-0.01em",
                color: C.t1,
                marginTop: 6,
              }}
              data-testid="text-page-title"
            >
              CALENDAR
            </h1>
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 4, alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              data-testid="button-open-schedule-settings"
              title="Schedule settings"
              style={{
                background: C.ink2,
                color: C.t2,
                border: `1px solid ${C.seam}`,
                borderRadius: 8,
                padding: "10px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Settings style={{ width: 14, height: 14, strokeWidth: 2.2 }} />
            </button>
            <button
              type="button"
              onClick={() => { setCreatePrefillDate(selected); setCreateOpen(true); }}
              data-testid="button-new-event"
              style={{
                background: C.volt,
                color: C.ink,
                border: "none",
                borderRadius: 8,
                padding: "10px 14px",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 12,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Plus style={{ width: 14, height: 14, strokeWidth: 2.4 }} />
              New Event
            </button>
          </div>
        </div>

        {/* View toggle */}
        <div
          style={{
            display: "flex",
            background: C.ink3,
            borderRadius: 10,
            padding: 3,
            border: `1px solid ${C.seam}`,
          }}
        >
          {(["calendar", "agenda"] as const).map((v) => {
            const active = view === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                data-testid={`tab-view-${v}`}
                style={{
                  flex: 1,
                  padding: "8px 0",
                  borderRadius: 8,
                  border: "none",
                  background: active ? C.volt : "transparent",
                  color: active ? C.ink : C.t3,
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                }}
              >
                {v === "calendar" ? "Calendar" : "Agenda"}
              </button>
            );
          })}
        </div>

        {/* Month nav */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <button aria-label="Previous month"
            type="button"
            onClick={handlePrevMonth}
            data-testid="button-prev-month"
            style={navBtnStyle()}
          >
            <ChevronLeft style={{ width: 14, height: 14, color: C.t2 }} />
          </button>
          <button
            type="button"
            onClick={handleToday}
            data-testid="button-today"
            style={{
              ...navBtnStyle(),
              padding: "8px 14px",
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 13,
              letterSpacing: "0.1em",
              color: C.t1,
              flex: 1,
              maxWidth: 240,
            }}
          >
            {monthLabel}
          </button>
          <button aria-label="Next month"
            type="button"
            onClick={handleNextMonth}
            data-testid="button-next-month"
            style={navBtnStyle()}
          >
            <ChevronRight style={{ width: 14, height: 14, color: C.t2 }} />
          </button>
        </div>

        {/* Loading */}
        {sessionsQ.isLoading ? (
          <Skeleton className="h-72 w-full rounded-xl" />
        ) : view === "calendar" ? (
          <CalendarGrid
            cursor={cursor}
            calendarDays={calendarDays}
            today={today}
            selected={selected}
            eventsForDay={eventsForDay}
            onSelectDay={(d) => { setSelectedDay(d); setSelectedSessionId(null); }}
            expandedDay={expandedDay}
            onExpandDay={setExpandedDay}
            renderDayDetail={(d) => {
              // Compact in-grid summary of the day's events. Tapping a row
              // opens the full SessionDetailModal — same target as the
              // DayPanel below — so users get to detail in one tap from
              // the inline expansion as well.
              const evts = eventsForDay(d);
              if (evts.length === 0) return null;
              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{
                    display: "flex", justifyContent: "space-between",
                    alignItems: "baseline", marginBottom: 2,
                  }}>
                    <Label color={C.t3}>{fmtDayLong(d).toUpperCase()}</Label>
                    <span style={{ fontSize: 10, color: C.t4 }}>
                      {evts.length} event{evts.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {evts.map((e) => (
                    <EventRow
                      key={e.id}
                      session={e}
                      subtitleName={e.athleteDisplayName ?? "Athlete"}
                      onClick={() => setSelectedSessionId(e.id)}
                    />
                  ))}
                </div>
              );
            }}
          />
        ) : (
          <AgendaList
            sessions={sessions}
            emptyMessage="Nothing scheduled this week — schedule something."
            subtitleNameFor={(s) => s.athleteDisplayName ?? "Athlete"}
            onSelect={(s) => { setSelectedSessionId(s.id); setSelectedDay(s.scheduledAt ? new Date(s.scheduledAt) : null); }}
          />
        )}

        {/* Day detail panel (calendar mode) */}
        {view === "calendar" && (
          <DayPanel
            day={selected}
            events={selectedDayEvents}
            onSelect={(s) => setSelectedSessionId(s.id)}
            onAdd={() => openCreateForDay(selected)}
          />
        )}

        {/* Empty state for total month */}
        {!sessionsQ.isLoading && sessions.length === 0 && view === "agenda" && (
          <EmptyState onCreate={() => { setCreatePrefillDate(new Date()); setCreateOpen(true); }} />
        )}

        <CalendarSubscribeCard />

        {/* Task #271 — Weekly aerobic minutes (MICT 150–300 floor/ceil)
            with diabetic-gap warnings. Coaches can spot under-volume
            clients and HTN/T2D safety caps directly from the schedule. */}
        <AerobicOverviewCard />
      </div>

      {/* Detail modal */}
      {selectedSession && (
        <SessionDetailModal
          session={selectedSession}
          onClose={() => setSelectedSessionId(null)}
        />
      )}

      {/* Create modal */}
      {createOpen && (
        <CreateEventModal
          prefillDate={createPrefillDate}
          onClose={() => setCreateOpen(false)}
        />
      )}

      {/* Schedule Settings (Task #260) */}
      {settingsOpen && (
        <ScheduleSettingsSheet onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────
// `CalendarGrid`, `EventRow`, `AgendaList`, and date helpers are imported
// from `@/lib/schedule-shared` so the athlete-side calendar can reuse them.

function navBtnStyle() {
  return {
    background: C.ink2,
    border: `1px solid ${C.seam}`,
    borderRadius: 8,
    width: 36,
    height: 36,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  } as const;
}

function DayPanel({
  day,
  events,
  onSelect,
  onAdd,
}: {
  day: Date;
  events: CoachSession[];
  onSelect: (s: CoachSession) => void;
  onAdd: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: 18,
            color: C.t1,
            letterSpacing: "0.02em",
          }}
          data-testid="text-selected-day"
        >
          {fmtDayLong(day).toUpperCase()}
        </h2>
        <button
          type="button"
          onClick={onAdd}
          data-testid="button-add-day"
          style={{
            background: "transparent",
            border: `1px solid ${tint(C.volt, 30)}`,
            color: C.volt,
            borderRadius: 6,
            padding: "4px 10px",
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            cursor: "pointer",
            fontFamily: "var(--font-sans)",
          }}
        >
          + Add
        </button>
      </div>

      <DayBusyStrip events={events} onSelect={onSelect} />

      {events.length === 0 ? (
        <div
          data-testid="empty-day"
          style={{
            background: C.ink2,
            border: `1px dashed ${C.seam}`,
            borderRadius: 12,
            padding: 24,
            textAlign: "center",
            color: C.t4,
            fontSize: 13,
          }}
        >
          Nothing scheduled. Tap "+ Add" to book a session.
        </div>
      ) : (
        events.map((e) => (
          <EventRow
            key={e.id}
            session={e}
            subtitleName={e.athleteDisplayName ?? "Athlete"}
            onClick={() => onSelect(e)}
          />
        ))
      )}
    </div>
  );
}

// ─── Busy-time strip ────────────────────────────────────────────────────────
// Compact horizontal timeline that shades hours already taken by a
// non-cancelled / non-declined session so coaches can see conflicts at a
// glance before opening the create-event modal. Hovering a busy block shows
// the existing event's athlete + type + time; clicking opens that session's
// detail modal (via the same `onSelect` handler used by the day's event list).
function DayBusyStrip({
  events,
  onSelect,
}: {
  events: CoachSession[];
  onSelect: (s: CoachSession) => void;
}) {
  const busy = events.filter(
    (e) =>
      e.scheduledAt &&
      e.status !== "cancelled" &&
      e.status !== "declined",
  );

  if (busy.length === 0) {
    return (
      <div
        data-testid="day-busy-strip-free"
        style={{
          background: C.ink2,
          border: `1px solid ${C.seam}`,
          borderRadius: 10,
          padding: "10px 12px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          fontSize: 11,
          color: C.t4,
          fontFamily: "var(--font-sans)",
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 2,
            background: tint(C.emerald, 28),
            border: `1px solid ${C.emerald}`,
            flexShrink: 0,
          }}
        />
        Whole day is open.
      </div>
    );
  }

  // Display range — default 6 AM to 10 PM, expand to fully cover any
  // session that starts earlier or ends later.
  let startHour = 6;
  let endHour = 22;
  for (const e of busy) {
    const start = new Date(e.scheduledAt!);
    const startMin = start.getHours() * 60 + start.getMinutes();
    const endMin = startMin + (e.durationMinutes ?? 60);
    const sH = Math.floor(startMin / 60);
    const eH = Math.ceil(endMin / 60);
    if (sH < startHour) startHour = Math.max(0, sH);
    if (eH > endHour) endHour = Math.min(24, eH);
  }
  const totalMin = (endHour - startHour) * 60;

  // Hour ticks every 3 hours within range
  const ticks: number[] = [];
  for (let h = startHour; h <= endHour; h += 3) ticks.push(h);
  if (ticks[ticks.length - 1] !== endHour) ticks.push(endHour);

  const fmtHour = (h: number) => {
    const hr = h % 24;
    const ampm = hr < 12 ? "a" : "p";
    const display = hr % 12 === 0 ? 12 : hr % 12;
    return `${display}${ampm}`;
  };

  return (
    <div
      data-testid="day-busy-strip"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 10,
        padding: "10px 12px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span
          style={{
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            color: C.t5,
            fontFamily: "var(--font-sans)",
          }}
        >
          Busy Times
        </span>
        <span
          data-testid="text-busy-count"
          style={{
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: C.t4,
            fontFamily: "var(--font-sans)",
          }}
        >
          {busy.length} booked
        </span>
      </div>

      {/* Track + busy blocks */}
      <div style={{ position: "relative", height: 22, marginTop: 2 }}>
        {/* Base free track */}
        <div
          style={{
            position: "absolute",
            top: 6,
            left: 0,
            right: 0,
            height: 10,
            background: C.ink3,
            border: `1px solid ${C.seam}`,
            borderRadius: 4,
          }}
        />
        {/* Busy blocks */}
        {busy.map((e) => {
          const start = new Date(e.scheduledAt!);
          const startMin = start.getHours() * 60 + start.getMinutes();
          const dur = e.durationMinutes ?? 60;
          const offsetMin = startMin - startHour * 60;
          const leftPct = Math.max(0, (offsetMin / totalMin) * 100);
          const rawWidthPct = (dur / totalMin) * 100;
          const widthPct = Math.max(2, Math.min(100 - leftPct, rawWidthPct));
          const meta = EVENT_TYPES[normalizeType(e.type)];
          const end = new Date(start.getTime() + dur * 60_000);
          const title = `${e.athleteDisplayName ?? "Athlete"} · ${meta.label} · ${fmtTime(start)}–${fmtTime(end)}`;
          return (
            <button
              key={e.id}
              type="button"
              onClick={() => onSelect(e)}
              data-testid={`busy-block-${e.id}`}
              title={title}
              aria-label={title}
              style={{
                position: "absolute",
                top: 2,
                height: 18,
                left: `${leftPct}%`,
                width: `${widthPct}%`,
                background: tint(meta.color, 36),
                border: `1px solid ${meta.color}`,
                borderRadius: 4,
                cursor: "pointer",
                padding: 0,
                boxShadow: `0 0 0 1px ${C.ink2}`,
              }}
            />
          );
        })}
      </div>

      {/* Hour ticks */}
      <div style={{ position: "relative", height: 12 }}>
        {ticks.map((h) => {
          const leftPct = ((h - startHour) * 60 / totalMin) * 100;
          const isEdge = h === startHour || h === endHour;
          return (
            <span
              key={h}
              style={{
                position: "absolute",
                left: `${leftPct}%`,
                transform: isEdge
                  ? h === startHour
                    ? "translateX(0)"
                    : "translateX(-100%)"
                  : "translateX(-50%)",
                top: 0,
                fontSize: 9,
                color: C.t5,
                fontFamily: "var(--font-sans)",
                letterSpacing: "0.04em",
              }}
            >
              {fmtHour(h)}
            </span>
          );
        })}
      </div>

      {/* Compact text list — names + times of booked slots, also clickable */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 2 }}>
        {busy.map((e) => {
          const start = new Date(e.scheduledAt!);
          const dur = e.durationMinutes ?? 60;
          const end = new Date(start.getTime() + dur * 60_000);
          const meta = EVENT_TYPES[normalizeType(e.type)];
          return (
            <button
              key={e.id}
              type="button"
              onClick={() => onSelect(e)}
              data-testid={`busy-text-${e.id}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: "transparent",
                border: "none",
                padding: "2px 0",
                cursor: "pointer",
                textAlign: "left",
                color: C.t3,
                fontSize: 11,
                fontFamily: "var(--font-sans)",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 2,
                  background: meta.color,
                  flexShrink: 0,
                }}
              />
              <span style={{ color: C.t2, fontWeight: 600 }}>
                {fmtTime(start)}–{fmtTime(end)}
              </span>
              <span style={{ color: C.t4 }}>·</span>
              <span style={{ color: C.t3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {e.athleteDisplayName ?? "Athlete"} · {meta.short}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div
      data-testid="empty-state"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 32,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12,
        textAlign: "center",
      }}
    >
      <div
        style={{
          width: 48, height: 48, borderRadius: 12,
          background: tint(C.volt, 10),
          display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <Calendar style={{ width: 22, height: 22, color: C.volt, strokeWidth: 1.6 }} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            fontSize: 16,
            color: C.t1,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          Your calendar is clear
        </span>
        <span style={{ fontSize: 12, color: C.t4 }}>
          Schedule your first event to get started.
        </span>
      </div>
      <button
        type="button"
        onClick={onCreate}
        data-testid="button-empty-create"
        style={{
          background: C.volt,
          color: C.ink,
          border: "none",
          borderRadius: 8,
          padding: "10px 18px",
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <Plus style={{ width: 13, height: 13, strokeWidth: 2.4 }} />
        Schedule Event
      </button>
    </div>
  );
}

// ─── Task #271 — Aerobic Overview ───────────────────────────────────────────
// Coach-facing rollup of weekly MICT minutes per client. Sources data from
// /api/coach/aerobic-overview which folds the active cardio plan through
// summarizeWeeklyAerobic() so the floor (150 min) and ceiling (300 min)
// match the single source of truth in cardio-engine. T2D clients also
// surface a 48-hour gap warning when the plan leaves them with too few
// scattered sessions to keep glycemic control between bouts.
type AerobicWeek = {
  weekIndex: number;
  totalMinutes: number;
  sessionCount: number;
  meetsFloor: boolean;
  exceedsCeiling: boolean;
  diabeticGapRisk: boolean;
};
type AerobicClientRow = {
  clientUserId: string;
  displayName: string;
  hasHypertension: boolean;
  hasType2Diabetes: boolean;
  hrCapBpm: number | null;
  currentWeek: AerobicWeek | null;
  weeks: AerobicWeek[];
  hasActivePlan: boolean;
};
type AerobicOverview = {
  mictFloor: number;
  mictCeil: number;
  clients: AerobicClientRow[];
};

function AerobicOverviewCard() {
  const { data, isLoading } = useQuery<AerobicOverview>({
    queryKey: ["/api/coach/aerobic-overview"],
  });

  if (isLoading) {
    return <Skeleton className="h-40 w-full rounded-xl" />;
  }
  if (!data || data.clients.length === 0) return null;

  const flagged = data.clients.filter(c =>
    c.currentWeek && (
      !c.currentWeek.meetsFloor || c.currentWeek.diabeticGapRisk || c.hasHypertension || c.hasType2Diabetes
    )
  );
  const ordered = [
    ...flagged,
    ...data.clients.filter(c => !flagged.includes(c)),
  ];

  return (
    <div
      data-testid="card-aerobic-overview"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Heart style={{ width: 14, height: 14, color: C.emerald, strokeWidth: 1.8 }} />
          <span
            style={{
              fontSize: 11,
              color: C.t3,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontWeight: 700,
              fontFamily: "var(--font-sans)",
            }}
            data-testid="text-aerobic-overview-heading"
          >
            Aerobic Volume · This Week
          </span>
        </div>
        <span style={{ fontSize: 10, color: C.t4, letterSpacing: "0.06em" }} data-testid="text-aerobic-mict-band">
          MICT {data.mictFloor}–{data.mictCeil} min
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {ordered.map(c => (
          <AerobicClientRowView key={c.clientUserId} row={c} floor={data.mictFloor} ceil={data.mictCeil} />
        ))}
      </div>
    </div>
  );
}

function AerobicClientRowView({ row, floor, ceil }: {
  row: AerobicClientRow;
  floor: number;
  ceil: number;
}) {
  const wk = row.currentWeek;
  const minutes = wk?.totalMinutes ?? 0;
  const sessions = wk?.sessionCount ?? 0;
  const pct = Math.min(100, Math.round((minutes / ceil) * 100));
  const belowFloor = wk ? !wk.meetsFloor : true;
  const aboveCeil = wk?.exceedsCeiling ?? false;
  const barColor = belowFloor ? C.amber : aboveCeil ? C.orange : C.emerald;

  return (
    <div
      data-testid={`row-aerobic-client-${row.clientUserId}`}
      style={{
        background: C.ink3,
        border: `1px solid ${C.seam}`,
        borderRadius: 10,
        padding: 10,
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              fontWeight: 600,
              color: C.t1,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            data-testid={`text-aerobic-client-name-${row.clientUserId}`}
          >
            {row.displayName}
          </span>
          {row.hasHypertension && (
            <span
              title="Hypertension flag"
              style={{
                background: tint(C.amber, 14),
                color: C.amber,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.08em",
                padding: "2px 5px",
                borderRadius: 4,
              }}
              data-testid={`badge-flag-htn-${row.clientUserId}`}
            >
              HTN
            </span>
          )}
          {row.hasType2Diabetes && (
            <span
              title="Type 2 diabetes flag"
              style={{
                background: tint(C.amber, 14),
                color: C.amber,
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: "0.08em",
                padding: "2px 5px",
                borderRadius: 4,
              }}
              data-testid={`badge-flag-t2d-${row.clientUserId}`}
            >
              T2D
            </span>
          )}
        </div>
        <span
          style={{ fontSize: 12, color: C.t2, fontVariantNumeric: "tabular-nums" }}
          data-testid={`text-aerobic-minutes-${row.clientUserId}`}
        >
          {row.hasActivePlan ? `${minutes} min · ${sessions}×` : "no plan"}
        </span>
      </div>

      {row.hasActivePlan && (
        <div style={{ position: "relative", height: 4, background: C.ink, borderRadius: 2, overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: `${pct}%`,
              background: barColor,
              transition: "width 200ms ease",
            }}
            data-testid={`bar-aerobic-progress-${row.clientUserId}`}
          />
          {/* Floor threshold marker — 150 / ceil  */}
          <div
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${(floor / ceil) * 100}%`,
              width: 1,
              background: C.t4,
              opacity: 0.7,
            }}
          />
        </div>
      )}

      {(belowFloor && row.hasActivePlan) && (
        <div
          style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.amber }}
          data-testid={`text-aerobic-below-floor-${row.clientUserId}`}
        >
          <AlertTriangle style={{ width: 11, height: 11 }} />
          Below {floor}-min MICT floor
        </div>
      )}
      {wk?.diabeticGapRisk && (
        <div
          style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.amber }}
          data-testid={`text-aerobic-diabetic-gap-${row.clientUserId}`}
        >
          <ShieldAlert style={{ width: 11, height: 11 }} />
          48-hour aerobic gap risk — schedule ≥4 sessions/week
        </div>
      )}
      {row.hrCapBpm && (
        <div
          style={{ fontSize: 10, color: C.t3, letterSpacing: "0.04em" }}
          data-testid={`text-aerobic-hr-cap-${row.clientUserId}`}
        >
          HR cap ≤ {row.hrCapBpm} bpm (75% HRmax)
        </div>
      )}
    </div>
  );
}

// ─── Detail modal ───────────────────────────────────────────────────────────
function SessionDetailModal({
  session,
  onClose,
}: {
  session: CoachSession;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const meta = EVENT_TYPES[normalizeType(session.type)];
  const date = session.scheduledAt ? new Date(session.scheduledAt) : null;
  const statusColor = STATUS_COLORS[session.status] ?? C.t4;
  const isPast = date ? date.getTime() < Date.now() : false;
  const isTerminal = session.status === "completed" || session.status === "cancelled" || session.status === "declined";

  const cancelMutation = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/coach/sessions/${session.id}`, { status: "cancelled" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      toast({ title: "Event cancelled" });
      onClose();
    },
    onError: (e: Error) => toast({ title: "Could not cancel", description: e.message, variant: "destructive" }),
  });

  const completeMutation = useMutation({
    mutationFn: () => apiRequest("PATCH", `/api/coach/sessions/${session.id}`, { status: "completed" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      toast({ title: "Marked as completed" });
      onClose();
    },
    onError: (e: Error) => toast({ title: "Could not complete", description: e.message, variant: "destructive" }),
  });

  const [editing, setEditing] = useState(false);
  const initialDate = useMemo(() => {
    if (!date) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }, [date]);
  const [editForm, setEditForm] = useState({
    scheduledAt: initialDate,
    durationMinutes: String(session.durationMinutes ?? 60),
    meetingUrl: session.meetingUrl ?? "",
    location: session.location ?? "",
    note: session.note ?? "",
  });

  const [editConflict, setEditConflict] = useState<ConflictPayload | null>(null);
  // Reset the conflict banner when the time/duration is edited so the
  // coach knows their next save will retry against the new slot.
  useEffect(() => {
    if (editConflict) setEditConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editForm.scheduledAt, editForm.durationMinutes]);

  const editMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest("PATCH", `/api/coach/sessions/${session.id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      toast({ title: "Event updated" });
      setEditing(false);
      onClose();
    },
    onError: (e: Error) => {
      const conflictPayload = parseConflictError(e.message);
      if (conflictPayload) {
        setEditConflict(conflictPayload);
        toast({
          title: "Time conflict",
          description: conflictPayload.message,
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Could not save", description: e.message, variant: "destructive" });
    },
  });

  const [rescheduleConflict, setRescheduleConflict] = useState<ConflictPayload | null>(null);
  const rescheduleMutation = useMutation({
    mutationFn: (action: "accept" | "decline") =>
      apiRequest("PATCH", `/api/coach/sessions/${session.id}`, { rescheduleAction: action }),
    onSuccess: (_data, action) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      setRescheduleConflict(null);
      toast({
        title: action === "accept" ? "Reschedule accepted" : "Reschedule declined",
        description:
          action === "accept"
            ? "Session moved to the proposed time."
            : "The athlete has been notified.",
      });
      onClose();
    },
    onError: (e: Error) => {
      const conflictPayload = parseConflictError(e.message);
      if (conflictPayload) {
        setRescheduleConflict(conflictPayload);
        toast({
          title: "Time conflict",
          description: conflictPayload.message,
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Could not update", description: e.message, variant: "destructive" });
    },
  });

  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(session.coachNotes ?? "");

  const notesMutation = useMutation({
    mutationFn: (val: string) =>
      apiRequest("PATCH", `/api/coach/sessions/${session.id}`, { coachNotes: val }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      toast({ title: "Notes saved" });
      setEditingNotes(false);
    },
    onError: (e: Error) => toast({ title: "Could not save notes", description: e.message, variant: "destructive" }),
  });

  const mapsUrl = session.location && meta.needsLocation
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(session.location)}`
    : null;

  return (
    <div
      onClick={onClose}
      data-testid="modal-session-detail"
      style={{
        position: "fixed", inset: 0, zIndex: 800,
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(8px)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
        animation: "fadeIn 0.18s ease",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-w-lg mx-auto"
        style={{
          width: "100%",
          maxHeight: "92vh",
          overflowY: "auto",
          background: C.ink2,
          borderTop: `1px solid ${C.seam}`,
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          // iOS safe-area bottom padding keeps action buttons clear of the
          // home indicator on iPhones with no hardware home key.
          padding: "18px 18px calc(18px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          animation: "slideInUp 0.24s cubic-bezier(.4,0,.2,1)",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 38, height: 38, borderRadius: 9,
                background: tint(meta.color, 14),
                border: `1px solid ${tint(meta.color, 30)}`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              {meta.needsLocation ? (
                <MapPin style={{ width: 17, height: 17, color: meta.color, strokeWidth: 1.8 }} />
              ) : meta.needsMeetingUrl ? (
                <Video style={{ width: 17, height: 17, color: meta.color, strokeWidth: 1.8 }} />
              ) : (
                <Ic n="check" sz={16} col={meta.color} />
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <span
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 17,
                  color: C.t1,
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
                data-testid="text-detail-type"
              >
                {meta.label}
              </span>
              <span
                style={{
                  padding: "2px 7px",
                  borderRadius: 4,
                  background: tint(statusColor, 13),
                  color: statusColor,
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                  alignSelf: "flex-start",
                }}
                data-testid="text-detail-status"
              >
                {STATUS_LABELS[session.status] ?? session.status}
              </span>
            </div>
          </div>
          <button aria-label="Close"
            type="button"
            onClick={onClose}
            data-testid="button-close-detail"
            style={{
              background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%",
              width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer", flexShrink: 0,
            }}
          >
            <X style={{ width: 12, height: 12, color: C.t3 }} />
          </button>
        </div>

        {/* Client name — links to client profile */}
        <Link
          href={`/coach/client/${session.athleteUserId}`}
          data-testid="link-detail-client-profile"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: C.ink3,
            border: `1px solid ${C.seam}`,
            borderRadius: 8,
            padding: "8px 12px",
            textDecoration: "none",
            color: "inherit",
          }}
        >
          <User style={{ width: 14, height: 14, color: C.sapphire, strokeWidth: 1.8 }} />
          <span
            style={{
              color: C.t1,
              fontSize: 13,
              fontWeight: 600,
              fontFamily: "var(--font-sans)",
              flex: 1,
            }}
            data-testid="text-detail-athlete"
          >
            {session.athleteDisplayName ?? "Athlete"}
          </span>
          <span
            style={{
              fontSize: 10,
              color: C.sapphire,
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            View Profile
          </span>
        </Link>

        {/* Date / duration */}
        <div
          style={{
            background: C.ink3,
            border: `1px solid ${C.seam}`,
            borderRadius: 10,
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Calendar style={{ width: 13, height: 13, color: C.t3 }} />
            <span style={{ fontSize: 13, color: C.t1, fontWeight: 600 }} data-testid="text-detail-date">
              {date ? `${fmtDayLong(date)} · ${fmtTime(date)}` : "TBD"}
            </span>
          </div>
          <span style={{ fontSize: 11, color: C.t4, paddingLeft: 19 }}>
            {session.durationMinutes} minutes
          </span>
        </div>

        {/* Location / meeting URL */}
        {session.location && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Label color={C.t5}>Location</Label>
            <span style={{ fontSize: 13, color: C.t2, lineHeight: 1.4 }} data-testid="text-detail-location">
              {session.location}
            </span>
          </div>
        )}
        {session.meetingUrl && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Label color={C.t5}>Meeting Link</Label>
            <span
              style={{
                fontSize: 12,
                color: C.t3,
                lineHeight: 1.4,
                wordBreak: "break-all",
                fontFamily: "monospace",
              }}
              data-testid="text-detail-meeting-url"
            >
              {session.meetingUrl}
            </span>
          </div>
        )}

        {/* Athlete note */}
        {session.note && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <Label color={C.t5}>Note</Label>
            <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.5, fontStyle: "italic" }} data-testid="text-detail-note">
              "{session.note}"
            </p>
          </div>
        )}

        {/* Reschedule request from athlete */}
        {session.proposedScheduledAt && (() => {
          const proposed = new Date(session.proposedScheduledAt);
          const proposedDur = session.proposedDurationMinutes ?? session.durationMinutes;
          return (
            <div
              data-testid="banner-reschedule-request"
              style={{
                background: tint(C.amber, 10),
                border: `1px solid ${tint(C.amber, 32)}`,
                borderRadius: 10,
                padding: "12px 14px",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <CalendarClock style={{ width: 14, height: 14, color: C.amber, strokeWidth: 1.8 }} />
                <span
                  style={{
                    fontSize: 10, fontWeight: 700, letterSpacing: "0.16em",
                    color: C.amber, textTransform: "uppercase",
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  Reschedule Requested
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span
                  style={{
                    fontSize: 13, color: C.t1, fontWeight: 600, lineHeight: 1.45,
                    fontFamily: "var(--font-sans)",
                  }}
                  data-testid="text-reschedule-proposed"
                >
                  Move to {fmtDayLong(proposed)} · {fmtTime(proposed)}
                </span>
                <span style={{ fontSize: 11, color: C.t4 }}>
                  {proposedDur} minutes
                  {date ? ` · was ${fmtDayLong(date)} · ${fmtTime(date)}` : ""}
                </span>
                {session.proposedNote && (
                  <p
                    style={{ marginTop: 4, fontSize: 12, color: C.t2, lineHeight: 1.5, fontStyle: "italic" }}
                    data-testid="text-reschedule-note"
                  >
                    "{session.proposedNote}"
                  </p>
                )}
              </div>
              {rescheduleConflict && <ConflictBanner payload={rescheduleConflict} />}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => rescheduleMutation.mutate("decline")}
                  disabled={rescheduleMutation.isPending}
                  data-testid="button-reschedule-decline"
                  style={{
                    flex: 1,
                    background: "transparent",
                    border: `1px solid ${C.seam}`,
                    color: C.t2,
                    borderRadius: 8,
                    padding: "9px 14px",
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 12,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    cursor: rescheduleMutation.isPending ? "not-allowed" : "pointer",
                    opacity: rescheduleMutation.isPending ? 0.6 : 1,
                  }}
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={() => rescheduleMutation.mutate("accept")}
                  disabled={rescheduleMutation.isPending}
                  data-testid="button-reschedule-accept"
                  style={{
                    flex: 1,
                    background: C.amber,
                    border: "none",
                    color: C.ink,
                    borderRadius: 8,
                    padding: "9px 14px",
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 12,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    cursor: rescheduleMutation.isPending ? "not-allowed" : "pointer",
                    opacity: rescheduleMutation.isPending ? 0.7 : 1,
                  }}
                >
                  Accept
                </button>
              </div>
            </div>
          );
        })()}

        {/* Coach private notes (editable) */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Label color={C.t5}>Private Notes</Label>
            {!editingNotes && (
              <button
                type="button"
                onClick={() => {
                  setNotesDraft(session.coachNotes ?? "");
                  setEditingNotes(true);
                }}
                data-testid="button-edit-notes"
                style={{
                  background: "transparent",
                  border: "none",
                  color: C.sapphire,
                  fontSize: 11,
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: 0,
                }}
              >
                <Pencil style={{ width: 11, height: 11, strokeWidth: 2 }} />
                {session.coachNotes ? "Edit" : "Add"}
              </button>
            )}
          </div>
          {editingNotes ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                rows={4}
                placeholder="Visible only to you"
                data-testid="input-edit-notes"
                style={{
                  background: C.ink3,
                  border: `1px solid ${C.seam}`,
                  borderRadius: 8,
                  color: C.t1,
                  padding: "10px 12px",
                  fontSize: 13,
                  fontFamily: "var(--font-sans)",
                  resize: "vertical",
                  lineHeight: 1.45,
                  outline: "none",
                  width: "100%",
                }}
              />
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setEditingNotes(false)}
                  data-testid="button-edit-notes-cancel"
                  style={secondaryBtnStyle(C.t4)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => notesMutation.mutate(notesDraft.trim())}
                  disabled={notesMutation.isPending}
                  data-testid="button-edit-notes-save"
                  style={{ ...secondaryBtnStyle(C.sapphire), flex: 1 }}
                >
                  {notesMutation.isPending ? <Dots size={5} color={C.sapphire} /> : "Save"}
                </button>
              </div>
            </div>
          ) : session.coachNotes ? (
            <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.5 }} data-testid="text-detail-coach-notes">
              {session.coachNotes}
            </p>
          ) : (
            <p style={{ fontSize: 12, color: C.t5, fontStyle: "italic" }} data-testid="text-detail-coach-notes-empty">
              No private notes yet.
            </p>
          )}
        </div>

        {/* Quick action links */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {session.meetingUrl && (
            <a
              href={session.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="link-join-meeting"
              style={primaryLinkStyle(meta.color)}
            >
              <Video style={{ width: 14, height: 14 }} />
              Join Meeting
            </a>
          )}
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="link-open-maps"
              style={primaryLinkStyle(meta.color)}
            >
              <MapPin style={{ width: 14, height: 14 }} />
              Open in Maps
            </a>
          )}
          {/* Add to Google / Apple Calendar — confirmed sessions only */}
          {session.status === "confirmed" && session.scheduledAt && (
            <a
              href={`/api/coach/sessions/${session.id}/calendar.ics`}
              data-testid="link-detail-add-to-calendar"
              style={primaryLinkStyle(C.emerald)}
            >
              <Calendar style={{ width: 14, height: 14 }} />
              Add to Calendar
            </a>
          )}
        </div>

        {/* Status actions */}
        {!isTerminal && !editing && (
          <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            {!isPast && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditForm({
                      scheduledAt: initialDate,
                      durationMinutes: String(session.durationMinutes ?? 60),
                      meetingUrl: session.meetingUrl ?? "",
                      location: session.location ?? "",
                      note: session.note ?? "",
                    });
                    setEditing(true);
                  }}
                  data-testid="button-edit-event"
                  style={secondaryBtnStyle(C.sapphire)}
                >
                  Edit Event
                </button>
                <button
                  type="button"
                  onClick={() => cancelMutation.mutate()}
                  disabled={cancelMutation.isPending}
                  data-testid="button-cancel-event"
                  style={secondaryBtnStyle(C.crimson)}
                >
                  {cancelMutation.isPending ? <Dots size={5} color={C.crimson} /> : "Cancel"}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => completeMutation.mutate()}
              disabled={completeMutation.isPending}
              data-testid="button-complete-event"
              style={{ ...secondaryBtnStyle(C.emerald), flex: 1, minWidth: 130 }}
            >
              {completeMutation.isPending ? <Dots size={5} color={C.emerald} /> : "Mark Completed"}
            </button>
          </div>
        )}

        {/* Inline edit form — date, duration, meeting URL, location, note */}
        {!isTerminal && editing && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Label color={C.t5}>Date &amp; Time</Label>
              <input
                type="datetime-local"
                value={editForm.scheduledAt}
                onChange={(e) => setEditForm({ ...editForm, scheduledAt: e.target.value })}
                data-testid="input-edit-datetime"
                style={editInputStyle()}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Label color={C.t5}>Duration (minutes)</Label>
              <input
                type="number"
                min={5}
                step={5}
                value={editForm.durationMinutes}
                onChange={(e) => setEditForm({ ...editForm, durationMinutes: e.target.value })}
                data-testid="input-edit-duration"
                style={editInputStyle()}
              />
            </div>
            {meta.needsMeetingUrl && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <Label color={C.t5}>Meeting Link</Label>
                <input
                  type="url"
                  placeholder="https://…"
                  value={editForm.meetingUrl}
                  onChange={(e) => setEditForm({ ...editForm, meetingUrl: e.target.value })}
                  data-testid="input-edit-meeting-url"
                  style={editInputStyle()}
                />
              </div>
            )}
            {meta.needsLocation && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <Label color={C.t5}>Location</Label>
                <input
                  type="text"
                  placeholder="Address or venue"
                  value={editForm.location}
                  onChange={(e) => setEditForm({ ...editForm, location: e.target.value })}
                  data-testid="input-edit-location"
                  style={editInputStyle()}
                />
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <Label color={C.t5}>Note (visible to athlete)</Label>
              <textarea
                value={editForm.note}
                onChange={(e) => setEditForm({ ...editForm, note: e.target.value })}
                rows={2}
                data-testid="input-edit-note"
                style={{ ...editInputStyle(), resize: "vertical", lineHeight: 1.45 }}
              />
            </div>
            {editConflict && <ConflictBanner payload={editConflict} />}
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => { setEditing(false); setEditConflict(null); }}
                data-testid="button-edit-event-cancel"
                style={secondaryBtnStyle(C.t4)}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(editForm.scheduledAt);
                  if (isNaN(d.getTime())) {
                    toast({ title: "Invalid date", variant: "destructive" });
                    return;
                  }
                  const dur = parseInt(editForm.durationMinutes, 10);
                  if (!Number.isFinite(dur) || dur <= 0) {
                    toast({ title: "Invalid duration", variant: "destructive" });
                    return;
                  }
                  setEditConflict(null);
                  editMutation.mutate({
                    scheduledAt: d.toISOString(),
                    durationMinutes: dur,
                    meetingUrl: editForm.meetingUrl,
                    location: editForm.location,
                    note: editForm.note,
                  });
                }}
                disabled={editMutation.isPending}
                data-testid="button-edit-event-save"
                style={{ ...secondaryBtnStyle(C.sapphire), flex: 1 }}
              >
                {editMutation.isPending ? <Dots size={5} color={C.sapphire} /> : "Save Changes"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function primaryLinkStyle(color: string) {
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: "10px 14px",
    borderRadius: 8,
    background: tint(color, 14),
    color: color,
    border: `1px solid ${tint(color, 30)}`,
    fontSize: 13,
    fontWeight: 600,
    fontFamily: "var(--font-sans)",
    textDecoration: "none",
  } as const;
}

function editInputStyle(): React.CSSProperties {
  return {
    background: C.ink3,
    border: `1px solid ${C.seam}`,
    borderRadius: 8,
    color: C.t1,
    padding: "10px 12px",
    fontSize: 13,
    fontFamily: "var(--font-sans)",
    width: "100%",
    outline: "none",
  };
}

function secondaryBtnStyle(color: string) {
  return {
    flex: 1,
    padding: "9px 12px",
    borderRadius: 8,
    background: tint(color, 10),
    color: color,
    border: `1px solid ${tint(color, 28)}`,
    fontFamily: "var(--font-display)",
    fontWeight: 700,
    fontSize: 12,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  } as const;
}

// ─── Create modal ───────────────────────────────────────────────────────────
function CreateEventModal({
  prefillDate,
  onClose,
}: {
  prefillDate: Date | null;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const clientsQ = useQuery<CoachClientRow[]>({ queryKey: ["/api/coach/clients"] });

  const defaultDate = useMemo(() => {
    const d = prefillDate ? new Date(prefillDate) : new Date();
    // Default time: next round 30-min slot, but no earlier than 9 AM if prefill is today
    if (sameDay(d, new Date())) {
      const now = new Date();
      d.setHours(now.getHours(), Math.ceil(now.getMinutes() / 30) * 30 % 60, 0, 0);
      if (now.getMinutes() >= 30) d.setHours(d.getHours() + 1);
    } else {
      d.setHours(9, 0, 0, 0);
    }
    return d;
  }, [prefillDate]);

  const form = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: {
      athleteUserId: "",
      type: "checkin",
      scheduledAt: toLocalInputValue(defaultDate),
      durationMinutes: 60,
      meetingUrl: "",
      location: "",
      note: "",
    },
  });

  const watchedType = form.watch("type") as EventTypeKey;
  const meta = EVENT_TYPES[watchedType];

  const [conflict, setConflict] = useState<ConflictPayload | null>(null);
  // Clear the conflict banner whenever the time/duration is edited so the
  // coach knows their next save will retry against the new slot.
  const watchedScheduledAt = form.watch("scheduledAt");
  const watchedDuration = form.watch("durationMinutes");
  useEffect(() => {
    if (conflict) setConflict(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedScheduledAt, watchedDuration]);

  const createMutation = useMutation({
    mutationFn: async (values: EventFormValues) => {
      const payload: Record<string, unknown> = {
        athleteUserId: values.athleteUserId,
        type: values.type,
        scheduledAt: new Date(values.scheduledAt).toISOString(),
        durationMinutes: values.durationMinutes,
      };
      if (meta.needsMeetingUrl && values.meetingUrl) payload.meetingUrl = values.meetingUrl;
      if (meta.needsLocation && values.location) payload.location = values.location;
      if (values.note) payload.note = values.note;
      const res = await apiRequest("POST", "/api/coach/sessions", payload);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/sessions"] });
      toast({ title: "Event scheduled" });
      onClose();
    },
    onError: (e: Error) => {
      const conflictPayload = parseConflictError(e.message);
      if (conflictPayload) {
        setConflict(conflictPayload);
        toast({
          title: "Time conflict",
          description: conflictPayload.message,
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Could not schedule", description: e.message, variant: "destructive" });
    },
  });

  function onSubmit(values: EventFormValues) {
    setConflict(null);
    createMutation.mutate(values);
  }

  const clients = clientsQ.data ?? [];

  return (
    <div
      onClick={onClose}
      data-testid="modal-create-event"
      style={{
        position: "fixed", inset: 0, zIndex: 800,
        background: "rgba(0,0,0,0.75)",
        backdropFilter: "blur(8px)",
        display: "flex", alignItems: "flex-end", justifyContent: "center",
        animation: "fadeIn 0.18s ease",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-w-lg mx-auto"
        style={{
          width: "100%",
          maxHeight: "94vh",
          overflowY: "auto",
          background: C.ink2,
          borderTop: `1px solid ${C.seam}`,
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          // iOS safe-area bottom padding keeps action buttons clear of the
          // home indicator on iPhones with no hardware home key.
          padding: "18px 18px calc(18px + env(safe-area-inset-bottom, 0px))",
          animation: "slideInUp 0.24s cubic-bezier(.4,0,.2,1)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 20,
              color: C.t1,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
            }}
          >
            New Event
          </h2>
          <button aria-label="Close"
            type="button"
            onClick={onClose}
            data-testid="button-close-create"
            style={{
              background: "none", border: `1px solid ${C.seam}`, borderRadius: "50%",
              width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <X style={{ width: 12, height: 12, color: C.t3 }} />
          </button>
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Type picker */}
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel style={formLabelStyle()}>Event Type</FormLabel>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6 }}>
                    {(Object.entries(EVENT_TYPES) as [EventTypeKey, typeof EVENT_TYPES.checkin][]).map(([k, v]) => {
                      const active = field.value === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => field.onChange(k)}
                          data-testid={`button-type-${k}`}
                          style={{
                            padding: "10px 8px",
                            borderRadius: 8,
                            background: active ? tint(v.color, 14) : C.ink3,
                            border: active ? `1px solid ${v.color}` : `1px solid ${C.seam}`,
                            color: active ? v.color : C.t2,
                            fontFamily: "var(--font-display)",
                            fontWeight: 700,
                            fontSize: 12,
                            letterSpacing: "0.04em",
                            textTransform: "uppercase",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                          }}
                        >
                          <span style={{ width: 6, height: 6, borderRadius: "50%", background: v.color }} />
                          {v.short}
                        </button>
                      );
                    })}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Athlete picker */}
            <FormField
              control={form.control}
              name="athleteUserId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel style={formLabelStyle()}>Client</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger aria-label="Athlete" data-testid="select-athlete">
                        <SelectValue placeholder={clientsQ.isLoading ? "Loading…" : "Pick a client"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {clients.length === 0 && !clientsQ.isLoading && (
                        <SelectItem value="__empty__" disabled>No clients on roster</SelectItem>
                      )}
                      {clients.map((c) => {
                        const name = c.displayName
                          || [c.firstName, c.lastName].filter(Boolean).join(" ")
                          || c.clientUserId;
                        return (
                          <SelectItem
                            key={c.clientUserId}
                            value={c.clientUserId}
                            data-testid={`option-athlete-${c.clientUserId}`}
                          >
                            {name}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Date / time */}
            <FormField
              control={form.control}
              name="scheduledAt"
              render={({ field }) => (
                <FormItem>
                  <FormLabel style={formLabelStyle()}>Date & Time</FormLabel>
                  <FormControl>
                    <Input type="datetime-local" {...field} data-testid="input-scheduled-at" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Duration */}
            <FormField
              control={form.control}
              name="durationMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel style={formLabelStyle()}>Duration (minutes)</FormLabel>
                  <FormControl>
                    <Input type="number" min={5} max={480} step={5} {...field} data-testid="input-duration" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Meeting URL (only for virtual types) */}
            {meta.needsMeetingUrl && (
              <FormField
                control={form.control}
                name="meetingUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel style={formLabelStyle()}>Meeting Link</FormLabel>
                    <FormControl>
                      <Input
                        type="url"
                        placeholder="https://meet.google.com/…"
                        {...field}
                        data-testid="input-meeting-url"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {/* Location (only for in-person) */}
            {meta.needsLocation && (
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel style={formLabelStyle()}>Location</FormLabel>
                    <FormControl>
                      <Input placeholder="123 Main St, Studio B" {...field} data-testid="input-location" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            {/* Note */}
            <FormField
              control={form.control}
              name="note"
              render={({ field }) => (
                <FormItem>
                  <FormLabel style={formLabelStyle()}>Note (optional)</FormLabel>
                  <FormControl>
                    <Textarea rows={2} placeholder="Anything the client should prep…" {...field} data-testid="input-note" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Conflict banner — shown when the backend rejects a double-booking */}
            {conflict && <ConflictBanner payload={conflict} />}

            {/* Submit */}
            <button
              type="submit"
              disabled={createMutation.isPending}
              data-testid="button-submit-event"
              style={{
                background: C.volt,
                color: C.ink,
                border: "none",
                borderRadius: 10,
                padding: "12px 18px",
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 14,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                cursor: createMutation.isPending ? "not-allowed" : "pointer",
                opacity: createMutation.isPending ? 0.7 : 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                marginTop: 4,
              }}
            >
              {createMutation.isPending ? <Dots size={6} color={C.ink} /> : (
                <>
                  <Calendar style={{ width: 14, height: 14, strokeWidth: 2.2 }} />
                  Schedule Event
                </>
              )}
            </button>
          </form>
        </Form>
      </div>
    </div>
  );
}

function formLabelStyle() {
  return {
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: "0.16em",
    textTransform: "uppercase" as const,
    color: C.t4,
    fontFamily: "var(--font-sans)",
  };
}

// ─── Schedule Settings sheet (Task #260) ────────────────────────────────────
// Bottom-sheet that lets a coach set their weekly availability windows
// alongside two new scheduling preferences: buffer between sessions and
// minimum lead time. Saves wire to the existing /api/coach/availability and
// /api/coach/profile endpoints; both query keys are invalidated on success
// so the booking modal picks up new windows immediately.
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface AvailabilityWindow {
  dayOfWeek: number;
  startHour: number;
  endHour: number;
}

interface CoachProfileSettings {
  defaultBufferMinutes?: number | null;
  minLeadHours?: number | null;
}

function ScheduleSettingsSheet({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const availQ = useQuery<AvailabilityWindow[]>({
    queryKey: ["/api/coach/availability"],
  });
  const profileQ = useQuery<CoachProfileSettings | null>({
    queryKey: ["/api/coach/profile"],
  });

  const [windows, setWindows] = useState<AvailabilityWindow[]>([]);
  const [bufferMinutes, setBufferMinutes] = useState<string>("0");
  const [minLeadHours, setMinLeadHours] = useState<string>("0");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (hydrated) return;
    if (availQ.data && profileQ.data !== undefined) {
      setWindows(
        [...availQ.data]
          .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startHour - b.startHour)
          .map((w) => ({ dayOfWeek: w.dayOfWeek, startHour: w.startHour, endHour: w.endHour })),
      );
      setBufferMinutes(String(profileQ.data?.defaultBufferMinutes ?? 0));
      setMinLeadHours(String(profileQ.data?.minLeadHours ?? 0));
      setHydrated(true);
    }
  }, [availQ.data, profileQ.data, hydrated]);

  const saveAvail = useMutation({
    mutationFn: async (slots: AvailabilityWindow[]) => {
      const res = await apiRequest("POST", "/api/coach/availability", { slots });
      return res.json();
    },
  });
  const saveProfile = useMutation({
    mutationFn: async (body: CoachProfileSettings) => {
      const res = await apiRequest("PATCH", "/api/coach/profile", body);
      return res.json();
    },
  });

  function addWindow(day: number) {
    setWindows((prev) => [...prev, { dayOfWeek: day, startHour: 9, endHour: 17 }]);
  }
  function removeWindow(idx: number) {
    setWindows((prev) => prev.filter((_, i) => i !== idx));
  }
  function updateWindow(idx: number, patch: Partial<AvailabilityWindow>) {
    setWindows((prev) => prev.map((w, i) => i === idx ? { ...w, ...patch } : w));
  }

  async function handleSave() {
    // Validate all windows: end > start
    for (const w of windows) {
      if (w.endHour <= w.startHour) {
        toast({
          title: "Invalid availability",
          description: `${DOW[w.dayOfWeek]}: end time must be after start time.`,
          variant: "destructive",
        });
        return;
      }
    }
    const buffer = Math.max(0, Math.min(180, parseInt(bufferMinutes, 10) || 0));
    const lead = Math.max(0, Math.min(168, parseInt(minLeadHours, 10) || 0));
    try {
      await Promise.all([
        saveAvail.mutateAsync(windows),
        saveProfile.mutateAsync({ defaultBufferMinutes: buffer, minLeadHours: lead }),
      ]);
      queryClient.invalidateQueries({ queryKey: ["/api/coach/availability"] });
      queryClient.invalidateQueries({ queryKey: ["/api/coach/profile"] });
      toast({ title: "Settings saved", description: "Your scheduling preferences are live." });
      onClose();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Couldn't save settings.";
      toast({ title: "Save failed", description: msg, variant: "destructive" });
    }
  }

  const isLoading = availQ.isLoading || profileQ.isLoading;
  const isSaving = saveAvail.isPending || saveProfile.isPending;

  // Group windows by day for display
  const windowsByDay = useMemo(() => {
    const map = new Map<number, Array<{ idx: number; w: AvailabilityWindow }>>();
    windows.forEach((w, idx) => {
      const arr = map.get(w.dayOfWeek) ?? [];
      arr.push({ idx, w });
      map.set(w.dayOfWeek, arr);
    });
    return map;
  }, [windows]);

  return (
    <div
      onClick={onClose}
      data-testid="modal-schedule-settings"
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)",
        zIndex: 200, display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 560, background: C.ink2,
          borderRadius: "16px 16px 0 0",
          // iOS safe-area bottom padding so the Save button sits above the
          // home indicator on iPhones.
          padding: "20px 18px calc(28px + env(safe-area-inset-bottom, 0px))",
          display: "flex", flexDirection: "column", gap: 14,
          borderTop: `1px solid ${C.seam}`, maxHeight: "92vh", overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", justifyContent: "center" }}>
          <div style={{ width: 36, height: 3, borderRadius: 2, background: C.seam }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <Label color={C.volt}>Schedule Settings</Label>
            <h2 style={{
              fontFamily: "var(--font-display)", fontWeight: 700,
              fontSize: 22, color: C.t1, marginTop: 2, letterSpacing: "0.02em",
            }}>
              YOUR AVAILABILITY
            </h2>
          </div>
          <button aria-label="Close settings"
            type="button"
            onClick={onClose}
            data-testid="button-close-settings"
            style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}
          >
            <X style={{ width: 18, height: 18, color: C.t3 }} />
          </button>
        </div>

        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : (
          <>
            {/* Weekly availability windows */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Label style={{ marginBottom: 2 }}>Weekly Availability</Label>
              <p style={{ fontSize: 11, color: C.t5, marginBottom: 4 }}>
                Add hours when athletes can request sessions.
              </p>
              {DOW.map((dayName, dayIdx) => {
                const dayWins = windowsByDay.get(dayIdx) ?? [];
                return (
                  <div
                    key={dayIdx}
                    data-testid={`row-availability-day-${dayIdx}`}
                    style={{
                      background: C.ink3, border: `1px solid ${C.seam}`,
                      borderRadius: 10, padding: "10px 12px",
                      display: "flex", flexDirection: "column", gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{
                        fontFamily: "var(--font-display)", fontWeight: 700,
                        fontSize: 13, letterSpacing: "0.08em",
                        color: dayWins.length > 0 ? C.t1 : C.t4,
                        textTransform: "uppercase",
                      }}>
                        {dayName}
                      </span>
                      <button
                        type="button"
                        onClick={() => addWindow(dayIdx)}
                        data-testid={`button-add-window-${dayIdx}`}
                        style={{
                          background: "transparent", border: `1px solid ${tint(C.volt, 30)}`,
                          color: C.volt, borderRadius: 6, padding: "3px 8px",
                          fontSize: 10, fontWeight: 700, letterSpacing: "0.08em",
                          textTransform: "uppercase", cursor: "pointer",
                          fontFamily: "var(--font-sans)",
                        }}
                      >
                        + Add
                      </button>
                    </div>
                    {dayWins.length === 0 ? (
                      <span style={{ fontSize: 11, color: C.t5, fontStyle: "italic" }}>
                        Closed
                      </span>
                    ) : (
                      dayWins.map(({ idx, w }) => (
                        <div
                          key={idx}
                          style={{ display: "flex", alignItems: "center", gap: 6 }}
                          data-testid={`row-window-${idx}`}
                        >
                          <Select
                            value={String(w.startHour)}
                            onValueChange={(v) => updateWindow(idx, { startHour: parseInt(v, 10) })}
                          >
                            <SelectTrigger aria-label="Start hour"
                              data-testid={`select-start-hour-${idx}`}
                              style={{ flex: 1, background: C.ink, border: `1px solid ${C.seam}`, color: C.t2 }}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Array.from({ length: 24 }, (_, h) => (
                                <SelectItem key={h} value={String(h)}>{fmtHourLabel(h)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <span style={{ color: C.t4, fontSize: 12 }}>to</span>
                          <Select
                            value={String(w.endHour)}
                            onValueChange={(v) => updateWindow(idx, { endHour: parseInt(v, 10) })}
                          >
                            <SelectTrigger aria-label="End hour"
                              data-testid={`select-end-hour-${idx}`}
                              style={{ flex: 1, background: C.ink, border: `1px solid ${C.seam}`, color: C.t2 }}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Array.from({ length: 24 }, (_, h) => h + 1).map((h) => (
                                <SelectItem key={h} value={String(h)}>{fmtHourLabel(h)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <button
                            type="button"
                            onClick={() => removeWindow(idx)}
                            data-testid={`button-remove-window-${idx}`}
                            title="Remove window"
                            style={{
                              background: "transparent", border: `1px solid ${C.seam}`,
                              borderRadius: 6, padding: 6, cursor: "pointer",
                              display: "flex", alignItems: "center", justifyContent: "center",
                            }}
                          >
                            <Trash2 style={{ width: 12, height: 12, color: C.t4 }} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </div>

            {/* Buffer + lead time */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
              <Label>Booking Rules</Label>
              <div style={{ display: "flex", gap: 10 }}>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={formLabelStyle()}>Buffer (min)</span>
                  <Input
                    type="number"
                    min={0}
                    max={180}
                    value={bufferMinutes}
                    onChange={(e) => setBufferMinutes(e.target.value)}
                    data-testid="input-buffer-minutes"
                    style={{ background: C.ink3, border: `1px solid ${C.seam}`, color: C.t1 }}
                  />
                  <span style={{ fontSize: 10, color: C.t5 }}>
                    Time between back-to-back sessions.
                  </span>
                </div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={formLabelStyle()}>Lead time (hr)</span>
                  <Input
                    type="number"
                    min={0}
                    max={168}
                    value={minLeadHours}
                    onChange={(e) => setMinLeadHours(e.target.value)}
                    data-testid="input-min-lead-hours"
                    style={{ background: C.ink3, border: `1px solid ${C.seam}`, color: C.t1 }}
                  />
                  <span style={{ fontSize: 10, color: C.t5 }}>
                    Minimum notice required before a booking.
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              data-testid="button-save-schedule-settings"
              style={{
                width: "100%", padding: "12px 0", borderRadius: 8, border: "none",
                background: isSaving ? C.ink4 : C.volt,
                color: isSaving ? C.t4 : C.ink,
                fontFamily: "var(--font-display)", fontWeight: 700,
                fontSize: 14, letterSpacing: "0.06em", textTransform: "uppercase",
                cursor: isSaving ? "not-allowed" : "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                marginTop: 4,
              }}
            >
              {isSaving ? <Dots color={C.t3} /> : "Save Settings"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function fmtHourLabel(h: number): string {
  if (h === 0) return "12 AM";
  if (h === 12) return "12 PM";
  if (h === 24) return "12 AM (next)";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}
