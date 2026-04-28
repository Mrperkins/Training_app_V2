// Task #275 — Hypertrophy pathway: APRE main-lift detection.
//
// The Mann/Bryant APRE protocol family is most useful on main compound
// lifts — single-joint isolation work doesn't benefit from autoregulating
// load on AMRAP sets. The coach client-detail "Tag main lifts with
// APRE-10" one-click action uses this helper to decide which exercises
// in a hypertrophy program get the upgrade and which stay on the default
// RPE / double-progression engine.
//
// Pure string + lookup logic. No DB, no I/O.

const MAIN_LIFT_KEYWORDS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bback\s*squat\b/i, label: "Back Squat" },
  { pattern: /\bfront\s*squat\b/i, label: "Front Squat" },
  { pattern: /\blow[-\s]?bar.*squat\b/i, label: "Low-Bar Squat" },
  { pattern: /\bbox\s*squat\b/i, label: "Box Squat" },
  // Plain "Deadlift", "Sumo Deadlift", "Pause Deadlift", "Conventional Deadlift" —
  // exclude RDL / SLDL which are accessory hinges by convention.
  { pattern: /\b(?:conventional|sumo|pause|trap[-\s]?bar)?\s*deadlift\b/i, label: "Deadlift" },
  // Bench press variants. Excludes dumbbell / incline-DB which are accessory.
  { pattern: /\b(?:flat[-\s]?back\s*)?(?:pause\s*)?(?:close[-\s]?grip\s*)?barbell\s*bench\s*press\b/i, label: "Barbell Bench Press" },
  { pattern: /\boverhead\s*press\b/i, label: "Overhead Press" },
  { pattern: /\bmilitary\s*press\b/i, label: "Military Press" },
  // Barbell rows — keep T-Bar Row, Pendlay Row, Bent-Over Row in scope; skip
  // dumbbell / chest-supported variants.
  { pattern: /\bpendlay\s*row\b/i, label: "Pendlay Row" },
  { pattern: /\bbent[-\s]?over\s*(?:barbell\s*)?row\b/i, label: "Barbell Row" },
  { pattern: /\bt[-\s]?bar\s*row\b/i, label: "T-Bar Row" },
];

/**
 * Returns true when the exercise name matches one of the recognised main
 * compound lifts. Muscle group is consulted as a sanity check — the helper
 * only fires for the lower/upper-body groups that main compounds touch so
 * a misnamed accessory in an unexpected group (e.g. a "Bench Press" tagged
 * `biceps`) can't sneak through.
 *
 * Muscle group strings live in the `exercises.muscle_group` column with
 * inconsistent casing AND tokenisation across seeds — both `Back`/`back`,
 * `Quads`/`quads`, and `Full Body`/`full_body` are present. We normalise
 * to lowercase and treat `_` and spaces interchangeably before checking
 * the eligibility set so squats (`quads`) and deadlifts (`full_body`)
 * aren't silently filtered out.
 */
export function isMainCompoundLift(name: string, muscleGroup: string | null | undefined): boolean {
  if (!name) return false;
  const mg = (muscleGroup || "").toLowerCase().replace(/[_\s]+/g, "");
  const eligibleGroups = new Set([
    "legs",
    "quads",
    "glutes",
    "hamstrings",
    "back",
    "chest",
    "shoulders",
    "fullbody",
  ]);
  if (mg && !eligibleGroups.has(mg)) return false;
  for (const { pattern } of MAIN_LIFT_KEYWORDS) {
    if (pattern.test(name)) return true;
  }
  return false;
}

/**
 * Default APRE protocol for an exercise. Returns "apre-10" for main
 * compound lifts on hypertrophy programs, null otherwise. Coaches can
 * still hand-pick APRE-3 / APRE-6 / VBT for any exercise via the
 * existing program-builder mode dropdown — this helper only drives the
 * one-click bulk-tag flow.
 */
export function defaultApreProtocolForExercise(
  name: string,
  muscleGroup: string | null | undefined,
): "apre-10" | null {
  return isMainCompoundLift(name, muscleGroup) ? "apre-10" : null;
}
