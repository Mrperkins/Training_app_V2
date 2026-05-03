// Task #402 — Structured pain decision flow.
//
// Pure decision engine that routes an athlete-reported pain incident to one
// of four outcomes:
//   - "train_around"     → swap painful exercises for safer alternatives
//   - "reduce_load"      → keep the pattern but cut working weight ~30%
//   - "rest"             → pause loaded work on the affected pattern; offer
//                          mobility / zone-2 cardio in its place
//   - "see_professional" → red-flag screen routes to a licensed PT and the
//                          rehab program service
//
// Inputs are intentionally minimal so the engine is testable and re-usable
// from the API route, the unit tests, and the rehab handoff. No DB access —
// callers pass the report fields they have collected from the athlete UI.
//
// Red-flag heuristics derived from NICE NG59 (cauda equina / unrelenting
// night pain) and standard sports-medicine triage: severity ≥9, sudden onset
// + ≥7, burning chest pain (cardiac referral), and tingling/numbness with
// ≥6 (radicular).

import type {
  InsertPainReport, PainBodyLocation, PainModificationPlan, PainOutcome,
} from "@shared/schema";

// Body location → muscle groups that exercises target. Used to translate a
// location pick (e.g. "lower_back") into the muscleGroup set the active
// workout screen should swap or down-weight.
const LOCATION_TO_MUSCLE_GROUPS: Record<PainBodyLocation, string[]> = {
  neck:               ["neck", "traps", "shoulders"],
  upper_back:         ["back", "traps", "shoulders"],
  lower_back:         ["back", "glutes", "hamstrings", "core"],
  shoulder_left:      ["shoulders", "chest", "triceps", "back"],
  shoulder_right:     ["shoulders", "chest", "triceps", "back"],
  chest:              ["chest", "shoulders"],
  abdomen:            ["core"],
  elbow_left:         ["biceps", "triceps", "forearms"],
  elbow_right:        ["biceps", "triceps", "forearms"],
  wrist_hand_left:    ["forearms", "biceps", "triceps"],
  wrist_hand_right:   ["forearms", "biceps", "triceps"],
  hip_left:           ["glutes", "hamstrings", "quads"],
  hip_right:          ["glutes", "hamstrings", "quads"],
  knee_left:          ["quads", "hamstrings", "calves"],
  knee_right:         ["quads", "hamstrings", "calves"],
  ankle_foot_left:    ["calves"],
  ankle_foot_right:   ["calves"],
};

const LOCATION_LABELS: Record<PainBodyLocation, string> = {
  neck: "neck", upper_back: "upper back", lower_back: "lower back",
  shoulder_left: "left shoulder", shoulder_right: "right shoulder",
  chest: "chest", abdomen: "abdomen",
  elbow_left: "left elbow", elbow_right: "right elbow",
  wrist_hand_left: "left wrist/hand", wrist_hand_right: "right wrist/hand",
  hip_left: "left hip", hip_right: "right hip",
  knee_left: "left knee", knee_right: "right knee",
  ankle_foot_left: "left ankle/foot", ankle_foot_right: "right ankle/foot",
};

export function muscleGroupsForLocation(loc: PainBodyLocation): string[] {
  return LOCATION_TO_MUSCLE_GROUPS[loc] ?? [];
}

export function labelForLocation(loc: PainBodyLocation): string {
  return LOCATION_LABELS[loc] ?? loc;
}

export type TriageInput = Pick<
  InsertPainReport,
  "location" | "severity" | "painType" | "aggravators" | "onset"
>;

function detectRedFlags(input: TriageInput): string[] {
  const flags: string[] = [];
  const sev = input.severity;
  const ag = (input.aggravators ?? []).map(a => a.toLowerCase());
  const has = (s: string) => ag.some(a => a.includes(s));

  if (sev >= 9) flags.push("Severity 9-10/10 — pain at this level warrants a clinician.");
  if (input.painType === "burning" && (input.location === "chest" || input.location === "upper_back"))
    flags.push("Burning chest/upper-back pain — rule out cardiac referral.");
  if (input.painType === "tingling_numb" && sev >= 6)
    flags.push("Numbness or tingling at moderate severity — possible nerve involvement.");
  if (input.onset === "today" && sev >= 7)
    flags.push("Sudden severe onset — assess for acute injury.");
  if (has("night") || has("unrelenting") || has("sleep"))
    flags.push("Pain that wakes you or is unrelenting at night needs a clinician (NICE NG59).");
  if (has("weakness") || has("loss of strength") || has("drop"))
    flags.push("Reported weakness or strength loss — rule out neurologic involvement.");
  if (has("bowel") || has("bladder") || has("saddle"))
    flags.push("Bowel/bladder or saddle-area symptoms — seek immediate care (cauda equina screen).");
  return flags;
}

