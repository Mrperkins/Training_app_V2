/**
 * The AI Program Builder builds around her goal, and its program is checked
 * before it is shown or saved (P3, Session A 2026-12-22).
 *
 * On `main` `fe252d3`:
 * - The prompt named the quiz's five-way goal (default "hypertrophy"), not
 *   her goal, and carried no reps, rest or effort from her goal profile.
 *   Her lifts were labelled "(lbs)" whatever unit she typed them in.
 * - The model's JSON was returned as parsed and `POST /api/ai-program/save`
 *   stored whatever was posted: a postpartum athlete's program kept Box
 *   Jump and Burpee, a 3-rep goblet squat at RPE 9, and nine training days
 *   for a 3-day week.
 * - A reply that wasn't JSON was a 500.
 *
 * The stand-in is a test double (see `model-standin.ts`): this verifies what
 * the app sends and how it treats the reply, not what a live model writes.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { evidence, json, register, uniqueEmail } from "./support";
import { ModelStandIn, promptText, startAppWithStandIn } from "./model-standin";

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

async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: app.baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });
  contexts.push(ctx);
  return ctx.newPage();
}

function marker(prefix: string): string {
  const letters = randomUUID().replace(/-/g, "").slice(0, 8).replace(/\d/g, d => "abcdefghij"[Number(d)]);
  return `${prefix}${letters}`;
}

const BODY = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 150, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

const QUIZ = {
  experienceLevel: "intermediate", daysPerWeek: 3, sessionLengthMin: 60,
  equipment: ["Barbell", "Dumbbell", "Cable", "Machine", "Bench"], includeCardio: false,
  currentLifts: {}, weakPoints: [], injuries: "",
};

const ex = (name: string, more: Record<string, unknown> = {}) => ({
  name, muscleGroup: "Quads", equipment: "Dumbbell", sets: 3, reps: "8-10", rpe: 7, restTime: "90s", notes: "", ...more,
});

/** What a model might write for a postpartum athlete despite the guardrails. */
const RISKY_PROGRAM = {
  programName: "Bounce Back", description: "Three days.", totalWeeks: 8, type: "hypertrophy",
  workouts: [
    { dayNumber: 1, dayLabel: "Lower", exercises: [ex("Box Jump", { equipment: "Bodyweight" }), ex("Goblet Squat", { reps: "3", rpe: 9 }), ex("Burpee", { equipment: "Bodyweight" })] },
    { dayNumber: 2, dayLabel: "Upper", exercises: [ex("Dumbbell Row", { muscleGroup: "Back" })] },
  ],
  cardioSessions: [], progressionNotes: "Add a rep a week.",
};

