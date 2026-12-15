import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveExerciseId, resolveLoggedExerciseId } from "../shared/exercise-swap";

const BACK_SQUAT = 10;
const AIR_SQUAT = 77;
const swaps = [{ programExerciseId: 5, originalExerciseId: BACK_SQUAT, replacementExerciseId: AIR_SQUAT }];

test("a set sent with the original lift of a swapped slot is the replacement", () => {
  // Before 2026-12-15 the logger and guided coach sent the original id and
  // it was stored as a back squat.
  assert.equal(resolveLoggedExerciseId(BACK_SQUAT, 5, swaps), AIR_SQUAT);
});

test("a set already sent as the replacement, another slot, or a freeform set is stored as sent", () => {
  assert.equal(resolveLoggedExerciseId(AIR_SQUAT, 5, swaps), AIR_SQUAT);
  assert.equal(resolveLoggedExerciseId(BACK_SQUAT, 6, swaps), BACK_SQUAT);
  assert.equal(resolveLoggedExerciseId(BACK_SQUAT, null, swaps), BACK_SQUAT);
  assert.equal(resolveLoggedExerciseId(42, 5, swaps), 42);
  assert.equal(resolveLoggedExerciseId(BACK_SQUAT, 5, []), BACK_SQUAT);
});

test("the slot shows its replacement while swapped, its own lift otherwise", () => {
  assert.equal(effectiveExerciseId({ id: 5, exerciseId: BACK_SQUAT }, { 5: AIR_SQUAT }), AIR_SQUAT);
  assert.equal(effectiveExerciseId({ id: 5, exerciseId: BACK_SQUAT }, {}), BACK_SQUAT);
});
