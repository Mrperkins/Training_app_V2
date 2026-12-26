// Task #385 — Athlete training calendar (`/schedule`).
// Replaces the previous coach-meeting-only calendar with a four-tab
// Aithōs-styled program calendar:
//   • Calendar  – month grid with daily session detail
//   • Program   – 10-week program timeline with expandable weeks
//   • Upcoming  – next 7 days at a glance + deload countdown
//   • Sessions  – the existing coach-meeting calendar (now embedded)
// All training data is derived from the athlete's active UserProgram +
// ProgramWorkouts via useTrainingProgram(). Reschedule moves persist
// per athlete via /api/training-reschedule-overrides so a moved
// session stays moved across reloads.
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/queryClient";
import type { ProgramExercise, Exercise, SetLog } from "@shared/schema";
import { useUnits } from "@/hooks/use-units";
import { formatLoad, LB_PER_KG } from "@shared/weight-entry";
import {
  V, Ico, PhaseProgressBar,
  REST_KEY, RECOVERY_KEY,
  MONTH_NAMES, DOW_INITIALS, DOW_NAMES,
  buildMonthGrid, dateKeyOf, addDays, startOfDay,
  getSessionForDate, phaseForWeek, isWithinProgramWindow,
  useTrainingProgram, useRescheduleOverrides,
  type TrainingProgram,
} from "@/lib/training-calendar";
import { useToast } from "@/hooks/use-toast";
import CoachMeetingCalendar from "@/components/coach-meeting-calendar";

const TAB_IDS = ["calendar", "program", "upcoming", "sessions"] as const;
type TabId = typeof TAB_IDS[number];
const TAB_LABELS: Record<TabId, string> = {
  calendar: "Calendar", program: "Program", upcoming: "Upcoming", sessions: "Sessions",
};

// Parse a YYYY-MM-DD query-string `date` param (set by the dashboard
// mini-calendar deep links) into a local Date. Returns null when no
// param is present or the value isn't a valid calendar date — the
// Calendar tab then falls back to today.
function readDateParam(): Date | null {
  if (typeof window === "undefined") return null;
  const sp = new URLSearchParams(window.location.search);
  const raw = sp.get("date");
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}

