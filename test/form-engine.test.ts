import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LM, RepTracker, resolveExercise, computeAngles, detectOrientation, analyzeFrames, describeSummary, type Lm,
} from "../shared/form-engine";

// ── Synthetic athlete ───────────────────────────────────────────────────────
// A 3D stick figure posed by joint angles, projected into a camera view the
// same way MediaPipe reports it: 2D image landmarks (x right, y down, 0–1)
// plus hip-centred world landmarks.

const SHIN = 0.2, THIGH = 0.2, TORSO = 0.3, UPPER_ARM = 0.15, FOREARM = 0.13;
const HIP_W = 0.08, SHOULDER_W = 0.11, FOOT = 0.06;
const rad = (d: number) => (d * Math.PI) / 180;

interface Pose {
  knee: number;          // knee angle, 180 = straight
  hingeLean?: number;    // extra forward torso lean (deg) on top of the squat lean
  leanFactor?: number;   // torso lean as a share of the knee bend
  shinShare?: number;    // share of knee bend taken by the shin
  elbow?: number;        // elbow angle
  armRaise?: number;     // upper arm angle from straight down (deg)
  armPlane?: "lateral" | "sagittal";
  kneeIn?: number;       // 0–1, knees pulled toward the midline (valgus)
}

type P3 = { lat: number; fwd: number; y: number };

function pose3d(p: Pose): P3[] {
  const bend = 180 - p.knee;
  const a1 = bend * (p.shinShare ?? 0.27);      // shin forward of vertical
  const a2 = bend - a1;                          // thigh back of vertical
  const a3 = bend * (p.leanFactor ?? 0.35) + (p.hingeLean ?? 0);
  const pts: P3[] = Array.from({ length: 33 }, () => ({ lat: 0, fwd: 0, y: 0 }));
  for (const side of [-1, 1] as const) {
    const L = side < 0;
    const ankle = { lat: side * HIP_W, fwd: 0, y: 0.92 };
    const knee = { lat: side * HIP_W * (1 - (p.kneeIn ?? 0)), fwd: SHIN * Math.sin(rad(a1)), y: ankle.y - SHIN * Math.cos(rad(a1)) };
    const hip = { lat: side * HIP_W, fwd: knee.fwd - THIGH * Math.sin(rad(a2)), y: knee.y - THIGH * Math.cos(rad(a2)) };
    const sh = { lat: side * SHOULDER_W, fwd: hip.fwd + TORSO * Math.sin(rad(a3)), y: hip.y - TORSO * Math.cos(rad(a3)) };
    const raise = rad(p.armRaise ?? 10);
    const plane = p.armPlane ?? "sagittal";
    const dir = (ang: number) => plane === "lateral"
      ? { lat: side * Math.sin(ang), fwd: 0, y: Math.cos(ang) }
      : { lat: 0, fwd: Math.sin(ang), y: Math.cos(ang) };
    const u = dir(raise);
    const elbow = { lat: sh.lat + UPPER_ARM * u.lat, fwd: sh.fwd + UPPER_ARM * u.fwd, y: sh.y + UPPER_ARM * u.y };
    // Forearm continues the upper arm, rotated by the elbow bend (toward the head / midline).
    const f = dir(raise + rad(180 - (p.elbow ?? 170)) * (plane === "lateral" ? 1 : 1));
    const wrist = { lat: elbow.lat + FOREARM * f.lat, fwd: elbow.fwd + FOREARM * f.fwd, y: elbow.y + FOREARM * f.y };
    const foot = { lat: ankle.lat, fwd: FOOT, y: ankle.y + 0.01 };
    const heel = { lat: ankle.lat, fwd: -0.02, y: ankle.y + 0.01 };
    pts[L ? LM.L_ANKLE : LM.R_ANKLE] = ankle; pts[L ? LM.L_KNEE : LM.R_KNEE] = knee;
    pts[L ? LM.L_HIP : LM.R_HIP] = hip; pts[L ? LM.L_SHOULDER : LM.R_SHOULDER] = sh;
    pts[L ? LM.L_ELBOW : LM.R_ELBOW] = elbow; pts[L ? LM.L_WRIST : LM.R_WRIST] = wrist;
    pts[L ? LM.L_FOOT : LM.R_FOOT] = foot; pts[L ? LM.L_HEEL : LM.R_HEEL] = heel;
  }
  const s = pts[LM.L_SHOULDER];
  pts[LM.NOSE] = { lat: 0, fwd: s.fwd + 0.04, y: s.y - 0.1 };
  return pts;
}

