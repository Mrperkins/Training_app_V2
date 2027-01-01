/**
 * A lab-report PDF is read and its text reaches the model (Session B,
 * 2027-01-01, evaluating #97).
 *
 * #97 found that no PDF had been readable since #45 (pdf-parse 2.x exports a
 * class; both extractors called it as 1.x's function) and fixed it in
 * `server/pdf-text.ts`. Its own checks stopped at the model step, because the
 * E2E server has no AI key. This runs a blood-panel PDF through the production
 * build against the local model stand-in: the PDF's text must be in the prompt,
 * and the values the model returns must come back as a draft for her to review.
 * The stand-in is a test double: this verifies the app's side of the call, not
 * a live provider.
 */
import { test, expect, type BrowserContext } from "@playwright/test";
import { ModelStandIn, promptText, startAppWithStandIn } from "./model-standin";
import { register, uniqueEmail } from "./support";
import { textPdf } from "../test/fixtures/pdf";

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

test("a blood-panel PDF's text reaches the model and its values come back as a draft", async ({ browser }) => {
  ctx = await browser.newContext({ baseURL: app.baseURL, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });
  const page = await ctx.newPage();
  await register(page, { email: uniqueEmail("labpdf"), firstName: "Noa", intent: "athlete" });

  const pdf = textPdf(["Quest Diagnostics  Collected 2026-11-14", "Ferritin 38 ng/mL", "Vitamin D, 25-OH 41 ng/mL", "Hemoglobin 13.2 g/dL"]);
  standIn.requests = [];
  standIn.responder = () => JSON.stringify({
    testDate: "2026-11-14", sex: "female", freeTestosteroneNgDl: null, cortisolUgDl: null, ferritinNgMl: 38,
    vitaminDNgMl: 41, hsCrpMgL: null, hemoglobinGDl: 13.2, apoBMgDl: null, ldlMgDl: null, hdlMgDl: null,
    triglyceridesMgDl: null, lpAMgDl: null,
  });
  const res = await page.request.post("/api/lab-reports/upload", {
    multipart: { type: "blood_panel", file: { name: "panel.pdf", mimeType: "application/pdf", buffer: pdf } },
  });
  const body = await res.text();
  expect(res.status(), body).toBe(201);

  const calls = standIn.requests.filter((r) => r.provider === "anthropic");
  expect(calls).toHaveLength(1);
  const prompt = promptText(calls[0]);
  expect(prompt).toContain("Ferritin 38 ng/mL");
  expect(prompt).toContain("Vitamin D, 25-OH 41 ng/mL");
  expect(prompt).not.toContain("-- 1 of 1 --");

  const created = JSON.parse(body) as { status: string; testDate: string | null; rawText: string | null; parsedValues: Record<string, unknown> };
  expect(created.status).toBe("draft");
  expect(created.testDate).toBe("2026-11-14");
  expect(created.rawText).toContain("Hemoglobin 13.2 g/dL");
  expect(created.parsedValues).toMatchObject({ ferritinNgMl: 38, vitaminDNgMl: 41, hemoglobinGDl: 13.2 });
});
