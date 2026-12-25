/**
 * shared/ai-program.ts
 *
 * The AI Program Builder, built around her goal and checked before use
 * (P3, Session A 2026-12-22).
 *
 * Before this, `POST /api/ai-program/generate` sent the model the quiz's
 * five-way "primary goal" (defaulting to hypertrophy whatever her goal was),
 * never her goal profile's reps, rest or effort, and returned the model's
 * JSON as parsed; `POST /api/ai-program/save` stored whatever the client
 * posted. A postpartum or rehab athlete could be given box jumps at RPE 9
 * in sets of 3, and malformed JSON ("sets": "lots", nine days for a 3-day
 * week) was written into her program. Constitution rule 5: deterministic
 * engines own clinical constraints; model output is validated before use.
 *
 * `aiProgramGoalBlock` writes the goal-profile part of the prompt.
 * `checkAiProgram` normalises the model's program and applies her
 * deterministic limits, the same ones Quick Workout uses
 * (`exerciseLimitReason`):
 *  - impact work is removed for a tolerance-based goal (return to activity,
 *    which every clinical pathway sets), and moves her injury rules exclude
 *    are removed;
 *  - RPE is capped at her goal's least reps in reserve (RPE ≤ 10 − RIR);
 *  - for a tolerance-based goal, a rep target below the goal's main range is
 *    raised into it (a 3-rep set implies a near-maximal load);
 *  - an exercise that needs equipment she didn't pick is removed;
 *  - sets, reps, RPE, rest and text are coerced and capped; days are
 *    limited to the days she asked for and renumbered; an empty day is
 *    dropped; a program with no usable day is refused.
 * Every change is returned in plain words so the preview can say what was
 * changed and why. Numbers come from `GOAL_PROFILES` (coaching defaults
 * under professional review, DECISION_LOG "Awaiting founder" #3); no new
 * clinical threshold is introduced here.
 *
 * Pure and dependency-light: used by server and client alike.
 */
import { GOAL_PROFILES, planForGoals, type TrainingGoalKey } from "./training-goals";
import { exerciseLimitReason, isToleranceBased } from "./quick-workout";
import { MUSCLE_GROUPS, MUSCLE_GROUP_KEYS } from "./muscle-groups";

export interface AiProgramExercise {
  name: string;
  muscleGroup: string;
  equipment: string;
  sets: number;
  reps: string;
  rpe: number | null;
  restTime: string | null;
  notes: string;
}

export interface AiProgramWorkout {
  dayNumber: number;
  dayLabel: string;
  exercises: AiProgramExercise[];
}

export interface AiProgramCardio {
  dayLabel: string;
  type: "Z2" | "TEMPO" | "VO2";
  modality: string;
  durationMin: number;
  notes: string;
}

export interface AiProgram {
  programName: string;
  description: string;
  totalWeeks: number;
  /** The canonical goal the program was built for (server-set, never the model's). */
  type: TrainingGoalKey;
  workouts: AiProgramWorkout[];
  cardioSessions: AiProgramCardio[];
  progressionNotes: string;
}

export interface AiProgramLimits {
  /** The goal this program is built for. */
  goal: TrainingGoalKey;
  /** Her profile is tolerance-based (return to activity / clinical pathway), whatever the program goal. */
  tolerance: boolean;
  /** Onboarding injury labels ("Knees", "Lower Back", …). */
  injuries: readonly string[];
  /** Training days she asked for; more days than this are dropped. */
  daysPerWeek?: number;
  /** Equipment she picked (quiz labels). Absent = not checked (e.g. on save). */
  equipment?: readonly string[];
}

export interface AiProgramCheck {
  program: AiProgram | null;
  /** What was changed and why, in plain words, for the preview. */
  adjustments: string[];
  /** Set when the program can't be used at all. */
  error?: "not_an_object" | "no_usable_days";
}

const MAX_DAYS = 7;
const MAX_EXERCISES_PER_DAY = 12;
const MAX_SETS = 8;
// Every equipment option the builder offers, so each one she leaves unpicked is judged (Codex, #73).
const EQUIPMENT_LABELS = ["Barbell", "Dumbbell", "Cable", "Machine", "Bodyweight", "Band", "Kettlebell", "Pull-up Bar", "Bench"] as const;
const MUSCLE_LABELS = MUSCLE_GROUP_KEYS.map(k => MUSCLE_GROUPS[k].displayName);

