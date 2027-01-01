/**
 * 2026-12-30 (P1, Session B's next-for-A 1 and 2).
 *
 * About 35 catch blocks answered `400 { message: e.message }` for anything
 * they caught, and four more built `{ message }` from the error a line above.
 * Messages written for her reached her that way, but so did everything else:
 * on a `main` build a lab report or a program document uploaded with no AI key
 * answered 400 "No Claude API key is set (ANTHROPIC_API_KEY)", and the upload
 * toast printed it. A driver error in the same routes went out as written.
 *
 * Found on the way: no PDF could be read (pdf-parse 2.x exports a class; the
 * extractors called it as 1.x's function), so lab report and program PDFs
 * always failed.
 *
 * Now the messages written for her are `HttpError`s at the throw site, the
 * catch blocks call `sendRouteError`, a file over the upload limit is a 413
 * (it was a 500), and the global handler trusts an error's status only when
 * the error was written for the client.
 */
import { test, expect, type Browser } from "@playwright/test";
import pg from "pg";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";
import { textPdf } from "../test/fixtures/pdf";

const SERVER_TEXT = /ANTHROPIC|API key|Claude|SQLSTATE|P0001|duplicate key|constraint|mental_performance_logs|rae@example/i;
const PNG = Buffer.from(
  "89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D49444154789C6360000002000154A24F5D0000000049454E44AE426082",
  "hex",
);

function localDb(): pg.Client {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("this test needs DATABASE_URL (the same throwaway database the E2E server uses)");
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) throw new Error(`refusing to touch non-local database host ${host}`);
  return new pg.Client({ connectionString: url });
}

