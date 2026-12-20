/**
 * P3 (2026-12-20): every AI surface names the goal her plan is built around.
 *
 * On `main` the Recovery Coach's "Training goal" line was the pathway tag
 * with "Hypertrophy" as the default, so a strength athlete (pathway
 * hypertrophy) read "Hypertrophy", a fat-loss athlete read "FatLoss" and an
 * athlete with no pathway read "Hypertrophy". The coach report, Nutritionist,
 * workout chat and coach briefing read the calorie bucket ("gain_muscle").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GOAL_PROFILES, TRAINING_GOAL_KEYS, goalForAI, goalLabelOf, recoveryPrioritiesForAI } from "../shared/training-goals";
import { buildCoachSystemPrompt } from "../shared/recovery-modalities";

const strength = { trainingGoal: "maximal_strength", goalType: "gain_muscle", pathway: "hypertrophy" };

test("goalForAI names the canonical goal, not the pathway or the calorie bucket", () => {
  assert.equal(goalForAI(strength), "Maximal strength");
  assert.equal(goalForAI({ trainingGoal: "fat_loss", goalType: "lose_fat", pathway: "fatLoss" }), "Body-fat reduction");
  // Legacy row with no canonical key: derived like everywhere else.
  assert.equal(goalForAI({ trainingGoal: null, goalType: "lose_fat", pathway: null }), "Body-fat reduction");
  assert.equal(goalForAI(null), "not set");
  assert.equal(goalLabelOf(strength), "Maximal strength");
  assert.equal(goalLabelOf(undefined), "not set");
});

test("goalForAI says a clinical pathway set the goal, and that its limits come first", () => {
  for (const [pathway, name] of [["postpartum", "postpartum"], ["rehab", "rehab"], ["intrapartum", "prenatal"]] as const) {
    // The stored goal ("power") must not leak through: goalOfProfile reads return to activity.
    const line = goalForAI({ trainingGoal: "power", goalType: "gain_muscle", pathway, secondaryGoal: "endurance" });
    assert.match(line, /^Return to activity \(set by the /);
    assert.ok(line.includes(`${name} pathway`), line);
    assert.match(line, /limits come before any training goal/);
    assert.doesNotMatch(line, /power|endurance/i);
  }
});

test("goalForAI adds a real secondary goal and ignores a duplicate or invalid one", () => {
  assert.equal(goalForAI({ ...strength, secondaryGoal: "endurance" }), "Maximal strength; secondary: endurance");
  assert.equal(goalForAI({ ...strength, secondaryGoal: "maximal_strength" }), "Maximal strength");
  assert.equal(goalForAI({ ...strength, secondaryGoal: "bogus" }), "Maximal strength");
  assert.equal(goalForAI({ ...strength, secondaryGoal: "return_to_activity" }), "Maximal strength");
});

test("recovery priorities come from her goal profile, in plain words", () => {
  assert.equal(recoveryPrioritiesForAI(strength), "sleep, neural fatigue, joint load");
  assert.equal(recoveryPrioritiesForAI({ pathway: "rehab", trainingGoal: "power" }), "how pain responds to training, tissue load, sleep");
  assert.equal(recoveryPrioritiesForAI(null), null);
  // Every priority key has a plain-language label (no raw snake_case reaches a prompt).
  for (const k of TRAINING_GOAL_KEYS) {
    const line = recoveryPrioritiesForAI({ trainingGoal: k })!;
    assert.doesNotMatch(line, /_/, `${k}: ${line}`);
    assert.equal(line.split(", ").length, GOAL_PROFILES[k].recovery.priorities.length);
  }
});

test("the Recovery Coach prompt carries her goal and what recovery protects for it; unknown is 'not set', never Hypertrophy", () => {
  const base = { readiness: 70, hrvMs: 60, sleepHours: 7, sorenessLocation: null, sorenessScore: null, lastSession: null, toolIds: [], passiveOnly: false };
  const p = buildCoachSystemPrompt({ ...base, trainingGoal: goalForAI(strength), recoveryPriorities: recoveryPrioritiesForAI(strength) });
  assert.ok(p.includes("- Training goal: Maximal strength\n"), p);
  assert.ok(p.includes("- What recovery protects first for this goal: sleep, neural fatigue, joint load"), p);
  const unknown = buildCoachSystemPrompt(base);
  assert.ok(unknown.includes("- Training goal: not set"), unknown);
  assert.doesNotMatch(unknown, /Hypertrophy/);
  assert.doesNotMatch(unknown, /What recovery protects first/);
});
