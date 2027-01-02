/**
 * The Clean Sport check stores the screen's risk; the model may only raise it
 * (2027-01-02 Session A, `resolveWadaRisk`).
 *
 * On `main` the route stored whatever `riskLevel` the model returned. A name
 * with a high-risk ingredient the offline screen flagged ("Yohimbine fat
 * burner") was stored CLEAN, "Certified safe for competition", when the model
 * said clean, and an unchecked string ("banned") was stored as the risk. This
 * runs the production build against the local model stand-in (a test double:
 * the app's side of the call is verified, not a live provider).
 */
import { test, expect, type BrowserContext } from "@playwright/test";
import { ModelStandIn, promptText, startAppWithStandIn } from "./model-standin";
import { completeAthleteOnboarding, evidence, register, uniqueEmail } from "./support";

test.describe.configure({ mode: "serial" });

const standIn = new ModelStandIn();
let app: Awaited<ReturnType<typeof startAppWithStandIn>>;
let ctx: BrowserContext | undefined;

test.beforeAll(async () => {
  test.setTimeout(150_000);
  await standIn.start();
  app = await startAppWithStandIn(standIn);
});

test.afterAll(async () => {
  await ctx?.close().catch(() => {});
  await app?.stop();
  await standIn.stop();
});

type Check = { supplementName: string; riskLevel: string; notes: string | null; source: string };

test("the model can raise a WADA risk but never lower it or call a product clean", async ({ browser }) => {
  ctx = await browser.newContext({ baseURL: app.baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });
  const page = await ctx.newPage();
  await register(page, { email: uniqueEmail("wada"), firstName: "Ines", intent: "athlete" });
  await completeAthleteOnboarding(page, { name: "Ines", goal: "strength", equipment: ["full-gym"] });

  const replies: Record<string, object | string> = {
    "Yohimbine fat burner": { riskLevel: "clean", notes: "Widely certified, low risk." },
    "Zenith Focus Blend": { riskLevel: "clean", notes: "Certified by NSF." },
    "Aurora Sleep Stack": { riskLevel: "banned", notes: "Contains something." },
    "Nova Pump Matrix": { riskLevel: "caution", notes: "Stimulant blend with limited batch testing." },
    "Vital Whey, Informed Sport": { riskLevel: "clean", notes: "Widely certified, safe for competition." },
    "Orbit Shred Caps": { riskLevel: "High-Risk", notes: "Thermogenic blend often found contaminated." },
  };
  standIn.responder = (r) => {
    const prompt = promptText(r);
    const name = Object.keys(replies).find((n) => prompt.includes(`"${n}"`));
    return JSON.stringify(name ? replies[name] : { riskLevel: "unknown" });
  };

  const check = async (supplementName: string) => {
    standIn.requests = [];
    const res = await page.request.post("/api/supplements/wada-checks", { data: { supplementName } });
    const body = await res.text();
    expect(res.status(), body).toBe(200);
    expect(standIn.requests.filter((q) => q.provider === "anthropic"), supplementName).toHaveLength(1);
    return JSON.parse(body) as Check;
  };

  // The screen's high-risk ingredient stands; the model's "low risk" note is not shown under it.
  const yohimbine = await check("Yohimbine fat burner");
  expect(yohimbine.riskLevel).toBe("high_risk");
  expect(yohimbine.notes ?? "").toContain("yohimbine");
  expect(yohimbine.notes ?? "").not.toContain("low risk");
  expect(yohimbine.source).toBe("deterministic");

  // An unrecognised product is not clean because a model says so.
  const zenith = await check("Zenith Focus Blend");
  expect(zenith.riskLevel).toBe("unknown");
  expect(zenith.notes ?? "").not.toContain("Certified by NSF");

  // A value outside the enum is not stored.
  const aurora = await check("Aurora Sleep Stack");
  expect(aurora.riskLevel).toBe("unknown");

  // Raising the risk is the model's to do, and its note comes with it.
  const nova = await check("Nova Pump Matrix");
  expect(nova.riskLevel).toBe("caution");
  expect(nova.source).toBe("ai_assisted");
  expect(nova.notes).toBe("Stimulant blend with limited batch testing. (AI-assisted)");

  // Session B (2027-01-02): a model's "clean" is never the note under a CLEAN
  // badge, even when the screen found a certification; the screen's note stays.
  const whey = await check("Vital Whey, Informed Sport");
  expect(whey.riskLevel).toBe("clean");
  expect(whey.source).toBe("deterministic");
  expect(whey.notes ?? "").toContain("informed sport");
  expect(whey.notes ?? "").not.toContain("safe for competition");
  expect(whey.notes ?? "").not.toContain("AI-assisted");

  // A raise in another spelling is still a raise.
  const orbit = await check("Orbit Shred Caps");
  expect(orbit.riskLevel).toBe("high_risk");
  expect(orbit.source).toBe("ai_assisted");

  // A definitive match never reaches the model.
  standIn.requests = [];
  const sarm = await page.request.post("/api/supplements/wada-checks", { data: { supplementName: "Ostarine" } });
  expect((await sarm.json() as Check).riskLevel).toBe("prohibited");
  expect(standIn.requests).toHaveLength(0);

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/clean-sport");
    const card = page.getByTestId("check-yohimbine-fat-burner");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(card).toContainText("HIGH RISK");
    await expect(page.getByTestId("check-zenith-focus-blend")).toContainText("UNKNOWN");
    await expect(page.getByTestId("check-zenith-focus-blend")).toContainText("That doesn't mean it's permitted");
    expect(await page.locator("body").innerText()).not.toContain("Certified safe for competition");
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(cw);
    await evidence(page, `clean-sport-after-${width}`, { fullPage: true });
  }
});
