/**
 * An API error must not take a whole screen down. Hand-written query
 * functions used to parse any response body, so a 401/429/500 `{ message }`
 * reached code that expects a list and the page crashed to "Something went
 * wrong" ("s.map is not a function", "object is not iterable"). They now go
 * through `fetchJson`, which throws on an error status, so the query errors
 * and the screen renders its empty state.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram } from "./support";

const failing = (status: number) => ({ status, contentType: "application/json", body: JSON.stringify({ message: "Simulated failure" }) });

test("Schedule survives failing reschedule-overrides and workout-log requests", async ({ page }) => {
  await athleteWithProgram(page);
  await page.route(/\/api\/training-reschedule-overrides/, r => r.fulfill(failing(500)));
  await page.route(/\/api\/user-programs\/\d+\/workout-logs/, r => r.fulfill(failing(429)));
  await page.goto("/schedule");
  await page.waitForTimeout(2500);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
});

test("Clean sport survives a failing WADA-checks request", async ({ page }) => {
  await athleteWithProgram(page);
  await page.route(/\/api\/supplements\/wada-checks/, r => r.request().method() === "GET" ? r.fulfill(failing(401)) : r.continue());
  await page.goto("/clean-sport");
  await expect(page.getByTestId("page-clean-sport")).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
});
