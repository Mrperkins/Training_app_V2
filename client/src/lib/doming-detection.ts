// Task #300 — Postpartum doming detection from MediaPipe pose landmarks.
//
// Doming/coning of the linea alba during loaded core work is the
// canonical sign that intra-abdominal pressure exceeds the postpartum
// abdominal wall's capacity. Coaches teach athletes to look for it
// visually; here we approximate the same visual heuristic from pose
// landmarks alone.
//
// The image-only signal we have is trunk curvature: the shoulder-to-hip
// midline should stay relatively straight during a brace. When the
// abdomen "domes" outward the midline curves outward at the umbilicus.
// We approximate that by:
//
//   1. Picking the midpoint between L/R shoulders (PMS) and the
//      midpoint between L/R hips (PMH).
//   2. Estimating the umbilicus midpoint as 0.55 along the PMS→PMH
//      vector (closer to the hips per anthropometric norms).
//   3. Measuring the perpendicular displacement of the actual estimated
//      umbilicus position (using the average of the two hip-to-shoulder
//      bisector landmarks) from that straight line.
//
// MediaPipe Pose doesn't give us a "navel" landmark, so we approximate
// the actual anterior trunk position by triangulating from the visible
// torso landmarks. The signal is noisy; we threshold on a sustained
// (≥ 4 frames) elevated curvature to fire — false-positives would erode
// athlete trust quickly.

import type { Landmarks33 } from "./pose-engine";

const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;
const LEFT_KNEE = 25;
const RIGHT_KNEE = 26;

export interface DomingDetection {
  detected: boolean;
  curvatureNorm: number; // 0..~0.1 typical; > 0.04 is suspicious
  framesSustained: number;
  // 0..1 confidence based on landmark visibility.
  confidence: number;
}

export interface DomingDetectorOptions {
  curvatureThreshold?: number; // default 0.035 (image-normalised)
  framesRequired?: number; // default 4 sustained frames
}

interface XY {
  x: number;
  y: number;
}

function midpoint(a: XY, b: XY): XY {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

// Perpendicular distance from point P to the line through A and B,
// normalised by the length of AB so the result is shape-invariant
// (taller torso doesn't appear to dome more than a shorter one).
function perpendicularDistance(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return 0;
  // Cross-product magnitude / line length gives perp distance.
  const cross = Math.abs(dx * (a.y - p.y) - dy * (a.x - p.x));
  return cross / (len * len);
}

export class DomingDetector {
  private framesAboveThreshold = 0;
  private opts: Required<DomingDetectorOptions>;

  constructor(opts: DomingDetectorOptions = {}) {
    this.opts = {
      curvatureThreshold: opts.curvatureThreshold ?? 0.035,
      framesRequired: opts.framesRequired ?? 4,
    };
  }

  ingest(landmarks: Landmarks33): DomingDetection {
    const ls = landmarks[LEFT_SHOULDER];
    const rs = landmarks[RIGHT_SHOULDER];
    const lh = landmarks[LEFT_HIP];
    const rh = landmarks[RIGHT_HIP];
    if (!ls || !rs || !lh || !rh) {
      this.framesAboveThreshold = 0;
      return { detected: false, curvatureNorm: 0, framesSustained: 0, confidence: 0 };
    }
    const visibility = Math.min(
      ls.visibility ?? 1,
      rs.visibility ?? 1,
      lh.visibility ?? 1,
      rh.visibility ?? 1,
    );
    if (visibility < 0.5) {
      this.framesAboveThreshold = 0;
      return { detected: false, curvatureNorm: 0, framesSustained: 0, confidence: visibility };
    }
    const lk = landmarks[LEFT_KNEE];
    const rk = landmarks[RIGHT_KNEE];
    if (!lk || !rk) {
      this.framesAboveThreshold = 0;
      return { detected: false, curvatureNorm: 0, framesSustained: 0, confidence: visibility };
    }
    const shoulderMid = midpoint(ls, rs);
    const hipMid = midpoint(lh, rh);
    const kneeMid = midpoint(lk, rk);
    // The midline of a well-braced trunk runs roughly straight from the
    // shoulders through the hips to the knees. Anterior pelvic tilt and
    // lumbar extension — the postural pattern that accompanies
    // intra-abdominal pressure leak / linea-alba doming during postpartum
    // loaded core work — pushes the hip midpoint anteriorly off that
    // shoulder→knee line. We measure the perpendicular distance of the
    // hip midpoint from that line as a 2D-pose-friendly proxy. Unlike
    // (shoulderMid + hipMid) / 2 which lies on the line by construction,
    // hipMid is a real third point and produces a non-zero signal when
    // the pelvis tilts anteriorly relative to the trunk-leg midline.
    const curvature = perpendicularDistance(hipMid, shoulderMid, kneeMid);
    if (curvature > this.opts.curvatureThreshold) {
      this.framesAboveThreshold += 1;
    } else {
      this.framesAboveThreshold = Math.max(0, this.framesAboveThreshold - 1);
    }
    return {
      detected: this.framesAboveThreshold >= this.opts.framesRequired,
      curvatureNorm: curvature,
      framesSustained: this.framesAboveThreshold,
      confidence: visibility,
    };
  }

  reset(): void {
    this.framesAboveThreshold = 0;
  }
}