type View = "side" | "front";
function project(pts: P3[], view: View, opts: { farVis?: number } = {}): { lm: Lm[]; world: Lm[] } {
  const lm = pts.map((p, i) => {
    const isLeft = i % 2 === 1 && i >= 11; // odd indices ≥11 are left-side landmarks
    const vis = view === "side" && !isLeft && i >= 11 ? (opts.farVis ?? 0.3) : 0.95;
    return view === "side"
      ? { x: 0.4 + p.fwd + (isLeft ? 0 : 0.01), y: p.y, z: p.lat, visibility: vis }
      : { x: 0.5 + p.lat, y: p.y, z: -p.fwd, visibility: vis };
  });
  const world = pts.map((p) => ({ x: p.lat, y: p.y, z: -p.fwd, visibility: 0.95 }));
  return { lm, world };
}

/** Repeating reps: ease from `top` pose to `bottom` pose and back. */
function reps(n: number, poseAt: (depth: number) => Pose, o: { downMs?: number; upMs?: number; holdMs?: number; fps?: number } = {}) {
  const down = o.downMs ?? 1500, up = o.upMs ?? 1000, hold = o.holdMs ?? 400, fps = o.fps ?? 30;
  const cycle = hold + down + 300 + up;
  const total = n * cycle + hold;
  const frames: Array<{ tMs: number; pose: Pose }> = [];
  for (let t = 0; t <= total; t += 1000 / fps) {
    const c = t % cycle;
    let d = 0;
    if (t >= n * cycle) d = 0;
    else if (c < hold) d = 0;
    else if (c < hold + down) d = (1 - Math.cos(Math.PI * ((c - hold) / down))) / 2;
    else if (c < hold + down + 300) d = 1;
    else d = 1 - (1 - Math.cos(Math.PI * ((c - hold - down - 300) / up))) / 2;
    frames.push({ tMs: Math.round(t), pose: poseAt(d) });
  }
  return frames;
}

function run(exercise: string, frames: Array<{ tMs: number; pose: Pose }>, view: View, opts: { world?: boolean; farVis?: number } = {}) {
  const t = new RepTracker(exercise);
  for (const f of frames) {
    const { lm, world } = project(pose3d(f.pose), view, opts);
    t.push(lm, f.tMs, opts.world ? world : null);
  }
  return t.summary();
}

const squat = (bottomKnee: number, extra: Partial<Pose> = {}) => (d: number): Pose => ({ knee: 175 - d * (175 - bottomKnee), ...extra });
const codes = (s: { faults: { code: string }[] }) => s.faults.map((f) => f.code).sort();

// ── Exercise resolution ─────────────────────────────────────────────────────

test("common lift names resolve to the right movement profile", () => {
  const cases: Record<string, string> = {
    "Back Squat": "squat", "Goblet squat": "squat", "Front Squat": "squat",
    "Bulgarian Split Squat": "split_squat", "Walking Lunges": "lunge", "Step-ups": "step_up",
    "Leg Press": "leg_press", "Romanian Deadlift": "rdl", "Stiff-leg deadlift": "rdl", "RDL": "rdl",
    "Single-leg deadlift": "rdl", "Conventional Deadlift": "deadlift", "Trap bar deadlift": "deadlift",
    "Barbell Hip Thrust": "hip_thrust", "Glute bridge": "hip_thrust", "Seated calf raise": "calf_raise",
    "Overhead Press": "overhead_press", "Seated Shoulder Press": "overhead_press", "Military press": "overhead_press",
    "Arnold press": "overhead_press", "Push press": "overhead_press", "OHP": "overhead_press",
    "Bench Press": "bench", "Incline Dumbbell Press": "bench", "Incline press": "bench", "Dumbbell bench press": "bench",
    "Push-ups": "pushup", "Dips": "pushup", "Pull-ups": "pullup", "Chin-up": "pullup", "Lat Pulldown": "pullup",
    "Bent-over row": "row", "Dumbbell lateral raise": "lateral_raise", "Tricep pushdown": "triceps",
    "Skull crushers": "triceps", "Hammer curl": "curl", "Barbell curl": "curl",
    "Burpee": "generic", "": "generic",
  };
  for (const [name, key] of Object.entries(cases)) assert.equal(resolveExercise(name).key, key, name);
});

