/**
 * Today as the athlete's command centre (founder P2): it must say what to do
 * now, ask for the one input that would change the plan, and show what the
 * plan changed and why — from the real backend.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence } from "./support";

// E2E_TAG=before captures the old screen for comparison; the new-UI
// checks are soft so the capture still runs end to end (and still fails).
const tag = process.env.E2E_TAG ?? "after";

test("Today asks for a check-in, then shows the adjusted plan and why", async ({ page }) => {
  await athleteWithProgram(page);

  // Morning, nothing logged: the session is the full plan and Today asks
  // for the 30-second check-in that sets today's load.
  await page.goto("/");
  await expect(page.getByTestId("card-today-session")).toBeVisible();
  await evidence(page, `today-${tag}-1-morning`, { fullPage: true });
  await expect.soft(page.getByTestId("card-today-checkin")).toBeVisible();
  await expect.soft(page.getByTestId("chip-today-directive")).toHaveText(/Full session/);
  await expect.soft(page.getByTestId("text-today-session-meta")).toContainText(/~\d+ min/);

  // Rough night reported → the plan becomes a deload and Today explains it.
  const ci = await page.request.post("/api/daily-check-ins", {
    data: { sleepHours: 4, stressLevel: 5, sorenessLevel: 5, mood: 1, energy: 1 },
  });
  expect(ci.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId("card-today-session")).toBeVisible();
  await evidence(page, `today-${tag}-2-after-checkin`, { fullPage: true });
  await expect.soft(page.getByTestId("card-today-checkin")).toHaveCount(0);
  await expect.soft(page.getByTestId("chip-today-directive")).toHaveText(/Deload/);
  await expect.soft(page.getByTestId("text-today-adjustment")).toContainText(/21 → 14/);
  await expect.soft(page.getByTestId("text-today-adjustment")).toContainText(/Why/);

  // The plan's primary action opens the adjusted session, which repeats
  // what changed and why at the point of lifting.
  await page.getByTestId("button-begin-session").click();
  await expect(page).toHaveURL(/\/workout/);
  await expect(page.getByTestId("banner-session-adjusted")).toBeVisible();
  await evidence(page, `workout-${tag}-1-deload`, { fullPage: false });
  const wOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(wOverflow, "workout screen overflows horizontally at 390px").toBeLessThanOrEqual(0);
  await page.goto("/");

  // Narrowest supported phone: nothing overflows horizontally.
  await page.setViewportSize({ width: 320, height: 720 });
  await evidence(page, `today-${tag}-3-320px`, { fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(overflow).toBeLessThanOrEqual(0);
});
