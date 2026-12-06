import { test } from "node:test";
import assert from "node:assert/strict";
import { nextProgramDay } from "../shared/program-day";

const program = { daysPerWeek: 3, totalWeeks: 4 };

test("nextProgramDay: next day within the week", () => {
  assert.deepEqual(nextProgramDay({ currentWeek: 1, currentDay: 1 }, program), { currentWeek: 1, currentDay: 2 });
});

test("nextProgramDay: after the last day of a week, day 1 of the next week", () => {
  assert.deepEqual(nextProgramDay({ currentWeek: 2, currentDay: 3 }, program), { currentWeek: 3, currentDay: 1 });
});

test("nextProgramDay: the final week repeats instead of running past the program", () => {
  assert.deepEqual(nextProgramDay({ currentWeek: 4, currentDay: 3 }, program), { currentWeek: 4, currentDay: 1 });
});

test("nextProgramDay: a missing position starts from week 1 day 1", () => {
  assert.deepEqual(nextProgramDay({ currentWeek: null, currentDay: null }, program), { currentWeek: 1, currentDay: 2 });
});
