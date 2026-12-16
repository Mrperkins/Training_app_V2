import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveExerciseId } from "../shared/exercise-swap";

test("the slot shows (and logs) its replacement while swapped, its own lift otherwise", () => {
  assert.equal(effectiveExerciseId({ id: 5, exerciseId: 10 }, { 5: 77 }), 77);
  assert.equal(effectiveExerciseId({ id: 5, exerciseId: 10 }, {}), 10);
  assert.equal(effectiveExerciseId({ id: 6, exerciseId: 10 }, { 5: 77 }), 10);
});

import { targetAppliesTo } from "../shared/exercise-swap";

test("a coach target follows the lift it was computed for, not the slot", () => {
  const slot = { exerciseId: 10 }; // back squat slot
  // Back squat target, slot not swapped: applies.
  assert.equal(targetAppliesTo({ exerciseId: 10 }, slot, 10), true);
  // Back squat target, slot swapped to goblet squat (77): not her goblet squat's load.
  assert.equal(targetAppliesTo({ exerciseId: 10 }, slot, 77), false);
  // Legacy target without an exercise is the slot's own lift.
  assert.equal(targetAppliesTo({ exerciseId: null }, slot, 10), true);
  assert.equal(targetAppliesTo({}, slot, 77), false);
  // A pain-rule acknowledgement (exerciseId 0) is never a load target.
  assert.equal(targetAppliesTo({ exerciseId: 0 }, slot, 10), false);
  assert.equal(targetAppliesTo(undefined, slot, 10), false);
});
