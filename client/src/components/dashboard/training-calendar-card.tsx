// Task #385 — Home dashboard expandable training-calendar card.
// Collapsed: 7-day weekly strip showing the current week's session keys
// + session-color dots so the athlete can see at a glance what's coming.
// Expanded: full month grid with selectable days (read-only — clicking a
// day deep-links to /schedule for the full edit experience). Built on
// the shared training-calendar lib so the two surfaces are 100%
// consistent.
import { useMemo, useState } from "react";
import { Link } from "wouter";
import {
  V, Ico, REST_KEY,
  MONTH_NAMES, DOW_INITIALS, DOW_NAMES,
  buildMonthGrid, dateKeyOf, addDays, startOfDay,
  getSessionForDate, useTrainingProgram,
  type TrainingProgram,
} from "@/lib/training-calendar";

export function TrainingCalendarCard() {
  const { data: prog, hasProgram } = useTrainingProgram();
  const [expanded, setExpanded] = useState(false);
  const [viewDate, setViewDate] = useState<Date>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Hooks MUST run unconditionally — derive `today` once with useMemo so
  // the dependency identity is stable, then bail out on the early-return
  // path AFTER all hook calls have happened.
  const today = useMemo(() => startOfDay(new Date()), []);
  const weekStart = useMemo(() => {
    const d = new Date(today);
    const dow = d.getDay();
    const offset = dow === 0 ? -6 : 1 - dow;
    d.setDate(d.getDate() + offset);
    return d;
  }, [today]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  if (!hasProgram || !prog) return null;

  return (
    <div
      data-testid="card-training-calendar"
      style={{
        margin: "12px 16px 0",
        background: V.card,
        border: `1px solid ${V.border}`,
        borderRadius: 14,
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        data-testid="button-toggle-training-calendar"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 8,
          padding: "12px 14px", background: "transparent", border: "none",
          cursor: "pointer", color: V.white, fontFamily: V.sans,
        }}
      >
        <Ico d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" size={14} color={V.volt} />
        <span style={{ flex: 1, textAlign: "left", fontSize: 11, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: V.volt }}>
          Training Calendar
        </span>
        <span style={{ fontSize: 10, color: V.muted, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase" }}>
          Wk {prog.currentWeek}/{prog.totalWeeks}
        </span>
        <Ico d={expanded ? "M18 15l-6-6-6 6" : "M6 9l6 6 6-6"} size={14} color={V.muted} />
      </button>

      {/* Always-visible weekly strip */}
      <div style={{ padding: "0 14px 12px", display: "flex", gap: 6 }}>
        {weekDays.map((d, i) => {
          const info = getSessionForDate(prog, d);
          const sk = info?.sessionKey;
          const session = sk ? prog.sessionsByKey[sk] : null;
          const isRest = !sk || sk === REST_KEY;
          const isToday_ = dateKeyOf(d) === dateKeyOf(today);
          const c = session?.color || V.muted;
          return (
            <Link
              key={i}
              href="/schedule"
              data-testid={`strip-day-${dateKeyOf(d)}`}
              style={{
                flex: 1, display: "flex", flexDirection: "column",
                alignItems: "center", gap: 4,
                background: isToday_ ? `${V.volt}14`
                  : isRest ? "transparent" : `${c}08`,
                border: `1px solid ${isToday_ ? V.volt + "40"
                  : isRest ? "#1a1a1a" : c + "20"}`,
                borderRadius: 10, padding: "8px 0",
                textDecoration: "none",
              }}
            >
              <span style={{ fontSize: 8, fontWeight: 700, color: isToday_ ? V.volt : V.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>
                {DOW_NAMES[i].slice(0, 3)}
              </span>
              <span style={{ fontFamily: V.disp, fontSize: 16, color: isToday_ ? V.volt : isRest ? V.muted : V.white, lineHeight: 1 }}>
                {d.getDate()}
              </span>
              <span style={{
                width: 6, height: 6, borderRadius: "50%",
                background: isRest ? "transparent" : c,
                boxShadow: isRest ? "none" : `0 0 4px ${c}80`,
              }} />
              {!isRest && (
                <span style={{ fontSize: 7, fontWeight: 700, color: c, letterSpacing: 0.3 }}>{sk}</span>
              )}
            </Link>
          );
        })}
      </div>

      {expanded && (
        <ExpandedMonth prog={prog} viewDate={viewDate} setViewDate={setViewDate} today={today} />
      )}
    </div>
  );
}

function ExpandedMonth({
  prog, viewDate, setViewDate, today,
}: {
  prog: TrainingProgram;
  viewDate: Date;
  setViewDate: (d: Date) => void;
  today: Date;
}) {
  const calDays = useMemo(
    () => buildMonthGrid(viewDate.getFullYear(), viewDate.getMonth()),
    [viewDate],
  );
  return (
    <div style={{ padding: "0 14px 14px", borderTop: `1px solid ${V.border}` }} data-testid="expanded-month">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 0 10px" }}>
        <button type="button" data-testid="card-button-prev-month"
          onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))}
          style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4 }}>
          <Ico d="M15 18l-6-6 6-6" size={12} color={V.soft} sw={2.5} />
        </button>
        <div style={{ fontFamily: V.disp, fontSize: 16, color: V.white, letterSpacing: 0.5 }}>
          {MONTH_NAMES[viewDate.getMonth()]} {viewDate.getFullYear()}
        </div>
        <button type="button" data-testid="card-button-next-month"
          onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}
          style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4 }}>
          <Ico d="M9 18l6-6-6-6" size={12} color={V.soft} sw={2.5} />
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2, marginBottom: 2 }}>
        {DOW_INITIALS.map((d, i) => (
          <div key={i} style={{
            textAlign: "center", fontSize: 8, fontWeight: 700, color: V.muted,
            textTransform: "uppercase", letterSpacing: 0.6, padding: "2px 0",
          }}>{d}</div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2 }}>
        {calDays.map((day, i) => {
          if (!day) return <div key={i} />;
          const cellDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), day);
          const info = getSessionForDate(prog, cellDate);
          const sk = info?.sessionKey;
          const session = sk ? prog.sessionsByKey[sk] : null;
          const isRest = !sk || sk === REST_KEY;
          const today_ = dateKeyOf(cellDate) === dateKeyOf(today);
          const c = session?.color || V.muted;
          return (
            <Link
              key={i}
              href="/schedule"
              data-testid={`card-day-${dateKeyOf(cellDate)}`}
              style={{
                minHeight: 36, borderRadius: 8,
                background: today_ ? `${V.volt}14` : isRest ? V.card : `${c}08`,
                border: `1px solid ${today_ ? V.volt + "40" : isRest ? "#1a1a1a" : c + "20"}`,
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                padding: "2px 0", textDecoration: "none",
              }}
            >
              <span style={{ fontFamily: V.disp, fontSize: 12, color: today_ ? V.volt : isRest ? V.muted : V.white, lineHeight: 1 }}>
                {day}
              </span>
              {!isRest && (
                <span style={{
                  width: 4, height: 4, borderRadius: "50%",
                  background: c, marginTop: 2,
                }} />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
