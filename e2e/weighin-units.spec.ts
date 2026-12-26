/**
 * Session B 2026-12-26. The Body Composition weigh-in field is labelled in her
 * unit, but the number was stored as pounds: a kg athlete's "80" (kg) was
 * saved as 80 lb and shown back as 36.3 kg. #84 copies a new weigh-in into her
 * current weight, which her targets read, so the error would spread there.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, json } from "./support";

async function weighIn(page: Page, value: string) {
  await page.goto("/body");
  await page.getByTestId("button-hero-checkin-due").or(page.getByTestId("button-overview-checkin-cta")).first().click({ timeout: 20_000 });
  await page.getByTestId("input-weight").fill(value);
  for (let i = 0; i < 8; i++) {
    const submit = page.getByTestId("button-submit-no-photos").or(page.getByTestId("button-submit-checkin")).first();
    if (await submit.isVisible().catch(() => false)) { await submit.click(); break; }
    await page.getByTestId("button-step-next").click();
  }
  await expect(page.getByTestId("icon-checkin-success")).toBeVisible({ timeout: 15_000 });
}

const latestWeight = async (page: Page) =>
  (await json<Array<{ weight: number | null }>>(page.request, "/api/body-composition"))[0]?.weight;

test("a kg athlete's weigh-in is stored as the weight she typed, in kg", async ({ page }) => {
  await athleteWithProgram(page);
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  await weighIn(page, "80");
  const lb = await latestWeight(page);
  expect(lb, "80 kg is about 176.4 lb").toBeGreaterThan(176);
  expect(lb!).toBeLessThan(176.6);
  // Shown back to her as 80 kg.
  await page.getByTestId("button-success-overview").click();
  await expect(page.getByText("80.0").first()).toBeVisible();
});

test("a lb athlete's weigh-in is unchanged", async ({ page }) => {
  await athleteWithProgram(page);
  await weighIn(page, "180");
  expect(await latestWeight(page)).toBe(180);
});
