// Task #437 — Library version of the wger backfill, importable from
// the admin HTTP endpoint. The CLI script (`backfill-wger.ts`) wraps
// this in a process.exit; this version returns a JSON-friendly summary
// so the endpoint can render it back to the caller.

import { db } from "../db";
import { exercises } from "@shared/schema";
import { isNull, eq } from "drizzle-orm";
import {
  searchExerciseInfo,
  bestMatch,
  listAllExerciseInfo,
} from "../wger";

const SLEEP_MS = 50;

function muscleGroupFromWger(primary: string[], category: string | null): string {
  const tokens = [...primary, category ?? ""].join(" ").toLowerCase();
  if (/pectoralis|chest/.test(tokens)) return "chest";
  if (/latissimus|trapezius|rhomboid|back/.test(tokens)) return "back";
  if (/deltoid|shoulder/.test(tokens)) return "shoulders";
  if (/biceps brachii|biceps/.test(tokens)) return "biceps";
  if (/triceps/.test(tokens)) return "triceps";
  if (/quadriceps/.test(tokens)) return "quads";
  if (/hamstring|biceps femoris/.test(tokens)) return "hamstrings";
  if (/gluteus|glutes/.test(tokens)) return "glutes";
  if (/gastrocnemius|soleus|calves|calf/.test(tokens)) return "calves";
  if (/abs|rectus|obliquus|core/.test(tokens)) return "core";
  if (/brachioradialis|forearm/.test(tokens)) return "forearms";
  return category?.toLowerCase() ?? "other";
}

function equipmentFromWger(equipment: string[]): string {
  if (equipment.length === 0) return "bodyweight";
  const e = equipment.map((s) => s.toLowerCase());
  if (e.some((s) => s.includes("barbell"))) return "barbell";
  if (e.some((s) => s.includes("dumbbell"))) return "dumbbells";
  if (e.some((s) => s.includes("kettlebell"))) return "kettlebell";
  if (e.some((s) => s.includes("cable") || s.includes("pulley"))) return "cable";
  if (e.some((s) => s.includes("machine"))) return "machine";
  if (e.some((s) => s.includes("band"))) return "bands";
  if (e.some((s) => s.includes("bench"))) return "bench";
  return e[0];
}

export type BackfillSummary = {
  exercisesBefore: number;
  exercisesAfter: number;
  linked: number;
  enriched: number;
  unlinked: number;
  imported: number;
  alreadyLinked: number;
};

export default async function runBackfill(): Promise<BackfillSummary> {
  const before = (await db.select().from(exercises)).length;

  // Pass 1 — enrich existing rows.
  const rows = await db.select().from(exercises).where(isNull(exercises.wgerExerciseId));
  let linked = 0, enriched = 0, unlinked = 0;
  for (const row of rows) {
    const matches = await searchExerciseInfo(row.name, {
      equipment: row.equipment,
      muscleGroup: row.muscleGroup,
    });
    const top = bestMatch(matches);
    if (!top) { unlinked++; continue; }
    const cand = top.candidate;
    const patch: Record<string, unknown> = {};
    if (cand.imageUrl) patch.gifUrl = cand.imageUrl;
    if (!row.description && cand.description) { patch.description = cand.description; enriched++; }
    if (!row.instructions && cand.description) patch.instructions = cand.description;
    if ((!row.secondaryMovers || row.secondaryMovers.length === 0) && cand.secondaryMuscles.length > 0) {
      patch.secondaryMovers = cand.secondaryMuscles;
    }
    try {
      await db.update(exercises).set({ ...patch, wgerExerciseId: cand.wgerId }).where(eq(exercises.id, row.id));
      linked++;
    } catch {
      unlinked++;
    }
    await new Promise((r) => setTimeout(r, SLEEP_MS));
  }

  // Pass 2 — import wger exercises not yet linked.
  const all = await listAllExerciseInfo();
  const existing = await db.select({ wgerId: exercises.wgerExerciseId }).from(exercises);
  const linkedIds = new Set(existing.map((r) => r.wgerId).filter((x): x is number => x !== null));
  let imported = 0, alreadyLinked = 0;
  for (const cand of all) {
    if (linkedIds.has(cand.wgerId)) { alreadyLinked++; continue; }
    try {
      await db.insert(exercises).values({
        name: cand.name,
        muscleGroup: muscleGroupFromWger(cand.primaryMuscles, cand.category),
        equipment: equipmentFromWger(cand.equipment),
        description: cand.description || null,
        instructions: cand.description || null,
        gifUrl: cand.imageUrl,
        secondaryMovers: cand.secondaryMuscles.length ? cand.secondaryMuscles : null,
        wgerExerciseId: cand.wgerId,
      });
      imported++;
    } catch {
      // Likely a unique violation (concurrent run) — skip.
    }
  }

  const after = (await db.select().from(exercises)).length;
  return {
    exercisesBefore: before,
    exercisesAfter: after,
    linked,
    enriched,
    unlinked,
    imported,
    alreadyLinked,
  };
}
