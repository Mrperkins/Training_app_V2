/** Wearables are off until syncing is reliable (founder, 2026-12-25): shared/features.ts. */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, evidence } from "./support";
import { WEARABLES_ENABLED } from "../shared/features";

const WORDS = /wearable|garmin|whoop|\boura\b|withings|strava|fitbit|apple health/i;

test("nothing in the athlete app or on the landing page offers a wearable", async ({ page }) => {
  test.skip(WEARABLES_ENABLED, "wearables are on");
  await page.goto("/");
  await expect(page.getByRole("button", { name: /get started/i }).first()).toBeVisible({ timeout: 20_000 });
  await evidence(page, "wearables-off-01-landing", { fullPage: true });
  // The FAQ answers the question without promising it.
  const text = (await page.locator("body").innerText()).replace(/Not yet\. You log[^\n]*/i, "");
  expect(text).not.toMatch(WORDS);

  await athleteWithProgram(page);
  for (const path of ["/", "/recovery-hub", "/sleep", "/settings", "/profile", "/inbox"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(await page.locator("body").innerText(), path).not.toMatch(WORDS);
  }
  await page.goto("/connections");
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.post("/api/wearables/garmin/connect", { data: {} })).status()).toBe(503);
});
