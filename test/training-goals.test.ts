import { test } from "node:test";
import assert from "node:assert/strict";
import { GOAL_PROFILES, PICKABLE_TRAINING_GOALS, TRAINING_GOAL_KEYS, goalOfProfile, isClinicalPathway, normalizeGoal, planForGoals, resolveGoalWrite } from "../shared/training-goals";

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

// ── P3: a goal write follows the latest change (2026-12-18) ──────────────
const STRONG = { trainingGoal: "maximal_strength", goalType: "gain_muscle", pathway: "hypertrophy" };

test("re-sending the same coarse goalType keeps a goal it can stand for (Profile macro recalculation)", () => {
  // On main this re-derived hypertrophy from gain_muscle.
  assert.equal(resolveGoalWrite(STRONG, { goalType: "gain_muscle", pathway: "hypertrophy" }), undefined);
  assert.equal(resolveGoalWrite({ trainingGoal: "healthspan", goalType: "maintain", pathway: null }, { goalType: "maintain" }), undefined);
});

test("changing goalType with the old trainingGoal echoed back moves the goal (Profile goal sheet)", () => {
  // The sheet re-sends the whole profile; on main the echoed goal pinned hypertrophy.
  assert.equal(resolveGoalWrite(STRONG, { ...STRONG, goalType: "lose_fat" }), "fat_loss");
  assert.equal(resolveGoalWrite({ trainingGoal: "fat_loss", goalType: "lose_fat", pathway: "fatLoss" }, { trainingGoal: "fat_loss", goalType: "gain_muscle", pathway: "fatLoss" }), "hypertrophy");
  // A move inside the bucket that already holds her goal keeps it.
  assert.equal(resolveGoalWrite({ trainingGoal: "power", goalType: "maintain", pathway: null }, { goalType: "gain_muscle" }), undefined);
});

test("a pathway change moves the goal unless the pathway can stand for it; a clinical pathway keeps it", () => {
  assert.equal(resolveGoalWrite({ ...STRONG, trainingGoal: "hypertrophy" }, { pathway: "fatLoss" }), "fat_loss");
  assert.equal(resolveGoalWrite(STRONG, { pathway: "wedding" }), "fat_loss");
  assert.equal(resolveGoalWrite(STRONG, { pathway: "healthspan" }), "healthspan");
  assert.equal(resolveGoalWrite(STRONG, { pathway: "rehab" }), undefined);
  // Leaving a clinical pathway: her own goal is still there when hypertrophy can stand for it.
  assert.equal(resolveGoalWrite({ ...STRONG, pathway: "rehab" }, { pathway: "hypertrophy" }), undefined);
  assert.equal(resolveGoalWrite({ trainingGoal: "return_to_activity", goalType: "maintain", pathway: "rehab" }, { pathway: "hypertrophy" }), "hypertrophy");
});

test("an explicit new trainingGoal wins; legacy-only writes on a new profile derive one", () => {
  assert.equal(resolveGoalWrite(STRONG, { trainingGoal: "power", goalType: "gain_muscle" }), "power");
  assert.equal(resolveGoalWrite(STRONG, { trainingGoal: null }), null);
  assert.equal(resolveGoalWrite(undefined, { goalType: "gain_muscle", pathway: "hypertrophy" }), "hypertrophy");
  assert.equal(resolveGoalWrite({ trainingGoal: "hypertrophy", goalType: "gain_muscle", pathway: "hypertrophy" }, { goalType: "lose_fat", pathway: "fatLoss" }), "fat_loss");
});

test("the Profile goal picker reaches every pickable goal from every non-clinical pathway (2026-12-19)", () => {
  assert.ok(!PICKABLE_TRAINING_GOALS.includes("return_to_activity"), "a clinical pathway sets return to activity");
  assert.equal(PICKABLE_TRAINING_GOALS.length, TRAINING_GOAL_KEYS.length - 1);
  assert.deepEqual(["rehab", "postpartum", "intrapartum"].map(isClinicalPathway), [true, true, true]);
  assert.deepEqual(["healthspan", "hypertrophy", "fatLoss", "wedding", "recomp", null].map(isClinicalPathway), [false, false, false, false, false, false]);
  // The picker posts the whole profile back with a new trainingGoal. Every
  // stored goal × pathway × pick must land on the pick, including the cases
  // the calorie-goal sheet could not reach (healthspan pathway; strength ↔
  // hypertrophy, which share gain_muscle).
  for (const pathway of ["healthspan", "hypertrophy", "fatLoss", "wedding", "recomp", null]) {
    for (const stored of [...TRAINING_GOAL_KEYS, null]) {
      for (const pick of PICKABLE_TRAINING_GOALS) {
        const existing = { trainingGoal: stored, goalType: "maintain", pathway };
        if (pick === goalOfProfile(existing)) continue; // the sheet's save is disabled for her current goal
        const resolved = resolveGoalWrite(existing, { ...existing, trainingGoal: pick });
        assert.equal(resolved, pick, `${pathway}/${stored} → ${pick}`);
        assert.equal(goalOfProfile({ ...existing, trainingGoal: resolved }), pick, `${pathway}/${stored} reads as ${pick}`);
      }
    }
  }
});
