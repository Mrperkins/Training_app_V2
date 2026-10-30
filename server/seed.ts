/**
 * server/seed.ts
 *
 * Seeds the dev database with reference data (exercises, supplements, cue library) on boot.
 */

import type { IStorage } from "./storage";
import { EXERCISE_DESCRIPTIONS } from "./exercise-data";
import { db } from "./db";
import { programs, exercises } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";

// Backfill `programs.pathway` for catalog rows seeded before task #225
// added the column. Idempotent — only updates rows whose pathway is still
// NULL, so it's safe to run on every startup (including production deploys
// where seedDatabase early-returns because programs already exist).
const PATHWAY_BY_TYPE: Record<string, string> = {
  powerbuilding: "hypertrophy",
  fundamentals_fullbody: "fatLoss",
  fundamentals_upper_lower: "hypertrophy",
  fundamentals_bodypart: "hypertrophy",
  recomp: "recomp",
  hypertrophy: "hypertrophy",
};

async function backfillProgramPathways(): Promise<void> {
  for (const [type, pathway] of Object.entries(PATHWAY_BY_TYPE)) {
    const updated = await db
      .update(programs)
      .set({ pathway })
      .where(and(eq(programs.type, type), isNull(programs.pathway)))
      .returning({ id: programs.id });
    if (updated.length > 0) {
      console.log(
        `[seed] backfilled pathway=${pathway} on ${updated.length} program(s) of type=${type}`,
      );
    }
  }
}

// ── Task #226: clinician-reviewed pathway flag seed ───────────────────
// Each entry mirrors a real coach review against the contraindications
// listed in shared/pathways.ts (rehab → loaded spinal flexion / max
// effort / ballistic plyo; postpartum → heavy axial load / high-impact
// jumping / deep abdominal compression). Exercises absent from this
// table fall through to the keyword scan, so this list is allowed to
// be partial — we only insert what a clinician has explicitly signed
// off on. Bodyweight squats / lunges / push-ups are intentionally
// *not* in the postpartum list because load is the harm, not the
// movement.
const CURATED_CONTRAINDICATIONS: Record<string, ("rehab" | "postpartum")[]> = {
  // Heavy axial load + spinal hinge — flagged for both clinical pathways.
  "Back Squat": ["postpartum", "rehab"],
  "Low-Bar Back Squat": ["postpartum", "rehab"],
  "Pause High-Bar Squat": ["postpartum", "rehab"],
  "Sumo Box Squat": ["postpartum", "rehab"],
  "Deadlift": ["postpartum", "rehab"],
  "Pause Deadlift": ["postpartum", "rehab"],
  "Romanian Deadlift": ["postpartum", "rehab"],
  "Snatch-Grip Romanian Deadlift": ["postpartum", "rehab"],
  "Block Pull": ["postpartum", "rehab"],
  // "Good Morning" is the canonical example from the task brief — a
  // heavy hip hinge under load that the keyword scan misses by name.
  "Good Morning": ["postpartum", "rehab"],
  // Standing barbell pressing transmits load straight down the spine.
  "Overhead Press": ["postpartum", "rehab"],
  "Barbell Overhead Press": ["postpartum", "rehab"],
  "Military Press": ["postpartum", "rehab"],
  // Loaded spinal flexion / deep abdominal compression — both clinical
  // pathways treat these as elevated risk.
  "V Sit-Up": ["postpartum", "rehab"],
  "Hanging Leg Raise": ["postpartum", "rehab"],
  "Cable Crunch": ["postpartum", "rehab"],
  "Crunch": ["postpartum", "rehab"],
  "Bicycle Crunch": ["postpartum"],
};

// ── Task #413 — Biomechanical metadata backfill ─────────────────────────
// Heuristic enrichment of exercises with primary mover, plane, force
// curve, joint actions, unilateral flag, and required equipment so the
// equipment-aware swap engine has something to score against without
// requiring a manual review pass on the full catalog. Only stamps rows
// where primary_mover is still NULL — coach edits via admin won't be
// stomped.
//
// Mover map keyed by lowercased muscle_group → canonical mover token.
const MOVER_BY_MUSCLE: Record<string, { primary: string; secondary: string[]; actions: string[]; plane: string }> = {
  chest: { primary: "pectoralis_major", secondary: ["anterior_deltoid", "triceps_brachii"], actions: ["shoulder_horizontal_adduction", "elbow_extension"], plane: "sagittal" },
  back:  { primary: "latissimus_dorsi",  secondary: ["rhomboids", "biceps_brachii", "rear_deltoid"], actions: ["shoulder_extension", "scapular_retraction", "elbow_flexion"], plane: "sagittal" },
  shoulders: { primary: "deltoid", secondary: ["triceps_brachii", "trapezius"], actions: ["shoulder_flexion", "shoulder_abduction"], plane: "sagittal" },
  biceps: { primary: "biceps_brachii", secondary: ["brachialis", "brachioradialis"], actions: ["elbow_flexion"], plane: "sagittal" },
  triceps: { primary: "triceps_brachii", secondary: ["anconeus"], actions: ["elbow_extension"], plane: "sagittal" },
  quads: { primary: "quadriceps", secondary: ["glutes", "adductors"], actions: ["knee_extension", "hip_flexion"], plane: "sagittal" },
  hamstrings: { primary: "hamstrings", secondary: ["glutes", "erector_spinae"], actions: ["hip_extension", "knee_flexion"], plane: "sagittal" },
  glutes: { primary: "glutes", secondary: ["hamstrings", "quadriceps"], actions: ["hip_extension"], plane: "sagittal" },
  calves: { primary: "gastrocnemius", secondary: ["soleus"], actions: ["ankle_plantarflexion"], plane: "sagittal" },
  core: { primary: "rectus_abdominis", secondary: ["obliques", "transverse_abdominis"], actions: ["spinal_flexion"], plane: "sagittal" },
  abs: { primary: "rectus_abdominis", secondary: ["obliques", "transverse_abdominis"], actions: ["spinal_flexion"], plane: "sagittal" },
  full_body: { primary: "posterior_chain", secondary: ["quadriceps", "glutes", "erector_spinae", "trapezius"], actions: ["hip_extension", "knee_extension"], plane: "sagittal" },
  forearms: { primary: "forearm_flexors", secondary: ["brachioradialis"], actions: ["wrist_flexion", "grip"], plane: "sagittal" },
};

