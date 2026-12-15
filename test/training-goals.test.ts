import { test } from "node:test";
import assert from "node:assert/strict";
import { GOAL_PROFILES, TRAINING_GOAL_KEYS, goalOfProfile, normalizeGoal, planForGoals } from "../shared/training-goals";

test("every founder goal has a full, distinct profile", () => {
  assert.deepEqual([...TRAINING_GOAL_KEYS].sort(), [
    "athletic_performance", "endurance", "fat_loss", "general_fitness", "healthspan", "hypertrophy",
    "maximal_strength", "power", "recomp", "return_to_activity",
  ]);
  const fingerprints = new Set(TRAINING_GOAL_KEYS.map(k => JSON.stringify(GOAL_PROFILES[k].training)));
  assert.equal(fingerprints.size, TRAINING_GOAL_KEYS.length, "no goal is a relabel of another");
  for (const k of TRAINING_GOAL_KEYS) {
    const t = GOAL_PROFILES[k].training;
    for (const r of [t.frequency, t.mainReps, t.accessoryReps, t.intensityPct, t.rir, t.restSec, t.weeklySetsPerMuscle, t.conditioningShare]) {
      assert.ok(r[0] <= r[1], `${k}: range ${r} is ordered`);
    }
    assert.ok(GOAL_PROFILES[k].progressMetrics.length > 0);
  }
});

test("strength and hypertrophy differ on the levers that define them", () => {
  const s = GOAL_PROFILES.maximal_strength.training, h = GOAL_PROFILES.hypertrophy.training;
  assert.ok(s.mainReps[1] < h.mainReps[1]);
  assert.ok(s.intensityPct[1] > h.intensityPct[1]);
  assert.ok(s.restSec[0] > h.restSec[0]);
  assert.ok(s.weeklySetsPerMuscle[1] < h.weeklySetsPerMuscle[1]);
  assert.equal(GOAL_PROFILES.maximal_strength.progressMetrics[0], "e1rm");
});

test("legacy goal strings map to one canonical key — 'get stronger' is not hypertrophy", () => {
  const cases: Array<[string | null, string | null, string]> = [
    ["get_stronger", "hypertrophy", "maximal_strength"],
    ["strength", null, "maximal_strength"],
    ["gain_muscle", "hypertrophy", "hypertrophy"],
    ["muscle_gain", null, "hypertrophy"],
    ["lose_fat", "fatLoss", "fat_loss"],
    ["weight_loss", null, "fat_loss"],
    ["lose_weight", null, "fat_loss"],
    ["fat_loss", null, "fat_loss"],
    ["recomp", "recomp", "recomp"],
    ["athletic_performance", null, "athletic_performance"],
    ["Sports performance", null, "athletic_performance"],
    ["endurance", null, "endurance"],
    ["maintain", null, "general_fitness"],
    ["gain_muscle", "rehab", "return_to_activity"],
    [null, "postpartum", "return_to_activity"],
    [null, "healthspan", "healthspan"],
    [null, "wedding", "fat_loss"],
    [null, null, "general_fitness"],
    ["something unexpected", "hypertrophy", "hypertrophy"],
  ];
  for (const [g, p, want] of cases) assert.equal(normalizeGoal(g, p), want, `${g} / ${p}`);
});

test("primary goal owns the plan; an interfering secondary gets a maintenance dose with a stated trade-off", () => {
  const plan = planForGoals({ primary: "maximal_strength", secondary: "endurance", daysAvailable: 5 });
  assert.equal(plan.secondaryDose, "maintenance");
  assert.ok(plan.tradeoffs.some(t => /interference/.test(t)));
  assert.ok(plan.conditioningShare > 0.05 && plan.conditioningShare < 0.3);
});

test("compatible goals with spare days train concurrently; too few days falls back to maintenance", () => {
  const both = planForGoals({ primary: "hypertrophy", secondary: "athletic_performance", daysAvailable: 5 });
  assert.equal(both.secondaryDose, "concurrent");
  const tight = planForGoals({ primary: "hypertrophy", secondary: "athletic_performance", daysAvailable: 3 });
  assert.equal(tight.secondaryDose, "maintenance");
  assert.ok(tight.tradeoffs.length > 0);
});

test("opposite energy directions resolve toward the primary and say so", () => {
  const plan = planForGoals({ primary: "fat_loss", secondary: "hypertrophy", daysAvailable: 4 });
  assert.equal(plan.nutritionEnergy, "deficit");
  assert.ok(plan.tradeoffs.some(t => /opposite directions/.test(t)));
});

test("availability below the goal's minimum is respected and explained", () => {
  const plan = planForGoals({ primary: "hypertrophy", daysAvailable: 2 });
  assert.equal(plan.sessionsPerWeek, 2);
  assert.equal(plan.weeklySetsPerMuscle, GOAL_PROFILES.hypertrophy.training.weeklySetsPerMuscle[0]);
  assert.ok(plan.tradeoffs[0].includes("3+ sessions"));
});

test("a clinical pathway outranks a stored goal (a pathway change keeps the old goal)", () => {
  // Cold review 2026-12-15: trainingGoal "power" + pathway "postpartum" read
  // as power, so a goal-driven Quick Workout led with skater jumps.
  for (const pathway of ["rehab", "postpartum", "intrapartum"]) {
    assert.equal(goalOfProfile({ trainingGoal: "power", pathway }), "return_to_activity", pathway);
  }
  assert.equal(goalOfProfile({ trainingGoal: "power", pathway: "hypertrophy" }), "power");
  assert.equal(goalOfProfile({ trainingGoal: null, goalType: "strength", pathway: null }), "maximal_strength");
});
