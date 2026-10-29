import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addonSplit, clampAddonPrice, scaleLoad, readinessAdjustSets, estimate1rm, buddyStreakWeeks,
  planCompletion, headToHeadScore, weekKey, portionFactor, nutritionAllowed, isValidSlug,
  normalizeSlug, channelReadiness, followIsLive, CALORIE_FLOOR,
} from "../shared/train-with";

test("add-on price stays inside the allowed range", () => {
  assert.equal(clampAddonPrice(100), 299);
  assert.equal(clampAddonPrice(5000), 1999);
  assert.equal(clampAddonPrice(799), 799);
});

test("creator keeps 70% of each add-on payment", () => {
  const s = addonSplit(999);
  assert.equal(s.creatorCents, 699);
  assert.equal(s.platformCents, 300);
  assert.equal(s.processingCents, 59);
  assert.equal(s.platformNetCents, 241);
});

test("loads scale by relative intensity, not absolute weight", () => {
  // Creator squats 160 for 5 with an e1RM of 200 (80%). Follower's e1RM is 100.
  assert.deepEqual(scaleLoad({ creatorWeight: 160, creatorE1rm: 200, followerE1rm: 100 }), { weight: 80, percent: 80 });
  assert.equal(scaleLoad({ creatorWeight: 160, creatorE1rm: 200, followerE1rm: null }), null);
  assert.equal(scaleLoad({ creatorWeight: 0, creatorE1rm: 200, followerE1rm: 100 }), null);
  assert.ok(estimate1rm(100, 5) > 116 && estimate1rm(100, 5) < 117);
});

test("low readiness trims sets", () => {
  assert.deepEqual(readinessAdjustSets(4, 80), { sets: 4, note: null });
  assert.equal(readinessAdjustSets(4, 55).sets, 3);
  assert.equal(readinessAdjustSets(4, 30).sets, 2);
  assert.equal(readinessAdjustSets(1, 55).sets, 1);
});

test("buddy streak counts weeks both hit their own plan", () => {
  const now = new Date("2026-10-29T12:00:00Z"); // Thursday
  const w0 = weekKey(now), w1 = "2026-10-19", w2 = "2026-10-12", w3 = "2026-10-05";
  const a = { [w0]: 1, [w1]: 4, [w2]: 4, [w3]: 1 };
  const b = { [w0]: 3, [w1]: 3, [w2]: 3, [w3]: 3 };
  // a planned 4 (not yet hit this week), b planned 3. w1 and w2 both hit; w3 a missed.
  assert.equal(buddyStreakWeeks({ a, aPlanned: 4, b, bPlanned: 3, now }), 2);
  // Once a hits this week, it counts too.
  assert.equal(buddyStreakWeeks({ a: { ...a, [w0]: 4 }, aPlanned: 4, b, bPlanned: 3, now }), 3);
});

test("head-to-head is fair across strength levels", () => {
  assert.equal(planCompletion(2, 4), 50);
  assert.equal(planCompletion(5, 4), 100);
  assert.equal(planCompletion(3, null), 100);
  assert.equal(headToHeadScore(100, 0), 100);
  assert.equal(headToHeadScore(75, 5), 105);
});

test("nutrition portions follow the follower's own target with a floor", () => {
  assert.equal(portionFactor(2000, 2600), 1.3);
  assert.equal(portionFactor(2000, 800), CALORIE_FLOOR / 2000);
  assert.equal(portionFactor(1200, 4000), 2);
  assert.equal(nutritionAllowed(16), false);
  assert.equal(nutritionAllowed(null), true);
});

test("channel slugs and readiness", () => {
  assert.equal(normalizeSlug("  Kim K. Fit! "), "kim-k-fit");
  assert.equal(isValidSlug("kim-k-fit"), true);
  assert.equal(isValidSlug("studio"), false);
  assert.equal(isValidSlug("a"), false);
  assert.deepEqual(channelReadiness({ displayName: "Kim", slug: "kim", programId: 3 }), []);
  assert.equal(channelReadiness({ displayName: "", slug: "kim" }).length, 2);
  assert.equal(followIsLive("active"), true);
  assert.equal(followIsLive("canceled"), false);
});

import { liveIsActive, LIVE_MAX_HOURS, isValidSlug as validSlug } from "../shared/train-with";
test("live sessions end when ended or after the time limit", () => {
  const now = new Date("2026-10-29T18:00:00Z");
  assert.equal(liveIsActive({ startedAt: new Date(now.getTime() - 3_600_000), endedAt: null }, now), true);
  assert.equal(liveIsActive({ startedAt: new Date(now.getTime() - 3_600_000), endedAt: now }, now), false);
  assert.equal(liveIsActive({ startedAt: new Date(now.getTime() - (LIVE_MAX_HOURS + 1) * 3_600_000), endedAt: null }, now), false);
  assert.equal(liveIsActive(null, now), false);
  assert.equal(validSlug("live"), false);
});
