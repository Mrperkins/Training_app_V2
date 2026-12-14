import { test } from "node:test";
import assert from "node:assert/strict";
import { apreLoadLb, capLoadLb, isUnloadedEquipment, heldLoadLb, increasedLoadLb, plateStep, roundLoadLb, swapLoadLb } from "../shared/plate-step";
import { apreAdjustment, scoreEquipmentAwareSwaps } from "../server/algorithms";
import { formatLoad, lbToEntryText, LB_PER_KG } from "../shared/weight-entry";

const kgOf = (lb: number) => lb / LB_PER_KG;
const onKgStep = (lb: number, step: number) => {
  const kg = kgOf(lb);
  // Stored to 3 lb decimals (≤ 0.0005 lb ≈ 0.0002 kg off the plate).
  return Math.abs(kg - Math.round(kg / step) * step) < 0.001;
};

test("plate steps: 5/2.5 lb, 2.5/1.25 kg (barbell / anything else)", () => {
  assert.equal(plateStep("Barbell", "lb"), 5);
  assert.equal(plateStep("dumbbell", "lb"), 2.5);
  assert.equal(plateStep("barbell", "kg"), 2.5);
  assert.equal(plateStep("Cable", "kg"), 1.25);
  assert.equal(plateStep(null, "kg"), 1.25);
});

test("plate steps: pound rounding is unchanged for a pound athlete", () => {
  assert.equal(roundLoadLb(102.5, "barbell", "lb"), 105);
  assert.equal(roundLoadLb(101, "barbell", "lb"), 100);
  assert.equal(roundLoadLb(71, "dumbbell", "lb"), 70);
  assert.equal(roundLoadLb(0, "barbell", "lb"), 0);
});

test("plate steps: a kg athlete's load rounds to a kg plate, not 135 lb = 61.2 kg", () => {
  // 135 lb is what pound rounding produced for her; in kg it is 61.23, no plates make it.
  const lb = roundLoadLb(135, "barbell", "kg");
  assert.ok(onKgStep(lb, 2.5), `${kgOf(lb)} kg is not on a 2.5 kg step`);
  assert.equal(lbToEntryText(lb, "kg"), "60");
  // Every load from 20 to 300 lb lands on a kg plate and reads back as one.
  for (let x = 20; x <= 300; x += 0.7) {
    for (const [eq, step] of [["barbell", 2.5], ["dumbbell", 1.25]] as const) {
      const r = roundLoadLb(x, eq, "kg");
      assert.ok(onKgStep(r, step), `${x} lb → ${kgOf(r)} kg not on ${step}`);
      assert.ok(Math.abs(kgOf(r) - kgOf(x)) <= step / 2 + 1e-6, `${x} lb rounded too far`);
      // What the logger saves when she types the shown value is the same number.
      assert.equal(Number((Number(lbToEntryText(r, "kg")) * LB_PER_KG).toFixed(3)), r);
    }
  }
});

test("increase: always at least one plate step above her last load, on a plate", () => {
  // Pound rounding of 2.5% sent 80 lb back to 80 ("Time to increase" at the same weight).
  assert.equal(increasedLoadLb(80, "barbell", "lb"), 85);
  assert.equal(increasedLoadLb(100, "barbell", "lb"), 105);
  assert.equal(increasedLoadLb(200, "barbell", "lb"), 205);
  assert.equal(increasedLoadLb(30, "dumbbell", "lb"), 32.5);
  // 60 kg × 1.025 = 61.5 → 62.5 kg on a barbell.
  const sixty = 60 * LB_PER_KG;
  assert.equal(lbToEntryText(increasedLoadLb(sixty, "barbell", "kg"), "kg"), "62.5");
  // 20 kg × 1.025 = 20.5 → rounds back to 20; one 1.25 kg step instead.
  assert.equal(lbToEntryText(increasedLoadLb(20 * LB_PER_KG, "dumbbell", "kg"), "kg"), "21.25");
  // A load between plates (logged before kg entry: 135 lb = 61.2 kg) goes to the next plate up.
  assert.equal(lbToEntryText(increasedLoadLb(135, "barbell", "kg"), "kg"), "62.5");
  for (let x = 10; x <= 400; x += 1.3) {
    for (const unit of ["lb", "kg"] as const) {
      for (const eq of ["barbell", "machine"]) {
        const up = increasedLoadLb(x, eq, unit);
        assert.ok(up > x, `${unit} ${eq}: ${x} → ${up} is not an increase`);
        const stepLb = plateStep(eq, unit) * (unit === "kg" ? LB_PER_KG : 1);
        assert.ok(up - x <= Math.max(0.025 * x, 0) + stepLb + 1e-6, `${unit} ${eq}: ${x} → ${up} jumps too far`);
        if (unit === "kg") assert.ok(onKgStep(up, plateStep(eq, "kg")));
      }
    }
  }
});

