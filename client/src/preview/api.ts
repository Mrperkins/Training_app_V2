// Browser-only fixtures. Never import this module into the production entrypoint.
//
// The static GitHub Pages preview has no server, so this is a small
// in-memory backend. Exercises and programs come from the same shared
// catalog the database is seeded with (shared/catalog), and the non-AI
// flows — enrolling in a program, logging a program workout, quick
// workouts, saving equipment spaces — actually work and persist for the
// browser session. AI and payments stay off.
import { EXERCISE_CATALOG } from "@shared/catalog/exercises";
import { CATALOG_PROGRAMS } from "@shared/catalog/programs";
import { generateQuickWorkout, isToleranceBased, quickGoalFor, type QuickFocus, type QuickGoal } from "@shared/quick-workout";
import { goalOfProfile } from "@shared/training-goals";
import { isEquipmentToken } from "@shared/equipment";

export type PreviewRole = "athlete" | "coach" | "affiliate" | "landing";
const key = "aithos-pages-preview-v1";
export function readRole(): PreviewRole {
  const role = sessionStorage.getItem(key + ":role");
  return role === "coach" || role === "affiliate" || role === "landing" ? role : "athlete";
}
export function selectRole(role: PreviewRole) {
  sessionStorage.setItem(key + ":role", role);
  location.hash = role === "coach" ? "/coach" : role === "affiliate" ? "/affiliate" : role === "landing" ? "/landing" : "/";
  location.reload();
}
const day = (ago = 0) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);
const now = new Date().toISOString();

// ── Catalog → rows ───────────────────────────────────────────────────────
const exercises = EXERCISE_CATALOG.map((e, i) => ({
  id: i + 1, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment,
  description: e.description ?? null, instructions: e.instructions ?? null, videoUrl: null, notes: null,
  alternatives: e.alternatives ?? null, gifUrl: null, contraindicatedFor: null,
  requiredEquipment: e.needs.filter(n => n !== "bodyweight"), wgerExerciseId: null,
}));
const exerciseByName = new Map(exercises.map(e => [e.name.toLowerCase(), e]));

type ProgramRow = { id: number; name: string; description: string; daysPerWeek: number; totalWeeks: number; type: string; pathway: string | null };
type WorkoutRow = { id: number; programId: number; weekNumber: number; dayNumber: number; dayLabel: string };
type PeRow = { id: number; programWorkoutId: number; exerciseId: number; orderIndex: number; sets: number; reps: string; rpe: number; restTime: string; notes: null };
const programs: ProgramRow[] = [];
const workouts: WorkoutRow[] = [];
const programExercises: PeRow[] = [];
CATALOG_PROGRAMS.forEach((p, pi) => {
  const id = pi + 1;
  programs.push({ id, name: p.name, description: p.description, daysPerWeek: p.daysPerWeek, totalWeeks: p.totalWeeks, type: p.type, pathway: p.pathway });
  for (const phase of p.phases) for (const w of phase.workouts) {
    const wid = workouts.length + 1;
    workouts.push({ id: wid, programId: id, weekNumber: phase.startWeek, dayNumber: w.dayNumber, dayLabel: w.dayLabel });
    w.exercises.forEach((x, xi) => {
      const ex = exerciseByName.get(x.name.toLowerCase());
      if (!ex) return;
      programExercises.push({ id: programExercises.length + 1, programWorkoutId: wid, exerciseId: ex.id, orderIndex: xi + 1, sets: x.sets, reps: x.reps, rpe: x.rpe, restTime: x.restTime, notes: null });
    });
  }
});