// Required-equipment tokens by lowercased equipment string.
const REQUIRED_EQUIPMENT_BY_TOKEN: Record<string, string[]> = {
  barbell: ["barbell", "rack"],
  dumbbell: ["dumbbells"],
  dumbbells: ["dumbbells"],
  kettlebell: ["kettlebell"],
  cable: ["cable_machine"],
  "cable machine": ["cable_machine"],
  machine: ["machine"],
  "smith machine": ["smith_machine"],
  band: ["bands"],
  "resistance band": ["bands"],
  bodyweight: [],
  trx: ["trx"],
};

function classifyForceCurve(name: string, equipment: string): string {
  const n = name.toLowerCase();
  if (/curl\b|lateral raise|flye|fly\b|pec deck|kickback/.test(n)) return "bell";
  if (/pull[- ]?up|chin[- ]?up|row\b|pulldown|pullover/.test(n)) return "descending";
  if (/squat|press|deadlift|lunge|push[- ]?up|dip\b|hip thrust|extension/.test(n)) return "ascending";
  if (equipment.toLowerCase().includes("band")) return "ascending";
  return "linear";
}

// Joint actions by movement pattern. The muscle-group template alone gave
// every quad exercise the same actions, so the swap engine scored a Leg
// Extension as a 100% match for a Back Squat. Patterns are checked in
// order; the first hit wins. Returns null when no pattern applies.
const JOINT_ACTION_PATTERNS: Array<[RegExp, string[]]> = [
  [/leg extension|sissy/, ["knee_extension"]],
  [/leg curl|ham curl|nordic|glute ham/, ["knee_flexion"]],
  [/calf raise/, ["ankle_plantarflexion"]],
  [/squat|leg press|lunge|step[- ]?up|hack/, ["knee_extension", "hip_extension", "ankle_dorsiflexion"]],
  [/romanian|rdl|good morning|hinge|hyperextension|pull[- ]through|back extension/, ["hip_extension"]],
  [/deadlift|block pull|rack pull/, ["hip_extension", "knee_extension"]],
  [/hip thrust|glute bridge|kickback/, ["hip_extension"]],
  [/abduction|lateral walk/, ["hip_abduction"]],
  [/flye|fly\b|pec deck/, ["shoulder_horizontal_adduction"]],
  [/reverse pec deck|reverse .*fl(y|ye)|rear delt|face pull|pull[- ]apart/, ["shoulder_horizontal_abduction", "scapular_retraction"]],
  [/lateral raise/, ["shoulder_abduction"]],
  [/front raise/, ["shoulder_flexion"]],
  [/upright row/, ["shoulder_abduction", "elbow_flexion"]],
  [/shrug/, ["scapular_elevation"]],
  [/overhead press|military|shoulder press|arnold|landmine press|push press/, ["shoulder_flexion", "elbow_extension"]],
  [/skull|pressdown|pushdown|tricep(s)? extension|kickback/, ["elbow_extension"]],
  [/close[- ]grip bench|tricep dip/, ["elbow_extension", "shoulder_horizontal_adduction"]],
  [/bench|floor press|push[- ]?up|dip\b|chest press|decline .*press|incline .*press/, ["shoulder_horizontal_adduction", "elbow_extension"]],
  [/pullover/, ["shoulder_extension"]],
  [/pull[- ]?up|chin[- ]?up|pulldown/, ["shoulder_adduction", "elbow_flexion"]],
  [/row\b/, ["shoulder_extension", "scapular_retraction", "elbow_flexion"]],
  [/curl/, ["elbow_flexion"]],
  [/crunch|sit[- ]?up|leg raise/, ["spinal_flexion"]],
  [/plank|dead bug|pallof/, ["spinal_stabilization"]],
];

export function jointActionsForName(name: string): string[] | null {
  const n = name.toLowerCase();
  // Reverse-fly variants must not fall into the chest fly bucket.
  if (/reverse pec deck|reverse .*fl(y|ye)|rear delt/.test(n)) return ["shoulder_horizontal_abduction", "scapular_retraction"];
  for (const [re, actions] of JOINT_ACTION_PATTERNS) if (re.test(n)) return actions;
  return null;
}

function isUnilateralName(name: string): boolean {
  const n = name.toLowerCase();
  return /\b(single|one|split|bulgarian|step[- ]?up|lunge|pistol|shrimp|skater|alternating)\b/.test(n)
    || /single[- ]arm|one[- ]arm/.test(n);
}

async function backfillExerciseBiomechanics(): Promise<void> {
  const rows = await db.select().from(exercises).where(isNull(exercises.primaryMover));
  let updated = 0;
  for (const ex of rows) {
    const muscle = (ex.muscleGroup || "").toLowerCase();
    const equipTok = (ex.equipment || "").toLowerCase();
    const m = MOVER_BY_MUSCLE[muscle] ?? MOVER_BY_MUSCLE.full_body;
    const req = REQUIRED_EQUIPMENT_BY_TOKEN[equipTok] ?? (equipTok ? [equipTok.replace(/[^a-z0-9]+/g, "_")] : []);
    await db.update(exercises)
      .set({
        primaryMover: m.primary,
        secondaryMovers: m.secondary,
        plane: m.plane,
        forceCurve: classifyForceCurve(ex.name, equipTok),
        jointActions: jointActionsForName(ex.name) ?? m.actions,
        unilateral: isUnilateralName(ex.name),
        requiredEquipment: req,
      })
      .where(eq(exercises.id, ex.id));
    updated += 1;
  }
  if (updated > 0) {
    console.log(`[seed] backfilled biomechanical metadata on ${updated} exercise(s)`);
  }
}

// Rows stamped by the old template still carry their muscle group's generic
// actions. Re-derive those from the movement pattern; rows a coach edited
// (anything that no longer matches the template) are left alone.
async function refineTemplateJointActions(): Promise<void> {
  const rows = await db.select().from(exercises);
  let updated = 0;
  for (const ex of rows) {
    const m = MOVER_BY_MUSCLE[(ex.muscleGroup || "").toLowerCase()] ?? MOVER_BY_MUSCLE.full_body;
    const cur = ex.jointActions ?? [];
    const isTemplate = cur.length === m.actions.length && cur.every((a, i) => a === m.actions[i]);
    if (!isTemplate) continue;
    const next = jointActionsForName(ex.name);
    if (!next || (next.length === cur.length && next.every((a, i) => a === cur[i]))) continue;
    await db.update(exercises).set({ jointActions: next }).where(eq(exercises.id, ex.id));
    updated += 1;
  }
  if (updated > 0) console.log(`[seed] refined joint actions on ${updated} exercise(s)`);
}

