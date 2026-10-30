// Form engine — pure, deterministic movement analysis from pose landmarks.
//
// Shared by the live Video Coach (camera) and Form Audit (uploaded clip) so
// both count reps and judge form the same way, and so it can be unit-tested
// without a camera. Everything the athlete sees as a "fault" is MEASURED here;
// the AI only phrases and prioritises these measurements.
//
// Input: MediaPipe Pose landmarks (33 points). When 3D world landmarks are
// available (PoseLandmarker `worldLandmarks`, metres, hip-centred) joint
// angles use them, which makes angles largely independent of camera angle —
// e.g. a squat filmed from the front, where the 2D knee angle barely changes
// because the thighs point at the camera. 2D image landmarks are still used
// for framing, orientation and "hip below knee" depth in side view.

export interface Lm { x: number; y: number; z?: number; visibility?: number }

export const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30, L_FOOT: 31, R_FOOT: 32,
} as const;

export const VIS = 0.55;
/**
 * Share of judgeable frames needed before the coach gives specific angle or
 * depth corrections. Single-camera pose estimation is accurate to a few
 * degrees for hip and knee from the side when tracking is good, and degrades
 * fast with occlusion or an oblique camera.
 */
export const MIN_TRACKING_FOR_CORRECTIONS = 0.7;
const REFILM_HOW = "Re-film with the camera side-on at hip height, about 2-3 m away, with your whole body and the bar in frame.";
const REFILM_HOW_FRONT = "Re-film facing the camera at hip height, about 2-3 m away, with your whole body in frame.";

export type Joint = "knee" | "hip" | "elbow" | "shoulder" | "ankle";
export type Orientation = "front" | "side" | "unknown";
export type Framing = "full" | "upper" | "lying" | "feet" | "lower";

export interface Pair { l: number; r: number }
export interface Angles {
  knee: Pair; hip: Pair; elbow: Pair; shoulder: Pair; ankle: Pair;
  /** Torso lean from vertical in degrees (0 = upright), shoulders-mid → hips-mid. */
  torsoLean: number;
}

export type FaultCode =
  | "depth" | "knee_valgus" | "forward_lean" | "fast_eccentric" | "hinge_knee_bend"
  | "hip_lockout" | "elbow_lockout" | "full_hang" | "asymmetry" | "shoulder_height";

export const FAULTS: Record<FaultCode, { label: string; cue: string; weight: number }> = {
  depth: { label: "Above parallel", cue: "Sit lower — hip crease to knee height or below", weight: 3 },
  knee_valgus: { label: "Knees caving in", cue: "Push your knees out over your toes", weight: 3 },
  forward_lean: { label: "Chest dropping", cue: "Keep your chest up and brace harder", weight: 2 },
  fast_eccentric: { label: "Dropping too fast", cue: "Lower under control — about two seconds down", weight: 1 },
  hinge_knee_bend: { label: "Too much knee bend", cue: "Keep a soft knee and push your hips back", weight: 2 },
  hip_lockout: { label: "Incomplete lockout", cue: "Finish tall — squeeze your glutes at the top", weight: 1.5 },
  elbow_lockout: { label: "Not locking out", cue: "Press all the way to straight arms", weight: 1.5 },
  full_hang: { label: "No full hang", cue: "Start each rep from straight arms", weight: 1.5 },
  asymmetry: { label: "Uneven sides", cue: "Move both sides together", weight: 1.5 },
  shoulder_height: { label: "Not reaching shoulder height", cue: "Raise to shoulder height", weight: 1 },
};

export interface ExerciseProfile {
  key: string;
  label: string;
  /** Matched against the exercise name, most specific profiles first. */
  match: RegExp;
  primaryJoint: Joint;
  /** Rep "bottom" = primary angle below `down`; "top" = above `up`. */
  down: number;
  up: number;
  dwellMs: number;
  orientation: "front" | "side" | "either";
  framing: Framing;
  /** True for lifts where one limb works at a time (use the working side). */
  unilateral?: boolean;
  /**
   * Which tracked phase is the lowering (eccentric) one. "down" = moving into
   * the flexed position (squat, bench); "up" = moving out of it (curl,
   * pull-up, row — flexing the elbow is the lift itself).
   */
  eccentric?: "down" | "up";
  /** Extra check that a second body part moved, so arm waves don't count as squats. */
  corroborate?: (a: Angles, phase: "down" | "up", side: SideAngles) => boolean;
  /** Per-rep faults this lift is checked for. */
  checks: FaultCode[];
  formChecks: string[];
}

/** Angles for the side being tracked (near side in side view, working side otherwise). */
export interface SideAngles { knee: number; hip: number; elbow: number; shoulder: number; ankle: number }


