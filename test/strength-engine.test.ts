// Pure-logic tests for the strength engines (Personal Trainer persona):
// 1RM estimation and RPE→load prescription.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ensemble1RM, rpeToLoadPercent, rpeToLoad } from "../server/algorithms.ts";

test("ensemble1RM: 1 rep returns ~the lifted weight", () => {
  const r = ensemble1RM(100, 1)!;
  assert.ok(r, "non-null");
  // Epley(100,1)=103.3, Brzycki(1)=100 -> ~101.7
  assert.ok(Math.abs(r.estimated1RM - 101.7) < 0.5);
  assert.ok(r.trainingMax < r.estimated1RM, "training max is 90% of e1RM");
  assert.ok(r.zones.length > 0, "intensity zones present");
});

test("ensemble1RM: 225x5 lands near the textbook estimate", () => {
  const r = ensemble1RM(225, 5)!;
  // Epley=262.5, Brzycki=253.1 -> ~257.8
  assert.ok(Math.abs(r.estimated1RM - 257.8) < 1.0, `got ${r.estimated1RM}`);
});

test("ensemble1RM: guards invalid inputs", () => {
  assert.equal(ensemble1RM(225, 0), null);
  assert.equal(ensemble1RM(225, 31), null);
  assert.equal(ensemble1RM(0, 5), null);
});

test("rpeToLoadPercent: anchors to the RPE table", () => {
  assert.equal(rpeToLoadPercent(10, 1), 100);   // true 1RM
  assert.equal(rpeToLoadPercent(8, 5), 81.1);
  assert.equal(rpeToLoadPercent(5, 5), null);    // RPE below table
  assert.equal(rpeToLoadPercent(10, 13), null);  // reps beyond table
});

test("rpeToLoad: prescribes load from 1RM + RPE + reps", () => {
  assert.equal(rpeToLoad(100, 10, 1), 100);
  // 300 * 81.1% = 243.3 -> rounded to nearest 0.5 = 243.5
  assert.equal(rpeToLoad(300, 8, 5), 243.5);
  assert.equal(rpeToLoad(300, 5, 5), null); // out-of-range RPE -> no prescription
});
