// Pure-logic tests for athletic testing + external-load math.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  externalLoadAcwr, sayersPeakPowerW, EXTERNAL_LOAD_METRICS,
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
