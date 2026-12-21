/**
 * A kg athlete's loads and body weight reach the post-workout debrief and the
 * Nutritionist in kg (Session B, 2026-12-21).
 *
 * #71 put the workout chat and the coach AI report in her unit and left the
 * debrief open ("lbs total volume"). Running the same stand-in against the
 * other prompts that carry a load or a body weight found two on `main`
 * `6a8ca43`:
 * - Post-workout debrief (posted into her team thread): her 900 kg session
 *   reached the model as "1984 lbs total volume". The client sends the
 *   session volume in stored pounds.
 * - Nutritionist: "Body weight: 180 lbs" for an 81.6 kg athlete. Its
 *   protein-per-kilogram advice is the part most likely to quote it back.
 *
 * The stand-in is a test double (see `model-standin.ts`): this verifies what
 * the app sends, not what a live model writes.
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { json, register, uniqueEmail } from "./support";
import { ModelStandIn, promptText, startAppWithStandIn } from "./model-standin";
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

async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: app.baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });
  contexts.push(ctx);
  return ctx.newPage();
}

function marker(prefix: string): string {
  const letters = randomUUID().replace(/-/g, "").slice(0, 8).replace(/\d/g, d => "abcdefghij"[Number(d)]);
  return `${prefix}${letters}`;
}

const kgToLb = (kg: number) => Math.round(kg * LB_PER_KG * 1000) / 1000;

const BODY = {
  sex: "female", age: 31, heightInches: 66, currentWeightLb: 180, activityLevel: "moderately_active",
  trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

/** An athlete in `unit` with one finished session of her first lift: 3 × 5 at 60 kg (or 135 lb). */
async function athleteWithSession(page: Page, name: string, unit: "kg" | "lb") {
  await register(page, { email: uniqueEmail("aiunits"), firstName: name, intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: { ...BODY, name, goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength" },
  });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: unit } })).status()).toBe(200);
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
  const weightLb = unit === "kg" ? kgToLb(60) : 135;
  for (let n = 1; n <= 3; n++) {
    const r = await page.request.post("/api/set-logs", {
      data: { workoutLogId: logId, programExerciseId: first.id, exerciseId: first.exerciseId, setNumber: n, weight: weightLb, reps: 5, rpe: 7, completed: true },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  expect((await page.request.patch(`/api/workout-logs/${logId}`, { data: { isFinished: true } })).ok()).toBeTruthy();
  return { logId, volumeLb: 3 * 5 * weightLb };
}

for (const unit of ["kg", "lb"] as const) {
  test(`post-workout debrief: a ${unit} athlete's session volume reaches the model in ${unit}`, async ({ browser }) => {
    const page = await newPage(browser);
    const name = marker("Tova");
    const { logId, volumeLb } = await athleteWithSession(page, name, unit);
    const feedback = `Felt strong today ${marker("fb")}`;
    // As the summary screen sends it: the session volume in stored pounds.
    const r = await page.request.post(`/api/workout-logs/${logId}/rating`, {
      data: {
        ratingScore: 8, ratingFeedbackText: feedback, ratingTags: [],
        sessionStats: { setsCompleted: 3, elapsed: "24:00", volumeTotal: volumeLb, prs: 0, sessionLabel: "Full Body A" },
      },
    });
    expect(r.status(), await r.text()).toBe(200);

    const [req] = standIn.find(feedback);
    expect(req, "the debrief called the model").toBeTruthy();
    const p = promptText(req);
    if (unit === "kg") {
      expect(p).toContain("900 kg total volume");
      expect(p).toContain("The athlete loads in kilograms: give any load in kg.");
      expect(p).not.toMatch(/\d\s?lbs?\b/);
    } else {
      expect(p).toContain("2025 lb total volume");
      expect(p).toContain("The athlete loads in pounds: give any load in lb.");
    }
  });
}

test("Nutritionist: a kg athlete's body weight reaches the model in kg", async ({ browser }) => {
  const page = await newPage(browser);
  const name = marker("Lena");
  await register(page, { email: uniqueEmail("aiunitsnut"), firstName: name, intent: "athlete" });
  const prof = await page.request.post("/api/profile", { data: { ...BODY, name, goalType: "gain_muscle", trainingGoal: "hypertrophy" } });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: "kg" } })).status()).toBe(200);

  const q = `How much protein do I need? ${marker("q")}`;
  const res = await page.request.post("/api/nutrition/dietitian/message", { data: { content: q } });
  expect(res.status(), await res.text()).toBe(200);
  const [req] = standIn.find(q);
  expect(req, "the Nutritionist called the model").toBeTruthy();
  const p = promptText(req);
  expect(p).toContain("- Body weight: 81.6 kg");
  expect(p).not.toMatch(/Body weight: [\d.]+ lbs?/);
});
