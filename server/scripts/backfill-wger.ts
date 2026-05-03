// Task #437 — One-shot wger catalog backfill.
//
// Two passes:
//   (1) Enrich   — for every exercise with NULL wger_exercise_id, find
//                  the best match and link it. Fill description /
//                  instructions / secondaryMovers only when empty.
//                  Cache the wger image in `gif_url`.
//   (2) Import   — walk the wger English catalog and insert any wger
//                  exercise not already linked as a new `exercises`
//                  row, so the library grows past the seed catalog.
//
// Idempotent — re-running skips already-linked rows. Throttled to a
// gentle pace against the public wger instance.
//
// Run with:  npx tsx server/scripts/backfill-wger.ts

import { db } from "../db";
import { exercises } from "@shared/schema";
import { isNull, eq } from "drizzle-orm";
import {
  searchExerciseInfo,
  bestMatch,
  listAllExerciseInfo,
  DEFAULT_MATCH_THRESHOLD,
  type ExerciseInfoEn,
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
  // Prefer the most specific/common piece.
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

async function enrichExisting(): Promise<{ linked: number; enriched: number; skipped: number }> {
  const rows = await db
    .select()
    .from(exercises)
    .where(isNull(exercises.wgerExerciseId));
  console.log(`[backfill] pass 1: scoring ${rows.length} unlinked exercises`);

  let linked = 0;
  let enriched = 0;
  let skipped = 0;

  for (const row of rows) {
    const matches = await searchExerciseInfo(row.name, {
      equipment: row.equipment,
      muscleGroup: row.muscleGroup,
    });
    const top = bestMatch(matches);
    if (!top) {
      skipped++;
      continue;
    }
    const cand = top.candidate;
    const patch: Record<string, unknown> = {};
    if (cand.imageUrl) patch.gifUrl = cand.imageUrl;
    if (!row.description && cand.description) {
      patch.description = cand.description;
      enriched++;
    }
    if (!row.instructions && cand.description) {
      patch.instructions = cand.description;
    }
    if ((!row.secondaryMovers || row.secondaryMovers.length === 0) && cand.secondaryMuscles.length > 0) {
      patch.secondaryMovers = cand.secondaryMuscles;
    }
    try {
      await db
        .update(exercises)
        .set({ ...patch, wgerExerciseId: cand.wgerId })
        .where(eq(exercises.id, row.id));
      linked++;
      console.log(`  ✓ ${row.name} → wger #${cand.wgerId} "${cand.name}" (score ${top.score.toFixed(2)})`);
    } catch (err) {
      // Likely a unique-violation collision: another existing row was
      // already linked to this wger id. Skip rather than fail.
      console.warn(`  ! collision linking ${row.name} → wger #${cand.wgerId}: ${err instanceof Error ? err.message : err}`);
      skipped++;
    }
    await new Promise((r) => setTimeout(r, SLEEP_MS));
  }

  console.log(`[backfill] pass 1 done: linked=${linked} enriched=${enriched} skipped=${skipped}`);
  return { linked, enriched, skipped };
}

async function importNew(): Promise<{ imported: number; alreadyLinked: number }> {
  const all = await listAllExerciseInfo();
  console.log(`[backfill] pass 2: walking ${all.length} wger exercises`);

  // Build a Set of already-linked wger ids in one query.
  const existing = await db
    .select({ wgerId: exercises.wgerExerciseId })
    .from(exercises);
  const linkedIds = new Set(
    existing.map((r) => r.wgerId).filter((x): x is number => x !== null),
  );

  let imported = 0;
  let alreadyLinked = 0;

  for (const cand of all) {
    if (linkedIds.has(cand.wgerId)) {
      alreadyLinked++;
      continue;
    }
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
      if (imported % 25 === 0) console.log(`  …imported ${imported} so far`);
    } catch (err) {
      console.warn(`  ! insert failed for wger #${cand.wgerId} "${cand.name}": ${err instanceof Error ? err.message : err}`);
    }
  }

  console.log(`[backfill] pass 2 done: imported=${imported} alreadyLinked=${alreadyLinked}`);
  return { imported, alreadyLinked };
}

async function main() {
  console.log(`[backfill] threshold = ${DEFAULT_MATCH_THRESHOLD}`);
  const totalBefore = (await db.select().from(exercises)).length;
  const p1 = await enrichExisting();
  const p2 = await importNew();
  const totalAfter = (await db.select().from(exercises)).length;
  console.log("\n[backfill] summary");
  console.log(`  exercises before: ${totalBefore}`);
  console.log(`  exercises after:  ${totalAfter}  (+${totalAfter - totalBefore})`);
  console.log(`  linked:           ${p1.linked}`);
  console.log(`  enriched copy:    ${p1.enriched}`);
  console.log(`  unlinked:         ${p1.skipped}`);
  console.log(`  imported new:     ${p2.imported}`);
  await (db as any).$client?.end?.();
  process.exit(0);
}

main().catch((err) => {
  console.error("[backfill] FAILED", err);
  process.exit(1);
});
