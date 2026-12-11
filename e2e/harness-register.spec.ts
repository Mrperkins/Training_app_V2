/**
 * The sign-up helper every spec uses must not depend on render timing.
 * With slow API responses the chooser rendered after a one-shot visibility
 * check, the helper skipped it and timed out (seen as a Scenario B failure).
 */
import { test, expect } from "@playwright/test";
import { register, uniqueEmail } from "./support";

test("register() waits for the first sign-up screen when the API is slow", async ({ page }) => {
  await page.route(/\/api\//, async route => { await new Promise(r => setTimeout(r, 1500)); await route.continue(); });
  await register(page, { email: uniqueEmail("slow"), firstName: "Rae", intent: "athlete" });
});

// The sign-up race spec creates 8 accounts in the same millisecond. With a
// timestamp plus 4 random digits, two of them shared an email about 3% of runs
// (one register → 500 on main, 2026-12-11), failing CI for a reason that had
// nothing to do with the change under test.
test("uniqueEmail never repeats, even within one millisecond", () => {
  const emails = Array.from({ length: 2000 }, () => uniqueEmail("same-ms"));
  expect(new Set(emails).size).toBe(emails.length);
});
