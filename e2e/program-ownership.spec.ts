/**
 * P1 privacy (Session A 2026-12-23): an athlete's own program is hers, not
 * the shared library's.
 *
 * On `main` `0cd243f` (Session B probe, 2026-12-22): `programs` had no owner;
 * the AI builder, the custom builder and import wrote into the one library;
 * `GET /api/programs`, `/api/programs/:id` and `/:id/workouts` needed no
 * sign-in, so an anonymous request read another athlete's AI program with
 * "C-section … lower back pain" in its description.
 *
 * Synthetic accounts and text only; no real health data.
 */
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";

type Program = { id: number; name: string; description: string | null; visibility?: string; ownerUserId?: string | null };

async function athlete(page: Page, firstName: string) {
  await register(page, { email: uniqueEmail(firstName.toLowerCase()), firstName, intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: {
      name: firstName, sex: "female", age: 31, heightInches: 66, currentWeightLb: 150,
      goalType: "maintain", pathway: "hypertrophy", trainingExperience: "intermediate",
      daysPerWeek: 3, sessionLengthMinutes: 45, equipment: ["Full Gym"], onboardingCompleted: true,
    },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
}

/** Her own program, through the import route the rehab intake and import screen use. */
async function importProgram(req: APIRequestContext, name: string, description: string): Promise<Program> {
  const res = await req.post("/api/programs/import", {
    data: {
      name, description, daysPerWeek: 2, totalWeeks: 6,
      workouts: [
        { dayNumber: 1, dayLabel: "Day 1", exercises: [{ name: "Goblet Squat", sets: 3, reps: "10" }, { name: "Glute Bridge", sets: 3, reps: "12" }] },
        { dayNumber: 2, dayLabel: "Day 2", exercises: [{ name: "Dumbbell Row", sets: 3, reps: "10" }] },
      ],
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).program as Program;
}

test("her own program is hers: not listed or readable by anyone else; her coach reads it; the library is unchanged", async ({ browser, playwright }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const ctxC = await browser.newContext();
  const ana = await ctxA.newPage();
  const bea = await ctxB.newPage();
  const coach = await ctxC.newPage();
  const anon = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });

  await athlete(ana, "Ana");
  await athlete(bea, "Bea");
  const stamp = Date.now();
  const anaName = `Ana Rebuild ${stamp}`;
  const mine = await importProgram(ana.request, anaName, "Built around a C-section recovery and lower back pain.");
  expect(mine.visibility).toBe("private");
  const workouts = await json<Array<{ id: number }>>(ana.request, `/api/programs/${mine.id}/workouts`);
  expect(workouts.length).toBe(2);

  // The library: the 12 catalog programs, for everyone, signed in or not.
  const anonList = await json<Program[]>(anon, "/api/programs");
  expect(anonList.map(p => p.name)).toContain("Fundamentals Full Body");
  expect(anonList.every(p => p.visibility === "library"), JSON.stringify(anonList.filter(p => p.visibility !== "library"))).toBeTruthy();

  // Anonymous: not listed, not readable (404, not 403: its existence isn't confirmed).
  expect(anonList.find(p => p.id === mine.id)).toBeUndefined();
  expect((await anon.get(`/api/programs/${mine.id}`)).status()).toBe(404);
  expect((await anon.get(`/api/programs/${mine.id}/workouts`)).status()).toBe(404);

  // Another athlete: not listed, not readable, can't start it, can't read its moves.
  const beaList = await json<Program[]>(bea.request, "/api/programs");
  expect(beaList.find(p => p.id === mine.id)).toBeUndefined();
  expect(beaList.some(p => /C-section/.test(p.description ?? ""))).toBe(false);
  expect((await bea.request.get(`/api/programs/${mine.id}`)).status()).toBe(404);
  expect((await bea.request.get(`/api/programs/${mine.id}/workouts`)).status()).toBe(404);
  expect((await bea.request.get(`/api/program-workouts/${workouts[0].id}/exercises`)).status()).toBe(404);
  expect((await bea.request.post("/api/user-programs", { data: { programId: mine.id, currentWeek: 1, currentDay: 1, isActive: true } })).status()).toBe(404);
  expect(await json<null>(bea.request, "/api/active-program")).toBeNull();

  // Her: listed, readable, startable; the workout's moves are served.
  const anaList = await json<Program[]>(ana.request, "/api/programs");
  expect(anaList.find(p => p.id === mine.id)?.name).toBe(anaName);
  expect((await ana.request.post("/api/user-programs", { data: { programId: mine.id, currentWeek: 1, currentDay: 1, isActive: true } })).ok()).toBeTruthy();
  expect((await json<Array<unknown>>(ana.request, `/api/program-workouts/${workouts[0].id}/exercises`)).length).toBe(2);

  // A coach with Ana and Bea on her roster.
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  for (const p of [ana, bea]) {
    const invite = await coach.request.post("/api/coach/invite");
    expect(invite.ok(), await invite.text()).toBeTruthy();
    const accept = await p.request.post(`/api/coach/invite/${(await invite.json()).token}/accept`);
    expect(accept.ok(), await accept.text()).toBeTruthy();
  }
  const roster = await json<Array<{ clientUserId: string; displayName: string | null }>>(coach.request, "/api/coach/clients");
  const anaId = roster.find(c => c.displayName?.startsWith("Ana"))!.clientUserId;
  const beaId = roster.find(c => c.displayName?.startsWith("Bea"))!.clientUserId;
  expect(mine.ownerUserId).toBe(anaId);

  // Her coach reads her program (client screens), but it isn't in the coach's library.
  expect((await coach.request.get(`/api/programs/${mine.id}`)).status()).toBe(200);
  expect((await coach.request.get(`/api/programs/${mine.id}/workouts`)).status()).toBe(200);
  expect((await json<Program[]>(coach.request, "/api/programs")).find(p => p.id === mine.id)).toBeUndefined();

  // The coach gives Bea a library program, then tries to give her Ana's: refused,
  // and Bea's current assignment and program are untouched.
  const express = anonList.find(p => p.name === "Express 2-Day Full Body")!;
  expect((await coach.request.post(`/api/coach/clients/${beaId}/assignments`, { data: { programId: express.id } })).ok()).toBeTruthy();
  const refused = await coach.request.post(`/api/coach/clients/${beaId}/assignments`, { data: { programId: mine.id } });
  expect(refused.status()).toBe(404);
  expect((await json<{ programId: number }>(bea.request, "/api/active-program")).programId).toBe(express.id);
  const beaAssignments = await json<Array<{ programId: number | null; isActive: boolean }>>(bea.request, "/api/me/assignments");
  expect(beaAssignments.filter(a => a.isActive).map(a => a.programId)).toEqual([express.id]);
  // Ana's own program can be assigned back to Ana.
  expect((await coach.request.post(`/api/coach/clients/${anaId}/assignments`, { data: { programId: mine.id } })).ok()).toBeTruthy();

  // A program the coach builds is the coach's: assignable to a client, who then reads it.
  const exId = (await json<Array<{ id: number; name: string }>>(coach.request, "/api/exercises")).find(e => e.name === "Goblet Squat")!.id;
  const built = await coach.request.post("/api/custom-program", {
    data: { name: `Cole Block ${stamp}`, daysPerWeek: 1, totalWeeks: 4, days: [{ dayNumber: 1, dayLabel: "A", exercises: [{ exerciseId: exId, orderIndex: 0, sets: 3, reps: "8" }] }] },
  });
  expect(built.ok(), await built.text()).toBeTruthy();
  const coachProgram = await built.json() as Program;
  expect(coachProgram.visibility).toBe("private");
  expect((await bea.request.get(`/api/programs/${coachProgram.id}`)).status()).toBe(404);
  expect((await coach.request.post(`/api/coach/clients/${beaId}/assignments`, { data: { programId: coachProgram.id } })).ok()).toBeTruthy();
  expect((await bea.request.get(`/api/programs/${coachProgram.id}`)).status()).toBe(200);
  expect((await json<Program[]>(bea.request, "/api/programs")).find(p => p.id === coachProgram.id)?.name).toBe(`Cole Block ${stamp}`);
  expect((await anon.get(`/api/programs/${coachProgram.id}`)).status()).toBe(404);

  // On screen: Ana's library card is there for Ana and absent for Bea.
  await ana.goto("/programs");
  await expect(ana.getByText(anaName).first()).toBeVisible({ timeout: 20_000 });
  await evidence(ana, "ownership-01-ana-sees-her-program");
  await bea.goto("/programs");
  await expect(bea.getByText("Fundamentals Full Body").first()).toBeVisible({ timeout: 20_000 });
  await expect(bea.getByText(anaName)).toHaveCount(0);
  await evidence(bea, "ownership-02-bea-library-without-it");

  await anon.dispose();
  await Promise.all([ctxA.close(), ctxB.close(), ctxC.close()]);
});

test("a Train With follower can make the creator's own base program her plan; nobody else can start it (Codex #75)", async ({ browser }) => {
  const ctxCr = await browser.newContext();
  const ctxF = await browser.newContext();
  const ctxO = await browser.newContext();
  const creator = await ctxCr.newPage();
  const fan = await ctxF.newPage();
  const other = await ctxO.newPage();
  await athlete(creator, "Rae");
  await athlete(fan, "Fay");
  await athlete(other, "Oli");
  const stamp = Date.now();
  const base = await importProgram(creator.request, `Rae Base ${stamp}`, "Rae's own block.");
  const notHers = await importProgram(other.request, `Oli Private ${stamp}`, "Oli's own block.");

  // A creator's channel runs a program she owns, never another athlete's.
  const slug = `rae-${stamp.toString(36)}`;
  expect((await creator.request.put("/api/creators/me", { data: { displayName: "Rae Lifts", slug, programId: notHers.id } })).status()).toBe(400);
  const setup = await creator.request.put("/api/creators/me", { data: { displayName: "Rae Lifts", slug, programId: base.id } });
  expect(setup.ok(), await setup.text()).toBeTruthy();
  const live = await creator.request.post("/api/creators/me/status", { data: { status: "live" } });
  expect(live.ok(), await live.text()).toBeTruthy();

  const start = { programId: base.id, currentWeek: 1, currentDay: 1, isActive: true };
  // Not following yet: refused, and her plan is unchanged.
  expect((await fan.request.post("/api/user-programs", { data: start })).status()).toBe(404);
  const follow = await fan.request.post(`/api/train-with/${slug}/follow`);
  expect(follow.ok(), await follow.text()).toBeTruthy();

  // Following: the channel page's "Make it my training plan" works.
  await fan.goto(`/with/${slug}`);
  await fan.getByTestId("button-adopt-plan").click();
  await expect.poll(async () => (await json<{ programId: number } | null>(fan.request, "/api/active-program"))?.programId).toBe(base.id);
  expect((await fan.request.get(`/api/programs/${base.id}/workouts`)).status()).toBe(200);
  await evidence(fan, "ownership-03-follower-adopted-base-program");

  // Someone who doesn't follow still can't start or read it.
  expect((await other.request.post("/api/user-programs", { data: start })).status()).toBe(404);
  expect((await other.request.get(`/api/programs/${base.id}`)).status()).toBe(404);

  await Promise.all([ctxCr.close(), ctxF.close(), ctxO.close()]);
});
