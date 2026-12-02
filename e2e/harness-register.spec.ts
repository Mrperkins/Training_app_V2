/**
 * The sign-up helper every spec uses must not depend on render timing.
 * With slow API responses the chooser rendered after a one-shot visibility
 * check, the helper skipped it and timed out (seen as a Scenario B failure).
 */
import { test } from "@playwright/test";
import { register, uniqueEmail } from "./support";

test("register() waits for the first sign-up screen when the API is slow", async ({ page }) => {
  await page.route(/\/api\//, async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });
  await register(page, { email: uniqueEmail("slow"), firstName: "Rae", intent: "athlete" });
});
