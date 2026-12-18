/**
 * P3 (2026-12-18): her goal picks the plan she's offered, and a goal change
 * reaches it.
 *
 * On `main`:
 * - "Get Stronger" (stored as goalType gain_muscle) was recommended the
 *   hypertrophy split Fundamentals Upper/Lower, because templates were
 *   ranked by the calorie bucket.
 * - A rehab athlete was offered Fundamentals Full Body with one-tap start.
 * - Changing her goal in the Profile goal sheet left trainingGoal and the
 *   recommendation on the old goal (the sheet echoes the stored goal back).
 * - Re-running the Profile macro calculation (goalType gain_muscle, no
 *   trainingGoal) turned a maximal-strength goal into hypertrophy.
 */
import { test, expect, type Page } from "@playwright/test";
import pg from "pg";
import { completeAthleteOnboarding, evidence, json, register, uniqueEmail } from "./support";

type Profile = { trainingGoal: string | null; goalType: string; pathway: string | null; recommendedProgramId: number | null };
type Program = { id: number; name: string; type: string };

async function programName(page: Page, id: number | null) {
  if (id == null) return null;
  const programs = await json<Program[]>(page.request, "/api/programs");
  return programs.find(p => p.id === id)?.name ?? `#${id}`;
}

test("Get Stronger is offered the strength template, and changing her goal in Profile re-picks it", async ({ page }) => {
  await register(page, { email: uniqueEmail("strong"), firstName: "Rae", intent: "athlete" });
  await completeAthleteOnboarding(page, { name: "Rae", goal: "strength", equipment: ["full-gym"] });

  const p0 = await json<Profile>(page.request, "/api/profile");
  expect([p0.trainingGoal, p0.goalType]).toEqual(["maximal_strength", "gain_muscle"]);
  // Soft, so a regression here still lets the goal-sheet half below report.
  expect.soft(await programName(page, p0.recommendedProgramId)).toBe("Powerbuilding 4x/Week");

  const card = page.getByTestId("empty-session-recommended");
  await expect.soft(card).toContainText("Powerbuilding 4x/Week");
  await expect.soft(page.getByTestId("empty-session-recommended-why")).toContainText("Picked for maximal strength");
  await evidence(page, "goal-01-today-strength-recommendation");

  // Profile → Edit goal → Lose Weight → Save. The sheet re-sends the whole
  // profile, including the old trainingGoal.
  await page.goto("/profile");
  await page.getByTestId("button-edit-goal").click();
  await page.getByTestId("button-subtype-lose_weight").click();
  await evidence(page, "goal-02-profile-edit-goal-sheet");
  const saved = page.waitForResponse(r => r.url().endsWith("/api/profile") && r.request().method() === "POST");
  await page.getByTestId("button-save-goal-edit").click();
  const savedRes = await saved;
  expect(savedRes.ok(), `${savedRes.status()} ${await savedRes.text()}`).toBeTruthy();

  const p1 = await json<Profile>(page.request, "/api/profile");
  expect(p1.goalType).toBe("lose_fat");
  expect(p1.trainingGoal).toBe("fat_loss");
  expect(await programName(page, p1.recommendedProgramId)).toBe("Fundamentals Full Body");

  // The AI reads the new goal straight away.
  const memory = await json<Array<{ key: string; value: string }>>(page.request, "/api/coaching-memory");
  expect(memory.find(m => m.key === "primary_goal")?.value ?? "").toMatch(/^body-fat reduction/);

  await page.goto("/");
  await expect(page.getByTestId("empty-session-recommended")).toContainText("Fundamentals Full Body");
  await expect(page.getByTestId("empty-session-recommended-why")).toContainText("Picked for body-fat reduction");
  await evidence(page, "goal-03-today-after-goal-change");
});

test("Re-running the Profile macro calculation keeps a maximal-strength goal and its template", async ({ page }) => {
  await register(page, { email: uniqueEmail("recalc"), firstName: "Ito", intent: "athlete" });
  const base = {
    name: "Ito", sex: "male", age: 30, heightInches: 70, currentWeightLb: 180, activityLevel: "moderately_active",
    goalType: "gain_muscle", pathway: "hypertrophy", trainingGoal: "maximal_strength", trainingExperience: "intermediate",
    daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
  };
  expect((await page.request.post("/api/profile", { data: base })).ok()).toBeTruthy();
  const before = await json<Profile>(page.request, "/api/profile");
  expect(before.trainingGoal).toBe("maximal_strength");

  // The Profile wizard's calls (client/src/pages/profile.tsx): calculate-macros
  // without trainingGoal, then a profile save with goalType + the returned id.
  const macros = await page.request.post("/api/profile/calculate-macros", {
    data: { sex: "male", age: 30, heightInches: 70, currentWeightLb: 180, activityLevel: "moderately_active", goalType: "gain_muscle", pathway: "hypertrophy" },
  });
  expect(macros.ok(), await macros.text()).toBeTruthy();
  const m = await macros.json() as { calories: number; recommendedProgramId: number | null };
  const save = await page.request.post("/api/profile", {
    data: { goalType: "gain_muscle", pathway: "hypertrophy", recommendedCalories: m.calories, recommendedProgramId: m.recommendedProgramId, onboardingCompleted: true },
  });
  expect(save.ok(), await save.text()).toBeTruthy();

  const after = await json<Profile>(page.request, "/api/profile");
  expect(after.trainingGoal).toBe("maximal_strength");
  expect(await programName(page, m.recommendedProgramId)).toBe("Powerbuilding 4x/Week");
  expect(await programName(page, before.recommendedProgramId)).toBe("Powerbuilding 4x/Week");
  expect(await programName(page, after.recommendedProgramId)).toBe("Powerbuilding 4x/Week");
});