export const PROFILES: ExerciseProfile[] = [
  { key: "split_squat", label: "Split squat", match: /\b(bulgarian|split squat|rear.?foot)\b/i,
    primaryJoint: "knee", down: 110, up: 145, dwellMs: 200, orientation: "either", framing: "full", unilateral: true,
    corroborate: (a, p) => (p === "down" ? Math.min(a.hip.l, a.hip.r) < 135 : Math.max(a.hip.l, a.hip.r) > 145),
    checks: ["depth", "forward_lean", "fast_eccentric"], formChecks: ["Front knee tracking", "Torso upright", "Even tempo each leg"] },
  { key: "lunge", label: "Lunge", match: /\blunges?\b/i,
    primaryJoint: "knee", down: 110, up: 150, dwellMs: 200, orientation: "either", framing: "full", unilateral: true,
    corroborate: (a, p) => (p === "down" ? Math.min(a.hip.l, a.hip.r) < 140 : Math.max(a.hip.l, a.hip.r) > 150),
    checks: ["depth", "forward_lean", "fast_eccentric"], formChecks: ["Front knee tracking", "Torso upright", "Step length"] },
  { key: "step_up", label: "Step-up", match: /\bstep[\s-]?ups?\b/i,
    primaryJoint: "knee", down: 115, up: 160, dwellMs: 200, orientation: "either", framing: "full", unilateral: true,
    checks: ["fast_eccentric"], formChecks: ["Drive through working leg", "Stand fully tall", "Lower under control"] },
  { key: "leg_press", label: "Leg press", match: /\bleg press\b|\bhack squat machine\b/i,
    primaryJoint: "knee", down: 105, up: 155, dwellMs: 150, orientation: "side", framing: "lower",
    checks: ["fast_eccentric"], formChecks: ["Full range", "Knees track toes", "Controlled lowering"] },
  { key: "squat", label: "Squat", match: /\bsquats?\b|\bthrusters?\b|\bwall ball\b/i,
    primaryJoint: "knee", down: 115, up: 155, dwellMs: 150, orientation: "either", framing: "full",
    corroborate: (a, p) => (p === "down" ? Math.min(a.hip.l, a.hip.r) < 135 : Math.min(a.hip.l, a.hip.r) > 145),
    checks: ["depth", "knee_valgus", "forward_lean", "fast_eccentric", "asymmetry"],
    formChecks: ["Depth", "Knees over toes", "Chest up"] },
  { key: "rdl", label: "Romanian deadlift", match: /\b(romanian|rdl|stiff[\s-]?leg(ged)?|good ?mornings?|single[\s-]?leg deadlift)\b/i,
    primaryJoint: "hip", down: 125, up: 160, dwellMs: 200, orientation: "side", framing: "full",
    checks: ["hinge_knee_bend", "hip_lockout", "fast_eccentric"], formChecks: ["Soft knees", "Hips back", "Neutral spine"] },
  { key: "deadlift", label: "Deadlift", match: /\bdeadlifts?\b|\btrap ?bar\b|\brack pulls?\b/i,
    primaryJoint: "hip", down: 115, up: 160, dwellMs: 200, orientation: "side", framing: "full",
    corroborate: (a, p, s) => (p === "down" ? s.knee < 165 : true),
    checks: ["hip_lockout", "fast_eccentric"], formChecks: ["Hip hinge", "Bar close", "Full lockout"] },
  { key: "hip_thrust", label: "Hip thrust", match: /\b(hip thrusts?|glute bridges?|bridges?)\b/i,
    primaryJoint: "hip", down: 125, up: 155, dwellMs: 200, orientation: "side", framing: "lying",
    corroborate: (_a, _p, s) => s.knee < 135,
    checks: ["hip_lockout"], formChecks: ["Full hip lockout", "Ribs down", "Chin tucked"] },
  { key: "calf_raise", label: "Calf raise", match: /\bcalf raises?\b|\bcalves?\b/i,
    primaryJoint: "ankle", down: 105, up: 130, dwellMs: 150, orientation: "side", framing: "feet",
    corroborate: (_a, _p, s) => s.knee > 150,
    checks: [], formChecks: ["Full ankle extension", "Pause at the top", "Controlled descent"] },
  { key: "overhead_press", label: "Overhead press", match: /\b(overhead|shoulder|military|push|arnold|ohp|landmine) press\b|\bohp\b/i,
    primaryJoint: "elbow", down: 95, up: 150, dwellMs: 150, orientation: "front", framing: "upper",
    corroborate: (a, p) => (p === "up" ? Math.min(a.shoulder.l, a.shoulder.r) > 130 : true),
    checks: ["elbow_lockout", "asymmetry", "fast_eccentric"], formChecks: ["Bar path overhead", "Ribs down", "Full lockout"] },
  { key: "pushup", label: "Push-up", match: /\bpush[\s-]?ups?\b|\bpress[\s-]?ups?\b|\bdips?\b/i,
    primaryJoint: "elbow", down: 100, up: 150, dwellMs: 150, orientation: "side", framing: "upper",
    checks: ["elbow_lockout", "fast_eccentric"], formChecks: ["Body in one line", "Chest to floor", "Full lockout"] },
  { key: "bench", label: "Bench press", match: /\b(bench|chest|floor|incline|decline)( dumbbell| db| barbell)? press\b|\bbench\b|\bincline\b/i,
    primaryJoint: "elbow", down: 95, up: 150, dwellMs: 150, orientation: "either", framing: "upper",
    corroborate: (a) => Math.abs(a.elbow.l - a.elbow.r) < 40,
    checks: ["elbow_lockout", "asymmetry", "fast_eccentric"], formChecks: ["Elbow tuck", "Bar path", "Shoulder blades set"] },
  { key: "pullup", label: "Pull-up", match: /\b(pull|chin)[\s-]?ups?\b|\bpull ?downs?\b|\blat pull/i,
    primaryJoint: "elbow", down: 85, up: 145, dwellMs: 150, orientation: "either", framing: "upper",
    corroborate: (a) => Math.min(a.shoulder.l, a.shoulder.r) > 90,
    eccentric: "up",
    checks: ["full_hang", "asymmetry"], formChecks: ["Full range", "Shoulders down", "No swinging"] },
  { key: "row", label: "Row", match: /\brows?\b/i,
    primaryJoint: "elbow", down: 95, up: 150, dwellMs: 150, orientation: "side", framing: "upper", eccentric: "up",
    checks: ["fast_eccentric"], formChecks: ["Back angle steady", "Pull to hip", "Elbow drive"] },
  { key: "lateral_raise", label: "Lateral raise", match: /\b(lateral|side|front) raises?\b|\blat raises?\b/i,
    primaryJoint: "shoulder", down: 35, up: 70, dwellMs: 150, orientation: "front", framing: "upper",
    corroborate: (a) => Math.min(a.elbow.l, a.elbow.r) > 120,
    checks: ["shoulder_height", "asymmetry"], formChecks: ["Lead with elbows", "Stop at shoulder height", "No shrugging"] },
  { key: "triceps", label: "Triceps extension", match: /\b(tricep|triceps|skull ?crushers?|push ?downs?|kickbacks?)\b/i,
    primaryJoint: "elbow", down: 85, up: 145, dwellMs: 120, orientation: "either", framing: "upper", unilateral: true,
    checks: ["elbow_lockout"], formChecks: ["Elbows still", "Full extension", "Controlled return"] },
  { key: "curl", label: "Curl", match: /\bcurls?\b/i,
    primaryJoint: "elbow", down: 70, up: 145, dwellMs: 120, orientation: "either", framing: "upper", unilateral: true, eccentric: "up",
    checks: ["fast_eccentric"], formChecks: ["Upper arm still", "Full extension", "No swinging"] },
];

