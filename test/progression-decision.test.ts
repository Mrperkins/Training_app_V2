import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, type SessionAggregate } from "../server/progression-decision";
import { steppedIncreaseLb } from "../shared/plate-step";
import { editedLoadLb, formatLoad, LB_PER_KG, loadChangeText } from "../shared/weight-entry";
import type { SetLog } from "../shared/schema";

const kg = (n: number) => Math.round(n * LB_PER_KG * 1000) / 1000;
const kgOf = (lb: number) => lb / LB_PER_KG;

/** Three easy sessions (RPE 6) at `lb`, every set at the rep ceiling. */
function easySessions(lb: number, reps = 10): SessionAggregate[] {
  return [0, 1, 2].map(i => ({
    workoutLogId: i + 1,
    completedAt: new Date(Date.UTC(2026, 11, 10 - i)),
    sets: [1, 2, 3].map(n => ({ setNumber: n, weight: lb, reps, rpe: 6, completed: true }) as unknown as SetLog),
    topWeight: lb,
    avgRpe: 6,
    hitAllReps: true,
    topReps: reps,
  }));
}

test("stepped increase: pounds unchanged (+5 upper, +10 lower)", () => {
  assert.equal(steppedIncreaseLb(135, 10, "barbell", "lb"), 145);
  assert.equal(steppedIncreaseLb(50, 10, "dumbbells", "lb"), 60);
  assert.equal(steppedIncreaseLb(132.5, 5, "barbell", "lb"), 137.5);
  assert.equal(steppedIncreaseLb(0, 10, "barbell", "lb"), 0);
});

test("stepped increase: a kg athlete's step is on her plates (22.5 kg goblet squat → 27.5, not 27.04)", () => {
  const p = steppedIncreaseLb(kg(22.5), 10, "dumbbells", "kg");
  assert.equal(formatLoad(p, "kg"), "27.5");
  assert.equal(formatLoad(steppedIncreaseLb(kg(60), 10, "barbell", "kg"), "kg"), "65");
  assert.equal(formatLoad(steppedIncreaseLb(kg(40), 5, "barbell", "kg"), "kg"), "42.5");
  // An old pound log (135 lb = 61.23 kg) steps onto a kg plate, above it.
  const fromLb = steppedIncreaseLb(135, 10, "barbell", "kg");
  assert.equal(formatLoad(fromLb, "kg"), "65");
  // Every load from 10 to 150 kg: on a step, strictly above, at most ~one step over +increment.
  for (let x = 10; x <= 150; x += 0.37) {
    for (const [eq, step, inc] of [["barbell", 2.5, 10], ["dumbbells", 1.25, 5]] as const) {
      const last = kg(x);
      const r = steppedIncreaseLb(last, inc, eq, "kg");
      const rk = kgOf(r);
      assert.ok(Math.abs(rk - Math.round(rk / step) * step) < 0.001, `${x} kg → ${rk} not on ${step}`);
      assert.ok(r > last, `${x} kg → ${rk} not above`);
      assert.ok(rk - x <= inc / LB_PER_KG + step, `${x} kg → ${rk} too far`);
    }
  }
});

test("coach scan decision: a kg athlete's increase is on kg plates and its reason is in kg", () => {
  const d = decide(easySessions(kg(22.5)), 10, 3, false, 8, "dumbbells", "kg");
  assert.ok(d);
  assert.equal(d!.type, "load_increase");
  // main: 49.604 + 10 = 59.604 lb = 27.04 kg, reason "add 10 lb".
  assert.equal(formatLoad(d!.proposedWeight, "kg"), "27.5");
  assert.match(d!.reasoning, /add 5 kg \(to 27\.5 kg\)/);
  assert.doesNotMatch(d!.reasoning, /lb/);
});

test("coach scan decision: a pound athlete's decision is unchanged", () => {
  const d = decide(easySessions(135), 10, 3, false, 8, "barbell", "lb");
  assert.equal(d!.type, "load_increase");
  assert.equal(d!.proposedWeight, 145);
  assert.match(d!.reasoning, /add 10 lb/);
  const upper = decide(easySessions(95), 10, 3, true, 8, "barbell", "lb");
  assert.equal(upper!.proposedWeight, 100);
});

test("loadChangeText: a coach card in the athlete's unit", () => {
  assert.equal(loadChangeText(kg(22.5), kg(27.5), "kg"), "22.5 → 27.5 kg");
  assert.equal(loadChangeText(135, 145, "lb"), "135 → 145 lb");
  assert.equal(loadChangeText(null, 145, "lb"), "— → 145 lb");
});

test("editedLoadLb: an untouched field keeps the stored load (no kg rounding drift)", () => {
  // 135 lb shows as "61.2" kg; saving that text would store 134.923.
  assert.equal(editedLoadLb("61.2", 135, "kg"), undefined);
  assert.equal(editedLoadLb(" 61.2 ", 135, "kg"), undefined);
  assert.equal(editedLoadLb("27.5", kg(27.5), "kg"), undefined);
  assert.equal(editedLoadLb("25", kg(27.5), "kg"), kg(25));
  assert.equal(editedLoadLb("140", 135, "lb"), 140);
  assert.equal(editedLoadLb("135", 135, "lb"), undefined);
  // Not a load: refused (null), never treated as unchanged (Codex on #62).
  assert.equal(editedLoadLb("", 135, "kg"), null);
  assert.equal(editedLoadLb("abc", 135, "kg"), null);
  assert.equal(editedLoadLb("25 kg", kg(27.5), "kg"), null);
  assert.equal(editedLoadLb("0", 135, "lb"), null);
  assert.equal(editedLoadLb("61.25", 135, "kg"), kg(61.25));
});

test("a held increase reads as held, in her unit: no 'add …' next to an unchanged load (B, 2026-12-17)", async () => {
  const { heldIncrease } = await import("../server/progression-decision");
  const lbUp = decide(easySessions(135), 10, 3, false, 8, "barbell", "lb")!;
  assert.equal(lbUp.type, "load_increase");
  const lbHeld = heldIncrease(lbUp, 135, 10, "lb");
  assert.equal(lbHeld.type, "maintain");
  assert.equal(lbHeld.proposedWeight, 135);
  assert.doesNotMatch(lbHeld.reasoning, /add \d/);
  assert.match(lbHeld.reasoning, /^Holding at 135 lb for 8 reps/);
  const kgUp = decide(easySessions(kg(22.5)), 10, 3, false, 8, "dumbbells", "kg")!;
  const kgHeld = heldIncrease(kgUp, kg(22.5), 10, "kg");
  assert.equal(kgHeld.proposedWeight, kg(22.5));
  assert.match(kgHeld.reasoning, /^Holding at 22\.5 kg for 8 reps/);
  assert.doesNotMatch(kgHeld.reasoning, /lb|add \d|27\.5/);
});
