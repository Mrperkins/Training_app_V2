/** Numbers and flows the launch review found wrong (2026-12-26). */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, login, register, uniqueEmail } from "./support";

async function coachAndAthlete(page: Page, browser: import("@playwright/test").Browser) {
  const coach = await (await browser.newContext()).newPage();
  await register(coach, { email: uniqueEmail("lcoach"), firstName: "Cora", intent: "coach" });
  const invite = await (await coach.request.post("/api/coach/invite")).json();
  return { coach, token: invite.token as string };
}

test("an invite asks first, says what the coach will see, and she can leave", async ({ page, browser }) => {
  await athleteWithProgram(page, uniqueEmail("linvite"));
  const { coach, token } = await coachAndAthlete(page, browser);
  await page.goto(`/join/${token}`);
  await expect(page.getByTestId("list-invite-sharing")).toContainText("pain reports", { timeout: 20_000 });
  await evidence(page, "launch-01-invite-consent");
  expect(await json(page.request, "/api/me/coach")).toBeNull(); // opening it joined nobody
  await page.getByTestId("button-accept-invite").click();
  await expect.poll(async () => await json(page.request, "/api/me/coach")).not.toBeNull();
  const clients = await json<{ clientUserId: string }[]>(coach.request, "/api/coach/clients");
  expect(clients).toHaveLength(1);

  await page.goto("/settings");
  await page.getByTestId("button-leave-coach").click();
  await page.getByTestId("button-confirm-leave-coach").click();
  await expect.poll(async () => await json(page.request, "/api/me/coach")).toBeNull();
  expect((await coach.request.get(`/api/coach/clients/${clients[0].clientUserId}`)).ok()).toBeFalsy();
});

test("a coach's check-in reaches the athlete's Home and she can answer it", async ({ page, browser }) => {
  await athleteWithProgram(page, uniqueEmail("lcheck"));
  const { coach, token } = await coachAndAthlete(page, browser);
  expect((await page.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
  const [c] = await json<{ clientUserId: string }[]>(coach.request, "/api/coach/clients");
  expect((await coach.request.post(`/api/coach/clients/${c.clientUserId}/checkins`, { data: { customNote: "How did the week feel?" } })).ok()).toBeTruthy();
  await page.goto("/");
  await expect(page.getByTestId("text-coach-checkin-note")).toHaveText("How did the week feel?", { timeout: 20_000 });
  await page.getByTestId("button-adherence-4").click();
  await page.getByTestId("button-checkin-energy-3").click();
  await page.getByTestId("button-submit-checkin").click();
  await expect(page.getByTestId("card-weekly-checkin")).toHaveCount(0);
});

test("opening a workout isn't a session; a weigh-in is her weight", async ({ page }) => {
  await athleteWithProgram(page, uniqueEmail("lopen"));
  const up = await json<{ id: number }>(page.request, "/api/user-program/active").catch(() => null);
  if (up?.id) await page.request.post("/api/workout-logs", { data: { userProgramId: up.id } });
  expect((await json<{ totalWorkouts: number }>(page.request, "/api/adherence")).totalWorkouts).toBe(0);
  const today = new Date().toISOString().slice(0, 10);
  const r = await page.request.post("/api/body-composition", { data: { weight: 151.4, date: today } });
  expect(r.ok(), await r.text()).toBeTruthy();
  expect((await json<{ currentWeightLb: number }>(page.request, "/api/profile")).currentWeightLb).toBeCloseTo(151.4, 1);
});

test("signed out, an app page or dead link explains itself", async ({ page }) => {
  await page.goto("/some-old-link/abc");
  await expect(page.getByTestId("page-sign-in-to-open")).toBeVisible({ timeout: 20_000 });
  await evidence(page, "launch-02-sign-in-to-open");
});

test("sign-up needs the terms and age box", async ({ page }) => {
  const r = await page.request.post("/api/auth/register", { data: { email: uniqueEmail("noterms"), password: "E2e-passw0rd-long", firstName: "No" } });
  expect(r.status()).toBe(400);
  expect((await r.json()).message).toMatch(/at least 18/);
  await page.goto("/login-choice");
  await page.getByTestId("button-mode-register").click();
  await page.getByTestId("input-email").fill(uniqueEmail("noterms"));
  await page.locator("input[type=password]").fill("E2e-passw0rd-long");
  await page.getByTestId("button-submit-auth").click();
  await expect(page.getByTestId("text-auth-error")).toContainText("Tick the box");
  await evidence(page, "launch-03-terms");
});

test("a competition plan shows its intensity, in her units", async ({ page }) => {
  await athleteWithProgram(page, uniqueEmail("lcomp"));
  const date = new Date(Date.now() + 100 * 86_400_000).toISOString().slice(0, 10);
  const r = await page.request.post("/api/competition-goals", { data: { name: "Meet", competitionDate: date, sport: "powerlifting", targetTotalKg: 500 } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await page.goto("/competition-peak");
  await expect(page.getByText(/\d+–\d+%/).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("1102.3 lb total")).toBeVisible();
  await evidence(page, "launch-04-competition");
});