export const GENERIC_PROFILE: ExerciseProfile = {
  key: "generic", label: "General", match: /.^/,
  primaryJoint: "knee", down: 110, up: 155, dwellMs: 150, orientation: "either", framing: "full",
  checks: ["fast_eccentric"], formChecks: ["Range of motion", "Control and tempo", "Consistent reps"],
};

export function resolveExercise(name: string | null | undefined): ExerciseProfile {
  const n = (name ?? "").trim();
  if (!n) return GENERIC_PROFILE;
  return PROFILES.find((p) => p.match.test(n)) ?? GENERIC_PROFILE;
}

// ── Geometry ────────────────────────────────────────────────────────────────

export function angle3(a: Lm, b: Lm, c: Lm, use3d: boolean): number {
  const ab = { x: a.x - b.x, y: a.y - b.y, z: use3d ? (a.z ?? 0) - (b.z ?? 0) : 0 };
  const cb = { x: c.x - b.x, y: c.y - b.y, z: use3d ? (c.z ?? 0) - (b.z ?? 0) : 0 };
  const dot = ab.x * cb.x + ab.y * cb.y + ab.z * cb.z;
  const m = Math.hypot(ab.x, ab.y, ab.z) * Math.hypot(cb.x, cb.y, cb.z);
  if (!m) return 180;
  return (Math.acos(Math.max(-1, Math.min(1, dot / m))) * 180) / Math.PI;
}

const vis = (lm: Lm[], i: number) => (lm[i]?.visibility ?? 1) >= VIS;
const allVis = (lm: Lm[], idx: number[]) => idx.every((i) => vis(lm, i));
const mid = (a: Lm, b: Lm): Lm => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 });

export function computeAngles(lm: Lm[], world?: Lm[] | null): Angles {
  const use3d = !!world && world.length >= 33;
  const P = use3d ? world! : lm;
  const A = (a: number, b: number, c: number) => angle3(P[a], P[b], P[c], use3d);
  const sh = mid(P[LM.L_SHOULDER], P[LM.R_SHOULDER]);
  const hp = mid(P[LM.L_HIP], P[LM.R_HIP]);
  // Lean of the hip→shoulder vector from straight up (image/world y grows down).
  const dx = sh.x - hp.x, dy = sh.y - hp.y, dz = use3d ? (sh.z ?? 0) - (hp.z ?? 0) : 0;
  const len = Math.hypot(dx, dy, dz) || 1;
  const torsoLean = (Math.acos(Math.max(-1, Math.min(1, -dy / len))) * 180) / Math.PI;
  return {
    knee: { l: A(LM.L_HIP, LM.L_KNEE, LM.L_ANKLE), r: A(LM.R_HIP, LM.R_KNEE, LM.R_ANKLE) },
    hip: { l: A(LM.L_SHOULDER, LM.L_HIP, LM.L_KNEE), r: A(LM.R_SHOULDER, LM.R_HIP, LM.R_KNEE) },
    elbow: { l: A(LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST), r: A(LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST) },
    shoulder: { l: A(LM.L_ELBOW, LM.L_SHOULDER, LM.L_HIP), r: A(LM.R_ELBOW, LM.R_SHOULDER, LM.R_HIP) },
    ankle: { l: A(LM.L_KNEE, LM.L_ANKLE, LM.L_FOOT), r: A(LM.R_KNEE, LM.R_ANKLE, LM.R_FOOT) },
    torsoLean,
  };
}

/** Front (facing camera) vs side, from 2D shoulder/hip spread vs torso height. */
export function detectOrientation(lm: Lm[]): Orientation {
  const need = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP];
  if (!need.every((i) => lm[i])) return "unknown";
  const w = (Math.abs(lm[LM.L_SHOULDER].x - lm[LM.R_SHOULDER].x) + Math.abs(lm[LM.L_HIP].x - lm[LM.R_HIP].x)) / 2;
  const h = Math.abs(mid(lm[LM.L_SHOULDER], lm[LM.R_SHOULDER]).y - mid(lm[LM.L_HIP], lm[LM.R_HIP]).y);
  if (h < 0.05) return "unknown";
  const ratio = w / h;
  if (ratio > 0.35) return "front";
  if (ratio < 0.2) return "side";
  return "unknown";
}

