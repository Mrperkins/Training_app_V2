// Task #268 — Anthropometry-aware squat coaching rules.
//
// This module is consumed by the form-audit pipeline (server) and the
// coach form-audit review screen (client). It takes a squat
// `angleSeriesJson` (frame-level torso/tibia angles) plus an athlete's
// femur/torso length pair and produces:
//
//   • per-rep peak trunk and tibia angles (degrees from vertical)
//   • the trunk:tibia ratio for each rep
//   • a single coaching note that replaces the generic
//     "knees over toes" warning
//
// All angles are measured *from vertical* (0° = perfectly upright /
// vertical shin, larger numbers = more forward lean). Both metrics are
// extracted from the existing MediaPipe samples — no new pose data is
// required.

export interface SquatFrameSample {
  t: number;
  // Existing: torso angle from vertical (nose → mid-hip vs vertical).
  torso?: number | null;
  // Existing: most-bent knee angle (interior knee angle, ~180° standing).
  kneeMin?: number | null;
  // Existing: most-flexed hip angle (interior hip angle, ~180° standing).
  hipMin?: number | null;
  // New (task #268): tibia angle from vertical, measured from the more
  // forward-leaning shin (knee → ankle vector vs vertical). Larger
  // numbers = knees travelling further over toes.
  tibia?: number | null;
}

export interface RepBreakdown {
  rep: number;
  // Index range (in `frames`) the rep spans.
  startIdx: number;
  endIdx: number;
  // Time range (seconds) the rep spans.
  startSec: number;
  endSec: number;
  // Peak (max) trunk lean from vertical during the rep.
  peakTrunk: number;
  // Peak (max) tibia angle from vertical during the rep.
  peakTibia: number;
  // peakTrunk / peakTibia. Null when peakTibia rounds to 0.
  trunkTibiaRatio: number | null;
}

export interface AnthropometrySnapshot {
  femurLengthIn: number | null | undefined;
  torsoLengthIn: number | null | undefined;
  tibiaLengthIn?: number | null | undefined;
}

export type LeverageBucket = "long_femur" | "balanced" | "short_femur" | "unknown";

export interface SquatAnthropometryAnalysis {
  reps: RepBreakdown[];
  // Summary across all detected reps.
  peakTrunk: number | null;
  peakTibia: number | null;
  // Mean of per-rep trunk:tibia ratios (rounded to 0.01).
  meanTrunkTibiaRatio: number | null;
  // Femur:torso ratio derived from the athlete's anthropometry, or null
  // when either length is missing.
  femurTorsoRatio: number | null;
  leverageBucket: LeverageBucket;
  // Single short coaching note (1–2 sentences) suitable for pre-filling
  // the coach's feedback draft and for injecting into the LLM prompt.
  coachingNote: string;
}

// ── Geometry helpers ─────────────────────────────────────────────────

/**
 * Angle (degrees) between the segment a→b and a downward vertical
 * vector. 0° = b is directly below a (perfectly vertical), 90° = b is
 * horizontal from a. We use this for trunk lean (nose → mid-hip vs
 * vertical) and tibia lean (knee → ankle vs vertical). Inputs use
 * MediaPipe normalized coordinates where +y points downward.
 */
export function angleFromVertical(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const mag = Math.hypot(dx, dy);
  if (mag === 0) return 0;
  // dot with vertical-down (0, 1) = dy. Clamp for floating-point safety.
  const cos = Math.max(-1, Math.min(1, dy / mag));
  return Math.round((Math.acos(cos) * 180) / Math.PI);
}

// ── Leverage bucketing ───────────────────────────────────────────────

export function computeFemurTorsoRatio(profile: AnthropometrySnapshot): number | null {
  const f = profile.femurLengthIn;
  const t = profile.torsoLengthIn;
  if (f == null || t == null || f <= 0 || t <= 0) return null;
  return +(f / t).toFixed(2);
}

export function bucketForFemurTorso(ratio: number | null): LeverageBucket {
  if (ratio == null) return "unknown";
  if (ratio >= 1.10) return "long_femur";
  if (ratio <= 0.95) return "short_femur";
  return "balanced";
}

// ── Per-rep breakdown ────────────────────────────────────────────────

/**
 * Detect rep windows from the `kneeMin` minima in the frame series and
 * compute peak trunk + tibia angles inside each window. We use a simple
 * threshold-crossing approach against `min(kneeMin) + 15°` — the same
 * heuristic the upload page uses for cadence — so detection stays
 * consistent with the rest of the pipeline.
 *
 * If kneeMin is missing for too many frames we fall back to a single
 * window covering the whole set so the coach still gets a peak figure.
 */
