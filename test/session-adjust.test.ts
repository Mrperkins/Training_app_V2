import { test } from "node:test";
import assert from "node:assert/strict";
import { adjustSession, synthesisLoadCap } from "../shared/session-adjust";

const session = (sets: number[], rpe = 8) => sets.map((s, i) => ({ id: i + 1, sets: s, rpe, orderIndex: i + 1 }));
const total = (rows: Array<{ sets: number | null }>) => rows.reduce((a, r) => a + (r.sets ?? 0), 0);

test("reduce on a typical 3-set session keeps every main-lift set and trims accessories (≤15%)", () => {
  const { rows, summary } = adjustSession(session([3, 3, 3, 3, 3, 3, 3]), "reduce", "Caution");
  assert.equal(rows[0].sets, 3);
  assert.equal(rows[1].sets, 3);
  assert.equal(total(rows), 18); // 21 − round(21 × .15)
  assert.ok(rows.every(r => r.sets! >= 2), "no accessory loses more than one set");
  assert.ok(rows.every(r => r.rpe === 7), "intensity: RPE −1 everywhere");
  assert.equal(summary?.loadPct, 85);
  assert.match(summary!.headline, /3 accessory sets trimmed \(21 → 18\)/);
});

test("reduce on a low-volume session changes intensity only", () => {
  const { rows, summary } = adjustSession(session([2, 2, 2]), "reduce");
  assert.deepEqual(rows.map(r => r.sets), [2, 2, 2]);
  assert.equal(summary?.setsAfter, 3 * 2);
  assert.match(summary!.headline, /every set kept/);
});

test("reduce on a high-volume session never cuts more than ~15% and never touches main lifts", () => {
  const { rows } = adjustSession(session([5, 5, 4, 4, 4, 4, 3, 3]), "reduce");
  assert.equal(rows[0].sets, 5);
  assert.equal(rows[1].sets, 5);
  assert.ok(32 - total(rows) <= Math.round(32 * 0.15));
});

test("deload cuts about a third, accessories first, nothing below one set", () => {
  const { rows, summary } = adjustSession(session([4, 4, 3, 3, 3, 3]), "deload");
  assert.equal(summary?.setsBefore, 20);
  assert.equal(total(rows), 20 - Math.round(20 * 0.34));
  assert.ok(rows.every(r => r.sets! >= 1));
  assert.ok(rows[0].sets! >= 2 && rows[1].sets! >= 2, "main lifts keep at least two working sets");
  assert.ok(rows.every(r => r.rpe === 6));
  assert.equal(synthesisLoadCap("deload"), 0.7);
});

test("full / rest / unknown directives leave the prescription untouched (no residue from a prior adjusted day)", () => {
  const base = session([3, 3, 3]);
  for (const d of ["full", "rest", null, undefined] as const) {
    const { rows, summary } = adjustSession(base, d);
    assert.deepEqual(rows.map(r => [r.sets, r.rpe]), base.map(r => [r.sets, r.rpe]));
    assert.equal(summary, null);
  }
  // Re-adjusting is always from the base programme, so adjusting twice doesn't compound.
  const once = adjustSession(base, "deload").rows;
  assert.deepEqual(adjustSession(base, "deload").rows.map(r => r.sets), once.map(r => r.sets));
  assert.equal(synthesisLoadCap("full"), 1);
});

test("rows without RPE stay without RPE; adjustment records from/to for the UI", () => {
  const { rows } = adjustSession([{ id: 1, sets: 3 }, { id: 2, sets: 3 }, { id: 3, sets: 3 }, { id: 4, sets: 3 }], "reduce");
  assert.equal(rows[0].rpe, null);
  assert.deepEqual(rows[3].adjustment && { from: rows[3].adjustment.setsFrom, to: rows[3].adjustment.setsTo, role: rows[3].adjustment.role }, { from: 3, to: 2, role: "accessory" });
});

test("roles come from the movement pattern: compounds in the opening block are main lifts, isolation work is accessory", async () => {
  const { roleForExercise } = await import("../shared/session-adjust");
  assert.equal(roleForExercise({ name: "Barbell Back Squat", muscleGroup: "quads" }, 0), "main");
  assert.equal(roleForExercise({ name: "Romanian Deadlift", muscleGroup: "hamstrings" }, 1), "main");
  assert.equal(roleForExercise({ name: "Lateral Raise", muscleGroup: "shoulders" }, 0), "accessory");
  assert.equal(roleForExercise({ name: "Bench Press", muscleGroup: "chest" }, 5), "accessory");
  assert.equal(roleForExercise(null, 1), "main");
});

test("an isolation-first session keeps its compound later and trims the isolation work instead", () => {
  const rows = [
    { id: 1, sets: 3, orderIndex: 1, role: "accessory" as const },
    { id: 2, sets: 3, orderIndex: 2, role: "main" as const },
    { id: 3, sets: 3, orderIndex: 3, role: "accessory" as const },
  ];
  const { rows: out } = adjustSession(rows, "deload");
  assert.ok(out.find(r => r.id === 2)!.sets! >= 2);
  assert.equal(out.reduce((a, r) => a + r.sets!, 0), 9 - Math.round(9 * 0.34));
});