const SIDE_IDX = {
  l: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST, LM.L_HIP, LM.L_KNEE, LM.L_ANKLE],
  r: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE],
};
/** Which side faces the camera (higher average visibility). */
export function nearSide(lm: Lm[]): "l" | "r" {
  const avg = (idx: number[]) => idx.reduce((a, i) => a + (lm[i]?.visibility ?? 0), 0) / idx.length;
  return avg(SIDE_IDX.l) >= avg(SIDE_IDX.r) ? "l" : "r";
}

/**
 * The angles to judge: near side in side view (the far side is occluded and
 * its landmarks are guesses); otherwise the more-flexed side for the primary
 * joint (the working limb on unilateral lifts, ~identical on bilateral ones).
 */
export function trackedSide(a: Angles, lm: Lm[], profile: ExerciseProfile, orientation: Orientation): { side: "l" | "r"; angles: SideAngles } {
  let side: "l" | "r";
  if (orientation === "side") side = nearSide(lm);
  else { const j = a[profile.primaryJoint]; side = j.l <= j.r ? "l" : "r"; }
  return { side, angles: { knee: a.knee[side], hip: a.hip[side], elbow: a.elbow[side], shoulder: a.shoulder[side], ankle: a.ankle[side] } };
}

const FRAMING_NEED: Record<Framing, { l: number[]; r: number[]; hint: string }> = {
  full: { l: [LM.L_SHOULDER, LM.L_HIP, LM.L_KNEE, LM.L_ANKLE], r: [LM.R_SHOULDER, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE], hint: "Step back so your whole body is in frame" },
  lower: { l: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE], r: [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE], hint: "Frame your hips, knees and feet" },
  upper: { l: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST], r: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST], hint: "Frame your upper body so both arms are visible" },
  lying: { l: [LM.L_SHOULDER, LM.L_HIP, LM.L_KNEE], r: [LM.R_SHOULDER, LM.R_HIP, LM.R_KNEE], hint: "Set up side-on so your shoulder, hip and knee are visible" },
  feet: { l: [LM.L_KNEE, LM.L_ANKLE, LM.L_FOOT], r: [LM.R_KNEE, LM.R_ANKLE, LM.R_FOOT], hint: "Frame from the side so your knees and feet are visible" },
};

/** null when the athlete is framed well enough to judge, otherwise a hint to show. */
export function framingHint(lm: Lm[], profile: ExerciseProfile, orientation: Orientation): string | null {
  if (!lm || lm.length < 33) return "Step into frame";
  if (profile.orientation !== "either" && orientation !== "unknown" && orientation !== profile.orientation) {
    return profile.orientation === "side" ? "Turn sideways to the camera" : "Face the camera";
  }
  const need = FRAMING_NEED[profile.framing];
  // In side view only the near side must be clear; the far side is hidden.
  const ok = orientation === "side"
    ? allVis(lm, need[nearSide(lm)])
    : profile.unilateral
      ? (allVis(lm, need.l) || allVis(lm, need.r))
      : allVis(lm, need.l) && allVis(lm, need.r);
  return ok ? null : need.hint;
}

// ── Rep tracking ────────────────────────────────────────────────────────────

export interface RepFault { code: FaultCode; label: string; cue: string; detail: string }

export interface RepMetrics {
  index: number;
  bottomAngle: number;   // most-flexed primary angle (deg)
  topAngle: number;      // most-extended primary angle around lockout (deg)
  romDeg: number;
  downMs: number;        // leaving the top → deepest point
  upMs: number;          // deepest point → back at the top
  eccentricMs: number;   // lowering phase (downMs or upMs depending on the lift)
  concentricMs: number;  // lifting phase
  torsoLeanAtBottom: number;
  orientation: Orientation;
  faults: RepFault[];
}

export interface SetSummary {
  exercise: string;
  profile: string;
  reps: number;
  partialReps: number;
  avgBottomAngle: number | null;
  avgRomDeg: number | null;
  romConsistencyPct: number | null; // coefficient of variation of bottom angle
  avgEccentricMs: number | null;
  avgConcentricMs: number | null;
  concentricSlowdownPct: number | null; // last vs first rep, + = slower
  trackingQuality: number;          // share of tracked frames that were judgeable
  /** Median frames per second analysed; below ~6 reps can be missed. */
  fps: number | null;
  faults: Array<{ code: FaultCode; label: string; cue: string; reps: number[] }>;
  score: number | null;             // deterministic 1–10, null when not judgeable
  scoreNote: string;
  repDetails: RepMetrics[];
  /** Set when the video can't support specific corrections: what to do instead. */
  refilm?: string | null;
}

/**
 * Whether the clip can support specific angle/depth corrections; when not,
 * the instruction for a better video. Re-derived server-side, never trusted
 * from the client.
 */
export function refilmAdvice(s: Pick<SetSummary, "reps" | "trackingQuality" | "repDetails" | "profile">): string | null {
  if (!s.reps) return null;
  if (s.trackingQuality < MIN_TRACKING_FOR_CORRECTIONS) {
    return `Tracking only covered ${Math.round(s.trackingQuality * 100)}% of the set, which is too patchy for specific angle corrections. ${REFILM_HOW}`;
  }
  const p = PROFILES.find((x) => x.key === s.profile) ?? GENERIC_PROFILE;
  const views = s.repDetails.map((r) => r.orientation);
  if (views.length) {
    const share = (o: Orientation) => views.filter((v) => v === o).length / views.length;
    if (p.orientation === "side" && share("side") < 0.5) {
      return `The camera wasn't side-on for most reps, so depth and back angle can't be judged reliably. ${REFILM_HOW}`;
    }
    if (p.orientation === "front" && share("front") < 0.5) {
      return `The camera wasn't facing you for most reps, so this lift can't be judged reliably. ${REFILM_HOW_FRONT}`;
    }
    if (share("unknown") > 0.5) {
      return "The camera was at an angle for most reps, so joint angles can't be measured reliably. Re-film either side-on (for depth and back angle) or facing the camera (for knee tracking), at hip height, about 2-3 m away, whole body in frame.";
    }
  }
  return null;
}

