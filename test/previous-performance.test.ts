import { test } from "node:test";
import assert from "node:assert/strict";
import { previousPerformance } from "../shared/previous-performance";

const set = (workoutLogId: number, weight: number, loadCapPct: number | null = null) => ({ workoutLogId, weight, reps: 10, rpe: 7, loadCapPct });

test("after a lighter day, the headline is that last session (70), not an earlier heavier set (100)", () => {
  // Newest first: a capped 70 lb session, then the normal 100 lb one before it.
  const p = previousPerformance([set(2, 70, 0.7), set(2, 70, 0.7), set(2, 70, 0.7), set(1, 100), set(1, 100), set(1, 100)])!;
  assert.equal(p.lastSession.weight, 70, "matches the suggestion card's Last Session");
  assert.equal(p.lastSessionCapPct, 0.7);
  assert.equal(p.heaviestRecent?.weight, 100, "the heavier set is still shown, labelled as earlier");
});

test("when the last session was the heaviest, there is one line", () => {
  const p = previousPerformance([set(2, 105), set(2, 100), set(1, 100)])!;
  assert.equal(p.lastSession.weight, 105);
  assert.equal(p.heaviestRecent, null);
  assert.equal(p.lastSessionCapPct, null);
});

test("no history → nothing to show", () => {
  assert.equal(previousPerformance([]), null);
});
