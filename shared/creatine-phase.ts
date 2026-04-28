// Task #275 — Hypertrophy pathway: Creatine phase classifier.
//
// Translates a user's raw creatine_logs into a clear, actionable "phase"
// (loading vs maintenance) with explicit days-into-phase, days-remaining,
// and a recommended daily dose. Replaces the previously static prose
// ("20g/day for 5-7 days, then 3-5g/day") on the athlete creatine page
// with a live recommendation derived from what the user has actually done.
//
// Pure function — no DB, no I/O. Safe to import on both client and server.
//
// Heuristic
// ---------
//   • No log rows                         → phase = "not_started"
//   • First log dose ≥ LOADING_THRESHOLD  → phase = "loading" for the
//     first LOADING_DAYS calendar days from that log; transitions to
//     "maintenance" once those days have elapsed.
//   • All logs ≤ LOADING_THRESHOLD        → phase = "maintenance" from
//     the first dose forward (the athlete chose the slower route — about
//     4 weeks to saturation at 5 g/day, per ISSN position stand).
//
// The classifier never reaches into the saturation simulator — it reports
// what the athlete has done and what to do next, while the existing
// `simulateCreatineSaturation` continues to drive the muscle/brain gauges.

export const LOADING_DAYS = 7;
export const LOADING_DOSE_G = 20;        // upper end of 20–25 g/day band
export const MAINTENANCE_DOSE_G = 5;     // standard 3–5 g/day band
const LOADING_THRESHOLD_G = 15;          // any log ≥ this counts as "loading"

export type CreatinePhase = "not_started" | "loading" | "maintenance";

export interface CreatinePhaseLog {
  /** YYYY-MM-DD (server stores logDate as text in UTC). */
  logDate: string;
  doseG: number;
}

/**
 * Persisted protocol state (creatine_protocols row). When provided,
 * `classifyCreatinePhase` uses this as the source of truth for "what
 * phase am I in?" — logs become an adherence input only. When omitted,
 * the classifier falls back to the log-derived heuristic so the function
 * stays usable for prospective athletes who haven't started a protocol.
 */
export interface CreatineProtocolConfig {
  /** YYYY-MM-DD when the loading phase began. */
  startDate: string;
  /** Length of the loading phase in days (clinical band 5–7). */
  loadingDays: number;
  /** Daily dose during loading (g/day; clinical band 20–25). */
  loadingDoseG: number;
  /** Daily dose during maintenance (g/day; clinical band 3–5). */
  maintenanceDoseG: number;
}

export interface CreatinePhaseResult {
  phase: CreatinePhase;
  /** YYYY-MM-DD when the current phase began (null when not_started). */
  phaseStartDate: string | null;
  /** Inclusive days the athlete has been in the current phase (today = day 1). */
  daysIntoPhase: number;
  /**
   * Days remaining before the recommended phase transition. For "loading"
   * this counts down to the maintenance switch; for "maintenance" it is
   * always null (steady state); for "not_started" it is null.
   */
  daysRemainingInPhase: number | null;
  /** What the athlete should take TODAY based on the active phase. */
  recommendedDoseG: number;
  /** What the athlete actually logged today (0 if no entry yet). */
  todayDoseG: number;
  /** Count of days in the trailing 7-day window (inclusive) with any dose ≥ 1g. */
  weekAdherenceCount: number;
  /** Single-line human summary suitable for a card subtitle. */
  summary: string;
}

