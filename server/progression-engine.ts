import { storage } from "./storage";
import { db } from "./db";
import { programExercises } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { SetLog, ProgressionSuggestion, InsertProgressionSuggestion } from "@shared/schema";

const UPPER_BODY_GROUPS = new Set(["chest", "back", "shoulders", "arms", "biceps", "triceps"]);
const MIN_SESSIONS_REQUIRED = 3;

type SessionAggregate = {
  workoutLogId: number;
  completedAt: Date | null;
  sets: SetLog[];
  topWeight: number;
  avgRpe: number | null;
  hitAllReps: boolean;
  topReps: number;
};

function aggregateSessions(setsByWorkout: Map<number, SetLog[]>, completedAtByLog: Map<number, Date | null>, targetReps: number): SessionAggregate[] {
  const aggs: SessionAggregate[] = [];
  for (const [workoutLogId, sets] of Array.from(setsByWorkout.entries())) {
    const done = sets.filter(s => s.completed && s.weight && s.reps);
    if (done.length === 0) continue;
    const topWeight = Math.max(...done.map(s => s.weight!));
    // Evaluate completion + RPE across ALL completed work sets (not just top weight)
    // so back-off failure or fatigue blocks load increases as intended by the spec.
    const allReps = done.map(s => s.reps!);
    const allRpes = done.map(s => s.rpe).filter((r): r is number => r != null);
    const avgRpe = allRpes.length ? allRpes.reduce((a, b) => a + b, 0) / allRpes.length : null;
    const hitAllReps = allReps.every(r => r >= targetReps);
    aggs.push({
      workoutLogId,
      completedAt: completedAtByLog.get(workoutLogId) ?? null,
      sets: done,
      topWeight,
      avgRpe,
      hitAllReps,
      topReps: Math.max(...allReps),
    });
  }
  aggs.sort((a, b) => {
    const ta = a.completedAt?.getTime() ?? 0;
    const tb = b.completedAt?.getTime() ?? 0;
    return tb - ta;
  });
  return aggs;
}

function increment(weight: number, isUpper: boolean): number {
  return weight + (isUpper ? 5 : 10);
}

function parseTargetReps(repsField: string | null | undefined): number {
  if (!repsField) return 8;
  const m = repsField.match(/(\d+)\s*[-–]?\s*(\d+)?/);
  if (!m) return 8;
  return parseInt(m[2] ?? m[1], 10);
}

type Decision = {
  type: "load_increase" | "rep_pr" | "maintain";
  proposedWeight: number | null;
  proposedReps: number | null;
  proposedSets: number | null;
  reasoning: string;
  confidence: number;
};

function decide(aggs: SessionAggregate[], targetReps: number, targetSets: number, isUpper: boolean): Decision | null {
  if (aggs.length < MIN_SESSIONS_REQUIRED) return null;
  const recent = aggs.slice(0, 3);
  const last = recent[0];
  const allHit = recent.every(a => a.hitAllReps);
  const rpes = recent.map(a => a.avgRpe).filter((r): r is number => r != null);
  const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
  const sameWeight = recent.every(a => a.topWeight === last.topWeight);

  // RULE 1: Load increase — last 2-3 sessions all hit reps and avg RPE ≤ 7.5
  if (allHit && avgRpe !== null && avgRpe <= 7.5) {
    const slack = 8 - avgRpe;
    const conf = Math.min(95, Math.round(80 + slack * 8));
    return {
      type: "load_increase",
      proposedWeight: increment(last.topWeight, isUpper),
      proposedReps: targetReps,
      proposedSets: targetSets,
      reasoning: `All ${recent.length} sessions hit ${targetReps} reps with avg RPE ${avgRpe.toFixed(1)} — ready for the next ${isUpper ? 5 : 10} lbs`,
      confidence: conf,
    };
  }

  // RULE 2: Rep PR — plateau on weight, but RPE leaves room → push +1 rep before adding load
  if (sameWeight && recent.length >= 3 && avgRpe !== null && avgRpe < 9 && last.topReps >= targetReps) {
    return {
      type: "rep_pr",
      proposedWeight: last.topWeight,
      proposedReps: targetReps + 1,
      proposedSets: targetSets,
      reasoning: `Same load for ${recent.length} sessions at RPE ${avgRpe.toFixed(1)} — go for a rep PR before adding weight`,
      confidence: 75,
    };
  }

  // RULE 3: Maintain (recovery flag) — last session was very hard AND
  // missed reps. We surface this as a "no change" suggestion so the coach
  // sees the warning, but do not auto-deload.
  if (last.avgRpe !== null && last.avgRpe >= 9.5 && !last.hitAllReps) {
    return {
      type: "maintain",
      proposedWeight: last.topWeight,
      proposedReps: targetReps,
      proposedSets: targetSets,
      reasoning: `Last session RPE ${last.avgRpe.toFixed(1)} with missed reps — hold the load and recover before progressing`,
      confidence: 82,
    };
  }

  // RULE 4: Maintain — RPE high but reps were hit
  if (avgRpe !== null && avgRpe >= 8.5 && allHit) {
    return {
      type: "maintain",
      proposedWeight: last.topWeight,
      proposedReps: targetReps,
      proposedSets: targetSets,
      reasoning: `Hitting target reps but at high RPE (${avgRpe.toFixed(1)}) — hold the load and consolidate`,
      confidence: 85,
    };
  }

  return null;
}