// ── Geometry ────────────────────────────────────────────────────────────────

test("pose generator and angle math agree", () => {
  const { lm, world } = project(pose3d({ knee: 90, elbow: 100 }), "side");
  const a = computeAngles(lm, world);
  assert.ok(Math.abs(a.knee.l - 90) < 1, `knee ${a.knee.l}`);
  assert.ok(Math.abs(a.elbow.l - 100) < 1, `elbow ${a.elbow.l}`);
  assert.equal(detectOrientation(lm), "side");
  assert.equal(detectOrientation(project(pose3d({ knee: 175 }), "front").lm), "front");
});

test("torso lean is measured from the shoulders, not the head", () => {
  const upright = computeAngles(project(pose3d({ knee: 175, leanFactor: 0 }), "side").lm);
  const leaning = computeAngles(project(pose3d({ knee: 175, leanFactor: 0, hingeLean: 45 }), "side").lm);
  assert.ok(upright.torsoLean < 5, `upright ${upright.torsoLean}`);
  assert.ok(Math.abs(leaning.torsoLean - 45) < 2, `leaning ${leaning.torsoLean}`);
});

// ── Rep counting ────────────────────────────────────────────────────────────

test("side-view squat counts every rep with the far side hidden", () => {
  const s = run("Back squat", reps(5, squat(60)), "side", { farVis: 0.2 });
  assert.equal(s.reps, 5);
  assert.equal(s.partialReps, 0);
  assert.deepEqual(codes(s), []);
  assert.ok(s.trackingQuality > 0.95);
  assert.equal(s.score, 10);
  assert.ok(Math.abs(s.avgEccentricMs! - 1500) < 200, `ecc ${s.avgEccentricMs}`);
  assert.ok(Math.abs(s.avgConcentricMs! - 1000) < 200, `con ${s.avgConcentricMs}`);
});

test("shallow squats are counted but flagged above parallel", () => {
  const s = run("Back squat", reps(4, squat(105)), "side");
  assert.equal(s.reps, 4);
  assert.deepEqual(codes(s), ["depth"]);
  assert.deepEqual(s.faults[0].reps, [1, 2, 3, 4]);
  assert.ok(s.score! <= 7, `score ${s.score}`);
});

test("half reps that never reach the bottom are not counted", () => {
  const frames = [...reps(2, squat(60)), ...reps(2, squat(130)).map((f) => ({ ...f, tMs: f.tMs + 7000 }))];
  const s = run("Back squat", frames, "side");
  assert.equal(s.reps, 2);
  assert.equal(s.partialReps, 2);
  const d = describeSummary(s);
  assert.ok(d.lines[0].includes("2 partial reps not counted"));
});

test("dropping into the bottom is flagged as a fast eccentric", () => {
  const s = run("Back squat", reps(3, squat(60), { downMs: 300 }), "side");
  assert.equal(s.reps, 3);
  assert.ok(codes(s).includes("fast_eccentric"));
});

test("excessive forward lean is flagged on squats", () => {
  const s = run("Back squat", reps(3, squat(60, { leanFactor: 0.6 })), "side");
  assert.equal(s.reps, 3);
  assert.ok(codes(s).includes("forward_lean"), JSON.stringify(s.faults));
});

test("front-view squat counts reps using 3D world landmarks", () => {
  const s = run("Back squat", reps(4, squat(65)), "front", { world: true });
  assert.equal(s.reps, 4);
  assert.deepEqual(codes(s), []);
});

test("knees caving in is detected from the front", () => {
  const s = run("Back squat", reps(3, (d) => ({ ...squat(65)(d), kneeIn: 0.6 * d })), "front", { world: true });
  assert.equal(s.reps, 3);
  assert.ok(codes(s).includes("knee_valgus"), JSON.stringify(s.faults));
});

test("RDL with soft knees counts and is not flagged for its forward lean", () => {
  const rdl = (d: number): Pose => ({ knee: 172 - d * 12, leanFactor: 0, hingeLean: d * 75 });
  const s = run("Romanian deadlift", reps(4, rdl), "side");
  assert.equal(s.reps, 4);
  assert.deepEqual(codes(s), []);
});

