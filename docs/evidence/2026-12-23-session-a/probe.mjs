// Probe of program visibility against a local server (synthetic accounts only).
// Usage: BASE=http://localhost:5056 node probe.mjs
import { request } from "@playwright/test";
const BASE = process.env.BASE;
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error("local only");
const headers = { "X-Forwarded-Proto": "https" };
const tag = Date.now();
async function account(first, intent = "athlete") {
  const r = await request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });
  const reg = await r.post("/api/auth/register", { data: { email: `${first.toLowerCase()}+${tag}@probe.test`, password: "Probe-passw0rd-long", firstName: first, intent } });
  if (!reg.ok()) throw new Error(`register ${first}: ${reg.status()} ${await reg.text()}`);
  await r.get("/api/post-login", { maxRedirects: 0 }); // applies the sign-up role, as the app does
  if (intent === "athlete") {
    const p = await r.post("/api/profile", { data: { name: first, sex: "female", age: 31, heightInches: 66, currentWeightLb: 150, goalType: "maintain", pathway: "hypertrophy", trainingExperience: "intermediate", daysPerWeek: 3, sessionLengthMinutes: 45, equipment: ["Full Gym"], onboardingCompleted: true } });
    if (!p.ok()) throw new Error(`profile ${first}: ${p.status()}`);
  }
  return r;
}
const program = (name, description) => ({ name, description, daysPerWeek: 1, totalWeeks: 4, workouts: [{ dayNumber: 1, dayLabel: "Day 1", exercises: [{ name: "Goblet Squat", sets: 3, reps: "10" }] }] });
const ana = await account("Ana");
const bea = await account("Bea");
const coach = await account("Cole", "coach");
await coach.patch("/api/coach/profile", { data: { businessName: "Cole Co", displayName: "Coach Cole" } });
const anon = await request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });

const p1 = (await (await ana.post("/api/programs/import", { data: program(`Ana Rebuild ${tag}`, "Built around a C-section recovery and lower back pain.") })).json()).program;
await ana.post("/api/user-programs", { data: { programId: p1.id, currentWeek: 1, currentDay: 1, isActive: true } });
const p2 = (await (await bea.post("/api/programs/import", { data: program(`Bea Saved ${tag}`, "Saved, never started.") })).json()).program;
const p4 = (await (await ana.post("/api/programs/import", { data: program("Push / Pull / Legs", "Her copy named like the catalog.") })).json()).program;
const lib = await (await anon.get("/api/programs")).json();
const ffb = lib.find(p => p.name === "Fundamentals Full Body");
await bea.post("/api/user-programs", { data: { programId: ffb.id, currentWeek: 1, currentDay: 1, isActive: true } });
// Coach program assigned to Bea.
const exId = (await (await coach.get("/api/exercises")).json()).find(e => e.name === "Goblet Squat").id;
const p3 = await (await coach.post("/api/custom-program", { data: { name: `Cole Block ${tag}`, daysPerWeek: 1, totalWeeks: 4, days: [{ dayNumber: 1, dayLabel: "A", exercises: [{ exerciseId: exId, orderIndex: 0, sets: 3, reps: "8" }] }] } })).json();
const inv = await (await coach.post("/api/coach/invite")).json();
await bea.post(`/api/coach/invite/${inv.token}/accept`);
const clients = await (await coach.get("/api/coach/clients")).json();
const beaId = clients.find(c => c.displayName?.startsWith("Bea")).clientUserId;
const asg = await coach.post(`/api/coach/clients/${beaId}/assignments`, { data: { programId: p3.id } });

const anonP1 = await anon.get(`/api/programs/${p1.id}`);
const anonList = await (await anon.get("/api/programs")).json();
const beaList = await (await bea.get("/api/programs")).json();
const beaStart = await bea.post("/api/user-programs", { data: { programId: p1.id, currentWeek: 1, currentDay: 1, isActive: false } });
console.log(JSON.stringify({
  base: BASE,
  ids: { p1_ana_started: p1.id, p2_bea_orphan: p2.id, p3_coach_assigned: p3.id, p4_ana_catalog_name_copy: p4.id, catalog_ffb: ffb.id },
  coachAssign: asg.status(),
  anonymous_GET_program_p1: { status: anonP1.status(), body: anonP1.ok() ? await anonP1.json() : await anonP1.text() },
  anonymous_list_contains_p1: anonList.some(p => p.id === p1.id),
  anonymous_list_count: anonList.length,
  bea_list_contains_ana_p1: beaList.some(p => p.id === p1.id),
  bea_can_start_ana_p1: beaStart.status(),
}, null, 2));
