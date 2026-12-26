/**
 * Session B 2026-12-26, on #80 (A's ask 1). The onboarding secondary-goal step
 * states each choice's dose ("Trained alongside…", "Kept at a maintenance
 * dose…") in `t4`. On the light skins `t4` is 2.0–2.6:1 against the card,
 * below WCAG AA's 4.5:1 for 11 px text. The dose line now uses `t2`.
 */
import { test, expect, type Page } from "@playwright/test";
import { register, uniqueEmail } from "./support";

/**
 * Contrast of an element's text against what is behind it: every background
 * from the page down to the element, composited (a selected card is a
 * translucent accent tint), with the text colour composited on top.
 */
async function contrastOf(page: Page, testId: string): Promise<number> {
  return page.getByTestId(testId).evaluate((el) => {
    const layers: string[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) layers.unshift(getComputedStyle(node).backgroundColor);
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (colors: string[]) => {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1, 1);
      for (const c of colors) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
      return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    };
    const bg = paint(layers);
    const fg = paint([...layers, getComputedStyle(el).color]);
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  });
}

test("light skin, 320 px: the secondary-goal dose lines meet AA contrast", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await register(page, { email: uniqueEmail("contrast"), firstName: "Lee", intent: "athlete" });
  expect((await page.request.patch("/api/me/preferences", { data: { themePreference: "light" } })).ok()).toBeTruthy();
  await page.goto("/profile");
  const cont = page.getByTestId("button-onboarding-continue");
  const step = page.getByTestId("text-onboarding-step-title");
  await expect(step).toHaveText(/call you/i, { timeout: 30_000 });
  await cont.click();
  await page.getByTestId("card-onboarding-sex-female").click();
  await cont.click();
  await expect(step).toHaveText(/basics/i);
  await cont.click();
  await page.getByTestId("card-onboarding-goal-gain_muscle").click();
  await cont.click();
  await page.getByTestId("card-onboarding-experience-intermediate").click();
  await cont.click();
  await expect(step).toHaveText(/how often/i);
  await cont.click();
  await expect(step).toHaveText(/secondary goal/i);
  expect(await page.evaluate(() => document.documentElement.classList.contains("dark")), "light skin applied").toBe(false);

  for (const id of ["text-onboarding-secondary-note-none", "text-onboarding-secondary-note-endurance", "text-onboarding-secondary-calories-fat_loss"]) {
    const ratio = await contrastOf(page, id);
    expect(ratio, `${id} contrast ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
  }
});
