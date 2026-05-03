// Task #437 — Calibration dry-run for the wger matcher.
//
// Runs every existing exercise through searchExerciseInfo and prints:
//   1. A CSV of (existing → top match) so you can audit by eye.
//   2. A score histogram so you can pick a confidence threshold.
//
// Run with:  npx tsx server/scripts/wger-match-report.ts
//
// No DB writes. Safe to run any time.

import { db } from "../db";
import { exercises } from "@shared/schema";
import { isNull } from "drizzle-orm";
import { searchExerciseInfo } from "../wger";

async function main() {
  const rows = await db
    .select()
    .from(exercises)
    .where(isNull(exercises.wgerExerciseId));
  console.error(`[wger-match-report] scoring ${rows.length} unlinked exercises`);

  const buckets = new Array(10).fill(0); // 0..0.1, 0.1..0.2, ...

  console.log(
    "existing_id,existing_name,equipment,muscle,top_match_id,top_match_name,score,name_score,equipment_match,muscle_match,runner_up,runner_up_score",
  );

  for (const row of rows) {
    const matches = await searchExerciseInfo(row.name, {
      equipment: row.equipment,
      muscleGroup: row.muscleGroup,
    });
    const top = matches[0];
    const second = matches[1];
    const score = top?.score ?? 0;
    buckets[Math.min(9, Math.floor(score * 10))]++;
    const csv = [
      row.id,
      JSON.stringify(row.name),
      JSON.stringify(row.equipment),
      JSON.stringify(row.muscleGroup),
      top?.candidate.wgerId ?? "",
      JSON.stringify(top?.candidate.name ?? ""),
      score.toFixed(3),
      (top?.nameScore ?? 0).toFixed(3),
      top?.equipmentMatch ? 1 : 0,
      top?.muscleMatch ? 1 : 0,
      JSON.stringify(second?.candidate.name ?? ""),
      (second?.score ?? 0).toFixed(3),
    ].join(",");
    console.log(csv);
    // Throttle ~2 req/sec equivalent — but loadCatalog() caches the
    // full catalog after the first call so subsequent rows are O(n)
    // CPU only, no network. Sleep is mostly defensive.
    await new Promise((r) => setTimeout(r, 25));
  }

  console.error("\n[wger-match-report] score histogram:");
  for (let i = 0; i < 10; i++) {
    const lo = (i / 10).toFixed(1);
    const hi = ((i + 1) / 10).toFixed(1);
    console.error(`  ${lo}-${hi}: ${"#".repeat(buckets[i])} (${buckets[i]})`);
  }

  await (db as any).$client?.end?.();
  process.exit(0);
}

main().catch((err) => {
  console.error("[wger-match-report] FAILED", err);
  process.exit(1);
});
