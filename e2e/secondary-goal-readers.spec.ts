/**
 * Session B (2026-12-24), evaluation of #78: every reader of her secondary
 * goal agrees with Profile and coaching memory (`secondaryGoalOf`).
 *
 * On the PR's head `550da48` the coach's client page read the stored
 * `secondary_goal` directly. After a client moved onto the postpartum
 * pathway her Profile offered no secondary goal and her AI coaches read none,
 * but her coach still saw "Return to activity + endurance" (constitution #6:
 * coach and athlete never diverge).
 */
import { test, expect, type Locator, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

const BASE = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 145, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

async function coachHeaderGoal(coach: Page, clientId: string): Promise<string> {
  await coach.goto(`/coach/client/${clientId}`);
  const line = coach.getByTestId("text-client-name").locator("xpath=following-sibling::p[1]");
  await expect(line).toContainText(/\S/, { timeout: 30_000 });
  return (await line.innerText()).trim();
}

test("her coach sees the same secondary goal she does, and none on a clinical pathway", async ({ browser }) => {
  const coachCtx = await browser.newContext();
  const athleteCtx = await browser.newContext();
  const coach = await coachCtx.newPage();
  const athlete = await athleteCtx.newPage();
  try {
    await register(coach, { email: uniqueEmail("sgcoach"), firstName: "Cole", intent: "coach" });
    expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
    expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();

    await register(athlete, { email: uniqueEmail("sgclient"), firstName: "Ivy", intent: "athlete" });
    const set = await athlete.request.post("/api/profile", { data: { ...BASE, name: "Ivy", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength", secondaryGoal: "endurance" } });
    expect(set.ok(), await set.text()).toBeTruthy();
    const invite = await coach.request.post("/api/coach/invite");
    expect(invite.ok(), await invite.text()).toBeTruthy();
    const { token } = await invite.json() as { token: string };
    expect((await athlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
    const clientId = (await json<{ id: string }>(athlete.request, "/api/auth/user")).id;

    await coach.setViewportSize({ width: 320, height: 740 });
    // Guard: a secondary goal in force is shown to her coach.
    expect(await coachHeaderGoal(coach, clientId)).toContain("Maximal strength + endurance");

    // She moves onto the postpartum pathway: her stored goals are kept for later,
    // but nothing is added on top of the pathway's limits.
    const pp = await athlete.request.post("/api/profile", { data: { pathway: "postpartum", postpartumStartDate: new Date(Date.now() - 70 * 86_400_000).toISOString().slice(0, 10) } });
    expect(pp.ok(), await pp.text()).toBeTruthy();
    const p = await json<{ secondaryGoal: string | null; pathway: string }>(athlete.request, "/api/profile");
    expect([p.pathway, p.secondaryGoal]).toEqual(["postpartum", "endurance"]);
    await athlete.goto("/profile");
    await expect(athlete.getByTestId("row-training-goal")).toBeVisible({ timeout: 30_000 });
    await expect(athlete.getByTestId("row-secondary-goal")).toHaveCount(0);

    // Her coach sees what she sees (on 550da48: "Return to activity + endurance").
    const header = await coachHeaderGoal(coach, clientId);
    expect(header).toContain("Return to activity");
    expect(header).not.toContain("endurance");
    expect(await coach.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await evidence(coach, "secondary-goal-coach-header-postpartum-320");
  } finally {
    await coachCtx.close();
    await athleteCtx.close();
  }
});

// Session B (2026-12-24), A's ask: copy and a11y of the sheet at 320 px.
// On 550da48: closing either goal sheet with Escape dropped keyboard focus on
// <body> (the sheets open from plain buttons, so Radix had no trigger to
// return to); the secondary sheet's explanation was not its accessible
// description; and every "trained alongside" choice named her main goal twice
// ("Trained alongside maximal strength, with a little less volume for
// maximal strength.").
// A sheet starts listening for Escape a few ms after it appears. Pressed sooner
// than a person could, the key was lost in about 1 of 20 runs.
const opened = (sheet: Locator) => sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined));

test("keyboard: the goal sheets give focus back, say what they do, and read cleanly @320", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await register(page, { email: uniqueEmail("sgkbd"), firstName: "Rae", intent: "athlete" });
  const r = await page.request.post("/api/profile", { data: { ...BASE, name: "Rae", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await page.goto("/profile");
  const add = page.getByTestId("button-change-secondary-goal");
  await expect(add).toBeVisible({ timeout: 30_000 });

  await add.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: "Secondary goal" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveAccessibleDescription(/Maximal strength stays your main goal/);
  const hypertrophy = sheet.getByTestId("button-secondary-goal-hypertrophy");
  await expect(hypertrophy).toContainText("Trained alongside maximal strength, which gets a little less volume.");
  expect((await hypertrophy.innerText()).match(/maximal strength/gi)?.length).toBe(1);
  await opened(sheet);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(add).toBeFocused();

  const change = page.getByTestId("button-change-training-goal");
  await change.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("sheet-training-goal")).toBeVisible();
  await opened(page.getByTestId("sheet-training-goal"));
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("sheet-training-goal")).toBeHidden();
  await expect(change).toBeFocused();
});