export function triagePainReport(input: TriageInput): PainModificationPlan {
  const redFlags = detectRedFlags(input);
  const muscleGroups = muscleGroupsForLocation(input.location);
  const locLabel = labelForLocation(input.location);
  const sev = input.severity;

  let outcome: PainOutcome;
  let windowDays: number;
  let avoid: string[] = [];
  let reduce: string[] = [];
  let loadCut = 0;
  let modalities: string[] = [];
  const reasoning: string[] = [];

  if (redFlags.length > 0) {
    outcome = "see_professional";
    windowDays = 14;
    avoid = muscleGroups;
    modalities = ["see_clinician"];
    reasoning.push(
      `Your report flags one or more conditions that warrant evaluation by a physical therapist or physician.`,
      `We've paused loaded work on patterns affecting your ${locLabel} for 14 days while you get assessed.`,
    );
  } else if (sev >= 7) {
    outcome = "rest";
    windowDays = 7;
    avoid = muscleGroups;
    modalities = ["mobility", "zone2_cardio", "breathwork"];
    reasoning.push(
      `Severity ${sev}/10 in your ${locLabel} is too high to train through.`,
      `We've removed loaded work on that area for 7 days. Replace with mobility, easy zone-2 cardio, and breathwork.`,
      `Re-rate in 3 days — if you're back under 4/10, we'll progress to a load reduction.`,
    );
  } else if (sev >= 4) {
    outcome = "reduce_load";
    windowDays = 7;
    reduce = muscleGroups;
    loadCut = 30;
    reasoning.push(
      `Severity ${sev}/10 in your ${locLabel} suggests training around it with reduced load.`,
      `Working weights on affected patterns are cut 30% for 7 days.`,
      `If symptoms worsen mid-set, stop and re-report.`,
    );
  } else {
    outcome = "train_around";
    windowDays = 7;
    avoid = muscleGroups;
    reasoning.push(
      `Mild discomfort (${sev}/10) in your ${locLabel}.`,
      `We'll suggest swaps for exercises that load that area today and for the next 7 days.`,
      `If pain crosses 4/10 mid-session, re-report so we can step down further.`,
    );
  }

  return {
    outcome,
    windowDays,
    avoidMuscleGroups: avoid,
    reduceLoadMuscleGroups: reduce,
    loadReductionPct: loadCut,
    alternativeModalities: modalities,
    reasoning,
    redFlags,
  };
}

// Rehab handoff (Task #402, T8). For rest/see_professional outcomes we mark
// a flag on the modification plan; the rehab program service can be invoked
// asynchronously by the route handler. Kept minimal here so the engine
// stays pure/testable — no DB or Anthropic dependency at this layer.
export function shouldHandoffToRehab(plan: PainModificationPlan): boolean {
  return plan.outcome === "rest" || plan.outcome === "see_professional";
}

// ── Apply modifications to the athlete's active session(s) ─────────────
// Mutates today's session and queues the next windowDays of program
// workouts: every programExercise whose muscleGroup is in
// avoidMuscleGroups gets an exercise_swaps record so the active workout
// screen lands on a safe alternative. Curated exercise_alternatives are
// preferred; fallback is the first muscle-group-safe exercise in the
// catalogue. Load reduction is computed live by the workout client from
// the active modification aggregator (no per-set persisted target to
// mutate). Returns swap counts so callers can include in the API
// response and surface "we adjusted N exercises" copy on the outcome
// screen.
//
// The function is best-effort: any one swap failure is logged and the
// rest continue. Reasons are tagged "pain_<outcome>_report_<id>" so
// the user can revert via the existing exercise-swap reset flow.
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
  const allExercises = await storage.getExercises();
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
