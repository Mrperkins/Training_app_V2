/**
 * Warm-up collapse (P2 Active Workout; Session A 2026-12-07).
 *
 * The warm-up checklist (8 rows) stayed fully open on the first exercise for
 * the whole of it. After her first working set the rest timer and the set she
 * was on sat below the fold on a phone, under a list she had finished with.
 * Now the list folds to one row ("Warm-up · 3/8 done") once she logs a working
 * set or ticks every item; a tap opens it again with her ticks intact.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json } from "./support";

async function openLogger(page: Page) {
  await athleteWithProgram(page);
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("card-warmup")).toBeVisible();
}

test("After her first working set the warm-up folds away and the rest timer is on screen", async ({ page }) => {
  await openLogger(page);
  await page.getByTestId("label-warmup-0").click();
  await page.getByTestId("label-warmup-1").click();
  await expect(page.getByTestId("checkbox-warmup-1")).toBeChecked();

  await page.getByPlaceholder(/weight/i).first().fill("100");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.getByTestId("rest-timer")).toBeVisible({ timeout: 15_000 });

  await expect(page.getByTestId("checkbox-warmup-0")).toHaveCount(0);
  const row = page.getByTestId("button-expand-warmup");
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("text-warmup-progress")).toHaveText(/^2\/\d+ done$/);
  // Without scrolling, the timer is in view on a 390 × 844 phone.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId("text-timer-display")).toBeInViewport();
  await evidence(page, "warmup-collapsed-after-set");

  // Tap to open: her ticks are still there; Hide folds it again.
  await row.click();
  // Focus moves to the control that replaced the one she pressed.
  await expect(page.getByTestId("button-collapse-warmup")).toBeFocused();
  await expect(page.getByTestId("checkbox-warmup-0")).toBeChecked();
  await expect(page.getByTestId("checkbox-warmup-1")).toBeChecked();
  await expect(page.getByTestId("checkbox-warmup-2")).not.toBeChecked();
  await page.getByTestId("button-collapse-warmup").click();
  await expect(page.getByTestId("checkbox-warmup-0")).toHaveCount(0);
  await expect(page.getByTestId("button-expand-warmup")).toBeFocused();

  // A reload keeps it folded (a set is logged) and keeps the ticks.
  await page.reload();
  await expect(page.getByTestId("button-expand-warmup")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("text-warmup-progress")).toHaveText(/^2\/\d+ done$/);
});

test("Ticking every warm-up item folds the list", async ({ page }) => {
  await openLogger(page);
  const boxes = page.locator('[data-testid^="label-warmup-"]');
  const n = await boxes.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 0; i < n; i++) await page.getByTestId(`label-warmup-${i}`).click();
  await expect(page.getByTestId("text-warmup-progress")).toHaveText(`${n}/${n} done`);
  await expect(page.getByTestId("checkbox-warmup-0")).toHaveCount(0);
});

test("The warm-up stays open until she starts working sets", async ({ page }) => {
  await openLogger(page);
  await page.getByTestId("label-warmup-0").click();
  await expect(page.getByTestId("checkbox-warmup-0")).toBeChecked();
  await expect(page.getByTestId("checkbox-warmup-1")).toBeVisible();
  await expect(page.getByTestId("button-expand-warmup")).toHaveCount(0);
});

// P2 before/after pass (2026-12-14): with the warm-up open, the first set's
// Log button was below the fold on a 390 × 844 phone. The 32 px rows (a11y,
// #37) plus an 8 px gap made the eight-item list ~100 px taller than before,
// so the screen she opens to had no way to log a set without scrolling.
test("Opening a session: the warm-up is open and Log Set 1 is on the first screen at 390 × 844", async ({ page }) => {
  const { day1 } = await athleteWithProgram(page);
  // A returning athlete: last session's best set is shown above the logger too.
  const [row] = await json<Array<{ id: number; exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const { id } = await (await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } })).json() as { id: number };
  for (let n = 1; n <= 3; n++) {
    expect((await page.request.post("/api/set-logs", { data: { workoutLogId: id, programExerciseId: row.id, exerciseId: row.exerciseId, setNumber: n, weight: 100, reps: 10, rpe: 7, completed: true } })).ok()).toBeTruthy();
  }
  expect((await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  await page.goto("/workout");
  await expect(page.getByTestId("text-last-session").or(page.getByText(/last session · best set/i)).first()).toBeVisible({ timeout: 30_000 });
  const logSet1 = page.getByRole("button", { name: /log set 1\//i });
  await expect(logSet1).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("card-warmup")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const box = (await logSet1.boundingBox())!;
  expect(box.y + box.height, "Log Set 1 bottom edge vs the 844 px viewport").toBeLessThanOrEqual(844);
  // Rows stay real tap targets (WCAG 2.2 target size ≥ 24 px).
  const rows = page.locator('[data-testid^="label-warmup-"]');
  for (let i = 0; i < await rows.count(); i++) expect((await rows.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await evidence(page, "logger-first-screen-warmup-open");
});
