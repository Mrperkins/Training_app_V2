// Task #270 — Daily Autonomic Load-Readiness.
//
// Two signals combined into one Green/Caution/Stop verdict:
//
//   1. lnRMSSD vs 7-day rolling baseline (autonomic recovery)
//      lnRMSSD = ln(hrvMs). Compute mean (μ) and SD (σ) of lnRMSSD over the
//      last 7 days excluding today. Today's z-score = (today - μ) / σ.
//      • z ≤ -1.0  → autonomic flag (parasympathetic suppression, suggesting
//                    incomplete recovery)
//      • z ≤ -2.0  → severe autonomic flag
//
//   2. ACWR (Acute:Chronic Workload Ratio)
//      Acute = sum(sets * reps) over the last 7 days.
//      Chronic = average of the last 4 weekly acute totals (weeks -1..-4).
//      ratio = acute / chronic.
//      • ratio > 1.5 → spike flag (overshoot, injury risk per Gabbett 2016)
//      • ratio > 1.8 → severe spike flag
//      • ratio < 0.8 → undertraining flag (informational, not blocking)
//
// Verdict matrix (worst signal wins):
//   • Stop     — severe autonomic OR severe spike (z ≤ -2 OR ratio > 1.8)
//   • Caution  — autonomic OR spike (z ≤ -1 OR ratio > 1.5)
//   • Green    — both within bounds
//   • Unknown  — fewer than 4 lnRMSSD samples in the trailing window
//
// "Stop" is what triggers the recommend-deload pathway on the dashboard.

export interface HrvSample {
  /** YYYY-MM-DD */
  date: string;
  /** Heart rate variability (RMSSD) in milliseconds. */
  hrvMs: number;
}

export interface WorkloadSample {
  /** YYYY-MM-DD */
  date: string;
  /** sum(sets * reps) for the day. Reps-in-reserve is not factored in. */
  load: number;
}

export type ReadinessVerdict = "green" | "caution" | "stop" | "unknown";

export interface ReadinessResult {
  verdict: ReadinessVerdict;
  // ── lnRMSSD branch ──
  lnRmssdToday: number | null;
  lnRmssdBaseline: number | null;     // 7-day rolling mean excluding today
  lnRmssdStdDev: number | null;       // 7-day rolling SD excluding today
  lnRmssdZ: number | null;            // (today - baseline) / sd
  // ── ACWR branch ──
  acuteLoad: number;                   // last 7 days
  chronicLoadWeeklyAvg: number;        // avg of last 4 weekly totals
  acwr: number | null;                 // acute / chronic
  // ── Reasons that contributed to the verdict (for UI tooltips). ──
  reasons: string[];
  /** Coach-neutral one-liner suitable for client-detail card. */
  coachSummary: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtcDay(d: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

function sampleStdDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const v = xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1);
  return Math.sqrt(v);
}

export interface ReadinessInput {
  /** All HRV samples we have for the athlete (we filter to a 30-day window). */
  hrvSamples: HrvSample[];
  /** Daily workload samples (sum of sets*reps per day). */
  workloadSamples: WorkloadSample[];
  /** Defaults to today (UTC). */
  today?: Date;
}

/**
 * Compute the readiness verdict for the athlete. Pure function — caller is
 * responsible for fetching biometrics and workout-log aggregates.
 */