export function buildRepBreakdown(frames: SquatFrameSample[]): RepBreakdown[] {
  const validKnees = frames
    .map((f, i) => ({ i, k: f.kneeMin }))
    .filter(x => typeof x.k === "number") as { i: number; k: number }[];

  if (validKnees.length < 4) {
    return wholeSetBreakdown(frames);
  }

  const minKnee = Math.min(...validKnees.map(v => v.k));
  const downThreshold = minKnee + 15;

  const reps: { start: number; end: number }[] = [];
  let inDown = false;
  let downStart = 0;
  for (let i = 0; i < frames.length; i++) {
    const k = frames[i]?.kneeMin;
    if (typeof k !== "number") continue;
    if (!inDown && k <= downThreshold) {
      inDown = true;
      downStart = i;
    } else if (inDown && k > downThreshold + 5) {
      reps.push({ start: downStart, end: i });
      inDown = false;
    }
  }
  if (inDown) reps.push({ start: downStart, end: frames.length - 1 });

  if (reps.length === 0) return wholeSetBreakdown(frames);

  return reps.map((r, idx) => peaksForWindow(frames, idx + 1, r.start, r.end));
}

function wholeSetBreakdown(frames: SquatFrameSample[]): RepBreakdown[] {
  if (frames.length === 0) return [];
  return [peaksForWindow(frames, 1, 0, frames.length - 1)];
}

function peaksForWindow(
  frames: SquatFrameSample[],
  rep: number,
  startIdx: number,
  endIdx: number,
): RepBreakdown {
  let peakTrunk = 0;
  let peakTibia = 0;
  for (let i = startIdx; i <= endIdx; i++) {
    const f = frames[i];
    if (!f) continue;
    if (typeof f.torso === "number" && f.torso > peakTrunk) peakTrunk = f.torso;
    if (typeof f.tibia === "number" && f.tibia > peakTibia) peakTibia = f.tibia;
  }
  const trunkTibiaRatio = peakTibia > 0 ? +(peakTrunk / peakTibia).toFixed(2) : null;
  return {
    rep,
    startIdx,
    endIdx,
    startSec: +(frames[startIdx]?.t ?? 0).toFixed(2),
    endSec: +(frames[endIdx]?.t ?? 0).toFixed(2),
    peakTrunk: Math.round(peakTrunk),
    peakTibia: Math.round(peakTibia),
    trunkTibiaRatio,
  };
}

// ── Coaching note rules ──────────────────────────────────────────────

interface NoteInputs {
  bucket: LeverageBucket;
  femurTorsoRatio: number | null;
  meanTrunk: number | null;
  meanTibia: number | null;
  meanRatio: number | null;
}

/**
 * Build the rules-based coaching note. Replaces the generic
 * "knees over toes" warning with anthropometry-aware guidance:
 *
 *   • long-femur athletes are *expected* to lean and let knees travel
 *     forward; cue ankle dorsiflexion + stance instead;
 *   • short-femur athletes should stay relatively upright — flag
 *     excess trunk lean as a hip-mobility / bracing issue;
 *   • balanced athletes get the standard "trunk parallel to tibia"
 *     cue, with deviations called out by the trunk:tibia ratio.
 */
