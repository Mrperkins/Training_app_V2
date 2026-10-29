import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateMeter, allowanceFor, AI_ALLOWANCES, AI_FEATURES, CREDIT_PACKS, DAY_MS, WEEK_MS, limitMessage } from "../shared/ai-metering";

const NOW = Date.UTC(2026, 9, 19, 18, 0, 0);
const spend = (hoursAgo: number, credits = 1) => ({ at: NOW - hoursAgo * 3600_000, credits });

test("plan allowance is spent first", () => {
  const d = evaluateMeter({ allowance: { daily: 5, weekly: 15 }, planSpends: [spend(1), spend(2)], purchasedBalance: 50, now: NOW }, 1);
  assert.equal(d.allowed, true);
  assert.equal(d.source, "plan");
  assert.equal(d.daily.used, 2);
  assert.equal(d.daily.remaining, 3);
});

test("daily cap blocks, then purchased credits take over", () => {
  const spends = [1, 2, 3, 4, 5].map((h) => spend(h));
  const blocked = evaluateMeter({ allowance: { daily: 5, weekly: 15 }, planSpends: spends, purchasedBalance: 0, now: NOW }, 1);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.blockedBy, "daily");
  // Oldest spend was 5h ago → 1 credit frees up 19h from now.
  assert.equal(new Date(blocked.resetsAt!).getTime(), NOW - 5 * 3600_000 + DAY_MS);
  const paid = evaluateMeter({ allowance: { daily: 5, weekly: 15 }, planSpends: spends, purchasedBalance: 3, now: NOW }, 1);
  assert.equal(paid.allowed, true);
  assert.equal(paid.source, "purchased");
});

test("weekly cap blocks even with daily room, and rolls off after 7 days", () => {
  const spends = [30, 54, 78].map((h) => spend(h, 5)); // 15 credits over the last ~3 days
  const d = evaluateMeter({ allowance: { daily: 5, weekly: 15 }, planSpends: spends, purchasedBalance: 0, now: NOW }, 1);
  assert.equal(d.allowed, false);
  assert.equal(d.blockedBy, "weekly");
  assert.equal(new Date(d.resetsAt!).getTime(), NOW - 78 * 3600_000 + WEEK_MS);
  const later = evaluateMeter({ allowance: { daily: 5, weekly: 15 }, planSpends: spends, purchasedBalance: 0, now: NOW + WEEK_MS }, 1);
  assert.equal(later.allowed, true);
});

test("expensive features need enough room for their full cost", () => {
  const d = evaluateMeter({ allowance: { daily: 40, weekly: 150 }, planSpends: [spend(1, 35)], purchasedBalance: 5, now: NOW }, AI_FEATURES.program_build.credits);
  assert.equal(d.allowed, false); // 35 + 8 > 40 and only 5 purchased
  const ok = evaluateMeter({ allowance: { daily: 40, weekly: 150 }, planSpends: [spend(1, 35)], purchasedBalance: 8, now: NOW }, AI_FEATURES.program_build.credits);
  assert.equal(ok.source, "purchased");
});

test("old spends outside the week don't count", () => {
  const d = evaluateMeter({ allowance: { daily: 5, weekly: 15 }, planSpends: [spend(24 * 8, 100)], purchasedBalance: 0, now: NOW }, 1);
  assert.equal(d.allowed, true);
  assert.equal(d.weekly.used, 0);
});

test("allowances: tiers ordered, unknown tier falls back to free, coaches get coach allowance", () => {
  assert.deepEqual(allowanceFor("nonsense"), AI_ALLOWANCES.free);
  assert.deepEqual(allowanceFor("free", true), AI_ALLOWANCES.coach);
  assert.ok(AI_ALLOWANCES.starter.weekly < AI_ALLOWANCES.pro.weekly && AI_ALLOWANCES.pro.weekly < AI_ALLOWANCES.elite.weekly);
  for (const a of Object.values(AI_ALLOWANCES)) assert.ok(a.daily <= a.weekly);
});

test("packs get cheaper per credit as they grow", () => {
  const per = CREDIT_PACKS.map((p) => p.priceCents / p.credits);
  for (let i = 1; i < per.length; i++) assert.ok(per[i] < per[i - 1]);
});

test("limit message says the rest of the app still works", () => {
  assert.match(limitMessage("daily", null), /today's/);
  assert.match(limitMessage("weekly", new Date(NOW).toISOString()), /this week's[\s\S]*keeps working/);
});
