/** The price of one session with a coach (shared/coach-session-price.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionPriceFrom, sessionPriceLabel } from "../shared/coach-session-price.ts";

const single = (priceCents: number) => ({ kind: "single", cadence: "per_session", priceCents, isActive: true });
const pack = (priceCents: number) => ({ kind: "pack", cadence: "per_pack", priceCents, isActive: true });
const monthly = (priceCents: number) => ({ kind: "monthly", cadence: "per_month", priceCents, isActive: true });

test("a free single session is free, not another package's price (Session B on #84)", () => {
  assert.equal(sessionPriceFrom([single(0), pack(40000)], 9000), 0);
  assert.equal(sessionPriceFrom([pack(40000), single(0)], null), 0);
});

test("her single session is the price; then the profile rate; then a per-session package", () => {
  assert.equal(sessionPriceFrom([single(8000), pack(40000)], 9000), 8000);
  assert.equal(sessionPriceFrom([pack(40000)], 9000), 9000);
  assert.equal(sessionPriceFrom([{ kind: "custom", cadence: "per_session", priceCents: 6000 }, pack(40000)], null), 6000);
});

test("a pack or a monthly plan is never the price of one session", () => {
  assert.equal(sessionPriceFrom([pack(40000), monthly(20000)], null), null);
  assert.equal(sessionPriceFrom([], null), null);
  assert.equal(sessionPriceFrom([], 0), null); // an unset profile rate
});

test("an inactive single session doesn't count", () => {
  assert.equal(sessionPriceFrom([{ ...single(0), isActive: false }], 9000), 9000);
});

test("labels", () => {
  assert.equal(sessionPriceLabel(0), "Free session");
  assert.equal(sessionPriceLabel(8000), "$80 a session");
  assert.equal(sessionPriceLabel(null), null);
});
