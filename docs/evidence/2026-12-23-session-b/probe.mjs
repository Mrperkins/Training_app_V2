// Session B 2026-12-23: probe of what #75 left open (synthetic accounts, local server only).
// Usage: BASE=http://localhost:5055 node docs/evidence/2026-12-23-session-b/probe.mjs
import { request } from "@playwright/test";
const BASE = process.env.BASE;
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("local only");
const headers = { "X-Forwarded-Proto": "https" };
const tag = Date.now();
const out = [];
const log = (k, v) => { out.push(`${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`); };
async function account(first) {
  const r = await request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });
  const reg = await r.post("/api/auth/register", { data: { email: `${first.toLowerCase()}+${tag}@probe.test`, password: "Probe-passw0rd-long", firstName: first, intent: "athlete" } });
  if (!reg.ok()) throw new Error(`register ${first}: ${reg.status()} ${await reg.text()}`);
  await r.get("/api/post-login", { maxRedirects: 0 });
  const p = await r.post("/api/profile", { data: { name: first, sex: "female", age: 31, heightInches: 66, currentWeightLb: 150, goalType: "maintain", pathway: "hypertrophy", trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 45, equipment: ["Full Gym"], onboardingCompleted: true } });
  if (!p.ok()) throw new Error(`profile ${first}: ${p.status()}`);
  return r;
}
const j = async (res) => { try { return await res.json(); } catch { return null; } };
const ana = await account("Ana"), bea = await account("Bea"), rae = await account("Rae"), oli = await account("Oli");
const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });
const exs = await j(await ana.get("/api/exercises"));
const exId = (n) => exs.find(e => e.name === n)?.id;
const boxJump = exId("Box Jump"), curl = exId("Dumbbell Curl") ?? exId("Barbell Curl");

// ── 1. Ana's private program, read and written through a workout log Bea creates.
const imp = await j(await ana.post("/api/programs/import", { data: { name: `Ana Rebuild ${tag}`, description: "Built around a C-section recovery and lower back pain.", daysPerWeek: 1, totalWeeks: 4,
  workouts: [{ dayNumber: 1, dayLabel: "Day 1", exercises: [{ name: "Goblet Squat", sets: 3, reps: "10" }, { name: "Glute Bridge", sets: 3, reps: "12" }] }] } }));
const prog = imp.program;
await ana.post("/api/user-programs", { data: { programId: prog.id, currentWeek: 1, currentDay: 1, isActive: true } });
const [pw] = await j(await ana.get(`/api/programs/${prog.id}/workouts`));
log("1a Bea GET /api/program-workouts/<Ana's>/exercises", (await bea.get(`/api/program-workouts/${pw.id}/exercises`)).status());
const wl = await bea.post("/api/workout-logs", { data: { programWorkoutId: pw.id, isFinished: false } });
log("1b Bea POST /api/workout-logs { programWorkoutId: <Ana's workout> }", wl.status());
const bl = await j(wl);
if (wl.ok()) {
  const sum = await j(await bea.get(`/api/workout-logs/${bl.id}/summary`));
  log("1c Bea's summary lists Ana's planned moves", (sum?.exercises ?? sum?.exerciseBreakdown ?? []).map(e => `${e.exerciseName} ${e.setsCompleted}/${e.setsTotal}`));
  const set = await bea.post("/api/set-logs", { data: { workoutLogId: bl.id, exerciseId: boxJump, setNumber: 1, reps: 5, completed: true } });
  log("1d Bea POST /api/set-logs (Box Jump, no programExerciseId) into that log", set.status());
  const anaMoves = await j(await ana.get(`/api/program-workouts/${pw.id}/exercises`));
  log("1e Ana's own Day 1 now", (anaMoves ?? []).map(pe => exs.find(e => e.id === pe.exerciseId)?.name ?? pe.exerciseId));
  await bea.patch(`/api/workout-logs/${bl.id}`, { data: { isFinished: true } });
}

