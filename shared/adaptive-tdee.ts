/**
 * Adaptive energy expenditure from the weight trend.
 *
 * Daily scale weight swings with water, glycogen, sodium and gut contents,
 * so single weigh-ins say little about tissue change. We smooth weigh-ins
 * with an exponentially weighted moving average (the "trend weight"), fit
 * the rate of change by least squares over the recent window (which averages
 * out water noise), and back out expenditure from energy balance:
 *
 *   TDEE = average logged intake - (trend slope in lb/day x 3500 kcal/lb)
 *
 * This is the same principle adaptive nutrition apps use (expenditure
 * inferred from intake and the weight trend rather than a static formula).
 * It only reports a number when there is enough data to trust it;
 * otherwise callers keep the formula estimate.
 */

export interface WeighIn { date: string; weightLb: number }
export interface IntakeDay { date: string; kcal: number }

/** EMA smoothing factor per day (0.1 ≈ a 10-20 day memory). */
export const TREND_ALPHA = 0.1;
export const KCAL_PER_LB = 3500;
export const MIN_WINDOW_DAYS = 14;
export const MAX_WINDOW_DAYS = 28;
export const MIN_WEIGH_INS = 8;
export const MIN_INTAKE_COVERAGE = 0.8;

const DAY = 86_400_000;
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Daily trend weight from the first weigh-in to `today`. Missing days carry
 * the trend forward unchanged. Returns a map of date → trend weight.
 */
export function trendWeights(weighIns: WeighIn[], today: string, alpha = TREND_ALPHA): Map<string, number> {
  const byDay = new Map<string, number>();
  for (const w of weighIns) {
    if (!w.date || !Number.isFinite(w.weightLb) || w.weightLb <= 0) continue;
    byDay.set(w.date, w.weightLb); // last reading of the day wins
  }
  const out = new Map<string, number>();
  const days = [...byDay.keys()].filter((d) => d <= today).sort();
  if (!days.length) return out;
  let trend: number | null = null;
  for (let t = dayMs(days[0]); t <= dayMs(today); t += DAY) {
    const d = iso(t);
    const w = byDay.get(d);
    if (w != null) trend = trend == null ? w : trend + alpha * (w - trend);
    if (trend != null) out.set(d, trend);
  }
  return out;
}

export interface AdaptiveTdeeResult {
  tdee: number;
  trendWeightLb: number;
  /** Trend change per week in lb (negative = losing). */
  weeklyTrendLb: number;
  avgIntakeKcal: number;
  windowDays: number;
  weighIns: number;
}

export type AdaptiveTdeeOutcome =
  | { ok: true; result: AdaptiveTdeeResult }
  | { ok: false; reason: string };

export function adaptiveTdee(input: { weighIns: WeighIn[]; intake: IntakeDay[]; today: string }): AdaptiveTdeeOutcome {
  const trend = trendWeights(input.weighIns, input.today);
  const trendDays = [...trend.keys()].sort();
  if (!trendDays.length) return { ok: false, reason: "No weigh-ins yet." };
  const span = Math.round((dayMs(input.today) - dayMs(trendDays[0])) / DAY) + 1;
  if (span < MIN_WINDOW_DAYS) return { ok: false, reason: `Needs ${MIN_WINDOW_DAYS} days of weigh-ins and food logs (have ${span}).` };
  const windowDays = Math.min(MAX_WINDOW_DAYS, span);
  const start = dayMs(input.today) - (windowDays - 1) * DAY;
  const inWindow = (d: string) => dayMs(d) >= start && d <= input.today;

  const weighIns = new Set(input.weighIns.filter((w) => w.weightLb > 0 && inWindow(w.date)).map((w) => w.date)).size;
  if (weighIns < MIN_WEIGH_INS) return { ok: false, reason: `Needs at least ${MIN_WEIGH_INS} weigh-ins in the last ${windowDays} days (have ${weighIns}).` };

  const intakeByDay = new Map<string, number>();
  for (const i of input.intake) if (inWindow(i.date) && i.kcal > 0) intakeByDay.set(i.date, (intakeByDay.get(i.date) ?? 0) + i.kcal);
  const coverage = intakeByDay.size / windowDays;
  if (coverage < MIN_INTAKE_COVERAGE) {
    return { ok: false, reason: `Needs food logged on at least ${Math.round(MIN_INTAKE_COVERAGE * 100)}% of days (have ${Math.round(coverage * 100)}%).` };
  }
  const avgIntake = [...intakeByDay.values()].reduce((a, b) => a + b, 0) / intakeByDay.size;

  // Rate of change: least-squares slope through the raw weigh-ins in the
  // window (lb/day). Regression over 2-4 weeks averages out water noise
  // without the start-up lag an EMA has; the EMA is the displayed trend.
  const pts: Array<[number, number]> = [];
  const rawByDay = new Map<string, number>();
  for (const w of input.weighIns) if (w.weightLb > 0 && inWindow(w.date)) rawByDay.set(w.date, w.weightLb);
  for (const [d, v] of rawByDay) pts.push([(dayMs(d) - start) / DAY, v]);
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p[0], 0) / n;
  const my = pts.reduce((a, p) => a + p[1], 0) / n;
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  const slope = sxx > 0 ? pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx : 0;

  const tdee = Math.round(avgIntake - slope * KCAL_PER_LB);
  if (tdee < 1200 || tdee > 6000) return { ok: false, reason: "The estimate came out implausible; check food logs are complete." };
  return {
    ok: true,
    result: {
      tdee,
      trendWeightLb: Math.round(trend.get(input.today)! * 10) / 10,
      weeklyTrendLb: Math.round(slope * 7 * 100) / 100,
      avgIntakeKcal: Math.round(avgIntake),
      windowDays,
      weighIns,
    },
  };
}
