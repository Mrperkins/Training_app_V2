import { test } from "node:test";
import assert from "node:assert/strict";
import * as restTimer from "../shared/rest-timer";
import { adjustRest, isRestOver, loadRest, remainingSec, saveRest, startRest } from "../shared/rest-timer";

const T0 = 1_800_000_000_000;

function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    size: () => m.size,
  };
}

test("rest: remaining time follows the wall clock, however rarely it is read", () => {
  const r = startRest(T0, 120);
  assert.equal(remainingSec(r, T0), 120);
  assert.equal(remainingSec(r, T0 + 400), 120, "a part-second counts as a second left");
  // Phone locked for 45 s: one read afterwards is already right.
  assert.equal(remainingSec(r, T0 + 45_000), 75);
  assert.equal(remainingSec(r, T0 + 200_000), 0);
  assert.equal(isRestOver(r, T0 + 119_999), false);
  assert.equal(isRestOver(r, T0 + 120_000), true);
});

test("rest: a clock set backwards can't make the rest longer than it is", () => {
  const r = startRest(T0, 90);
  assert.equal(remainingSec(r, T0 - 60_000), 90);
});

test("rest: ±15 s moves the end and the shown length together, never below zero", () => {
  const r = startRest(T0, 60);
  const plus = adjustRest(r, 15, T0 + 10_000);
  assert.equal(plus.totalSec, 75);
  assert.equal(remainingSec(plus, T0 + 10_000), 65);
  const minus = adjustRest(r, -90, T0 + 10_000);
  assert.equal(remainingSec(minus, T0 + 10_000), 0);
  assert.equal(minus.totalSec, 0);
  assert.equal(isRestOver(minus, T0 + 10_000), true);
});

test("rest: saved per account and workout; survives a reload; nobody else gets it", () => {
  const s = memoryStore();
  const r = startRest(T0, 120);
  saveRest(s, "kai", 7, r);
  assert.deepEqual(loadRest(s, "kai", 7, T0 + 30_000), r);
  assert.equal(loadRest(s, "kai", 8, T0 + 30_000), null, "another workout");
  assert.equal(loadRest(s, "ana", 7, T0 + 30_000), null, "another account");
});

test("rest: an ended rest is not restored and is cleared; skipping clears it", () => {
  const s = memoryStore();
  saveRest(s, "kai", 7, startRest(T0, 60));
  assert.equal(loadRest(s, "kai", 7, T0 + 61_000), null);
  assert.equal(s.size(), 0);
  saveRest(s, "kai", 7, startRest(T0, 60));
  saveRest(s, "kai", 7, null);
  assert.equal(loadRest(s, "kai", 7, T0), null);
});

test("rest: corrupt or blocked storage never throws", () => {
  const s = memoryStore();
  s.setItem("aithos.rest.v1:kai", "{not json");
  assert.equal(loadRest(s, "kai", 7, T0), null);
  s.setItem("aithos.rest.v1:kai", JSON.stringify({ workoutLogId: 7, endsAt: "soon", totalSec: 60 }));
  assert.equal(loadRest(s, "kai", 7, T0), null);
  const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
  assert.doesNotThrow(() => saveRest(throwing, "kai", 7, startRest(T0, 60)));
  assert.equal(loadRest(throwing, "kai", 7, T0), null);
  assert.equal(loadRest(null, "kai", 7, T0), null);
});

// Session B 2026-12-07: a clock set back mid-rest froze the timer at its full
// length until the wall clock caught up (10 min back = 10 min stuck at 2:00).
test("rest: a clock set back mid-rest keeps counting down from where it was", () => {
  const followClockBack = (restTimer as Record<string, unknown>).followClockBack as
    | ((r: restTimer.RestState, prevNow: number, now: number) => restTimer.RestState)
    | undefined;
  assert.equal(typeof followClockBack, "function", "shared/rest-timer exports followClockBack");
  const r = startRest(T0, 120);
  // 30 s in (90 s left), the clock jumps back 10 minutes.
  const prevNow = T0 + 30_000;
  const now = prevNow - 600_000;
  const shifted = followClockBack!(r, prevNow, now);
  assert.equal(remainingSec(shifted, now), 90, "still 90 s left right after the jump");
  assert.equal(remainingSec(shifted, now + 5_000), 85, "and it keeps counting down");
  assert.equal(shifted.totalSec, 120, "the rest's length is unchanged");
  // Time moving forward (or a locked phone) is not a clock change.
  assert.equal(followClockBack!(r, prevNow, prevNow + 45_000), r);
  assert.equal(followClockBack!(r, prevNow, prevNow), r);
});

test("rest: a saved rest never has more left than its length (clock set back before a reload)", () => {
  const s = memoryStore();
  // Saved when the clock read 10 minutes ahead; it has since been corrected.
  saveRest(s, 7, 42, startRest(T0 + 600_000, 120));
  const loaded = loadRest(s, 7, 42, T0);
  assert.ok(loaded, "still a running rest");
  assert.equal(remainingSec(loaded!, T0), 120);
  assert.equal(remainingSec(loaded!, T0 + 30_000), 90, "counts down at once instead of sitting at 2:00 for 10 minutes");
});
