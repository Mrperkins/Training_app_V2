/**
 * Session B, 2026-12-18 (evaluation of #65).
 *
 * Since #65 a goal change in Profile moves her goal without moving her
 * pathway: "Build muscle" → "Lose weight" leaves pathway hypertrophy and goal
 * fat loss. The Profile GOAL card showed the pathway badge unlabelled beside
 * the goal, so it read "GOAL: HYPERTROPHY · LOSE WEIGHT" while Today and the
 * AI said body-fat reduction, and its button's only accessible name was
 * "Change" (change what?).
 */
import { test, expect } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

for (const width of [320, 390]) {
  test(`Profile goal card names the pathway as a pathway after a goal change @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await register(page, { email: uniqueEmail(`goalcard${width}`), firstName: "Mae", intent: "athlete" });
    const r = await page.request.post("/api/profile", {
      data: {
        name: "Mae", sex: "female", age: 31, heightInches: 65, currentWeightLb: 165, activityLevel: "moderately_active",
        goalType: "gain_muscle", pathway: "hypertrophy", trainingExperience: "intermediate", daysPerWeek: 4,
        sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
      },
    });
    expect(r.ok(), await r.text()).toBeTruthy();

    await page.goto("/profile");
    await page.getByTestId("button-edit-goal").click();
    await page.getByTestId("button-subtype-lose_weight").click();
    const saved = page.waitForResponse(res => res.url().endsWith("/api/profile") && res.request().method() === "POST");
    await page.getByTestId("button-save-goal-edit").click();
    expect((await saved).ok()).toBeTruthy();

    const p = await json<{ trainingGoal: string; pathway: string }>(page.request, "/api/profile");
    expect([p.trainingGoal, p.pathway]).toEqual(["fat_loss", "hypertrophy"]);

    const card = page.getByTestId("card-goal");
    // The pathway badge says it is her pathway, not her goal.
    await expect(card.getByTestId("badge-pathway")).toHaveText(/^Hypertrophy pathway$/i);
    await expect(card.getByTestId("badge-goal-type")).toHaveText(/lose weight/i);
    // Both controls say what they change.
    await expect(card.getByRole("button", { name: "Change pathway" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Edit calorie goal" })).toBeVisible();
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw).toBeLessThanOrEqual(cw);
    await card.scrollIntoViewIfNeeded();
    await evidence(page, `profile-goal-card-pathway-${width}`);
  });
}
