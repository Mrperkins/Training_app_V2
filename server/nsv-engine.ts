import { storage } from "./storage";
import type { WorkoutLog, SetLog, BodyComposition, DailyCheckIn } from "@shared/schema";

const STREAK_MILESTONES = [3, 5, 10, 25, 50, 100];

export interface NsvCandidate {
  type: string;
  title: string;
  description: string;
  payload?: Record<string, unknown>;
  dedupeKey: string;
}

async function emit(userId: string, c: NsvCandidate) {
  await storage.createNonScaleVictory({
    userId,
    type: c.type,
    title: c.title,
    description: c.description,
    payload: c.payload ?? null,
    dedupeKey: c.dedupeKey,
    shared: false,
  });
}

// Called after a workout is completed (rating saved).
export async function scanWorkoutCompletion(userId: string, workoutLogId: number): Promise<void> {
  try {
    const allLogs = await storage.getAllWorkoutLogs(userId);
    const completed = allLogs.filter(l => l.completedAt !== null);
    const total = completed.length;
    if (STREAK_MILESTONES.includes(total)) {
      await emit(userId, {
        type: "session_milestone",
        title: `${total} sessions logged`,
        description: `You've completed ${total} workouts. Consistency compounds — keep showing up.`,
        payload: { total },
        dedupeKey: `session_milestone:${total}`,
      });
    }

    // PR detection on this log's set logs
    const sets = await storage.getSetLogs(workoutLogId);
    const completedSets = sets.filter(s => s.completed && s.weight && s.reps);
    const seenExercises = new Set<number>();
    for (const set of completedSets) {
      if (seenExercises.has(set.exerciseId)) continue;
      seenExercises.add(set.exerciseId);
      const heaviestThisSet = completedSets
        .filter(s => s.exerciseId === set.exerciseId)
        .reduce((max, s) => Math.max(max, s.weight ?? 0), 0);

      const history = await storage.getExerciseSetHistory(set.exerciseId, userId);
      const priorMax = history
        .filter(s => s.workoutLogId !== workoutLogId)
        .reduce((max, s) => Math.max(max, s.weight ?? 0), 0);

      if (priorMax > 0 && heaviestThisSet > priorMax) {
        const exercise = await storage.getExercise(set.exerciseId);
        if (exercise) {
          await emit(userId, {
            type: "weight_pr",
            title: `New PR: ${exercise.name}`,
            description: `${heaviestThisSet} lb beats your previous best of ${priorMax} lb.`,
            payload: { exerciseId: set.exerciseId, exerciseName: exercise.name, weight: heaviestThisSet, priorMax },
            dedupeKey: `weight_pr:${set.exerciseId}:${heaviestThisSet}`,
          });
        }
      }
    }
  } catch (e) {
    console.error("scanWorkoutCompletion failed:", e);
  }
}

// Called after a daily check-in is logged.
export async function scanDailyCheckIn(userId: string): Promise<void> {
  try {
    const checkIns = await storage.getDailyCheckIns(userId);
    if (checkIns.length < 5) return;
    // Sort newest first → take last 5 by recordedAt
    const recent = checkIns.slice(0, 5);
    const allGood = recent.every(c => (c.sleepHours ?? 0) >= 7);
    if (allGood) {
      const dateKey = recent[0].recordedAt?.toISOString().slice(0, 10) ?? "unknown";
      await emit(userId, {
        type: "sleep_streak",
        title: "5-day sleep streak",
        description: "Five nights in a row at 7+ hours. Recovery debt cleared.",
        payload: { window: 5 },
        dedupeKey: `sleep_streak:5:${dateKey}`,
      });
    }
  } catch (e) {
    console.error("scanDailyCheckIn failed:", e);
  }
}

// Called after body composition entry. Detects 5lb deltas vs first entry.
export async function scanBodyComposition(userId: string): Promise<void> {
  try {
    const entries = await storage.getBodyCompositionEntries(userId);
    if (entries.length < 2) return;
    const first = entries[entries.length - 1];
    const latest = entries[0];
    if (!first.weight || !latest.weight) return;
    const delta = latest.weight - first.weight;
    const absDelta = Math.abs(delta);
    const milestone = Math.floor(absDelta / 5) * 5;
    if (milestone < 5) return;
    const direction = delta < 0 ? "lost" : "gained";
    await emit(userId, {
      type: "weight_milestone",
      title: `${milestone} lb ${direction}`,
      description: `From ${first.weight} lb to ${latest.weight} lb. The scale is one signal — your work is the cause.`,
      payload: { milestone, direction, start: first.weight, current: latest.weight },
      dedupeKey: `weight_milestone:${direction}:${milestone}`,
    });
  } catch (e) {
    console.error("scanBodyComposition failed:", e);
  }
}
