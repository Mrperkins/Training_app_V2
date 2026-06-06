// Pure-logic tests for the nutrition engines (Dietician persona).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  energyAvailability, carbCyclingScheduler, computeFatLossTarget,
} from "../server/algorithms.ts";

// ── Energy Availability tiering (RED-S) ────────────────────────────────────
const ffmLb = 132; // ~60 kg FFM
const days = (intake: number) =>
  Array.from({ length: 7 }, (_, i) => ({ date: `2026-06-0${i + 1}`, intakeKcal: intake, exerciseKcal: 600 }));

test("EA: optimal when >=45 kcal/kg FFM", () => {
  // (3300 - 600)/60 = 45 -> optimal
  const r = energyAvailability({ days: days(3300), fatFreeMassLb: ffmLb });
  assert.equal(r.tier, "optimal");
});

test("EA: reduced band (30–45)", () => {
  // (2700 - 600)/60 = 35 -> reduced
  const r = energyAvailability({ days: days(2700), fatFreeMassLb: ffmLb });
  assert.equal(r.tier, "reduced");
});

test("EA: low_clinical below 30 (RED-S risk)", () => {
  // (2100 - 600)/60 = 25 -> low_clinical
  const r = energyAvailability({ days: days(2100), fatFreeMassLb: ffmLb });
  assert.equal(r.tier, "low_clinical");
});

test("EA: insufficient_data with <4 logged days or no FFM", () => {
  const few = energyAvailability({
    days: [{ date: "2026-06-01", intakeKcal: 2500, exerciseKcal: 500 }],
    fatFreeMassLb: ffmLb,
  });
  assert.equal(few.tier, "insufficient_data");
  const noFfm = energyAvailability({ days: days(2500), fatFreeMassLb: 0 });
  assert.equal(noFfm.tier, "insufficient_data");
});

test("EA: zero-intake days are excluded (didn't log, not fasted)", () => {
  const mixed = [
    ...Array.from({ length: 4 }, (_, i) => ({ date: `2026-06-1${i}`, intakeKcal: 3300, exerciseKcal: 600 })),
    { date: "2026-06-20", intakeKcal: 0, exerciseKcal: 0 },
  ];
  const r = energyAvailability({ days: mixed, fatFreeMassLb: ffmLb });
  assert.equal(r.daysCounted, 4); // the zero day dropped
  assert.equal(r.tier, "optimal");
});

// ── Carb cycling ───────────────────────────────────────────────────────────
test("carb cycling: training days carb-up, rest days carb-down, protein constant", () => {
  const pattern = [true, true, true, true, false, true, false];
  const out = carbCyclingScheduler({ trainingDayPattern: pattern, proteinG: 180, carbsG: 300, fatG: 80 });
  assert.equal(out.length, 7);
  const train = out.find((d) => d.isTrainingDay)!;
  const rest = out.find((d) => !d.isTrainingDay)!;
  assert.ok(train.carbsG > rest.carbsG, "training day carbs > rest day carbs");
  assert.equal(train.proteinG, 180, "protein constant on training days");
  assert.equal(rest.proteinG, 180, "protein constant on rest days");
});

// ── Fat-loss target ────────────────────────────────────────────────────────
test("fat-loss: applies a deficit below TDEE and floors safely", () => {
  const r = computeFatLossTarget({
    weightLb: 200, heightInches: 70, age: 35, sex: "male",
    activityLevel: "moderately_active", deficitKcal: 750,
  });
  assert.ok(r.calories < r.tdee, "target below TDEE");
  assert.ok(r.calories > 1000, "not an unsafe starvation target");
  assert.ok(r.proteinG > 0 && r.carbsG >= 0 && r.fatG > 0);
});