async function backfillExerciseContraindications(): Promise<void> {
  for (const [name, tags] of Object.entries(CURATED_CONTRAINDICATIONS)) {
    // Only stamp rows that have not been reviewed yet (column is null).
    // This way a coach can later override our seed via the admin UI
    // without the next deploy stomping their decision.
    const updated = await db
      .update(exercises)
      .set({ contraindicatedFor: tags })
      .where(and(eq(exercises.name, name), isNull(exercises.contraindicatedFor)))
      .returning({ id: exercises.id });
    if (updated.length > 0) {
      console.log(
        `[seed] tagged contraindicatedFor=${tags.join(",")} on exercise "${name}"`,
      );
    }
  }
}

interface ExerciseDef {
  name: string;
  muscleGroup: string;
  equipment: string;
  alternatives?: string[];
}

interface WorkoutExerciseDef {
  name: string;
  sets: number;
  reps: string;
  rpe: number;
  restTime: string;
}

interface WorkoutDef {
  dayNumber: number;
  dayLabel: string;
  exercises: WorkoutExerciseDef[];
}

const EXERCISES: ExerciseDef[] = [
  { name: "Back Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["Hack squat", "Smith machine squat", "Leg press"] },
  { name: "Barbell Bench Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Dumbbell bench press", "Machine chest press", "Smith machine bench press"] },
  { name: "Deadlift", muscleGroup: "full_body", equipment: "barbell", alternatives: ["Sumo deadlift", "Trap bar deadlift"] },
  { name: "Overhead Press", muscleGroup: "shoulders", equipment: "barbell", alternatives: ["Seated barbell overhead press"] },
  { name: "Close-Grip Bench Press", muscleGroup: "triceps", equipment: "barbell", alternatives: ["Close-grip dumbbell bench press", "Dip", "Machine dip"] },
  { name: "Barbell Curl", muscleGroup: "biceps", equipment: "barbell", alternatives: ["Dumbbell curl", "Cable curl"] },
  { name: "EZ Bar Curl", muscleGroup: "biceps", equipment: "barbell", alternatives: ["Dumbbell curl", "Cable curl", "Barbell curl"] },
  { name: "Dumbbell Incline Press", muscleGroup: "chest", equipment: "dumbbells", alternatives: ["Barbell incline press", "Deficit push-up"] },
  { name: "Dumbbell Lateral Raise", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Machine lateral raise", "Egyptian lateral raise"] },
  { name: "Bulgarian Split Squat", muscleGroup: "quads", equipment: "dumbbells", alternatives: ["Dumbbell high step-up", "Reverse lunge"] },
  { name: "Hip Thrust", muscleGroup: "glutes", equipment: "barbell", alternatives: ["Glute bridge", "Dumbbell 45 degree hyperextension"] },
  { name: "Leg Extension", muscleGroup: "quads", equipment: "machine", alternatives: ["Sissy squat", "Goblet squat"] },
  { name: "Leg Curl", muscleGroup: "hamstrings", equipment: "machine", alternatives: ["Seated leg curl", "Sliding leg curl"] },
  { name: "Weighted Pull-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["Lat pulldown", "Neutral-grip pull-up"] },
  { name: "Weighted Dip", muscleGroup: "chest", equipment: "bodyweight", alternatives: ["Assisted dip", "Machine dip", "Close-grip bench press"] },
  { name: "Chin-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["Pull-up", "Supinated lat pulldown"] },
  { name: "Face Pull", muscleGroup: "shoulders", equipment: "cable", alternatives: ["Reverse dumbbell flye", "Reverse cable crossover"] },
  { name: "Triceps Pressdown", muscleGroup: "triceps", equipment: "cable", alternatives: ["Rope overhead triceps extension", "Dumbbell kickback"] },
  { name: "Hanging Leg Raise", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Captain's chair crunch", "Reverse crunch"] },
  { name: "Bicycle Crunch", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Cable crunch", "Bodyweight crunch", "Cable wood chopper"] },
  { name: "V Sit-Up", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Bicycle crunch", "Cable crunch"] },
  { name: "Pendlay Row", muscleGroup: "back", equipment: "barbell", alternatives: ["Barbell row", "Dumbbell row"] },
  { name: "Chest-Supported Dumbbell Row", muscleGroup: "back", equipment: "dumbbells", alternatives: ["Cable single-arm row", "Chest-supported T-bar row"] },
  { name: "Chest-Supported T-Bar Row", muscleGroup: "back", equipment: "machine", alternatives: ["Chest-supported row", "Cable single-arm row"] },
  { name: "Barbell Skull Crusher", muscleGroup: "triceps", equipment: "barbell", alternatives: ["EZ bar skull crusher", "Floor press", "Pin press"] },
  { name: "Pec Flye", muscleGroup: "chest", equipment: "machine", alternatives: ["Cable flye"] },
  { name: "Standing Calf Raise", muscleGroup: "calves", equipment: "machine", alternatives: ["Seated calf raise", "Leg press calf press"] },
  { name: "Seated Calf Raise", muscleGroup: "calves", equipment: "machine", alternatives: ["Standing calf raise", "Leg press calf press"] },
  { name: "Romanian Deadlift", muscleGroup: "hamstrings", equipment: "barbell", alternatives: ["Glute Ham Raise", "Good Morning", "Stiff-leg deadlift"] },
  { name: "Dumbbell Shrug", muscleGroup: "traps", equipment: "dumbbells", alternatives: ["T-bar shrug", "Smith machine shrug"] },
  { name: "Band Pull-Apart", muscleGroup: "shoulders", equipment: "band", alternatives: ["Bent over reverse dumbbell flye", "Reverse cable crossover"] },
  { name: "Good Morning", muscleGroup: "hamstrings", equipment: "barbell", alternatives: ["RDL", "Stiff-leg deadlift"] },
  { name: "Hammer Curl", muscleGroup: "biceps", equipment: "dumbbells", alternatives: ["EZ bar pronated curl", "Rope hammer curl"] },
  { name: "Incline Dumbbell Curl", muscleGroup: "biceps", equipment: "dumbbells", alternatives: ["Behind the back cable curl"] },
  { name: "Concentration Bicep Curl", muscleGroup: "biceps", equipment: "dumbbells", alternatives: ["Spider curl"] },
  { name: "Block Pull", muscleGroup: "back", equipment: "barbell", alternatives: ["Snatch-grip deadlift"] },
  { name: "Barbell Floor Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Dumbbell floor press", "Pin press", "JM press"] },
  { name: "Deficit Push-Up", muscleGroup: "chest", equipment: "bodyweight", alternatives: ["Barbell incline press", "Paused dumbbell incline press"] },
  { name: "Helms Row", muscleGroup: "back", equipment: "dumbbells", alternatives: ["Humble row", "Chest-supported T-bar row"] },
  { name: "Single-Arm Lat Pulldown", muscleGroup: "back", equipment: "cable", alternatives: ["Lat pulldown"] },
  { name: "Single-Arm Row", muscleGroup: "back", equipment: "dumbbells", alternatives: ["Cable single-arm row", "Dumbbell chest-supported row"] },
  { name: "Nordic Ham Curl", muscleGroup: "hamstrings", equipment: "bodyweight", alternatives: ["Swiss ball leg curl", "Sliding leg curl", "Seated leg curl"] },
  { name: "Glute Ham Raise", muscleGroup: "hamstrings", equipment: "machine", alternatives: ["Glute bridge", "Reverse hyper", "Cable pull-through"] },
  { name: "Snatch-Grip Romanian Deadlift", muscleGroup: "hamstrings", equipment: "barbell", alternatives: ["Good morning", "Stiff-leg deadlift"] },
  { name: "Hip Abduction", muscleGroup: "glutes", equipment: "machine", alternatives: ["Band lateral walk"] },
  { name: "Band Lateral Walk", muscleGroup: "glutes", equipment: "band", alternatives: ["Seated hip abduction"] },
  { name: "Pull-Through", muscleGroup: "glutes", equipment: "cable", alternatives: ["Glute ham raise", "Glute bridge", "Reverse hyper"] },
  { name: "Barbell 45 Degree Hyperextension", muscleGroup: "glutes", equipment: "barbell", alternatives: ["Dumbbell 45 degree hyperextension", "Glute bridge"] },
  { name: "Lean-Away Lateral Raise", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Dumbbell lateral raise", "Machine lateral raise"] },
  { name: "Upright Row", muscleGroup: "shoulders", equipment: "barbell", alternatives: ["Cable rope upright row", "Machine lateral raise", "Face pull"] },
  { name: "Standing Arnold Dumbbell Press", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Dumbbell seated shoulder press", "Machine shoulder press"] },
  { name: "Incline Shrug", muscleGroup: "traps", equipment: "dumbbells", alternatives: ["T-bar shrug", "Smith machine shrug"] },
  { name: "Neck Flexion/Extension", muscleGroup: "core", equipment: "bodyweight", alternatives: ["Neck bridge", "Isometric yoga ball wall neck hold"] },
  { name: "Pause Barbell Bench Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Pause dumbbell bench press"] },
  { name: "Pause Deadlift", muscleGroup: "full_body", equipment: "barbell", alternatives: ["Pause sumo deadlift"] },
  { name: "Pause High-Bar Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["Pause hack squat", "Pause smith machine squat"] },
  { name: "Flat-Back Barbell Bench Press", muscleGroup: "chest", equipment: "barbell", alternatives: ["Flat-back dumbbell bench press", "Reverse-grip bench press"] },
  { name: "Floor Skull Crusher", muscleGroup: "triceps", equipment: "barbell", alternatives: ["Floor press", "Pin press", "JM press"] },
  { name: "Low-Bar Back Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["High-bar squat", "Smith machine squat"] },
  { name: "Sumo Box Squat", muscleGroup: "quads", equipment: "barbell", alternatives: ["Pause back squat", "Reverse lunge"] },
  { name: "Eccentric-Accentuated Pull-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["Eccentric-accentuated lat pulldown"] },
  { name: "Neutral Grip Pull-Up", muscleGroup: "back", equipment: "bodyweight", alternatives: ["V-bar lat pulldown", "Pull-up"] },
  { name: "Lat Pullover", muscleGroup: "back", equipment: "cable", alternatives: ["Cable pull-over"] },
  { name: "Dumbbell Seated Shoulder Press", muscleGroup: "shoulders", equipment: "dumbbells" },
  { name: "Pec Deck", muscleGroup: "chest", equipment: "machine" },
  { name: "Reverse Pec Deck", muscleGroup: "shoulders", equipment: "machine" },
  { name: "Cable Lateral Raise", muscleGroup: "shoulders", equipment: "cable" },
  { name: "Dumbbell Row", muscleGroup: "back", equipment: "dumbbells" },
  { name: "Dumbbell Walking Lunge", muscleGroup: "quads", equipment: "dumbbells", alternatives: ["Single Leg Dumbbell Hip Thrust", "Reverse Lunge"] },
  { name: "Assisted Dip", muscleGroup: "chest", equipment: "machine", alternatives: ["Decline Dumbbell Press", "Decline Barbell Press"] },
  { name: "Single-Arm Cable Curl", muscleGroup: "biceps", equipment: "cable" },
  { name: "Neutral-Grip Pulldown", muscleGroup: "back", equipment: "cable" },
  { name: "Lying Leg Curl", muscleGroup: "hamstrings", equipment: "machine", alternatives: ["Dumbbell Leg Curl", "Seated leg curl"] },
  { name: "Seated Face Pull", muscleGroup: "shoulders", equipment: "cable" },
  { name: "Single-Arm Rope Tricep Extension", muscleGroup: "triceps", equipment: "cable" },
  { name: "Lat Pulldown", muscleGroup: "back", equipment: "cable" },
  { name: "Military Press", muscleGroup: "shoulders", equipment: "barbell", alternatives: ["Standing Dumbbell Shoulder Press", "Dumbbell Seated Shoulder Press"] },
  { name: "Cable Flye", muscleGroup: "chest", equipment: "cable", alternatives: ["Dumbbell Fly", "Pec Deck"] },
  { name: "Dumbbell Supinated Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Single-Leg Leg Extension", muscleGroup: "quads", equipment: "machine" },
  { name: "Single-Leg Lying Leg Curl", muscleGroup: "hamstrings", equipment: "machine" },
  { name: "Machine Seated Hip Abduction", muscleGroup: "glutes", equipment: "machine", alternatives: ["Standing Cable Hip Abduction", "Band lateral walk"] },
  { name: "Crunch", muscleGroup: "core", equipment: "bodyweight" },
  { name: "Plank", muscleGroup: "core", equipment: "bodyweight" },
  { name: "Dumbbell Bench Press", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Seated Cable Row", muscleGroup: "back", equipment: "cable", alternatives: ["1-Arm Dumbbell Row", "Dumbbell Row"] },
  { name: "Reverse Lunge", muscleGroup: "quads", equipment: "dumbbells" },
  { name: "Behind-the-Neck Lat Pulldown", muscleGroup: "back", equipment: "cable" },
  { name: "Spider Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Dumbbell Skull Crusher", muscleGroup: "triceps", equipment: "dumbbells" },
  { name: "Incline Dumbbell Bench Press", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Standing Hammer Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Rope Tricep Pressdown", muscleGroup: "triceps", equipment: "cable" },
  { name: "Leg Press", muscleGroup: "quads", equipment: "machine" },
  { name: "Cable Kickback", muscleGroup: "glutes", equipment: "cable" },
  { name: "Cable Crunch", muscleGroup: "core", equipment: "cable" },
  { name: "Barbell Overhead Press", muscleGroup: "shoulders", equipment: "barbell" },
  { name: "Bayesian Cable Curl", muscleGroup: "biceps", equipment: "cable" },
  { name: "Cable Lateral Raise (both arms)", muscleGroup: "shoulders", equipment: "cable" },
  { name: "Dumbbell Incline Curl", muscleGroup: "biceps", equipment: "dumbbells" },
  { name: "Overhead Dumbbell Tricep Extension", muscleGroup: "triceps", equipment: "dumbbells" },
  { name: "Machine Lateral Raise", muscleGroup: "shoulders", equipment: "machine" },
  { name: "Tricep Dip", muscleGroup: "triceps", equipment: "bodyweight" },
  { name: "Supinated Pulldown", muscleGroup: "back", equipment: "cable", alternatives: ["Reverse Grip Assisted Pullup", "Chin-Up"] },
  { name: "Standing Dumbbell Shoulder Press", muscleGroup: "shoulders", equipment: "dumbbells" },
  { name: "Dumbbell Fly", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Decline Dumbbell Press", muscleGroup: "chest", equipment: "dumbbells" },
  { name: "Decline Barbell Press", muscleGroup: "chest", equipment: "barbell" },
  { name: "Standing Cable Hip Abduction", muscleGroup: "glutes", equipment: "cable" },
  { name: "Dumbbell Leg Curl", muscleGroup: "hamstrings", equipment: "dumbbells" },
  { name: "Dumbbell Standing Calf Raise", muscleGroup: "calves", equipment: "dumbbells" },
  { name: "Single Leg Dumbbell Hip Thrust", muscleGroup: "glutes", equipment: "dumbbells" },
  { name: "Assisted Chin-Up", muscleGroup: "back", equipment: "machine", alternatives: ["Assisted pull-up", "Supinated Pulldown"] },
  { name: "Bent Over Reverse Dumbbell Flye", muscleGroup: "shoulders", equipment: "dumbbells", alternatives: ["Reverse Pec Deck", "Reverse cable flye"] },
];

async function createExercises(storage: IStorage): Promise<Map<string, number>> {
  const exerciseMap = new Map<string, number>();

  for (const ex of EXERCISES) {
    const desc = EXERCISE_DESCRIPTIONS[ex.name];
    const existing = await storage.getExerciseByName(ex.name);
    if (existing) {
      const updates: Record<string, any> = {};
      if (!existing.description && desc?.description) {
        updates.description = desc.description;
      }
      if (!existing.instructions && desc?.instructions) {
        updates.instructions = desc.instructions;
      }
      if (ex.alternatives && (!existing.alternatives || existing.alternatives.length === 0)) {
        updates.alternatives = ex.alternatives;
      }
      if (Object.keys(updates).length > 0) {
        await storage.updateExercise(existing.id, updates);
      }
      exerciseMap.set(ex.name, existing.id);
      continue;
    }
    const created = await storage.createExercise({
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      equipment: ex.equipment,
      description: desc?.description || null,
      instructions: desc?.instructions || null,
      videoUrl: null,
      notes: null,
      alternatives: ex.alternatives || null,
    });
    exerciseMap.set(ex.name, created.id);
  }

  return exerciseMap;
}

async function createWorkoutDay(
  storage: IStorage,
  exerciseMap: Map<string, number>,
  programId: number,
  weekNumber: number,
  workout: WorkoutDef,
) {
  const pw = await storage.createProgramWorkout({
    programId,
    weekNumber,
    dayNumber: workout.dayNumber,
    dayLabel: workout.dayLabel,
  });

  for (let i = 0; i < workout.exercises.length; i++) {
    const ex = workout.exercises[i];
    const exerciseId = exerciseMap.get(ex.name);
    if (!exerciseId) {
      console.warn(`Exercise not found: ${ex.name}`);
      continue;
    }
    await storage.createProgramExercise({
      programWorkoutId: pw.id,
      exerciseId,
      orderIndex: i + 1,
      sets: ex.sets,
      reps: ex.reps,
      rpe: ex.rpe,
      restTime: ex.restTime,
      notes: null,
    });
  }
}

function e(name: string, sets: number, reps: string, rpe: number, restTime: string): WorkoutExerciseDef {
  return { name, sets, reps, rpe, restTime };
}
export async function seedDatabase(storage: IStorage) {
  const existingPrograms = await storage.getPrograms();
  if (existingPrograms.length > 0) {
    // Always run idempotent backfills so deployed environments pick up
    // new column defaults without a fresh seed.
    await backfillProgramPathways();
    await backfillExerciseContraindications();
    await backfillExerciseBiomechanics();
    await refineTemplateJointActions();

    const allExercises = await storage.getExercises();
    const needsUpdate = allExercises.some(e => !e.description || !e.instructions);
    if (needsUpdate) {
      console.log("Updating exercise descriptions...");
      await createExercises(storage);
    } else {
      console.log("Database already seeded, skipping...");
    }
    return;
  }

  console.log("Seeding exercises...");
  const exerciseMap = await createExercises(storage);
  console.log(`Created ${exerciseMap.size} exercises`);
  await backfillExerciseContraindications();
  await backfillExerciseBiomechanics();
  await refineTemplateJointActions();

  // ==================== POWERBUILDING 4x/Week ====================
  console.log("Seeding Powerbuilding 4x/Week program...");
  const pb = await storage.createProgram({
    name: "Powerbuilding 4x/Week",
    description: "A 10-week program combining powerlifting and bodybuilding. Weeks 1-5 focus on hypertrophy, weeks 6-10 on strength.",
    daysPerWeek: 4,
    totalWeeks: 10,
    type: "powerbuilding",
    pathway: "hypertrophy",
  });

  const pbHypertrophy: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Upper Body #1",
      exercises: [
        e("Barbell Bench Press", 4, "6", 7, "3-4min"),
        e("Weighted Pull-Up", 3, "6", 7, "3-4min"),
        e("Standing Arnold Dumbbell Press", 3, "12", 8, "2-3min"),
        e("Chest-Supported Dumbbell Row", 3, "12", 8, "2-3min"),
        e("Dumbbell Lateral Raise", 3, "15", 9, "1-2min"),
        e("Barbell Curl", 3, "10", 8, "1-2min"),
        e("Barbell Skull Crusher", 3, "10", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Lower Body #1",
      exercises: [
        e("Back Squat", 4, "6", 7, "3-4min"),
        e("Romanian Deadlift", 3, "10", 8, "2-3min"),
        e("Hip Thrust", 3, "10", 8, "2-3min"),
        e("Leg Extension", 3, "12", 9, "1-2min"),
        e("Leg Curl", 3, "12", 9, "1-2min"),
        e("Standing Calf Raise", 4, "10", 8, "1-2min"),
        e("Hanging Leg Raise", 3, "10", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Upper Body #2",
      exercises: [
        e("Close-Grip Bench Press", 4, "8", 7, "3-4min"),
        e("Pendlay Row", 3, "8", 7, "2-3min"),
        e("Dumbbell Incline Press", 3, "10", 8, "2-3min"),
        e("Weighted Dip", 3, "8", 8, "2-3min"),
        e("Face Pull", 3, "15", 8, "1-2min"),
        e("Hammer Curl", 3, "12", 8, "1-2min"),
        e("Triceps Pressdown", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 4, dayLabel: "Lower Body #2",
      exercises: [
        e("Deadlift", 4, "5", 7, "3-4min"),
        e("Bulgarian Split Squat", 3, "10", 8, "2-3min"),
        e("Glute Ham Raise", 3, "10", 8, "2-3min"),
        e("Leg Extension", 3, "15", 9, "1-2min"),
        e("Nordic Ham Curl", 3, "6", 9, "2-3min"),
        e("Seated Calf Raise", 4, "12", 8, "1-2min"),
        e("V Sit-Up", 3, "15", 8, "1-2min"),
      ],
    },
  ];

  const pbStrength: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Upper Body #1",
      exercises: [
        e("Pause Barbell Bench Press", 4, "3", 7, "4-5min"),
        e("Weighted Pull-Up", 4, "4", 7, "3-4min"),
        e("Overhead Press", 3, "6", 8, "3-4min"),
        e("Helms Row", 3, "10", 8, "2-3min"),
        e("Lean-Away Lateral Raise", 3, "12", 9, "1-2min"),
        e("EZ Bar Curl", 3, "10", 8, "1-2min"),
        e("Floor Skull Crusher", 3, "10", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Lower Body #1",
      exercises: [
        e("Low-Bar Back Squat", 4, "3", 7, "4-5min"),
        e("Snatch-Grip Romanian Deadlift", 3, "8", 8, "2-3min"),
        e("Hip Thrust", 3, "8", 8, "2-3min"),
        e("Leg Extension", 3, "15", 9, "1-2min"),
        e("Nordic Ham Curl", 3, "6", 9, "2-3min"),
        e("Standing Calf Raise", 4, "8", 8, "1-2min"),
        e("Bicycle Crunch", 3, "10", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Upper Body #2",
      exercises: [
        e("Flat-Back Barbell Bench Press", 4, "5", 7, "3-4min"),
        e("Chest-Supported T-Bar Row", 3, "8", 7, "2-3min"),
        e("Barbell Floor Press", 3, "6", 8, "3-4min"),
        e("Chin-Up", 3, "6", 8, "2-3min"),
        e("Upright Row", 3, "12", 8, "1-2min"),
        e("Incline Dumbbell Curl", 3, "10", 8, "1-2min"),
        e("Triceps Pressdown", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 4, dayLabel: "Lower Body #2",
      exercises: [
        e("Pause Deadlift", 4, "3", 7, "4-5min"),
        e("Sumo Box Squat", 3, "6", 8, "3-4min"),
        e("Barbell 45 Degree Hyperextension", 3, "10", 8, "2-3min"),
        e("Leg Extension", 3, "15", 9, "1-2min"),
        e("Leg Curl", 3, "15", 9, "1-2min"),
        e("Seated Calf Raise", 4, "10", 8, "1-2min"),
        e("Hanging Leg Raise", 3, "12", 8, "1-2min"),
      ],
    },
  ];

  for (const workout of pbHypertrophy) {
    await createWorkoutDay(storage, exerciseMap, pb.id, 1, workout);
  }
  for (const workout of pbStrength) {
    await createWorkoutDay(storage, exerciseMap, pb.id, 6, workout);
  }

  // ==================== FUNDAMENTALS FULL BODY ====================
  console.log("Seeding Fundamentals Full Body program...");
  const fb = await storage.createProgram({
    name: "Fundamentals Full Body",
    description: "An 8-week full body program for beginners. 3 days per week with hypertrophy base (weeks 1-4) and strength base (weeks 5-8).",
    daysPerWeek: 3,
    totalWeeks: 8,
    type: "fundamentals_fullbody",
    pathway: "fatLoss",
  });

  const fbHypertrophy: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Full Body #1",
      exercises: [
        e("Back Squat", 3, "10", 7, "2-3min"),
        e("Dumbbell Seated Shoulder Press", 3, "12", 8, "2-3min"),
        e("Single-Arm Lat Pulldown", 3, "12", 8, "2-3min"),
        e("Hip Thrust", 3, "10", 8, "2-3min"),
        e("Pec Deck", 3, "15", 9, "1-2min"),
        e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
        e("Cable Lateral Raise", 3, "15", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Full Body #2",
      exercises: [
        e("Deadlift", 3, "6", 7, "3-4min"),
        e("Close-Grip Bench Press", 3, "8", 7, "2-3min"),
        e("Dumbbell Row", 3, "12", 8, "2-3min"),
        e("Dumbbell Walking Lunge", 3, "12", 8, "1-2min"),
        e("Assisted Dip", 3, "12", 8, "1-2min"),
        e("Bicycle Crunch", 3, "10", 7, "1-2min"),
        e("Single-Arm Cable Curl", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Full Body #3",
      exercises: [
        e("Back Squat", 3, "8", 7, "2-3min"),
        e("Barbell Bench Press", 3, "10", 7, "2-3min"),
        e("Neutral-Grip Pulldown", 3, "12", 8, "2-3min"),
        e("Lying Leg Curl", 3, "12", 8, "2-3min"),
        e("Seated Face Pull", 3, "15", 8, "1-2min"),
        e("Single-Arm Rope Tricep Extension", 3, "12", 8, "1-2min"),
        e("Standing Calf Raise", 3, "12", 8, "1-2min"),
      ],
    },
  ];

  const fbStrength: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Full Body #1",
      exercises: [
        e("Back Squat", 3, "8", 8, "2-3min"),
        e("Dumbbell Seated Shoulder Press", 3, "10", 8, "2-3min"),
        e("Single-Arm Lat Pulldown", 3, "12", 9, "2-3min"),
        e("Hip Thrust", 3, "8", 9, "2-3min"),
        e("Pec Deck", 3, "15", 9, "1-2min"),
        e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
        e("Cable Lateral Raise", 3, "12", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Full Body #2",
      exercises: [
        e("Deadlift", 3, "3", 8, "3-4min"),
        e("Close-Grip Bench Press", 3, "5", 7, "2-3min"),
        e("Dumbbell Row", 3, "12", 8, "2-3min"),
        e("Dumbbell Walking Lunge", 3, "12", 8, "1-2min"),
        e("Assisted Dip", 3, "12", 8, "1-2min"),
        e("Bicycle Crunch", 3, "10", 7, "1-2min"),
        e("Single-Arm Cable Curl", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Full Body #3",
      exercises: [
        e("Back Squat", 3, "5", 8, "2-3min"),
        e("Barbell Bench Press", 3, "10", 8, "2-3min"),
        e("Neutral-Grip Pulldown", 3, "15", 8, "2-3min"),
        e("Lying Leg Curl", 3, "12", 8, "2-3min"),
        e("Seated Face Pull", 3, "15", 8, "1-2min"),
        e("Single-Arm Rope Tricep Extension", 3, "12", 8, "1-2min"),
        e("Standing Calf Raise", 3, "10", 8, "1-2min"),
      ],
    },
  ];

  for (const workout of fbHypertrophy) {
    await createWorkoutDay(storage, exerciseMap, fb.id, 1, workout);
  }
  for (const workout of fbStrength) {
    await createWorkoutDay(storage, exerciseMap, fb.id, 5, workout);
  }

  // ==================== FUNDAMENTALS UPPER/LOWER ====================
  console.log("Seeding Fundamentals Upper/Lower program...");
  const ul = await storage.createProgram({
    name: "Fundamentals Upper/Lower",
    description: "An 8-week upper/lower split for intermediates. 4 days per week with hypertrophy base (weeks 1-4) and strength base (weeks 5-8).",
    daysPerWeek: 4,
    totalWeeks: 8,
    type: "fundamentals_upper_lower",
    pathway: "hypertrophy",
  });

  const ulHypertrophy: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Lower Body #1",
      exercises: [
        e("Back Squat", 3, "6", 7, "3-4min"),
        e("Romanian Deadlift", 3, "10", 7, "2-3min"),
        e("Hip Thrust", 3, "12", 8, "2-3min"),
        e("Leg Extension", 3, "12", 9, "1-2min"),
        e("Lying Leg Curl", 3, "12", 9, "1-2min"),
        e("Machine Seated Hip Abduction", 3, "6", 7, "1-2min"),
        e("Crunch", 3, "12", 7, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Upper Body #1",
      exercises: [
        e("Barbell Bench Press", 3, "5", 7, "3-4min"),
        e("Lat Pulldown", 3, "10", 8, "2-3min"),
        e("Military Press", 3, "10", 7, "3-4min"),
        e("Chest-Supported T-Bar Row", 3, "12", 8, "2-3min"),
        e("Cable Flye", 3, "12", 8, "1-2min"),
        e("Dumbbell Supinated Curl", 3, "10", 8, "1-2min"),
        e("Single-Arm Rope Tricep Extension", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Lower Body #2",
      exercises: [
        e("Deadlift", 3, "8", 7, "3-4min"),
        e("Dumbbell Walking Lunge", 3, "10", 8, "2-3min"),
        e("Single-Leg Leg Extension", 3, "15", 8, "1-2min"),
        e("Single-Leg Lying Leg Curl", 3, "15", 8, "1-2min"),
        e("Standing Calf Raise", 3, "10", 8, "1-2min"),
        e("Plank", 3, "20sec", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 4, dayLabel: "Upper Body #2",
      exercises: [
        e("Dumbbell Bench Press", 3, "10", 7, "2-3min"),
        e("Seated Cable Row", 3, "12", 8, "2-3min"),
        e("Dumbbell Seated Shoulder Press", 3, "12", 8, "2-3min"),
        e("Behind-the-Neck Lat Pulldown", 3, "15", 8, "1-2min"),
        e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
        e("Spider Curl", 3, "12", 8, "1-2min"),
        e("Dumbbell Skull Crusher", 3, "12", 8, "1-2min"),
      ],
    },
  ];

  const ulStrength: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Lower Body #1",
      exercises: [
        e("Back Squat", 3, "4", 8, "3-4min"),
        e("Romanian Deadlift", 3, "8", 8, "2-3min"),
        e("Hip Thrust", 3, "10", 9, "2-3min"),
        e("Leg Extension", 3, "10", 9, "1-2min"),
        e("Lying Leg Curl", 3, "10", 9, "1-2min"),
        e("Machine Seated Hip Abduction", 3, "6", 8, "1-2min"),
        e("Crunch", 3, "15", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Upper Body #1",
      exercises: [
        e("Barbell Bench Press", 3, "3", 8, "3-4min"),
        e("Lat Pulldown", 3, "8", 9, "2-3min"),
        e("Military Press", 3, "8", 8, "3-4min"),
        e("Chest-Supported T-Bar Row", 3, "10", 9, "2-3min"),
        e("Cable Flye", 3, "10", 9, "1-2min"),
        e("Dumbbell Supinated Curl", 3, "8", 9, "1-2min"),
        e("Single-Arm Rope Tricep Extension", 3, "10", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Lower Body #2",
      exercises: [
        e("Deadlift", 3, "5", 8, "3-4min"),
        e("Dumbbell Walking Lunge", 3, "8", 9, "2-3min"),
        e("Single-Leg Leg Extension", 3, "12", 9, "1-2min"),
        e("Single-Leg Lying Leg Curl", 3, "12", 9, "1-2min"),
        e("Standing Calf Raise", 3, "8", 9, "1-2min"),
        e("Plank", 3, "30sec", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 4, dayLabel: "Upper Body #2",
      exercises: [
        e("Dumbbell Bench Press", 3, "8", 8, "2-3min"),
        e("Seated Cable Row", 3, "10", 9, "2-3min"),
        e("Dumbbell Seated Shoulder Press", 3, "10", 9, "2-3min"),
        e("Behind-the-Neck Lat Pulldown", 3, "12", 9, "1-2min"),
        e("Reverse Pec Deck", 3, "12", 9, "1-2min"),
        e("Spider Curl", 3, "10", 9, "1-2min"),
        e("Dumbbell Skull Crusher", 3, "10", 9, "1-2min"),
      ],
    },
  ];

  for (const workout of ulHypertrophy) {
    await createWorkoutDay(storage, exerciseMap, ul.id, 1, workout);
  }
  for (const workout of ulStrength) {
    await createWorkoutDay(storage, exerciseMap, ul.id, 5, workout);
  }

  // ==================== FUNDAMENTALS BODY PART SPLIT ====================
  console.log("Seeding Fundamentals Body Part Split program...");
  const bp = await storage.createProgram({
    name: "Fundamentals Body Part Split",
    description: "An 8-week body part split for those who prefer training one muscle group per session. 5 days per week.",
    daysPerWeek: 5,
    totalWeeks: 8,
    type: "fundamentals_bodypart",
    pathway: "hypertrophy",
  });

  const bpHypertrophy: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Chest/Triceps",
      exercises: [
        e("Barbell Bench Press", 3, "6", 7, "3-4min"),
        e("Incline Dumbbell Bench Press", 3, "10", 8, "2-3min"),
        e("Cable Flye", 3, "12", 9, "1-2min"),
        e("Assisted Dip", 3, "10", 8, "1-2min"),
        e("Rope Tricep Pressdown", 3, "12", 8, "1-2min"),
        e("Overhead Dumbbell Tricep Extension", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Back/Biceps",
      exercises: [
        e("Lat Pulldown", 3, "8", 7, "2-3min"),
        e("Seated Cable Row", 3, "10", 8, "2-3min"),
        e("Chest-Supported T-Bar Row", 3, "12", 8, "2-3min"),
        e("Single-Arm Lat Pulldown", 3, "12", 9, "1-2min"),
        e("Dumbbell Supinated Curl", 3, "10", 8, "1-2min"),
        e("Standing Hammer Curl", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Legs",
      exercises: [
        e("Back Squat", 3, "6", 7, "3-4min"),
        e("Leg Press", 3, "12", 8, "2-3min"),
        e("Lying Leg Curl", 3, "10", 8, "1-2min"),
        e("Leg Extension", 3, "12", 9, "1-2min"),
        e("Cable Kickback", 3, "12", 8, "1-2min"),
        e("Standing Calf Raise", 3, "12", 8, "1-2min"),
        e("Cable Crunch", 3, "12", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 4, dayLabel: "Shoulders",
      exercises: [
        e("Barbell Overhead Press", 3, "8", 7, "3-4min"),
        e("Dumbbell Lateral Raise", 3, "15", 8, "1-2min"),
        e("Reverse Pec Deck", 3, "15", 9, "1-2min"),
        e("Machine Lateral Raise", 3, "12", 9, "1-2min"),
        e("Face Pull", 3, "15", 8, "1-2min"),
      ],
    },
    {
      dayNumber: 5, dayLabel: "Arms",
      exercises: [
        e("Bayesian Cable Curl", 3, "10", 8, "1-2min"),
        e("Rope Tricep Pressdown", 3, "10", 8, "1-2min"),
        e("Dumbbell Incline Curl", 3, "12", 8, "1-2min"),
        e("Overhead Dumbbell Tricep Extension", 3, "12", 8, "1-2min"),
        e("Standing Hammer Curl", 3, "12", 8, "1-2min"),
        e("Tricep Dip", 3, "10", 8, "1-2min"),
      ],
    },
  ];

  const bpStrength: WorkoutDef[] = [
    {
      dayNumber: 1, dayLabel: "Chest/Triceps",
      exercises: [
        e("Barbell Bench Press", 3, "4", 8, "3-4min"),
        e("Incline Dumbbell Bench Press", 3, "8", 9, "2-3min"),
        e("Cable Flye", 3, "10", 9, "1-2min"),
        e("Assisted Dip", 3, "8", 9, "1-2min"),
        e("Rope Tricep Pressdown", 3, "10", 9, "1-2min"),
        e("Overhead Dumbbell Tricep Extension", 3, "10", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 2, dayLabel: "Back/Biceps",
      exercises: [
        e("Lat Pulldown", 3, "6", 8, "2-3min"),
        e("Seated Cable Row", 3, "8", 9, "2-3min"),
        e("Chest-Supported T-Bar Row", 3, "10", 9, "2-3min"),
        e("Single-Arm Lat Pulldown", 3, "10", 9, "1-2min"),
        e("Dumbbell Supinated Curl", 3, "8", 9, "1-2min"),
        e("Standing Hammer Curl", 3, "10", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 3, dayLabel: "Legs",
      exercises: [
        e("Back Squat", 3, "4", 8, "3-4min"),
        e("Leg Press", 3, "10", 9, "2-3min"),
        e("Lying Leg Curl", 3, "8", 9, "1-2min"),
        e("Leg Extension", 3, "10", 9, "1-2min"),
        e("Cable Kickback", 3, "10", 9, "1-2min"),
        e("Standing Calf Raise", 3, "10", 9, "1-2min"),
        e("Cable Crunch", 3, "10", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 4, dayLabel: "Shoulders",
      exercises: [
        e("Barbell Overhead Press", 3, "5", 8, "3-4min"),
        e("Dumbbell Lateral Raise", 3, "12", 9, "1-2min"),
        e("Reverse Pec Deck", 3, "12", 9, "1-2min"),
        e("Machine Lateral Raise", 3, "10", 9, "1-2min"),
        e("Face Pull", 3, "12", 9, "1-2min"),
      ],
    },
    {
      dayNumber: 5, dayLabel: "Arms",
      exercises: [
        e("Bayesian Cable Curl", 3, "8", 9, "1-2min"),
        e("Rope Tricep Pressdown", 3, "8", 9, "1-2min"),
        e("Dumbbell Incline Curl", 3, "10", 9, "1-2min"),
        e("Overhead Dumbbell Tricep Extension", 3, "10", 9, "1-2min"),
        e("Standing Hammer Curl", 3, "10", 9, "1-2min"),
        e("Tricep Dip", 3, "8", 9, "1-2min"),
      ],
    },
  ];

  for (const workout of bpHypertrophy) {
    await createWorkoutDay(storage, exerciseMap, bp.id, 1, workout);
  }
  for (const workout of bpStrength) {
    await createWorkoutDay(storage, exerciseMap, bp.id, 5, workout);
  }

  console.log("Seeding complete!");
}