async function postpartumAthlete(page: Page, name: string) {
  await register(page, { email: uniqueEmail("aiprogpp"), firstName: name, intent: "athlete" });
  const base = { ...BODY, name, goalType: "maintain", pathway: "hypertrophy", trainingGoal: "power" };
  expect((await page.request.post("/api/profile", { data: base })).ok()).toBeTruthy();
  const r = await page.request.post("/api/profile", {
    data: { ...base, pathway: "postpartum", postpartumStartDate: new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10) },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
}

type Gen = { program: { type: string; workouts: Array<{ dayNumber: number; dayLabel: string; exercises: Array<{ name: string; reps: string; rpe: number | null; sets: number }> }> }; adjustments: string[]; goal: string };

test("postpartum: impact work is removed, effort and reps kept to return-to-activity limits, and the preview says why", async ({ browser }) => {
  const page = await newPage(browser);
  const name = marker("Ama");
  await postpartumAthlete(page, name);
  standIn.responder = () => JSON.stringify(RISKY_PROGRAM);

  // A cached client still sends the old five-way goal: the pathway outranks it.
  const res = await page.request.post("/api/ai-program/generate", { data: { ...QUIZ, primaryGoal: "hypertrophy", injuries: `None (${name})` } });
  expect(res.status(), await res.text()).toBe(200);
  const gen = await res.json() as Gen;
  const [req] = standIn.find(name);
  expect(req, "the builder called the model").toBeTruthy();
  const p = promptText(req);
  expect(p).toContain("PROGRAM GOAL: Return to activity");
  expect(p).toContain("Her training goal on Aithos: Return to activity (set by the postpartum pathway; that pathway's limits come before any training goal).");
  expect(p).toContain("no sets below 8 reps; RPE 7 at most");
  expect(p).not.toContain("Primary Goal: hypertrophy");

  expect(gen.goal).toBe("return_to_activity");
  expect(gen.program.type).toBe("return_to_activity");
  const names = gen.program.workouts.flatMap(w => w.exercises.map(e => e.name));
  expect(names).toEqual(["Goblet Squat", "Dumbbell Row"]);
  const goblet = gen.program.workouts[0].exercises[0];
  expect([goblet.reps, goblet.rpe]).toEqual(["8-15", 7]);
  expect(gen.adjustments).toContain("Removed Box Jump: jumps and impact work aren't part of return to activity.");
  expect(gen.adjustments).toContain("Removed Burpee: jumps and impact work aren't part of return to activity.");

  // Saving re-checks what is posted: an old client posting the raw model
  // program still gets no Box Jump in her program.
  const save = await page.request.post("/api/ai-program/save", { data: { program: RISKY_PROGRAM } });
  expect(save.status(), await save.text()).toBe(200);
  const { programId } = await save.json() as { programId: number };
  const days = await json<Array<{ id: number; dayNumber: number }>>(page.request, `/api/programs/${programId}/workouts`);
  expect(days.length).toBe(2);
  const saved: Array<{ name: string; reps: string; rpe: number | null }> = [];
  for (const d of [...days].sort((a, b) => a.dayNumber - b.dayNumber)) {
    const rows = await json<Array<{ exerciseId: number; orderIndex: number; reps: string; rpe: number | null }>>(page.request, `/api/program-workouts/${d.id}/exercises`);
    for (const row of [...rows].sort((a, b) => a.orderIndex - b.orderIndex)) {
      const e = await json<{ name: string }>(page.request, `/api/exercises/${row.exerciseId}`);
      saved.push({ name: e.name, reps: row.reps, rpe: row.rpe });
    }
  }
  expect(saved).toEqual([{ name: "Goblet Squat", reps: "8-15", rpe: 7 }, { name: "Dumbbell Row", reps: "8-10", rpe: 7 }]);
});

test("strength athlete in kg with a secondary goal: the prompt carries her goal profile, secondary dose and lifts in kg", async ({ browser }) => {
  const page = await newPage(browser);
  const name = marker("Sigrid");
  await register(page, { email: uniqueEmail("aiprogstr"), firstName: name, intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: { ...BODY, name, goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength", secondaryGoal: "endurance" },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  standIn.responder = () => JSON.stringify({ ...RISKY_PROGRAM, workouts: [{ dayNumber: 1, dayLabel: "Squat day", exercises: [ex("Back Squat", { equipment: "Barbell", reps: "3", rpe: 10 }), ex("Box Jump", { equipment: "Bodyweight", rpe: 6 })] }] });

  const res = await page.request.post("/api/ai-program/generate", {
    data: { ...QUIZ, trainingGoal: "maximal_strength", liftUnit: "kg", currentLifts: { squat: 140, deadlift: 170 }, injuries: `None (${name})` },
  });
  expect(res.status(), await res.text()).toBe(200);
  const gen = await res.json() as Gen;
  const p = promptText(standIn.find(name)[0]);
  expect(p).toContain("- Primary Goal: Maximal strength");
  expect(p).toContain("Her training goal on Aithos: Maximal strength; secondary: endurance.");
  expect(p).toContain("- Main lifts: 1-6 reps; accessories 6-12 reps.");
  expect(p).toContain("never above RPE 9");
  expect(p).toContain("- Rest on main lifts: 180–300 s.");
  expect(p).toContain("- Secondary goal: endurance at a maintenance dose");
  expect(p).toContain("Current Lifts (kg, estimated 1RM): Bench unknown, Squat 140, Deadlift 170");
  expect(p).toContain("The athlete loads in kilograms: give any load in kg.");
  expect(p).not.toContain("(lbs)");

  // Heavy triples and jumps are hers to do; RPE 10 is capped at her goal's 9.
  const [squat, jump] = gen.program.workouts[0].exercises;
  expect([squat.name, squat.reps, squat.rpe]).toEqual(["Back Squat", "3", 9]);
  expect(jump.name).toBe("Box Jump");
  expect(gen.adjustments).toEqual(["Effort capped at RPE 9 on 1 exercise: maximal strength leaves at least 1 rep in reserve."]);
});

test("malformed model output: extra days dropped and renumbered, bad numbers coerced; a non-JSON reply is a 502", async ({ browser }) => {
  const page = await newPage(browser);
  const name = marker("Noor");
  await register(page, { email: uniqueEmail("aiprogbad"), firstName: name, intent: "athlete" });
  expect((await page.request.post("/api/profile", { data: { ...BODY, name, goalType: "gain_muscle", trainingGoal: "hypertrophy" } })).ok()).toBeTruthy();
  standIn.responder = () => JSON.stringify({
    programName: "Too Many Days",
    workouts: Array.from({ length: 9 }, (_, i) => ({ dayNumber: 1, dayLabel: `Day ${i + 1}`, exercises: [ex("Bench Press", { equipment: "Barbell", sets: "lots", rpe: "11" })] })),
  });
  const res = await page.request.post("/api/ai-program/generate", { data: { ...QUIZ, trainingGoal: "hypertrophy" } });
  expect(res.status(), await res.text()).toBe(200);
  const gen = await res.json() as Gen;
  expect(gen.program.workouts.map(w => w.dayNumber)).toEqual([1, 2, 3]);
  expect(gen.program.workouts[0].exercises[0]).toMatchObject({ sets: 3, rpe: 10 });
  expect(gen.adjustments[0]).toBe("The model wrote 9 training days; you asked for 3, so the extra days were left out.");

  standIn.responder = () => "Sorry, I can't help with that.";
  const bad = await page.request.post("/api/ai-program/generate", { data: { ...QUIZ, trainingGoal: "hypertrophy" } });
  expect(bad.status()).toBe(502);
  expect((await bad.json()).message).toBe("The AI coach's program couldn't be read. Try again.");
});

async function noHorizontalOverflow(page: Page) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
}

test("builder UI: her goal is preselected; the preview names the goal and lists what was changed", async ({ browser }) => {
  for (const width of [390, 320]) {
    const page = await newPage(browser);
    await page.setViewportSize({ width, height: 844 });
    const name = marker("Pia");
    await register(page, { email: uniqueEmail("aiprogui"), firstName: name, intent: "athlete" });
    expect((await page.request.post("/api/profile", { data: { ...BODY, name, goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" } })).ok()).toBeTruthy();
    expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);
    standIn.responder = () => JSON.stringify({ ...RISKY_PROGRAM, workouts: [{ dayNumber: 1, dayLabel: "Squat day", exercises: [ex("Back Squat", { equipment: "Barbell", reps: "3", rpe: 10 })] }] });

    await page.goto("/ai-program");
    await page.getByTestId("button-next-step").click();
    const own = page.getByTestId("button-goal-maximal_strength");
    await expect(own).toHaveAttribute("aria-checked", "true");
    await expect(own).toContainText("Your goal");
    await expect(page.getByTestId("button-goal-hypertrophy")).toHaveAttribute("aria-checked", "false");
    await noHorizontalOverflow(page);
    await evidence(page, `ai-program-01-goal-step-${width}`);
    // Lifts step asks in her unit.
    for (let i = 0; i < 3; i++) await page.getByTestId("button-next-step").click();
    await expect(page.getByText("Enter approximate 1RM in kg (optional)")).toBeVisible();
    await page.getByTestId("input-lift-squat").fill("140");
    await page.getByTestId("button-next-step").click();
    await page.getByTestId("button-next-step").click();
    await page.getByTestId("input-injuries").fill(`None (${name})`);
    await page.getByTestId("button-next-step").click();

    await expect(page.getByTestId("section-program-preview")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("badge-program-goal")).toHaveText("Maximal strength");
    await expect(page.getByTestId("card-program-adjustments")).toContainText("Effort capped at RPE 9 on 1 exercise: maximal strength leaves at least 1 rep in reserve.");
    await expect(page.getByTestId("exercise-0-0")).toContainText("RPE 9");
    await noHorizontalOverflow(page);
    await evidence(page, `ai-program-02-preview-${width}`);
    const p = promptText(standIn.find(name)[0]);
    expect(p).toContain("Squat 140");
    expect(p).toContain("The athlete loads in kilograms");
  }
});

test("builder UI: a postpartum athlete sees return to activity set by her pathway, with no picker", async ({ browser }) => {
  const page = await newPage(browser);
  await page.setViewportSize({ width: 390, height: 844 });
  await postpartumAthlete(page, marker("Ama"));
  standIn.responder = () => JSON.stringify(RISKY_PROGRAM);
  await page.goto("/ai-program");
  await page.getByTestId("button-next-step").click();
  await expect(page.getByTestId("text-program-goal")).toHaveText("Return to activity");
  await expect(page.getByTestId("section-goal-clinical")).toContainText("Set by your postpartum pathway.");
  await expect(page.locator("[data-testid^=button-goal-]")).toHaveCount(0);
  await evidence(page, "ai-program-03-goal-step-postpartum-390");
  for (let i = 0; i < 5; i++) await page.getByTestId("button-next-step").click();
  await expect(page.getByTestId("button-next-step")).toHaveText(/Generate Program/);
  await page.getByTestId("button-next-step").click();
  await expect(page.getByTestId("section-program-preview")).toBeVisible({ timeout: 30_000 });
  const adj = page.getByTestId("card-program-adjustments");
  await expect(adj).toContainText("Removed Box Jump: jumps and impact work aren't part of return to activity.");
  await expect(adj).toContainText("Reps raised to 8-15 on 1 exercise");
  await expect(page.getByTestId("badge-program-goal")).toHaveText("Return to activity");
  await noHorizontalOverflow(page);
  await evidence(page, "ai-program-04-preview-postpartum-390", { fullPage: true });
});

test("Session B: model-written names don't get past her limits; a postpartum Lower Back athlete keeps none of hops, sumo deadlift or front squat (320 px)", async ({ browser }) => {
  // On `main` `cffd66f` the checker judged a name outside the catalog by
  // /jump|bound|hop\b|plyo/ alone and never applied the catalog generator's
  // skill cap, so all three of these were generated, shown and saved.
  const page = await newPage(browser);
  await page.setViewportSize({ width: 320, height: 760 });
  const name = marker("Efua");
  await postpartumAthlete(page, name);
  const prof = await page.request.post("/api/profile", { data: { injuries: ["Lower Back"] } });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  const program = {
    ...RISKY_PROGRAM,
    workouts: [{ dayNumber: 1, dayLabel: "Lower", exercises: [
      ex("Lateral Hops", { equipment: "Bodyweight" }), ex("Sumo Deadlift", { equipment: "Barbell", muscleGroup: "Hamstrings" }),
      ex("Front Squat", { equipment: "Barbell" }), ex("Glute Bridge", { equipment: "Bodyweight", muscleGroup: "Glutes" }),
    ] }],
  };
  standIn.responder = () => JSON.stringify(program);

  await page.goto("/ai-program");
  for (let i = 0; i < 6; i++) await page.getByTestId("button-next-step").click();
  await page.getByTestId("input-injuries").fill(`None (${name})`);
  await page.getByTestId("button-next-step").click();
  await expect(page.getByTestId("section-program-preview")).toBeVisible({ timeout: 30_000 });
  const adj = page.getByTestId("card-program-adjustments");
  await expect(adj).toContainText("Removed Lateral Hops: jumps and impact work aren't part of return to activity.");
  await expect(adj).toContainText("Removed Sumo Deadlift: it loads your lower back, which you told us about.");
  await expect(adj).toContainText("Removed Front Squat: high-skill lifts aren't part of return to activity.");
  await expect(page.getByText("1 exercise", { exact: true })).toBeVisible();
  await expect(page.getByTestId("badge-program-days")).toHaveText("1 Day/Week");
  await noHorizontalOverflow(page);
  await evidence(page, "ai-program-05-preview-postpartum-lowerback-320", { fullPage: true });

  // Saving the model's raw program re-checks it: none of the three is stored.
  const save = await page.request.post("/api/ai-program/save", { data: { program } });
  expect(save.status(), await save.text()).toBe(200);
  const { programId } = await save.json() as { programId: number };
  const [day] = await json<Array<{ id: number }>>(page.request, `/api/programs/${programId}/workouts`);
  const rows = await json<Array<{ exerciseId: number }>>(page.request, `/api/program-workouts/${day.id}/exercises`);
  const saved = await Promise.all(rows.map(r => json<{ name: string }>(page.request, `/api/exercises/${r.exerciseId}`).then(e => e.name)));
  expect(saved).toEqual(["Glute Bridge"]);
});