export interface FrameResult {
  phase: "up" | "down" | "neutral";
  hint: string | null;
  primaryAngle: number | null;
  angles: Angles | null;
  orientation: Orientation;
  /** Set when a rep finished on this frame. */
  rep?: RepMetrics;
  /** True when this frame is the deepest point of the rep in progress (capture a keyframe). */
  newBottom?: boolean;
}

export class RepTracker {
  readonly profile: ExerciseProfile;
  private phase: "up" | "down" | "neutral" = "neutral";
  private dwellStart = 0;
  private reps: RepMetrics[] = [];
  private partials = 0;
  private framesTracked = 0;
  private framesJudged = 0;
  private lastT: number | null = null;
  private intervals: number[] = [];
  // Current rep in progress.
  private leftTopAt: number | null = null;
  private bottomAt = 0;
  private bottomEndAt = 0;  // last moment still at the bottom (end of any pause)
  private bottomAngle = Infinity;
  private bottomSnapshot: { a: Angles; side: SideAngles; lm: Lm[]; orientation: Orientation } | null = null;
  private topAngleSinceBottom = 0;
  private topReachedAt = 0;        // when the lockout angle was (nearly) reached on the way up
  private excursionMin = Infinity; // for partial-rep detection while "up"
  // Most recent moment the athlete was at (or within a few degrees of) the
  // top — so the lowering is timed from lockout, not from crossing `up`.
  private topMax = 0;
  private nearTopAt: number | null = null;

  constructor(public readonly exercise: string, profile?: ExerciseProfile) {
    this.profile = profile ?? resolveExercise(exercise);
  }

  push(lm: Lm[], tMs: number, world?: Lm[] | null): FrameResult {
    this.framesTracked++;
    if (this.lastT != null && tMs > this.lastT) {
      this.intervals.push(tMs - this.lastT);
      if (this.intervals.length > 600) this.intervals.shift();
    }
    this.lastT = tMs;
    const orientation = lm?.length >= 33 ? detectOrientation(lm) : "unknown";
    const hint = framingHint(lm, this.profile, orientation);
    if (hint) {
      this.dwellStart = 0;
      return { phase: this.phase, hint, primaryAngle: null, angles: null, orientation };
    }
    this.framesJudged++;
    const p = this.profile;
    const a = computeAngles(lm, world);
    const { angles: s } = trackedSide(a, lm, p, orientation);
    const angle = s[p.primaryJoint];
    const corrDown = p.corroborate ? p.corroborate(a, "down", s) : true;
    const corrUp = p.corroborate ? p.corroborate(a, "up", s) : true;
    const inDown = angle < p.down && corrDown;
    const inUp = angle > p.up && corrUp;
    const out: FrameResult = { phase: this.phase, hint: null, primaryAngle: angle, angles: a, orientation };

    // Leaving the top: start timing the descent.
    if (this.phase !== "down" && this.leftTopAt == null) {
      if (angle > this.topMax) this.topMax = angle;
      if (angle >= this.topMax - 3) this.nearTopAt = tMs;
      if (angle < p.up) this.leftTopAt = this.nearTopAt ?? tMs;
    }
    if (this.phase === "up") this.excursionMin = Math.min(this.excursionMin, angle);

    // Track the deepest point once we're heading down.
    if (this.leftTopAt != null && angle < this.bottomAngle) {
      this.bottomAngle = angle;
      this.bottomAt = tMs;
      this.bottomSnapshot = { a, side: s, lm, orientation };
      out.newBottom = true;
    }
    if (this.leftTopAt != null && angle <= this.bottomAngle + 2) this.bottomEndAt = tMs;
    if (this.phase === "down" && angle > this.topAngleSinceBottom + 2) {
      this.topAngleSinceBottom = angle;
      this.topReachedAt = tMs;
    }

    if (inDown) {
      if (this.phase !== "down") {
        if (!this.dwellStart) this.dwellStart = tMs;
        if (tMs - this.dwellStart >= p.dwellMs) {
          this.phase = "down";
          this.dwellStart = 0;
          this.excursionMin = Infinity;
        }
      }
    } else if (inUp) {
      if (this.phase === "down") {
        if (!this.dwellStart) this.dwellStart = tMs;
        if (tMs - this.dwellStart >= p.dwellMs) {
          out.rep = this.finishRep(this.topReachedAt > Math.max(this.bottomAt, this.bottomEndAt) ? this.topReachedAt : this.dwellStart);
          this.phase = "up";
          this.dwellStart = 0;
        }
      } else {
        // Back at the top without reaching the bottom: a partial rep if the
        // athlete clearly moved (more than ~40% of the way down).
        if (this.phase === "up" && this.excursionMin < p.up - 0.4 * (p.up - p.down)) this.partials++;
        // Only a trip below the top (or the first arrival) starts a fresh
        // window — resetting on every frame at the top would lose the
        // moment of lockout the next descent is timed from.
        if (this.phase !== "up" || this.excursionMin < p.up) this.resetRepWindow();
        this.phase = "up";
        this.dwellStart = 0;
        this.excursionMin = Infinity;
      }
    } else {
      this.dwellStart = 0;
    }
    out.phase = this.phase;
    return out;
  }