export async function evaluateClient(coachUserId: string, clientUserId: string): Promise<number> {
  const activeProgram = await storage.getActiveUserProgram(clientUserId);
  if (!activeProgram) return 0;
  const allLogs = await storage.getAllWorkoutLogs(clientUserId);
  if (allLogs.length < MIN_SESSIONS_REQUIRED) return 0;

  // Pull a wide window so split programs (each lift hit ~once/week) still
  // accumulate the last 3 sessions per lift. We then per-lift down-select
  // to the most recent MIN_SESSIONS_REQUIRED below.
  const recentLogs = allLogs.slice(0, 30);
  const completedAtByLog = new Map<number, Date | null>(
    recentLogs.map(l => [l.id, l.completedAt ? new Date(l.completedAt) : null])
  );

  // Group sets by exercise → workout
  const byExercise = new Map<number, { programExerciseId: number | null; setsByWorkout: Map<number, SetLog[]> }>();
  for (const log of recentLogs) {
    const sets = await storage.getSetLogs(log.id);
    for (const s of sets) {
      if (!s.exerciseId || !s.completed) continue;
      let entry = byExercise.get(s.exerciseId);
      if (!entry) {
        entry = { programExerciseId: s.programExerciseId ?? null, setsByWorkout: new Map() };
        byExercise.set(s.exerciseId, entry);
      }
      let bucket = entry.setsByWorkout.get(log.id);
      if (!bucket) { bucket = []; entry.setsByWorkout.set(log.id, bucket); }
      bucket.push(s);
    }
  }

  let emitted = 0;
  for (const [exerciseId, { programExerciseId, setsByWorkout }] of Array.from(byExercise.entries())) {
    if (setsByWorkout.size < MIN_SESSIONS_REQUIRED) continue;
    const exercise = await storage.getExercise(exerciseId);
    if (!exercise) continue;

    let targetReps = 8;
    let targetSets = 3;
    if (programExerciseId) {
      try {
        const [pe] = await db.select().from(programExercises).where(eq(programExercises.id, programExerciseId)).limit(1);
        if (pe) {
          targetSets = pe.sets ?? 3;
          targetReps = parseTargetReps(pe.reps);
        }
      } catch {
        // fall through with defaults
      }
    }

    const aggs = aggregateSessions(setsByWorkout, completedAtByLog, targetReps);
    const decision = decide(aggs, targetReps, targetSets, UPPER_BODY_GROUPS.has(exercise.muscleGroup.toLowerCase()));
    if (!decision) continue;
    // "maintain" decisions are persisted as informational suggestions (the
    // coach can still see "no change recommended" entries); they carry the
    // proposed values equal to current targets.

    // Idempotency: skip if open suggestion already exists for this client+exercise
    const existing = await storage.findOpenSuggestion(coachUserId, clientUserId, programExerciseId, exerciseId);
    if (existing) continue;
    // Honor the 7-day cooldown after a coach dismissal.
    const recentDismiss = await storage.findRecentDismissed(coachUserId, clientUserId, programExerciseId, exerciseId, new Date());
    if (recentDismiss) continue;

    const last = aggs[0];
    const payload: InsertProgressionSuggestion = {
      coachUserId,
      clientUserId,
      programExerciseId,
      exerciseId,
      liftLabel: exercise.name,
      suggestionType: decision.type,
      currentWeight: last.topWeight,
      currentReps: targetReps,
      currentSets: targetSets,
      proposedWeight: decision.proposedWeight,
      proposedReps: decision.proposedReps,
      proposedSets: decision.proposedSets,
      reasoning: decision.reasoning,
      confidence: decision.confidence,
      status: "pending",
      edited: false,
      reEvaluateAfter: null,
    };
    try {
      await storage.createProgressionSuggestion(payload);
      emitted += 1;
    } catch (err: any) {
      // Unique-index race (another concurrent scan inserted) → safe to ignore
      if (!String(err?.code).startsWith("23")) throw err;
    }
  }
  return emitted;
}

export async function scanRoster(coachUserId: string): Promise<number> {
  const clients = await storage.getCoachClients(coachUserId);
  let emitted = 0;
  for (const c of clients) {
    try {
      emitted += await evaluateClient(coachUserId, c.clientUserId);
    } catch (err) {
      console.error(`[progression] Failed for client ${c.clientUserId}:`, (err as Error).message);
    }
  }
  return emitted;
}

export async function scanAllCoaches(): Promise<void> {
  const { db } = await import("./db");
  const { coachProfiles } = await import("@shared/schema");
  const all = await db.select().from(coachProfiles);
  for (const c of all) {
    try {
      const n = await scanRoster(c.coachUserId);
      if (n > 0) console.log(`[progression] Coach ${c.coachUserId}: emitted ${n} suggestions`);
    } catch (err) {
      console.error(`[progression] Coach scan failed:`, (err as Error).message);
    }
  }
}

let intervalHandle: NodeJS.Timeout | null = null;

export function startProgressionEngineScheduler(intervalMs: number = 60 * 60 * 1000): void {
  if (process.env.NODE_ENV === "test") return;
  if (intervalHandle) return;
  setTimeout(() => { scanAllCoaches().catch(e => console.error("[progression] initial scan failed:", e.message)); }, 45_000);
  intervalHandle = setInterval(() => {
    scanAllCoaches().catch(e => console.error("[progression] scheduled scan failed:", e.message));
  }, intervalMs);
  console.log(`[progression] Scheduler started (every ${intervalMs / 60000} min)`);
}
