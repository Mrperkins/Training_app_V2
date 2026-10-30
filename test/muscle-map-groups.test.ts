// Which muscle-map regions an exercise works, and session set totals.
import { test } from "node:test";
import assert from "node:assert/strict";
import { musclesForExercise, setsByMapGroup } from "../shared/muscle-map-groups.ts";

test("squat works quads fully, glutes and adductors as secondary", () => {
  const w = musclesForExercise("Back Squat", "quads", ["glutes", "adductors"]);
  assert.equal(w.QUADS, 1);
  assert.equal(w.GLUTES, 0.5);
  assert.equal(w.ADDUCTORS, 0.5);
});

test("leg extension isolates quads", () => {
  assert.deepEqual(musclesForExercise("Leg Extension", "quads", []), { QUADS: 1 });
});

test("shoulder heads follow the movement", () => {
  assert.equal(musclesForExercise("Dumbbell Lateral Raise", "shoulders").SHOULDERS_SIDE, 1);
  assert.equal(musclesForExercise("Face Pull", "shoulders").SHOULDERS_REAR, 1);
  assert.equal(musclesForExercise("Overhead Press", "shoulders").SHOULDERS_FRONT, 1);
});

test("pulldown is lats-first, row is lats and upper back", () => {
  const p = musclesForExercise("Lat Pulldown", "back");
  assert.equal(p.LATS, 1); assert.equal(p.BICEPS, 0.5);
  const r = musclesForExercise("Seated Cable Row", "back");
  assert.equal(r.LATS, 1); assert.equal(r.RHOMBOIDS, 1);
});

test("deadlift loads the posterior chain", () => {
  const w = musclesForExercise("Deadlift", "full_body");
  for (const g of ["GLUTES", "HAMSTRINGS", "BACK_LOWER"] as const) assert.equal(w[g], 1);
});

test("a secondary mover never downgrades a primary", () => {
  const w = musclesForExercise("Barbell Bench Press", "chest", ["pectoralis_major"]);
  assert.equal(w.CHEST, 1);
});

test("session totals add primary and fractional sets, largest first", () => {
  const out = setsByMapGroup([
    { name: "Back Squat", muscleGroup: "quads", sets: 4 },
    { name: "Romanian Deadlift", muscleGroup: "hamstrings", sets: 3 },
    { name: "Leg Curl", muscleGroup: "hamstrings", sets: 0 },
  ]);
  assert.deepEqual(out[0], { group: "QUADS", sets: 4 });
  const glutes = out.find((x) => x.group === "GLUTES");
  assert.equal(glutes?.sets, 3.5); // 4 × 0.5 from squats + 3 × 0.5 from RDLs
  assert.equal(out.find((x) => x.group === "HAMSTRINGS")?.sets, 3);
});
