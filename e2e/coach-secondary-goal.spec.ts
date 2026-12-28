/**
 * P3 (Session A, 2026-12-28): her coach sets her secondary goal.
 *
 * Since 2026-12-24 she can set one on Profile and since 2026-12-26 in
 * onboarding, but her coach could only read it ("Maximal strength +
 * endurance" in the client header). `PATCH /api/coach/clients/:id/secondary-goal`
 * applies the Profile rules (never her main goal; none on a clinical pathway
 * or on top of return to activity), refreshes her coaching memory, sends her
 * a notification and records who set it, so her Profile says "Set by your
 * coach" until she changes it herself.
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type Profile = { trainingGoal: string | null; secondaryGoal: string | null; secondaryGoalSetBy: string | null; pathway: string | null };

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

async function coachOf(athlete: Page, coach: Page, tag: string) {
  await register(coach, { email: uniqueEmail(`sgcoach${tag}`), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await athlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
  return (await json<{ id: string }>(coach.request, "/api/auth/user")).id;
}

async function pair(browser: Browser, tag: string, profile: Record<string, unknown>) {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  await register(athlete, { email: uniqueEmail(`sgath${tag}`), firstName: "Rae", intent: "athlete" });
  const r = await athlete.request.post("/api/profile", { data: { ...BASE, name: "Rae Lin", ...profile } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const athleteId = (await json<{ id: string }>(athlete.request, "/api/auth/user")).id;
  const coachId = await coachOf(athlete, coach, tag);
  return { athlete, coach, athleteId, coachId, close: async () => { await athleteCtx.close(); await coachCtx.close(); } };
}

for (const width of [320, 390]) {
  test(`her coach adds endurance as her secondary goal, and she sees who set it @${width}`, async ({ browser }) => {
    const { athlete, coach, athleteId, coachId, close } = await pair(browser, `${width}`, { goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" });
    try {
      await coach.setViewportSize({ width, height: 844 });
      await athlete.setViewportSize({ width, height: 844 });

      await coach.goto(`/coach/client/${athleteId}`);
      const card = coach.getByTestId("card-client-training-goal");
      await expect(card.getByTestId("text-client-training-goal")).toHaveText("Maximal strength", { timeout: 30_000 });
      await expect(card.getByTestId("text-client-secondary-goal")).toHaveText("None");
      await noHorizontalOverflow(coach);
      await card.scrollIntoViewIfNeeded();
      await evidence(coach, `coach-secondary-01-none-${width}`);

      await card.getByRole("button", { name: "Add a secondary goal for Rae" }).click();
      const sheet = coach.getByTestId("sheet-secondary-goal");
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("heading", { name: "Rae's secondary goal" })).toBeVisible();
      // The same choices as her Profile: not her main goal, not return to activity.
      await expect(sheet.getByTestId("button-secondary-goal-maximal_strength")).toHaveCount(0);
      await expect(sheet.getByTestId("button-secondary-goal-return_to_activity")).toHaveCount(0);
      await expect(sheet.getByTestId("button-secondary-goal-endurance")).toContainText("Kept at a maintenance dose; maximal strength leads (endurance work can blunt it).");
      await expect(sheet).toContainText("Rae sees that you set it and can change it.");
      await sheet.getByTestId("button-secondary-goal-endurance").click();
      await expect(sheet.getByTestId("button-save-secondary-goal")).toHaveText(/add endurance/i);
      await expect(sheet.getByTestId("button-save-secondary-goal")).toBeInViewport();
      await noHorizontalOverflow(coach);
      await evidence(coach, `coach-secondary-02-sheet-${width}`);

      const saved = coach.waitForResponse(res => res.url().endsWith(`/api/coach/clients/${athleteId}/secondary-goal`) && res.request().method() === "PATCH");
      await sheet.getByTestId("button-save-secondary-goal").click();
      const res = await saved;
      expect(res.status(), await res.text()).toBe(200);
      expect(res.request().postDataJSON()).toEqual({ secondaryGoal: "endurance" });
      await expect(sheet).toBeHidden();
      await expect(card.getByTestId("text-client-secondary-goal")).toHaveText("Endurance");
      await expect(card.getByTestId("text-client-secondary-goal-set-by")).toHaveText("Set by you.");
      // The header line reads the same.
      await expect(coach.getByTestId("text-client-goal")).toContainText("Maximal strength + endurance");
      await noHorizontalOverflow(coach);
      await evidence(coach, `coach-secondary-03-saved-${width}`);

      // Her profile, her AI coaches and her notifications.
      const p1 = await json<Profile>(athlete.request, "/api/profile");
      expect([p1.trainingGoal, p1.secondaryGoal, p1.secondaryGoalSetBy]).toEqual(["maximal_strength", "endurance", coachId]);
      await expect.poll(() => memoryGoal(athlete)).toContain("(secondary: endurance)");
      const notes = await json<Array<{ type: string; message: string; link: string | null }>>(athlete.request, "/api/notifications");
      const note = notes.find(n => n.type === "goal_update");
      expect(note?.message).toBe("Your coach set your secondary goal: Endurance. Kept at a maintenance dose; maximal strength leads (endurance work can blunt it).");
      expect(note?.link).toBe("/profile");

      await athlete.goto("/profile");
      const row = athlete.getByTestId("row-secondary-goal");
      await expect(row.getByTestId("text-secondary-goal")).toHaveText("Endurance", { timeout: 30_000 });
      await expect(row.getByTestId("text-secondary-goal-set-by")).toHaveText("Set by your coach. Change it any time.");
      await row.scrollIntoViewIfNeeded();
      await noHorizontalOverflow(athlete);
      await evidence(athlete, `coach-secondary-04-athlete-profile-${width}`);

      // She can't forge or clear the marker through her own profile write...
      const forged = await athlete.request.post("/api/profile", { data: { secondaryGoalSetBy: null, name: "Rae Lin" } });
      expect(forged.ok(), await forged.text()).toBeTruthy();
      expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoalSetBy).toBe(coachId);
      // ...re-sending the same goal (an onboarding re-run) keeps it...
      expect((await athlete.request.post("/api/profile", { data: { secondaryGoal: "endurance" } })).ok()).toBeTruthy();
      expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoalSetBy).toBe(coachId);
      // ...and her own change makes it hers.
      expect((await athlete.request.post("/api/profile", { data: { secondaryGoal: "hypertrophy" } })).ok()).toBeTruthy();
      const p2 = await json<Profile>(athlete.request, "/api/profile");
      expect([p2.secondaryGoal, p2.secondaryGoalSetBy]).toEqual(["hypertrophy", null]);
      await athlete.reload();
      await expect(row.getByTestId("text-secondary-goal")).toHaveText("Hypertrophy", { timeout: 30_000 });
      await expect(row.getByTestId("text-secondary-goal-set-by")).toHaveCount(0);
      await coach.reload();
      await expect(card.getByTestId("text-client-secondary-goal-set-by")).toHaveText("Set by Rae.", { timeout: 30_000 });

      // The coach removes it.
      const off = await coach.request.patch(`/api/coach/clients/${athleteId}/secondary-goal`, { data: { secondaryGoal: null } });
      expect(off.status(), await off.text()).toBe(200);
      const p3 = await json<Profile>(athlete.request, "/api/profile");
      expect([p3.secondaryGoal, p3.secondaryGoalSetBy]).toEqual([null, null]);
      await expect.poll(() => memoryGoal(athlete)).not.toContain("secondary");
    } finally {
      await close();
    }
  });
}

test("the coach route keeps the Profile rules and her roster", async ({ browser }) => {
  const { athlete, coach, athleteId, close } = await pair(browser, "rules", { goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" });
  const strangerCtx = await browser.newContext();
  const stranger = await strangerCtx.newPage();
  try {
    const url = `/api/coach/clients/${athleteId}/secondary-goal`;
    // Her main goal, return to activity, an unknown goal, extra fields: refused, nothing written.
    for (const data of [{ secondaryGoal: "maximal_strength" }, { secondaryGoal: "return_to_activity" }, { secondaryGoal: "flying" }, { secondaryGoal: "endurance", trainingGoal: "endurance" }, {}]) {
      const r = await coach.request.patch(url, { data });
      expect(r.status(), JSON.stringify(data)).toBe(400);
      expect((await r.json() as { message: string }).message).not.toMatch(/select|update|insert|user_profiles/i);
    }
    expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoal).toBeNull();

    // A coach she hasn't joined can't set it; an athlete can't use the coach route.
    await register(stranger, { email: uniqueEmail("sgstranger"), firstName: "Sam", intent: "coach" });
    expect((await stranger.request.patch(url, { data: { secondaryGoal: "endurance" } })).status()).toBe(403);
    expect((await athlete.request.patch(url, { data: { secondaryGoal: "endurance" } })).status()).toBe(403);
    expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoal).toBeNull();
  } finally {
    await strangerCtx.close();
    await close();
  }
});

test("on a clinical pathway her coach can't add one, and the card says why", async ({ browser }) => {
  const { athlete, coach, athleteId, close } = await pair(browser, "pp", { goalType: "maintain", pathway: "hypertrophy", trainingGoal: "hypertrophy" });
  try {
    const pp = await athlete.request.post("/api/profile", { data: { pathway: "postpartum", postpartumStartDate: new Date(Date.now() - 70 * 86_400_000).toISOString().slice(0, 10) } });
    expect(pp.ok(), await pp.text()).toBeTruthy();
    const r = await coach.request.patch(`/api/coach/clients/${athleteId}/secondary-goal`, { data: { secondaryGoal: "endurance" } });
    expect(r.status(), await r.text()).toBe(409);
    expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoal).toBeNull();

    await coach.setViewportSize({ width: 390, height: 844 });
    await coach.goto(`/coach/client/${athleteId}`);
    const card = coach.getByTestId("card-client-training-goal");
    await expect(card.getByTestId("text-client-training-goal")).toHaveText("Return to activity", { timeout: 30_000 });
    await expect(card.getByTestId("text-client-secondary-goal-note")).toHaveText("None on return to activity: the pathway's limits come first.");
    await expect(card.getByTestId("button-client-secondary-goal")).toHaveCount(0);
    await card.scrollIntoViewIfNeeded();
    await evidence(coach, "coach-secondary-05-clinical-390");
  } finally {
    await close();
  }
});
