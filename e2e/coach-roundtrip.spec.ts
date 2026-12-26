/**
 * Full-vision gate §14 "Round-trip": coach changes athlete plan → athlete
 * sees it → athlete completes it → coach sees the resulting history →
 * progression state reflects it. Two separate authenticated accounts,
 * real backend, real database.
 */
import { test, expect, type Page } from "@playwright/test";
import { completeAthleteOnboarding, evidence, json, register, uniqueEmail } from "./support";

async function finishCoachSetup(page: Page) {
  // Coach onboarding UI (brand → photo → pricing → …) is covered separately;
  // this gate is about the shared athlete state, so set the minimum via the
  // same endpoints the onboarding screens call.
  expect((await page.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await page.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
}

test("coach assigns a program → athlete trains it → coach sees the result", async ({ browser }) => {
  const coachCtx = await browser.newContext();
  const athleteCtx = await browser.newContext();
  const coach = await coachCtx.newPage();
  const athlete = await athleteCtx.newPage();

  // Coach signs up and creates an invite from the roster.
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  await finishCoachSetup(coach);
  await coach.goto("/coach/roster");
  await coach.getByTestId("button-generate-invite").click();
  const inviteLink = (await coach.getByTestId("text-invite-link").innerText()).trim();
  const token = inviteLink.split("/join/")[1];
  expect(token).toBeTruthy();

  // Athlete signs up, onboards, and accepts the invite through the join page.
  await register(athlete, { email: uniqueEmail("client"), firstName: "Dana", intent: "athlete" });
  await completeAthleteOnboarding(athlete, { name: "Dana", goal: "strength", equipment: ["full-gym"] });
  await athlete.goto(`/join/${token}`);
  await athlete.getByTestId("button-accept-invite").click();
  await expect(athlete.getByText(/you're in|joined|welcome/i).first()).toBeVisible({ timeout: 20_000 });

  // Coach sees the athlete on the roster with the athlete's own state.
  const roster = await json<Array<{ clientUserId: string; displayName: string | null; programName: string | null }>>(coach.request, "/api/coach/clients");
  const client = roster.find(c => c.displayName?.startsWith("Dana"));
  expect(client, JSON.stringify(roster)).toBeTruthy();

  // Coach assigns a program from the athlete detail screen.
  const programs = await json<Array<{ id: number; name: string }>>(coach.request, "/api/programs");
  const target = programs.find(p => p.name === "Express 2-Day Full Body")!;
  // Goal identity survives onboarding → profile → coach view: "Get Stronger"
  // is maximal strength everywhere, not hypertrophy relabelled.
  const athleteProfile = await json<{ trainingGoal: string | null }>(athlete.request, "/api/profile");
  expect(athleteProfile.trainingGoal).toBe("maximal_strength");
  await coach.goto(`/coach/client/${client!.clientUserId}`);
  await expect(coach.getByText("Maximal strength").first()).toBeVisible();
  await coach.getByRole("button", { name: "Assign Program" }).click();
  await coach.getByTestId(`button-select-program-${target.id}`).click();
  await coach.getByTestId("input-assign-note").fill("Two short sessions this week — keep it crisp.");
  await coach.getByTestId("button-confirm-assign-program").click();
  await evidence(coach, "coach-01-assigned");

  // The assignment is persisted on the athlete's real active program.
  await expect.poll(async () => (await json<{ programId: number } | null>(athlete.request, "/api/active-program"))?.programId).toBe(target.id);
  const assignments = await json<Array<{ programName: string | null; note: string | null; coachName: string }>>(athlete.request, "/api/me/assignments");
  expect(assignments[0]?.note).toContain("keep it crisp");

  // Athlete sees it in the primary UI and trains it.
  await athlete.goto("/programs");
  await expect(athlete.getByText("FROM YOUR COACH")).toBeVisible();
  await expect(athlete.getByText("Express 2-Day Full Body").first()).toBeVisible();
  await evidence(athlete, "athlete-05-coach-assignment-visible");
  await athlete.goto("/workout");
  const log = athlete.getByRole("button", { name: /log set 1\//i });
  await expect(log).toBeVisible({ timeout: 30_000 });
  await athlete.getByPlaceholder(/weight/i).first().fill("185");
  await log.click();
  await expect(athlete.getByRole("button", { name: /log set 2\//i })).toBeVisible();
  await athlete.getByTestId("button-end-early").click();
  await athlete.getByRole("button", { name: /end now/i }).click();
  await expect.poll(async () => (await json<{ currentDay: number }>(athlete.request, "/api/active-program")).currentDay).toBe(2);

  // Coach sees the completed session against the same athlete.
  await expect.poll(async () => {
    const r = await json<Array<{ clientUserId: string; totalWorkouts?: number; lastWorkout: string | null; programName: string | null }>>(coach.request, "/api/coach/clients");
    const c = r.find(x => x.clientUserId === client!.clientUserId);
    return c ? { program: c.programName, trained: !!c.lastWorkout } : null;
  }).toEqual({ program: "Express 2-Day Full Body", trained: true });
  await coach.goto(`/coach/client/${client!.clientUserId}`);
  await evidence(coach, "coach-02-client-after-session");

  // Isolation: the athlete cannot read the coach roster or another athlete's assignments.
  expect((await athlete.request.get("/api/coach/clients")).status()).toBe(403);
  expect((await athlete.request.get(`/api/coach/clients/${client!.clientUserId}/assignments`)).status()).toBe(403);

  await coachCtx.close();
  await athleteCtx.close();
});