test("formatLoad: read-only loads in her unit, plate values as typed", () => {
  assert.equal(formatLoad(61.25 * LB_PER_KG, "kg"), "61.25");
  assert.equal(formatLoad(60 * LB_PER_KG, "kg"), "60");
  assert.equal(formatLoad(100, "kg"), "45.4");
  // A kg load viewed in pounds read 132.277.
  assert.equal(formatLoad(132.277, "lb"), "132.3");
  assert.equal(formatLoad(102.5, "lb"), "102.5");
  assert.equal(formatLoad(101.25, "lb"), "101.25");
  assert.equal(formatLoad(135, "lb"), "135");
  assert.equal(formatLoad(null, "lb"), "0");
});

// Session B, 2026-12-13: a cap is a ceiling, and a hold never adds weight.
test("cap: a capped load is on her plates and never above the cap", () => {
  // 62.5 kg × 0.7 = 43.75 kg. Nearest-plate rounding gave 45 kg (72%).
  const capped = capLoadLb(62.5 * LB_PER_KG * 0.7, "barbell", "kg");
  assert.equal(lbToEntryText(capped, "kg"), "42.5");
  // 135 lb × 0.7 = 94.5 lb. Nearest gave 95.
  assert.equal(capLoadLb(94.5, "barbell", "lb"), 90);
  // Exactly on a plate stays put, including a kg load at storage precision.
  assert.equal(capLoadLb(70, "barbell", "lb"), 70);
  assert.equal(lbToEntryText(capLoadLb(Number((62.5 * LB_PER_KG).toFixed(3)), "barbell", "kg"), "kg"), "62.5");
  for (let x = 5; x <= 400; x += 0.37) {
    for (const unit of ["lb", "kg"] as const) {
      for (const eq of ["barbell", "dumbbell"]) {
        const c = capLoadLb(x, eq, unit);
        const stepLb = plateStep(eq, unit) * (unit === "kg" ? LB_PER_KG : 1);
        if (x < stepLb) continue; // lighter than one plate: nothing lighter to load
        assert.ok(c <= x + 0.01, `${unit} ${eq}: cap ${x} → ${c} is above the cap`);
        assert.ok(x - c < stepLb + 0.01, `${unit} ${eq}: cap ${x} → ${c} is more than a plate under`);
        if (unit === "kg") assert.ok(onKgStep(c, plateStep(eq, "kg")));
      }
    }
  }
});

test("hold: never heavier than her last load; change-plate loads hold as themselves", () => {
  // 132.5 lb on a barbell rounded to 135 ("Hold" after missed reps, +2.5 lb).
  assert.equal(heldLoadLb(132.5, "barbell", "lb"), 132.5);
  assert.equal(heldLoadLb(135, "barbell", "lb"), 135);
  assert.equal(heldLoadLb(133, "barbell", "lb"), 132.5);
  // A kg athlete's old pound log (135 lb = 61.23 kg) holds at 60 kg, as before.
  assert.equal(lbToEntryText(heldLoadLb(135, "barbell", "kg"), "kg"), "60");
  // 61.25 kg typed in kg (nearest 2.5 kg plate would be 62.5) holds at 61.25.
  assert.equal(lbToEntryText(heldLoadLb(Number((61.25 * LB_PER_KG).toFixed(3)), "barbell", "kg"), "kg"), "61.25");
  assert.equal(lbToEntryText(heldLoadLb(Number((62.5 * LB_PER_KG).toFixed(3)), "barbell", "kg"), "kg"), "62.5");
  for (let x = 5; x <= 400; x += 0.37) {
    for (const unit of ["lb", "kg"] as const) {
      const h = heldLoadLb(x, "barbell", unit);
      assert.ok(h <= x + 0.01, `${unit}: hold ${x} → ${h} is heavier`);
      if (unit === "kg") assert.ok(onKgStep(h, 1.25));
    }
  }
});

test("APRE: a kg athlete's load is on 1.25 kg steps and moves in the chart's direction", () => {
  const sixty = 60 * LB_PER_KG; // 132.277 lb, as the logger stores 60 kg
  // On main: 60 kg + 5 lb rounded to 2.5 lb = 137.5 lb = 62.37 kg (no plates make it).
  const up = apreAdjustment("apre-6", 9, sixty, true, "kg");
  assert.equal(formatLoad(up.proposedWeightLb, "kg"), "62.5");
  assert.ok(onKgStep(up.proposedWeightLb, 1.25));
  assert.match(up.reasoning, /\+2\.5 kg/);
  assert.doesNotMatch(up.reasoning, / lb\b/);
  // −2.5 lb (−1.13 kg) is one 1.25 kg step down, never no change.
  assert.equal(formatLoad(apreAdjustment("apre-10", 7, sixty, true, "kg").proposedWeightLb, "kg"), "58.75");
  // "Same" holds; never above her load (61.23 kg from an old 135 lb log holds at 60).
  assert.equal(formatLoad(apreAdjustment("apre-6", 6, sixty, true, "kg").proposedWeightLb, "kg"), "60");
  assert.ok(apreAdjustment("apre-6", 6, 135, false, "kg").proposedWeightLb <= 135);
  // Every delta, from a range of kg loads: on a plate, strictly in the delta's direction.
  for (let kg = 20; kg <= 200; kg += 1.25) {
    const lb = Math.round(kg * LB_PER_KG * 1000) / 1000;
    for (const d of [-15, -10, -5, -2.5, 2.5, 5, 10, 15]) {
      const v = apreLoadLb(lb, d, "kg");
      assert.ok(onKgStep(v, 1.25), `${kg} kg ${d}`);
      assert.ok(d > 0 ? v > lb : v < lb, `${kg} kg ${d} → ${kgOf(v)}`);
    }
  }
});

