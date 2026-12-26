// Pure-logic tests for the Daily Synthesis engine — the interconnection
// keystone. Verifies the highest-stakes actuating paths.
import { test } from "node:test";
import assert from "node:assert/strict";
import { synthesize, prescribeRecoverySession, type DailySynthesisSignals } from "../shared/daily-synthesis.ts";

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



// Session B 2026-12-26: a flagged, uncleared health screen (e.g. chest pain on
// exertion) says "hold all training". The recovery plan must not then
// prescribe exercise — not Zone-2 cardio, mobility or low-impact movement —
// whatever other signal (pain, cycle) would have added it.
const EXERCISE_MODALITIES = ["zone2_cardio", "mobility", "low_impact", "breathwork"];
for (const [name, extra] of [
  ["no other signal", {}],
  ["menstrual phase", { cyclePhase: "menstrual" as const }],
  ["pain alternatives", { painOutcome: "reduce_load" as const, painAlternativeModalities: ["zone2_cardio", "low_impact"] }],
  ["readiness stop", { readinessVerdict: "stop" as const }],
] as const) {
  test(`medical clearance pending (${name}) -> no exercise prescribed anywhere in the plan`, () => {
    const r = synthesize({ ...base, ...extra, medicalClearancePending: true }, "2026-12-26");
    assert.equal(r.training.directive, "rest");
    assert.equal(r.training.loadPct, 0);
    for (const m of EXERCISE_MODALITIES) {
      assert.ok(!r.recovery.modalities.includes(m), `modality ${m} prescribed while clearance pending`);
      assert.ok(!r.recovery.session.some(s => s.modality === m), `session item ${m} prescribed while clearance pending`);
    }
    assert.doesNotMatch(r.recovery.note, /actively recover|zone 2|low-impact movement|walk|yoga/i);
    assert.match(r.recovery.note, /^Hold all exercise/);
    assert.ok(r.recovery.session.some(s => s.modality === "medical_clearance"), "the session's first item is getting cleared");
    assert.match(r.recovery.note, /doctor/i);
  });
}

test("pain flagged for professional review still gets its recovery session (unchanged)", () => {
  const r = synthesize({ ...base, painOutcome: "see_professional" }, "2026-12-26");
  assert.ok(r.recovery.modalities.includes("mobility"));
});
