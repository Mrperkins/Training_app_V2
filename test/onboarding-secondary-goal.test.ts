/**
 * Onboarding asks for a secondary goal (P3, Session A 2026-12-26). Profile has
 * had the picker since 2026-12-24; onboarding never asked, so every new
 * athlete's secondary goal stayed empty. The step is offered on the same
 * terms as Profile's (`secondaryGoalOf`): not on a clinical pathway, not on
 * return to activity, never her main goal.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ONBOARDING_GOAL_TO_TRAINING_GOAL, onboardingSecondaryGoalWrite, onboardingSecondaryPrimary,
  secondaryGoalOf, secondaryGoalOptions,
} from "../shared/training-goals";

// Onboarding's goal → pathway map (client/src/components/onboarding/volt-onboarding.tsx).
const GOAL_TO_PATHWAY: Record<string, string | null> = {
  lose_fat: "fatLoss", gain_muscle: "hypertrophy", recomp: "recomp", maintain: null,
  strength: "hypertrophy", performance: "hypertrophy", wedding: "wedding",
  postpartum: "postpartum", prenatal: "intrapartum", rehab: "rehab", longevity: "healthspan",
};

test("offered for every non-clinical onboarding goal, never for rehab, postpartum or prenatal", () => {
  for (const [goal, pathway] of Object.entries(GOAL_TO_PATHWAY)) {
    const primary = onboardingSecondaryPrimary(goal, pathway);
    if (["rehab", "postpartum", "prenatal"].includes(goal)) assert.equal(primary, null, goal);
    else assert.equal(primary, ONBOARDING_GOAL_TO_TRAINING_GOAL[goal], goal);
  }
  assert.equal(onboardingSecondaryPrimary("", null), null);
  assert.equal(onboardingSecondaryPrimary("not_a_goal", null), null);
  // A clinical pathway wins even if the goal id would allow one.
  assert.equal(onboardingSecondaryPrimary("strength", "rehab"), null);
});

test("what onboarding posts agrees with what Profile then shows", () => {
  for (const [goal, pathway] of Object.entries(GOAL_TO_PATHWAY)) {
    const primary = onboardingSecondaryPrimary(goal, pathway);
    if (!primary) {
      // Not offered: the field is left out, so a stored value is untouched.
      assert.equal(onboardingSecondaryGoalWrite(goal, pathway, "endurance"), undefined, goal);
      continue;
    }
    assert.equal(onboardingSecondaryGoalWrite(goal, pathway, ""), null, `${goal}: none`);
    for (const pick of secondaryGoalOptions(primary)) {
      const sent = onboardingSecondaryGoalWrite(goal, pathway, pick);
      assert.equal(sent, pick, `${goal}+${pick}`);
      // The profile this write leaves her with shows the same secondary goal.
      assert.equal(secondaryGoalOf({ trainingGoal: primary, secondaryGoal: sent, pathway }), pick, `${goal}+${pick} on Profile`);
    }
    // Her main goal, or a stale pick, is sent as none.
    assert.equal(onboardingSecondaryGoalWrite(goal, pathway, primary), null, `${goal}: main goal`);
    assert.equal(onboardingSecondaryGoalWrite(goal, pathway, "return_to_activity"), null, `${goal}: RTA`);
    assert.equal(onboardingSecondaryGoalWrite(goal, pathway, "bogus"), null, `${goal}: bogus`);
  }
});
