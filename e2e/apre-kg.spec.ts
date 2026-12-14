/**
 * The APRE panel in the real logger, for a kilogram athlete (Session B,
 * 2026-12-14; #56 covered the engine with unit tests only).
 *
 * 60 kg × 6, 6, then 9 on the anchor (Set 3) of an APRE-6 back squat:
 * Set 4 is 65 kg ("+5 kg"); 62.5 kg × 8 on Set 4 gives 67.5 kg next session.
 * On `main` `c94ad53` the next-session reason read "8 reps on the anchor
 * set" under "Anchor: Set 3", where she did 9: the 8 were on Set 4.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

async function apreKgAthlete(page: Page) {
  const { day1 } = await athleteWithProgram(page);
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const [row] = await json<Array<{ exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const prog = await page.request.post("/api/custom-program", {
    data: { name: "APRE squat", daysPerWeek: 1, totalWeeks: 4, days: [{ dayNumber: 1, exercises: [{ exerciseId: row.exerciseId, sets: 4, reps: "6", rpe: 8, orderIndex: 0, progressionMode: "apre-6" }] }] },
  });
  expect(prog.ok(), await prog.text()).toBeTruthy();
  const { id } = await prog.json() as { id: number };
  const up = await page.request.post("/api/user-programs", { data: { programId: id, currentWeek: 1, currentDay: 1, isActive: true } });
  expect(up.ok(), await up.text()).toBeTruthy();
}

async function logSet(page: Page, kg: string, reps: string, n: number) {
  await page.locator('[data-testid^="input-weight-"]').first().fill(kg);
  await page.locator('[data-testid^="input-reps-"]').first().fill(reps);
  await page.getByRole("button", { name: new RegExp(`log set ${n}/`, "i") }).click();
  await expect(page.locator('[data-testid^="row-completed-set-"]').nth(n - 1)).toBeVisible();
  const skip = page.getByTestId("button-skip-timer").last();
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

test("APRE for a kg athlete: kg plate loads and kg changes; the Set 4 reason names Set 4", async ({ page }) => {
  await apreKgAthlete(page);
  await page.goto("/workout");
  await expect(page.locator('[data-testid^="input-weight-"]').first()).toBeVisible({ timeout: 30_000 });
  await logSet(page, "60", "6", 1);
  await logSet(page, "60", "6", 2);
  await logSet(page, "60", "9", 3);

  const set4 = page.locator('[data-testid^="text-apre-set4-"]');
  await expect(set4).toHaveText(/Set 4 → 65 kg\s*\(\+5 kg · increase sm\)/, { timeout: 15_000 });
  await expect(set4).not.toContainText("lb");
  await expect(page.getByText("9 reps on the anchor set — above target reps for APRE-6. +5 kg (lower increment).")).toBeVisible();

  await logSet(page, "62.5", "8", 4);
  const next = page.locator('[data-testid^="text-apre-nextweek-"]');
  await expect(next).toHaveText(/Use 67\.5 kg\s*\(\+5 kg · increase sm\)/, { timeout: 15_000 });
  await expect(page.getByText("8 reps on set 4 — above target reps for APRE-6. +5 kg (lower increment).")).toBeVisible();
  await expect(page.getByText(/8 reps on the anchor set/)).toHaveCount(0);
  await next.scrollIntoViewIfNeeded();
  // No sideways scroll on her phone with the panel open.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await evidence(page, "apre-kg-panel");
});
