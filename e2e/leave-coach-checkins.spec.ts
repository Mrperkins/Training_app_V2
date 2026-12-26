/**
 * Session B 2026-12-26, on #84 (leaving a coach). Leaving removed the roster
 * row only. A check-in he had sent stayed on her Home ("Your coach sent you a
 * check-in"), and answering it still sent her weight, energy and notes to him
 * as a `checkin_response` alert, although Settings told her he no longer sees
 * her data. Now leaving withdraws it, and an answer reaches only a coach she has.
 */
import { test, expect } from "@playwright/test";
import { athleteWithProgram, json, register, uniqueEmail } from "./support";

type Alert = { type: string; clientUserId: string };

test("after she leaves her coach, his unanswered check-in is withdrawn and her answer never reaches him", async ({ page, browser }) => {
  await athleteWithProgram(page);
  const ctx = await browser.newContext();
  const coach = await ctx.newPage();
  await register(coach, { email: uniqueEmail("ckcoach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  const joined = await page.request.post(`/api/coach/invite/${token}/accept`);
  expect(joined.ok(), await joined.text()).toBeTruthy();
  const { coachUserId } = await joined.json() as { coachUserId: string };
  const me = await json<{ id: string }>(page.request, "/api/auth/user");

  const sent = await coach.request.post(`/api/coach/clients/${me.id}/checkins`, { data: { customNote: "How was the week?" } });
  expect(sent.ok(), await sent.text()).toBeTruthy();
  const checkin = await sent.json() as { id: number };
  expect((await json<Array<{ id: number }>>(page.request, "/api/checkins/pending")).map((c) => c.id)).toContain(checkin.id);

  // She leaves.
  const left = await page.request.delete("/api/me/coach");
  expect(left.ok(), await left.text()).toBeTruthy();
  expect(coachUserId).toBeTruthy();

  // Not offered any more, on the API or on Home.
  expect(await json<unknown[]>(page.request, "/api/checkins/pending")).toEqual([]);
  await page.goto("/");
  await expect(page.getByText(/good (morning|afternoon|evening)/i).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("card-weekly-checkin")).toHaveCount(0);

  // A stale screen that still answers it is refused, and he gets nothing.
  const answer = await page.request.post(`/api/checkins/${checkin.id}/respond`, { data: { bodyWeightLb: 160, energyScore: 2, notes: "Rough week, knee sore" } });
  expect(answer.status()).toBe(410);
  const alerts = await json<Alert[]>(coach.request, "/api/coach/alerts");
  expect(alerts.filter((a) => a.type === "checkin_response" && a.clientUserId === me.id)).toEqual([]);
  await ctx.close();
});