async function athlete(browser: Browser, tag: string, viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await register(page, { email: uniqueEmail(`verr${tag}`), firstName: "Rae", intent: "athlete" });
  const r = await page.request.post("/api/profile", {
    data: {
      name: "Rae Lin", sex: "female", age: 31, heightInches: 66, currentWeightLb: 145, activityLevel: "moderately_active",
      trainingExperience: "intermediate", daysPerWeek: 4, sessionLengthMinutes: 60, equipment: ["Full Gym"], onboardingCompleted: true,
      goalType: "gain_muscle",
    },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const id = ((await (await page.request.get("/api/auth/user")).json()) as { id: string }).id;
  return { page, id, close: () => ctx.close() };
}

test("an upload that fails for a server reason answers a fixed line, never the config text", async ({ browser }) => {
  const a = await athlete(browser, "lab");
  // This E2E server has no AI key, so extraction fails inside the provider call.
  const lab = await a.page.request.post("/api/lab-reports/upload", {
    multipart: { type: "blood_panel", file: { name: "panel.png", mimeType: "image/png", buffer: PNG } },
  });
  const labBody = await lab.text();
  expect(lab.status(), labBody).toBe(500);
  expect(JSON.parse(labBody)).toEqual({ message: "We couldn't read that report right now. Try again in a minute, or enter the values by hand." });

  const doc = await a.page.request.post("/api/programs/import-document", {
    multipart: { file: { name: "plan.txt", mimeType: "text/plain", buffer: Buffer.from("Week 1\nDay 1: Squat 3x5\n") } },
  });
  const docBody = await doc.text();
  expect(doc.status(), docBody).toBe(500);
  expect(docBody).not.toMatch(SERVER_TEXT);
  expect(JSON.parse(docBody).message).toMatch(/couldn't read that document right now/);

  // On screen: the upload toast reads the fixed line at 390 px.
  await a.page.goto("/lab-uploads");
  await a.page.getByTestId("input-file").setInputFiles({ name: "panel.png", mimeType: "image/png", buffer: PNG });
  const toast = a.page.locator("li[role=status]").filter({ hasText: "Upload failed" });
  await expect(toast).toContainText("We couldn't read that report right now");
  await expect(a.page.locator("body")).not.toContainText("ANTHROPIC_API_KEY");
  expect(await a.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await evidence(a.page, "validation-errors-01-lab-upload-failed-390");
  await a.close();
});

test("messages written for her still reach her, with their status", async ({ browser }) => {
  const a = await athlete(browser, "msg");
  const post = (url: string, data: unknown) => a.page.request.post(url, { data });
  const answer = async (r: Awaited<ReturnType<typeof post>>) => ({ status: r.status(), message: (await r.json()).message as string });

  // Thrown on purpose for her, now as HttpErrors.
  const badType = await a.page.request.post("/api/programs/import-document", {
    multipart: { file: { name: "plan.zip", mimeType: "application/zip", buffer: Buffer.from("PK\u0003\u0004") } },
  });
  expect(await answer(badType)).toEqual({ status: 400, message: "Unsupported file type. Please upload a PDF, DOCX, TXT, or MD file." });
  // A file the parser can't open is her upload's problem (pdf-parse's own text was sent).
  const badPdf = await a.page.request.post("/api/programs/import-document", {
    multipart: { file: { name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nthis is not really a pdf") } },
  });
  expect(await answer(badPdf)).toEqual({ status: 400, message: "That file couldn't be read. Check it opens on your device, or paste the program as text." });
  const labType = await a.page.request.post("/api/lab-reports/upload", {
    multipart: { type: "dexa", file: { name: "scan.txt", mimeType: "image/png", buffer: Buffer.from("not an image") } },
  });
  expect(await answer(labType)).toEqual({ status: 400, message: "Unsupported file type. Please upload a PDF or image (PNG/JPG/WebP/GIF)." });
  expect(await answer(await post("/api/cardio/run-test", { testId: "no-such-test", inputs: {} }))).toEqual({ status: 400, message: "Unknown test." });
  // A proposal that isn't hers, or isn't there, is a 404 (it was 400 "Proposal 999999 not found").
  expect(await answer(await post("/api/proposals/999999/resolve", { resolution: {} }))).toEqual({ status: 404, message: "That proposal wasn't found." });

  // A PDF is read (pdf-parse 2.x). On `main` every PDF failed before the model was asked: a lab
  // report read as empty (400 "Could not read any text from the PDF") and a program PDF answered
  // 400 "uG is not a function". With no AI key here, a read PDF stops at the model: the fixed 500.
  const labPdf = await a.page.request.post("/api/lab-reports/upload", {
    multipart: { type: "dexa", file: { name: "dexa.pdf", mimeType: "application/pdf", buffer: textPdf(["DEXA Body Composition Report", "Total body fat: 24.1 %"]) } },
  });
  expect(await answer(labPdf)).toEqual({ status: 500, message: "We couldn't read that report right now. Try again in a minute, or enter the values by hand." });
  const programPdf = await a.page.request.post("/api/programs/import-document", {
    multipart: { file: { name: "block.pdf", mimeType: "application/pdf", buffer: textPdf(["Day 1: Upper", "Bench Press 4x6 RPE 8"]) } },
  });
  expect(await answer(programPdf)).toEqual({ status: 500, message: "We couldn't read that document right now. Try again in a minute, or paste the program as text." });
  // A PDF with no text layer (a scan saved without OCR) still gets the sentence written for her.
  const blankPdf = await a.page.request.post("/api/lab-reports/upload", {
    multipart: { type: "dexa", file: { name: "scan.pdf", mimeType: "application/pdf", buffer: textPdf([]) } },
  });
  expect(await answer(blankPdf)).toEqual({ status: 400, message: "Could not read any text from the PDF. Try uploading a clearer scan or a photo of the report." });

  // A body that fails its schema is a 400 naming the field (it was zod's JSON dump).
  expect(await answer(await post("/api/mental-performance", { confidence: 4 }))).toEqual({ status: 400, message: "Invalid request (logDate: Required)" });

  // A file over the 15 MB limit is a 413 with a sentence (it was 500 "Internal Server Error").
  const big = await a.page.request.post("/api/lab-reports/upload", {
    multipart: { type: "dexa", file: { name: "big.png", mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.alloc(16 * 1024 * 1024)]) } },
  });
  expect(await answer(big)).toEqual({ status: 413, message: "That file is too large. Upload a smaller copy (a photo or a PDF of the pages you need)." });
  await a.close();
});

test("a driver error in a former 400 catch-all answers a fixed 500, and nothing is saved", async ({ browser }) => {
  const a = await athlete(browser, "drv");
  const db = localDb();
  await db.connect();
  const fn = `e2e_mental_fail_${a.id.replace(/[^a-z0-9]/gi, "").slice(0, 24)}`;
  const secret = `e2e: duplicate key value violates unique constraint "mental_performance_logs_pkey" (rae@example.test)`;
  try {
    await db.query(`CREATE FUNCTION ${fn}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION '${secret.replace(/'/g, "''")}'; END $$ LANGUAGE plpgsql`);
    await db.query(`CREATE TRIGGER ${fn} BEFORE INSERT ON mental_performance_logs FOR EACH ROW WHEN (NEW.user_id = '${a.id}') EXECUTE FUNCTION ${fn}()`);
    const r = await a.page.request.post("/api/mental-performance", { data: { logDate: "2026-12-30", confidence: 4, focus: 3 } });
    const body = await r.text();
    expect(r.status(), body).toBe(500);
    expect(JSON.parse(body)).toEqual({ message: "Couldn't save the log." });
    expect(body).not.toMatch(SERVER_TEXT);
    const rows = await db.query(`SELECT count(*)::int AS n FROM mental_performance_logs WHERE user_id = $1`, [a.id]);
    expect(rows.rows[0].n).toBe(0);
  } finally {
    await db.query(`DROP TRIGGER IF EXISTS ${fn} ON mental_performance_logs`).catch(() => {});
    await db.query(`DROP FUNCTION IF EXISTS ${fn}()`).catch(() => {});
    await db.end();
  }
  // With the trigger gone the same call saves.
  const ok = await a.page.request.post("/api/mental-performance", { data: { logDate: "2026-12-30", confidence: 4, focus: 3 } });
  expect(ok.status(), await ok.text()).toBe(200);
  await a.close();
});

test("two shares of one finished session at once both answer the drop that won; no stray day is left", async ({ page }) => {
  // On `main` the loser hit `creator_drops_log_idx` and answered 400 with the driver's text;
  // with the catch-all swept it would have been a 500. The session is shared either way.
  const { program, day1 } = await athleteWithProgram(page);
  const slug = `verr-${Date.now().toString(36)}`;
  const setup = await page.request.put("/api/creators/me", { data: { displayName: "Rae Lifts", slug, programId: program.id, autoPublish: false } });
  expect(setup.ok(), await setup.text()).toBeTruthy();
  const active = await json<{ id: number }>(page.request, "/api/active-program");
  const [pe] = await json<Array<{ id: number; exerciseId: number }>>(page.request, `/api/program-workouts/${day1.id}/exercises`);
  const log = await (await page.request.post("/api/workout-logs", { data: { userProgramId: active.id, programWorkoutId: day1.id } })).json() as { id: number };
  expect((await page.request.post("/api/set-logs", { data: { workoutLogId: log.id, programExerciseId: pe.id, exerciseId: pe.exerciseId, setNumber: 1, reps: 8, weight: 40, completed: true } })).ok()).toBeTruthy();
  expect((await page.request.patch(`/api/workout-logs/${log.id}`, { data: { isFinished: true } })).ok()).toBeTruthy();

  const shares = await Promise.all(Array.from({ length: 6 }, () => page.request.post("/api/creators/me/drops", { data: { workoutLogId: log.id } })));
  const bodies = await Promise.all(shares.map(async (r) => ({ status: r.status(), body: await r.text() })));
  for (const b of bodies) expect(b, JSON.stringify(bodies)).toMatchObject({ status: 200 });
  const ids = new Set(bodies.map((b) => JSON.parse(b.body).id as number));
  expect(ids.size, JSON.stringify(bodies)).toBe(1);

  const db = localDb();
  await db.connect();
  try {
    const drops = await db.query(`SELECT program_workout_id FROM creator_drops WHERE workout_log_id = $1`, [log.id]);
    expect(drops.rows).toHaveLength(1);
    const days = await db.query(
      `SELECT count(*)::int AS n FROM program_workouts WHERE program_id = (SELECT program_id FROM program_workouts WHERE id = $1)`,
      [drops.rows[0].program_workout_id],
    );
    expect(days.rows[0].n).toBe(1);
  } finally { await db.end(); }
});