test("A rehab athlete is not offered a ready-made template, and Today says why", async ({ page }) => {
  await register(page, { email: uniqueEmail("rehab"), firstName: "Noor", intent: "athlete" });
  await completeAthleteOnboarding(page, { name: "Noor", goal: "rehab", equipment: ["full-gym"] });

  const p = await json<Profile>(page.request, "/api/profile");
  expect([p.trainingGoal, p.pathway]).toEqual(["return_to_activity", "rehab"]);
  expect(p.recommendedProgramId).toBeNull();

  const empty = page.getByTestId("empty-session");
  await expect(empty).toContainText("No ready-made program is written for a return to activity");
  await expect(page.getByTestId("empty-session-recommended")).toHaveCount(0);
  await expect(page.getByTestId("button-start-recommended")).toHaveCount(0);
  await evidence(page, "goal-04-today-rehab-no-template");
});

/** The throwaway E2E database (refuses anything not on this machine), to plant a row as an older build stored it. */
function localDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("goal-recommendation.spec needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to write to non-local database host ${host}`);
  return new pg.Client({ connectionString: url });
}

async function hypertrophyAthlete(page: Page, firstName: string) {
  await register(page, { email: uniqueEmail(firstName.toLowerCase()), firstName, intent: "athlete" });
  const r = await page.request.post("/api/profile", {
    data: {
      name: firstName, sex: "female", age: 31, heightInches: 65, currentWeightLb: 140, activityLevel: "moderately_active",
      goalType: "gain_muscle", pathway: "hypertrophy", trainingExperience: "intermediate", daysPerWeek: 4,
      sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
    },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const p = await json<Profile & { userId: string }>(page.request, "/api/profile");
  expect([p.trainingGoal, await programName(page, p.recommendedProgramId)]).toEqual(["hypertrophy", "Fundamentals Upper/Lower"]);
  return p;
}

test("Accepting an assessment's rehab pathway drops the template; leaving it re-picks one for her own goal", async ({ page }) => {
  await hypertrophyAthlete(page, "Ana");
  const r = await page.request.post("/api/assessments/apply-pathway", { data: { pathway: "rehab", reason: "e2e" } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const p = await json<Profile>(page.request, "/api/profile");
  expect(p.pathway).toBe("rehab");
  expect(p.trainingGoal).toBe("hypertrophy"); // her own goal is kept; she reads as return to activity while on rehab
  expect(p.recommendedProgramId).toBeNull();
  await page.goto("/");
  await expect(page.getByTestId("empty-session")).toContainText("No ready-made program is written for a return to activity");
  await expect(page.getByTestId("empty-session")).toContainText("conflict with your pathway");

  // A non-clinical assessment switch moves the goal and the template with it.
  const ath2 = await page.context().browser()!.newContext();
  const page2 = await ath2.newPage();
  await hypertrophyAthlete(page2, "Bea");
  expect((await page2.request.post("/api/assessments/apply-pathway", { data: { pathway: "fatLoss" } })).ok()).toBeTruthy();
  const p2 = await json<Profile>(page2.request, "/api/profile");
  expect(p2.trainingGoal).toBe("fat_loss");
  expect(await programName(page2, p2.recommendedProgramId)).toBe("Fundamentals Full Body");
  await ath2.close();
});

test("A template stored by an older build is not offered to a rehab athlete, and is not claimed for her goal", async ({ page }) => {
  const p = await hypertrophyAthlete(page, "Cy");
  const programs = await json<Program[]>(page.request, "/api/programs");
  const ppl = programs.find(x => x.type === "metcon")!; // not one of hypertrophy's picks
  const db = localDb();
  await db.connect();
  try {
    // As main stored it: a hypertrophy split that isn't this goal's pick under the new ranking...
    await db.query("update user_profiles set recommended_program_id = $1 where user_id = $2", [ppl.id, p.userId]);
    await page.goto("/");
    await expect(page.getByTestId("empty-session-recommended")).toContainText(ppl.name);
    await expect(page.getByTestId("empty-session-recommended-why")).toContainText("Picked from your answers during setup");
    // ...and a rehab athlete whose old template was never cleared.
    await db.query("update user_profiles set pathway = 'rehab', recommended_program_id = $1 where user_id = $2", [ppl.id, p.userId]);
  } finally {
    await db.end();
  }
  await page.reload();
  await expect(page.getByTestId("empty-session")).toContainText("No ready-made program is written for a return to activity");
  await expect(page.getByTestId("button-start-recommended")).toHaveCount(0);
});