function str(v: unknown, max: number): string {
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, max);
  if (typeof v !== "string") return "";
  const t = v.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const m = v.match(/-?\d+(\.\d+)?/);
    if (m) return Number(m[0]);
  }
  return null;
}

/** Highest RPE her goal allows on working sets: 10 − the goal's least reps in reserve. */
export function maxRpeFor(goal: TrainingGoalKey): number {
  return 10 - GOAL_PROFILES[goal].training.rir[0];
}

function rangeText(r: readonly [number, number]): string {
  return r[0] === r[1] ? String(r[0]) : `${r[0]}-${r[1]}`;
}

/**
 * The rep count a target asks for, or null for timed or distance work
 * ("30s", "2 min", "400m", "3 x 20s/side"). An explicit "N reps" wins, so a
 * tempo note doesn't hide a rep count ("3 reps, 3s down" is 3 reps; Codex,
 * #73). Otherwise the first number decides, after a leading "sets x".
 */
function lowestRep(reps: string): number | null {
  const explicit = reps.match(/(\d+)\s*(?:-\s*\d+\s*)?reps?\b/i);
  if (explicit) return Number(explicit[1]);
  const target = reps.replace(/^\s*\d+\s*[x×]\s*/i, "");
  const m = target.match(/(\d+)\s*([a-z]*)/i);
  if (!m) return null;
  if (/^(s|secs?|seconds?|m|mins?|minutes?|km|yds?|yards?|meters?|metres?)$/i.test(m[2])) return null;
  return Number(m[1]);
}

function normEquipment(v: unknown): string {
  const s = str(v, 40);
  const hit = EQUIPMENT_LABELS.find(e => e.toLowerCase() === s.toLowerCase());
  return hit ?? (s || "Bodyweight");
}

function normMuscle(v: unknown): string {
  const s = str(v, 40);
  return MUSCLE_LABELS.find(m => m.toLowerCase() === s.toLowerCase()) ?? "Full Body";
}

/** Equipment she has, as the quiz labels; bodyweight is always available. */
function hasKit(equipment: string, picked: readonly string[]): boolean {
  if (!(EQUIPMENT_LABELS as readonly string[]).includes(equipment)) return true; // not a label we can judge
  if (equipment === "Bodyweight") return true;
  return picked.some(p => p.toLowerCase() === equipment.toLowerCase());
}

function goalName(goal: TrainingGoalKey): string {
  return GOAL_PROFILES[goal].label.toLowerCase();
}

/**
 * Normalise a model-built (or client-posted) program and apply her limits.
 * Never throws; returns `program: null` with an `error` when nothing usable
 * is left.
 */
