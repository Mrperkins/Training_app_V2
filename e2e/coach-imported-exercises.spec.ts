/**
 * Session B 2026-12-26, on #81 (shared exercise data). An imported move now
 * belongs to the account that imported it. A coach who imports a program with
 * a move that isn't in the library, then assigns it, owns that move, so her
 * client's /api/exercises left it out, and the workout screen (which builds
 * its exercise map from that list) had no logger for it. Meanwhile
 * /api/exercises/:id returned any private move to anyone, signed in or not.
 */
import { test, expect, type Page } from "@playwright/test";
import { completeAthleteOnboarding, evidence, json, register, uniqueEmail } from "./support";

type Ex = { id: number; name: string; ownerUserId?: string | null };

async function acceptInvite(page: Page, token: string) {
  await page.goto(`/join/${token}`);
  // Later branches ask before joining; main joins on open.
  const accept = page.getByTestId("button-accept-invite");
  if (await accept.waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false)) await accept.click();
  await expect(page.getByText(/you're in|joined|welcome/i).first()).toBeVisible({ timeout: 20_000 });
}

test("a coach's imported move reaches her client's workout, and nobody else", async ({ browser }) => {
  const moveName = `Zercher Carry ${Date.now().toString(36)}`;
  const [coachCtx, athleteCtx, otherCtx, anonCtx] = await Promise.all([1, 2, 3, 4].map(() => browser.newContext()));
  const coach = await coachCtx.newPage();
  const athlete = await athleteCtx.newPage();
  const other = await otherCtx.newPage();

  await register(coach, { email: uniqueEmail("impcoach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  await coach.goto("/coach/roster");
  await coach.getByTestId("button-generate-invite").click();
  const token = (await coach.getByTestId("text-invite-link").innerText()).trim().split("/join/")[1];
  expect(token).toBeTruthy();

  // The coach imports a one-day program whose only move is new to the library.
  const imp = await coach.request.post("/api/programs/import", {
    data: { name: "Cole's Carry Day", workouts: [{ dayLabel: "Carry Day", dayNumber: 1, exercises: [{ name: moveName, sets: 3, reps: "5", muscleGroup: "Full Body", equipment: "Barbell" }] }] },
  });
  expect(imp.ok(), await imp.text()).toBeTruthy();
  const { programId } = await imp.json() as { programId: number };
  const move = (await json<Ex[]>(coach.request, "/api/exercises")).find((e) => e.name === moveName)!;
  expect(move, "the coach sees her own imported move").toBeTruthy();

  await register(athlete, { email: uniqueEmail("impclient"), firstName: "Dana", intent: "athlete" });
  await completeAthleteOnboarding(athlete, { name: "Dana", goal: "strength", equipment: ["full-gym"] });
  await acceptInvite(athlete, token!);
  const roster = await json<Array<{ clientUserId: string; displayName: string | null }>>(coach.request, "/api/coach/clients");
  const client = roster.find((c) => c.displayName?.startsWith("Dana"))!;
  expect(client, JSON.stringify(roster)).toBeTruthy();
  const assign = await coach.request.post(`/api/coach/clients/${client.clientUserId}/assignments`, { data: { programId } });
  expect(assign.ok(), await assign.text()).toBeTruthy();
  await expect.poll(async () => (await json<{ programId: number } | null>(athlete.request, "/api/active-program"))?.programId).toBe(programId);

  // Her client can read the move she was assigned…
  expect((await json<Ex[]>(athlete.request, "/api/exercises")).some((e) => e.id === move.id), "assigned move in the client's list").toBe(true);
  expect((await athlete.request.get(`/api/exercises/${move.id}`)).status()).toBe(200);

  // …and log it.
  await athlete.goto("/workout");
  await expect(athlete.getByText(moveName).first()).toBeVisible({ timeout: 30_000 });
  const log = athlete.getByRole("button", { name: /log set 1\//i });
  await expect(log).toBeVisible();
  await evidence(athlete, "coach-imported-move-logger");

  // Another athlete and a signed-out visitor can't read it.
  await register(other, { email: uniqueEmail("impother"), firstName: "Eve", intent: "athlete" });
  expect((await json<Ex[]>(other.request, "/api/exercises")).some((e) => e.id === move.id)).toBe(false);
  expect((await other.request.get(`/api/exercises/${move.id}`)).status()).toBe(404);
  expect((await anonCtx.request.get(`/api/exercises/${move.id}`)).status()).toBe(404);
  expect((await anonCtx.request.get(`/api/exercises/${move.id}/gif`)).status()).toBe(404);

  await Promise.all([coachCtx, athleteCtx, otherCtx, anonCtx].map((c) => c.close()));
});
