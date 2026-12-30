/**
 * What the app sends a model, and what it does with the answer, checked at
 * runtime against a local model stand-in (Session A, 2026-12-21).
 *
 * Session A (2026-12-20) named her training goal in every AI prompt, but the
 * workout chat, the coach's AI client report and the coach's morning briefing
 * call the OpenAI client, and the E2E server has no model: their prompts were
 * "type-checked only, runtime UNVERIFIED". The Nutritionist's prenatal target
 * context (Session B, 2026-12-20) was UNVERIFIED too. `model-standin.ts` runs
 * a second app server whose providers point at a local stand-in that records
 * each request. No real model is called; this verifies the app's side only.
 *
 * Found by running them, and fixed here:
 * - Workout chat: a kg athlete's 60 kg sets reached the model as
 *   "132.277lb × 5" and her body weight as "180lb".
 * - Workout chat: when the model call failed, the server's `error` event was
 *   swallowed in the client's parse guard and the reply bubble read "Done.".
 *   The provider's raw error text was sent to her browser.
 * - Coach AI report: a kg client's loads reached the model as
 *   "max 132.277 lbs". The model's JSON was stored unchecked: a reply with
 *   `recommendations` as one string crashed the shared report page. An empty
 *   reply was stored as a report.
 * - Coach briefing: a failed model call was stored as the day's briefing
 *   ("Briefing temporarily unavailable…" until midnight), and Refresh during
 *   an outage replaced a good briefing with it.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { evidence, json, register, uniqueEmail } from "./support";
import { ModelStandIn, promptText, startAppWithStandIn, type ModelRequest } from "./model-standin";
import { LB_PER_KG } from "../shared/weight-entry";

test.describe.configure({ mode: "serial" });

const standIn = new ModelStandIn();
let app: Awaited<ReturnType<typeof startAppWithStandIn>>;
const contexts: BrowserContext[] = [];

test.beforeAll(async () => {
  test.setTimeout(150_000);
  await standIn.start();
  app = await startAppWithStandIn(standIn);
});

test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => {});
  await app?.stop();
  await standIn.stop();
});

test.beforeEach(() => { standIn.responder = () => "Stand-in reply."; });

test.afterEach(async ({}, info) => {
  if (info.status !== info.expectedStatus) console.log(`--- stand-in app log (tail) ---\n${app.log().slice(-4000)}`);
});

async function newPage(browser: Browser, width = 390, height = 844): Promise<Page> {
  const ctx = await browser.newContext({
    baseURL: app.baseURL, viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    // The production session cookie is `secure`; the app trusts one proxy hop.
    extraHTTPHeaders: { "X-Forwarded-Proto": "https" },
  });
  contexts.push(ctx);
  return ctx.newPage();
}

/** A letters-only name no other request contains (first names are letters). */
function marker(prefix: string): string {
  const letters = randomUUID().replace(/-/g, "").slice(0, 8).replace(/\d/g, d => "abcdefghij"[Number(d)]);
  return `${prefix}${letters}`;
}

const kgToLb = (kg: number) => Math.round(kg * LB_PER_KG * 1000) / 1000;

const BODY = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 180, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

