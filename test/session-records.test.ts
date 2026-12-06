import { test } from "node:test";
import assert from "node:assert/strict";
import { priorBests, sessionMark } from "../shared/session-records";

const set = (exerciseId: number, weight: number, reps: number, completed = true) => ({ exerciseId, weight, reps, completed });

test("a first-ever log of an exercise is 'first', not a PR", () => {
  const { allTime } = priorBests([]);
  assert.equal(sessionMark(100, 3, allTime.get(1)), "first");
});

test("a heavier completed set than every prior completed set is a PR; equal or lighter is not", () => {
  const { allTime } = priorBests([[set(1, 100, 8)], [set(1, 95, 10)]]);
  assert.equal(sessionMark(105, 1, allTime.get(1)), "pr");
  assert.equal(sessionMark(100, 3, allTime.get(1)), null);
  assert.equal(sessionMark(90, 3, allTime.get(1)), null);
});

test("sets never completed are not prior performance", () => {
  // Last time she typed 200 but never ticked it off; her real best is 100.
  const { allTime, lastSession } = priorBests([[set(1, 200, 5, false), set(1, 100, 8)]]);
  assert.deepEqual(allTime.get(1), { weight: 100, reps: 8 });
  assert.deepEqual(lastSession.get(1), { weight: 100, reps: 8 });
  assert.equal(sessionMark(150, 1, allTime.get(1)), "pr", "150 beats the 100 she lifted, not the 200 she didn't");
  // An exercise with only uncompleted prior sets has never been logged.
  const onlyTyped = priorBests([[set(2, 80, 8, false)]]);
  assert.equal(onlyTyped.allTime.get(2), undefined);
  assert.equal(sessionMark(60, 2, onlyTyped.allTime.get(2)), "first");
});

test("last session = newest prior session with a completed set of that exercise", () => {
  const { lastSession, allTime } = priorBests([
    [set(1, 70, 10)],            // newest: a light day
    [set(1, 120, 3), set(2, 50, 12)],
  ]);
  assert.deepEqual(lastSession.get(1), { weight: 70, reps: 10 });
  assert.deepEqual(lastSession.get(2), { weight: 50, reps: 12 });
  assert.deepEqual(allTime.get(1), { weight: 120, reps: 10 });
});

test("an exercise skipped today gets no mark; bodyweight work can be a first log but never a weight PR", () => {
  assert.equal(sessionMark(0, 0, undefined), null);
  assert.equal(sessionMark(0, 3, undefined), "first");
  const { allTime } = priorBests([[set(3, 0, 12)]]);
  assert.equal(sessionMark(0, 3, allTime.get(3)), null);
});
