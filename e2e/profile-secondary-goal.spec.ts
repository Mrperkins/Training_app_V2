/**
 * P3 (Session A, 2026-12-24): she can set a secondary goal on Profile.
 *
 * `secondary_goal` has been stored since 2026-12-01 and is read by the AI
 * builder (her secondary goal's dose), every AI coach and coaching memory,
 * but on `main` `4a28a62` nothing in the app set it, and moving her main goal
 * onto her secondary goal left both the same ("maximal strength (secondary:
 * maximal strength)").
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type Profile = { trainingGoal: string | null; secondaryGoal: string | null; pathway: string | null; goalType: string | null };

const BASE = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 145, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
}

async function memoryGoal(page: Page): Promise<string> {
  const memory = await json<Array<{ key: string; value: string }>>(page.request, "/api/coaching-memory");
  return memory.find(m => m.key === "primary_goal")?.value ?? "";
}

for (const width of [320, 390]) {
  test(`a strength athlete adds endurance as a secondary goal, and it never equals her main goal @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await register(page, { email: uniqueEmail(`sgoal${width}`), firstName: "Rae", intent: "athlete" });
    const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Rae", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" } });
    expect(r.ok(), await r.text()).toBeTruthy();

    await page.goto("/profile");
    const row = page.getByTestId("row-secondary-goal");
    await expect(row.getByTestId("text-secondary-goal")).toHaveText("None", { timeout: 30_000 });
    await row.scrollIntoViewIfNeeded();
    await noHorizontalOverflow(page);
    await evidence(page, `secondary-goal-01-none-${width}`);

    await row.getByRole("button", { name: "Add a secondary goal" }).click();
    const sheet = page.getByTestId("sheet-secondary-goal");
    await expect(sheet).toBeVisible();
    // Her main goal is not offered; return to activity is a pathway's, not a choice here.
    await expect(sheet.getByTestId("button-secondary-goal-maximal_strength")).toHaveCount(0);
    await expect(sheet.getByTestId("button-secondary-goal-return_to_activity")).toHaveCount(0);
    await expect(sheet.getByTestId("button-secondary-goal-none")).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByTestId("button-save-secondary-goal")).toBeDisabled();
    // Each choice says what her plan does with it.
    await expect(sheet.getByTestId("button-secondary-goal-endurance")).toContainText("Kept at a maintenance dose; maximal strength leads (endurance work can blunt it).");
    await sheet.getByTestId("button-secondary-goal-endurance").click();
    await expect(sheet.getByTestId("button-secondary-goal-endurance")).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByTestId("button-save-secondary-goal")).toHaveText(/add endurance/i);
    await expect(sheet.getByTestId("button-save-secondary-goal")).toBeInViewport();
    await noHorizontalOverflow(page);
    await evidence(page, `secondary-goal-02-sheet-${width}`);

    const saved = page.waitForResponse(res => res.url().endsWith("/api/profile") && res.request().method() === "POST");
    await sheet.getByTestId("button-save-secondary-goal").click();
    const res = await saved;
    expect(res.ok(), await res.text()).toBeTruthy();
    // Only the secondary goal was sent.
    expect(Object.keys(res.request().postDataJSON() as object)).toEqual(["secondaryGoal"]);
    await expect(sheet).toBeHidden();
    await expect(row.getByTestId("text-secondary-goal")).toHaveText("Endurance");
    await expect(row.getByTestId("text-secondary-goal-note")).toHaveText("Kept at a maintenance dose; maximal strength leads (endurance work can blunt it).");
    await expect(page.getByTestId("text-training-goal")).toHaveText("Maximal strength");
    await noHorizontalOverflow(page);
    await evidence(page, `secondary-goal-03-saved-${width}`);

    const p1 = await json<Profile>(page.request, "/api/profile");
    expect([p1.trainingGoal, p1.secondaryGoal, p1.pathway]).toEqual(["maximal_strength", "endurance", "hypertrophy"]);
    // Her AI coach reads it at once (coaching memory refreshed on the change).
    await expect.poll(() => memoryGoal(page)).toContain("(secondary: endurance)");

    // Moving her main goal onto her secondary goal clears the secondary.
    const move = await page.request.post("/api/profile", { data: { trainingGoal: "endurance" } });
    expect(move.ok(), await move.text()).toBeTruthy();
    const p2 = await json<Profile>(page.request, "/api/profile");
    expect([p2.trainingGoal, p2.secondaryGoal]).toEqual(["endurance", null]);
    await expect.poll(() => memoryGoal(page)).not.toContain("secondary");
  });
}

test("on a clinical pathway there is no secondary goal to set", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page, { email: uniqueEmail("sgoalpp"), firstName: "Mia", intent: "athlete" });
  const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Mia", goalType: "maintain", trainingGoal: "hypertrophy", secondaryGoal: "endurance", pathway: "hypertrophy" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  // Then she moves onto the postpartum pathway (her stored goals are kept for later).
  const pp = await page.request.post("/api/profile", { data: { pathway: "postpartum", postpartumStartDate: new Date(Date.now() - 70 * 86_400_000).toISOString().slice(0, 10) } });
  expect(pp.ok(), await pp.text()).toBeTruthy();
  const p = await json<Profile>(page.request, "/api/profile");
  expect([p.pathway, p.secondaryGoal]).toEqual(["postpartum", "endurance"]);
  await page.goto("/profile");
  await expect(page.getByTestId("row-training-goal")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("row-secondary-goal")).toHaveCount(0);
  // Her AI coaches don't read one either while the pathway lasts (memory was
  // refreshed by the pathway move; on main it read "(secondary: endurance)").
  await expect.poll(() => memoryGoal(page)).toMatch(/return to activity/);
  expect(await memoryGoal(page)).not.toContain("secondary");
});
