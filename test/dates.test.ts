import { test } from "node:test";
import assert from "node:assert/strict";
import { asDate } from "../client/src/lib/dates";

test("a bare calendar date stays on its own day in any time zone", () => {
  const d = asDate("2026-10-19");
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 9);
  assert.equal(d.getDate(), 19);
});

test("timestamps and Date objects pass through unchanged", () => {
  const iso = "2026-10-19T03:00:00.000Z";
  assert.equal(asDate(iso).getTime(), new Date(iso).getTime());
  const now = new Date();
  assert.equal(asDate(now).getTime(), now.getTime());
  assert.equal(asDate(0).getTime(), 0);
});
