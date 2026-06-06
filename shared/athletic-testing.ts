// Athletic / field-sport testing — definitions, normative scoring, and derived
// power metrics. Pure + shared so the server scorer and the power-profile UI
// agree. Norm bands are adult athletic-population coaching references (not lab
// percentiles); they're surfaced to give an athlete a rating, not a diagnosis.

export const ATHLETIC_TEST_TYPES = [
  "vertical_jump",
  "broad_jump",
  "rsi",
  "sprint_10m",
  "sprint_40yd",
  "agility_505",
  "agility_ttest",
] as const;
export type AthleticTestType = typeof ATHLETIC_TEST_TYPES[number];

export interface AthleticTestDef {
  type: AthleticTestType;
  label: string;
  unit: string;
  higherIsBetter: boolean;
  blurb: string;
}

export const ATHLETIC_TESTS: Record<AthleticTestType, AthleticTestDef> = {
  vertical_jump: { type: "vertical_jump", label: "Vertical Jump", unit: "cm", higherIsBetter: true, blurb: "Counter-movement jump height — lower-body power." },
  broad_jump:    { type: "broad_jump",    label: "Broad Jump",    unit: "cm", higherIsBetter: true, blurb: "Standing long jump — horizontal power." },
  rsi:           { type: "rsi",           label: "Reactive Strength Index", unit: "m/s", higherIsBetter: true, blurb: "Drop-jump height ÷ ground-contact time — elastic/reactive ability." },
  sprint_10m:    { type: "sprint_10m",    label: "10 m Sprint",   unit: "s", higherIsBetter: false, blurb: "Acceleration over 10 m." },
  sprint_40yd:   { type: "sprint_40yd",   label: "40 yd Dash",    unit: "s", higherIsBetter: false, blurb: "Classic speed test over 40 yards." },
  agility_505:   { type: "agility_505",   label: "5-0-5 Agility", unit: "s", higherIsBetter: false, blurb: "180° change-of-direction speed." },
  agility_ttest: { type: "agility_ttest", label: "T-Test Agility",unit: "s", higherIsBetter: false, blurb: "Multidirectional agility (forward/lateral/back)." },
};

export type Rating = "poor" | "below_average" | "average" | "good" | "excellent" | "elite";
export const RATING_LABELS: Record<Rating, string> = {
  poor: "Poor", below_average: "Below avg", average: "Average", good: "Good", excellent: "Excellent", elite: "Elite",
};
// Approximate percentile midpoints per rating, for a rough trend number.
const RATING_PCT: Record<Rating, number> = {
  poor: 10, below_average: 30, average: 50, good: 70, excellent: 85, elite: 95,
};

// Band thresholds, ordered best → worst. For higher-is-better tests a value
// >= threshold earns that rating; for lower-is-better, value <= threshold.
type Band = { t: number; rating: Rating };
type SexBands = { male: Band[]; female: Band[] };

const BANDS: Record<AthleticTestType, SexBands> = {
  vertical_jump: {
    male:   [{ t: 70, rating: "elite" }, { t: 60, rating: "excellent" }, { t: 50, rating: "good" }, { t: 40, rating: "average" }, { t: 30, rating: "below_average" }],
    female: [{ t: 55, rating: "elite" }, { t: 48, rating: "excellent" }, { t: 40, rating: "good" }, { t: 32, rating: "average" }, { t: 24, rating: "below_average" }],
  },
  broad_jump: {
    male:   [{ t: 300, rating: "elite" }, { t: 270, rating: "excellent" }, { t: 240, rating: "good" }, { t: 210, rating: "average" }, { t: 180, rating: "below_average" }],
    female: [{ t: 250, rating: "elite" }, { t: 220, rating: "excellent" }, { t: 190, rating: "good" }, { t: 160, rating: "average" }, { t: 130, rating: "below_average" }],
  },
  rsi: {
    male:   [{ t: 3.0, rating: "elite" }, { t: 2.5, rating: "excellent" }, { t: 2.0, rating: "good" }, { t: 1.5, rating: "average" }, { t: 1.0, rating: "below_average" }],
    female: [{ t: 2.6, rating: "elite" }, { t: 2.2, rating: "excellent" }, { t: 1.8, rating: "good" }, { t: 1.3, rating: "average" }, { t: 0.9, rating: "below_average" }],
  },
  sprint_10m: {
    male:   [{ t: 1.60, rating: "elite" }, { t: 1.70, rating: "excellent" }, { t: 1.80, rating: "good" }, { t: 1.95, rating: "average" }, { t: 2.10, rating: "below_average" }],
    female: [{ t: 1.75, rating: "elite" }, { t: 1.85, rating: "excellent" }, { t: 1.95, rating: "good" }, { t: 2.10, rating: "average" }, { t: 2.25, rating: "below_average" }],
  },
  sprint_40yd: {
    male:   [{ t: 4.4, rating: "elite" }, { t: 4.6, rating: "excellent" }, { t: 4.8, rating: "good" }, { t: 5.1, rating: "average" }, { t: 5.4, rating: "below_average" }],
    female: [{ t: 5.0, rating: "elite" }, { t: 5.3, rating: "excellent" }, { t: 5.6, rating: "good" }, { t: 6.0, rating: "average" }, { t: 6.4, rating: "below_average" }],
  },
  agility_505: {
    male:   [{ t: 2.20, rating: "elite" }, { t: 2.35, rating: "excellent" }, { t: 2.50, rating: "good" }, { t: 2.70, rating: "average" }, { t: 2.90, rating: "below_average" }],
    female: [{ t: 2.40, rating: "elite" }, { t: 2.55, rating: "excellent" }, { t: 2.70, rating: "good" }, { t: 2.90, rating: "average" }, { t: 3.10, rating: "below_average" }],
  },
  agility_ttest: {
    male:   [{ t: 9.5, rating: "elite" }, { t: 10.0, rating: "excellent" }, { t: 10.5, rating: "good" }, { t: 11.5, rating: "average" }, { t: 12.5, rating: "below_average" }],
    female: [{ t: 10.5, rating: "elite" }, { t: 11.0, rating: "excellent" }, { t: 11.5, rating: "good" }, { t: 12.5, rating: "average" }, { t: 13.5, rating: "below_average" }],
  },
};

