// Task #270 — Daily Autonomic Load-Readiness.
//
// Two signals combined into one Green/Caution/Stop verdict.
//
//   1. HRV: 7-day rolling average of lnRMSSD against the athlete's own
//      baseline, judged with the Smallest Worthwhile Change (Plews et al.
//      2012/2013; Buchheit 2014). Baseline = mean and SD of daily lnRMSSD over
//      days 1-28 before today (needs >= 10 readings). SWC band = mean +/- 0.5 SD.
//      • 7-day average inside the band  → normal day-to-day noise, no flag
//      • below mean - 0.5 SD            → "low"      (caution)
//      • below mean - 1.0 SD            → "very_low" (stop / deload)
//      Single-day dips no longer trigger a deload once a baseline exists.
//      While the baseline is still being built (< 10 readings) we fall back to
//      today's z-score against the previous 7 days (z <= -1 low, <= -2 very low).
//
//   2. Workload spikes: uncoupled exponentially weighted moving averages
//      (Williams et al. 2017), answering the coupling critique of the classic
//      rolling acute:chronic ratio (Impellizzeri et al. 2020). Acute EWMA
//      (lambda = 2/(7+1)) runs to today; chronic EWMA (lambda = 2/(28+1)) runs
//      only to 7 days ago, so the acute week isn't inside its own denominator.
//      Needs 14+ days of history. The ratio is kept in the `acwr` field for
//      compatibility.
//      • ratio > 1.5 → spike, > 1.8 → severe spike, < 0.8 → under-loading (info)
//
// Verdict (worst signal wins): stop = very low HRV or severe spike; caution =
// low HRV or spike; green otherwise; unknown when neither signal is available.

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
  /** 7-day rolling mean of lnRMSSD (today and the 6 days before; >= 4 readings). */
  lnRmssd7dAvg: number | null;
  /** Smallest Worthwhile Change band around the 28-day baseline (null until established). */
  swcLower: number | null;
  swcUpper: number | null;
  /** Readings in the 28-day baseline window. */
  baselineDays: number;
  /** How the HRV signal was judged. */
  hrvMethod: "swc_7d" | "provisional_z" | "none";
  /** HRV flag that fed the verdict. */
  autonomic: "ok" | "low" | "very_low";
  // ── Workload branch ──
  acuteLoad: number;                   // last 7 days (sum)
  chronicLoadWeeklyAvg: number;        // chronic EWMA expressed per week
  acwr: number | null;                 // uncoupled EWMA ratio (acute / chronic)
  loadMethod: "ewma_uncoupled";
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
/** Readings needed in the 28-day window before the SWC method is used. */
export const MIN_BASELINE_READINGS = 10;
/** SWC = 0.5 x SD of the baseline (Buchheit 2014). */
export const SWC_FACTOR = 0.5;
/** 7-day average this many SDs below baseline counts as very low. */
export const VERY_LOW_FACTOR = 1.0;
/** Days of training history needed before a load ratio is reported. */
export const MIN_LOAD_HISTORY_DAYS = 14;

/**
 * Uncoupled EWMA of daily load. Days without a session count as zero.
 * Returns null until there are MIN_LOAD_HISTORY_DAYS of history.
 */
