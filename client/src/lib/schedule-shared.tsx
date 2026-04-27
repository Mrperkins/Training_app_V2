import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Video, MapPin, Calendar, Copy, Check } from "lucide-react";
import { C, Ic, Label, tint, Dots } from "@/lib/volt";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

// ─── Types ──────────────────────────────────────────────────────────────────
export type EventTypeKey =
  | "checkin"
  | "virtual_training"
  | "inperson_training"
  | "onboarding"
  | "consultation";

export interface ScheduleSession {
  id: number;
  type: string;
  status: string;
  scheduledAt: string | null;
  durationMinutes: number;
  /** Set when an athlete has proposed a new time and the coach hasn't responded yet. */
  proposedScheduledAt?: string | null;
}

// ─── Type metadata ──────────────────────────────────────────────────────────
export const EVENT_TYPES: Record<EventTypeKey, {
  label: string;
  short: string;
  color: string;
  needsLocation: boolean;
  needsMeetingUrl: boolean;
}> = {
  checkin:            { label: "Check-In",            short: "Check-In",   color: C.emerald,  needsLocation: false, needsMeetingUrl: false },
  virtual_training:   { label: "Virtual Training",    short: "Virtual",    color: C.sapphire, needsLocation: false, needsMeetingUrl: true  },
  inperson_training:  { label: "In-Person Training",  short: "In-Person",  color: C.orchid,   needsLocation: true,  needsMeetingUrl: false },
  onboarding:         { label: "Onboarding",          short: "Onboarding", color: C.volt,     needsLocation: false, needsMeetingUrl: true  },
  consultation:       { label: "Consultation",        short: "Consult",    color: C.amber,    needsLocation: false, needsMeetingUrl: true  },
};

// Map legacy types ("online"/"inperson") to one of the new keys for display.
export function normalizeType(raw: string): EventTypeKey {
  if (raw === "online") return "virtual_training";
  if (raw === "inperson") return "inperson_training";
  if ((Object.keys(EVENT_TYPES) as EventTypeKey[]).includes(raw as EventTypeKey)) {
    return raw as EventTypeKey;
  }
  return "checkin";
}

