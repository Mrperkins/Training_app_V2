/** Impossible set values never reach history (launch audit 2026-12-25: -50 lb, 99,999 lb, 9,999 reps and RPE 99 all saved). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { needsWeight, setValueProblem } from "../shared/set-entry";

test("ordinary sets pass, blanks included", () => {
  assert.equal(setValueProblem({ weight: 185, reps: 6, rpe: 7.5 }), null);
  assert.equal(setValueProblem({ weight: 0, reps: 12, rpe: null }), null);
  assert.equal(setValueProblem({ weight: null, reps: null, rpe: null }), null);
  assert.equal(setValueProblem({ weight: 1500, reps: 200, rpe: 10 }), null);
});

test("the values the audit saved are all refused", () => {
  assert.match(setValueProblem({ weight: -50, reps: 6 })!, /weight/i);
  assert.match(setValueProblem({ weight: 99999, reps: 6 })!, /weight/i);
  assert.match(setValueProblem({ weight: 185, reps: 9999 })!, /reps/i);
  assert.match(setValueProblem({ weight: 185, reps: -3 })!, /reps/i);
  assert.match(setValueProblem({ weight: 185, reps: 0 })!, /reps/i);
  assert.match(setValueProblem({ weight: 185, reps: 6, rpe: 99 })!, /RPE/);
  assert.match(setValueProblem({ weight: NaN, reps: 6 })!, /weight/i);
});

test("the limit is named in her unit", () => {
  assert.match(setValueProblem({ weight: 5000 }, "kg")!, /680 kg/);
  assert.match(setValueProblem({ weight: 5000 }, "lb")!, /1,500 lb/);
});

test("a loaded lift needs a weight; bodyweight, band and cardio moves don't", () => {
  for (const e of ["barbell", "Dumbbells", "machine", "cable", "Smith Machine", "trap_bar"]) assert.equal(needsWeight(e), true, e);
  for (const e of ["bodyweight", "band", "cardio", "trx", null, ""]) assert.equal(needsWeight(e), false, String(e));
});
