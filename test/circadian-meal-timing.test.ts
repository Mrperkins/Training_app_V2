// Pure-logic tests for the circadian shift meal-retime (interconnection #8).
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeShiftMealPlan } from "../shared/circadian.ts";

test("retimes the SAME daily totals across the shift window", () => {
  const plan = computeShiftMealPlan({
    shiftStart: "2026-06-06T22:00:00Z",
    shiftEnd: "2026-06-07T06:00:00Z",
    calories: 2800, proteinG: 180, carbsG: 320, fatG: 80,
  })!;
  assert.ok(plan, "plan generated on shift");
  assert.ok(plan.slots.length >= 3, "multiple meal slots");
  // Totals preserved (within rounding) — retiming changes WHEN, not HOW MUCH.
  assert.ok(Math.abs(plan.totals.kcal - 2800) <= plan.slots.length, `kcal ${plan.totals.kcal}`);
  assert.ok(Math.abs(plan.totals.proteinG - 180) <= plan.slots.length);
});

test("slots are ordered in time and carry cues", () => {
  const plan = computeShiftMealPlan({
    shiftStart: "2026-06-06T22:00:00Z",
    shiftEnd: "2026-06-07T06:00:00Z",
    calories: 2400, proteinG: 160, carbsG: 260, fatG: 70,
  })!;
  const times = plan.slots.map((s) => new Date(s.timeIso).getTime());
  const sorted = [...times].sort((a, b) => a - b);
  assert.deepEqual(times, sorted, "slots in chronological order");
  for (const s of plan.slots) assert.ok(s.cue && s.label, "slot has cue + label");
});

test("returns null when inputs are invalid (no calories / bad window)", () => {
  assert.equal(computeShiftMealPlan({ shiftStart: "2026-06-06T22:00:00Z", shiftEnd: "2026-06-07T06:00:00Z", calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }), null);
  assert.equal(computeShiftMealPlan({ shiftStart: "2026-06-07T06:00:00Z", shiftEnd: "2026-06-06T22:00:00Z", calories: 2000, proteinG: 150, carbsG: 200, fatG: 60 }), null);
});
