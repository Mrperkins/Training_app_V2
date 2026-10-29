import test from "node:test";
import assert from "node:assert/strict";
import { getCoachPlanRestriction } from "../shared/coach-plan-status";

test("persisted guard overrides an otherwise normal daily summary", () => {
  assert.match(getCoachPlanRestriction({activeSubProgramKey:"_guard.redsLow", activeSubProgramLabel:"RED-S / Plateau Guard"})!, /Training restriction active: RED-S/);
});
test("a safety-tagged block is surfaced even without a reserved key", () => {
  assert.match(getCoachPlanRestriction({activeSubProgramKey:"rehab.block", activeSubProgramTags:["safety"]})!, /restriction active/);
});
test("only a future persisted rest restriction is active", () => {
  const now = Date.parse("2026-10-20T12:00:00Z");
  assert.match(getCoachPlanRestriction({forcedRestUntil:"2026-10-21T12:00:00Z"},now)!, /Rest restriction active/);
  assert.equal(getCoachPlanRestriction({forcedRestUntil:"2026-10-19T12:00:00Z"},now),null);
});
test("ordinary blocks, absent state and invalid dates do not invent a restriction", () => {
  assert.equal(getCoachPlanRestriction({activeSubProgramKey:"base",activeSubProgramTags:["strength"]}),null);
  assert.equal(getCoachPlanRestriction(null),null);
  assert.equal(getCoachPlanRestriction({forcedRestUntil:"invalid"}),null);
});
