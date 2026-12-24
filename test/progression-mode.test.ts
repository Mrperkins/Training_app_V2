/**
 * A coach's progression mode is for one athlete (Session A, 2026-12-24).
 * On `main` `4a28a62` the coach PATCH and "Tag main lifts with APRE-10"
 * rewrote `program_exercises.progression_mode`, which every athlete on a
 * library template shares (Session B's open P3 of 2026-12-23).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { effectiveSlot, effectiveSlots, storedMode, PROGRESSION_MODES } from "../shared/progression-mode";
import { athleteProgressionModes } from "../shared/schema";

const slot = { id: 7, exerciseId: 1, progressionMode: null as string | null, vbtMvtMps: null as number | null, vbtTargetVelocityMps: null as number | null, sets: 4 };

test("with no row of hers, she trains the slot as the program wrote it", () => {
  assert.deepEqual(effectiveSlot(slot, undefined), slot);
  assert.deepEqual(effectiveSlot({ ...slot, progressionMode: "apre-6" }, null).progressionMode, "apre-6");
});

test("her coach's row wins over the slot, for her", () => {
  const row = { programExerciseId: 7, mode: "apre-10", vbtMvtMps: null, vbtTargetVelocityMps: null };
  const mine = effectiveSlot(slot, row);
  assert.equal(mine.progressionMode, "apre-10");
  assert.equal(mine.sets, 4, "everything else is the slot's");
  assert.equal(slot.progressionMode, null, "the slot object is not mutated");
});

test("a row with no mode puts her on RPE even when the program says APRE", () => {
  const row = { programExerciseId: 7, mode: null, vbtMvtMps: null, vbtTargetVelocityMps: null };
  assert.equal(effectiveSlot({ ...slot, progressionMode: "apre-3" }, row).progressionMode, null);
  assert.equal(effectiveSlot({ ...slot, progressionMode: "vbt", vbtMvtMps: 0.2 }, { ...row, mode: "rpe" }).vbtMvtMps, null,
    "VBT numbers go with the VBT mode");
});

test("VBT numbers come from her row only when her row is VBT", () => {
  const row = { programExerciseId: 7, mode: "vbt", vbtMvtMps: 0.17, vbtTargetVelocityMps: 0.6 };
  const mine = effectiveSlot(slot, row);
  assert.equal(mine.progressionMode, "vbt");
  assert.equal(mine.vbtMvtMps, 0.17);
  assert.equal(mine.vbtTargetVelocityMps, 0.6);
  assert.equal(effectiveSlot(slot, { ...row, mode: "apre-6" }).vbtMvtMps, null);
});

test("a row for another slot is ignored", () => {
  const row = { programExerciseId: 8, mode: "apre-10", vbtMvtMps: null, vbtTargetVelocityMps: null };
  assert.equal(effectiveSlot(slot, row).progressionMode, null);
});

test("effectiveSlots matches rows to slots by id", () => {
  const slots = [slot, { ...slot, id: 8 }, { ...slot, id: 9, progressionMode: "apre-6" }];
  const out = effectiveSlots(slots, [{ programExerciseId: 8, mode: "apre-10", vbtMvtMps: null, vbtTargetVelocityMps: null }]);
  assert.deepEqual(out.map(s => s.progressionMode), [null, "apre-10", "apre-6"]);
  assert.equal(effectiveSlots(slots, []), slots);
});

test("rpe is stored as no mode", () => {
  assert.equal(storedMode("rpe"), null);
  assert.equal(storedMode(null), null);
  assert.equal(storedMode("apre-6"), "apre-6");
  assert.deepEqual([...PROGRESSION_MODES], ["rpe", "apre-3", "apre-6", "apre-10", "vbt"]);
});

test("the override table is keyed by athlete and slot, and its migration is additive", () => {
  const cfg = (athleteProgressionModes as any)[Symbol.for("drizzle:Name")];
  assert.equal(cfg, "athlete_progression_modes");
  const sql = fs.readFileSync(path.join(import.meta.dirname, "..", "migrations", "0019_athlete_progression_modes.sql"), "utf8");
  assert.match(sql, /CREATE TABLE "athlete_progression_modes"/);
  assert.match(sql, /UNIQUE\("user_id","program_exercise_id"\)/);
  const statements = sql.split("\n").filter(l => !l.trim().startsWith("--")).join("\n");
  assert.doesNotMatch(statements, /\b(DROP|DELETE|TRUNCATE|ALTER TABLE "program_exercises")\b/i);
});

test("no route writes a coach's mode onto a program slot", () => {
  const routes = fs.readFileSync(path.join(import.meta.dirname, "..", "server", "routes.ts"), "utf8");
  assert.doesNotMatch(routes, /setProgramExerciseProgressionMode/);
  const patch = routes.slice(routes.indexOf('app.patch("/api/coach/program-exercises/:id/progression-mode"'));
  assert.match(patch.slice(0, 3000), /setAthleteProgressionMode\(clientUserId/);
});