export function uncoupledEwma(loadByDate: Map<string, number>, today: Date): { acute: number; chronic: number } | null {
  const todayMs = today.getTime();
  let earliest: number | null = null;
  for (const d of loadByDate.keys()) {
    const t = toUtcDay(d)?.getTime();
    if (t == null || t > todayMs) continue;
    if (earliest === null || t < earliest) earliest = t;
  }
  if (earliest === null) return null;
  const span = Math.round((todayMs - earliest) / DAY_MS);
  if (span < MIN_LOAD_HISTORY_DAYS) return null;
  const la = 2 / (7 + 1);
  const lc = 2 / (28 + 1);
  let acute: number | null = null;
  let chronic: number | null = null;
  for (let off = span; off >= 0; off--) {
    const load = loadByDate.get(isoDay(new Date(todayMs - off * DAY_MS))) ?? 0;
    acute = acute === null ? load : la * load + (1 - la) * acute;
    if (off >= 7) chronic = chronic === null ? load : lc * load + (1 - lc) * chronic;
  }
  return { acute: acute ?? 0, chronic: chronic ?? 0 };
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

  // SWC: 7-day rolling average against a 28-day baseline.
  const lnAt = (offset: number): number | null => {
    const v = hrvByDate.get(isoDay(new Date(today.getTime() - offset * DAY_MS)));
    return v ? Math.log(v) : null;
  };
  const recent: number[] = [];
  for (let i = 0; i < 7; i++) { const v = lnAt(i); if (v !== null) recent.push(v); }
  const longBase: number[] = [];
  for (let i = 1; i <= 28; i++) { const v = lnAt(i); if (v !== null) longBase.push(v); }
  const lnRmssd7dAvg = recent.length >= 4 ? mean(recent) : null;
  const longMean = longBase.length ? mean(longBase) : null;
  const longSd = longBase.length >= 2 ? sampleStdDev(longBase) : null;
  const established = longBase.length >= MIN_BASELINE_READINGS && longSd !== null && longSd > 0;
  const swcLower = established ? longMean! - SWC_FACTOR * longSd! : null;
  const swcUpper = established ? longMean! + SWC_FACTOR * longSd! : null;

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
  const ewma = uncoupledEwma(loadByDate, today);
  const chronic = ewma ? ewma.chronic * 7 : 0;
  const acwr = ewma && ewma.chronic > 0 ? ewma.acute / ewma.chronic : null;

  // ── Verdict ──────────────────────────────────────────────────────────────
  const reasons: string[] = [];
  let autonomic: "ok" | "low" | "very_low" = "ok";
  let hrvMethod: ReadinessResult["hrvMethod"] = "none";
  if (established && lnRmssd7dAvg !== null) {
    hrvMethod = "swc_7d";
    if (lnRmssd7dAvg < longMean! - VERY_LOW_FACTOR * longSd!) {
      autonomic = "very_low";
      reasons.push("Your 7-day HRV average is well below your normal range (sustained, not a one-off).");
    } else if (lnRmssd7dAvg < swcLower!) {
      autonomic = "low";
      reasons.push("Your 7-day HRV average has dropped below your normal range.");
    } else if (lnZ !== null && lnZ <= -2) {
      reasons.push("Today's HRV is low, but your 7-day average is still in your normal range, so it's treated as a one-off.");
    }
  } else if (lnZ !== null) {
    hrvMethod = "provisional_z";
    if (lnZ <= -2) { autonomic = "very_low"; reasons.push(`HRV is ${lnZ.toFixed(1)}σ below your 7-day baseline (severe; baseline still building).`); }
    else if (lnZ <= -1) { autonomic = "low"; reasons.push(`HRV is ${lnZ.toFixed(1)}σ below your 7-day baseline (baseline still building).`); }
  }

  let workload: "ok" | "spike" | "severe_spike" | "low" = "ok";
  if (acwr !== null) {
    if (acwr > 1.8) { workload = "severe_spike"; reasons.push(`This week's training load is ${acwr.toFixed(1)}x your recent average (severe spike).`); }
    else if (acwr > 1.5) { workload = "spike"; reasons.push(`This week's training load is ${acwr.toFixed(1)}x your recent average.`); }
    else if (acwr < 0.8) { workload = "low"; reasons.push(`This week's training load is below your recent average (${acwr.toFixed(2)}x).`); }
  }

  let verdict: ReadinessVerdict;
  // We need both at least minimal HRV data and at least one weekly load
  // total to commit to a verdict. Otherwise: unknown.
  if (hrvMethod === "none" && acwr === null) {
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
    lnRmssd7dAvg,
    swcLower,
    swcUpper,
    baselineDays: longBase.length,
    hrvMethod,
    autonomic,
    acuteLoad: acute,
    chronicLoadWeeklyAvg: chronic,
    acwr,
    loadMethod: "ewma_uncoupled",
    reasons,
    coachSummary,
  };
}