export interface TestScore {
  rating: Rating;
  ratingLabel: string;
  percentile: number;
}

/** Score a raw test value against sex-specific norms. */
export function scoreAthleticTest(type: AthleticTestType, sex: string | null | undefined, value: number): TestScore {
  const def = ATHLETIC_TESTS[type];
  const bands = BANDS[type][sex === "male" ? "male" : "female"];
  let rating: Rating = "poor";
  for (const b of bands) {
    const meets = def.higherIsBetter ? value >= b.t : value <= b.t;
    if (meets) { rating = b.rating; break; }
  }
  return { rating, ratingLabel: RATING_LABELS[rating], percentile: RATING_PCT[rating] };
}

/** RSI from a drop jump: jump height (cm) ÷ ground-contact time (ms). → m/s. */
export function computeRsi(jumpHeightCm: number, contactTimeMs: number): number | null {
  if (!(jumpHeightCm > 0) || !(contactTimeMs > 0)) return null;
  return Math.round(((jumpHeightCm / 100) / (contactTimeMs / 1000)) * 100) / 100;
}

/** Sayers peak power (W) from counter-movement jump height + body mass. */
export function sayersPeakPowerW(jumpHeightCm: number, bodyMassKg: number): number | null {
  if (!(jumpHeightCm > 0) || !(bodyMassKg > 0)) return null;
  return Math.round(60.7 * jumpHeightCm + 45.3 * bodyMassKg - 2055);
}

// ── External (GPS / accelerometer) session load ─────────────────────────────
// Team-sport external load — per-session totals from a GPS/IMU unit. Unlike the
// max-test battery these aren't norm-scored; they're tracked for acute:chronic
// workload monitoring (the same ACWR logic the readiness engine uses for
// internal strength load).
export const EXTERNAL_LOAD_METRICS = [
  { key: "totalDistanceM", label: "Total Distance", unit: "m" },
  { key: "highSpeedDistanceM", label: "High-Speed Distance", unit: "m" },
  { key: "sprintCount", label: "Sprints", unit: "" },
  { key: "topSpeedKmh", label: "Top Speed", unit: "km/h" },
  { key: "playerLoad", label: "Player Load", unit: "AU" },
] as const;
export type ExternalLoadMetricKey = typeof EXTERNAL_LOAD_METRICS[number]["key"];

/** Acute:chronic workload ratio for an external-load metric. Acute = last 7d
 * total; chronic = mean of the prior 4 weekly totals. Mirrors the internal-load
 * ACWR so the same "sweet spot" 0.8–1.3 / spike >1.5 reading applies. */
export function externalLoadAcwr(weeklyTotals: number[]): number | null {
  // weeklyTotals: index 0 = most recent 7d, 1..4 = prior weeks.
  if (weeklyTotals.length < 2) return null;
  const acute = weeklyTotals[0];
  const chronicWeeks = weeklyTotals.slice(1, 5);
  if (chronicWeeks.length === 0) return null;
  const chronic = chronicWeeks.reduce((a, b) => a + b, 0) / chronicWeeks.length;
  if (chronic <= 0) return null;
  return Math.round((acute / chronic) * 100) / 100;
}