  private resetRepWindow() {
    this.leftTopAt = null;
    this.nearTopAt = null;
    this.topMax = 0;
    this.topReachedAt = 0;
    this.bottomEndAt = 0;
    this.bottomAngle = Infinity;
    this.bottomSnapshot = null;
    this.topAngleSinceBottom = 0;
  }

  private finishRep(topAt: number): RepMetrics {
    const p = this.profile;
    const snap = this.bottomSnapshot;
    const bottom = Number.isFinite(this.bottomAngle) ? this.bottomAngle : p.down;
    const top = Math.max(this.topAngleSinceBottom, p.up);
    const downMs = this.leftTopAt != null ? Math.max(0, Math.round(this.bottomAt - this.leftTopAt)) : 0;
    // Lifting is timed from the end of any pause at the bottom.
    const upMs = Math.max(0, Math.round(topAt - Math.max(this.bottomAt, this.bottomEndAt)));
    const ecc = p.eccentric === "up" ? upMs : downMs;
    const con = p.eccentric === "up" ? downMs : upMs;
    const rep: RepMetrics = {
      index: this.reps.length + 1,
      bottomAngle: Math.round(bottom),
      topAngle: Math.round(top),
      romDeg: Math.round(top - bottom),
      downMs, upMs, eccentricMs: ecc, concentricMs: con,
      torsoLeanAtBottom: snap ? Math.round(snap.a.torsoLean) : 0,
      orientation: snap?.orientation ?? "unknown",
      faults: snap ? evaluateRepFaults(p, snap, top, ecc || null) : [],
    };
    this.reps.push(rep);
    this.resetRepWindow();
    this.excursionMin = Infinity;
    return rep;
  }

  get repCount() { return this.reps.length; }

  /** Median analysed frame rate so far (null until there are a few frames). */
  get fps(): number | null {
    if (this.intervals.length < 5) return null;
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    return med > 0 ? Math.round((1000 / med) * 10) / 10 : null;
  }

  summary(): SetSummary {
    return summarize(this.exercise, this.profile, this.reps, this.partials, this.framesTracked ? this.framesJudged / this.framesTracked : 0, this.fps);
  }
}

function fault(code: FaultCode, detail: string): RepFault {
  return { code, label: FAULTS[code].label, cue: FAULTS[code].cue, detail };
}

