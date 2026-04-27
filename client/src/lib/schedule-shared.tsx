import { Video, MapPin } from "lucide-react";
import { C, Ic, Label, tint } from "@/lib/volt";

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
export function CalendarGrid<T extends ScheduleSession>({
  cursor,
  calendarDays,
  today,
  selected,
  eventsForDay,
  onSelectDay,
}: {
  cursor: Date;
  calendarDays: Date[];
  today: Date;
  selected: Date;
  eventsForDay: (d: Date) => T[];
  onSelectDay: (d: Date) => void;
}) {
  const dayLabels = ["S", "M", "T", "W", "T", "F", "S"];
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
      {/* Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
        {calendarDays.map((d, i) => {
          const inMonth = d.getMonth() === cursor.getMonth();
          const isToday = sameDay(d, today);
          const isSelected = sameDay(d, selected);
          const events = eventsForDay(d);
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelectDay(d)}
              data-testid={`calendar-day-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`}
              style={{
                aspectRatio: "1 / 1",
                minHeight: 44,
                background: isSelected ? tint(C.volt, 14) : "transparent",
                border: isSelected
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
              }}
            >
              <span
                style={{
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: isToday || isSelected ? 700 : 500,
                  fontSize: 13,
                  color: isSelected ? C.volt : isToday ? C.t1 : C.t2,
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
            </button>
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