export const STATUS_LABELS: Record<string, string> = {
  requested: "Pending",
  confirmed: "Confirmed",
  declined: "Declined",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const STATUS_COLORS: Record<string, string> = {
  requested: C.amber,
  confirmed: C.emerald,
  declined: C.crimson,
  completed: C.t4,
  cancelled: C.t4,
};

// ─── Date helpers ───────────────────────────────────────────────────────────
export function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}
export function endOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
}
export function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
export function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
export function fmtTime(d: Date) {
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
export function fmtDayLong(d: Date) {
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}
export function toLocalInputValue(d: Date) {
  // For <input type="datetime-local">: yyyy-MM-ddTHH:mm in local time
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Build the 6-week (42-day) calendar grid for a given month cursor,
// always starting on Sunday.
export function buildCalendarDays(cursor: Date): Date[] {
  const monthStart = startOfMonth(cursor);
  const startOffset = monthStart.getDay();
  const gridStart = new Date(monthStart);
  gridStart.setDate(monthStart.getDate() - startOffset);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    days.push(d);
  }
  return days;
}

// ─── CalendarGrid ───────────────────────────────────────────────────────────
// Renders a 6×7 month grid. Each day cell is a button that calls
// `onSelectDay`. When `renderDayDetail` is supplied AND a day has events,
// a chevron appears on its cell and tapping it (or tapping the day twice)
// opens an inline detail panel directly below the week-row containing
// that day — keeping the expansion visually anchored to the tapped tile
// instead of pushing it off-screen.
export function CalendarGrid<T extends ScheduleSession>({
  cursor,
  calendarDays,
  today,
  selected,
  eventsForDay,
  onSelectDay,
  expandedDay,
  onExpandDay,
  renderDayDetail,
}: {
  cursor: Date;
  calendarDays: Date[];
  today: Date;
  selected: Date;
  eventsForDay: (d: Date) => T[];
  onSelectDay: (d: Date) => void;
  /** Currently inline-expanded day, or null. Pass to enable inline expansion. */
  expandedDay?: Date | null;
  /** Toggle handler for inline expansion. Receives the tapped day or null. */
  onExpandDay?: (d: Date | null) => void;
  /** Renders the inline detail panel for `expandedDay`. */
  renderDayDetail?: (d: Date) => React.ReactNode;
}) {
  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];
  // Split calendarDays (always 42) into 6 weeks of 7 so the inline detail
  // panel can be inserted between rows. Falls back gracefully if a caller
  // passes a non-42 length.
  const weeks: Date[][] = [];
  for (let i = 0; i < calendarDays.length; i += 7) {
    weeks.push(calendarDays.slice(i, i + 7));
  }
  const inlineEnabled = !!renderDayDetail && !!onExpandDay;
  return (
    <div
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 10,
      }}
      data-testid="calendar-grid"
    >
      {/* Day-of-week header */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", marginBottom: 6 }}>
        {dayLabels.map((d, i) => (
          <div
            key={i}
            style={{
              textAlign: "center",
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.16em",
              color: C.t5,
              padding: "4px 0",
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            {d}
          </div>
        ))}
      </div>
      {/* Weeks — one CSS grid per row so the inline detail panel can sit
          between two weeks instead of being pushed to the bottom. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {weeks.map((week, wi) => {
          const expandedInThisWeek = inlineEnabled && expandedDay
            ? week.some(d => sameDay(d, expandedDay))
            : false;
          return (
            <div key={wi} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
                {week.map((d, i) => {
                  const inMonth = d.getMonth() === cursor.getMonth();
                  const isToday = sameDay(d, today);
                  const isSelected = sameDay(d, selected);
                  const isExpanded = inlineEnabled && expandedDay
                    ? sameDay(d, expandedDay)
                    : false;
                  const events = eventsForDay(d);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        onSelectDay(d);
                        // Inline-toggle on the tapped day: tapping the same
                        // expanded day collapses it; tapping a different day
                        // moves the panel to that day. Tapping a day with
                        // no events collapses any open panel so the
                        // selected day and the expanded day never diverge.
                        if (inlineEnabled) {
                          if (events.length === 0) {
                            onExpandDay!(null);
                          } else {
                            onExpandDay!(isExpanded ? null : d);
                          }
                        }
                      }}
                      aria-expanded={inlineEnabled ? isExpanded : undefined}
                      data-testid={`calendar-day-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`}
                      style={{
                        aspectRatio: "1 / 1",
                        minHeight: 44,
                        background: isExpanded
                          ? tint(C.volt, 22)
                          : isSelected ? tint(C.volt, 14) : "transparent",
                        border: isExpanded || isSelected
                          ? `1px solid ${C.volt}`
                          : isToday
                            ? `1px solid ${tint(C.volt, 30)}`
                            : `1px solid transparent`,
                        borderRadius: 8,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "flex-start",
                        gap: 2,
                        padding: "4px 2px",
                        cursor: "pointer",
                        opacity: inMonth ? 1 : 0.3,
                        position: "relative",
                      }}
                    >
                      <span
                        style={{
                          fontFamily: "'Rajdhani',sans-serif",
                          fontWeight: isToday || isSelected || isExpanded ? 700 : 500,
                          fontSize: 13,
                          color: isExpanded || isSelected ? C.volt : isToday ? C.t1 : C.t2,
                        }}
                      >
                        {d.getDate()}
                      </span>
                      {/* Event chips — color-coded bars per event */}
                      {events.length > 0 && (
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 1,
                            marginTop: 2,
                            width: "100%",
                            paddingLeft: 2,
                            paddingRight: 2,
                          }}
                        >
                          {events.slice(0, 2).map((e) => {
                            const meta = EVENT_TYPES[normalizeType(e.type)];
                            return (
                              <span
                                key={e.id}
                                style={{
                                  display: "block",
                                  height: 4,
                                  borderRadius: 2,
                                  background: meta.color,
                                  width: "100%",
                                }}
                              />
                            );
                          })}
                          {events.length > 2 && (
                            <span
                              style={{
                                fontSize: 8,
                                color: C.t4,
                                lineHeight: 1,
                                textAlign: "center",
                                marginTop: 1,
                              }}
                            >
                              +{events.length - 2} more
                            </span>
                          )}
                        </div>
                      )}
                      {/* Inline-expand affordance — only shown when the
                          consumer wires up `renderDayDetail` and the day has
                          events to reveal. Pure visual cue; the parent
                          button handler does the actual toggling. */}
                      {inlineEnabled && events.length > 0 && (
                        <span
                          aria-hidden
                          style={{
                            position: "absolute",
                            bottom: 2,
                            right: 3,
                            fontSize: 8,
                            lineHeight: 1,
                            color: isExpanded ? C.volt : C.t5,
                          }}
                        >
                          {isExpanded ? "▾" : "▸"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {/* Inline detail panel — sits directly under the week-row
                  containing the expanded day so users see the detail next
                  to the tile they tapped. */}
              {expandedInThisWeek && expandedDay && renderDayDetail && (
                <div
                  data-testid={`calendar-day-detail-${expandedDay.getFullYear()}-${expandedDay.getMonth() + 1}-${expandedDay.getDate()}`}
                  style={{
                    background: C.ink3,
                    border: `1px solid ${tint(C.volt, 30)}`,
                    borderRadius: 10,
                    padding: 10,
                  }}
                >
                  {renderDayDetail(expandedDay)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── EventRow ───────────────────────────────────────────────────────────────
export function EventRow({
  session,
  subtitleName,
  onClick,
}: {
  session: ScheduleSession;
  /** Person to display in the subtitle: athlete name (coach view) or coach name (athlete view). */
  subtitleName?: string;
  onClick: () => void;
}) {
  const meta = EVENT_TYPES[normalizeType(session.type)];
  const date = session.scheduledAt ? new Date(session.scheduledAt) : null;
  const statusColor = STATUS_COLORS[session.status] ?? C.t4;
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`event-row-${session.id}`}
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderLeft: `3px solid ${meta.color}`,
        borderRadius: 10,
        padding: 12,
        display: "flex",
        alignItems: "center",
        gap: 12,
        cursor: "pointer",
        textAlign: "left",
        width: "100%",
      }}
    >
      <div
        style={{
          width: 36, height: 36, borderRadius: 8,
          background: tint(meta.color, 12),
          border: `1px solid ${tint(meta.color, 28)}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {meta.needsLocation ? (
          <MapPin style={{ width: 15, height: 15, color: meta.color, strokeWidth: 1.8 }} />
        ) : meta.needsMeetingUrl ? (
          <Video style={{ width: 15, height: 15, color: meta.color, strokeWidth: 1.8 }} />
        ) : (
          <Ic n="check" sz={15} col={meta.color} />
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              fontFamily: "'Rajdhani',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: C.t1,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {meta.short}
          </span>
          <span
            style={{
              padding: "1px 6px",
              borderRadius: 4,
              background: tint(statusColor, 13),
              color: statusColor,
              fontSize: 8,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              fontFamily: "'DM Sans',sans-serif",
            }}
          >
            {STATUS_LABELS[session.status] ?? session.status}
          </span>
          {session.proposedScheduledAt && (
            <span
              data-testid={`chip-reschedule-pending-${session.id}`}
              style={{
                padding: "1px 6px",
                borderRadius: 4,
                background: tint(C.amber, 13),
                color: C.amber,
                fontSize: 8,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Reschedule
            </span>
          )}
        </div>
        <span style={{ fontSize: 11, color: C.t3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {subtitleName ?? ""}
          {date ? `${subtitleName ? " · " : ""}${fmtTime(date)}` : ""}
          {` · ${session.durationMinutes}m`}
        </span>
      </div>
      <Ic n="chevR" sz={12} col={C.t4} />
    </button>
  );
}

// ─── AgendaList ─────────────────────────────────────────────────────────────
export function AgendaList<T extends ScheduleSession>({
  sessions,
  emptyMessage,
  subtitleNameFor,
  onSelect,
}: {
  sessions: T[];
  emptyMessage: string;
  /** Per-row subtitle name (e.g. athlete or coach display name). */
  subtitleNameFor?: (s: T) => string | undefined;
  onSelect: (s: T) => void;
}) {
  // Group by day, sort chronologically. Skip declined.
  const upcoming = sessions
    .filter((s) => s.scheduledAt && s.status !== "declined")
    .sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime());
  const groups = new Map<string, T[]>();
  for (const s of upcoming) {
    const d = new Date(s.scheduledAt!);
    const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(s);
  }
  if (upcoming.length === 0) {
    return (
      <div
        data-testid="empty-agenda"
        style={{
          background: C.ink2,
          border: `1px solid ${C.seam}`,
          borderRadius: 12,
          padding: 24,
          textAlign: "center",
          color: C.t4,
          fontSize: 13,
        }}
      >
        {emptyMessage}
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }} data-testid="agenda-list">
      {Array.from(groups.entries()).map(([k, list]) => {
        const d = new Date(list[0].scheduledAt!);
        return (
          <div key={k} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Label color={C.t4}>{fmtDayLong(d).toUpperCase()}</Label>
            {list.map((s) => (
              <EventRow
                key={s.id}
                session={s}
                subtitleName={subtitleNameFor ? subtitleNameFor(s) : undefined}
                onClick={() => onSelect(s)}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ─── Calendar Subscribe Card ────────────────────────────────────────────────
// Shown at the bottom of the schedule page. Lazily fetches a long-lived
// per-user feed URL so athletes/coaches can paste it into Google Calendar
// or Apple Calendar and have new sessions sync automatically.
export function CalendarSubscribeCard() {
  const { toast } = useToast();
  const [feed, setFeed] = useState<{ url: string; webcalUrl: string } | null>(null);
  const [copied, setCopied] = useState<"http" | "webcal" | null>(null);

  const tokenMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/sessions/calendar/token", {});
      return (await res.json()) as { url: string; webcalUrl: string; token: string };
    },
    onSuccess: (data) => setFeed({ url: data.url, webcalUrl: data.webcalUrl }),
    onError: (e: Error) =>
      toast({ title: "Could not generate link", description: e.message, variant: "destructive" }),
  });

  function copy(value: string, kind: "http" | "webcal") {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      toast({ title: "Copy not supported", variant: "destructive" });
      return;
    }
    navigator.clipboard.writeText(value).then(
      () => {
        setCopied(kind);
        toast({ title: "Copied to clipboard" });
        window.setTimeout(() => setCopied(null), 2000);
      },
      () => toast({ title: "Could not copy", variant: "destructive" }),
    );
  }

  return (
    <div
      data-testid="card-calendar-subscribe"
      style={{
        background: C.ink2,
        border: `1px solid ${C.seam}`,
        borderRadius: 12,
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Calendar style={{ width: 14, height: 14, color: C.emerald, strokeWidth: 1.8 }} />
        <span
          style={{
            fontSize: 11,
            color: C.t3,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            fontWeight: 700,
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          Calendar Sync
        </span>
      </div>
      <p style={{ fontSize: 12, color: C.t4, lineHeight: 1.5, margin: 0 }}>
        Paste this link into Google Calendar (Other calendars → From URL) or
        Apple Calendar (File → New Calendar Subscription) and your confirmed
        sessions will sync automatically.
      </p>
      {!feed ? (
        <button
          type="button"
          onClick={() => tokenMutation.mutate()}
          disabled={tokenMutation.isPending}
          data-testid="button-generate-calendar-feed"
          style={{
            alignSelf: "flex-start",
            background: tint(C.emerald, 13),
            border: `1px solid ${tint(C.emerald, 30)}`,
            color: C.emerald,
            borderRadius: 8,
            padding: "8px 14px",
            fontFamily: "'DM Sans',sans-serif",
            fontWeight: 700,
            fontSize: 11,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            cursor: tokenMutation.isPending ? "not-allowed" : "pointer",
            opacity: tokenMutation.isPending ? 0.6 : 1,
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          {tokenMutation.isPending ? <Dots size={5} color={C.emerald} /> : (
            <>
              <Calendar style={{ width: 12, height: 12, strokeWidth: 1.8 }} />
              Get Subscription Link
            </>
          )}
        </button>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <FeedRow
            label="Subscription URL"
            value={feed.url}
            copied={copied === "http"}
            onCopy={() => copy(feed.url, "http")}
            testId="text-calendar-feed-url"
            copyTestId="button-copy-calendar-feed-url"
          />
          <FeedRow
            label="One-tap subscribe (Apple)"
            value={feed.webcalUrl}
            copied={copied === "webcal"}
            onCopy={() => copy(feed.webcalUrl, "webcal")}
            testId="text-calendar-feed-webcal"
            copyTestId="button-copy-calendar-feed-webcal"
          />
          <p style={{ fontSize: 11, color: C.t5, margin: 0, lineHeight: 1.5 }}>
            Cancelled events are excluded. Rescheduled events update in place.
          </p>
        </div>
      )}
    </div>
  );
}

function FeedRow({
  label,
  value,
  copied,
  onCopy,
  testId,
  copyTestId,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  testId: string;
  copyTestId: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <Label color={C.t5}>{label}</Label>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: C.ink3,
          border: `1px solid ${C.seam}`,
          borderRadius: 8,
          padding: "6px 8px",
        }}
      >
        <span
          data-testid={testId}
          style={{
            flex: 1,
            fontSize: 11,
            color: C.t2,
            fontFamily: "monospace",
            wordBreak: "break-all",
            lineHeight: 1.4,
          }}
        >
          {value}
        </span>
        <button
          type="button"
          onClick={onCopy}
          data-testid={copyTestId}
          style={{
            flexShrink: 0,
            background: "transparent",
            border: `1px solid ${C.seam}`,
            color: copied ? C.emerald : C.t3,
            borderRadius: 6,
            padding: "4px 8px",
            fontSize: 10,
            fontFamily: "'DM Sans',sans-serif",
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          {copied ? (
            <>
              <Check style={{ width: 11, height: 11, strokeWidth: 2.4 }} />
              Copied
            </>
          ) : (
            <>
              <Copy style={{ width: 11, height: 11, strokeWidth: 2 }} />
              Copy
            </>
          )}
        </button>
      </div>
    </div>
  );
}
