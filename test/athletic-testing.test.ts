// Pure-logic tests for athletic testing + external-load math.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  externalLoadAcwr, sayersPeakPowerW, EXTERNAL_LOAD_METRICS,
  ATHLETIC_TEST_TYPES, ATHLETIC_TESTS, scoreAthleticTestGraded, ageGradeFactor,
  sportProfile, SPORT_PROFILES,
} from "../shared/athletic-testing.ts";

test("externalLoadAcwr: acute vs chronic mean", () => {
  // acute 100, prior weeks all 100 -> ratio 1.0
  assert.equal(externalLoadAcwr([100, 100, 100, 100, 100]), 1);
  // acute spike 200 over chronic 100 -> 2.0 (injury-risk window)
  assert.equal(externalLoadAcwr([200, 100, 100, 100, 100]), 2);
  // detraining: acute 50 over chronic 100 -> 0.5
  assert.equal(externalLoadAcwr([50, 100, 100, 100, 100]), 0.5);
});

test("externalLoadAcwr: guards insufficient / zero-chronic data", () => {
  assert.equal(externalLoadAcwr([100]), null);          // <2 weeks
  assert.equal(externalLoadAcwr([100, 0, 0, 0, 0]), null); // chronic 0 -> undefined ratio
});

test("sayersPeakPowerW: valid + invalid inputs", () => {
  // 40cm jump, 75kg -> 60.7*40 + 45.3*75 - 2055 = 3770.5 -> 3771
  assert.equal(sayersPeakPowerW(40, 75), 3771);
  assert.equal(sayersPeakPowerW(0, 75), null);
  assert.equal(sayersPeakPowerW(40, 0), null);
});

test("external-load metric registry is well-formed", () => {
  assert.ok(EXTERNAL_LOAD_METRICS.length >= 5);
  for (const m of EXTERNAL_LOAD_METRICS) {
    assert.ok(m.key && m.label, "metric has key + label");
  }
});

// ── Battery: new test types + norms integrity ───────────────────────────────
test("battery includes agility (5-10-5, Illinois) + Wingate, every type has bands", () => {
  for (const t of ["agility_proagility", "agility_illinois", "wingate_peak", "wingate_mean", "wingate_fatigue"] as const) {
    assert.ok(ATHLETIC_TEST_TYPES.includes(t), `${t} registered`);
    assert.ok(ATHLETIC_TESTS[t], `${t} has a def`);
  }
  // Every registered type must be scoreable (i.e. has bands) for both sexes.
  for (const t of ATHLETIC_TEST_TYPES) {
    const s = scoreAthleticTestGraded(t, { sex: "male" }, ATHLETIC_TESTS[t].higherIsBetter ? 1 : 100);
    assert.ok(s.rating, `${t} scores`);
  }
});

// ── Age grading ─────────────────────────────────────────────────────────────
test("ageGradeFactor: peak in early 20s, monotonic decline with age", () => {
  assert.equal(ageGradeFactor(22), 1.0);
  assert.ok(ageGradeFactor(45) < ageGradeFactor(30));
  assert.ok(ageGradeFactor(65) < ageGradeFactor(45));
  assert.equal(ageGradeFactor(null), 1.0);
});

test("age grading rescues an older athlete's rating (higher-is-better)", () => {
  // A 55cm vertical jump: average-ish for a 22yo male, but graded up for a 52yo.
  const young = scoreAthleticTestGraded("vertical_jump", { sex: "male", age: 22 }, 48);
  const old = scoreAthleticTestGraded("vertical_jump", { sex: "male", age: 52 }, 48);
  assert.ok(old.percentile >= young.percentile, "older athlete graded at least as well for same value");
});

test("age grading eases the bar for lower-is-better (sprint)", () => {
  // 5.0s 40yd: graded easier when older -> rating no worse than the young bar.
  const young = scoreAthleticTestGraded("sprint_40yd", { sex: "male", age: 22 }, 5.0);
  const old = scoreAthleticTestGraded("sprint_40yd", { sex: "male", age: 55 }, 5.0);
  assert.ok(old.percentile >= young.percentile);
});

// ── Sport profiles ──────────────────────────────────────────────────────────
test("sportProfile resolves known + falls back to general", () => {
  assert.equal(sportProfile("basketball").key, "basketball");
  assert.equal(sportProfile("nonsense").key, "general");
  assert.equal(sportProfile(null).key, "general");
  // Every sport names real test types as primary.
  for (const p of Object.values(SPORT_PROFILES)) {
    assert.ok(p.primary.length > 0);
    for (const t of p.primary) assert.ok(ATHLETIC_TESTS[t], `${p.key} primary ${t} is real`);
  }
});
