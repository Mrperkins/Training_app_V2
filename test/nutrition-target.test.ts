import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveNutritionTarget } from "../shared/nutrition-target";

const standard = { calories: 2600, proteinG: 180, carbsG: 300, fatG: 75 };
const fatLoss = { calories: 2000, proteinG: 190, carbsG: 170, fatG: 65 };

test("fat-loss block wins over standard; synthesis delta lands on carbs", () => {
  const r = resolveNutritionTarget({ mode: "standard", standard, fatLoss }, { synthesis: { nutrition: { kcalDelta: 400, note: "Low EA" } } })!;
  assert.equal(r.source, "fatLoss");
  assert.equal(r.calories, 2400);
  assert.equal(r.carbsG, 270);
  assert.equal(r.proteinG, 190); // protein floor untouched
  assert.deepEqual(r.shift, { delta: 400, note: "Low EA" });
});

test("recomp uses today's training/rest-day row", () => {
  const weekPlan = Array.from({ length: 7 }, (_, i) => ({ calories: i < 4 ? 2700 : 2300, proteinG: 180, carbsG: i < 4 ? 320 : 220, fatG: 70, isTrainingDay: i < 4 }));
  const monday = new Date("2026-11-30T12:00:00"); // a Monday → row 0
  const r = resolveNutritionTarget({ mode: "recomp", standard, recomp: { weekPlan } }, { date: monday })!;
  assert.equal(r.source, "recomp");
  assert.equal(r.calories, 2700);
  assert.equal(r.dayTypeLabel, "Training day");
});

test("never cuts a lactating athlete and never drops below 1,200 kcal", () => {
  const pp = { calories: 2500, proteinG: 150, carbsG: 300, fatG: 80 };
  const cut = resolveNutritionTarget({ mode: "postpartum_lactating", standard, postpartum: pp }, { synthesis: { nutrition: { kcalDelta: -300 } } })!;
  assert.equal(cut.calories, 2500);
  assert.equal(cut.shift, null);
  const floor = resolveNutritionTarget({ standard: { calories: 1300, proteinG: 120, carbsG: 50, fatG: 40 } }, { synthesis: { nutrition: { kcalDelta: -400 } } })!;
  assert.equal(floor.calories, 1200);
});

test("no configured targets → null (screens ask the athlete instead of inventing numbers)", () => {
  assert.equal(resolveNutritionTarget({ mode: "standard", standard: { calories: null as unknown as number } }), null);
  assert.equal(resolveNutritionTarget(null), null);
});
