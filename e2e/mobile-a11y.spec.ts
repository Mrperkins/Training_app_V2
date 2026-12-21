/**
 * Small-phone layout and accessible names on primary athlete screens.
 * 320px is the narrowest width in MASTER_EXECUTION_PLAN WP1.2.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence } from "./support";

test("Profile goal row fits at 320px and its edit control is named", async ({ page }) => {
  await athleteWithProgram(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/profile");
  const edit = page.getByTestId("button-edit-goal");
  await expect(edit).toBeVisible({ timeout: 20_000 });
  await expect(edit).toHaveAccessibleName(/edit calorie goal/i);
  // Nothing on the page scrolls sideways, and the edit control is fully on screen.
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  expect(scrollWidth, "horizontal overflow at 320px").toBeLessThanOrEqual(clientWidth);
  const box = (await edit.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await page.getByTestId("card-goal").scrollIntoViewIfNeeded();
  await evidence(page, "profile-goal-320", { fullPage: false });
});

test("Workout warm-up items and the voice toggle have accessible names; each item's row is a large tap target", async ({ page }) => {
  await athleteWithProgram(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/workout");
  const first = page.getByTestId("checkbox-warmup-0");
  await expect(first).toBeVisible({ timeout: 20_000 });
  const boxes = page.locator('[data-testid^="checkbox-warmup-"]');
  const n = await boxes.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(boxes.nth(i)).toHaveAccessibleName(/\S/);
  await expect(page.getByTestId("button-toggle-voice")).toHaveAccessibleName(/voice/i);

  // Tapping the item's text (not the 16px box) checks it: the row is the target, ≥ 24px tall (WCAG 2.2 2.5.8).
  const label = page.getByTestId("label-warmup-0");
  expect((await label.boundingBox())!.height).toBeGreaterThanOrEqual(24);
  await label.click();
  await expect(first).toHaveAttribute("data-state", "checked");
  await evidence(page, "workout-warmup-320", { fullPage: false });
});
