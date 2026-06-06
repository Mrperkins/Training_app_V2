// Pure-logic tests for the Daily Synthesis engine — the interconnection
// keystone. Verifies the highest-stakes actuating paths.
import { test } from "node:test";
import assert from "node:assert/strict";
import { synthesize, type DailySynthesisSignals } from "../shared/daily-synthesis.ts";

const base: DailySynthesisSignals = {
  readinessVerdict: "green",
  readinessReasons: [],
  acwr: 1.0,
  eaTier: "optimal",
  pathway: "hypertrophy",
  painOutcome: null,
  painLocationLabel: null,
  painAlternativeModalities: [],
  cyclePhase: null,
  circadianSeverity: "none",
  sleepScore: 80,
  daysSinceLastWorkout: 1,
  forcedDeloadActive: false,
  hydrationPct: null,
};

test("green + optimal -> full training directive", () => {
  const r = synthesize(base, "2026-06-06");
  assert.equal(r.training.directive, "full");
  assert.equal(r.training.loadPct, 100);
});

test("see_professional pain -> training held (rest), high priority", () => {
  const r = synthesize({ ...base, painOutcome: "see_professional", painLocationLabel: "left knee" }, "2026-06-06");
  assert.equal(r.training.directive, "rest");
  assert.equal(r.training.loadPct, 0);
  assert.equal(r.priority, "high");
});

test("rest pain -> rest directive, zero load", () => {
  const r = synthesize({ ...base, painOutcome: "rest", painLocationLabel: "lower back" }, "2026-06-06");
  assert.equal(r.training.directive, "rest");
  assert.equal(r.training.loadPct, 0);
});

test("forced deload -> deload directive caps load", () => {
  const r = synthesize({ ...base, forcedDeloadActive: true }, "2026-06-06");
  assert.equal(r.training.directive, "deload");
  assert.ok(r.training.loadPct < 100);
});

test("low hydration -> Under-hydrated flag + elevated priority", () => {
  const r = synthesize({ ...base, hydrationPct: 0.2 }, "2026-06-06");
  assert.ok(r.flags.includes("Under-hydrated"));
  assert.ok(r.hydration.note.includes("%"));
  assert.notEqual(r.priority, "normal");
});

test("hydration goal met -> no under-hydration flag", () => {
  const r = synthesize({ ...base, hydrationPct: 1.05 }, "2026-06-06");
  assert.ok(!r.flags.includes("Under-hydrated"));
});

test("low_clinical EA -> positive kcal delta (fuel up)", () => {
  const r = synthesize({ ...base, eaTier: "low_clinical" }, "2026-06-06");
  assert.ok(r.nutrition.kcalDelta > 0, "should add calories for low EA");
});

test("output always carries a date + headline", () => {
  const r = synthesize(base, "2026-06-06");
  assert.equal(r.date, "2026-06-06");
  assert.ok(r.headline.length > 0);
});