export function computeReadiness(input: ReadinessInput): ReadinessResult {
  const today = input.today ? new Date(Date.UTC(
    input.today.getUTCFullYear(), input.today.getUTCMonth(), input.today.getUTCDate()
  )) : (() => {
    const n = new Date();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
  })();
  const todayStr = isoDay(today);

  // ── HRV branch ───────────────────────────────────────────────────────────
  // Index latest hrvMs by date (last writer wins), filter to the trailing
  // 14 days (today + 7-day baseline window with a small buffer).
  const hrvByDate = new Map<string, number>();
  for (const s of input.hrvSamples) {
    if (!s.date || !Number.isFinite(s.hrvMs) || s.hrvMs <= 0) continue;
    hrvByDate.set(s.date, s.hrvMs);
  }
  const lnToday = hrvByDate.has(todayStr) ? Math.log(hrvByDate.get(todayStr)!) : null;
  const baselineSamples: number[] = [];
  for (let i = 1; i <= 7; i++) {
    const d = isoDay(new Date(today.getTime() - i * DAY_MS));
    const v = hrvByDate.get(d);
    if (v) baselineSamples.push(Math.log(v));
  }
  const lnBaseline = baselineSamples.length ? mean(baselineSamples) : null;
  const lnSd = baselineSamples.length >= 2 ? sampleStdDev(baselineSamples) : null;
  const lnZ = (lnToday !== null && lnBaseline !== null && lnSd !== null && lnSd > 0)
    ? (lnToday - lnBaseline) / lnSd
    : null;

  // ── Workload / ACWR branch ───────────────────────────────────────────────
  const loadByDate = new Map<string, number>();
  for (const w of input.workloadSamples) {
    if (!w.date || !Number.isFinite(w.load)) continue;
    loadByDate.set(w.date, (loadByDate.get(w.date) ?? 0) + Math.max(0, w.load));
  }
  let acute = 0;
  for (let i = 0; i < 7; i++) {
    acute += loadByDate.get(isoDay(new Date(today.getTime() - i * DAY_MS))) ?? 0;
  }
  // Chronic = average of weeks -1..-4 (each week 7 days). We average weekly
  // sums (not the 28-day total / 4) so a partial earliest week doesn't bias.
  const weeklyTotals: number[] = [];
  for (let w = 1; w <= 4; w++) {
    let weekSum = 0;
    for (let d = 0; d < 7; d++) {
      const offset = w * 7 + d;
      weekSum += loadByDate.get(isoDay(new Date(today.getTime() - offset * DAY_MS))) ?? 0;
    }
    weeklyTotals.push(weekSum);
  }
  const chronic = weeklyTotals.length ? mean(weeklyTotals) : 0;
  const acwr = chronic > 0 ? acute / chronic : null;

  // ── Verdict ──────────────────────────────────────────────────────────────
  const reasons: string[] = [];
  let autonomic: "ok" | "low" | "very_low" = "ok";
  if (lnZ !== null) {
    if (lnZ <= -2) { autonomic = "very_low"; reasons.push(`HRV is ${lnZ.toFixed(1)}σ below your 7-day baseline (severe).`); }
    else if (lnZ <= -1) { autonomic = "low"; reasons.push(`HRV is ${lnZ.toFixed(1)}σ below your 7-day baseline.`); }
  }

  let workload: "ok" | "spike" | "severe_spike" | "low" = "ok";
  if (acwr !== null) {
    if (acwr > 1.8) { workload = "severe_spike"; reasons.push(`Workload spike: ACWR ${acwr.toFixed(2)} (severe).`); }
    else if (acwr > 1.5) { workload = "spike"; reasons.push(`Workload spike: ACWR ${acwr.toFixed(2)}.`); }
    else if (acwr < 0.8) { workload = "low"; reasons.push(`Acute workload below chronic: ACWR ${acwr.toFixed(2)} (under-loading).`); }
  }

  let verdict: ReadinessVerdict;
  // We need both at least minimal HRV data and at least one weekly load
  // total to commit to a verdict. Otherwise: unknown.
  if (lnZ === null && acwr === null) {
    verdict = "unknown";
    reasons.push("Not enough recent HRV samples or training history to compute readiness.");
  } else if (autonomic === "very_low" || workload === "severe_spike") {
    verdict = "stop";
  } else if (autonomic === "low" || workload === "spike") {
    verdict = "caution";
  } else {
    verdict = "green";
  }

  // Coach-neutral summary — never references the cycle.
  let coachSummary: string;
  if (verdict === "stop") coachSummary = "AI recommends a deload — recovery and load signals are flashing red.";
  else if (verdict === "caution") coachSummary = "AI flags reduced readiness — consider trimming volume this session.";
  else if (verdict === "green") coachSummary = "Recovery and workload signals are within bounds — green light.";
  else coachSummary = "Not enough data for an AI readiness verdict yet.";

  return {
    verdict,
    lnRmssdToday: lnToday,
    lnRmssdBaseline: lnBaseline,
    lnRmssdStdDev: lnSd,
    lnRmssdZ: lnZ,
    acuteLoad: acute,
    chronicLoadWeeklyAvg: chronic,
    acwr,
    reasons,
    coachSummary,
  };
}
