import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveExerciseId } from "../shared/exercise-swap";

test("the slot shows (and logs) its replacement while swapped, its own lift otherwise", () => {
  assert.equal(effectiveExerciseId({ id: 5, exerciseId: 10 }, { 5: 77 }), 77);
  assert.equal(effectiveExerciseId({ id: 5, exerciseId: 10 }, {}), 10);
  assert.equal(effectiveExerciseId({ id: 6, exerciseId: 10 }, { 5: 77 }), 10);
});