test("RDL turned into a squat is flagged for knee bend", () => {
  const rdl = (d: number): Pose => ({ knee: 172 - d * 60, leanFactor: 0, hingeLean: d * 60 });
  const s = run("RDL", reps(3, rdl), "side");
  assert.equal(s.reps, 3);
  assert.ok(codes(s).includes("hinge_knee_bend"));
});

test("overhead press counts reps and flags a short lockout", () => {
  const press = (topElbow: number) => (d: number): Pose => ({
    knee: 175, leanFactor: 0, armPlane: "lateral",
    armRaise: 95 + (1 - d) * 70, elbow: 80 + (1 - d) * (topElbow - 80),
  });
  // depth 1 = bar at shoulders (elbows bent), depth 0 = arms overhead
  const full = run("Overhead press", reps(3, press(175)), "front", { world: true });
  assert.equal(full.reps, 3);
  assert.deepEqual(codes(full), []);
  const short = run("Overhead press", reps(3, press(155)), "front", { world: true });
  assert.equal(short.reps, 3);
  assert.ok(codes(short).includes("elbow_lockout"));
});

test("curl tempo treats the lowering as the eccentric", () => {
  const curl = (d: number): Pose => ({ knee: 175, leanFactor: 0, armRaise: 5, elbow: 170 - d * 120 });
  // curling up fast (400 ms) is fine; lowering slowly (1.6 s) is the eccentric
  const s = run("Barbell curl", reps(3, curl, { downMs: 400, upMs: 1600 }), "front", { world: true });
  assert.equal(s.reps, 3);
  assert.ok(!codes(s).includes("fast_eccentric"), JSON.stringify(s.faults));
  assert.ok(s.avgEccentricMs! > s.avgConcentricMs!);
});

// ── Honesty ─────────────────────────────────────────────────────────────────

test("an athlete out of frame gets no score instead of a guess", () => {
  const frames = reps(3, squat(60));
  const t = new RepTracker("Back squat");
  frames.forEach((f, i) => {
    const { lm } = project(pose3d(f.pose), "side");
    // Ankles leave the frame for most of the set.
    if (i % 3 !== 0) for (const k of [LM.L_ANKLE, LM.R_ANKLE]) lm[k] = { ...lm[k], visibility: 0.1 };
    t.push(lm, f.tMs);
  });
  const s = t.summary();
  assert.equal(s.score, null);
  assert.ok(s.trackingQuality < 0.6);
});

test("an empty set produces no score, no reps and no invented praise", () => {
  const s = new RepTracker("Back squat").summary();
  assert.equal(s.reps, 0);
  assert.equal(s.score, null);
  const d = describeSummary(s);
  assert.deepEqual(d.goodPoints, []);
});

test("wrong camera angle asks the athlete to turn instead of counting", () => {
  const t = new RepTracker("Romanian deadlift");
  const r = t.push(project(pose3d({ knee: 175 }), "front").lm, 0);
  assert.equal(r.hint, "Turn sideways to the camera");
});

test("uploaded clips sampled at 5 fps still count every rep", () => {
  const frames = reps(4, squat(60), { downMs: 1200, upMs: 900, fps: 5 }).map((f) => {
    const { lm, world } = project(pose3d(f.pose), "side");
    return { tMs: f.tMs, lm, world };
  });
  const s = analyzeFrames("Squat", frames);
  assert.equal(s.reps, 4);
});

test("a device tracking too slowly gets no score rather than an under-read one", () => {
  const s = run("Back squat", reps(4, squat(60), { fps: 3 }), "side");
  assert.ok(s.fps! < 6);
  assert.equal(s.score, null);
  assert.match(s.scoreNote, /too slowly/);
});

test("praise is only given for what the camera angle could actually see", () => {
  const side = describeSummary(run("Back squat", reps(3, squat(60)), "side"));
  assert.ok(!side.goodPoints.includes("Knees tracked well"), "knee tracking isn't visible from the side");
  const front = describeSummary(run("Back squat", reps(3, squat(65)), "front", { world: true }));
  assert.ok(front.goodPoints.includes("Knees tracked well"));
});