export function buildCoachingNote(inputs: NoteInputs): string {
  const { bucket, femurTorsoRatio, meanTrunk, meanTibia, meanRatio } = inputs;

  const lever = (() => {
    if (bucket === "long_femur") return `Long-femur build (femur:torso ${femurTorsoRatio})`;
    if (bucket === "short_femur") return `Short-femur build (femur:torso ${femurTorsoRatio})`;
    if (bucket === "balanced") return `Balanced build (femur:torso ${femurTorsoRatio})`;
    return null;
  })();

  const trunkPart = meanTrunk != null && meanTibia != null
    ? `peak trunk ${meanTrunk}° vs peak tibia ${meanTibia}° (ratio ${meanRatio ?? "—"})`
    : null;

  if (bucket === "long_femur") {
    const guidance =
      "Forward trunk lean and knees travelling past the toes are biomechanically expected — don't cue trunk position. " +
      "Prioritise ankle dorsiflexion drills, a wider / more turned-out stance, and consider heel-elevated shoes before changing the squat pattern.";
    return joinNote([lever, trunkPart, guidance]);
  }

  if (bucket === "short_femur") {
    const upright =
      meanRatio != null && meanRatio > 1.4
        ? "Trunk lean is excessive for this build — investigate hip-flexor mobility, brace cue, or bar position before regressing load."
        : "This build squats most efficiently with a near-vertical trunk — keep cueing chest tall and a strong brace.";
    return joinNote([lever, trunkPart, upright]);
  }

  if (bucket === "balanced") {
    const ratioCue =
      meanRatio == null
        ? "Cue trunk and tibia to stay parallel; if one outpaces the other, address the lagging joint."
        : meanRatio > 1.3
          ? "Trunk is leaning ahead of the tibia — cue ankle dorsiflexion and a slight knee-forward break to rebalance the lever."
          : meanRatio < 0.85
            ? "Tibia is travelling well past the trunk — cue chest-up and a stronger hip hinge so the lever stays balanced."
            : "Trunk and tibia are tracking together — keep the current pattern and progress load.";
    return joinNote([lever, trunkPart, ratioCue]);
  }

  // Unknown anthropometry — give a neutral note instead of the
  // outdated knees-over-toes warning.
  const fallbackRatio =
    meanRatio == null
      ? "Without femur and torso lengths on file, cue the athlete based on how parallel the trunk and tibia stay — record their segment lengths to unlock build-specific cues."
      : meanRatio > 1.3
        ? "Trunk leans ahead of the tibia — flag for ankle dorsiflexion work, but record femur and torso lengths to confirm whether this is a leverage issue or a mobility one."
        : meanRatio < 0.85
          ? "Tibia outruns the trunk — cue chest-up and brace; record femur and torso lengths to confirm this isn't expected for the athlete's build."
          : "Trunk and tibia are tracking together — record femur and torso lengths to unlock build-specific cues.";
  return joinNote([trunkPart, fallbackRatio]);
}

function joinNote(parts: (string | null | undefined)[]): string {
  return parts.filter((p): p is string => !!p && p.trim().length > 0).join(" — ");
}

// ── Top-level entry point ────────────────────────────────────────────

/**
 * Returns null when the angle series doesn't look like a squat-pattern
 * lift (no torso/tibia data at all). Callers should still surface the
 * generic AI report in that case rather than the anthropometry note.
 */
export function analyzeSquatAudit(
  frames: SquatFrameSample[] | null | undefined,
  profile: AnthropometrySnapshot,
): SquatAnthropometryAnalysis | null {
  if (!Array.isArray(frames) || frames.length === 0) return null;
  const hasSquatSignal = frames.some(f => typeof f.torso === "number" || typeof f.tibia === "number");
  if (!hasSquatSignal) return null;

  const reps = buildRepBreakdown(frames);
  const peakTrunk = reps.length ? Math.max(...reps.map(r => r.peakTrunk)) : null;
  const peakTibia = reps.length ? Math.max(...reps.map(r => r.peakTibia)) : null;
  const ratios = reps.map(r => r.trunkTibiaRatio).filter((x): x is number => x != null);
  const meanRatio = ratios.length
    ? +(ratios.reduce((s, x) => s + x, 0) / ratios.length).toFixed(2)
    : null;

  const meanTrunkValues = reps.map(r => r.peakTrunk).filter(x => x > 0);
  const meanTibiaValues = reps.map(r => r.peakTibia).filter(x => x > 0);
  const meanTrunk = meanTrunkValues.length
    ? Math.round(meanTrunkValues.reduce((s, x) => s + x, 0) / meanTrunkValues.length)
    : null;
  const meanTibia = meanTibiaValues.length
    ? Math.round(meanTibiaValues.reduce((s, x) => s + x, 0) / meanTibiaValues.length)
    : null;

  const femurTorsoRatio = computeFemurTorsoRatio(profile);
  const bucket = bucketForFemurTorso(femurTorsoRatio);
  const coachingNote = buildCoachingNote({
    bucket,
    femurTorsoRatio,
    meanTrunk,
    meanTibia,
    meanRatio,
  });

  return {
    reps,
    peakTrunk,
    peakTibia,
    meanTrunkTibiaRatio: meanRatio,
    femurTorsoRatio,
    leverageBucket: bucket,
    coachingNote,
  };
}

/**
 * Heuristic for whether an exercise name is a squat-pattern lift —
 * used by the form-audit pipeline so we don't surface anthropometry
 * notes on, e.g., a bench press.
 */
export function isSquatPatternExercise(exerciseName: string): boolean {
  const n = exerciseName.toLowerCase();
  return n.includes("squat")
    || n.includes("lunge")
    || n.includes("step-up")
    || n.includes("step up")
    || n.includes("split squat")
    || n.includes("pistol")
    || n.includes("goblet");
}
