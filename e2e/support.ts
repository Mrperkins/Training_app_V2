import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const PASSWORD = "E2e-passw0rd-long";

export function uniqueEmail(prefix: string): string {
  return `${prefix}+${Date.now()}${Math.floor(Math.random() * 1e4)}@e2e.test`;
}

/** Signs up through the real sign-up screen, exactly like a new user (role intent → /api/post-login). */
export async function register(page: Page, opts: { email: string; firstName: string; intent: "athlete" | "coach" }) {
  await page.goto(opts.intent === "coach" ? "/login-choice?role=coach" : "/login-choice");
  if (await page.getByTestId("button-mode-register").isVisible().catch(() => false)) {
    await page.getByTestId("button-mode-register").click();
  }
  await page.getByTestId(`button-intent-${opts.intent}`).click();
  await page.getByTestId("input-first-name").fill(opts.firstName);
  await page.getByTestId("input-email").fill(opts.email);
  await page.locator("input[type=password]").fill(PASSWORD);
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
export async function completeAthleteOnboarding(page: Page, opts: { name: string; goal: string; equipment: string[]; injuries?: string[] }) {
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
export async function evidence(page: Page, name: string) {
  if (!process.env.E2E_EVIDENCE) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.E2E_EVIDENCE}/${name}.png`, fullPage: false });
}