export function checkAiProgram(raw: unknown, limits: AiProgramLimits): AiProgramCheck {
  const adjustments: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { program: null, adjustments, error: "not_an_object" };
  const r = raw as Record<string, unknown>;
  const goal = limits.goal;
  const tolerance = limits.tolerance || isToleranceBased(goal);
  const limitInput = { injuries: limits.injuries, tolerance, trainingGoal: goal };
  const maxRpe = maxRpeFor(tolerance ? "return_to_activity" : goal);
  const toleranceReps = GOAL_PROFILES.return_to_activity.training.mainReps;
  const maxDays = Math.max(1, Math.min(MAX_DAYS, Math.round(limits.daysPerWeek ?? MAX_DAYS)));

  const removed = new Map<string, string>(); // exercise name → reason
  let rpeCapped = 0;
  let repsRaised = 0;
  let setsCapped = 0;
  let unnamed = 0;

  const rawDays = Array.isArray(r.workouts) ? r.workouts : [];
  if (rawDays.length > maxDays) {
    adjustments.push(`The model wrote ${rawDays.length} training days; you asked for ${maxDays}, so the extra days were left out.`);
  }
  const workouts: AiProgramWorkout[] = [];
  let emptied = 0;
  for (const d of rawDays.slice(0, maxDays)) {
    if (!d || typeof d !== "object") continue;
    const day = d as Record<string, unknown>;
    const label = str(day.dayLabel, 60) || `Day ${workouts.length + 1}`;
    const rawEx = Array.isArray(day.exercises) ? day.exercises : [];
    const exercises: AiProgramExercise[] = [];
    for (const e of rawEx) {
      if (exercises.length >= MAX_EXERCISES_PER_DAY) break;
      if (!e || typeof e !== "object") continue;
      const x = e as Record<string, unknown>;
      const name = str(x.name, 80);
      if (!name) { unnamed++; continue; }
      const equipment = normEquipment(x.equipment);

      const limit = exerciseLimitReason(name, limitInput, str(x.equipment, 40));
      if (limit) {
        removed.set(name, limit.kind === "impact"
          ? `jumps and impact work aren't part of ${tolerance ? "return to activity" : goalName(goal)}`
          : limit.kind === "skill"
            ? `high-skill lifts aren't part of ${tolerance ? "return to activity" : goalName(goal)}`
            : `it loads your ${limit.injury.toLowerCase()}, which you told us about`);
        continue;
      }
      if (limits.equipment && !hasKit(equipment, limits.equipment)) {
        removed.set(name, `it needs a ${equipment.toLowerCase()}, which you didn't pick`);
        continue;
      }

      let sets = Math.round(num(x.sets) ?? 3);
      if (sets < 1) sets = 1;
      if (sets > MAX_SETS) { sets = MAX_SETS; setsCapped++; }

      let reps = str(x.reps, 20);
      if (!reps || !/\d/.test(reps)) reps = rangeText(GOAL_PROFILES[goal].training.mainReps);
      const low = lowestRep(reps);
      if (tolerance && low !== null && low < toleranceReps[0]) {
        reps = rangeText(toleranceReps) + (/\/\s*side|each/i.test(reps) ? "/side" : "");
        repsRaised++;
      }

      let rpe = num(x.rpe);
      if (rpe !== null) {
        if (rpe < 1 || rpe > 10) rpe = rpe > 10 ? 10 : null;
        if (rpe !== null) {
          rpe = Math.round(rpe * 2) / 2;
          if (rpe > maxRpe) { rpe = maxRpe; rpeCapped++; }
        }
      }

      exercises.push({
        name,
        muscleGroup: normMuscle(x.muscleGroup),
        equipment,
        sets,
        reps,
        rpe,
        restTime: str(x.restTime, 20) || null,
        notes: str(x.notes, 200),
      });
    }
    if (!exercises.length) { emptied++; continue; }
    workouts.push({ dayNumber: workouts.length + 1, dayLabel: label, exercises });
  }

  for (const [name, why] of Array.from(removed)) adjustments.push(`Removed ${name}: ${why}.`);
  if (rpeCapped) {
    const rir = GOAL_PROFILES[tolerance ? "return_to_activity" : goal].training.rir[0];
    adjustments.push(`Effort capped at RPE ${maxRpe} on ${rpeCapped} exercise${rpeCapped === 1 ? "" : "s"}: ${tolerance ? "return to activity" : goalName(goal)} leaves at least ${rir} rep${rir === 1 ? "" : "s"} in reserve.`);
  }
  if (repsRaised) {
    adjustments.push(`Reps raised to ${rangeText(toleranceReps)} on ${repsRaised} exercise${repsRaised === 1 ? "" : "s"}: low-rep sets mean near-maximal loads, which return to activity doesn't use.`);
  }
  if (setsCapped) adjustments.push(`Sets capped at ${MAX_SETS} on ${setsCapped} exercise${setsCapped === 1 ? "" : "s"}.`);
  if (unnamed) adjustments.push(`${unnamed} exercise${unnamed === 1 ? "" : "s"} with no name left out.`);
  if (emptied && workouts.length) adjustments.push(`${emptied} day${emptied === 1 ? "" : "s"} had nothing left after these changes and ${emptied === 1 ? "was" : "were"} left out.`);

  if (!workouts.length) return { program: null, adjustments, error: "no_usable_days" };

  const cardioSessions: AiProgramCardio[] = [];
  for (const c of Array.isArray(r.cardioSessions) ? r.cardioSessions.slice(0, 7) : []) {
    if (!c || typeof c !== "object") continue;
    const s = c as Record<string, unknown>;
    // The same impact and injury rules hold for a cardio session's modality
    // ("Hill sprints", "Jump rope"; Session B, 2026-12-22). Its intensity
    // (a VO2 session on return to activity) is a professional-review question.
    const modality = str(s.modality, 60);
    const limit = modality ? exerciseLimitReason(modality, limitInput) : null;
    if (limit && limit.kind !== "skill") {
      adjustments.push(`Removed the ${modality} cardio session: ${limit.kind === "impact"
        ? `jumps and impact work aren't part of ${tolerance ? "return to activity" : goalName(goal)}`
        : `it loads your ${limit.injury.toLowerCase()}, which you told us about`}.`);
      continue;
    }
    const t = str(s.type, 10).toUpperCase();
    const type = (t === "Z2" || t === "TEMPO" || t === "VO2") ? t : "Z2";
    const minutes = Math.round(num(s.durationMin) ?? 30);
    cardioSessions.push({
      dayLabel: str(s.dayLabel, 60) || `Cardio ${cardioSessions.length + 1}`,
      type,
      modality: modality || "Any",
      durationMin: Math.max(5, Math.min(180, minutes)),
      notes: str(s.notes, 200),
    });
  }

  const weeks = Math.round(num(r.totalWeeks) ?? 8);
  return {
    program: {
      programName: str(r.programName, 80) || `${GOAL_PROFILES[goal].label} program`,
      description: str(r.description, 600),
      totalWeeks: Math.max(1, Math.min(16, weeks)),
      type: goal,
      workouts,
      cardioSessions,
      progressionNotes: str(r.progressionNotes, 800),
    },
    adjustments,
  };
}

/**
 * The goal-profile part of the generation prompt: what this goal's training
 * looks like, her secondary goal's dose (`planForGoals`) and, for a
 * tolerance-based athlete, the limits the checker will enforce anyway.
 */
export function aiProgramGoalBlock(opts: {
  goal: TrainingGoalKey;
  tolerance: boolean;
  secondary?: TrainingGoalKey | null;
  daysPerWeek: number;
  /** goalForAI(profile): her own goal as the athlete-facing line. */
  athleteGoalLine: string;
  /** Her calorie goal ("lose fat"): Nutrition sets calories from it, so a trade-off names it. */
  calorieGoal?: string | null;
}): string {
  const P = GOAL_PROFILES[opts.goal];
  const t = P.training;
  const tolerance = opts.tolerance || isToleranceBased(opts.goal);
  const maxRpe = maxRpeFor(tolerance ? "return_to_activity" : opts.goal);
  const lines = [
    `PROGRAM GOAL: ${P.label} — ${P.promise}`,
    `Her training goal on Aithos: ${opts.athleteGoalLine}.`,
    `Build it to this goal profile:`,
    `- Main lifts: ${rangeText(t.mainReps)} reps; accessories ${rangeText(t.accessoryReps)} reps.`,
    `- Effort: leave ${t.rir[0]}–${t.rir[1]} reps in reserve (RPE ${10 - t.rir[1]}–${maxRpe}); never above RPE ${maxRpe}.`,
    `- Rest on main lifts: ${t.restSec[0]}–${t.restSec[1]} s.`,
    `- Prioritise: ${t.selectionBias.map(s => s.replace(/_/g, " ")).join(", ")}.`,
    `- Progression: ${t.progression.replace(/_/g, " ")}; ${t.periodization.replace(/_/g, " ")} periodization; a lighter week every ${t.deloadEveryWeeks[0]}–${t.deloadEveryWeeks[1]} weeks.`,
  ];
  if (opts.secondary && opts.secondary !== opts.goal && !tolerance) {
    const plan = planForGoals({ primary: opts.goal, secondary: opts.secondary, daysAvailable: opts.daysPerWeek, calorieGoal: opts.calorieGoal });
    const S = GOAL_PROFILES[opts.secondary];
    lines.push(`- Secondary goal: ${S.label.toLowerCase()} at a ${plan.secondaryDose} dose; ${plan.weeklySetsPerMuscle} hard sets per muscle per week; about ${Math.round(plan.conditioningShare * 100)}% of the week on conditioning.`);
    for (const tr of plan.tradeoffs) lines.push(`- Trade-off to state in the description: ${tr}`);
  } else {
    lines.push(`- Volume: ${rangeText(t.weeklySetsPerMuscle)} hard sets per muscle per week; ${Math.round(t.conditioningShare[0] * 100)}–${Math.round(t.conditioningShare[1] * 100)}% of the week on conditioning.`);
  }
  if (tolerance) {
    lines.push(`- Return-to-activity limits (enforced after you answer): no jumps, bounds, burpees or other impact work; no sets below ${GOAL_PROFILES.return_to_activity.training.mainReps[0]} reps; RPE ${maxRpe} at most. Anything outside these is removed or changed.`);
  }
  return lines.join("\n");
}
