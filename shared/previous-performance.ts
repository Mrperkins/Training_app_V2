/**
 * What the workout screen shows as the athlete's previous performance on a
 * lift, from their most recent completed sets (newest first, as
 * GET /api/exercises/:id/last-sets returns them: up to 10 sets, which can
 * span several sessions).
 *
 * It used to show the heaviest of those sets as "Last Best Set". After a
 * lighter (capped) day that was a set from an earlier session, so it
 * disagreed with the suggestion card's "Last Session" (the same lift, the
 * latest session). Now the headline is always the latest session's best
 * set, and a heavier set from an earlier recent session is shown
 * separately and labelled as such.
 */
export interface PrevSet {
  workoutLogId: number;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  loadCapPct?: number | null;
}

export interface PreviousPerformance<T extends PrevSet = PrevSet> {
  /** Heaviest set of the most recent session. */
  lastSession: T;
  /** The cap that session was done under (< 1), when it was a lighter day. */
  lastSessionCapPct: number | null;
  /** A heavier set from an earlier recent session, if there is one. */
  heaviestRecent: T | null;
}

const heaviest = <T extends PrevSet>(sets: T[]) =>
  sets.reduce((best, s) => ((s.weight || 0) > (best.weight || 0) ? s : best), sets[0]);

export function previousPerformance<T extends PrevSet>(setsNewestFirst: T[]): PreviousPerformance<T> | null {
  if (!setsNewestFirst.length) return null;
  const latestLogId = setsNewestFirst[0].workoutLogId;
  const latest = setsNewestFirst.filter(s => s.workoutLogId === latestLogId);
  const lastSession = heaviest(latest);
  const overall = heaviest(setsNewestFirst);
  const caps = latest.map(s => s.loadCapPct).filter((c): c is number => typeof c === "number" && c > 0 && c < 1);
  return {
    lastSession,
    lastSessionCapPct: caps.length ? Math.min(...caps) : null,
    heaviestRecent: (overall.weight || 0) > (lastSession.weight || 0) ? overall : null,
  };
}
