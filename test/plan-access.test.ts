import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveTier, gateFor, planIncludes, PLAN_FEATURES } from "../shared/plan-access.ts";

test("plans include what the pricing page sells", () => {
  const has = (tier: string | null) => (Object.keys(PLAN_FEATURES) as Array<keyof typeof PLAN_FEATURES>).filter((f) => planIncludes(tier, f));
  assert.deepEqual(has("free"), []);
  assert.deepEqual(has(null), []);
  assert.deepEqual(has("something-new"), []);
  assert.deepEqual(has("starter"), ["nutrition", "records"]);
  for (const t of ["pro", "elite", "lifetime"]) assert.equal(has(t).length, 5, t);
});

test("a coach's plan lifts an athlete to Pro and never lowers her own", () => {
  assert.equal(effectiveTier("free", true), "pro");
  assert.equal(effectiveTier("starter", true), "pro");
  assert.equal(effectiveTier("elite", true), "elite");
  assert.equal(effectiveTier("starter", false), "starter");
  assert.equal(effectiveTier(null, false), "free");
});

test("gates cover the paid requests however the path is written", () => {
  assert.equal(gateFor("POST", "/api/nutrition-logs"), "nutrition");
  assert.equal(gateFor("POST", "/api/Nutrition-Logs/"), "nutrition");
  assert.equal(gateFor("GET", "/api/foods/barcode/123"), "nutrition");
  assert.equal(gateFor("GET", "/api/personal-records"), "records");
  assert.equal(gateFor("GET", "/api/report-card"), "analytics");
  assert.equal(gateFor("POST", "/api/ai-program/save"), "ai_programs");
  assert.equal(gateFor("GET", "/api/recomp-stats"), "recomp");
});

test("free features, safety screens and her own data are never gated", () => {
  for (const [m, p] of [
    ["GET", "/api/nutrition-logs"], ["DELETE", "/api/nutrition-logs/4"], ["GET", "/api/nutrition/targets"],
    ["GET", "/api/nutrition/energy-availability"], ["GET", "/api/me/export"], ["POST", "/api/workout-logs"], ["POST", "/api/set-logs"],
    ["POST", "/api/hydration"], ["GET", "/api/supplements"], ["POST", "/api/pain-reports"], ["PUT", "/api/assessments/parq_plus"],
    ["POST", "/api/coach/clients/x/nutrition-logs"], ["GET", "/api/analytics/overview"],
  ]) assert.equal(gateFor(m, p), null, `${m} ${p}`);
});
