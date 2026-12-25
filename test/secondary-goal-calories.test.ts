/**
 * Secondary goal: the calorie trade-off is true and shown (P3, Session A
 * 2026-12-25). Nutrition sets calories from her calorie goal (goalType), never
 * from her training goals. `planForGoals` said "calories follow hypertrophy
 * this phase", which the AI builder told a hypertrophy athlete whose calorie
 * goal is fat loss, and the Profile sheet showed no calorie trade-off at all.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PICKABLE_TRAINING_GOALS, planForGoals, secondaryGoalCalorieNote } from "../shared/training-goals";
import { aiProgramGoalBlock } from "../shared/ai-program";

test("the energy trade-off names her calorie goal and never claims calories follow a training goal", () => {
  const plan = planForGoals({ primary: "hypertrophy", secondary: "fat_loss", daysAvailable: 4, calorieGoal: "Lose fat" });
  const t = plan.tradeoffs.find(x => /opposite directions/.test(x));
  assert.ok(t, "an energy trade-off is stated");
  assert.match(t!, /calorie goal \(lose fat\)/);
  assert.doesNotMatch(t!, /calories follow hypertrophy/);
  for (const p of PICKABLE_TRAINING_GOALS) for (const s of PICKABLE_TRAINING_GOALS) {
    for (const x of planForGoals({ primary: p, secondary: s, daysAvailable: 4 }).tradeoffs) {
      assert.doesNotMatch(x, /calories follow (?!your calorie goal)/, `${p}+${s}: ${x}`);
    }
  }
});

test("Profile's calorie note agrees with planForGoals for every pair", () => {
  let conflicts = 0;
  for (const p of PICKABLE_TRAINING_GOALS) for (const s of PICKABLE_TRAINING_GOALS) {
    if (p === s) continue;
    const note = secondaryGoalCalorieNote(p, s, "Gain lean muscle");
    const fromPlan = planForGoals({ primary: p, secondary: s, daysAvailable: 4, calorieGoal: "Gain lean muscle" })
      .tradeoffs.find(x => /opposite directions/.test(x)) ?? null;
    assert.equal(note, fromPlan, `${p}+${s}`);
    if (note) conflicts++;
  }
  assert.equal(conflicts, 2, "hypertrophy ↔ body-fat reduction, both ways");
  assert.equal(
    secondaryGoalCalorieNote("hypertrophy", "fat_loss", "Lose Weight"),
    "Eating for hypertrophy and body-fat reduction pull in opposite directions. Your calories follow your calorie goal (lose weight), not your training goals.",
  );
  assert.equal(secondaryGoalCalorieNote("maximal_strength", "fat_loss", "Lose Weight"), null);
  assert.equal(secondaryGoalCalorieNote("hypertrophy", "hypertrophy"), null);
});

test("the AI builder's trade-off line names her calorie goal", () => {
  const block = aiProgramGoalBlock({
    goal: "hypertrophy", tolerance: false, secondary: "fat_loss", daysPerWeek: 4,
    athleteGoalLine: "Hypertrophy; secondary: body-fat reduction", calorieGoal: "lose fat",
  });
  assert.match(block, /Trade-off to state in the description: Eating for hypertrophy and body-fat reduction pull in opposite directions\. Your calories follow your calorie goal \(lose fat\), not your training goals\./);
  assert.doesNotMatch(block, /calories follow hypertrophy/);
});
