/**
 * server/nsv-engine.ts
 *
 * Non-Scale Victory engine. Detects qualitative wins (sleep, mood, adherence, PRs) and surfaces them on the dashboard so progress isn't only weight-based.
 */

import { storage } from "./storage";
import type { WorkoutLog, SetLog, BodyComposition, DailyCheckIn } from "@shared/schema";
import { goalMilestoneEngine } from "./algorithms";

async function emit(userId: string, type: string, title: string, description: string, payload: Record<string, unknown>, dedupeKey: string) {
  await storage.createNonScaleVictory({
    userId,
    type,
    title,
    description,
    payload: payload ?? null,
    dedupeKey,
    shared: false,
  });
}

// Called after a workout is completed (rating saved).
export async function scanWorkoutCompletion(userId: string, workoutLogId: number): Promise<void> {
  try {
    const allLogs = await storage.getAllWorkoutLogs(userId);
    const completed = allLogs.filter(l => l.completedAt !== null);
    const totalCompletedSessions = completed.length;

    // ── Current streak (consecutive calendar days with at least one completed workout) ──
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const daySet = new Set(
      completed
        .map(l => l.completedAt ? new Date(l.completedAt).toISOString().slice(0, 10) : null)
        .filter((d): d is string => d !== null)
    );

    let currentStreakDays = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      if (daySet.has(key)) {
        currentStreakDays++;
      } else if (i > 0) {
        break;
      }
    }

    // ── PR detection on this log's set logs ──
    const sets = await storage.getSetLogs(workoutLogId);
    const completedSets = sets.filter(s => s.completed && s.weight && s.reps);
    const seenExercises = new Set<number>();

    let newWeightPR: { exerciseName: string; weightLb: number; previousBestLb: number } | null = null;
    let newRepsPR: { exerciseName: string; reps: number; previousBestReps: number; weightLb: number } | null = null;

    for (const set of completedSets) {
      if (seenExercises.has(set.exerciseId)) continue;
      seenExercises.add(set.exerciseId);

      const heaviestThisSet = completedSets
        .filter(s => s.exerciseId === set.exerciseId)
        .reduce((max, s) => Math.max(max, s.weight ?? 0), 0);

      const mostRepsThisSet = completedSets
        .filter(s => s.exerciseId === set.exerciseId)
        .reduce((max, s) => Math.max(max, s.reps ?? 0), 0);

      const history = await storage.getExerciseSetHistory(set.exerciseId, userId);
      const priorSets = history.filter(s => s.workoutLogId !== workoutLogId);
      const priorMaxWeight = priorSets.reduce((max, s) => Math.max(max, s.weight ?? 0), 0);
      const priorMaxReps = priorSets.reduce((max, s) => Math.max(max, s.reps ?? 0), 0);

      if (priorMaxWeight > 0 && heaviestThisSet > priorMaxWeight) {
        const exercise = await storage.getExercise(set.exerciseId);
        if (exercise && !newWeightPR) {
          newWeightPR = { exerciseName: exercise.name, weightLb: heaviestThisSet, previousBestLb: priorMaxWeight };
        }
      }

      if (priorMaxReps > 0 && mostRepsThisSet > priorMaxReps) {
        const exercise = await storage.getExercise(set.exerciseId);
        if (exercise && !newRepsPR) {
          newRepsPR = {
            exerciseName: exercise.name,
            reps: mostRepsThisSet,
            previousBestReps: priorMaxReps,
            weightLb: heaviestThisSet,
          };
        }
      }
    }

    // ── Best volume week detection ──
    const allSets = await storage.getAllSetLogs(userId);
    const setsByLog = new Map<number, typeof allSets>();
    for (const s of allSets) {
      const bucket = setsByLog.get(s.workoutLogId) ?? [];
      bucket.push(s);
      setsByLog.set(s.workoutLogId, bucket);
    }

    const volumeByWeek = new Map<string, number>();
    for (const log of completed) {
      if (!log.completedAt) continue;
      const logDate = new Date(log.completedAt);
      const weekStart = new Date(logDate);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      const weekKey = weekStart.toISOString().slice(0, 10);
      const logSets = setsByLog.get(log.id) ?? [];
      const vol = logSets
        .filter(s => s.completed && s.weight && s.reps)
        .reduce((sum, s) => sum + (s.weight ?? 0) * (s.reps ?? 0), 0);
      volumeByWeek.set(weekKey, (volumeByWeek.get(weekKey) ?? 0) + vol);
    }

    const logEntry = completed.find(l => l.id === workoutLogId);
    let isBestVolumeWeek = false;
    let weeklyVolumeLb = 0;
    if (logEntry?.completedAt) {
      const d = new Date(logEntry.completedAt);
      const ws = new Date(d);
      ws.setDate(ws.getDate() - ws.getDay());
      const thisWeekKey = ws.toISOString().slice(0, 10);
      weeklyVolumeLb = volumeByWeek.get(thisWeekKey) ?? 0;
      const priorVolumes = Array.from(volumeByWeek.entries())
        .filter(([k]) => k !== thisWeekKey)
        .map(([, v]) => v);
      isBestVolumeWeek = priorVolumes.length > 0 && weeklyVolumeLb > 0 && weeklyVolumeLb > Math.max(...priorVolumes);
    }

    // ── First-PR flags: explicit history check so logic is self-documenting ──
    // We query existing NSV records to determine whether the athlete has ever
    // had a weight PR or a 5-rep PR stored.  The DB unique constraint acts as
    // a secondary guard, but the explicit check makes intent clear.
    const existingNSVs = await storage.getNonScaleVictories(userId);
    const existingDedupeKeys = new Set(existingNSVs.map(v => v.dedupeKey));
    const isFirstWeightPR = !!newWeightPR && !existingDedupeKeys.has("first_pr_ever");
    const isFirstFiveRepPR = !!(newRepsPR && newRepsPR.reps >= 5) && !existingDedupeKeys.has("first_five_rep_pr_ever");

    const milestones = goalMilestoneEngine({
      currentStreakDays,
      totalCompletedSessions,
      newWeightPR,
      newRepsPR,
      isBestVolumeWeek,
      weeklyVolumeLb,
      isFirstWeightPR,
      isFirstFiveRepPR,
    });

    for (const m of milestones) {
      try {
        await emit(userId, m.type, m.title, m.description, {}, m.dedupeKey);
      } catch (e: any) {
        if (String(e?.code).startsWith("23")) continue;
        console.error("nsv emit error:", e);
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
    const recent = checkIns.slice(0, 5);
    const allGood = recent.every(c => (c.sleepHours ?? 0) >= 7);
    if (allGood) {
      const dateKey = recent[0].recordedAt?.toISOString().slice(0, 10) ?? "unknown";
      await emit(
        userId,
        "sleep_streak",
        "5-day sleep streak",
        "Five nights in a row at 7+ hours. Recovery debt cleared.",
        { window: 5 },
        `sleep_streak:5:${dateKey}`
      );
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
    await emit(
      userId,
      "weight_milestone",
      `${milestone} lb ${direction}`,
      `From ${first.weight} lb to ${latest.weight} lb. The scale is one signal — your work is the cause.`,
      { milestone, direction, start: first.weight, current: latest.weight },
      `weight_milestone:${direction}:${milestone}`
    );
  } catch (e) {
    console.error("scanBodyComposition failed:", e);
  }
}
