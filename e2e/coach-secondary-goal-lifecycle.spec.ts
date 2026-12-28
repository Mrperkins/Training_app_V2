/**
 * Session B (2026-12-28) on #93: the "Set by your coach" marker's life cycle
 * beyond what #93's spec covers.
 *
 *   - Coaching ends (she leaves, or he ends it): her Profile said "Set by your
 *     coach. Change it any time." with no coach. The goal stays hers; the
 *     marker of the coach she no longer has goes.
 *   - A pathway switch that moves her main goal onto her secondary goal clears
 *     both (pathwaySwitchGoalPatch), so no stale marker is left behind.
 */
import { test, expect, type Browser } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type Profile = { trainingGoal: string | null; secondaryGoal: string | null; secondaryGoalSetBy: string | null; pathway: string | null };

const BASE = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 145, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

async function pair(browser: Browser, tag: string) {
  const athleteCtx = await browser.newContext();
  const coachCtx = await browser.newContext();
  const athlete = await athleteCtx.newPage();
  const coach = await coachCtx.newPage();
  await register(athlete, { email: uniqueEmail(`sglc${tag}`), firstName: "Rae", intent: "athlete" });
  const r = await athlete.request.post("/api/profile", { data: { ...BASE, name: "Rae Lin", goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const athleteId = (await json<{ id: string }>(athlete.request, "/api/auth/user")).id;
  await register(coach, { email: uniqueEmail(`sglcc${tag}`), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  expect((await athlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
  const coachId = (await json<{ id: string }>(coach.request, "/api/auth/user")).id;
  const set = await coach.request.patch(`/api/coach/clients/${athleteId}/secondary-goal`, { data: { secondaryGoal: "endurance" } });
  expect(set.status(), await set.text()).toBe(200);
  expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoalSetBy).toBe(coachId);
  return { athlete, coach, athleteId, coachId, close: async () => { await athleteCtx.close(); await coachCtx.close(); } };
}

for (const by of ["athlete", "coach"] as const) {
  test(`when ${by === "athlete" ? "she leaves her coach" : "her coach ends coaching"}, her goal stays and "Set by your coach" goes`, async ({ browser }) => {
    const { athlete, coach, athleteId, close } = await pair(browser, by);
    try {
      const end = by === "athlete"
        ? await athlete.request.delete("/api/me/coach")
        : await coach.request.delete(`/api/coach/clients/${athleteId}`);
      expect(end.status(), await end.text()).toBe(200);


      await athlete.setViewportSize({ width: 390, height: 844 });
      await athlete.goto("/profile");
      const row = athlete.getByTestId("row-secondary-goal");
      await expect(row.getByTestId("text-secondary-goal")).toHaveText("Endurance", { timeout: 30_000 });
      await row.scrollIntoViewIfNeeded();
      await evidence(athlete, `coach-secondary-lifecycle-ended-by-${by}-390`);
      await expect(row.getByTestId("text-secondary-goal-set-by")).toHaveCount(0);
      const p = await json<Profile>(athlete.request, "/api/profile");
      expect([p.trainingGoal, p.secondaryGoal, p.secondaryGoalSetBy]).toEqual(["maximal_strength", "endurance", null]);
    } finally {
      await close();
    }
  });
}

test("a pathway switch that makes her secondary goal her main goal clears it and its marker", async ({ browser }) => {
  const { athlete, coach, athleteId, coachId, close } = await pair(browser, "pw");
  try {
    const set = await coach.request.patch(`/api/coach/clients/${athleteId}/secondary-goal`, { data: { secondaryGoal: "healthspan" } });
    expect(set.status(), await set.text()).toBe(200);
    expect((await json<Profile>(athlete.request, "/api/profile")).secondaryGoalSetBy).toBe(coachId);
    const sw = await athlete.request.post("/api/profile/change-pathway", { data: { pathway: "healthspan" } });
    expect(sw.ok(), await sw.text()).toBeTruthy();
    const p = await json<Profile>(athlete.request, "/api/profile");
    expect(p.trainingGoal).toBe("healthspan");
    expect([p.secondaryGoal, p.secondaryGoalSetBy]).toEqual([null, null]);
  } finally {
    await close();
  }
});