// ── 2. The shared catalog, written by one athlete's set.
const lib = await j(await bea.get("/api/programs"));
const cat = lib.find(p => p.name === "Fundamentals Full Body");
await bea.post("/api/user-programs", { data: { programId: cat.id, currentWeek: 1, currentDay: 1, isActive: true } });
const up = await j(await bea.get("/api/active-program"));
const [cpw] = await j(await bea.get(`/api/programs/${cat.id}/workouts`));
const beforeRows = await j(await oli.get(`/api/program-workouts/${cpw.id}/exercises`));
const before = beforeRows.length;
const extra = exs.find(e => e.muscleGroup && !beforeRows.some(pe => pe.exerciseId === e.id) && /curl|raise|fly/i.test(e.name) && !/hammer/i.test(e.name) && Math.random() < 0.3) ?? exs.find(e => !beforeRows.some(pe => pe.exerciseId === e.id));
const cl = await j(await bea.post("/api/workout-logs", { data: { userProgramId: up.id, programWorkoutId: cpw.id, isFinished: false } }));
const cset = await bea.post("/api/set-logs", { data: { workoutLogId: cl.id, exerciseId: extra.id, setNumber: 1, reps: 12, weight: 20, completed: true } });
log(`2a Bea POST /api/set-logs (${extra.name}, no programExerciseId) in a catalog workout`, cset.status());
const after = await j(await oli.get(`/api/program-workouts/${cpw.id}/exercises`));
log("2b catalog 'Fundamentals Full Body' day 1 exercise count for Oli (before → after)", `${before} → ${after.length}`);
await bea.patch(`/api/workout-logs/${cl.id}`, { data: { isFinished: true } });

// ── 3. A Train With channel's published sessions, outside the channel.
const base = (await j(await rae.post("/api/programs/import", { data: { name: `Rae Base ${tag}`, description: "Rae's block.", daysPerWeek: 1, totalWeeks: 4, workouts: [{ dayNumber: 1, dayLabel: "Day 1", exercises: [{ name: "Goblet Squat", sets: 3, reps: "10" }] }] } }))).program;
const slug = `rae-${tag.toString(36)}`;
await rae.put("/api/creators/me", { data: { displayName: "Rae Lifts", slug, programId: base.id } });
await rae.post("/api/creators/me/status", { data: { status: "live" } });
await rae.post("/api/user-programs", { data: { programId: base.id, currentWeek: 1, currentDay: 1, isActive: true } });
const rup = await j(await rae.get("/api/active-program"));
const [rpw] = await j(await rae.get(`/api/programs/${base.id}/workouts`));
const [rpe] = await j(await rae.get(`/api/program-workouts/${rpw.id}/exercises`));
const rl = await j(await rae.post("/api/workout-logs", { data: { userProgramId: rup.id, programWorkoutId: rpw.id, isFinished: false } }));
await rae.post("/api/set-logs", { data: { workoutLogId: rl.id, programExerciseId: rpe.id, exerciseId: rpe.exerciseId, setNumber: 1, reps: 10, weight: 40, completed: true } });
await rae.patch(`/api/workout-logs/${rl.id}`, { data: { isFinished: true } });
// The channel auto-publishes the finished session; wait for it (a second, manual
// publish races it and can hit the one-drop-per-log index).
let dropRow = null;
for (let i = 0; i < 30 && !dropRow; i++) { const ch = await j(await rae.get(`/api/train-with/${slug}`)); dropRow = ch?.drops?.[0] ?? null; if (!dropRow) await new Promise(r => setTimeout(r, 500)); }
log("3a Rae's finished session is published to her channel", dropRow ? "yes" : "no");
// An outsider finds the channel's hidden drops program by walking ids anonymously.
let dropsProgramId = null;
for (let id = 1; id <= 200 && !dropsProgramId; id++) {
  const r = await anon.get(`/api/programs/${id}`);
  if (r.ok()) { const p = await j(r); if (p?.type === "creator_drops" && p.name.startsWith("Rae Lifts")) dropsProgramId = id; }
}
log("3b Oli (not following) GET /api/train-with/:slug/drops/:id", (await oli.get(`/api/train-with/${slug}/drops/${dropRow?.id}`)).status());
if (dropsProgramId) {
  const dw = await anon.get(`/api/programs/${dropsProgramId}/workouts`);
  const dws = await j(dw);
  log("3c anonymous GET /api/programs/<drops program>/workouts", `${dw.status()} ${JSON.stringify(dws?.map?.(w => w.dayLabel))}`);
  const dpw = dws?.[0]?.id;
  const de = await oli.get(`/api/program-workouts/${dpw}/exercises`);
  log("3d Oli GET /api/program-workouts/<drop workout>/exercises", `${de.status()} ${JSON.stringify((await j(de))?.map?.(pe => `${pe.exercise?.name} ${pe.sets}x${pe.reps}`))}`);
  log("3e Oli POST /api/user-programs { programId: <drops program> }", (await oli.post("/api/user-programs", { data: { programId: dropsProgramId, currentWeek: 1, currentDay: 1, isActive: false } })).status());
} else log("3c anonymous id walk 1..200 finds the drops program", "no");
console.log(out.join("\n"));
await Promise.all([ana, bea, rae, oli, anon].map(c => c.dispose()));