test("APRE: a pound athlete's loads are unchanged (2.5 lb grid)", () => {
  // Off-grid loads too (a former kg log of 132.277, a typed 137): cold review
  // found "same" rounding them down to 130/135 where main gave 132.5/137.5.
  for (let lb = 45; lb <= 405; lb += 0.7) {
    for (const d of [-10, -5, -2.5, 0, 5, 10, 15]) {
      assert.equal(apreLoadLb(lb, d, "lb"), Math.max(0, Math.round((lb + d) / 2.5) * 2.5), `${lb} ${d}`);
    }
  }
  assert.equal(apreAdjustment("apre-6", 6, 137, true).proposedWeightLb, 137.5);
  assert.equal(apreLoadLb(132.277, 0, "lb"), 132.5);
  assert.equal(apreAdjustment("apre-3", 18, 315, false).proposedWeightLb, 330);
  assert.match(apreAdjustment("apre-3", 18, 315, false).reasoning, /\+15 lb/);
});

test("swap: a kg athlete's suggested load is the nearest 2.5 kg, a lb athlete's the nearest 5 lb", () => {
  assert.equal(swapLoadLb(137, "lb"), 135);
  assert.equal(formatLoad(swapLoadLb(127.2, "kg"), "kg"), "57.5"); // 57.7 kg; main gave 125 lb = 56.7 kg
  const target = { exerciseId: 1, name: "Back Squat", muscleGroup: "legs", equipment: "barbell", primaryMover: "quads" } as any;
  const cand = { exerciseId: 2, name: "Leg Press", muscleGroup: "legs", equipment: "machine", primaryMover: "quads" } as any;
  const [kg] = scoreEquipmentAwareSwaps({ target, candidates: [target, cand], targetEstimated1RmLb: 80 * LB_PER_KG, loadUnit: "kg" })
    .filter(r => r.exerciseId === 2);
  assert.ok(kg.recommendedLoadLb != null && onKgStep(kg.recommendedLoadLb, 2.5), `${kgOf(kg.recommendedLoadLb ?? 0)}`);
  const [lb] = scoreEquipmentAwareSwaps({ target, candidates: [target, cand], targetEstimated1RmLb: 176.37 })
    .filter(r => r.exerciseId === 2);
  assert.equal((lb.recommendedLoadLb ?? 0) % 5, 0);
});

test("swap: a bodyweight or band alternative gets no plate load; a loaded one keeps one", () => {
  // On main an 80 kg squatter was told "Air Squat · 45 kg" (65% of her load),
  // and choosing it wrote 45 kg into her sets.
  const target = { exerciseId: 1, name: "Back Squat", muscleGroup: "legs", equipment: "barbell", primaryMover: "quads" } as any;
  const air = { exerciseId: 2, name: "Air Squat", muscleGroup: "legs", equipment: "bodyweight", primaryMover: "quads" } as any;
  const band = { exerciseId: 3, name: "Band Squat", muscleGroup: "legs", equipment: "band", primaryMover: "quads" } as any;
  const goblet = { exerciseId: 4, name: "Goblet Squat", muscleGroup: "legs", equipment: "dumbbell", primaryMover: "quads" } as any;
  for (const loadUnit of ["kg", "lb"] as const) {
    const recs = scoreEquipmentAwareSwaps({ target, candidates: [target, air, band, goblet], targetEstimated1RmLb: 100 * LB_PER_KG, loadUnit });
    const by = new Map(recs.map(r => [r.exerciseId, r.recommendedLoadLb]));
    assert.equal(by.get(2), null, `${loadUnit} air squat`);
    assert.equal(by.get(3), null, `${loadUnit} band squat`);
    assert.ok((by.get(4) ?? 0) > 0, `${loadUnit} goblet squat keeps a load`);
  }
});

test("unloaded equipment: bodyweight, TRX and bands; any case", () => {
  for (const e of ["bodyweight", "Bodyweight", "trx", "band", "Resistance Band"]) assert.equal(isUnloadedEquipment(e), true, e);
  for (const e of ["barbell", "dumbbells", "kettlebell", "machine", "cable", "", null, undefined]) assert.equal(isUnloadedEquipment(e), false, String(e));
});