// ── Mutable session state ───────────────────────────────────────────────
interface State {
  activeProgram: { id: number; userId: string; programId: number; currentWeek: number; currentDay: number; isActive: boolean; startedAt: string } | null;
  logs: Array<{ id: number; userProgramId: number | null; programWorkoutId: number | null; startedAt: string; completedAt: string | null; duration: number | null; notes: string | null; sessionType?: string; name?: string }>;
  sets: Array<{ id: number; workoutLogId: number; programExerciseId: number; exerciseId: number; setNumber: number; weight: number | null; reps: number | null; rpe: number | null; completed: boolean }>;
  profile: Record<string, unknown>;
  micro: Array<{ id: number; plan: unknown; durationMinutes: number; intent: string; focus: string | null; equipment: string[]; completedAt: string | null; workoutLogId: number | null }>;
}
const fullBody = programs.find(p => p.type === "fundamentals_fullbody") ?? programs[0];
const defaultState = (): State => ({
  activeProgram: { id: 1, userId: "preview-athlete", programId: fullBody.id, currentWeek: 3, currentDay: 2, isActive: true, startedAt: day(16) },
  logs: [
    { id: 1, userProgramId: 1, programWorkoutId: workouts.find(w => w.programId === fullBody.id && w.dayNumber === 1)?.id ?? null, startedAt: day(1), completedAt: new Date(Date.now() - 86400000).toISOString(), duration: 52, notes: null },
    { id: 2, userProgramId: 1, programWorkoutId: workouts.find(w => w.programId === fullBody.id && w.dayNumber === 3)?.id ?? null, startedAt: day(3), completedAt: new Date(Date.now() - 3 * 86400000).toISOString(), duration: 47, notes: null },
  ],
  sets: [],
  profile: {
    id: 1, userId: "preview-athlete", name: "Demo Athlete", onboardingCompleted: true,
    pathway: "hypertrophy", experienceTier: "intermediate",
    equipment: ["Dumbbells", "Bench", "Pull-up Bar", "Resistance Bands", "Kettlebells"],
    injuries: [], daysPerWeek: 4, sessionLengthMinutes: 60,
    equipmentEnvironments: [
      { id: "env_gym", name: "Commercial gym", equipment: ["dumbbells", "barbell", "rack", "bench", "pullup_bar", "cable_machine", "machine", "leg_press", "trap_bar", "kettlebell", "rower", "bike", "treadmill"] },
      { id: "env_hotel", name: "Hotel room", equipment: ["bands", "mat"] },
    ],
  },
  micro: [],
});
let state: State = (() => {
  try {
    const raw = sessionStorage.getItem(key + ":state");
    if (raw) return { ...defaultState(), ...JSON.parse(raw) } as State;
  } catch { /* ignore */ }
  return defaultState();
})();
const save = () => { try { sessionStorage.setItem(key + ":state", JSON.stringify(state)); } catch { /* quota */ } };

let prefs: Record<string, string> = { skinPreference: "signature", themePreference: "dark", unitWeight: "lb", unitDistance: "mi", timeFormat: "12h", language: "en" };
try { prefs = { ...prefs, ...JSON.parse(sessionStorage.getItem(key + ":prefs") || "{}") }; } catch { /* ignore */ }
let meals = [{ id: 1, mealType: "breakfast", foodName: "Greek yogurt and oats", calories: 430, proteinG: 32, carbsG: 52, fatG: 10 }, { id: 2, mealType: "lunch", foodName: "Chicken and rice bowl", calories: 610, proteinG: 48, carbsG: 70, fatG: 16 }];
let hydration = [{ id: 1, amountMl: 500 }, { id: 2, amountMl: 750 }];
let supplements = [{ id: 1, name: "Creatine monohydrate", dose: "5 g", takenToday: false }];

// ── Derived views ────────────────────────────────────────────────────────
function todayWorkoutFor(ap: NonNullable<State["activeProgram"]>) {
  const ws = workouts.filter(w => w.programId === ap.programId);
  const exact = ws.find(w => w.weekNumber === ap.currentWeek && w.dayNumber === ap.currentDay);
  if (exact) return exact;
  const weeks = Array.from(new Set(ws.map(w => w.weekNumber))).sort((a, b) => a - b);
  let tw = weeks[0];
  for (const w of weeks) if (w <= ap.currentWeek) tw = w;
  return ws.find(w => w.weekNumber === tw && w.dayNumber === ap.currentDay);
}
function recentWorkouts() {
  return state.logs.filter(l => l.completedAt).sort((a, b) => (b.completedAt! > a.completedAt! ? 1 : -1)).slice(0, 5).map(l => {
    const w = workouts.find(x => x.id === l.programWorkoutId);
    const sets = state.sets.filter(s => s.workoutLogId === l.id);
    return {
      id: l.id, completedAt: l.completedAt, duration: l.duration,
      dayLabel: l.sessionType === "micro" ? (l.name ?? "Quick workout") : w?.dayLabel ?? "Workout",
      name: l.sessionType === "micro" ? (l.name ?? "Quick workout") : w?.dayLabel ?? "Workout",
      volume: sets.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0),
      totalSets: sets.length, totalReps: sets.reduce((s, x) => s + (x.reps ?? 0), 0),
    };
  });
}
function dashboard() {
  const ap = state.activeProgram;
  const program = ap ? programs.find(p => p.id === ap.programId) ?? null : null;
  const tw = ap ? todayWorkoutFor(ap) : undefined;
  const todayExercises = tw ? programExercises.filter(pe => pe.programWorkoutId === tw.id).sort((a, b) => a.orderIndex - b.orderIndex).map(pe => {
    const ex = exercises[pe.exerciseId - 1];
    return { id: pe.id, exerciseId: pe.exerciseId, originalExerciseId: pe.exerciseId, isSwapped: false, name: ex.name, muscleGroup: ex.muscleGroup, sets: pe.sets, reps: pe.reps };
  }) : [];
  const completed = state.logs.filter(l => l.completedAt);
  return {
    activeProgram: ap, program, todayExercises, todayWorkout: tw ?? null,
    recentWorkouts: recentWorkouts(), totalWorkouts: 16 + completed.length,
  };
}

