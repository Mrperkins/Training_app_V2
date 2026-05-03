// Task #437 — Calibration dry-run for the wger matcher.
//
// Runs every existing exercise through searchExerciseInfo and writes
// a persisted CSV report + score histogram to disk. Use the report
// to pick a confidence threshold before running backfill-wger.ts.
//
// Run with:  npx tsx server/scripts/wger-match-report.ts
// Output:    tmp/wger-match-report-<timestamp>.csv
//            tmp/wger-match-report-<timestamp>.json   (histogram + meta)
//
// No DB writes. Safe to run any time.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { db } from "../db";
import { exercises } from "@shared/schema";
import { isNull } from "drizzle-orm";
import { searchExerciseInfo } from "../wger";

const OUT_DIR = "tmp";
const TS = new Date().toISOString().replace(/[:.]/g, "-");
const CSV_PATH = join(OUT_DIR, `wger-match-report-${TS}.csv`);
const META_PATH = join(OUT_DIR, `wger-match-report-${TS}.json`);

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });

  const rows = await db
    .select()
    .from(exercises)
    .where(isNull(exercises.wgerExerciseId));
  console.error(`[wger-match-report] scoring ${rows.length} unlinked exercises → ${CSV_PATH}`);

  const buckets = new Array(10).fill(0); // 0..0.1, 0.1..0.2, ...
  const csvLines: string[] = [
    "existing_id,existing_name,equipment,muscle,top_match_id,top_match_name,score,name_score,equipment_match,muscle_match,runner_up,runner_up_score",
  ];

  for (const row of rows) {
    const matches = await searchExerciseInfo(row.name, {
      equipment: row.equipment,
      muscleGroup: row.muscleGroup,
    });
    const top = matches[0];
    const second = matches[1];
    const score = top?.score ?? 0;
    buckets[Math.min(9, Math.floor(score * 10))]++;
    csvLines.push(
      [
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
      ].join(","),
    );
    // Defensive throttle. loadCatalog() caches the catalog after the
    // first call so subsequent rows are CPU-only, no network.
    await new Promise((r) => setTimeout(r, 25));
  }

  writeFileSync(CSV_PATH, csvLines.join("\n") + "\n", "utf8");

  const histogram: Record<string, number> = {};
  for (let i = 0; i < 10; i++) {
    const key = `${(i / 10).toFixed(1)}-${((i + 1) / 10).toFixed(1)}`;
    histogram[key] = buckets[i];
  }
  writeFileSync(
    META_PATH,
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      unlinkedRowCount: rows.length,
      histogram,
      csvPath: CSV_PATH,
    }, null, 2),
    "utf8",
  );

  console.error("\n[wger-match-report] score histogram:");
  for (const [range, n] of Object.entries(histogram)) {
    console.error(`  ${range}: ${"#".repeat(n)} (${n})`);
  }
  console.error(`\n[wger-match-report] csv:  ${CSV_PATH}`);
  console.error(`[wger-match-report] meta: ${META_PATH}`);

  process.exit(0);
}

main().catch((err) => {
  console.error("[wger-match-report] FAILED", err);
  process.exit(1);
});