/** A strength athlete in kg on Fundamentals Full Body, with one finished session of its first lift at 60 kg × 5. */
async function kgStrengthAthlete(page: Page, name: string) {
  await register(page, { email: uniqueEmail("airt"), firstName: name, intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: { ...BODY, name, goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
  const programs = await json<Array<{ id: number; name: string }>>(page.request, "/api/programs");
  const program = programs.find(p => p.name === "Fundamentals Full Body")!;
  expect((await page.request.post("/api/user-programs", { data: { programId: program.id, currentWeek: 1, currentDay: 1, isActive: true } })).ok()).toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${program.id}/workouts`);
  const day1 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;
  const slots = await json<Array<{ id: number; exerciseId: number; orderIndex: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const first = [...slots].sort((a, b) => a.orderIndex - b.orderIndex)[0];

  const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
  expect(log.ok(), await log.text()).toBeTruthy();
  const { id: logId } = await log.json() as { id: number };
  for (let n = 1; n <= 3; n++) {
    const r = await page.request.post("/api/set-logs", {
      data: { workoutLogId: logId, programExerciseId: first.id, exerciseId: first.exerciseId, setNumber: n, weight: kgToLb(60), reps: 5, rpe: 7, completed: true },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  expect((await page.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  return { first, day1, userProgramId: active.id };
}

/** A coach with `athlete` on the roster. */
async function coachFor(athlete: Page, coach: Page, beforeAccept?: () => Promise<void>) {
  await register(coach, { email: uniqueEmail("airtcoach"), firstName: "Cole", intent: "coach" });
  // Sign-up lands her on the dashboard, which loads (and on a client joining,
  // reloads) the briefing in the background. Those loads ask the stand-in with
  // whatever responder is set at that moment, so they raced the briefing test's
  // outage and stored "Stand-in reply." as the day's briefing (CI on #97). The
  // API calls below don't need the page; specs that do, navigate it themselves.
  await coach.goto("about:blank");
  expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
  expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
  const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
  await beforeAccept?.();
  expect((await athlete.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();
}

/** The first alternative the chat offered the model (system prompt: "• Name (stimulus match: N%)"). */
function firstCandidate(r: ModelRequest): string | null {
  return /Candidate alternatives[^\n]*\n• ([^\n(]+?)(?: \(|\n|$)/.exec(promptText(r))?.[1]?.trim() ?? null;
}

async function openChatAndAsk(page: Page, question: string) {
  await page.goto("/workout");
  await expect(page.getByRole("button", { name: /log set 1\//i })).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("button-open-chat").click();
  await page.getByTestId("input-chat").fill(question);
  await page.getByTestId("button-send-chat").click();
}

test("workout chat: the model gets her goal and her kg loads, and its reply and swap reach her", async ({ browser }) => {
  const page = await newPage(browser);
  const name = marker("Rhea");
  await kgStrengthAthlete(page, name);
  const question = `Knee feels tight, can I swap this? ${marker("q")}`;
  standIn.responder = r => {
    if (!(r.provider === "anthropic" && r.body.stream && promptText(r).includes(question))) return "Stand-in reply.";
    const alt = firstCandidate(r);
    return `Hold 60 kg and keep the bar path tight.${alt ? ` [[SWAP:${alt}]]` : ""}`;
  };
  await openChatAndAsk(page, question);

  const reply = page.getByTestId("msg-assistant-2");
  await expect(reply).toContainText("Hold 60 kg and keep the bar path tight.", { timeout: 30_000 });
  await expect(reply).not.toContainText("[[SWAP");
  await expect(page.getByTestId("button-apply-swap-2")).toBeVisible();
  await evidence(page, "ai-runtime-01-workout-chat-reply-kg");

  const [req] = standIn.find(question).filter(r => r.provider === "anthropic");
  expect(req, "the chat called the model").toBeTruthy();
  const p = promptText(req);
  expect(p).toContain("Training goal: Maximal strength");
  expect(p).toContain("Prior performance (recent sets): 60 kg × 5 @RPE7");
  expect(p).toContain("Body: 81.6 kg");
  expect(p).toContain("The athlete loads in kilograms: give any load in kg.");
  // The stored pounds never reach the model for a kg athlete.
  expect(p).not.toMatch(/\d+(\.\d+)?\s?lbs?\b/);
});

test("workout chat: when the model fails she is told, not shown \"Done.\", and the provider's error stays on the server", async ({ browser }) => {
  const page = await newPage(browser);
  await kgStrengthAthlete(page, marker("Rhea"));
  standIn.responder = () => ({ fail: true });
  await openChatAndAsk(page, `Is this weight right? ${marker("q")}`);

  const reply = page.getByTestId("msg-assistant-2");
  await expect(reply).toHaveText("Coach is offline — try again in a moment.", { timeout: 30_000 });
  await expect(reply).not.toHaveText("Done.");
  await evidence(page, "ai-runtime-02-workout-chat-offline");

  // The event the browser gets says the coach couldn't answer; the
  // provider's own message is only in the server log.
  const res = await page.request.post("/api/workout/chat", {
    data: {
      question: "Ping", exercise: { name: "Back Squat" },
      sessionContext: { exerciseIndex: 0, totalExercises: 1, setsCompleted: 0, elapsed: "0:00" },
    },
  });
  const sse = await res.text();
  expect(sse).toContain("event: error");
  expect(sse).toContain("The coach couldn't answer just now.");
  expect(sse).not.toContain("stand-in");
});

test("coach AI report: a kg client's report is in kg and names her goal; the model's JSON is validated before it is stored or shown", async ({ browser }) => {
  const athlete = await newPage(browser);
  const coach = await newPage(browser);
  const name = marker("Mira");
  await kgStrengthAthlete(athlete, name);
  expect((await athlete.request.post("/api/body-composition", { data: { weight: 180 } })).ok()).toBeTruthy();
  await coachFor(athlete, coach);
  const me = await json<{ id: string }>(athlete.request, "/api/auth/user");

  // Malformed but usable: lists as strings or null, a trend row with no muscle group.
  standIn.responder = r => promptText(r).includes(`ATHLETE: ${name}`)
    ? JSON.stringify({
      progressSummary: "Squat is moving well at 60 kg.",
      volumeTrends: [{ trend: "up" }, { muscleGroup: "quads", trend: "Increasing", detail: "More working sets." }],
      recoveryStatus: "Sleep is steady.",
      potentialPlateaus: "Bench has stalled for two weeks",
      injuryRiskFlags: null,
      recommendations: "Add one back-off set on squat days",
    })
    : "{}";
  const made = await coach.request.post(`/api/coach/clients/${me.id}/ai-report`);
  expect(made.status(), await made.text()).toBe(200);
  const report = await made.json() as { shareToken: string; reportJson: Record<string, unknown> };
  expect(report.reportJson.recommendations).toEqual(["Add one back-off set on squat days"]);
  expect(report.reportJson.potentialPlateaus).toEqual(["Bench has stalled for two weeks"]);
  expect(report.reportJson.injuryRiskFlags).toEqual([]);
  expect(report.reportJson.volumeTrends).toEqual([{ muscleGroup: "quads", trend: "increasing", detail: "More working sets." }]);

  const [req] = standIn.find(`ATHLETE: ${name}`);
  const p = promptText(req);
  expect(p).toContain("Training goal: Maximal strength");
  expect(p).toContain("Current weight: 81.6 kg");
  expect(p).toMatch(/: 3 sets, max 60 kg/);
  expect(p).toContain("Loads and body weight above are in kilograms (kg)");
  expect(p).not.toMatch(/\blbs?\b/);

  // The share link renders the stored report (it crashed on a string list).
  await coach.goto(`/coach/report/${report.shareToken}`);
  await expect(coach.getByText("Add one back-off set on squat days")).toBeVisible({ timeout: 20_000 });
  await expect(coach.getByText("Bench has stalled for two weeks")).toBeVisible();
  await evidence(coach, "ai-runtime-03-coach-report-share", { fullPage: true });

  // An empty reply is not a report: nothing is stored, and the coach is told.
  const before = (await json<unknown[]>(coach.request, `/api/coach/clients/${me.id}/ai-reports`)).length;
  standIn.responder = () => "{}";
  const empty = await coach.request.post(`/api/coach/clients/${me.id}/ai-report`);
  expect(empty.status()).toBe(502);
  expect((await empty.json() as { message: string }).message).toMatch(/came back empty/);
  expect((await json<unknown[]>(coach.request, `/api/coach/clients/${me.id}/ai-reports`)).length).toBe(before);
});

type Briefing = { id: number; body: string; generatedAt: string | null; unavailable?: boolean };

test("coach briefing: names her goal; an outage is not stored as the day's briefing and Refresh doesn't replace a good one", async ({ browser }) => {
  const athlete = await newPage(browser);
  const coach = await newPage(browser);
  const name = marker("Noor");
  await kgStrengthAthlete(athlete, name);
  // Her dashboard stores today's briefing while her roster is still empty
  // (as signing up and landing on it does).
  await coachFor(athlete, coach, async () => {
    expect((await json<Briefing>(coach.request, "/api/coach/briefing")).body).toMatch(/^No clients on roster yet/);
  });

  // 1. The model is down when the coach opens the dashboard after her first
  // client joined: she sees the roster snapshot, not "No clients on roster yet".
  standIn.responder = () => ({ fail: true });
  const down = await json<Briefing>(coach.request, "/api/coach/briefing");
  expect(down.body).toMatch(/^Briefing temporarily unavailable\. Roster snapshot: 1 active client/);
  expect(down.unavailable).toBe(true);
  expect(down.generatedAt).toBeNull();

  // 2. It recovers: the next load writes the briefing (it used to keep the fallback all day).
  const BRIEF = `PRIORITY CLIENT: ${name} — strength block, squat at 60 kg.\n\nTODAY'S ACTIONS: Check her sleep.\n\nSTRATEGIC INSIGHT: Adherence is building.`;
  standIn.responder = r => promptText(r).includes(name) ? BRIEF : "Stand-in reply.";
  const up = await json<Briefing>(coach.request, "/api/coach/briefing");
  expect(up.body).toBe(BRIEF);
  expect(up.id).toBeGreaterThan(0);
  const [req] = standIn.find(`${name} — `).filter(r => /morning briefing/.test(promptText(r)));
  expect(promptText(req)).toContain(`${name} — Maximal strength, adherence`);

  // 3. Refresh during a second outage: told it failed, and the good briefing stays.
  standIn.responder = () => ({ fail: true });
  const refresh = await coach.request.post("/api/coach/briefing/regenerate");
  expect(refresh.status()).toBe(503);
  expect((await refresh.json() as { message: string }).message).toMatch(/current briefing is unchanged/);
  expect((await json<Briefing>(coach.request, "/api/coach/briefing")).body).toBe(BRIEF);

  await coach.goto("/coach");
  await expect(coach.getByTestId("card-briefing")).toContainText("PRIORITY CLIENT:", { timeout: 20_000 });
  await coach.getByTestId("card-briefing").scrollIntoViewIfNeeded();
  await evidence(coach, "ai-runtime-04-coach-briefing");
});

test("Nutritionist: a prenatal athlete's prompt carries maintenance calories and the paused deficit, never a deficit target", async ({ browser }) => {
  const page = await newPage(browser);
  const name = marker("Ines");
  await register(page, { email: uniqueEmail("airtpre"), firstName: name, intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: { ...BODY, currentWeightLb: 160, name, goalType: "lose_fat", goalSubType: "lose_weight", goalAggressiveness: 5, pathway: "fatLoss", trainingGoal: "fat_loss" },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  const parq = await page.request.put("/api/assessments/parq_plus", {
    data: {
      resultJson: { heartCondition: "no", chestPainActivity: "no", chestPainRest: "no", balanceLoss: "no", boneJointProblem: "no", bloodPressureMeds: "no", otherReason: "no" },
      acceptedDisclaimerAt: new Date().toISOString(),
    },
  });
  expect(parq.ok(), await parq.text()).toBeTruthy();
  const due = new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10);
  expect((await page.request.post("/api/profile/change-pathway", { data: { pathway: "intrapartum", dueDate: due } })).ok()).toBeTruthy();
  const t = await json<{ fatLoss: { tdee: number; calories: number; appliedDeficitKcal: number } }>(page.request, "/api/nutrition/targets");
  expect(t.fatLoss.appliedDeficitKcal).toBe(0);

  const q = `What should I eat after training? ${marker("q")}`;
  standIn.responder = () => "Stand-in reply.";
  const res = await page.request.post("/api/nutrition/dietitian/message", { data: { content: q } });
  expect(res.status(), await res.text()).toBe(200);
  const [req] = standIn.find(q);
  expect(req, "the Nutritionist called the model").toBeTruthy();
  const p = promptText(req);
  expect(p).toContain(`- Calorie target (today, pathway-adjusted): ${t.fatLoss.calories} kcal/day`);
  expect(t.fatLoss.calories).toBe(t.fatLoss.tdee);
  expect(p).toContain("Prenatal pathway: no calorie deficit is set and you must not recommend one or any weight-loss target.");
  expect(p).toMatch(/midwife or obstetrician/i);
  expect(p).not.toMatch(/−?\d+(\.\d+)? ?lb\/week/);
});