const data: Record<string, unknown> = {
  "/api/tenant": null,
  "/api/coach/branding": null,
  "/api/capabilities": { ai: true, billing: false },
  "/api/coach/profile": { userId: "preview-coach", onboardingComplete: true, businessName: "Demo Training", displayName: "Demo Coach" },
  "/api/affiliate/feature-flag": { enabled: true },
  "/api/inbox/unread-count": { count: 0 },
  "/api/recovery/today": { context: { readiness: 82, readinessLevel: "high", hrv: 68, sleep: 7.5 } },
  "/api/biometrics/me": Array.from({ length: 14 }, (_, i) => ({ recordedDate: day(i), hrvMs: 68 - i % 5 * 3, restingHrBpm: 58 + i % 3 })),
  "/api/adherence": { totalWorkouts: 18, currentStreak: 3, longestStreak: 5, completionRate: 86, exerciseCompletionRate: 91, effortScore: 78, totalSets: 312, totalVolume: 148200, badges: [] },
  "/api/daily-synthesis": { headline: "Sample recovery and training data for visual review.", training: { note: "Demo: today's session is ready." } },
  "/api/nutrition/targets": { standard: { calories: 2400, proteinG: 180, carbsG: 260, fatG: 73 } },
  "/api/sleep/summary": { latest: { durationHours: 7.5, score: 86 } },
  "/api/analytics/overview": { strengthCurves: { squat: { exerciseName: "Back Squat", bestE1rm: 245, dataPoints: [{ date: day(21), e1rm: 205 }, { date: day(14), e1rm: 220 }, { date: day(7), e1rm: 232 }, { date: day(), e1rm: 245 }] } } },
  "/api/volume-analytics": { currentWeek: { chest: 8, back: 12 }, targets: { chest: { min: 8, max: 14, label: "Chest" }, back: { min: 10, max: 16, label: "Back" } } },
  "/api/personal-records": [{ exercise: { name: "Back Squat" }, best1RM: { weight: 245, date: day() } }],
  "/api/body-composition": [{ recordedDate: day(14), weightLb: 185, bodyFatPercent: 21, leanMassLb: 146 }, { recordedDate: day(), weightLb: 183, bodyFatPercent: 20, leanMassLb: 146.4 }],
  "/api/nutrition/micros": { coverage: { withMicroData: 0 }, items: [] },
  "/api/programs": programs,
  "/api/exercises": exercises,
  "/api/programs/pathway-compatibility": { pathway: null, programs: {} },
  "/api/me/assignments": [],
  // Same shape as GET /api/buddies (server/train-with.ts). A bare [] crashed Today.
  "/api/buddies": { me: { shareLifts: true, week: { sessions: 2, planned: 4, completion: 50, prs: 0, score: 50 } }, buddies: [], incoming: [], outgoing: [], max: 5 },
  "/api/training-reschedule-overrides": [],
  "/api/supplements/wada-checks": [],
  "/api/train-with/following": [],
  "/api/active-overrides": [],
  "/api/assessments": [],
  "/api/athlete/next-session-adaptation": null,
  "/api/check-in/today": null,
  "/api/pain-modifications/active": { avoidMuscleGroups: [], reduceLoadMuscleGroups: [], loadReductionPct: 0, hasActiveRest: false, requiresProfessional: false, sources: [] },
  "/api/creators/me/live": null,
  "/api/rehab/protocols/active": null,
  "/api/postpartum/doming-candidates": [],
  "/api/postpartum/doming-flags": [],
  "/api/pelvic-floor": null,
  "/api/shift/status": null,
  "/api/wedding-prep/timeline": null,
  "/api/coach/briefing": { id: 1, body: "Demo: review your roster and upcoming training sessions.", briefingDate: day(), generatedAt: now },
  "/api/coach/clients": [{ clientUserId: "demo-client-1", displayName: "Demo Client", totalWorkouts: 18, lastWorkout: now, joinedAt: day(30) }],
  "/api/coach/alerts": [], "/api/coach/sessions": [], "/api/coach/churn-risk": [],
  "/api/coach/state-machine/transitions": [], "/api/coach/progression/suggestions": [],
  "/api/coach/wearable-sync-status": { failing: [] },
  "/api/coach/kpis": { activeClients: 1, activeCap: 10, totalClients: 1, mrrCents: 0, billingTier: "solo", retention30Pct: 100, retention60Pct: 100, retention90Pct: 100, sessionsLast7Days: 3, weeklySessionTarget: 5, weeklySessionUtilizationPct: 60, churnRate30Pct: 0, churnRate90Pct: 0, churnTrend30: [], arpaCents: 0, grossMarginPct: 0, ltvCents: 0 },
};