export default function AthleteSchedulePage() {
  const { data: prog, isLoading, hasProgram, isLogsLoading } = useTrainingProgram();
  const initialDate = useMemo(readDateParam, []);
  // If the page is opened with ?date=… we land directly on Calendar so
  // the user sees the day they tapped on the dashboard.
  const [tab, setTab] = useState<TabId>("calendar");

  return (
    <div
      data-testid="page-athlete-schedule"
      style={{
        background: V.bg, minHeight: "100vh", color: V.white,
        fontFamily: V.sans, paddingBottom: 90,
      }}
    >
      <div className="max-w-lg mx-auto" style={{ position: "relative" }}>
        {isLoading && <LoadingShell />}
        {!isLoading && !hasProgram && <EmptyShell />}
        {!isLoading && hasProgram && prog && (
          <>
            <Hero prog={prog} />
            <Tabs tab={tab} onChange={setTab} />
            {tab === "calendar" && <CalendarTab prog={prog} initialDate={initialDate} isLogsLoading={isLogsLoading} />}
            {tab === "program" && <ProgramTab prog={prog} />}
            {tab === "upcoming" && <UpcomingTab prog={prog} />}
            {tab === "sessions" && (
              <div style={{ padding: "16px 20px 0" }} data-testid="tab-content-sessions">
                <CoachMeetingCalendar embedded />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Loading / Empty states ──────────────────────────────────────────
function LoadingShell() {
  return (
    <div style={{ padding: 32, textAlign: "center" }} data-testid="state-schedule-loading">
      <div style={{ fontFamily: V.disp, fontSize: 32, color: V.volt, letterSpacing: 1.5 }}>LOADING</div>
      <div style={{ fontSize: 12, color: V.muted, marginTop: 8 }}>Pulling your training calendar…</div>
    </div>
  );
}

function EmptyShell() {
  const [, setLocation] = useLocation();
  return (
    <div style={{ padding: "60px 20px", textAlign: "center" }} data-testid="state-schedule-empty">
      <div style={{ fontFamily: V.disp, fontSize: 40, color: V.white, letterSpacing: 1.5, lineHeight: 0.95 }}>NO ACTIVE</div>
      <div style={{ fontFamily: V.disp, fontSize: 40, color: V.volt, letterSpacing: 1.5, lineHeight: 0.95, marginBottom: 16 }}>PROGRAM</div>
      <div style={{ fontSize: 13, color: V.soft, lineHeight: 1.5, maxWidth: 280, margin: "0 auto 20px" }}>
        Pick a training program to see your weekly calendar, phase progress, and upcoming sessions.
      </div>
      <button
        type="button"
        data-testid="button-browse-programs"
        onClick={() => setLocation("/programs")}
        style={{
          background: V.volt, color: V.bg, border: "none",
          borderRadius: 12, padding: "12px 24px",
          fontFamily: V.disp, fontSize: 16, letterSpacing: 1.2, cursor: "pointer",
        }}
      >
        BROWSE PROGRAMS
      </button>
    </div>
  );
}

// ── Hero ────────────────────────────────────────────────────────────
function Hero({ prog }: { prog: TrainingProgram }) {
  const sessionsThisWeek = (prog.weekPatterns[prog.currentWeek] || []).filter(k => k !== REST_KEY).length;
  const deloadPhase = prog.phases.find(p => p.name === "Deload");
  const deloadWeek = deloadPhase?.weeks?.[0] ?? prog.totalWeeks;
  return (
    <div style={{ position: "relative", overflow: "hidden" }}>
      <div style={{
        position: "absolute", inset: 0,
        background: `radial-gradient(ellipse at 15% 0%, color-mix(in srgb, ${V.volt} 10%, transparent), transparent 55%),
          linear-gradient(170deg, var(--ink-2), var(--ink))`,
      }} />
      <svg style={{ position: "absolute", inset: 0, opacity: 0.05 }} width="100%" height="100%" viewBox="0 0 430 240">
        {Array.from({ length: 16 }).map((_, i) => (
          <line key={i} x1={i * 34 - 180} y1={0} x2={i * 34 + 200} y2={240} stroke={V.volt} strokeWidth=".8" />
        ))}
      </svg>
      <div style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
        background: `linear-gradient(180deg,transparent,${V.volt},transparent)`,
      }} />

      <div style={{ position: "relative", padding: "52px 20px 22px" }}>
        <div data-testid="text-hero-program-name" style={{
          fontSize: 10, fontWeight: 700, color: "var(--t3)",
          letterSpacing: 1.8, textTransform: "uppercase", marginBottom: 3,
        }}>
          {prog.program.name}
        </div>
        <div data-testid="text-page-title" style={{ fontFamily: "var(--font-sans)", fontSize: 26, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.15, color: "var(--t1)" }}>Training Calendar</div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 9, fontWeight: 700, color: V.muted, textTransform: "uppercase", letterSpacing: 1.2 }}>Program Progress</span>
            <span data-testid="text-hero-week" style={{ fontFamily: V.disp, fontSize: 14, color: V.volt }}>
              Week {prog.currentWeek} of {prog.totalWeeks}
            </span>
          </div>
          <PhaseProgressBar phases={prog.phases} currentWeek={prog.currentWeek} />
        </div>

        <div style={{
          display: "flex", background: "var(--ink-2)",
          border: "1px solid var(--seam)", borderRadius: 14, overflow: "hidden",
        }}>
          {[
            { val: `Wk ${prog.currentWeek}`, sub: "Current Week", color: V.volt, testid: "stat-current-week" },
            { val: `${prog.sessionsCompleted}/${prog.totalSessionsPlanned}`, sub: "Sessions Done", color: V.white, testid: "stat-sessions-done" },
            { val: String(sessionsThisWeek), sub: "This Week", color: V.white, testid: "stat-this-week" },
            { val: `Wk ${deloadWeek}`, sub: "Deload", color: V.green, testid: "stat-deload" },
          ].map((s, i) => (
            <div key={i} data-testid={s.testid} style={{
              flex: 1, padding: "11px 4px", textAlign: "center",
              borderRight: i < 3 ? "1px solid var(--seam)" : "none",
            }}>
              <div style={{ fontFamily: V.disp, fontSize: 18, color: s.color, lineHeight: 1 }}>{s.val}</div>
              <div style={{ fontSize: 7, fontWeight: 700, color: V.muted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>{s.sub}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Tabs ────────────────────────────────────────────────────────────
function Tabs({ tab, onChange }: { tab: TabId; onChange: (t: TabId) => void }) {
  return (
    <div style={{
      display: "flex", background: V.card, borderBottom: `1px solid ${V.border}`,
      position: "sticky", top: 0, zIndex: 40,
    }}>
      {TAB_IDS.map(t => {
        const active = tab === t;
        return (
          <button
            key={t}
            type="button"
            data-testid={`tab-${t}`}
            onClick={() => onChange(t)}
            style={{
              flex: 1, height: 44, border: "none",
              background: active ? V.volt : "transparent",
              fontSize: 11, fontWeight: 700,
              color: active ? V.bg : V.muted,
              transition: "all .15s",
              cursor: "pointer",
              fontFamily: V.sans,
              textTransform: "none",
              letterSpacing: 0,
            }}
          >
            {TAB_LABELS[t]}
          </button>
        );
      })}
    </div>
  );
}

// ── Calendar tab ────────────────────────────────────────────────────
function CalendarTab({ prog, initialDate, isLogsLoading }: { prog: TrainingProgram; initialDate: Date | null; isLogsLoading: boolean }) {
  const today = startOfDay(new Date());
  // Task #412 (review fix) — Pull ghost-mode resolutions so the
  // calendar's past-day markers can show "Counted via wearable" on
  // dates that would otherwise render as the red Skipped X. Without
  // this surface the schedule view contradicts the dashboard streak —
  // an athlete sees a missed-X on a day the streak has already
  // forgiven.
  const { data: ghostMode } = useQuery<{
    resolutions: Array<{ resolutionDate: string; coachOverridden: boolean; evidence: any }>;
  }>({ queryKey: ["/api/ghost-mode/recent"] });
  const ghostByDate = useMemo(() => {
    const map = new Map<string, { evidence: any }>();
    for (const r of ghostMode?.resolutions ?? []) {
      if (!r.coachOverridden) map.set(r.resolutionDate, { evidence: r.evidence });
    }
    return map;
  }, [ghostMode]);
  // The dashboard mini-calendar deep-links here with a ?date=… param.
  // We honour it for both the visible month AND the selected day so the
  // user lands exactly where they tapped.
  const startDay = initialDate ? startOfDay(initialDate) : today;
  const [viewDate, setViewDate] = useState<Date>(() => new Date(startDay.getFullYear(), startDay.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<Date | null>(startDay);
  const [rescheduling, setRescheduling] = useState<Date | null>(null);
  const { setOverride } = useRescheduleOverrides(prog.active.id);
  const { toast } = useToast();

  const calDays = useMemo(
    () => buildMonthGrid(viewDate.getFullYear(), viewDate.getMonth()),
    [viewDate],
  );

  const selInfo = selectedDay ? getSessionForDate(prog, selectedDay) : null;
  const selSession = selInfo ? prog.sessionsByKey[selInfo.sessionKey] : null;

  const isToday = (d: Date) => dateKeyOf(d) === dateKeyOf(today);
  const isPast = (d: Date) => startOfDay(d).getTime() < today.getTime();

  const onConvertToRecovery = () => {
    if (!selectedDay) return;
    // Out-of-program dates can't host recovery sessions — guard so the UI
    // never writes overrides whose dates fall outside the program window.
    if (!isWithinProgramWindow(prog, selectedDay)) {
      toast({ title: "Outside program window", variant: "destructive" });
      return;
    }
    setOverride.mutate(
      { dateKey: dateKeyOf(selectedDay), sessionKey: RECOVERY_KEY },
      {
        onSuccess: () => toast({ title: "Recovery session scheduled" }),
        onError: () => toast({ title: "Couldn't update", variant: "destructive" }),
      },
    );
  };

  return (
    <div style={{ padding: "16px 20px 0" }} data-testid="tab-content-calendar">
      <MonthNav viewDate={viewDate} onPrev={() => setViewDate(d => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
        onNext={() => setViewDate(d => new Date(d.getFullYear(), d.getMonth() + 1, 1))} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 3, marginBottom: 3 }}>
        {DOW_INITIALS.map((d, i) => (
          <div key={i} style={{
            textAlign: "center", fontSize: 9, fontWeight: 700,
            color: V.muted, textTransform: "uppercase", letterSpacing: 0.8, padding: "4px 0",
          }}>{d}</div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 3, marginBottom: 16 }}>
        {calDays.map((day, i) => {
          if (!day) return <div key={i} />;
          const cellDate = new Date(viewDate.getFullYear(), viewDate.getMonth(), day);
          const info = getSessionForDate(prog, cellDate);
          const sk = info?.sessionKey;
          const session = sk ? prog.sessionsByKey[sk] : null;
          const today_ = isToday(cellDate);
          const past = isPast(cellDate) && !today_;
          const isRest = !sk || sk === REST_KEY;
          const isSelected = selectedDay != null && dateKeyOf(cellDate) === dateKeyOf(selectedDay);
          const c = session?.color || V.muted;
          // Task #391 — Past planned sessions split into Completed (real
          // workout_log on this date) vs Skipped (planned, no log). Drives
          // a green check vs a red X marker plus a subtle background tint.
          const dk = dateKeyOf(cellDate);
          const log = prog.logsByDate[dk];
          // Defer the completed/skipped split until logs have actually
          // loaded — otherwise every past planned day flashes red for the
          // ~100ms before the workout-logs query resolves.
          const ghostHit = ghostByDate.get(dk);
          const completedPast = past && !isRest && !!log;
          // A ghost-covered day takes precedence over the Skipped marker —
          // it's the same logic the streak uses, so the calendar stays in
          // sync with the dashboard "Counted via wearable" badge.
          const skippedPast = past && !isRest && !log && !isLogsLoading && !ghostHit;
          const ghostPast = past && !isRest && !log && !!ghostHit;
          return (
            <div
              key={i}
              role="button"
              tabIndex={0}
              data-testid={`day-cell-${dk}`}
              data-status={completedPast ? "completed" : skippedPast ? "skipped" : undefined}
              onClick={() => setSelectedDay(cellDate)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setSelectedDay(cellDate); }}
              style={{
                minHeight: 48, borderRadius: 11,
                background: today_ ? `color-mix(in srgb, ${V.volt} 8%, transparent)`
                  : isSelected ? `${c}12`
                  : completedPast ? `${V.green}0c`
                  : ghostPast ? `${V.orange}0c`
                  : skippedPast ? `${V.red}08`
                  : V.card,
                border: today_ ? `1.5px solid color-mix(in srgb, ${V.volt} 38%, transparent)`
                  : isSelected ? `1.5px solid ${c}50`
                  : completedPast ? `1px solid ${V.green}30`
                  : ghostPast ? `1px solid ${V.orange}40`
                  : skippedPast ? `1px solid ${V.red}25`
                  : isRest ? "1px solid #1a1a1a"
                  : `1px solid ${c}25`,
                cursor: "pointer",
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "flex-start",
                padding: "5px 3px 4px", position: "relative", overflow: "hidden",
                transition: "border-color .15s",
                boxShadow: today_ ? `0 0 10px color-mix(in srgb, ${V.volt} 13%, transparent)`
                  : isSelected ? `0 0 8px ${c}15` : "none",
              }}
            >
              {completedPast && (
                <div data-testid={`marker-completed-${dk}`}
                  style={{ position: "absolute", top: 3, right: 3 }}>
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none"
                    stroke={V.green} strokeWidth="3.5" strokeLinecap="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
              )}
              {ghostPast && (
                <div
                  data-testid={`marker-ghost-${dk}`}
                  title={`Counted via wearable${ghostHit?.evidence?.zone2PlusMinutes ? ` · ${ghostHit.evidence.zone2PlusMinutes} min Z2+` : ""}${ghostHit?.evidence?.activeKcal ? ` · ${ghostHit.evidence.activeKcal} kcal` : ""}`}
                  style={{ position: "absolute", top: 3, right: 3, color: V.orange, fontSize: 9, lineHeight: 1, fontWeight: 700 }}
                >
                  ✦
                </div>
              )}
              {skippedPast && (
                <div data-testid={`marker-skipped-${dk}`}
                  style={{ position: "absolute", top: 3, right: 3 }}>
                  <svg width="8" height="8" viewBox="0 0 24 24" fill="none"
                    stroke={V.red} strokeWidth="3.5" strokeLinecap="round" opacity=".7">
                    <line x1="6" y1="6" x2="18" y2="18" />
                    <line x1="18" y1="6" x2="6" y2="18" />
                  </svg>
                </div>
              )}
              {info?.isOverridden && (
                <div data-testid={`marker-overridden-${dateKeyOf(cellDate)}`} style={{
                  position: "absolute", top: 3, left: 3, width: 4, height: 4,
                  borderRadius: "50%", background: V.orange,
                }} />
              )}
              <div style={{
                fontFamily: V.disp, fontSize: 15, lineHeight: 1,
                color: today_ ? V.volt : isSelected ? c : past ? V.muted : V.white,
              }}>{day}</div>
              {!isRest && sk && (
                <div style={{
                  width: 6, height: 6, borderRadius: "50%",
                  background: c, marginTop: 3, boxShadow: `0 0 4px ${c}80`,
                  opacity: past ? 0.6 : 1,
                }} />
              )}
              {!isRest && session && (
                <div style={{
                  fontSize: 6, fontWeight: 700, color: past ? V.muted : c,
                  textTransform: "uppercase", letterSpacing: 0.3,
                  marginTop: 2, lineHeight: 1, textAlign: "center",
                }}>{sk}</div>
              )}
            </div>
          );
        })}
      </div>

      {selectedDay && selSession && selInfo && selInfo.sessionKey !== REST_KEY && (
        <SessionDetailCard
          prog={prog}
          date={selectedDay}
          info={selInfo}
          session={selSession}
          isToday={isToday(selectedDay)}
          isPast={isPast(selectedDay) && !isToday(selectedDay)}
          onReschedule={() => setRescheduling(selectedDay)}
        />
      )}

      {selectedDay && (!selSession || selInfo?.sessionKey === REST_KEY) && (
        isWithinProgramWindow(prog, selectedDay) ? (
          <RestDayCard
            date={selectedDay}
            onConvertToRecovery={onConvertToRecovery}
            pending={setOverride.isPending}
          />
        ) : (
          <div data-testid="card-out-of-program" style={{
            background: V.card, border: "1px solid #1e1e1e",
            borderRadius: 18, padding: 16, marginBottom: 16,
            fontSize: 12, color: V.muted, textAlign: "center",
          }}>
            {MONTH_NAMES[selectedDay.getMonth()]} {selectedDay.getDate()} is outside your program window.
          </div>
        )
      )}

      {rescheduling && (
        <RescheduleSheet
          prog={prog}
          source={rescheduling}
          onClose={() => setRescheduling(null)}
        />
      )}
    </div>
  );
}

function MonthNav({ viewDate, onPrev, onNext }: { viewDate: Date; onPrev: () => void; onNext: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
      <button aria-label="Previous month" type="button" onClick={onPrev} data-testid="button-prev-month" style={navBtnStyle()}>
        <Ico d="M15 18l-6-6 6-6" size={14} color={V.soft} sw={2.5} />
      </button>
      <div data-testid="text-month" style={{ fontFamily: V.disp, fontSize: 22, letterSpacing: 0.5, color: V.white }}>
        {MONTH_NAMES[viewDate.getMonth()]} {viewDate.getFullYear()}
      </div>
      <button aria-label="Next month" type="button" onClick={onNext} data-testid="button-next-month" style={navBtnStyle()}>
        <Ico d="M9 18l6-6-6-6" size={14} color={V.soft} sw={2.5} />
      </button>
    </div>
  );
}

function navBtnStyle() {
  return {
    width: 36, height: 36, borderRadius: 10, background: V.card,
    border: "1px solid #2a2a2a", cursor: "pointer",
    display: "flex", alignItems: "center", justifyContent: "center",
  } as const;
}

// ── Session detail (today / past / future training day) ─────────────
function SessionDetailCard({
  prog, date, info, session, isToday, isPast, onReschedule,
}: {
  prog: TrainingProgram;
  date: Date;
  info: ReturnType<typeof getSessionForDate> & object;
  session: NonNullable<TrainingProgram["sessionsByKey"][string]>;
  isToday: boolean;
  isPast: boolean;
  onReschedule: () => void;
}) {
  const [, setLocation] = useLocation();
  // Use the date-specific workoutId from `info` (resolved via
  // workoutsByWeekDay) so Week N's exercises render — not the first
  // occurrence of the same dayLabel as we'd get from `session`.
  const workoutId = info.programWorkoutId ?? session.programWorkoutId;
  const exQ = useQuery<ProgramExercise[]>({
    queryKey: ["/api/program-workouts", workoutId, "exercises"],
    enabled: workoutId != null,
    queryFn: () => fetchJson(`/api/program-workouts/${workoutId}/exercises`),
  });
  const exsListQ = useQuery<Exercise[]>({ queryKey: ["/api/exercises"] });
  const exNameById = useMemo(() => {
    const m = new Map<number, string>();
    for (const e of (exsListQ.data ?? [])) m.set(e.id, e.name);
    return m;
  }, [exsListQ.data]);

  // Task #391 — When this past date has a real workout log, fetch the
  // logged sets and replace the planned exercise list with the actual
  // sets/reps/weights the athlete recorded. Volume = Σ(weight × reps) on
  // completed sets only; partials still surface as "X of Y sets".
  const log = prog.logsByDate[dateKeyOf(date)];
  const setsQ = useQuery<SetLog[]>({
    queryKey: ["/api/workout-logs", log?.id, "sets"],
    enabled: isPast && log?.id != null,
    queryFn: () => fetchJson(`/api/workout-logs/${log!.id}/sets`),
  });
  // Logged sets per planned slot. A swapped slot's sets are stored as the
  // replacement exercise (#58), so they are matched by slot
  // (programExerciseId), never by the slot's original exercise: otherwise
  // a Back Squat → Air Squat day read "Back Squat · 0 of 3 sets · Not
  // logged" and her air squats vanished (Session B, 2026-12-15). A set with
  // no known slot falls back to its exercise.
  const loggedBySlot = useMemo(() => {
    const m = new Map<number, SetLog[]>();
    const rows = exQ.data ?? [];
    const slotIds = new Set(rows.map(pe => pe.id));
    for (const s of (setsQ.data ?? [])) {
      const slot = s.programExerciseId != null && slotIds.has(s.programExerciseId)
        ? s.programExerciseId
        : rows.find(pe => pe.exerciseId === s.exerciseId)?.id;
      if (slot == null) continue;
      const arr = m.get(slot) ?? [];
      arr.push(s);
      m.set(slot, arr);
    }
    m.forEach((arr) => arr.sort((a: SetLog, b: SetLog) => a.setNumber - b.setNumber));
    return m;
  }, [setsQ.data, exQ.data]);
  // Stored loads are pounds; she reads them in her own unit.
  const { weightUnit } = useUnits();
  const unit = weightUnit === "kg" ? "kg" : "lb";
  const totalVolume = useMemo(() => {
    let v = 0;
    for (const s of (setsQ.data ?? [])) {
      if (s.completed && s.weight != null && s.reps != null) v += s.weight * s.reps;
    }
    return Math.round(unit === "kg" ? v / LB_PER_KG : v);
  }, [setsQ.data, unit]);
  const completedSetCount = (setsQ.data ?? []).filter(s => s.completed).length;
  const showLogged = isPast && !!log;

  return (
    <div data-testid="card-session-detail" style={{
      background: V.card, border: `1px solid ${session.color}30`,
      borderRadius: 18, overflow: "hidden", marginBottom: 16, position: "relative",
    }}>
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: 2,
        background: `linear-gradient(90deg,${session.color}80,transparent)`,
      }} />
      <div style={{ padding: "16px 16px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
          <div>
            <div style={{
              fontSize: 9, fontWeight: 700, color: session.color,
              textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 3,
            }}>
              {MONTH_NAMES[date.getMonth()]} {date.getDate()} · Week {info.weekNum}
              {info.isOverridden ? " · Moved" : ""}
            </div>
            <div data-testid="text-session-name" style={{
              fontFamily: V.disp, fontSize: 24, letterSpacing: 0.5, color: V.white, lineHeight: 1,
            }}>{session.name}</div>
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
              {session.muscles.map(m => (
                <div key={m} style={{
                  background: `${session.color}12`, border: `1px solid ${session.color}25`,
                  borderRadius: 20, padding: "2px 8px",
                  fontSize: 9, fontWeight: 700, color: session.color,
                }}>{m}</div>
              ))}
            </div>
          </div>
          <div style={{
            background: V.card2, border: "1px solid #2a2a2a",
            borderRadius: 12, padding: 10, textAlign: "center", flexShrink: 0,
          }}>
            <div style={{ fontFamily: V.disp, fontSize: 22, color: session.color, lineHeight: 1 }}>{session.duration}</div>
            <div style={{ fontSize: 8, fontWeight: 700, color: V.muted, textTransform: "uppercase", letterSpacing: 0.7, marginTop: 1 }}>min</div>
          </div>
        </div>

        {/* Task #391 — Past session "Done" banner with real stats. Only
            shown when there's a finished workout_log on this date. */}
        {showLogged && (
          <div data-testid="banner-session-completed" style={{
            display: "flex", alignItems: "center", gap: 10,
            background: `${V.green}10`, border: `1px solid ${V.green}28`,
            borderRadius: 12, padding: "8px 10px", margin: "0 0 10px",
          }}>
            <div style={{
              width: 22, height: 22, borderRadius: "50%",
              background: `${V.green}20`,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none"
                stroke={V.green} strokeWidth="3.5" strokeLinecap="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div style={{ flex: 1, display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Stat label="Sets" value={String(completedSetCount)} testid="stat-log-sets" />
              <Stat label="Volume" value={`${totalVolume.toLocaleString("en-US")} ${unit}`} testid="stat-log-volume" />
              {log?.duration != null && (
                <Stat label="Time" value={`${Math.round(log.duration / 60)} min`} testid="stat-log-time" />
              )}
              {log?.endedEarly && (
                <Stat label="Status" value="Ended early" testid="stat-log-status" color={V.orange} />
              )}
            </div>
          </div>
        )}

        {exQ.isLoading && (
          <div style={{ fontSize: 12, color: V.muted, padding: "10px 0" }}>Loading exercises…</div>
        )}
        {!exQ.isLoading && (exQ.data ?? []).map((pe, i, arr) => {
          const logged = showLogged ? (loggedBySlot.get(pe.id) ?? []) : [];
          const completedSets = logged.filter(s => s.completed);
          const hasLogged = showLogged && completedSets.length > 0;
          // The lift she did: a swapped slot names its replacement and says
          // what was planned.
          // A slot can hold two lifts: sets before a mid-exercise swap are
          // the original, the rest the replacement (Codex review of #59).
          // Each keeps its own name and sets, in the order she did them.
          const liftIds: number[] = [];
          for (const s of completedSets) if (!liftIds.includes(s.exerciseId)) liftIds.push(s.exerciseId);
          const nameOf = (id: number) => exNameById.get(id) ?? `Exercise #${id}`;
          const title = liftIds.length ? liftIds.map(nameOf).join(" → ") : nameOf(pe.exerciseId);
          const swappedFrom = liftIds.length > 0 && !liftIds.includes(pe.exerciseId);
          const setGroups: Array<{ exerciseId: number; sets: SetLog[] }> = [];
          for (const s of logged) {
            const g = setGroups.find(x => x.exerciseId === s.exerciseId);
            if (g) g.sets.push(s); else setGroups.push({ exerciseId: s.exerciseId, sets: [s] });
          }
          return (
            <div key={pe.id} data-testid={`row-exercise-${pe.id}`} style={{
              display: "flex", alignItems: "flex-start", gap: 10, padding: "9px 0",
              borderBottom: i < arr.length - 1 ? "1px solid #151515" : "none",
            }}>
              <div style={{
                width: 20, height: 20, borderRadius: 6, flexShrink: 0, marginTop: 1,
                background: hasLogged ? `${V.green}15` : `${session.color}12`,
                border: `1px solid ${hasLogged ? V.green + "30" : session.color + "20"}`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <span style={{ fontFamily: V.disp, fontSize: 11, color: hasLogged ? V.green : session.color }}>{i + 1}</span>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, color: V.off }}>
                  {title}
                  {!showLogged && <span style={{ color: V.muted }}> {pe.sets}×{pe.reps}</span>}
                  {showLogged && (
                    <span style={{ color: V.muted, marginLeft: 4 }}>
                      · {completedSets.length} of {pe.sets} sets
                    </span>
                  )}
                  {swappedFrom && (
                    <span data-testid={`text-swapped-from-${pe.id}`} style={{ display: "block", color: V.muted, fontSize: 10, marginTop: 1 }}>
                      swapped from {exNameById.get(pe.exerciseId) ?? "the planned lift"}
                    </span>
                  )}
                </div>
                {hasLogged && (
                  <div data-testid={`logged-sets-${pe.id}`} style={{ marginTop: 4 }}>
                  {setGroups.map(group => (
                  <div key={group.exerciseId} data-testid={`logged-sets-${pe.id}-${group.exerciseId}`} style={{
                    display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 2,
                  }}>
                    {setGroups.length > 1 && (
                      <span style={{ fontSize: 10, color: V.muted, marginRight: 2 }}>{nameOf(group.exerciseId)}</span>
                    )}
                    {group.sets.map(s => (
                      <span key={s.id} style={{
                        fontSize: 10, fontWeight: 700,
                        color: s.completed ? V.off : V.muted,
                        background: s.completed ? `${V.green}10` : "#181818",
                        border: `1px solid ${s.completed ? V.green + "20" : "#222"}`,
                        borderRadius: 6, padding: "1px 6px",
                        textDecoration: s.completed ? "none" : "line-through",
                      }}>
                        {s.weight != null ? `${formatLoad(s.weight, unit)}×` : ""}{s.reps ?? "—"}
                        {s.rpe != null ? ` @${s.rpe}` : ""}
                      </span>
                    ))}
                  </div>
                  ))}
                  </div>
                )}
                {showLogged && !hasLogged && (
                  <div style={{ fontSize: 10, color: V.muted, marginTop: 2 }}>Not logged</div>
                )}
              </div>
            </div>
          );
        })}
        {!exQ.isLoading && (exQ.data ?? []).length === 0 && (
          <div style={{ fontSize: 12, color: V.muted, padding: "8px 0 4px" }}>
            No exercises programmed for this session.
          </div>
        )}
        {/* Past planned session with no log on file — clearly mark as
            skipped so the athlete sees why nothing is rendered below. */}
        {isPast && !log && (exQ.data ?? []).length > 0 && (
          <div data-testid="banner-session-skipped" style={{
            marginTop: 8, padding: "8px 10px", borderRadius: 10,
            background: `${V.red}08`, border: `1px solid ${V.red}22`,
            fontSize: 11, color: V.red, fontWeight: 700,
          }}>
            No workout logged on this day.
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, padding: "12px 16px 16px" }}>
        {isToday && (
          <button
            type="button"
            data-testid="button-start-session"
            onClick={() => setLocation("/workout")}
            style={{
              flex: 2, height: 42, borderRadius: 12,
              background: session.color, border: "none", cursor: "pointer",
              fontFamily: V.disp, fontSize: 16, letterSpacing: 1.5, color: V.bg,
              boxShadow: `0 4px 16px ${session.color}35`,
            }}
          >START SESSION</button>
        )}
        <button
          type="button"
          onClick={onReschedule}
          data-testid="button-reschedule"
          style={{
            flex: 1, height: 42, borderRadius: 12,
            background: "#1a1a1a", border: "1px solid #2a2a2a", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            fontSize: 11, fontWeight: 700, color: V.soft,
          }}
        >
          <Ico d="M8 17l4 4 4-4 M12 12v9 M4.88 4.88A4.004 4.004 0 0 0 4 7v1a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4V7a4 4 0 0 0-4-4H8.12"
            size={13} color={V.muted} />
          Reschedule
        </button>
        {!isToday && (
          <button
            type="button"
            data-testid={isPast ? "button-mark-done" : "button-log-notes"}
            onClick={() => setLocation(isPast ? "/workout" : "/program-detail")}
            style={{
              flex: isPast ? 2 : 1, height: 42, borderRadius: 12,
              background: `${session.color}12`,
              border: `1px solid ${session.color}28`, cursor: "pointer",
              fontSize: 11, fontWeight: 700, color: session.color,
            }}
          >{isPast ? "Mark Done" : "Log Notes"}</button>
        )}
      </div>
    </div>
  );
}

// Task #391 — Compact stat used inside the past-session "completed"
// banner. Kept inline (rather than imported from a shared file) since
// it's only used here and matches the surrounding card styling.
function Stat({ label, value, testid, color = V.white }: { label: string; value: string; testid: string; color?: string }) {
  return (
    <div data-testid={testid}>
      <div style={{ fontFamily: V.disp, fontSize: 16, color, lineHeight: 1 }}>{value}</div>
      <div style={{ fontSize: 7, fontWeight: 700, color: V.muted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 1 }}>
        {label}
      </div>
    </div>
  );
}

function RestDayCard({ date, onConvertToRecovery, pending }: { date: Date; onConvertToRecovery: () => void; pending: boolean }) {
  return (
    <div data-testid="card-rest-day" style={{
      background: V.card, border: "1px solid #1e1e1e",
      borderRadius: 18, padding: 16, marginBottom: 16,
    }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: V.muted, marginBottom: 4 }}>
        {MONTH_NAMES[date.getMonth()]} {date.getDate()} · Rest Day
      </div>
      <div style={{ fontSize: 13, color: V.soft, lineHeight: 1.6, marginBottom: 12 }}>
        Scheduled rest. Use this time for recovery work, nutrition focus, or light mobility.
      </div>
      <button
        type="button"
        data-testid="button-convert-recovery"
        onClick={onConvertToRecovery}
        disabled={pending}
        style={{
          background: `${V.green}12`, border: `1px solid ${V.green}25`,
          borderRadius: 11, padding: "8px 16px", cursor: pending ? "wait" : "pointer",
          fontSize: 11, fontWeight: 700, color: V.green, opacity: pending ? 0.6 : 1,
        }}
      >
        {pending ? "Saving…" : "Convert to Recovery Session"}
      </button>
    </div>
  );
}

// ── Reschedule bottom-sheet ─────────────────────────────────────────
function RescheduleSheet({ prog, source, onClose }: { prog: TrainingProgram; source: Date; onClose: () => void }) {
  const { setOverride } = useRescheduleOverrides(prog.active.id);
  const { toast } = useToast();
  const sourceInfo = getSessionForDate(prog, source);
  const sourceKey = sourceInfo?.sessionKey;
  // Task #392 — Free-form date picker. Athletes can drag a session to any
  // in-program date (vacation/travel) instead of being capped at ±2/±3.
  // Default the picker to the source date so the input opens near the
  // session being moved.
  const [pickedDateKey, setPickedDateKey] = useState<string>(dateKeyOf(source));
  const minDateKey = dateKeyOf(prog.programStart);
  const maxDateKey = dateKeyOf(addDays(prog.programStart, prog.totalWeeks * 7 - 1));

  const offsets = [-2, -1, 1, 2, 3];

  // Parse the YYYY-MM-DD value back into a local Date so the conflict
  // preview + move() use the same calendar day the athlete picked
  // (avoids the UTC drift you get from `new Date("2026-05-04")`).
  const pickedDate = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(pickedDateKey);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }, [pickedDateKey]);
  const pickedInfo = pickedDate ? getSessionForDate(prog, pickedDate) : null;
  const pickedSk = pickedInfo?.sessionKey;
  const pickedSession = pickedSk ? prog.sessionsByKey[pickedSk] : null;
  const pickedIsRest = !pickedSk || pickedSk === REST_KEY;
  const pickedIsSource = pickedDate && dateKeyOf(pickedDate) === dateKeyOf(source);
  const pickedInWindow = pickedDate ? isWithinProgramWindow(prog, pickedDate) : false;

  const move = async (target: Date) => {
    if (!sourceKey || sourceKey === REST_KEY) {
      toast({ title: "Nothing to move from this date", variant: "destructive" });
      return;
    }
    if (!isWithinProgramWindow(prog, target)) {
      toast({ title: "Target date is outside your program", variant: "destructive" });
      return;
    }
    try {
      // Two writes: target gets the moved session, source becomes Rest.
      await setOverride.mutateAsync({ dateKey: dateKeyOf(target), sessionKey: sourceKey });
      await setOverride.mutateAsync({ dateKey: dateKeyOf(source), sessionKey: REST_KEY });
      toast({ title: `Moved to ${MONTH_NAMES[target.getMonth()]} ${target.getDate()}` });
      onClose();
    } catch {
      toast({ title: "Reschedule failed", variant: "destructive" });
    }
  };

  return (
    <div
      data-testid="sheet-reschedule"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, zIndex: 200,
        background: "rgba(0,0,0,.85)", backdropFilter: "blur(8px)",
        display: "flex", alignItems: "flex-end",
      }}
    >
      <div onClick={e => e.stopPropagation()} style={{
        width: "100%", maxWidth: 512, margin: "0 auto",
        background: "#141414", borderRadius: "22px 22px 0 0",
        border: "1px solid #242424", borderBottom: "none",
        padding: "20px 20px 36px",
      }}>
        <div style={{ textAlign: "center", marginBottom: 18 }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: "#2a2a2a", margin: "0 auto 12px" }} />
          <div style={{ fontFamily: V.disp, fontSize: 22, letterSpacing: 0.5 }}>RESCHEDULE SESSION</div>
          <div style={{ fontSize: 11, color: V.muted, marginTop: 4 }}>
            Move {MONTH_NAMES[source.getMonth()]} {source.getDate()} to any in-program date
          </div>
        </div>

        {/* Task #392 — Free-form date picker for moves beyond ±3 days. */}
        <div style={{ marginBottom: 14 }}>
          <div style={{
            fontSize: 9, fontWeight: 700, color: V.muted,
            textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 6,
          }}>Pick any date</div>
          <div style={{
            display: "flex", gap: 8, alignItems: "stretch",
            background: "#1a1a1a", border: "1px solid #2a2a2a",
            borderRadius: 13, padding: 8,
          }}>
            <input
              type="date"
              data-testid="input-reschedule-date"
              value={pickedDateKey}
              min={minDateKey}
              max={maxDateKey}
              onChange={(e) => setPickedDateKey(e.target.value)}
              style={{
                flex: 1, background: "#0f0f0f", color: V.white,
                border: "1px solid #2a2a2a", borderRadius: 9,
                padding: "8px 10px", fontFamily: V.sans, fontSize: 13,
                colorScheme: "dark",
              }}
            />
            <button
              type="button"
              data-testid="button-reschedule-pick"
              disabled={
                setOverride.isPending || !pickedDate ||
                !pickedInWindow || !!pickedIsSource
              }
              onClick={() => pickedDate && move(pickedDate)}
              style={{
                padding: "0 14px", borderRadius: 9,
                background:
                  !pickedDate || !pickedInWindow || pickedIsSource
                    ? "#2a2a2a"
                    : V.volt,
                color:
                  !pickedDate || !pickedInWindow || pickedIsSource
                    ? V.muted
                    : V.bg,
                border: "none",
                cursor:
                  setOverride.isPending || !pickedDate || !pickedInWindow || pickedIsSource
                    ? "not-allowed"
                    : "pointer",
                fontFamily: V.disp, fontSize: 14, letterSpacing: 1,
              }}
            >MOVE</button>
          </div>
          {pickedDate && (
            <div data-testid="status-reschedule-pick" style={{
              fontSize: 11, marginTop: 6, paddingLeft: 2,
              color: !pickedInWindow ? V.red
                : pickedIsSource ? V.muted
                : pickedIsRest ? V.green
                : (pickedSession?.color || V.orange),
              fontWeight: 700,
            }}>
              {!pickedInWindow
                ? "Outside your program window"
                : pickedIsSource
                ? "That's the same day"
                : pickedIsRest
                ? "Free — no conflict"
                : `Conflict: ${pickedSk} already scheduled`}
            </div>
          )}
        </div>

        <div style={{
          fontSize: 9, fontWeight: 700, color: V.muted,
          textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 6,
        }}>Quick offsets</div>
        {offsets.map(offset => {
          const target = addDays(source, offset);
          const info = getSessionForDate(prog, target);
          const sk = info?.sessionKey;
          const targetSession = sk ? prog.sessionsByKey[sk] : null;
          const isRest = !sk || sk === REST_KEY;
          const dk = dateKeyOf(target);
          return (
            <button
              key={offset}
              type="button"
              data-testid={`button-reschedule-offset-${offset}`}
              onClick={() => move(target)}
              disabled={setOverride.isPending}
              style={{
                display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between",
                background: "#1a1a1a", border: "1px solid #2a2a2a",
                borderRadius: 13, padding: "12px 16px",
                cursor: setOverride.isPending ? "wait" : "pointer",
                marginBottom: 6, opacity: setOverride.isPending ? 0.6 : 1,
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700, color: V.white }}>
                {MONTH_NAMES[target.getMonth()]} {target.getDate()}
                <span style={{ fontSize: 11, fontWeight: 400, color: V.muted, marginLeft: 8 }}>
                  ({offset > 0 ? `+${offset}` : offset} day{Math.abs(offset) !== 1 ? "s" : ""})
                </span>
              </span>
              <span data-testid={`status-offset-${offset}`} style={{
                fontSize: 11, color: isRest ? V.green : (targetSession?.color || V.muted), fontWeight: 700,
              }}>
                {isRest ? "Free" : `Conflict: ${sk}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Program tab (10-week timeline) ──────────────────────────────────
function ProgramTab({ prog }: { prog: TrainingProgram }) {
  const [expandWeek, setExpandWeek] = useState<number | null>(prog.currentWeek);
  return (
    <div style={{ padding: "20px 20px 0" }} data-testid="tab-content-program">
      <div style={{ fontFamily: V.disp, fontSize: 22, letterSpacing: 1, marginBottom: 6 }}>
        {prog.totalWeeks}-WEEK PROGRAM
      </div>
      <div style={{ fontSize: 12, color: V.muted, marginBottom: 16 }}>{prog.program.name}</div>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, overflowX: "auto" }}>
        {prog.phases.map(p => (
          <div key={p.name} data-testid={`chip-phase-${p.name.toLowerCase()}`} style={{
            flexShrink: 0, display: "flex", alignItems: "center", gap: 6,
            background: V.card, border: `1px solid ${p.color}25`,
            borderRadius: 20, padding: "5px 10px",
          }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: p.color }} />
            <span style={{ fontSize: 10, fontWeight: 700, color: p.color }}>{p.name}</span>
          </div>
        ))}
      </div>

      {Array.from({ length: prog.totalWeeks }, (_, wi) => {
        const weekNum = wi + 1;
        const phase = phaseForWeek(prog.phases, weekNum);
        const pattern = prog.weekPatterns[weekNum] || [];
        const isCurrentWeek = weekNum === prog.currentWeek;
        const isExpanded = expandWeek === weekNum;
        const isPast = weekNum < prog.currentWeek;
        return (
          <div key={weekNum} data-testid={`row-week-${weekNum}`} style={{
            background: V.card,
            border: `1px solid ${isCurrentWeek ? phase?.color + "40" : V.border}`,
            borderRadius: 16, marginBottom: 8, overflow: "hidden",
            boxShadow: isCurrentWeek ? `0 0 16px ${phase?.color}15` : "none",
            transition: "border-color .2s",
          }}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setExpandWeek(isExpanded ? null : weekNum)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setExpandWeek(isExpanded ? null : weekNum); }}
              style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}
            >
              <div style={{
                width: 40, height: 40, borderRadius: 11, flexShrink: 0,
                background: isCurrentWeek ? `${phase?.color}18` : isPast ? `${phase?.color}0a` : "#1a1a1a",
                border: `1px solid ${isCurrentWeek ? phase?.color + "40" : isPast ? phase?.color + "20" : "#2a2a2a"}`,
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center", position: "relative",
              }}>
                {isPast && !isCurrentWeek && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                    stroke={phase?.color} strokeWidth="2.5" strokeLinecap="round"
                    opacity=".6"><polyline points="20 6 9 17 4 12" /></svg>
                )}
                {!isPast && (
                  <>
                    <span style={{ fontFamily: V.disp, fontSize: 11, color: isCurrentWeek ? phase?.color : V.muted, lineHeight: 1 }}>WK</span>
                    <span style={{ fontFamily: V.disp, fontSize: 18, color: isCurrentWeek ? phase?.color : V.muted, lineHeight: 1 }}>{weekNum}</span>
                  </>
                )}
                {isCurrentWeek && (
                  <div style={{
                    position: "absolute", top: -2, right: -2,
                    width: 8, height: 8, borderRadius: "50%", background: phase?.color,
                    boxShadow: `0 0 6px ${phase?.color}`,
                  }} />
                )}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: isCurrentWeek ? phase?.color : V.white }}>
                    Week {weekNum}{isCurrentWeek ? " · Current" : ""}
                  </span>
                  {phase && (
                    <div style={{
                      background: `${phase.color}12`, border: `1px solid ${phase.color}25`,
                      borderRadius: 20, padding: "1px 8px",
                      fontSize: 8, fontWeight: 700, color: phase.color,
                      textTransform: "uppercase", letterSpacing: 0.7,
                    }}>{phase.name}</div>
                  )}
                </div>
                <div style={{ fontSize: 10, color: V.muted }}>{phase?.desc}</div>
              </div>
              <div style={{ display: "flex", gap: 3 }}>
                {pattern.map((s, i) => (
                  <div key={i} style={{
                    width: 6, height: 6, borderRadius: "50%",
                    background: s === REST_KEY ? V.border2 : prog.sessionsByKey[s]?.color || V.muted,
                    opacity: isPast ? 0.6 : s === REST_KEY ? 0.3 : 1,
                  }} />
                ))}
              </div>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                stroke={V.muted} strokeWidth="2.5" strokeLinecap="round"
                style={{ transform: isExpanded ? "rotate(90deg)" : "none", transition: "transform .2s", flexShrink: 0 }}>
                <path d="M9 18l6-6-6-6" />
              </svg>
            </div>
            {isExpanded && (
              <div data-testid={`week-expanded-${weekNum}`} style={{ borderTop: "1px solid #1a1a1a", padding: "12px 16px 14px" }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {DOW_NAMES.map((day, di) => {
                    const sk = pattern[di];
                    const session = sk ? prog.sessionsByKey[sk] : null;
                    const isRest = sk === REST_KEY;
                    return (
                      <div key={di} style={{
                        flex: 1, minWidth: 38,
                        background: isRest ? "transparent" : `${session?.color}10`,
                        border: `1px solid ${isRest ? "#1a1a1a" : session?.color + "28"}`,
                        borderRadius: 10, padding: "8px 4px", textAlign: "center",
                      }}>
                        <div style={{ fontSize: 7, fontWeight: 700, color: V.muted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 3 }}>{day}</div>
                        <div style={{ fontFamily: V.disp, fontSize: 13, color: isRest ? V.muted : session?.color, lineHeight: 1 }}>{sk}</div>
                        {!isRest && session && (
                          <div style={{ fontSize: 6, color: V.muted, marginTop: 2, lineHeight: 1.2 }}>
                            {session.name.split(" ").slice(0, 1).join(" ")}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div style={{ height: 20 }} />
    </div>
  );
}

// ── Upcoming tab ────────────────────────────────────────────────────
function UpcomingTab({ prog }: { prog: TrainingProgram }) {
  const [, setLocation] = useLocation();
  const today = startOfDay(new Date());
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const last = days[days.length - 1];
  const startStr = `${MONTH_NAMES[today.getMonth()]} ${today.getDate()}`;
  const endStr = `${MONTH_NAMES[last.getMonth()]} ${last.getDate()}`;

  const startInfo = getSessionForDate(prog, today);
  const endInfo = getSessionForDate(prog, last);
  const wkRange = startInfo && endInfo
    ? (startInfo.weekNum === endInfo.weekNum ? `Week ${startInfo.weekNum}` : `Week ${startInfo.weekNum}–${endInfo.weekNum}`)
    : "";

  // Deload countdown
  const deloadPhase = prog.phases.find(p => p.name === "Deload");
  const deloadWeek = deloadPhase?.weeks?.[0] ?? null;
  const weeksToDeload = deloadWeek != null ? Math.max(0, deloadWeek - prog.currentWeek) : null;
  const deloadStartDate = deloadWeek != null
    ? addDays(prog.programStart, (deloadWeek - 1) * 7)
    : null;

  return (
    <div style={{ padding: "20px 20px 0" }} data-testid="tab-content-upcoming">
      <div style={{ fontFamily: V.disp, fontSize: 22, letterSpacing: 1, marginBottom: 6 }}>NEXT 7 DAYS</div>
      <div style={{ fontSize: 12, color: V.muted, marginBottom: 16 }}>{startStr} – {endStr} · {wkRange}</div>

      {days.map((d, i) => {
        const info = getSessionForDate(prog, d);
        const sk = info?.sessionKey;
        const session = sk ? prog.sessionsByKey[sk] : null;
        const isRest = !sk || sk === REST_KEY;
        const isToday_ = i === 0;
        const dayName = DOW_NAMES[(d.getDay() + 6) % 7];
        const c = session?.color || V.muted;
        return (
          <div key={i} data-testid={`row-upcoming-${dateKeyOf(d)}`} style={{
            background: isToday_ ? `color-mix(in srgb, ${V.volt} 3%, transparent)` : V.card,
            border: `1.5px solid ${isToday_ ? `color-mix(in srgb, ${V.volt} 21%, transparent)` : isRest ? "#1a1a1a" : c + "25"}`,
            borderRadius: 16, marginBottom: 8, overflow: "hidden", position: "relative",
          }}>
            {isToday_ && (
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2,
                background: `linear-gradient(90deg,color-mix(in srgb, ${V.volt} 50%, transparent),transparent)` }} />
            )}
            {!isRest && !isToday_ && (
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2,
                background: `linear-gradient(90deg,${c}60,transparent)` }} />
            )}
            <div style={{ padding: "14px 16px", display: "flex", gap: 12, alignItems: "center" }}>
              <div style={{
                width: 52, height: 52, borderRadius: 14, flexShrink: 0,
                background: isToday_ ? `color-mix(in srgb, ${V.volt} 8%, transparent)` : "#1a1a1a",
                border: `1px solid ${isToday_ ? `color-mix(in srgb, ${V.volt} 25%, transparent)` : "#2a2a2a"}`,
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              }}>
                <div style={{ fontSize: 8, fontWeight: 700, color: isToday_ ? V.volt : V.muted, textTransform: "uppercase" }}>{dayName}</div>
                <div style={{ fontFamily: V.disp, fontSize: 24, color: isToday_ ? V.volt : V.white, lineHeight: 1 }}>{d.getDate()}</div>
                <div style={{ fontSize: 7, color: isToday_ ? V.volt : V.muted }}>{MONTH_NAMES[d.getMonth()]}</div>
              </div>
              {!isRest && session ? (
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: c, boxShadow: `0 0 5px ${c}80` }} />
                    <span style={{ fontSize: 14, fontWeight: 700, color: V.white }}>{session.name}</span>
                    {isToday_ && (
                      <div style={{
                        background: `color-mix(in srgb, ${V.volt} 8%, transparent)`, border: `1px solid color-mix(in srgb, ${V.volt} 19%, transparent)`,
                        borderRadius: 20, padding: "1px 8px",
                        fontSize: 8, fontWeight: 700, color: V.volt,
                      }}>TODAY</div>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 4 }}>
                    {session.muscles.map(m => (
                      <span key={m} style={{ fontSize: 9, fontWeight: 700, color: V.muted }}>{m}</span>
                    ))}
                  </div>
                  <div style={{ fontSize: 10, color: V.muted }}>
                    {session.duration} min{session.programWorkoutId ? "" : " · planned"}
                  </div>
                </div>
              ) : (
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: V.muted, marginBottom: 2 }}>Rest Day</div>
                  <div style={{ fontSize: 10, color: V.muted }}>Recovery · mobility · nutrition focus</div>
                </div>
              )}
              {!isRest && (
                <button
                  type="button"
                  data-testid={isToday_ ? "button-upcoming-start" : `button-upcoming-view-${dateKeyOf(d)}`}
                  onClick={() => setLocation(isToday_ ? "/workout" : "/program-detail")}
                  style={{
                    height: 36, padding: "0 14px", borderRadius: 11, flexShrink: 0,
                    background: isToday_ ? V.volt : `${c}12`,
                    border: `1px solid ${isToday_ ? V.volt : c + "28"}`, cursor: "pointer",
                    fontFamily: V.disp, fontSize: 14, letterSpacing: 1,
                    color: isToday_ ? V.bg : c,
                    boxShadow: isToday_ ? `0 4px 14px color-mix(in srgb, ${V.volt} 21%, transparent)` : "none",
                  }}
                >{isToday_ ? "START" : "VIEW"}</button>
              )}
            </div>
          </div>
        );
      })}

      {deloadWeek != null && weeksToDeload != null && (
        <div data-testid="card-deload-countdown" style={{
          background: `${V.green}08`, border: `1px solid ${V.green}20`,
          borderRadius: 16, padding: "14px 16px", marginBottom: 24,
          display: "flex", alignItems: "center", gap: 14,
        }}>
          <div style={{
            width: 48, height: 48, borderRadius: 13, flexShrink: 0,
            background: `${V.green}14`, border: `1px solid ${V.green}28`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <Ico d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 6v6l4 2" size={20} color={V.green} />
          </div>
          <div>
            <div style={{ fontSize: 9, fontWeight: 700, color: V.green, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 2 }}>
              Deload Week
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: V.white, marginBottom: 1 }}>
              {weeksToDeload === 0 ? "This week" : `${weeksToDeload} week${weeksToDeload === 1 ? "" : "s"} away`} · Week {deloadWeek}
            </div>
            <div style={{ fontSize: 11, color: V.muted }}>
              {deloadStartDate ? `${MONTH_NAMES[deloadStartDate.getMonth()]} ${deloadStartDate.getDate()} · ` : ""}50% volume · full recovery
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
