import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const PASSWORD = "E2e-passw0rd-long";

export function uniqueEmail(prefix: string): string {
  // 48 random bits: specs create several accounts in the same millisecond.
  return `${prefix}+${Date.now()}.${randomUUID().replace(/-/g, "").slice(0, 12)}@e2e.test`;
}

/** Signs up through the real sign-up screen, exactly like a new user (role intent → /api/post-login). */
export async function register(page: Page, opts: { email: string; firstName: string; intent: "athlete" | "coach" }) {
  await page.goto(opts.intent === "coach" ? "/login-choice?role=coach" : "/login-choice");
  // The page first shows either the Create account / Sign in chooser or the
  // sign-up form. Wait for one of them: a one-shot isVisible() before the app
  // has rendered skipped the chooser and then waited forever for the form.
  const chooser = page.getByTestId("button-mode-register");
  const intent = page.getByTestId(`button-intent-${opts.intent}`);
  await expect(chooser.or(intent).first()).toBeVisible({ timeout: 30_000 });
  if (await chooser.isVisible()) await chooser.click();
  await intent.click();
  await page.getByTestId("input-first-name").fill(opts.firstName);
  await page.getByTestId("input-email").fill(opts.email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.getByTestId("checkbox-terms").check();
  await page.getByTestId("button-submit-auth").click();
  await page.waitForURL(url => !url.pathname.startsWith("/login-choice") && !url.pathname.startsWith("/api/"), { timeout: 30_000 });
}

/** Signs in an existing account in this page's context. */
export async function login(page: Page, email: string) {
  const res = await page.request.post("/api/auth/login", { data: { email, password: PASSWORD } });
  expect(res.status(), await res.text()).toBe(200);
}

export async function json<T>(req: APIRequestContext, url: string): Promise<T> {
  const res = await req.get(url);
  expect(res.ok(), `${url} → ${res.status()}`).toBeTruthy();
  return res.json() as Promise<T>;
}

/** Drives the 10-step core onboarding through the UI, then launches with the core profile. */
export async function completeAthleteOnboarding(page: Page, opts: { name: string; goal: string; equipment: string[]; injuries?: string[]; secondary?: string }) {
  await page.goto("/profile");
  const cont = page.getByTestId("button-onboarding-continue");
  const step = page.getByTestId("text-onboarding-step-title");

  await expect(step).toHaveText(/call you/i);
  await expect(page.getByTestId("input-onboarding-name")).toHaveValue(opts.name); // prefilled from sign-up
  await cont.click();

  await page.getByTestId("card-onboarding-sex-female").click();
  await cont.click();

  await expect(step).toHaveText(/basics/i);
  await cont.click();

  await page.getByTestId(`card-onboarding-goal-${opts.goal}`).click();
  await cont.click();
  // Some goals add a pathway-detail step; accept its defaults.
  if (await step.innerText().then(t => !/experience/i.test(t))) await cont.click();

  await expect(step).toHaveText(/experience/i);
  await page.getByTestId("card-onboarding-experience-intermediate").click();
  await cont.click();

  await expect(step).toHaveText(/how often/i);
  await cont.click();

  // Optional secondary-goal step (not on a clinical or return-to-activity goal).
  await expect(step).toHaveText(/secondary goal|access to/i);
  if (/secondary goal/i.test(await step.innerText())) {
    if (opts.secondary) await page.getByTestId(`card-onboarding-secondary-${opts.secondary}`).click();
    await cont.click();
  }

  await expect(step).toHaveText(/access to/i);
  for (const eq of opts.equipment) await page.getByTestId(`chip-onboarding-equipment-${eq}`).click();
  await cont.click();

  await expect(step).toHaveText(/injur/i);
  for (const inj of opts.injuries ?? ["none"]) await page.getByTestId(`chip-onboarding-injury-${inj}`).click();
  await cont.click();

  await expect(step).toHaveText(/diet/i);
  await page.getByTestId("chip-onboarding-diet-omnivore").click();
  await cont.click();

  await expect(step).toHaveText(/look/i);
  await cont.click();

  await expect(page.getByText(/core profile is locked in/i)).toBeVisible();
  await page.getByText("Skip — launch with core profile").click();
  // Generation finishes on the home screen.
  await page.waitForURL(url => !/\/profile$/.test(url.pathname), { timeout: 60_000 });
}

/** Saves a named screenshot when E2E_EVIDENCE is set (review artefacts, not assertions). */
export async function evidence(page: Page, name: string, opts: { fullPage?: boolean } = {}) {
  if (!process.env.E2E_EVIDENCE) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.E2E_EVIDENCE}/${name}.png`, fullPage: opts.fullPage ?? false });
}

/** A signed-up athlete with a completed profile and a running program (API setup, no UI). */
export async function athleteWithProgram(page: Page, programName = "Fundamentals Full Body") {
  const email = uniqueEmail("ath");
  await register(page, { email, firstName: "Kai", intent: "athlete" });
  const prof = await page.request.post("/api/profile", {
    data: {
      name: "Kai", sex: "male", age: 32, heightInches: 70, currentWeightLb: 180,
      goalType: "gain_muscle", pathway: "hypertrophy", trainingExperience: "intermediate",
      daysPerWeek: 3, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
    },
  });
  if (!prof.ok()) throw new Error(`profile: ${prof.status()} ${await prof.text()}`);
  const programs = await json<Array<{ id: number; name: string }>>(page.request, "/api/programs");
  const program = programs.find(p => p.name === programName)!;
  const up = await page.request.post("/api/user-programs", { data: { programId: program.id, currentWeek: 1, currentDay: 1, isActive: true } });
  if (!up.ok()) throw new Error(`user-program: ${up.status()} ${await up.text()}`);
  const workouts = await json<Array<{ id: number; weekNumber: number; dayNumber: number }>>(page.request, `/api/programs/${program.id}/workouts`);
  const day1 = workouts.find(w => w.weekNumber === 1 && w.dayNumber === 1)!;
  return { program, day1, email };
}
