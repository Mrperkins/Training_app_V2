/**
 * A coach's APRE / VBT choice is for her client, not for everyone on the
 * template (Session A, 2026-12-24; Session B's open P3 of 2026-12-23).
 *
 * On `main` `4a28a62` both coach writes went onto `program_exercises`, which
 * a library template's athletes share:
 *  - `PATCH /api/coach/program-exercises/:id/progression-mode` put APRE-6 on
 *    the template's Back Squat slot. Another coach's athlete on Powerbuilding,
 *    and the next athlete to start it, trained it as APRE-6.
 *  - "Tag main lifts with APRE-10" (coach client page) answered 409 while a
 *    second athlete was active on the template, and rewrote the template
 *    when nobody else happened to be on it right then.
 * Now each is a per-athlete row; the template's slots are unchanged.
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

type Slot = { id: number; exerciseId: number; progressionMode: string | null };
type Summary = { program: { userProgramId: number; apreModeCount: number; untaggedMainLifts: unknown[] } | null };

const TEMPLATE = "Powerbuilding 4x/Week";

async function coachAccount(coach: Page) {
  await register(coach, { email: uniqueEmail("coach"), firstName: "Cole", intent: "coach" });
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
}

async function join(coach: Page, athlete: Page): Promise<string> {
  const invite = await coach.request.post("/api/coach/invite");
  expect(invite.ok(), await invite.text()).toBeTruthy();
  const { token } = await invite.json() as { token: string };
  const accept = await athlete.request.post(`/api/coach/invite/${token}/accept`);
  expect(accept.ok(), await accept.text()).toBeTruthy();
  return (await json<{ id: string }>(athlete.request, "/api/auth/user")).id;
}

async function day1Slots(page: Page, day1Id: number): Promise<Slot[]> {
  return json<Slot[]>(page.request, `/api/program-workouts/${day1Id}/exercises`);
}

async function pages(browser: Browser, n: number) {
  const ctxs = await Promise.all(Array.from({ length: n }, () => browser.newContext()));
  const ps = await Promise.all(ctxs.map(c => c.newPage()));
  return { ps, close: () => Promise.all(ctxs.map(c => c.close())) };
}

test("A coach's APRE-6 on her client's Back Squat is hers only; the template, another athlete and the next starter keep RPE", async ({ browser }) => {
  const { ps: [coach, ana, bea, cy], close } = await pages(browser, 4);
  try {
    await coachAccount(coach);
    const { day1 } = await athleteWithProgram(ana, TEMPLATE);
    await athleteWithProgram(bea, TEMPLATE); // another athlete on the template, not Cole's client
    const anaId = await join(coach, ana);

    const [slot] = await day1Slots(ana, day1.id);
    expect(slot.progressionMode).toBeNull();

    // A mode is for one athlete: without one named, nothing is written.
    const unnamed = await coach.request.patch(`/api/coach/program-exercises/${slot.id}/progression-mode`, { data: { mode: "apre-6" } });
    expect(unnamed.status(), await unnamed.text()).toBe(400);
    expect((await unnamed.json() as { message: string }).message).toContain("Name the client");

    const set = await coach.request.patch(`/api/coach/program-exercises/${slot.id}/progression-mode`, { data: { clientUserId: anaId, mode: "apre-6" } });
    expect(set.status(), await set.text()).toBe(200);
    expect(await set.json()).toMatchObject({ id: slot.id, progressionMode: "apre-6", scope: "client" });

    // Ana trains it as APRE-6 …
    expect((await day1Slots(ana, day1.id))[0].progressionMode).toBe("apre-6");
    const anaAnchor = await ana.request.post("/api/workout/apre/anchor", { data: { programExerciseId: slot.id, anchorReps: 6, currentWeightLb: 135 } });
    expect(anaAnchor.status(), await anaAnchor.text()).toBe(200);

    // … Bea, on the same template, does not (on main: "apre-6", and her anchor call ran APRE maths).
    expect((await day1Slots(bea, day1.id))[0].progressionMode).toBeNull();
    const beaAnchor = await bea.request.post("/api/workout/apre/anchor", { data: { programExerciseId: slot.id, anchorReps: 6, currentWeightLb: 135 } });
    expect(beaAnchor.status(), await beaAnchor.text()).toBe(400);

    // Nor does the next athlete to start the template.
    await athleteWithProgram(cy, TEMPLATE);
    expect((await day1Slots(cy, day1.id))[0].progressionMode).toBeNull();

    // Bea is not Cole's client: he can't set her mode.
    const beaId = (await json<{ id: string }>(bea.request, "/api/auth/user")).id;
    const notMine = await coach.request.patch(`/api/coach/program-exercises/${slot.id}/progression-mode`, { data: { clientUserId: beaId, mode: "apre-6" } });
    expect(notMine.status()).toBe(403);

    // Back to RPE for Ana.
    const back = await coach.request.patch(`/api/coach/program-exercises/${slot.id}/progression-mode`, { data: { clientUserId: anaId, mode: "rpe" } });
    expect(back.status(), await back.text()).toBe(200);
    expect((await day1Slots(ana, day1.id))[0].progressionMode).toBeNull();
  } finally {
    await close();
  }
});

test("Tag main lifts with APRE-10 works while others share the template, and tags only her lifts", async ({ browser }) => {
  const { ps: [coach, ana, bea], close } = await pages(browser, 3);
  try {
    await coachAccount(coach);
    const { day1 } = await athleteWithProgram(ana, TEMPLATE);
    const anaId = await join(coach, ana);
    await athleteWithProgram(bea, TEMPLATE);
    const beaId = await join(coach, bea); // both Cole's clients, same template

    const before = await json<Summary>(coach.request, `/api/coach/clients/${anaId}/hypertrophy-summary`);
    expect(before.program?.apreModeCount).toBe(0);
    expect(before.program!.untaggedMainLifts.length).toBeGreaterThan(0);

    // The coach's client page: one tap, for Ana only (on main: 409 "shared by 1 other active athlete").
    await coach.setViewportSize({ width: 390, height: 844 });
    await coach.goto(`/coach/client/${anaId}`);
    const button = coach.getByTestId("button-apply-apre-defaults");
    await expect(button).toBeVisible({ timeout: 30_000 });
    await button.scrollIntoViewIfNeeded();
    const reply = coach.waitForResponse(r => r.url().includes("/apply-apre-defaults"));
    await button.click();
    const res = await reply;
    expect(res.status(), await res.text()).toBe(200);
    const body = await res.json() as { updated: number };
    expect(body.updated).toBeGreaterThan(0);
    await expect(coach.getByText("for this client only").first()).toBeVisible();
    await expect(coach.getByTestId("text-apre-mode-count")).toContainText(String(body.updated));
    expect(await coach.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await evidence(coach, "progression-mode-tag-client-only");

    const anaAfter = await json<Summary>(coach.request, `/api/coach/clients/${anaId}/hypertrophy-summary`);
    expect(anaAfter.program?.apreModeCount).toBe(body.updated);
    const beaAfter = await json<Summary>(coach.request, `/api/coach/clients/${beaId}/hypertrophy-summary`);
    expect(beaAfter.program?.apreModeCount).toBe(0);
    expect((await day1Slots(bea, day1.id)).some(s => s.progressionMode)).toBe(false);
    expect((await day1Slots(ana, day1.id)).some(s => s.progressionMode === "apre-10")).toBe(true);

    // Idempotent: a second tap tags nothing new.
    const again = await coach.request.post(`/api/coach/clients/${anaId}/programs/${anaAfter.program!.userProgramId}/apply-apre-defaults`);
    expect(again.status()).toBe(200);
    expect((await again.json() as { updated: number }).updated).toBe(0);
  } finally {
    await close();
  }
});

// Session B (2026-12-24), A's evaluation ask: a VBT per-athlete row end to
// end. Her coach's MVT and target velocity drive her own velocity maths (LVP
// e1RM at that MVT, drop check against that target, the coach's fatigue
// suggestion); another athlete on the template gets none of it, and the
// numbers go when the mode does.
test("A coach's VBT row with MVT and target velocity drives her velocity maths only", async ({ browser }) => {
  const { ps: [coach, ana, bea], close } = await pages(browser, 3);
  try {
    await coachAccount(coach);
    const { day1 } = await athleteWithProgram(ana, TEMPLATE);
    await athleteWithProgram(bea, TEMPLATE);
    const anaId = await join(coach, ana);
    const [slot] = await day1Slots(ana, day1.id);

    const set = await coach.request.patch(`/api/coach/program-exercises/${slot.id}/progression-mode`, {
      data: { clientUserId: anaId, mode: "vbt", vbtMvtMps: 0.25, vbtTargetVelocityMps: 0.6 },
    });
    expect(set.status(), await set.text()).toBe(200);
    expect(await set.json()).toMatchObject({ progressionMode: "vbt", vbtMvtMps: 0.25, vbtTargetVelocityMps: 0.6, scope: "client" });
    expect((await day1Slots(ana, day1.id))[0]).toMatchObject({ progressionMode: "vbt", vbtMvtMps: 0.25, vbtTargetVelocityMps: 0.6 });
    expect((await day1Slots(bea, day1.id))[0]).toMatchObject({ progressionMode: null, vbtMvtMps: null, vbtTargetVelocityMps: null });

    type Sample = { baselineMps: number | null; drop: { level: string; dropPct: number } | null; lvpFit: { mvtMps: number; e1RmLb: number } | null; suggestionId: number | null };
    const post = (page: Page, weightLb: number, velocityMps: number) =>
      page.request.post("/api/workout/vbt/sample", { data: { programExerciseId: slot.id, weightLb, velocityMps } });
    for (const [w, v] of [[95, 0.9], [135, 0.7]] as const) {
      const r = await post(ana, w, v);
      expect(r.status(), await r.text()).toBe(200);
    }
    // 20% under the coach's 0.60 m/s target: a stop-level drop, and his fatigue suggestion.
    const third = await post(ana, 185, 0.48);
    expect(third.status(), await third.text()).toBe(200);
    const s = await third.json() as Sample;
    expect(s.baselineMps).toBe(0.6);
    expect(s.drop).toMatchObject({ level: "stop", dropPct: 20 });
    expect(s.suggestionId).not.toBeNull();
    // Her load-velocity profile is solved at the coach's MVT, not the default.
    expect(s.lvpFit?.mvtMps).toBe(0.25);
    expect(s.lvpFit!.e1RmLb).toBeGreaterThan(185);

    // Bea, on the same template, is not in VBT mode.
    const beaSample = await post(bea, 135, 0.7);
    expect(beaSample.status(), await beaSample.text()).toBe(400);

    // Another mode takes the VBT numbers with it.
    const apre = await coach.request.patch(`/api/coach/program-exercises/${slot.id}/progression-mode`, {
      data: { clientUserId: anaId, mode: "apre-6", vbtMvtMps: 0.25, vbtTargetVelocityMps: 0.6 },
    });
    expect(apre.status(), await apre.text()).toBe(200);
    expect((await day1Slots(ana, day1.id))[0]).toMatchObject({ progressionMode: "apre-6", vbtMvtMps: null, vbtTargetVelocityMps: null });
    expect((await post(ana, 135, 0.7)).status()).toBe(400);
  } finally {
    await close();
  }
});
