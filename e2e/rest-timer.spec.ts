/**
 * Rest timer consistency (P2 Active Workout, WP2.3's last item; Session A
 * 2026-12-07).
 *
 * The rest timer counted down by subtracting one per `setInterval` tick and
 * kept its state only in the timer component. So:
 * 1. A locked phone or a background tab suspends or throttles timers: after a
 *    minute away the timer had barely moved, and the athlete rested far longer
 *    than the screen said. A rest that ended while she was away was still
 *    "running" when she came back.
 * 2. Reloading the page (or the app being killed) lost the rest entirely.
 * 3. Focus mode renders its own timer, so toggling it mid-rest restarted the
 *    rest from the full duration.
 *
 * The rest is now a deadline (`endsAt`) owned by the workout page, saved per
 * account and workout, and the display is derived from the wall clock.
 *
 * `page.clock.setSystemTime` moves the wall clock without firing timers:
 * that is what a locked phone looks like to a web page.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence } from "./support";

const display = (page: Page) => page.getByTestId("text-timer-display");

async function shownSeconds(page: Page): Promise<number> {
  const t = (await display(page).innerText()).trim();
  const m = t.match(/^(\d+):(\d{2})$/);
  if (!m) throw new Error(`unexpected timer text "${t}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Opens the logger and logs set 1 of the first exercise, which starts a rest. */
async function startRest(page: Page): Promise<number> {
  await athleteWithProgram(page);
  await page.goto("/workout");
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/weight/i).first().fill("100");
  await logSet1.click();
  await expect(page.getByTestId("rest-timer")).toBeVisible({ timeout: 15_000 });
  const start = await shownSeconds(page);
  expect(start, "a rest of a minute or more").toBeGreaterThanOrEqual(60);
  return start;
}

test("The rest timer keeps real time while the phone is locked", async ({ page }) => {
  await page.clock.install();
  const start = await startRest(page);

  // Phone locked for 45 s: no timer fires, the wall clock moves on.
  await page.clock.setSystemTime(Date.now() + 45_000);
  await page.waitForTimeout(1_500);
  const after = await shownSeconds(page);
  expect(after, `rest started at ${start}s; 45 s later it shows ${after}s`).toBeLessThanOrEqual(start - 44);
  expect(after).toBeGreaterThanOrEqual(start - 48);
});

test("A rest that ended while she was away is over when she comes back", async ({ page }) => {
  await page.clock.install();
  const start = await startRest(page);

  await page.clock.setSystemTime(Date.now() + (start + 30) * 1000);
  await page.waitForTimeout(1_500);
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
  // The next set is ready to log.
  await expect(page.getByRole("button", { name: /log set 2\//i })).toBeVisible();
});

test("Reloading mid-rest keeps the rest and its remaining time, including +15", async ({ page }) => {
  const start = await startRest(page);
  await page.getByTestId("button-timer-plus15").click();
  await expect.poll(() => shownSeconds(page)).toBeGreaterThan(start);
  await page.waitForTimeout(2_000);
  const before = await shownSeconds(page);

  await page.reload();
  await expect(page.getByTestId("rest-timer"), "rest survives a reload").toBeVisible({ timeout: 30_000 });
  const after = await shownSeconds(page);
  expect(after, `before reload ${before}s, after ${after}s (full rest is ${start + 15}s)`).toBeLessThanOrEqual(before);
  expect(after).toBeGreaterThanOrEqual(before - 15);
  await evidence(page, "rest-after-reload");
});

test("Toggling focus mode mid-rest doesn't restart the rest", async ({ page }) => {
  await page.clock.install();
  const start = await startRest(page);
  await page.clock.setSystemTime(Date.now() + 30_000);
  await page.waitForTimeout(1_500);
  const before = await shownSeconds(page);

  await page.getByRole("button", { name: /enter focus mode/i }).click();
  await expect(page.getByTestId("overlay-focus-mode")).toBeVisible();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  const inFocus = await shownSeconds(page);
  expect(inFocus, `rest started at ${start}s, was ${before}s before focus mode`).toBeLessThanOrEqual(before);
  expect(inFocus).toBeLessThanOrEqual(start - 25);
  await evidence(page, "rest-in-focus-mode");

  await page.getByTestId("button-exit-focus").click();
  const back = await shownSeconds(page);
  expect(back).toBeLessThanOrEqual(inFocus);
});

// Session B 2026-12-07: the timer clamps to the rest's length, so a clock set
// back (manual change, network time correction) froze it at full length until
// the wall clock caught up: 10 minutes back = 10 minutes at 2:00.
test("A clock set back mid-rest doesn't freeze the rest", async ({ page }) => {
  await page.clock.install();
  const start = await startRest(page);
  await page.clock.runFor(10_000);
  const before = await shownSeconds(page);
  expect(before).toBeLessThanOrEqual(start - 9);

  await page.clock.setSystemTime(Date.now() - 10 * 60_000);
  await page.clock.runFor(1_000);
  const atJump = await shownSeconds(page);
  expect(atJump, `was ${before}s before the clock went back, ${atJump}s after`).toBeLessThanOrEqual(before);
  await page.clock.runFor(5_000);
  const later = await shownSeconds(page);
  expect(later, `5 s after the jump it shows ${later}s (was ${atJump}s)`).toBeLessThanOrEqual(atJump - 4);

  // The corrected deadline is what a reload picks up.
  await page.reload();
  await expect(page.getByTestId("rest-timer")).toBeVisible({ timeout: 30_000 });
  expect(await shownSeconds(page)).toBeLessThanOrEqual(later);
});

test("The rest timer counts down in real time while the workout clock runs", async ({ page }) => {
  const start = await startRest(page);
  await page.waitForTimeout(6_000);
  const after = await shownSeconds(page);
  expect(after, `rest started at ${start}s; 6 s later it shows ${after}s`).toBeLessThanOrEqual(start - 5);
  expect(after).toBeGreaterThanOrEqual(start - 8);
});

test("Skipping a rest is remembered across a reload", async ({ page }) => {
  await startRest(page);
  await page.getByTestId("button-skip-timer").click();
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /log set 2\//i })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
});

// End-to-end guard only: the second athlete's workout has another log id, so
// this passes on the log-id check alone. Isolation by account (same log id,
// another owner) is covered by test/rest-timer.test.ts.
test("Another athlete on the same phone never inherits her rest", async ({ page }) => {
  await startRest(page);
  await page.request.post("/api/auth/logout");
  // A second athlete signs up on the same browser and opens her own workout.
  await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
});
