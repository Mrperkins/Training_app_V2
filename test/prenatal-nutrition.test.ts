/**
 * Session B 2026-12-20: on the prenatal (intrapartum) pathway no calorie
 * deficit is applied. See shared/prenatal-nutrition.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeFatLossTarget } from "../server/algorithms";
import { PRENATAL_NO_DEFICIT_NOTE, PRENATAL_NO_DEFICIT_REASON, deficitBlockedByPathway, withoutDeficit } from "../shared/prenatal-nutrition";

test("only the prenatal pathway blocks a deficit", () => {
  assert.equal(deficitBlockedByPathway("intrapartum"), true);
  for (const p of ["fatLoss", "postpartum", "rehab", "hypertrophy", null, undefined]) {
    assert.equal(deficitBlockedByPathway(p), false, String(p));
  }
});

test("withoutDeficit puts calories back at the engine's TDEE, as carbohydrate, with no projected loss", () => {
  const r = computeFatLossTarget({ weightLb: 160, heightInches: 65, age: 31, sex: "female", activityLevel: "moderately_active", deficitKcal: 1000 });
  assert.ok(r.appliedDeficitKcal >= 500);
  const m = withoutDeficit(r);
  assert.equal(m.calories, r.tdee);
  assert.equal(m.appliedDeficitKcal, 0);
  assert.equal(m.projectedWeeklyChangeLb, 0);
  assert.equal(m.carbsG, r.carbsG + Math.round(r.appliedDeficitKcal / 4));
  assert.equal(m.proteinG, r.proteinG);
  assert.equal(m.fatG, r.fatG);
  // Idempotent: a second pause changes nothing.
  assert.deepEqual(withoutDeficit(m), m);
});

test("the athlete-facing reason and the AI note send her to her midwife or obstetrician and make no clinical claim", () => {
  for (const s of [PRENATAL_NO_DEFICIT_REASON, PRENATAL_NO_DEFICIT_NOTE]) {
    assert.match(s, /midwife or obstetrician/);
    assert.doesNotMatch(s, /RED-S|diagnos|physical therapist|kcal\/day more|\+\s*\d+\s*kcal/i);
  }
  assert.match(PRENATAL_NO_DEFICIT_NOTE, /must not recommend/);
});
