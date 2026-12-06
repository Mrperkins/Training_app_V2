// What a finished session's summary may call a record.
//
// Only sets the athlete completed count as performance, today and in the
// past: a set with a weight typed in but never ticked off was not lifted.
// A record needs something to beat. An exercise with no completed prior set
// is the athlete's first log of it, not a PR.

export interface RecordSet {
  exerciseId: number | null;
  weight: number | null;
  reps: number | null;
  completed: boolean | null;
}

export interface Best { weight: number; reps: number }

export interface PriorBests {
  /** Heaviest completed weight (and most completed reps) per exercise, across all prior sessions. */
  allTime: Map<number, Best>;
  /** Best completed weight/reps per exercise in the newest prior session that has a completed set of it. */
  lastSession: Map<number, Best>;
}

function bestsOf(sets: RecordSet[]): Map<number, Best> {
  const out = new Map<number, Best>();
  for (const s of sets) {
    if (s.exerciseId == null || !s.completed) continue;
    const cur = out.get(s.exerciseId) ?? { weight: 0, reps: 0 };
    if ((s.weight ?? 0) > cur.weight) cur.weight = s.weight ?? 0;
    if ((s.reps ?? 0) > cur.reps) cur.reps = s.reps ?? 0;
    out.set(s.exerciseId, cur);
  }
  return out;
}

/** `sessionsNewestFirst`: each prior session's sets, newest session first. */
export function priorBests(sessionsNewestFirst: RecordSet[][]): PriorBests {
  const allTime = new Map<number, Best>();
  const lastSession = new Map<number, Best>();
  for (const sets of sessionsNewestFirst) {
    for (const [exId, b] of Array.from(bestsOf(sets).entries())) {
      const cur = allTime.get(exId);
      allTime.set(exId, { weight: Math.max(cur?.weight ?? 0, b.weight), reps: Math.max(cur?.reps ?? 0, b.reps) });
      if (!lastSession.has(exId)) lastSession.set(exId, b);
    }
  }
  return { allTime, lastSession };
}

export type SessionMark = "pr" | "first" | null;

/**
 * "pr": heavier than every completed prior set of the exercise.
 * "first": completed today, never completed before.
 * null: anything else (including an exercise skipped today).
 */
export function sessionMark(todayBestWeight: number, todaySetsCompleted: number, prior: Best | undefined): SessionMark {
  if (todaySetsCompleted <= 0) return null;
  if (!prior) return "first";
  return todayBestWeight > 0 && todayBestWeight > prior.weight ? "pr" : null;
}
