// Pure-logic tests for the Daily Synthesis engine — the interconnection
// keystone. Verifies the highest-stakes actuating paths.
import { test } from "node:test";
import assert from "node:assert/strict";
import { synthesize, prescribeRecoverySession, trimSessionVolume, type DailySynthesisSignals } from "../shared/daily-synthesis.ts";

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

test("menstrual phase fires a soft 'reduce' directive (cycle actuation #5)", () => {
  const r = synthesize({ ...base, cyclePhase: "menstrual" }, "2026-06-06");
  assert.equal(r.training.directive, "reduce");
  assert.equal(r.training.loadPct, 85);
  assert.ok(r.flags.includes("Menstrual phase"));
  assert.ok(r.drivers.includes("cycle:menstrual"));
});

test("cycle is the weakest trigger — stronger signals win", () => {
  // Menstrual + Stop readiness -> Stop wins (not a soft reduce).
  const r = synthesize({ ...base, cyclePhase: "menstrual", readinessVerdict: "stop" }, "2026-06-06");
  assert.equal(r.training.directive, "deload");
  assert.ok(!r.drivers.includes("cycle:menstrual"));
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

// ── Auto-prescribed recovery session (interconnection #7) ───────────────────
test("rest/deload verdict prescribes a concrete recovery session", () => {
  const r = synthesize({ ...base, readinessVerdict: "stop", forcedDeloadActive: true }, "2026-06-06");
  assert.ok(r.recovery.session.length > 0, "session generated");
  // Each item is actionable: label + a 'how'.
  for (const item of r.recovery.session) {
    assert.ok(item.label && item.how, "actionable item");
  }
  assert.ok(r.recovery.session.some((s) => s.modality === "mobility"));
});

test("green day yields a light/empty recovery session", () => {
  const r = synthesize(base, "2026-06-06");
  // No heavy modalities forced on a normal green day.
  assert.ok(!r.recovery.session.some((s) => s.modality === "see_clinician"));
});

test("prescribeRecoverySession: orders clinician-first, dedupes, maps known keys", () => {
  const out = prescribeRecoverySession(["zone2_cardio", "see_clinician", "mobility", "mobility", "bogus"]);
  assert.equal(out[0].modality, "see_clinician"); // safety first
  assert.equal(out.filter((x) => x.modality === "mobility").length, 1); // deduped
  assert.ok(!out.some((x) => x.modality === "bogus")); // unknown dropped
});


test("trimSessionVolume actually cuts a 3-set session by ~15% / ~30%", () => {
  const rows = [3, 3, 3, 3, 3, 3, 3].map((sets, i) => ({ id: i, sets }));
  const reduce = trimSessionVolume(rows, 0.85);
  assert.equal(reduce.reduce((s, r) => s + r.sets, 0), 18); // round(21 * .85)
  const deload = trimSessionVolume(rows, 0.7);
  assert.equal(deload.reduce((s, r) => s + r.sets, 0), 15);
  // Primary lifts (first) keep their sets longest; nothing drops below 1.
  assert.equal(reduce[0].sets, 3);
  assert.ok(deload.every(r => r.sets >= 1));
});

test("trimSessionVolume never drops an exercise and is a no-op at factor 1", () => {
  const rows = [{ sets: 1 }, { sets: 1 }, { sets: 2 }];
  assert.deepEqual(trimSessionVolume(rows, 0.1).map(r => r.sets), [1, 1, 1]);
  assert.deepEqual(trimSessionVolume(rows, 1).map(r => r.sets), [1, 1, 2]);
});
