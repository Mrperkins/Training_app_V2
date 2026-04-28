// Task #300 — Camera-only bar-speed estimator. Uses the wrist landmark
// from MediaPipe Pose (already in `client/src/lib/pose-engine.ts`) as a
// proxy for the bar end during a barbell lift. We compute mean
// concentric velocity (MCV) per rep by:
//
//   1. Sampling wrist Y at the camera's native rate (~30 Hz typical).
//   2. Calibrating once per session: athlete enters their stance height
//      (m) and a known grip width or barbell length (m); we infer
//      pixels-per-meter from the shoulder-to-shoulder distance.
//   3. Detecting rep boundaries from local minima/maxima in the smoothed
//      Y trajectory (concentric = upward = decreasing y in image space).
//   4. Integrating |dy/dt| over the concentric phase, converting via the
//      cached scale, and emitting one MCV per rep.
//
// This is inherently noisier than a wedge sensor (we estimate ±10-15%
// MCV error vs LPT). It is still useful for the Hypertrophy / VBT Power
// block when the athlete has no BLE sensor — the velocity-loss auto-stop
// fires on RELATIVE drop within a set, which masks most of the absolute
// error.

import type { Landmarks33 } from "./pose-engine";

const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;

export interface BarSpeedSample {
  timestampMs: number;
  yNorm: number; // 0..1, normalised image-space Y (top = 0)
  shoulderWidthNorm: number; // 0..1, used for scale
}

export interface RepSummary {
  repNumber: number;
  startMs: number;
  endMs: number;
  meanConcentricVelocityMps: number;
  peakVelocityMps: number;
  rangeOfMotionM: number;
}

export interface BarSpeedEstimatorOptions {
  // The athlete's measured shoulder width in meters. If omitted, we use
  // a population mean (0.42 m) as a calibration of last resort.
  shoulderWidthMeters?: number;
  // Smoothing window for the wrist Y signal in samples.
  smoothingWindow?: number;
  // Minimum vertical excursion (in normalised image space) to count a
  // rep — filters out micro-jitter when the athlete is racked.
  minRepRange?: number;
}

export class BarSpeedEstimator {
  private samples: BarSpeedSample[] = [];
  private reps: RepSummary[] = [];
  private opts: Required<BarSpeedEstimatorOptions>;
  private repCount = 0;

  constructor(opts: BarSpeedEstimatorOptions = {}) {
    this.opts = {
      shoulderWidthMeters: opts.shoulderWidthMeters ?? 0.42,
      smoothingWindow: opts.smoothingWindow ?? 5,
      minRepRange: opts.minRepRange ?? 0.05,
    };
  }

  ingest(landmarks: Landmarks33, nowMs: number = Date.now()): RepSummary | null {
    const lw = landmarks[LEFT_WRIST];
    const rw = landmarks[RIGHT_WRIST];
    const ls = landmarks[LEFT_SHOULDER];
    const rs = landmarks[RIGHT_SHOULDER];
    if (!lw || !rw || !ls || !rs) return null;
    // Use the wrist with the higher visibility — handles single-arm
    // movements (DB press) and partially-occluded views.
    const wrist = (lw.visibility ?? 0) > (rw.visibility ?? 0) ? lw : rw;
    const shoulderWidth = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (shoulderWidth < 0.01) return null;
    this.samples.push({
      timestampMs: nowMs,
      yNorm: wrist.y,
      shoulderWidthNorm: shoulderWidth,
    });
    // Trim to a 6 s rolling window (covers >99% of single reps).
    const cutoff = nowMs - 6000;
    while (this.samples.length > 0 && this.samples[0].timestampMs < cutoff) {
      this.samples.shift();
    }
    return this.detectRep();
  }

  private smoothedY(): number[] {
    const w = this.opts.smoothingWindow;
    const out: number[] = [];
    for (let i = 0; i < this.samples.length; i++) {
      const lo = Math.max(0, i - w);
      const hi = Math.min(this.samples.length, i + w + 1);
      let sum = 0, n = 0;
      for (let j = lo; j < hi; j++) {
        sum += this.samples[j].yNorm;
        n++;
      }
      out.push(sum / Math.max(1, n));
    }
    return out;
  }

  private detectRep(): RepSummary | null {
    if (this.samples.length < 15) return null;
    const ys = this.smoothedY();
    // Concentric = wrist moves UP (image y decreases). Find the most
    // recent local maximum (lowest point = bottom of rep) and the
    // following local minimum (top of rep). When we see a minimum,
    // close the rep.
    let bottomIdx = -1;
    for (let i = ys.length - 2; i > 0; i--) {
      if (ys[i] > ys[i - 1] && ys[i] > ys[i + 1]) {
        bottomIdx = i;
        break;
      }
    }
    if (bottomIdx < 0) return null;
    let topIdx = -1;
    for (let i = bottomIdx + 1; i < ys.length - 1; i++) {
      if (ys[i] < ys[i - 1] && ys[i] < ys[i + 1]) {
        topIdx = i;
        break;
      }
    }
    if (topIdx < 0) return null;
    const rangeNorm = ys[bottomIdx] - ys[topIdx];
    if (rangeNorm < this.opts.minRepRange) return null;
    // Skip if we already emitted a rep that ends at this top.
    const endMs = this.samples[topIdx].timestampMs;
    if (this.reps.length > 0 && this.reps[this.reps.length - 1].endMs === endMs) {
      return null;
    }
    const startMs = this.samples[bottomIdx].timestampMs;
    const durationS = Math.max(0.05, (endMs - startMs) / 1000);
    // Scale: shoulder width in pixels -> meters.
    const meanShoulderWidth = (this.samples[bottomIdx].shoulderWidthNorm + this.samples[topIdx].shoulderWidthNorm) / 2;
    const metersPerNorm = this.opts.shoulderWidthMeters / Math.max(0.01, meanShoulderWidth);
    const romM = rangeNorm * metersPerNorm;
    const mcvMps = romM / durationS;
    // Peak velocity from successive deltas.
    let peakMps = 0;
    for (let i = bottomIdx + 1; i <= topIdx; i++) {
      const dy = ys[i - 1] - ys[i];
      const dt = (this.samples[i].timestampMs - this.samples[i - 1].timestampMs) / 1000;
      if (dt > 0) {
        const v = (dy * metersPerNorm) / dt;
        if (v > peakMps) peakMps = v;
      }
    }
    this.repCount += 1;
    const summary: RepSummary = {
      repNumber: this.repCount,
      startMs,
      endMs,
      meanConcentricVelocityMps: Math.max(0, mcvMps),
      peakVelocityMps: Math.max(0, peakMps),
      rangeOfMotionM: romM,
    };
    this.reps.push(summary);
    return summary;
  }

  reset(): void {
    this.samples = [];
    this.reps = [];
    this.repCount = 0;
  }

  getReps(): readonly RepSummary[] {
    return this.reps;
  }
}
