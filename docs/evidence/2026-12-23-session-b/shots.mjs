// Session B 2026-12-23: a follower trains a channel session through the real UI after the fix.
// Usage: BASE=http://localhost:5055 OUT=<dir> node docs/evidence/2026-12-23-session-b/shots.mjs
import { chromium } from "playwright";
const BASE = process.env.BASE, OUT = process.env.OUT;
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("local only");
const tag = Date.now();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
async function person(first, width) {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width, height: 800 }, deviceScaleFactor: 2, extraHTTPHeaders: { "X-Forwarded-Proto": "https" } });
  const r = ctx.request;
  const reg = await r.post("/api/auth/register", { data: { email: `${first.toLowerCase()}${width}+${tag}@probe.test`, password: "Probe-passw0rd-long", firstName: first, intent: "athlete" } });
  if (!reg.ok()) throw new Error(await reg.text());
  await r.get("/api/post-login", { maxRedirects: 0 });
  await r.post("/api/profile", { data: { name: first, sex: "female", age: 31, heightInches: 66, currentWeightLb: 150, goalType: "maintain", pathway: "hypertrophy", trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 45, equipment: ["Full Gym"], onboardingCompleted: true } });
  return ctx;
}
const results = [];
for (const width of [320, 390]) {
  const rae = await person("Rae", width), fay = await person("Fay", width), oli = await person("Oli", width);
  const base = (await (await rae.request.post("/api/programs/import", { data: { name: `Rae Base ${tag}`, description: "Rae's block.", daysPerWeek: 1, totalWeeks: 4, workouts: [{ dayNumber: 1, dayLabel: "Lower A", exercises: [{ name: "Goblet Squat", sets: 3, reps: "10" }, { name: "Glute Bridge", sets: 3, reps: "12" }] }] } })).json()).program;
  const slug = `rae${width}-${tag.toString(36)}`;
  await rae.request.put("/api/creators/me", { data: { displayName: "Rae Lifts", slug, programId: base.id } });
  await rae.request.post("/api/creators/me/status", { data: { status: "live" } });
  await rae.request.post("/api/user-programs", { data: { programId: base.id, currentWeek: 1, currentDay: 1, isActive: true } });
  const up = await (await rae.request.get("/api/active-program")).json();
  const [pw] = await (await rae.request.get(`/api/programs/${base.id}/workouts`)).json();
  const pes = await (await rae.request.get(`/api/program-workouts/${pw.id}/exercises`)).json();
  const log = await (await rae.request.post("/api/workout-logs", { data: { userProgramId: up.id, programWorkoutId: pw.id, isFinished: false } })).json();
  for (const pe of pes) await rae.request.post("/api/set-logs", { data: { workoutLogId: log.id, programExerciseId: pe.id, exerciseId: pe.exerciseId, setNumber: 1, reps: 10, weight: 40, completed: true } });
  await rae.request.patch(`/api/workout-logs/${log.id}`, { data: { isFinished: true } });
  await fay.request.post(`/api/train-with/${slug}/follow`);
  const page = await fay.newPage();
  await page.goto(`/with/${slug}`);
  await page.getByText("Lower A").first().waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${OUT}/b-${width}-01-follower-channel.png`, fullPage: false });
  await page.getByRole("button", { name: /do this session|train/i }).first().click();
  await page.waitForURL(/\/workout/, { timeout: 20000 });
  await page.getByText("Goblet Squat").first().waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${OUT}/b-${width}-02-follower-workout.png`, fullPage: false });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const oPage = await oli.newPage();
  await oPage.goto(`/with/${slug}`);
  await oPage.getByTestId("page-train-with-channel").waitFor({ timeout: 20000 }); await oPage.waitForTimeout(1500);
  await oPage.screenshot({ path: `${OUT}/b-${width}-03-non-follower-channel.png`, fullPage: false });
  results.push(`${width}px: follower channel + workout rendered (Goblet Squat visible); workout horizontal overflow ${overflow}px`);
  await Promise.all([rae.close(), fay.close(), oli.close()]);
}
console.log(results.join("\n"));
await browser.close();
