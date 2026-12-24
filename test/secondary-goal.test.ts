/**
 * Secondary goal (P3, Session A 2026-12-24). Stored since 2026-12-01 and read
 * by the AI builder, AI coaches and coaching memory; nothing set it, and a
 * main-goal change could leave both goals the same.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PICKABLE_TRAINING_GOALS, secondaryGoalOf, secondaryGoalOptions, secondaryGoalSummary, secondaryGoalWrite } from "../shared/training-goals";

test("she can add any pickable goal except her main goal", () => {
  const opts = secondaryGoalOptions("maximal_strength");
  assert.equal(opts.length, PICKABLE_TRAINING_GOALS.length - 1);
  assert.ok(!opts.includes("maximal_strength"));
  assert.ok(!(opts as string[]).includes("return_to_activity"));
  assert.ok(opts.includes("endurance"));
});

test("the secondary goal in force", () => {
  assert.equal(secondaryGoalOf({ trainingGoal: "maximal_strength", secondaryGoal: "endurance" }), "endurance");
  assert.equal(secondaryGoalOf({ trainingGoal: "maximal_strength", secondaryGoal: null }), null);
  assert.equal(secondaryGoalOf({ trainingGoal: "endurance", secondaryGoal: "endurance" }), null, "never her main goal");
  assert.equal(secondaryGoalOf({ trainingGoal: "maximal_strength", secondaryGoal: "endurance", pathway: "postpartum" }), null, "clinical pathway limits come first");
  assert.equal(secondaryGoalOf({ trainingGoal: "maximal_strength", secondaryGoal: "nonsense" }), null);
  assert.equal(secondaryGoalOf({ trainingGoal: "return_to_activity", secondaryGoal: "hypertrophy" }), null, "nothing added on top of return to activity");
  assert.equal(secondaryGoalOf(null), null);
});

test("a profile write never leaves the secondary equal to the main goal", () => {
  const stored = { trainingGoal: "maximal_strength", secondaryGoal: "endurance" };
  assert.equal(secondaryGoalWrite(stored, {}), undefined, "nothing sent, nothing moved");
  assert.equal(secondaryGoalWrite(stored, { secondaryGoal: "hypertrophy" }), "hypertrophy");
  assert.equal(secondaryGoalWrite(stored, { secondaryGoal: null }), null);
  assert.equal(secondaryGoalWrite(stored, { secondaryGoal: "maximal_strength" }), null, "sent equal to the main goal");
  // On main the stored secondary survived her main goal moving onto it.
  assert.equal(secondaryGoalWrite(stored, { trainingGoal: "endurance" }), null);
  assert.equal(secondaryGoalWrite(stored, { trainingGoal: "hypertrophy" }), undefined);
  assert.equal(secondaryGoalWrite(stored, { trainingGoal: "hypertrophy", secondaryGoal: "hypertrophy" }), null);
  assert.equal(secondaryGoalWrite(stored, { secondaryGoal: "return_to_activity" }), null, "a pathway sets that, not a secondary goal");
});

test("Profile says what the plan does with it", () => {
  assert.match(secondaryGoalSummary("maximal_strength", "endurance", 4), /^Kept at a maintenance dose; maximal strength leads \(endurance work can blunt it\)\.$/);
  const concurrent = secondaryGoalSummary("hypertrophy", "athletic_performance", 6);
  assert.match(concurrent, /^Trained alongside hypertrophy/);
});

// Session B (2026-12-24): the AI prompt line agrees with secondaryGoalOf.
// On 550da48 goalForAI still named a secondary goal on top of return to
// activity ("Return to activity; secondary: hypertrophy") while Profile and
// coaching memory read none.
test("AI prompts name the same secondary goal as Profile and coaching memory", async () => {
  const { goalForAI } = await import("../shared/training-goals");
  assert.equal(goalForAI({ trainingGoal: "maximal_strength", secondaryGoal: "endurance" }), "Maximal strength; secondary: endurance");
  assert.equal(goalForAI({ trainingGoal: "return_to_activity", secondaryGoal: "hypertrophy" }), "Return to activity", "nothing added on top of return to activity");
  assert.equal(goalForAI({ trainingGoal: "endurance", secondaryGoal: "endurance" }), "Endurance");
  assert.match(goalForAI({ trainingGoal: "maximal_strength", secondaryGoal: "endurance", pathway: "postpartum" }), /^Return to activity \(set by the postpartum pathway/);
  for (const p of [
    { trainingGoal: "maximal_strength", secondaryGoal: "endurance" },
    { trainingGoal: "return_to_activity", secondaryGoal: "hypertrophy" },
    { trainingGoal: null, goalType: "gain_muscle", secondaryGoal: "hypertrophy" },
    { trainingGoal: "fat_loss", secondaryGoal: "nonsense" },
  ]) {
    const sec = secondaryGoalOf(p);
    assert.equal(goalForAI(p).includes("secondary:"), sec !== null, JSON.stringify(p));
  }
});