// Canned scan so the scanner flow can be tried without the vision model.
const SAMPLE_SCAN = {
  space: "home_gym",
  summary: "Preview sample: a garage gym with a power rack, adjustable bench and a dumbbell rack. (Live scans read your actual photos.)",
  items: [
    { token: "rack", label: "Squat rack", confidence: 0.94, detail: "Power rack with pull-up bar" },
    { token: "pullup_bar", label: "Pull-up bar", confidence: 0.9, detail: "Built into the rack" },
    { token: "barbell", label: "Barbell + plates", confidence: 0.88, detail: "Olympic bar, bumper plates" },
    { token: "bench", label: "Bench", confidence: 0.86, detail: "Adjustable incline bench" },
    { token: "dumbbells", label: "Dumbbells", confidence: 0.81, detail: "Rack of fixed dumbbells, ~10–50 lb" },
    { token: "bands", label: "Resistance bands", confidence: 0.52, detail: "Bands hanging on the rack" },
    { token: "kettlebell", label: "Kettlebell", confidence: 0.38, detail: "Possibly one in the corner" },
  ],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function installPreviewApi() {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    // Preview must never call live APIs, even if a component uses an absolute URL.
    if (url.origin !== location.origin) return json({ message: "External requests disabled in preview" }, 503);
    const p = url.pathname;
    if (!p.startsWith("/api/") && !p.startsWith(import.meta.env.BASE_URL + "api/")) return method === "GET" ? original(input, init) : json({ message: "Preview is isolated" }, 503);
    const path = p.startsWith("/api/") ? p : p.slice(import.meta.env.BASE_URL.length - 1);
    const seg = path.split("/"); // ["", "api", ...]
    const num = (i: number) => Number(seg[i]);

    if (method === "GET") {
      if (path === "/api/auth/user") return readRole() === "landing" ? json(null, 401) : json({ id: "preview-" + readRole(), email: "demo@example.invalid", firstName: "Demo", lastName: readRole(), profileImageUrl: null, createdAt: now, updatedAt: now });
      if (path === "/api/me/role") return json({ role: readRole() });
      if (path === "/api/me/preferences") return json(prefs);
      if (path === "/api/achievements") return json([{ achievementKey: "first_workout", earnedAt: now }, { achievementKey: "workouts_10", earnedAt: now }]);
      if (path === "/api/profile") return json(state.profile);
      if (path === "/api/dashboard") return json(dashboard());
      if (path === "/api/active-program") return json(state.activeProgram);
      if (path === "/api/user-programs") return json(state.activeProgram ? [state.activeProgram] : []);
      if (/^\/api\/user-programs\/\d+\/swaps$/.test(path)) return json([]);
      if (/^\/api\/user-programs\/\d+\/workout-logs$/.test(path)) return json(state.logs.filter(l => l.userProgramId === num(3)));
      if (/^\/api\/programs\/\d+$/.test(path)) { const pr = programs.find(x => x.id === num(3)); return pr ? json(pr) : json({ message: "Program not found" }, 404); }
      if (/^\/api\/programs\/\d+\/workouts$/.test(path)) return json(workouts.filter(w => w.programId === num(3)));
      if (/^\/api\/program-workouts\/\d+\/exercises$/.test(path)) return json(programExercises.filter(pe => pe.programWorkoutId === num(3)).sort((a, b) => a.orderIndex - b.orderIndex));
      if (/^\/api\/exercises\/\d+$/.test(path)) { const ex = exercises[num(3) - 1]; return ex ? json(ex) : json({ message: "Exercise not found" }, 404); }
      if (/^\/api\/exercises\/\d+\/last-sets$/.test(path)) return json([]);
      if (/^\/api\/exercises\/\d+\/progression$/.test(path)) return json(null);
      if (/^\/api\/exercises\/\d+\/gif$/.test(path)) return json({ gifUrl: null, imageUrl: null });
      if (path === "/api/workout-logs/in-progress") return json(state.logs.find(l => !l.completedAt && l.sessionType !== "micro") ?? null);
      if (/^\/api\/workout-logs\/\d+$/.test(path)) return json(state.logs.find(l => l.id === num(3)) ?? null);
      if (/^\/api\/workout-logs\/\d+\/sets$/.test(path)) return json(state.sets.filter(s => s.workoutLogId === num(3)));
      if (/^\/api\/workout-logs\/\d+\/summary$/.test(path)) {
        const sets = state.sets.filter(s => s.workoutLogId === num(3));
        return json({ totalSets: sets.length, totalVolume: sets.reduce((s, x) => s + (x.weight ?? 0) * (x.reps ?? 0), 0), prs: [] });
      }
      if (path === "/api/workout-history") return json(recentWorkouts());
      if (/^\/api\/workouts\/micro-session\/\d+$/.test(path)) return json(state.micro.find(m => m.id === num(4)) ?? null);
      if (path === "/api/nutrition-logs") return json(meals);
      if (path === "/api/supplements") return json(supplements);
      if (path === "/api/hydration") return json({ entries: hydration, totalMl: hydration.reduce((s, x) => s + x.amountMl, 0), goalMl: 2500 });
      if (Object.prototype.hasOwnProperty.call(data, path)) return json(data[path]);
      console.warn("[preview] no fixture for GET", path);
      return json({ message: "This endpoint is not available in the static preview" }, 501);
    }

    const body = typeof init?.body === "string" ? (() => { try { return JSON.parse(init.body); } catch { return {}; } })() : {};
    if (path === "/api/me/preferences" && method === "PATCH") {
      prefs = { ...prefs, ...body }; sessionStorage.setItem(key + ":prefs", JSON.stringify(prefs)); return json(prefs);
    }
    if (path === "/api/profile" && (method === "POST" || method === "PATCH")) {
      state.profile = { ...state.profile, ...body }; save(); return json(state.profile);
    }
    // Programs
    if (path === "/api/user-programs" && method === "POST") {
      state.activeProgram = { id: (state.activeProgram?.id ?? 0) + 1, userId: "preview-athlete", programId: Number(body.programId), currentWeek: Number(body.currentWeek) || 1, currentDay: Number(body.currentDay) || 1, isActive: true, startedAt: new Date().toISOString() };
      save(); return json(state.activeProgram);
    }
    if (/^\/api\/user-programs\/\d+$/.test(path) && method === "PATCH" && state.activeProgram) {
      state.activeProgram = { ...state.activeProgram, ...body }; save(); return json(state.activeProgram);
    }
    // Program workout logging
    if (path === "/api/workout-logs" && method === "POST") {
      const open = state.logs.find(l => !l.completedAt && l.sessionType !== "micro" && l.programWorkoutId === body.programWorkoutId);
      if (open) return json(open);
      const log = { id: Date.now(), userProgramId: body.userProgramId ?? null, programWorkoutId: body.programWorkoutId ?? null, startedAt: new Date().toISOString(), completedAt: null, duration: null, notes: null };
      state.logs.push(log); save(); return json(log);
    }
    if (/^\/api\/workout-logs\/\d+$/.test(path) && method === "PATCH") {
      const log = state.logs.find(l => l.id === num(3));
      if (!log) return json({ message: "Not found" }, 404);
      Object.assign(log, { duration: body.duration ?? log.duration, notes: body.notes ?? log.notes });
      if (body.isFinished) log.completedAt = new Date().toISOString();
      save(); return json(log);
    }
    if (/^\/api\/workout-logs\/\d+\/rating$/.test(path)) return json({ ok: true });
    if (path === "/api/set-logs" && method === "POST") {
      const existing = state.sets.find(s => s.workoutLogId === body.workoutLogId && s.programExerciseId === body.programExerciseId && s.setNumber === body.setNumber);
      if (existing) { Object.assign(existing, body); save(); return json(existing); }
      const row = { ...body, id: Date.now() + Math.random() }; state.sets.push(row); save(); return json(row);
    }
    // Quick workouts — the instant generator runs right here in the browser.
    if (path === "/api/workouts/micro-session" && method === "POST") {
      const profile = state.profile as { injuries?: string[]; experienceTier?: string; trainingGoal?: string | null; goalType?: string | null; pathway?: string | null };
      // Same rule as the server: no chip → her goal profile builds it.
      const profileGoal = goalOfProfile(profile);
      const equipment = (Array.isArray(body.equipment) ? body.equipment : []).filter((t: string) => isEquipmentToken(t));
      const plan = generateQuickWorkout({
        minutes: Number(body.durationMinutes) || 30,
        focus: (body.focus as QuickFocus) ?? "full",
        goal: (body.goal as QuickGoal) ?? (body.intent ? "strength" : quickGoalFor(profileGoal)),
        trainingGoal: body.goal || body.intent ? null : profileGoal,
        tolerance: isToleranceBased(profileGoal),
        equipment,
        injuries: profile.injuries ?? [],
        experience: profile.experienceTier === "novice" ? "beginner" : (profile.experienceTier as "intermediate" | "advanced") ?? null,
        seed: Number(body.seed) || Date.now(),
      });
      if (body.mode === "ai") {
        await sleep(900);
        plan.summary = `Preview: AI is off here, so this was built by the instant generator. ${plan.summary}`;
      } else {
        await sleep(250);
      }
      const session = { id: Date.now(), plan, durationMinutes: Number(body.durationMinutes) || 30, intent: String(body.goal ?? "strength"), focus: body.focus ?? null, equipment, completedAt: null, workoutLogId: null };
      state.micro.push(session); save();
      return json({ session, plan });
    }
    if (/^\/api\/workouts\/micro-session\/\d+\/complete$/.test(path)) {
      const m = state.micro.find(x => x.id === num(4));
      if (!m) return json({ message: "Not found" }, 404);
      const log = { id: Date.now(), userProgramId: state.activeProgram?.id ?? null, programWorkoutId: null, startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), duration: Math.round((Number(body.durationSeconds) || 0) / 60), notes: null, sessionType: "micro", name: (m.plan as { name?: string })?.name };
      state.logs.push(log); m.completedAt = log.completedAt; m.workoutLogId = log.id; save();
      return json({ session: m, workoutLogId: log.id });
    }
    if (path === "/api/equipment/scan" && method === "POST") {
      await sleep(1800);
      return json(SAMPLE_SCAN);
    }
    // Nutrition fixtures
    if (path === "/api/hydration" && method === "POST") { const row = { id: Date.now(), amountMl: Number(body.amountMl) || 0 }; hydration.push(row); return json(row); }
    if (path === "/api/nutrition-logs" && method === "POST") { const row = { ...body, id: Date.now() }; meals.push(row); return json(row); }
    if (path === "/api/supplements" && method === "POST") { const row = { ...body, id: Date.now(), takenToday: false }; supplements.push(row); return json(row); }
    if (/^\/api\/supplements\/\d+\/log$/.test(path) && method === "POST") { const row = supplements.find(x => x.id === Number(path.split("/")[3])); if (row) row.takenToday = true; return json(row ?? null); }
    if (method === "DELETE") {
      const m = path.match(/^\/api\/(nutrition-logs|hydration|supplements)\/(\d+)$/);
      if (m) { const id = Number(m[2]); if (m[1] === "nutrition-logs") meals = meals.filter(x => x.id !== id); if (m[1] === "hydration") hydration = hydration.filter(x => x.id !== id); if (m[1] === "supplements") supplements = supplements.filter(x => x.id !== id); return json({ ok: true }); }
    }
    if (path === "/api/affiliate/resolve") return json({ ok: true });
    console.warn("[preview] no handler for", method, path);
    return json({ message: "Preview only: this action requires a live backend" }, 501);
  };
  // Direct authentication links would otherwise navigate away from the preview.
  document.addEventListener("click", e => {
    const a = (e.target as Element | null)?.closest?.("a[href]");
    if (!a) return;
    const u = new URL(a.getAttribute("href")!, location.href);
    if (u.pathname.startsWith("/api/") || (u.origin !== location.origin && /stripe|aithos\.fit/.test(u.hostname))) { e.preventDefault(); alert("Development preview: live sign-in and payments are disabled."); }
  }, true);
}

/** Wipe the in-memory preview data back to the seeded demo athlete. */
export function resetPreviewState() {
  sessionStorage.removeItem(key + ":state");
  state = defaultState();
}
