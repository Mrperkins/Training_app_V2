/**
 * Flagship athlete journey against the real backend:
 * sign up → onboard → today → choose a program → log a workout →
 * history/progress reflects it → next session advanced.
 */
import { test, expect } from "@playwright/test";
import { completeAthleteOnboarding, evidence, json, register, uniqueEmail } from "./support";

test("new athlete: onboarding → program → workout → history", async ({ page }) => {
  const email = uniqueEmail("athlete");
  await register(page, { email, firstName: "Ava", intent: "athlete" });

  await completeAthleteOnboarding(page, { name: "Ava", goal: "gain_muscle", equipment: ["dumbbells", "bench", "pull-up-bar"] });

  // Today recommends a plan the athlete can actually run with their kit.
  await expect(page.getByText(/recommended for you/i)).toBeVisible();
  await expect(page.getByText("Home Dumbbell Builder").first()).toBeVisible();
  await evidence(page, "athlete-01-home-after-onboarding");
  const profile = await json<{ onboardingCompleted: boolean; equipment: string[]; pathway: string }>(page.request, "/api/profile");
  expect(profile.onboardingCompleted).toBe(true);
  expect(profile.equipment).toEqual(expect.arrayContaining(["Dumbbells", "Bench", "Pull-up Bar"]));
  expect(profile.pathway).toBe("hypertrophy");

  // Program library: the home-dumbbell template fits this athlete's kit.
  await page.goto("/programs");
  await page.getByTestId("filter-programs-fits").click();
  const card = page.getByText("Home Dumbbell Builder", { exact: true });
  await expect(card).toBeVisible();
  await evidence(page, "athlete-02-programs-fit-my-kit");
  await card.click();
  await page.getByRole("button", { name: /start program/i }).click();
  await expect.poll(async () => (await json<{ programId: number } | null>(page.request, "/api/active-program"))?.programId ?? null).not.toBeNull();
  const active = await json<{ id: number; programId: number; currentDay: number; currentWeek: number }>(page.request, "/api/active-program");
  expect(active.currentDay).toBe(1);

  // Train → today's session → log two sets → finish.
  await page.goto("/workout");
  const log = page.getByRole("button", { name: /log set 1\//i });
  await expect(log).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/weight/i).first().fill("35");
  await log.click();
  await expect(page.getByRole("button", { name: /log set 2\//i })).toBeVisible();
  await page.getByPlaceholder(/weight/i).first().fill("35");
  // The logger saves after the tap; wait for set 2's save to land before
  // reading the server (CI read /sets first once: 1 of 2 on #58).
  const set2Saved = page.waitForResponse(r => r.url().endsWith("/api/set-logs") && r.request().method() === "POST" && (r.request().postDataJSON() as { setNumber?: number })?.setNumber === 2);
  await page.getByRole("button", { name: /log set 2\//i }).click();
  expect((await set2Saved).ok()).toBe(true);

  // Sets are persisted server-side as they are logged.
  const inProgress = await json<{ id: number } | null>(page.request, "/api/workout-logs/in-progress");
  expect(inProgress).not.toBeNull();
  const sets = await json<Array<{ weight: number; completed: boolean }>>(page.request, `/api/workout-logs/${inProgress!.id}/sets`);
  expect(sets.filter(s => s.completed)).toHaveLength(2);

  await evidence(page, "athlete-03-workout-two-sets");
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();

  // Program advanced to day 2 and the session shows in history.
  await expect.poll(async () => (await json<{ currentDay: number }>(page.request, "/api/active-program")).currentDay).toBe(2);
  const dash = await json<{ recentWorkouts: Array<{ id: number; totalSets: number }> }>(page.request, "/api/dashboard");
  expect(dash.recentWorkouts[0]?.totalSets).toBe(2);

  await page.goto("/train");
  await expect(page.getByText(/recent sessions/i)).toBeVisible();
  await page.getByText(/recent sessions/i).scrollIntoViewIfNeeded();
  await evidence(page, "athlete-04-train-history");
});
