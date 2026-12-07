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
import { athleteWithProgram, evidence } from "./support";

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