function diffDays(fromDateStr: string, toDateStr: string): number {
  const a = Date.UTC(
    Number(fromDateStr.slice(0, 4)),
    Number(fromDateStr.slice(5, 7)) - 1,
    Number(fromDateStr.slice(8, 10)),
  );
  const b = Date.UTC(
    Number(toDateStr.slice(0, 4)),
    Number(toDateStr.slice(5, 7)) - 1,
    Number(toDateStr.slice(8, 10)),
  );
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(
    Date.UTC(
      Number(dateStr.slice(0, 4)),
      Number(dateStr.slice(5, 7)) - 1,
      Number(dateStr.slice(8, 10)),
    ),
  );
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function classifyCreatinePhase(
  logs: CreatinePhaseLog[],
  todayDate: string,
  protocol?: CreatineProtocolConfig | null,
): CreatinePhaseResult {
  // Sort ascending so logs[0] is the earliest dose. Defensive: callers may
  // hand us newest-first lists from storage.getCreatineLogs.
  const sorted = [...logs]
    .filter((l) => l && Number.isFinite(l.doseG) && l.doseG > 0 && typeof l.logDate === "string")
    .sort((a, b) => a.logDate.localeCompare(b.logDate));

  const todayDose = sorted
    .filter((l) => l.logDate === todayDate)
    .reduce((acc, l) => acc + l.doseG, 0);

  // Trailing 7-day adherence (today inclusive). Counts UNIQUE dates with
  // any dose ≥ 1 g — multiple logs the same day still count once.
  const sevenDayCutoff = addDays(todayDate, -6);
  const adherenceDates = new Set<string>();
  for (const l of sorted) {
    if (l.logDate >= sevenDayCutoff && l.logDate <= todayDate && l.doseG >= 1) {
      adherenceDates.add(l.logDate);
    }
  }
  const weekAdherenceCount = adherenceDates.size;

  // Persisted protocol wins over the log-derived heuristic. The protocol
  // row is the source of truth for "what phase am I in?" — logs reduce to
  // adherence input. We still report `todayDoseG` so the UI can show
  // "logged X / recommended Y" against the protocol's prescribed dose.
  if (protocol && protocol.startDate) {
    const dayIndex = diffDays(protocol.startDate, todayDate) + 1; // start day = day 1
    if (dayIndex < 1) {
      // Protocol scheduled in the future — treat as not_started until it
      // begins. This can happen when a coach pre-loads tomorrow's start.
      return {
        phase: "not_started",
        phaseStartDate: null,
        daysIntoPhase: 0,
        daysRemainingInPhase: null,
        recommendedDoseG: protocol.loadingDoseG,
        todayDoseG: todayDose,
        weekAdherenceCount,
        summary: `Protocol starts ${protocol.startDate}. Plan: ${protocol.loadingDoseG} g/day for ${protocol.loadingDays} days, then ${protocol.maintenanceDoseG} g/day.`,
      };
    }
    if (dayIndex <= protocol.loadingDays) {
      const remaining = protocol.loadingDays - dayIndex + 1;
      return {
        phase: "loading",
        phaseStartDate: protocol.startDate,
        daysIntoPhase: dayIndex,
        daysRemainingInPhase: remaining,
        recommendedDoseG: protocol.loadingDoseG,
        todayDoseG: todayDose,
        weekAdherenceCount,
        summary: `Loading day ${dayIndex} of ${protocol.loadingDays}. Take ${protocol.loadingDoseG} g today — ${remaining} day${remaining === 1 ? "" : "s"} until you switch to ${protocol.maintenanceDoseG} g/day maintenance.`,
      };
    }
    // Past loading window — maintenance, dated from the day after loading
    // ends.
    const maintStart = addDays(protocol.startDate, protocol.loadingDays);
    const maintDayIndex = diffDays(maintStart, todayDate) + 1;
    return {
      phase: "maintenance",
      phaseStartDate: maintStart,
      daysIntoPhase: Math.max(1, maintDayIndex),
      daysRemainingInPhase: null,
      recommendedDoseG: protocol.maintenanceDoseG,
      todayDoseG: todayDose,
      weekAdherenceCount,
      summary: `Maintenance phase. Take ${protocol.maintenanceDoseG} g today — your loading week wrapped on ${addDays(protocol.startDate, protocol.loadingDays - 1)}.`,
    };
  }

  if (sorted.length === 0) {
    return {
      phase: "not_started",
      phaseStartDate: null,
      daysIntoPhase: 0,
      daysRemainingInPhase: null,
      recommendedDoseG: LOADING_DOSE_G,
      todayDoseG: todayDose,
      weekAdherenceCount,
      summary: `No creatine logged yet. Start with ${LOADING_DOSE_G} g today to begin a ${LOADING_DAYS}-day load, or ${MAINTENANCE_DOSE_G} g/day for the slow route (~4 weeks to saturation).`,
    };
  }

  // Detect a loading start — the FIRST log row with dose ≥ threshold.
  const loadingStartLog = sorted.find((l) => l.doseG >= LOADING_THRESHOLD_G);

  if (loadingStartLog) {
    const dayIndex = diffDays(loadingStartLog.logDate, todayDate) + 1; // today = day 1 of phase
    if (dayIndex >= 1 && dayIndex <= LOADING_DAYS) {
      const remaining = LOADING_DAYS - dayIndex + 1; // days still to go INCLUDING today
      return {
        phase: "loading",
        phaseStartDate: loadingStartLog.logDate,
        daysIntoPhase: dayIndex,
        daysRemainingInPhase: remaining,
        recommendedDoseG: LOADING_DOSE_G,
        todayDoseG: todayDose,
        weekAdherenceCount,
        summary: `Loading day ${dayIndex} of ${LOADING_DAYS}. Take ${LOADING_DOSE_G} g today — ${remaining} day${remaining === 1 ? "" : "s"} until you switch to ${MAINTENANCE_DOSE_G} g/day maintenance.`,
      };
    }
    // Loading complete — switch to maintenance dated from the day after.
    const maintStart = addDays(loadingStartLog.logDate, LOADING_DAYS);
    const maintDayIndex = diffDays(maintStart, todayDate) + 1;
    return {
      phase: "maintenance",
      phaseStartDate: maintStart,
      daysIntoPhase: Math.max(1, maintDayIndex),
      daysRemainingInPhase: null,
      recommendedDoseG: MAINTENANCE_DOSE_G,
      todayDoseG: todayDose,
      weekAdherenceCount,
      summary: `Maintenance phase. Take ${MAINTENANCE_DOSE_G} g today — your loading week wrapped on ${addDays(loadingStartLog.logDate, LOADING_DAYS - 1)}.`,
    };
  }

  // No loading-strength dose ever recorded → maintenance from the first
  // dose forward.
  const firstLog = sorted[0];
  const maintDayIndex = diffDays(firstLog.logDate, todayDate) + 1;
  return {
    phase: "maintenance",
    phaseStartDate: firstLog.logDate,
    daysIntoPhase: Math.max(1, maintDayIndex),
    daysRemainingInPhase: null,
    recommendedDoseG: MAINTENANCE_DOSE_G,
    todayDoseG: todayDose,
    weekAdherenceCount,
    summary: `Maintenance phase (slow load — no ${LOADING_THRESHOLD_G} g+ doses on record). Take ${MAINTENANCE_DOSE_G} g today; muscle saturation reaches ~95% by ~28 days at this rate.`,
  };
}
