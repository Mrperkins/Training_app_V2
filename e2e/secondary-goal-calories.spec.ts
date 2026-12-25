/**
 * P3 (Session A, 2026-12-25): the secondary-goal sheet states the calorie
 * trade-off, and states it truthfully.
 *
 * On `main` `9c2a4d5` the sheet showed only the training trade-off. A
 * hypertrophy athlete adding body-fat reduction read "Kept at a maintenance
 * dose; hypertrophy leads (body-fat reduction work can blunt it)." and nothing
 * about eating. `planForGoals` did have a calorie trade-off ("calories follow
 * hypertrophy this phase"), but it was false: Nutrition sets calories from her
 * calorie goal, which no training goal changes. Her calorie goal here is fat
 * loss, so her calories never followed hypertrophy.
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

const BASE = {
  sex: "female", age: 29, heightInches: 65, currentWeightLb: 150, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};
const NOTE = "Eating for hypertrophy and body-fat reduction pull in opposite directions. Your calories follow your calorie goal (lose weight), not your training goals.";

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
}

for (const width of [320, 390]) {
  test(`adding body-fat reduction to hypertrophy says calories follow her calorie goal @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await register(page, { email: uniqueEmail(`sgcal${width}`), firstName: "Mia", intent: "athlete" });
    const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Mia", goalType: "lose_fat", trainingGoal: "hypertrophy" } });
    expect(r.ok(), await r.text()).toBeTruthy();
    const before = await json<{ recommendedCalories: number | null; goalType: string }>(page.request, "/api/profile");
    expect(before.goalType).toBe("lose_fat");

    await page.goto("/profile");
    const row = page.getByTestId("row-secondary-goal");
    await expect(row.getByTestId("text-secondary-goal")).toHaveText("None", { timeout: 30_000 });
    await row.getByRole("button", { name: "Add a secondary goal" }).click();
    const sheet = page.getByTestId("sheet-secondary-goal");
    await expect(sheet).toBeVisible();

    // The conflicting choice states the calorie trade-off, naming her calorie goal.
    const fat = sheet.getByTestId("button-secondary-goal-fat_loss");
    await expect(fat).toContainText("Kept at a maintenance dose; hypertrophy leads (body-fat reduction work can blunt it).");
    await expect(sheet.getByTestId("text-secondary-goal-calories-fat_loss")).toHaveText(NOTE);
    // A choice that eats the same way has no calorie note.
    await expect(sheet.getByTestId("text-secondary-goal-calories-endurance")).toHaveCount(0);
    await expect(sheet.getByTestId("text-secondary-goal-calories-maximal_strength")).toHaveCount(0);
    // Nowhere does it claim calories follow a training goal.
    await expect(sheet).not.toContainText("calories follow hypertrophy");

    await fat.click();
    await fat.scrollIntoViewIfNeeded();
    await noHorizontalOverflow(page);
    await evidence(page, `secondary-goal-calories-01-sheet-${width}`);

    const saved = page.waitForResponse(res => res.url().endsWith("/api/profile") && res.request().method() === "POST");
    await sheet.getByTestId("button-save-secondary-goal").click();
    const res = await saved;
    expect(res.ok(), await res.text()).toBeTruthy();
    expect(Object.keys(res.request().postDataJSON() as object)).toEqual(["secondaryGoal"]);
    await expect(sheet).toBeHidden();
    await expect(row.getByTestId("text-secondary-goal")).toHaveText("Body-fat reduction");
    await expect(row.getByTestId("text-secondary-goal-calories")).toHaveText(NOTE);
    await row.scrollIntoViewIfNeeded();
    await noHorizontalOverflow(page);
    await evidence(page, `secondary-goal-calories-02-saved-${width}`);

    // What the sheet says is what happened: her calorie goal and calories are unchanged.
    const after = await json<{ recommendedCalories: number | null; goalType: string; secondaryGoal: string }>(page.request, "/api/profile");
    expect([after.goalType, after.secondaryGoal, after.recommendedCalories]).toEqual(["lose_fat", "fat_loss", before.recommendedCalories]);

    // Endurance as her secondary eats the same way: no calorie note on the row.
    const sw = await page.request.post("/api/profile", { data: { secondaryGoal: "endurance" } });
    expect(sw.ok()).toBeTruthy();
    await page.reload();
    await expect(row.getByTestId("text-secondary-goal")).toHaveText("Endurance", { timeout: 30_000 });
    await expect(row.getByTestId("text-secondary-goal-calories")).toHaveCount(0);
  });
}
