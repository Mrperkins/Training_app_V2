/**
 * WP2.3 — the active workout must survive real gym conditions:
 * a reload mid-session, an accidental double tap, and finishing.
 */
import { test, expect } from "@playwright/test";
import { json, register, uniqueEmail } from "./support";

test("reload mid-workout keeps logged sets; a double tap logs once", async ({ page }) => {
  await register(page, { email: uniqueEmail("rel"), firstName: "Rae", intent: "athlete" });
  await page.request.post("/api/profile", { data: { name: "Rae", sex: "female", age: 29, heightInches: 66, currentWeightLb: 150, goalType: "gain_muscle", pathway: "hypertrophy", daysPerWeek: 3, equipment: ["Full Gym"], onboardingCompleted: true } });
  const programs = await json<Array<{ id: number; name: string }>>(page.request, "/api/programs");
  const fb = programs.find(p => p.name === "Fundamentals Full Body")!;
  expect((await page.request.post("/api/user-programs", { data: { programId: fb.id, currentWeek: 1, currentDay: 1, isActive: true } })).ok()).toBeTruthy();

  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/weight/i).first().fill("95");
  await page.getByRole("button", { name: /log set 1\//i }).click();
  await expect(page.getByRole("button", { name: /log set 2\//i })).toBeVisible();

  // Accidental double tap on set 2.
  await page.getByPlaceholder(/weight/i).first().fill("95");
  const set2 = page.getByRole("button", { name: /log set 2\//i });
  await set2.dblclick();
  await expect(page.getByRole("button", { name: /log set 3\//i })).toBeVisible();

  const log = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  await expect.poll(async () => (await json<Array<{ completed: boolean; setNumber: number }>>(page.request, `/api/workout-logs/${log.id}/sets`)).filter(s => s.completed).map(s => s.setNumber).sort()).toEqual([1, 2]);

  // Phone locks / tab reloads mid-session.
  await page.reload();
  await expect(page.getByRole("button", { name: /log set 3\//i })).toBeVisible({ timeout: 30_000 });
  const again = await json<{ id: number }>(page.request, "/api/workout-logs/in-progress");
  expect(again.id).toBe(log.id); // resumed the same session, not a new one

  // Finish → exactly one completed session in history.
  await page.getByTestId("button-end-early").click();
  await page.getByRole("button", { name: /end now/i }).click();
  await expect.poll(async () => (await json<{ currentDay: number }>(page.request, "/api/active-program")).currentDay).toBe(2);
  const dash = await json<{ recentWorkouts: Array<{ totalSets: number }> }>(page.request, "/api/dashboard");
  expect(dash.recentWorkouts).toHaveLength(1);
  expect(dash.recentWorkouts[0].totalSets).toBe(2);
});
