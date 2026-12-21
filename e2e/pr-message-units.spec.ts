/**
 * PR messages read in the athlete's unit (Session B, 2026-12-21).
 *
 * Found while checking #71's unit work across the other places a load is
 * written into text, on `main` `6a8ca43`:
 * - Her Inbox "Strong session" insight, written after every finished
 *   workout, read "You hit 132.277 lb × 5 reps" to a kg athlete who lifted
 *   60 kg.
 * - Her coach's PR alert read "estimated 1RM 154 lbs (prev 129)" for her
 *   70 kg estimate. Her coach sees her loads in kg everywhere else
 *   (2026-12-16/17).
 */
import { test, expect, type Page } from "@playwright/test";
import { evidence, json, register, uniqueEmail } from "./support";
import { LB_PER_KG } from "../shared/weight-entry";

const kgToLb = (kg: number) => Math.round(kg * LB_PER_KG * 1000) / 1000;

const BODY = {
  name: "Tess", sex: "female", age: 30, heightInches: 66, currentWeightLb: 160, activityLevel: "moderately_active",
  goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength",
  trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
};

async function athlete(page: Page, unit: "kg" | "lb") {
  await register(page, { email: uniqueEmail("prunits"), firstName: "Tess", intent: "athlete" });
  expect((await page.request.post("/api/profile", { data: BODY })).ok()).toBeTruthy();
  expect((await page.request.patch("/api/me/preferences", { data: { unitWeight: unit } })).status()).toBe(200);
  const programs = await json<Array<{ id: number; name: string }>>(page.request, "/api/programs");
  const program = programs.find(p => p.name === "Fundamentals Full Body")!;
  expect((await page.request.post("/api/user-programs", { data: { programId: program.id, currentWeek: 1, currentDay: 1, isActive: true } })).ok()).toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${program.id}/workouts`);
  const day1 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;
  const slots = await json<Array<{ id: number; exerciseId: number; orderIndex: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const first = [...slots].sort((a, b) => a.orderIndex - b.orderIndex)[0];
  /** One finished session: 3 × 5 at `weightLb`. */
  const session = async (weightLb: number) => {
    const log = await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } });
    expect(log.ok(), await log.text()).toBeTruthy();
    const { id } = await log.json() as { id: number };
    for (let n = 1; n <= 3; n++) {
      const r = await page.request.post("/api/set-logs", {
        data: { workoutLogId: id, programExerciseId: first.id, exerciseId: first.exerciseId, setNumber: n, weight: weightLb, reps: 5, rpe: 7, completed: true },
      });
      expect(r.ok(), await r.text()).toBeTruthy();
    }
    expect((await page.request.patch(`/api/workout-logs/${id}`, { data: { isFinished: true } })).ok()).toBeTruthy();
    return id;
  };
  return { session };
}

type Insight = { category: string; body: string };
const prInsight = async (page: Page, logId: number) => {
  let found: Insight | undefined;
  // Written fire-and-forget after Finish.
  await expect.poll(async () => {
    const list = await json<Array<Insight & { payload?: { workoutLogId?: number } }>>(page.request, "/api/inbox?limit=100");
    found = list.find(i => i.category === "pr" && i.payload?.workoutLogId === logId);
    return !!found;
  }, { timeout: 15_000 }).toBe(true);
  return found!;
};

test("Inbox: the strong-session insight reads her lift in kg for a kg athlete", async ({ page }) => {
  const { session } = await athlete(page, "kg");
  const logId = await session(kgToLb(60));
  const insight = await prInsight(page, logId);
  expect(insight.body).toBe("You hit 60 kg × 5 reps. PR opportunity next time you train this lift.");

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/inbox");
  await expect(page.getByText("You hit 60 kg × 5 reps.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/132\.277/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await evidence(page, "pr-units-inbox-kg-320");
});

test("Inbox: the strong-session insight for a lb athlete is unchanged", async ({ page }) => {
  const { session } = await athlete(page, "lb");
  const logId = await session(135);
  expect((await prInsight(page, logId)).body).toBe("You hit 135 lb × 5 reps. PR opportunity next time you train this lift.");
});

for (const unit of ["kg", "lb"] as const) {
  test(`coach PR alert reads the estimated 1RM in her unit (${unit})`, async ({ browser }) => {
    const coach = await (await browser.newContext()).newPage();
    const page = await (await browser.newContext()).newPage();
    await register(coach, { email: uniqueEmail("prunitscoach"), firstName: "Cole", intent: "coach" });
    expect((await coach.request.patch("/api/coach/profile", { data: { businessName: "Cole Strength Co", displayName: "Coach Cole" } })).ok()).toBeTruthy();
    expect((await coach.request.patch("/api/coach/onboarding-complete")).ok()).toBeTruthy();
    const { token } = await (await coach.request.post("/api/coach/invite")).json() as { token: string };
    const { session } = await athlete(page, unit);
    expect((await page.request.post(`/api/coach/invite/${token}/accept`)).ok()).toBeTruthy();

    // 3 × 5 at 50 kg (110 lb), then 3 × 5 at 60 kg (135 lb): a PR.
    await session(unit === "kg" ? kgToLb(50) : 110);
    await session(unit === "kg" ? kgToLb(60) : 135);
    expect((await coach.request.post("/api/coach/alerts/scan")).ok()).toBeTruthy();
    const alerts = await json<Array<{ type: string; message: string }>>(coach.request, "/api/coach/alerts");
    const pr = alerts.find(a => a.type === "pr");
    expect(pr, "a PR alert was raised").toBeTruthy();
    // Epley: 60 × (1 + 5/30) = 70; 50 → 58.3. In lb: 135 → 157.5; 110 → 128.3.
    if (unit === "kg") {
      expect(pr!.message).toMatch(/estimated 1RM 70 kg \(prev 58 kg\)$/);
      expect(pr!.message).not.toMatch(/lbs?\b/);
    } else {
      expect(pr!.message).toMatch(/estimated 1RM 158 lb \(prev 128 lb\)$/);
    }
  });
}
