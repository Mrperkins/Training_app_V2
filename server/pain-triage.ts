// Pure triage rules live in pain-triage-core (no DB access, unit-testable);
// this module adds the storage-backed helpers and re-exports the core.
export * from "./pain-triage-core";
import type { PainModificationPlan } from "@shared/schema";
import { storage } from "./storage";
export async function applyPainModificationsToActiveSession(args: {
  userId: string;
  painReportId: number;
  plan: PainModificationPlan;
}): Promise<{ swapsCreated: number; programWorkoutsTouched: number }> {
  const { userId, painReportId, plan } = args;
  if (plan.avoidMuscleGroups.length === 0) {
    return { swapsCreated: 0, programWorkoutsTouched: 0 };
  }

  const userProgram = await storage.getActiveUserProgram(userId);
  if (!userProgram) return { swapsCreated: 0, programWorkoutsTouched: 0 };

  // Scope to the next windowDays of program workouts only — never touch
  // sessions outside the active modification window. Program weeks roll
  // weekly so we take ceil(windowDays / 7) weeks starting at the user's
  // current week. cleanupExpiredPainSwaps still sweeps anything that
  // outlives the window if the report is resolved early.
  const allProgramWorkouts = await storage.getProgramWorkouts(userProgram.programId);
  const weeksAhead = Math.max(1, Math.ceil((plan.windowDays ?? 7) / 7));
  const startWeek = userProgram.currentWeek ?? 1;
  const endWeek = startWeek + weeksAhead - 1;
  const programWorkouts = allProgramWorkouts.filter(
    w => w.weekNumber >= startWeek && w.weekNumber <= endWeek,
  );
  const allExercises = await storage.getExercisesFor(userProgram.userId ?? null);
  const exById = new Map(allExercises.map(e => [e.id, e]));
  const avoid = new Set(plan.avoidMuscleGroups.map(m => m.toLowerCase()));
  const reduce = new Set(plan.reduceLoadMuscleGroups.map(m => m.toLowerCase()));

  // For "rest" / "see_professional" outcomes we want to suppress the
  // affected movement pattern entirely — strength swaps would just shift
  // load to a different lift and miss the intent. These name keywords
  // identify catalogue exercises that are mobility / cardio /
  // breathwork-style: those become the preferred replacement so the
  // session pivots from "load this region" to "actively recover it".
  const restRegex = /(walk|stretch|mobility|foam roll|breath|march|crawl|cat[-\s]?cow|hip flex|t[-\s]?spine|isometric|hold|bridge)/i;
  const restExercises = allExercises.filter(e => restRegex.test(e.name) || restRegex.test(e.muscleGroup));

  // Pick the safest replacement for an exercise. For rest outcomes, prefer
  // mobility / cardio entries from the catalogue (so the program actually
  // pauses the affected pattern). Otherwise, prefer curated
  // exercise_alternatives, then any catalogue exercise whose muscleGroup
  // is neither avoided nor reduced.
  const pickReplacement = async (originalExerciseId: number): Promise<number | null> => {
    if (plan.outcome === "rest" || plan.outcome === "see_professional") {
      const restPick = restExercises.find(e => {
        const mg = e.muscleGroup.toLowerCase();
        return !avoid.has(mg) && e.id !== originalExerciseId;
      });
      if (restPick) return restPick.id;
      // Strict mobility/cardio intent for rest outcomes: if the catalogue
      // doesn't ship a mobility-style match, drop the swap rather than
      // silently substituting another strength lift. The athlete will see
      // the original exercise on screen but with the active "Rest" banner
      // and the swap CTA, so they can opt out manually instead of being
      // routed to a different load pattern they shouldn't train.
      return null;
    }
    const alts = await storage.getExerciseAlternatives(originalExerciseId);
    for (const a of alts) {
      const altEx = exById.get(a.alternativeExerciseId);
      if (!altEx) continue;
      const mg = altEx.muscleGroup.toLowerCase();
      if (avoid.has(mg)) continue;
      return a.alternativeExerciseId;
    }
    const fallback = allExercises.find(e => {
      const mg = e.muscleGroup.toLowerCase();
      return !avoid.has(mg) && !reduce.has(mg) && e.id !== originalExerciseId;
    });
    return fallback?.id ?? null;
  };

  let swapsCreated = 0;
  let touched = 0;
  for (const w of programWorkouts) {
    const programExercises = await storage.getProgramExercises(w.id);
    let workoutTouched = false;
    for (const pe of programExercises) {
      const ex = exById.get(pe.exerciseId);
      if (!ex) continue;
      const mg = ex.muscleGroup.toLowerCase();
      if (!avoid.has(mg)) continue;
      const replacementId = await pickReplacement(pe.exerciseId);
      if (replacementId == null) continue;
      try {
        await storage.createExerciseSwap({
          userId,
          userProgramId: userProgram.id,
          programExerciseId: pe.id,
          originalExerciseId: pe.exerciseId,
          replacementExerciseId: replacementId,
          reason: `pain_${plan.outcome}_report_${painReportId}`,
        });
        swapsCreated++;
        workoutTouched = true;
      } catch (err) {
        console.warn(`[pain-triage] swap failed for pe=${pe.id}: ${(err as Error).message}`);
      }
    }
    if (workoutTouched) touched++;
  }

  console.log(`[pain-triage] applied modifications user=${userId} report=${painReportId} ` +
    `outcome=${plan.outcome} swaps=${swapsCreated} workouts=${touched}`);

  return { swapsCreated, programWorkoutsTouched: touched };
}
