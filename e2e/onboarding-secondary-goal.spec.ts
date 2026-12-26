/**
 * P3 (Session A, 2026-12-26): onboarding asks for a secondary goal.
 *
 * On `main` `218fc87` onboarding asked only for a primary goal. Profile has
 * had a secondary-goal picker since 2026-12-24, but a new athlete had to find
 * it, so every athlete who signed up kept `secondary_goal` empty and the AI
 * builder and AI coaches had nothing to give a smaller dose to.
 *
 * The step comes after the schedule step, so the dose it states uses the days
 * she just gave. It uses Profile's sentences, it is optional (None is
 * preselected), and it is not offered on a clinical pathway (rehab here).
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";
import { secondaryGoalSummary } from "../shared/training-goals";

const CALORIES = "Eating for hypertrophy and body-fat reduction pull in opposite directions. Your calories follow your calorie goal (gain lean muscle), not your training goals.";

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
}

/** Drives onboarding from the name step through the schedule step. */
async function throughSchedule(page: Page, goal: string, days?: number) {
  await page.goto("/profile");
  const cont = page.getByTestId("button-onboarding-continue");
  const step = page.getByTestId("text-onboarding-step-title");
  await expect(step).toHaveText(/call you/i, { timeout: 30_000 });
  await cont.click();
  await page.getByTestId("card-onboarding-sex-female").click();
  await cont.click();
  await expect(step).toHaveText(/basics/i);
  await cont.click();
  await page.getByTestId(`card-onboarding-goal-${goal}`).click();
  await cont.click();
  await expect(step).toHaveText(/experience/i);
  await page.getByTestId("card-onboarding-experience-intermediate").click();
  await cont.click();
  await expect(step).toHaveText(/how often/i);
  if (days !== undefined) await page.getByTestId(`chip-onboarding-days-${days}`).click();
  await cont.click();
  return { cont, step };
}

/** Equipment → injuries → diet → look → launch with the core profile. */
async function finishCore(page: Page, cont: ReturnType<Page["getByTestId"]>, step: ReturnType<Page["getByTestId"]>) {
  await expect(step).toHaveText(/access to/i);
  await page.getByTestId("chip-onboarding-equipment-full-gym").click();
  await cont.click();
  await expect(step).toHaveText(/injur/i);
  await page.getByTestId("chip-onboarding-injury-none").click();
  await cont.click();
  await expect(step).toHaveText(/diet/i);
  await cont.click();
  await expect(step).toHaveText(/look/i);
  await cont.click();
  await expect(page.getByText(/core profile is locked in/i)).toBeVisible();
  await page.getByText("Skip — launch with core profile").click();
  await page.waitForURL(url => !/\/profile$/.test(url.pathname), { timeout: 60_000 });
}

for (const width of [320, 390]) {
  test(`a new hypertrophy athlete picks endurance as her secondary goal in onboarding @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await register(page, { email: uniqueEmail(`onbsec${width}`), firstName: "Noor", intent: "athlete" });
    const { cont, step } = await throughSchedule(page, "gain_muscle");

    await expect(step).toHaveText("Add a secondary goal?");
    await expect(page.getByText("Hypertrophy stays your main goal.", { exact: false })).toBeVisible();
    // Optional: None is preselected, and her main goal is not a choice.
    await expect(page.getByTestId("card-onboarding-secondary-none")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("card-onboarding-secondary-hypertrophy")).toHaveCount(0);
    await expect(page.getByTestId("card-onboarding-secondary-return_to_activity")).toHaveCount(0);
    // Profile's sentences: the dose (for the 4 days she kept) and, for the
    // pair that eats the other way, the calorie trade-off naming her calorie goal.
    await expect(page.getByTestId("text-onboarding-secondary-note-endurance")).toHaveText(secondaryGoalSummary("hypertrophy", "endurance", 4));
    await expect(page.getByTestId("text-onboarding-secondary-calories-fat_loss")).toHaveText(CALORIES);
    await expect(page.getByTestId("text-onboarding-secondary-calories-endurance")).toHaveCount(0);

    await page.getByTestId("card-onboarding-secondary-endurance").click();
    await expect(page.getByTestId("card-onboarding-secondary-endurance")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("card-onboarding-secondary-none")).toHaveAttribute("aria-checked", "false");
    await noHorizontalOverflow(page);
    await page.getByTestId("text-onboarding-secondary-calories-fat_loss").scrollIntoViewIfNeeded();
    await evidence(page, `onboarding-secondary-01-step-${width}`);
    await cont.click();

    await finishCore(page, cont, step);
    const profile = await json<{ trainingGoal: string; secondaryGoal: string | null; onboardingCompleted: boolean }>(page.request, "/api/profile");
    expect([profile.trainingGoal, profile.secondaryGoal, profile.onboardingCompleted]).toEqual(["hypertrophy", "endurance", true]);

    // Profile shows what she picked, with the same sentence onboarding showed.
    await page.goto("/profile");
    const row = page.getByTestId("row-secondary-goal");
    await expect(row.getByTestId("text-secondary-goal")).toHaveText("Endurance", { timeout: 30_000 });
    await expect(row.getByTestId("text-secondary-goal-note")).toHaveText(secondaryGoalSummary("hypertrophy", "endurance", 4));
    await row.scrollIntoViewIfNeeded();
    await noHorizontalOverflow(page);
    await evidence(page, `onboarding-secondary-02-profile-${width}`);
  });
}

test("the dose follows the days she gave, and going back to make it her main goal clears it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page, { email: uniqueEmail("onbsecback"), firstName: "Ivy", intent: "athlete" });
  const { cont, step } = await throughSchedule(page, "strength", 2);
  await expect(step).toHaveText("Add a secondary goal?");
  await expect(page.getByTestId("text-onboarding-secondary-note-hypertrophy")).toHaveText(secondaryGoalSummary("maximal_strength", "hypertrophy", 2));
  await page.getByTestId("card-onboarding-secondary-hypertrophy").click();

  // Back to the goal step; hypertrophy becomes her main goal.
  const back = page.getByTestId("button-onboarding-back");
  for (const t of [/how often/i, /experience/i, /goal/i]) { await back.click(); await expect(step).toHaveText(t); }
  await page.getByTestId("card-onboarding-goal-gain_muscle").click();
  await cont.click();
  await cont.click(); // experience kept
  await cont.click(); // schedule kept
  await expect(step).toHaveText("Add a secondary goal?");
  await expect(page.getByTestId("card-onboarding-secondary-hypertrophy")).toHaveCount(0);
  await expect(page.getByTestId("card-onboarding-secondary-none")).toHaveAttribute("aria-checked", "true");
  await cont.click();
  await finishCore(page, cont, step);
  const profile = await json<{ trainingGoal: string; secondaryGoal: string | null }>(page.request, "/api/profile");
  expect([profile.trainingGoal, profile.secondaryGoal]).toEqual(["hypertrophy", null]);
});

test("a rehab athlete is not asked for a secondary goal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page, { email: uniqueEmail("onbsecrehab"), firstName: "Ruth", intent: "athlete" });
  const { cont, step } = await throughSchedule(page, "rehab");
  // Straight from the schedule step to equipment.
  await expect(step).toHaveText(/access to/i);
  await expect(page.getByText("Add a secondary goal?")).toHaveCount(0);
  await finishCore(page, cont, step);
  const profile = await json<{ trainingGoal: string; pathway: string; secondaryGoal: string | null }>(page.request, "/api/profile");
  expect([profile.pathway, profile.trainingGoal, profile.secondaryGoal]).toEqual(["rehab", "return_to_activity", null]);
});
