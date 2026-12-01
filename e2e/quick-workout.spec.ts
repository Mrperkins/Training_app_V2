/** WP2.4 — Quick Workout against the real backend: build (no AI) → run → finish → history. */
import { test, expect } from "@playwright/test";
import { json, register, uniqueEmail } from "./support";

test("instant quick workout runs, saves performed sets, and shows in history", async ({ page }) => {
  await register(page, { email: uniqueEmail("qw"), firstName: "Quinn", intent: "athlete" });
  await page.request.post("/api/profile", { data: { name: "Quinn", sex: "male", age: 35, heightInches: 71, currentWeightLb: 190, goalType: "gain_muscle", pathway: "hypertrophy", daysPerWeek: 3, equipment: ["Dumbbells", "Bench"], onboardingCompleted: true } });

  await page.goto("/quick-workout");
  await expect(page.getByTestId("text-space-equipment")).toContainText("Dumbbells");
  await page.getByTestId("button-duration-20").click();
  await page.getByTestId("button-focus-upper").click();
  await page.getByTestId("button-generate").click();
  await expect(page.getByTestId("text-plan-name")).toContainText("20-min Upper body");
  // Nothing in the plan needs equipment this athlete doesn't have.
  const names = await page.locator("[data-testid^=row-plan-exercise-] >> div >> nth=0").allInnerTexts();
  expect(names.join(" ")).not.toMatch(/barbell|cable|machine|kettlebell/i);

  await page.getByTestId("button-start-workout").click();
  await page.getByTestId("input-weight-0-0").fill("40");
  await page.getByTestId("input-reps-0-0").fill("10");
  await page.getByTestId("button-log-set-0-0").click();
  await page.getByTestId("button-finish").click();
  await page.getByTestId("button-confirm-finish").click();
  await expect(page.getByTestId("text-done-title")).toBeVisible();
  await expect(page.getByText(/logged to your history/i)).toBeVisible();

  // Shows in Train history under its own name (no program needed), with the sets it logged.
  const dash = await json<{ recentWorkouts: Array<{ id: number; dayLabel: string; sessionType: string | null }> }>(page.request, "/api/dashboard");
  expect(dash.recentWorkouts[0]?.sessionType).toBe("micro");
  expect(dash.recentWorkouts[0]?.dayLabel).toContain("20-min Upper body");
  const log = await json<{ notes: string }>(page.request, `/api/workout-logs/${dash.recentWorkouts[0].id}`);
  expect(log.notes).toMatch(/40lb×10/);
  await page.goto("/train");
  await expect(page.getByText(/20-min Upper body/).first()).toBeVisible();
});
