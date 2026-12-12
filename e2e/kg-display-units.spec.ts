/**
 * Session B 2026-12-12 (evaluation of #52). #52 lets an athlete who chose
 * kilograms type kilograms in the logger. Driving her session past the logger
 * showed other screens still printing her loads in pounds:
 *
 *  - Progress → Personal records: her 62.5 kg squat read "138 lb";
 *  - Train → Recent sessions: the session volume read "2,012 lb";
 *  - the workout summary's "Volume by muscle" printed the pound total
 *    ("2,012") with no unit, under a header that says "912 kg".
 *
 * Every load she sees is in her unit (storage stays in pounds).
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, json } from "./support";

type StoredSet = { setNumber: number; weight: number | null; reps: number | null; completed: boolean };

async function logSquatInKg(page: Page) {
  await athleteWithProgram(page);
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  const weight = page.locator('[data-testid^="input-weight-"]').first();
  const reps = page.locator('[data-testid^="input-reps-"]').first();
  for (const [i, kg] of ["62.5", "60", "60"].entries()) {
    await weight.fill(kg);
    await reps.fill("5");
    await page.getByRole("button", { name: new RegExp(`log set ${i + 1}/`, "i") }).click();
    const skip = page.getByTestId("button-skip-timer").last();
    if (await skip.isVisible().catch(() => false)) await skip.click();
  }
  await expect.poll(async () => (await json<StoredSet[]>(page.request, `/api/workout-logs/${log.id}/sets`)).filter(s => s.completed).length).toBe(3);
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect(page.getByTestId("screen-comprehensive-summary")).toBeVisible({ timeout: 30_000 });
}

test("A kilogram athlete reads her loads in kg on the summary, Progress and Train", async ({ page }) => {
  await logSquatInKg(page);
  // 62.5×5 + 60×5 + 60×5 = 912.5 kg (2,011.7 lb).
  const volumeKg = (62.5 + 60 + 60) * 5;

  // Summary → Volume by muscle: kilograms, with the unit.
  const muscleRow = page.locator('[data-testid^="row-muscle-"]').first();
  await expect(muscleRow).toBeVisible({ timeout: 15_000 });
  const rowText = (await muscleRow.innerText()).replace(/\s+/g, " ");
  const m = rowText.match(/([\d,]+) kg/);
  expect(m, `volume-by-muscle row reads "${rowText}"`).not.toBeNull();
  expect(Math.abs(Number(m![1].replace(/,/g, "")) - volumeKg)).toBeLessThanOrEqual(1);

  // Progress → Personal records: 62.5 kg, not 138 lb.
  await page.goto("/progress");
  await expect(page.getByText("Personal records", { exact: true })).toBeVisible({ timeout: 30_000 });
  const progress = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  expect(progress).toMatch(/Back Squat .*?62\.5 kg/);
  expect(progress).not.toMatch(/\d\s?lbs?\b/);

  // Train → Recent sessions: the session volume in kg.
  await page.goto("/train");
  await expect(page.getByText("Recent sessions", { exact: true })).toBeVisible({ timeout: 30_000 });
  const train = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const v = train.match(/([\d,]+) kg/);
  expect(v, "recent session volume in kg").not.toBeNull();
  expect(Math.abs(Number(v![1].replace(/,/g, "")) - volumeKg)).toBeLessThanOrEqual(1);
  expect(train).not.toMatch(/\d\s?lbs?\b/);
});

test("A pound athlete's Progress and summary still read pounds", async ({ page }) => {
  await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-testid^="input-weight-"]').first().fill("135");
  await page.locator('[data-testid^="input-reps-"]').first().fill("5");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect(page.getByTestId("screen-comprehensive-summary")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-testid^="row-muscle-"]').first()).toContainText("675 lb", { timeout: 15_000 });
  await page.goto("/progress");
  await expect(page.getByText("Personal records", { exact: true })).toBeVisible({ timeout: 30_000 });
  expect((await page.locator("body").innerText()).replace(/\s+/g, " ")).toMatch(/Back Squat .*?135 lb/);
});