/** Faults for one rep, from the deepest frame and the lockout angle. */
export function evaluateRepFaults(
  p: ExerciseProfile,
  snap: { a: Angles; side: SideAngles; lm: Lm[]; orientation: Orientation },
  topAngle: number,
  eccentricMs: number | null,
): RepFault[] {
  const out: RepFault[] = [];
  const { a, side, lm, orientation } = snap;
  const has = (c: FaultCode) => p.checks.includes(c);

  if (has("depth")) {
    if (orientation === "side") {
      // Parallel = hip crease level with (or below) the top of the knee.
      const s = nearSide(lm);
      const hip = lm[s === "l" ? LM.L_HIP : LM.R_HIP], knee = lm[s === "l" ? LM.L_KNEE : LM.R_KNEE];
      if (hip && knee && hip.y < knee.y - 0.02) out.push(fault("depth", "hip stayed above knee height"));
    } else if (side.knee > 100) {
      out.push(fault("depth", `knee only bent to ${Math.round(side.knee)}°`));
    }
  }
  if (has("knee_valgus") && orientation === "front") {
    const kneeGap = Math.abs(lm[LM.L_KNEE].x - lm[LM.R_KNEE].x);
    const ankleGap = Math.abs(lm[LM.L_ANKLE].x - lm[LM.R_ANKLE].x);
    if (ankleGap > 0.02 && kneeGap < ankleGap * 0.8) out.push(fault("knee_valgus", "knees narrower than feet at the bottom"));
  }
  if (has("forward_lean") && a.torsoLean > 55) out.push(fault("forward_lean", `torso ${Math.round(a.torsoLean)}° from vertical`));
  if (has("hinge_knee_bend") && side.knee < 140) out.push(fault("hinge_knee_bend", `knee bent to ${Math.round(side.knee)}°`));
  if (has("hip_lockout") && topAngle < (p.key === "hip_thrust" ? 160 : 165)) out.push(fault("hip_lockout", `hips opened to ${Math.round(topAngle)}°`));
  if (has("elbow_lockout") && topAngle < 160) out.push(fault("elbow_lockout", `elbows reached ${Math.round(topAngle)}°`));
  if (has("full_hang") && topAngle < 160) out.push(fault("full_hang", `arms reached ${Math.round(topAngle)}°`));
  if (has("shoulder_height") && topAngle < 80) out.push(fault("shoulder_height", `arms reached ${Math.round(topAngle)}°`));
  if (has("asymmetry") && orientation !== "side") {
    const j = a[p.primaryJoint];
    if (Math.abs(j.l - j.r) > 20) out.push(fault("asymmetry", `${Math.round(Math.abs(j.l - j.r))}° difference left vs right`));
  }
  if (has("fast_eccentric") && eccentricMs != null && eccentricMs > 0 && eccentricMs < 500) out.push(fault("fast_eccentric", `lowered in ${Math.round(eccentricMs)} ms`));
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

/** Below this analysed frame rate the bottom of a rep can fall between frames. */
export const MIN_RELIABLE_FPS = 6;

export function summarize(exercise: string, p: ExerciseProfile, reps: RepMetrics[], partialReps: number, trackingQuality: number, fps: number | null = null): SetSummary {
  const bottoms = reps.map((r) => r.bottomAngle);
  const meanBottom = avg(bottoms);
  const sd = meanBottom != null && bottoms.length > 1
    ? Math.sqrt(bottoms.reduce((s, x) => s + (x - meanBottom) ** 2, 0) / (bottoms.length - 1)) : null;
  const byCode = new Map<FaultCode, number[]>();
  for (const r of reps) for (const f of r.faults) byCode.set(f.code, [...(byCode.get(f.code) ?? []), r.index]);
  const faults = [...byCode.entries()]
    .map(([code, rs]) => ({ code, label: FAULTS[code].label, cue: FAULTS[code].cue, reps: rs }))
    .sort((x, y) => FAULTS[y.code].weight * y.reps.length - FAULTS[x.code].weight * x.reps.length);
  const ups = reps.map((r) => r.concentricMs).filter((x) => x > 0);
  const slowdown = ups.length >= 3 && ups[0] > 0 ? Math.round(((ups[ups.length - 1] - ups[0]) / ups[0]) * 100) : null;
  const romCv = meanBottom && sd != null ? Math.round((sd / meanBottom) * 100) : null;

  let score: number | null = null;
  let scoreNote = "";
  if (!reps.length) scoreNote = "No full reps were tracked, so there's nothing to score.";
  else if (trackingQuality < MIN_TRACKING_FOR_CORRECTIONS) scoreNote = "Tracking was too patchy to score this set reliably.";
  else if (fps != null && fps < MIN_RELIABLE_FPS) scoreNote = "Tracking ran too slowly on this device to score the set reliably — rep depth may be under-read.";
  else {
    let s = 10;
    for (const f of faults) s -= FAULTS[f.code].weight * (f.reps.length / reps.length);
    if (romCv != null && reps.length >= 3 && romCv > 12) s -= 1;
    s -= Math.min(2, partialReps * 0.5);
    score = Math.max(1, Math.min(10, Math.round(s)));
    scoreNote = faults.length || partialReps
      ? "Based on the faults measured across your reps."
      : "No faults measured across your reps.";
  }

  return {
    exercise, profile: p.key, reps: reps.length, partialReps,
    avgBottomAngle: meanBottom != null ? Math.round(meanBottom) : null,
    avgRomDeg: avg(reps.map((r) => r.romDeg)) != null ? Math.round(avg(reps.map((r) => r.romDeg))!) : null,
    romConsistencyPct: romCv,
    avgEccentricMs: avg(reps.map((r) => r.eccentricMs)) != null ? Math.round(avg(reps.map((r) => r.eccentricMs))!) : null,
    avgConcentricMs: avg(ups) != null ? Math.round(avg(ups)!) : null,
    concentricSlowdownPct: slowdown,
    trackingQuality: Math.round(trackingQuality * 100) / 100,
    fps,
    faults, score, scoreNote, repDetails: reps,
    refilm: refilmAdvice({ reps: reps.length, trackingQuality, repDetails: reps, profile: p.key }),
  };
}

/** Plain-language lines from a summary — used when the AI is unavailable, and as AI grounding. */
export function describeSummary(s: SetSummary): { goodPoints: string[]; tips: string[]; lines: string[] } {
  const lines: string[] = [];
  lines.push(`${s.reps} full rep${s.reps === 1 ? "" : "s"} tracked${s.partialReps ? `, ${s.partialReps} partial rep${s.partialReps === 1 ? "" : "s"} not counted` : ""}.`);
  if (s.avgEccentricMs != null && s.avgConcentricMs != null) lines.push(`Average tempo: ${(s.avgEccentricMs / 1000).toFixed(1)} s lowering, ${(s.avgConcentricMs / 1000).toFixed(1)} s lifting.`);
  if (s.romConsistencyPct != null && s.reps >= 3) lines.push(`Range of motion varied by ${s.romConsistencyPct}% from rep to rep.`);
  if (s.concentricSlowdownPct != null && s.concentricSlowdownPct >= 40) lines.push(`Your last rep was ${s.concentricSlowdownPct}% slower than your first — you were close to failure.`);
  const refilm = s.refilm ?? refilmAdvice(s);
  if (refilm) {
    lines.push(refilm);
    return { goodPoints: [], tips: [refilm], lines };
  }
  const tips = s.faults.slice(0, 3).map((f) => `${f.cue} (reps ${f.reps.join(", ")}).`);
  if (s.partialReps) tips.push("Finish every rep through the full range — partial reps weren't counted.");
  const goodPoints: string[] = [];
  const flagged = new Set(s.faults.map((f) => f.code));
  if (s.reps && !flagged.has("depth") && resolveExerciseKeyHas(s.profile, "depth")) goodPoints.push("Hit depth on every rep");
  // Knee tracking can only be judged from the front.
  const sawFront = s.repDetails.some((r) => r.orientation === "front");
  if (s.reps && sawFront && !flagged.has("knee_valgus") && resolveExerciseKeyHas(s.profile, "knee_valgus")) goodPoints.push("Knees tracked well");
  if (s.reps && !flagged.has("fast_eccentric") && resolveExerciseKeyHas(s.profile, "fast_eccentric")) goodPoints.push("Controlled lowering");
  if (s.romConsistencyPct != null && s.reps >= 3 && s.romConsistencyPct <= 8) goodPoints.push("Consistent range on every rep");
  if (s.reps && !s.faults.length && !s.partialReps) goodPoints.push("No form faults measured");
  return { goodPoints: goodPoints.slice(0, 3), tips: tips.slice(0, 3), lines };
}

function resolveExerciseKeyHas(profileKey: string, code: FaultCode): boolean {
  const p = PROFILES.find((x) => x.key === profileKey) ?? GENERIC_PROFILE;
  return p.checks.includes(code);
}

/**
 * Offline analysis of a sampled clip (Form Audit upload): runs the same
 * tracker over timestamped frames.
 */
export function analyzeFrames(exercise: string, frames: Array<{ tMs: number; lm: Lm[] | null; world?: Lm[] | null }>): SetSummary {
  const t = new RepTracker(exercise);
  for (const f of frames) {
    if (f.lm) t.push(f.lm, f.tMs, f.world ?? null);
    else t.push([], f.tMs, null);
  }
  return t.summary();
}

/**
 * Validate a client-sent set summary before it reaches a prompt or the DB.
 * Unknown fault codes and non-numeric values are dropped; returns null when
 * the payload isn't a summary at all.
 */
export function sanitizeSummary(x: unknown): SetSummary | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, any>;
  const num = (v: any, lo: number, hi: number): number | null =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null;
  const int = (v: any, lo: number, hi: number) => { const n = num(v, lo, hi); return n == null ? null : Math.round(n); };
  const reps = int(o.reps, 0, 200);
  if (reps == null) return null;
  const isCode = (c: any): c is FaultCode => typeof c === "string" && c in FAULTS;
  const faults = Array.isArray(o.faults)
    ? o.faults.filter((f: any) => f && isCode(f.code)).slice(0, 10).map((f: any) => ({
      code: f.code as FaultCode, label: FAULTS[f.code as FaultCode].label, cue: FAULTS[f.code as FaultCode].cue,
      reps: Array.isArray(f.reps) ? f.reps.map((r: any) => int(r, 1, 200)).filter((r: number | null): r is number => r != null).slice(0, 50) : [],
    }))
    : [];
  const profile = typeof o.profile === "string" && (PROFILES.some((p) => p.key === o.profile) || o.profile === "generic") ? o.profile : "generic";
  const repDetails: RepMetrics[] = Array.isArray(o.repDetails)
    ? o.repDetails.slice(0, 50).map((r: any, i: number) => ({
      index: int(r?.index, 1, 200) ?? i + 1,
      bottomAngle: int(r?.bottomAngle, 0, 180) ?? 0,
      topAngle: int(r?.topAngle, 0, 180) ?? 0,
      romDeg: int(r?.romDeg, 0, 180) ?? 0,
      downMs: int(r?.downMs, 0, 60_000) ?? 0,
      upMs: int(r?.upMs, 0, 60_000) ?? 0,
      eccentricMs: int(r?.eccentricMs, 0, 60_000) ?? 0,
      concentricMs: int(r?.concentricMs, 0, 60_000) ?? 0,
      torsoLeanAtBottom: int(r?.torsoLeanAtBottom, 0, 180) ?? 0,
      orientation: r?.orientation === "front" || r?.orientation === "side" ? r.orientation : "unknown",
      faults: Array.isArray(r?.faults) ? r.faults.filter((f: any) => f && isCode(f.code)).slice(0, 10).map((f: any) => ({
        code: f.code, label: FAULTS[f.code as FaultCode].label, cue: FAULTS[f.code as FaultCode].cue,
        detail: typeof f.detail === "string" ? f.detail.slice(0, 80) : "",
      })) : [],
    }))
    : [];
  const score = int(o.score, 1, 10);
  return {
    exercise: typeof o.exercise === "string" ? o.exercise.slice(0, 120) : "",
    profile, reps,
    partialReps: int(o.partialReps, 0, 200) ?? 0,
    avgBottomAngle: int(o.avgBottomAngle, 0, 180),
    avgRomDeg: int(o.avgRomDeg, 0, 180),
    romConsistencyPct: int(o.romConsistencyPct, 0, 100),
    avgEccentricMs: int(o.avgEccentricMs, 0, 60_000),
    avgConcentricMs: int(o.avgConcentricMs, 0, 60_000),
    concentricSlowdownPct: int(o.concentricSlowdownPct, -100, 1000),
    trackingQuality: num(o.trackingQuality, 0, 1) ?? 0,
    fps: num(o.fps, 0, 240),
    faults,
    score: reps > 0 && (num(o.trackingQuality, 0, 1) ?? 0) >= MIN_TRACKING_FOR_CORRECTIONS ? score : null,
    scoreNote: typeof o.scoreNote === "string" ? o.scoreNote.slice(0, 200) : "",
    repDetails,
    refilm: refilmAdvice({ reps, trackingQuality: num(o.trackingQuality, 0, 1) ?? 0, repDetails, profile }),
  };
}

/** One-line record of a set for the team's shared memory. */
export function memoryLine(s: SetSummary, date: string): string {
  // date: the athlete's local calendar day (YYYY-MM-DD).
  const parts = [`${date} ${s.exercise || "set"}: ${s.reps} rep${s.reps === 1 ? "" : "s"} tracked on camera`];
  if (s.score != null) parts.push(`form ${s.score}/10`);
  if (s.faults.length) parts.push(`faults: ${s.faults.slice(0, 3).map((f) => `${f.label.toLowerCase()} (reps ${f.reps.join(",")})`).join("; ")}`);
  else if (s.reps) parts.push("no faults measured");
  if (s.avgEccentricMs != null) parts.push(`${(s.avgEccentricMs / 1000).toFixed(1)}s lowering`);
  if (s.partialReps) parts.push(`${s.partialReps} partial reps`);
  return parts.join(" · ");
}
