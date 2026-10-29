// Task #385 — Shared training-calendar primitives.
// Centralises the data fetch + derivation pipeline that maps the
// athlete's active program (UserProgram + ProgramWorkout rows) onto
// calendar dates so both the /schedule training tabs and the dashboard
// expandable card render off identical state. Keeps phase derivation,
// session-key assignment, override merging, and the small visual
// primitives (PhaseProgressBar, SessionDot) in one place so the two
// surfaces never drift.
import { useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { Program, ProgramWorkout, UserProgram, TrainingRescheduleOverride, WorkoutLog } from "@shared/schema";
import { apiRequest, queryClient } from "./queryClient";

export const V = {
  bg: "var(--ink)", card: "var(--ink-3)", card2: "var(--ink-4)",
  border: "var(--seam)", border2: "var(--seam-b)",
  volt: "var(--volt)", white: "var(--t1)", off: "var(--t2)", muted: "var(--t5)", soft: "var(--t4)",
  red: "#FF453A", orange: "#FF9F0A", blue: "#0A84FF",
  green: "#30D158", purple: "#BF5AF2", teal: "#5AC8FA",
  disp: "var(--font-display)",
  sans: "var(--font-sans)",
} as const;

// Palette for letter-keyed sessions. The key indexes into this when we
// can't find an explicit color in the program data; A→blue, B→volt, etc.
const SESSION_PALETTE: string[] = [V.blue, V.volt, V.teal, V.purple, V.orange, V.green, V.red];

export const REST_KEY = "R";
export const RECOVERY_KEY = "REC";
export const DELOAD_KEY = "DL";

export type Phase = {
  name: string;
  weeks: number[];
  color: string;
  desc: string;
};

export type SessionDef = {
  key: string;
  name: string;
  color: string;
  muscles: string[];
  duration: number;
  programWorkoutId: number | null;  // null for synthetic R/REC/DL
};

export type DayInfo = {
  sessionKey: string;
  weekNum: number;
  dayOfWeek: number; // 0=Mon..6=Sun
  programWorkoutId: number | null;
  isOverridden: boolean;
};

export type TrainingProgram = {
  active: UserProgram;
  program: Program;
  totalWeeks: number;
  currentWeek: number;       // the program's own week (user_programs.currentWeek), clamped 1..totalWeeks
  programStart: Date;        // anchor (Monday-aligned) for week 1 day 1
  startedOn: Date;           // the actual day the athlete started; earlier days aren't "missed"
  phases: Phase[];
  sessionsByKey: Record<string, SessionDef>;
  // Map weekNumber → 7-element array of session keys (Mon..Sun). When the
  // program has no workout for a given (week, dayOfWeek) we fill REST_KEY.
  weekPatterns: Record<number, string[]>;
  // Map weekNumber → 7-element array of programWorkout IDs (or null). Used
  // by `getSessionForDate` so exercise lookups return THAT date's actual
  // workout — not the first occurrence of the same dayLabel as we'd get
  // from `sessionsByKey`. Critical for any program where the same session
  // letter has different exercises across weeks.
  workoutsByWeekDay: Record<number, (number | null)[]>;
  overrides: Record<string, string>; // dateKey (YYYY-MM-DD) → sessionKey
  totalSessionsPlanned: number;
  sessionsCompleted: number;
  // Task #391 — Real workout logs joined onto the calendar. Keyed by the
  // dateKey of completedAt so past day cells and SessionDetailCard can
  // distinguish completed (log present) vs skipped (planned, no log).
  // Only finished (isFinished===true) logs are indexed here. When multiple
  // finished logs land on the same date, the most-recent wins.
  logsByDate: Record<string, WorkoutLog>;
};

// ── Date helpers ────────────────────────────────────────────────────
export function dateKeyOf(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Snap a date back to the most-recent Monday (so program week boundaries
// always start on Monday regardless of when the athlete enrolled).
export function snapToMonday(d: Date): Date {
  const x = startOfDay(d);
  const dow = x.getDay(); // 0=Sun
  const offset = dow === 0 ? -6 : 1 - dow;
  x.setDate(x.getDate() + offset);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function daysBetween(a: Date, b: Date): number {
  const ms = startOfDay(a).getTime() - startOfDay(b).getTime();
  return Math.round(ms / 86_400_000);
}

// ── Phase derivation (fallback) ─────────────────────────────────────
// Splits totalWeeks into Accumulation / Intensification / Peaking /
// Deload using the canonical 30/40/20/10 ratio with floors so very
// short programs still get something reasonable. Always assigns the
// final week to Deload if total ≥ 4. Phases with 0 weeks are dropped
// so the progress bar never renders empty segments.
const PHASE_DEFS: Array<{ name: string; color: string; desc: string }> = [
  { name: "Accumulation", color: V.blue, desc: "Volume build · 3–4 sets · RPE 7–8" },
  { name: "Intensification", color: V.volt, desc: "Load increase · 4–5 sets · RPE 8–9" },
  { name: "Peaking", color: V.orange, desc: "Strength peak · 5×3 · RPE 9–9.5" },
  { name: "Deload", color: V.green, desc: "50% volume · full recovery" },
];

// Per-program phase metadata. Mirrors PHASE_INFO in pages/program-detail.tsx
// so the calendar shows the program's actual phase layout (Hypertrophy /
// Strength) instead of falling back to the generic 30/40/20/10 split. We
// inline the table here (rather than importing the page) to keep the lib
// import-graph clean. Keep both in sync if you change one.
const PROGRAM_PHASES: Record<string, Array<{ name: string; description: string; weeks: [number, number] }>> = {
  powerbuilding: [
    { name: "Hypertrophy", description: "High volume training to build muscle size. Focus on controlled reps, moderate weight, and progressive overload through volume.", weeks: [1, 5] },
    { name: "Strength", description: "Shift to heavier loads with lower reps. Build peak strength on the big compound lifts while maintaining muscle.", weeks: [6, 10] },
  ],
  fundamentals_fullbody: [
    { name: "Hypertrophy Base", description: "Build a strong foundation with higher rep ranges. Learn movement patterns while developing muscle and work capacity.", weeks: [1, 4] },
    { name: "Strength Base", description: "Progress to heavier loads as your technique improves. Develop raw strength while keeping the muscle you've built.", weeks: [5, 8] },
  ],
  fundamentals_upper_lower: [
    { name: "Hypertrophy Base", description: "Alternate upper and lower days with moderate to high reps. Build muscle across your entire frame with balanced volume.", weeks: [1, 4] },
    { name: "Strength Base", description: "Increase intensity while keeping the upper/lower structure. Push your compound lifts to new personal records.", weeks: [5, 8] },
  ],
  fundamentals_bodypart: [
    { name: "Hypertrophy Base", description: "Dedicated days per muscle group with higher volume. Each session targets a specific area for maximum growth stimulus.", weeks: [1, 4] },
    { name: "Strength Base", description: "Maintain the body part focus while shifting to heavier compound movements. Build strength in your weakest areas.", weeks: [5, 8] },
  ],
};

// Resolve a phase color from its name. Recognised buckets (Accumulation /
// Hypertrophy = blue, Intensification / Strength = volt, Peaking = orange,
// Deload = green) keep the mockup's color story intact regardless of
// whether phases come from PROGRAM_PHASES or the fallback split.
function colorForPhaseName(name: string): string {
  const n = name.toLowerCase();
  if (/accum|hyper/.test(n)) return V.blue;
  if (/intens|strength/.test(n)) return V.volt;
  if (/peak/.test(n)) return V.orange;
  if (/deload|recovery/.test(n)) return V.green;
  return V.volt;
}

// Read real phase data from the program when available, otherwise fall
// back to the canonical 30/40/20/10 split. We always clamp the
// per-phase week ranges to [1..totalWeeks] so a stale PROGRAM_PHASES
// entry (e.g. weeks [1..10] on a 6-week program) can never produce
// out-of-bounds segments.
export function derivePhasesForProgram(
  programType: string | null | undefined,
  totalWeeks: number,
): Phase[] {
  const real = programType ? PROGRAM_PHASES[programType] : undefined;
  if (real && real.length > 0) {
    const out: Phase[] = [];
    for (const p of real) {
      const lo = Math.max(1, p.weeks[0]);
      const hi = Math.min(totalWeeks, p.weeks[1]);
      if (hi < lo) continue;
      const weeks: number[] = [];
      for (let w = lo; w <= hi; w++) weeks.push(w);
      out.push({ name: p.name, weeks, color: colorForPhaseName(p.name), desc: p.description });
    }
    if (out.length > 0) return out;
  }
  return derivePhases(totalWeeks);
}

export function derivePhases(totalWeeks: number): Phase[] {
  const total = Math.max(1, totalWeeks | 0);
  if (total === 1) {
    return [{ ...PHASE_DEFS[0], weeks: [1] }];
  }
  if (total <= 3) {
    const accum = Array.from({ length: total - 1 }, (_, i) => i + 1);
    return [
      { ...PHASE_DEFS[0], weeks: accum },
      { ...PHASE_DEFS[3], weeks: [total] },
    ];
  }
  const deload = 1;
  const peakRaw = Math.max(1, Math.round(total * 0.2));
  const peaking = Math.min(peakRaw, total - 3);
  const remaining = total - deload - peaking;
  const accum = Math.max(1, Math.round(remaining * 0.43));
  const inten = Math.max(1, remaining - accum);
  const counts = [accum, inten, peaking, deload];
  const out: Phase[] = [];
  let w = 1;
  counts.forEach((c, i) => {
    if (c <= 0) return;
    const weeks: number[] = [];
    for (let k = 0; k < c; k++) weeks.push(w++);
    out.push({ ...PHASE_DEFS[i], weeks });
  });
  return out;
}

export function phaseForWeek(phases: Phase[], week: number): Phase | undefined {
  return phases.find(p => p.weeks.includes(week));
}

// ── Session-key assignment from ProgramWorkouts ─────────────────────
// Each unique dayLabel becomes a single letter (A..F). dayNumber on the
// row already tells us its weekday (1=Mon..7=Sun) so we can build a
// 7-cell pattern per week deterministically.
function assignSessionKeys(workouts: ProgramWorkout[]): { byLabel: Map<string, string>; ordered: string[] } {
  const seen = new Map<string, string>();
  const ordered: string[] = [];
  // Deterministic order: by week 1 day order first, then by workout id.
  const sorted = [...workouts].sort((a, b) => {
    if (a.weekNumber !== b.weekNumber) return a.weekNumber - b.weekNumber;
    if (a.dayNumber !== b.dayNumber) return a.dayNumber - b.dayNumber;
    return a.id - b.id;
  });
  for (const w of sorted) {
    const label = (w.dayLabel || `Day ${w.dayNumber}`).trim();
    if (!seen.has(label)) {
      const letter = String.fromCharCode(65 + seen.size);
      seen.set(label, letter);
      ordered.push(letter);
    }
  }
  return { byLabel: seen, ordered };
}

// Synthesize session metadata. For real workouts we pull from the row;
// for the special R/REC/DL keys we use built-in placeholders.
function buildSessions(workouts: ProgramWorkout[], byLabel: Map<string, string>): Record<string, SessionDef> {
  const out: Record<string, SessionDef> = {
    [REST_KEY]: { key: REST_KEY, name: "Rest", color: V.muted, muscles: [], duration: 0, programWorkoutId: null },
    [RECOVERY_KEY]: { key: RECOVERY_KEY, name: "Recovery", color: V.green, muscles: ["Mobility"], duration: 30, programWorkoutId: null },
    [DELOAD_KEY]: { key: DELOAD_KEY, name: "Deload", color: V.green, muscles: ["Full Body"], duration: 40, programWorkoutId: null },
  };
  // Pick the first workout per label as the canonical session
  const seenKeys = new Set<string>();
  for (const w of workouts) {
    const label = (w.dayLabel || `Day ${w.dayNumber}`).trim();
    const key = byLabel.get(label)!;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const palette = SESSION_PALETTE[key.charCodeAt(0) - 65] || V.volt;
    out[key] = {
      key,
      name: label,
      color: palette,
      muscles: muscleGroupsFromLabel(label),
      duration: estimateDurationFromLabel(label),
      programWorkoutId: w.id,
    };
  }
  return out;
}

// Heuristic muscle-group chips from the dayLabel. We only have the
// label as a signal until exercises are loaded; a real session-detail
// view will replace these with actual muscle groups.
function muscleGroupsFromLabel(label: string): string[] {
  const l = label.toLowerCase();
  const tags: string[] = [];
  if (/upper|push|chest|shoulder|triceps?/.test(l)) tags.push("Upper");
  if (/lower|squat|leg|quad|hamstring|glute/.test(l)) tags.push("Lower");
  if (/back|pull|row/.test(l)) tags.push("Back");
  if (/core|abs/.test(l)) tags.push("Core");
  if (tags.length === 0) tags.push("Full Body");
  return tags;
}

function estimateDurationFromLabel(label: string): number {
  const l = label.toLowerCase();
  if (/deload|recovery|mobility/.test(l)) return 40;
  if (/full|total/.test(l)) return 75;
  return 60;
}

// Map (week, day-of-week 0..6) → workout. dayNumber on the row is 1..7
// where 1=Mon by convention; we coerce anything outside that range to
// dayNumber-1 mod 7 so we never crash on unusual data.
function buildWeekPatterns(
  workouts: ProgramWorkout[],
  totalWeeks: number,
  byLabel: Map<string, string>,
): { keys: Record<number, string[]>; ids: Record<number, (number | null)[]> } {
  const keys: Record<number, string[]> = {};
  const ids: Record<number, (number | null)[]> = {};
  for (let w = 1; w <= totalWeeks; w++) {
    keys[w] = Array(7).fill(REST_KEY);
    ids[w] = Array(7).fill(null);
  }
  for (const wkt of workouts) {
    const week = wkt.weekNumber;
    if (!keys[week]) continue;
    const dow = ((wkt.dayNumber - 1) % 7 + 7) % 7;
    const label = (wkt.dayLabel || `Day ${wkt.dayNumber}`).trim();
    const key = byLabel.get(label) || REST_KEY;
    keys[week][dow] = key;
    ids[week][dow] = wkt.id;
  }
  return { keys, ids };
}

// ── Hooks ───────────────────────────────────────────────────────────
export function useTrainingProgram(): {
  data: TrainingProgram | null;
  isLoading: boolean;
  hasProgram: boolean;
  isLogsLoading: boolean;
} {
  const activeQ = useQuery<UserProgram | null>({ queryKey: ["/api/active-program"] });
  const programId = activeQ.data?.programId ?? null;
  const programQ = useQuery<Program>({
    queryKey: ["/api/programs", programId],
    enabled: programId != null,
  });
  const workoutsQ = useQuery<ProgramWorkout[]>({
    queryKey: ["/api/programs", programId, "workouts"],
    enabled: programId != null,
    queryFn: async () => {
      const res = await fetch(`/api/programs/${programId}/workouts`);
      return res.json();
    },
  });
  const overridesQ = useQuery<TrainingRescheduleOverride[]>({
    queryKey: ["/api/training-reschedule-overrides", activeQ.data?.id],
    enabled: activeQ.data?.id != null,
    queryFn: async () => {
      const res = await fetch(`/api/training-reschedule-overrides?userProgramId=${activeQ.data!.id}`);
      return res.json();
    },
  });
  // Task #391 — Real workout logs for this user-program. Used to mark
  // past calendar cells completed/skipped, drive the hero "Sessions Done"
  // counter, and surface actual sets/reps/weights when the athlete taps
  // a past day.
  const logsQ = useQuery<WorkoutLog[]>({
    queryKey: ["/api/user-programs", activeQ.data?.id, "workout-logs"],
    enabled: activeQ.data?.id != null,
    queryFn: async () => {
      const res = await fetch(`/api/user-programs/${activeQ.data!.id}/workout-logs`);
      return res.json();
    },
  });

  const isLoading = activeQ.isLoading || (programId != null && (programQ.isLoading || workoutsQ.isLoading));
  const hasProgram = !!activeQ.data && !!programQ.data;
  // Task #391 — Surface log-fetch loading state separately so callers
  // (CalendarTab) can defer "skipped" markers on past days until logs
  // have actually loaded — otherwise an empty `logsByDate` during the
  // first paint flashes every past day as a red X for ~100ms.
  const isLogsLoading = activeQ.data?.id != null && logsQ.isLoading;

  const data = useMemo<TrainingProgram | null>(() => {
    if (!activeQ.data || !programQ.data || !workoutsQ.data) return null;
    const active = activeQ.data;
    const program = programQ.data;
    const workouts = workoutsQ.data;
    const totalWeeks = Math.max(1, program.totalWeeks || 1);
    const startRaw = active.startedAt ? new Date(active.startedAt) : new Date();
    const programStart = snapToMonday(startRaw);
    const today = startOfDay(new Date());
    const elapsedDays = Math.max(0, daysBetween(today, programStart));
    const elapsedWeek = Math.floor(elapsedDays / 7) + 1;
    // Train shows the program's own position (advances when a session is
    // finished), so the calendar hero uses the same number instead of a
    // calendar-elapsed estimate that disagreed with it.
    const currentWeek = Math.max(1, Math.min(totalWeeks, active.currentWeek ?? elapsedWeek));
    const startedOn = startOfDay(startRaw);
    const phases = derivePhasesForProgram(program.type, totalWeeks);
    const { byLabel } = assignSessionKeys(workouts);
    const sessionsByKey = buildSessions(workouts, byLabel);
    const built = buildWeekPatterns(workouts, totalWeeks, byLabel);
    const weekPatterns = built.keys;
    const workoutsByWeekDay = built.ids;
    const overrides: Record<string, string> = {};
    for (const row of (overridesQ.data ?? [])) {
      overrides[row.dateKey] = row.sessionKey;
    }
    const totalSessionsPlanned = workouts.length;
    // Task #391 — Sessions completed is now derived from REAL workout_logs
    // (only `isFinished===true` rows count). The previous implementation
    // estimated progress from elapsed days, which over-counted skipped
    // sessions and mis-counted partials. We also build `logsByDate` here
    // so calendar cells / SessionDetailCard can resolve a date → log in
    // O(1). Logs are keyed by the dateKey of `completedAt` (or
    // `startedAt` as a fallback for legacy rows that never set
    // completedAt). When two finished logs land on the same date the
    // most-recent one wins.
    const allLogs = (logsQ.data ?? []).filter(l => l.isFinished === true);
    const logsByDate: Record<string, WorkoutLog> = {};
    // Sort ascending by completedAt so a later iteration overwrites earlier
    // duplicates → the most-recent log per date is what we keep.
    const sorted = [...allLogs].sort((a, b) => {
      const ta = new Date(a.completedAt ?? a.startedAt ?? 0).getTime();
      const tb = new Date(b.completedAt ?? b.startedAt ?? 0).getTime();
      return ta - tb;
    });
    for (const log of sorted) {
      const ts = log.completedAt ?? log.startedAt;
      if (!ts) continue;
      const d = new Date(ts);
      if (isNaN(d.getTime())) continue;
      logsByDate[dateKeyOf(d)] = log;
    }
    // Count ALL finished logs — not unique dates — so the hero "Sessions
    // Done" stat stays accurate if an athlete legitimately logs more
    // than one session on the same calendar day (e.g. AM lift + PM
    // accessory). The per-date map above keeps the most recent for the
    // SessionDetailCard view.
    const sessionsCompleted = allLogs.length;

    return {
      active, program, totalWeeks, currentWeek, programStart, startedOn,
      phases, sessionsByKey, weekPatterns, workoutsByWeekDay, overrides,
      totalSessionsPlanned, sessionsCompleted, logsByDate,
    };
  }, [activeQ.data, programQ.data, workoutsQ.data, overridesQ.data, logsQ.data]);

  return { data, isLoading, hasProgram, isLogsLoading };
}

// Resolve which session a given date maps to, applying overrides. When
// the date falls outside the program window returns null.
export function getSessionForDate(prog: TrainingProgram, date: Date): DayInfo | null {
  const today = startOfDay(date);
  const elapsed = daysBetween(today, prog.programStart);
  if (elapsed < 0) return null;
  // The week is Monday-aligned, but days before the athlete actually
  // started hold no session (otherwise they render as skipped).
  if (prog.startedOn && today.getTime() < prog.startedOn.getTime()) return null;
  const weekNum = Math.floor(elapsed / 7) + 1;
  if (weekNum > prog.totalWeeks) return null;
  const dow = elapsed - (weekNum - 1) * 7;
  const programmedKey = prog.weekPatterns[weekNum]?.[dow] ?? REST_KEY;
  const dk = dateKeyOf(today);
  const override = prog.overrides[dk];
  const finalKey = override ?? programmedKey;
  // For the canonical date, prefer the actual (week, day) workout id so a
  // Week 5 session pulls Week 5 exercises (not Week 1's). Only fall back
  // to the session-key default when the override moved a session here
  // from a different date — in that case we have no per-date row to use.
  const perDateId = prog.workoutsByWeekDay[weekNum]?.[dow] ?? null;
  const sess = prog.sessionsByKey[finalKey];
  const programWorkoutId =
    override == null ? perDateId : (sess?.programWorkoutId ?? null);
  return {
    sessionKey: finalKey,
    weekNum,
    dayOfWeek: dow,
    programWorkoutId,
    isOverridden: override != null && override !== programmedKey,
  };
}

// True iff `date` lies within the program window [programStart,
// programStart + totalWeeks*7). Calendar UI uses this to gate
// reschedule + recovery actions on out-of-program cells.
export function isWithinProgramWindow(prog: TrainingProgram, date: Date): boolean {
  const elapsed = daysBetween(startOfDay(date), prog.programStart);
  return elapsed >= 0 && elapsed < prog.totalWeeks * 7;
}

// ── Reschedule mutations ────────────────────────────────────────────
export function useRescheduleOverrides(userProgramId: number | undefined) {
  const setOverride = useMutation({
    mutationFn: async (vars: { dateKey: string; sessionKey: string }) => {
      if (userProgramId == null) throw new Error("No active program");
      return apiRequest("POST", "/api/training-reschedule-overrides", {
        userProgramId, dateKey: vars.dateKey, sessionKey: vars.sessionKey,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/training-reschedule-overrides", userProgramId] });
    },
  });
  const clearOverride = useMutation({
    mutationFn: async (vars: { dateKey: string }) => {
      if (userProgramId == null) throw new Error("No active program");
      const url = `/api/training-reschedule-overrides?userProgramId=${userProgramId}&dateKey=${encodeURIComponent(vars.dateKey)}`;
      return apiRequest("DELETE", url);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/training-reschedule-overrides", userProgramId] });
    },
  });
  return { setOverride, clearOverride };
}

// ── Calendar grid helper ────────────────────────────────────────────
export function buildMonthGrid(year: number, month: number): (number | null)[] {
  const firstDow = new Date(year, month, 1).getDay(); // 0=Sun
  const days: (number | null)[] = [];
  for (let i = 0; i < firstDow; i++) days.push(null);
  const dim = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= dim; d++) days.push(d);
  // Pad to a multiple of 7 so the grid always renders complete rows.
  while (days.length % 7 !== 0) days.push(null);
  return days;
}

export const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
export const DOW_INITIALS = ["S","M","T","W","T","F","S"];
export const DOW_NAMES = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

// ── Visual primitives ───────────────────────────────────────────────
export function Ico({ d, size = 16, color = V.muted, sw = 1.8 }: { d: string; size?: number; color?: string; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export function PhaseProgressBar({ phases, currentWeek }: { phases: Phase[]; currentWeek: number }) {
  return (
    <div>
      <div style={{ display: "flex", gap: 3, height: 8 }}>
        {phases.map((phase, pi) => {
          const reached = phase.weeks.filter(w => w <= currentWeek).length;
          const pct = (reached / phase.weeks.length) * 100;
          const anyReached = phase.weeks.some(w => w <= currentWeek);
          return (
            <div key={pi} style={{
              flex: phase.weeks.length, borderRadius: 4, overflow: "hidden",
              background: V.border2, position: "relative",
            }}>
              <div style={{
                position: "absolute", inset: 0, background: phase.color,
                opacity: anyReached ? 0.7 : 0.2,
                width: `${pct}%`,
                transition: "width .6s ease",
              }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 3, marginTop: 4 }}>
        {phases.map((phase, pi) => (
          <div key={pi} style={{
            flex: phase.weeks.length, fontSize: 7, fontWeight: 700,
            color: phase.color, textTransform: "uppercase",
            letterSpacing: 0.5, opacity: 0.8,
          }}>
            {phase.name}
          </div>
        ))}
      </div>
    </div>
  );
}

// Color resolver — used in many call sites.
export function colorForKey(prog: TrainingProgram, key: string | undefined | null): string {
  if (!key) return V.muted;
  return prog.sessionsByKey[key]?.color ?? V.muted;
}
