/**
 * server/seed.ts
 *
 * Seeds the dev database with reference data (exercises, supplements, cue library) on boot.
 */

import type { IStorage } from "./storage";
import { EXERCISE_CATALOG, type WorkoutDef } from "@shared/catalog/exercises";
import { CATALOG_PROGRAMS, type CatalogProgram } from "@shared/catalog/programs";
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
        requiredEquipment: ex.requiredEquipment ?? req,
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



async function createExercises(storage: IStorage): Promise<Map<string, number>> {
  const exerciseMap = new Map<string, number>();

  for (const ex of EXERCISE_CATALOG) {
    const existing = await storage.getExerciseByName(ex.name);
    if (existing) {
      const updates: Record<string, any> = {};
      if (!existing.description && ex.description) {
        updates.description = ex.description;
      }
      if (!existing.instructions && ex.instructions) {
        updates.instructions = ex.instructions;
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
      description: ex.description || null,
      instructions: ex.instructions || null,
      videoUrl: null,
      notes: null,
      alternatives: ex.alternatives || null,
      // Catalog equipment tokens are authoritative for new rows; the
      // biomechanics backfill keeps a non-null value.
      requiredEquipment: ex.needs.filter(t => t !== "bodyweight"),
    });
    exerciseMap.set(ex.name, created.id);
  }

  return exerciseMap;
}

async function createCatalogProgram(
  storage: IStorage,
  exerciseMap: Map<string, number>,
  program: CatalogProgram,
) {
  const created = await storage.createProgram({
    name: program.name,
    description: program.description,
    daysPerWeek: program.daysPerWeek,
    totalWeeks: program.totalWeeks,
    type: program.type,
    pathway: program.pathway,
    // The catalog is the shared library; a new row is private by default.
    visibility: "library",
  });
  for (const phase of program.phases) {
    for (const workout of phase.workouts) {
      await createWorkoutDay(storage, exerciseMap, created.id, phase.startWeek, workout);
    }
  }
}

/**
 * Idempotent catalog sync for databases seeded before the catalog grew:
 * inserts any catalog exercise that doesn't exist yet (by name) and any
 * catalog program whose name isn't in the programs table. Never touches
 * rows that already exist, so coach edits and user-imported programs are
 * safe. Runs on every boot.
 */
async function ensureCatalog(storage: IStorage): Promise<void> {
  const existingExercises = await storage.getExercises();
  const known = new Set(existingExercises.map(e => e.name.toLowerCase()));
  const missingExercises = EXERCISE_CATALOG.filter(e => !known.has(e.name.toLowerCase()));
  const existingPrograms = await storage.getPrograms();
  const knownPrograms = new Set(existingPrograms.map(p => p.name.toLowerCase()));
  const missingPrograms = CATALOG_PROGRAMS.filter(p => !knownPrograms.has(p.name.toLowerCase()));
  if (missingExercises.length === 0 && missingPrograms.length === 0) return;

  const exerciseMap = await createExercises(storage);
  if (missingExercises.length) console.log(`[seed] added ${missingExercises.length} catalog exercise(s)`);
  for (const program of missingPrograms) {
    await createCatalogProgram(storage, exerciseMap, program);
    console.log(`[seed] added catalog program "${program.name}"`);
  }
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

export async function seedDatabase(storage: IStorage) {
  const existingPrograms = await storage.getPrograms();
  if (existingPrograms.length > 0) {
    // New catalog exercises / programs first so the backfills below stamp
    // their biomechanics + contraindications on the same boot.
    await ensureCatalog(storage);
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

  for (const program of CATALOG_PROGRAMS) {
    console.log(`Seeding ${program.name} program...`);
    await createCatalogProgram(storage, exerciseMap, program);
  }

  console.log("Seeding complete!");
}
