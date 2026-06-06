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
  "agility_proagility",
  "agility_illinois",
  "wingate_peak",
  "wingate_mean",
  "wingate_fatigue",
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
  agility_proagility: { type: "agility_proagility", label: "5-10-5 Pro Agility", unit: "s", higherIsBetter: false, blurb: "Short-shuttle lateral agility (the NFL combine 20-yard shuttle)." },
  agility_illinois:   { type: "agility_illinois",   label: "Illinois Agility",   unit: "s", higherIsBetter: false, blurb: "Longer agility course with weaving — speed + change of direction." },
  wingate_peak:    { type: "wingate_peak",    label: "Wingate Peak Power", unit: "W/kg", higherIsBetter: true,  blurb: "Highest 5-s anaerobic power output, relative to bodyweight." },
  wingate_mean:    { type: "wingate_mean",    label: "Wingate Mean Power", unit: "W/kg", higherIsBetter: true,  blurb: "Average power across the 30-s all-out test — anaerobic capacity." },
  wingate_fatigue: { type: "wingate_fatigue", label: "Wingate Fatigue Index", unit: "%", higherIsBetter: false, blurb: "Power drop-off across the test — lower is better (more sustained)." },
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
  agility_proagility: {
    male:   [{ t: 4.2, rating: "elite" }, { t: 4.4, rating: "excellent" }, { t: 4.6, rating: "good" }, { t: 4.9, rating: "average" }, { t: 5.2, rating: "below_average" }],
    female: [{ t: 4.7, rating: "elite" }, { t: 4.9, rating: "excellent" }, { t: 5.1, rating: "good" }, { t: 5.5, rating: "average" }, { t: 5.9, rating: "below_average" }],
  },
  agility_illinois: {
    male:   [{ t: 15.2, rating: "elite" }, { t: 16.1, rating: "excellent" }, { t: 16.9, rating: "good" }, { t: 18.0, rating: "average" }, { t: 19.3, rating: "below_average" }],
    female: [{ t: 17.0, rating: "elite" }, { t: 17.9, rating: "excellent" }, { t: 18.8, rating: "good" }, { t: 20.0, rating: "average" }, { t: 21.5, rating: "below_average" }],
  },
  wingate_peak: {
    male:   [{ t: 11.5, rating: "elite" }, { t: 10.5, rating: "excellent" }, { t: 9.5, rating: "good" }, { t: 8.0, rating: "average" }, { t: 6.5, rating: "below_average" }],
    female: [{ t: 9.5, rating: "elite" }, { t: 8.7, rating: "excellent" }, { t: 7.8, rating: "good" }, { t: 6.5, rating: "average" }, { t: 5.3, rating: "below_average" }],
  },
  wingate_mean: {
    male:   [{ t: 8.5, rating: "elite" }, { t: 7.8, rating: "excellent" }, { t: 7.0, rating: "good" }, { t: 6.0, rating: "average" }, { t: 5.0, rating: "below_average" }],
    female: [{ t: 7.0, rating: "elite" }, { t: 6.4, rating: "excellent" }, { t: 5.7, rating: "good" }, { t: 4.8, rating: "average" }, { t: 4.0, rating: "below_average" }],
  },
  wingate_fatigue: {
    male:   [{ t: 25, rating: "elite" }, { t: 32, rating: "excellent" }, { t: 40, rating: "good" }, { t: 48, rating: "average" }, { t: 55, rating: "below_average" }],
    female: [{ t: 27, rating: "elite" }, { t: 34, rating: "excellent" }, { t: 42, rating: "good" }, { t: 50, rating: "average" }, { t: 57, rating: "below_average" }],
  },
};

export interface TestScore {
  rating: Rating;
  ratingLabel: string;
  percentile: number;
}

// ── Age grading ─────────────────────────────────────────────────────────────
// Power/speed/agility peak in the early-mid 20s and decline with age. We grade
// the norm thresholds by an age factor (fraction of peak retained) so a 50-year-
// old isn't measured against a 22-year-old's bar. Reference decline curve from
// masters-athletics power/sprint literature (coaching approximation).
export function ageGradeFactor(age: number | null | undefined): number {
  if (age == null || !isFinite(age) || age <= 25) return 1.0;
  if (age <= 29) return 0.99;
  if (age <= 34) return 0.97;
  if (age <= 39) return 0.94;
  if (age <= 44) return 0.90;
  if (age <= 49) return 0.86;
  if (age <= 54) return 0.81;
  if (age <= 59) return 0.76;
  return 0.70;
}

export interface AthleteContext {
  sex?: string | null;
  age?: number | null;
}

/** Score a raw test value against sex- AND age-graded norms. */
export function scoreAthleticTestGraded(type: AthleticTestType, ctx: AthleteContext, value: number): TestScore {
  const def = ATHLETIC_TESTS[type];
  const bands = BANDS[type][ctx.sex === "male" ? "male" : "female"];
  const f = ageGradeFactor(ctx.age);
  let rating: Rating = "poor";
  for (const b of bands) {
    // Age-adjust the bar: higher-is-better tests get an easier (lower) threshold
    // when older; lower-is-better tests (sprints/agility/fatigue) allow a higher
    // (slower) threshold.
    const t = def.higherIsBetter ? b.t * f : b.t / f;
    const meets = def.higherIsBetter ? value >= t : value <= t;
    if (meets) { rating = b.rating; break; }
  }
  return { rating, ratingLabel: RATING_LABELS[rating], percentile: RATING_PCT[rating] };
}

/** Score a raw test value against sex-specific norms (no age grading). */
export function scoreAthleticTest(type: AthleticTestType, sex: string | null | undefined, value: number): TestScore {
  return scoreAthleticTestGraded(type, { sex }, value);
}

// ── Sport reference profiles ─────────────────────────────────────────────────
// Which athletic qualities matter most for a given sport. Used to (a) recommend
// which tests to prioritise and (b) weight a sport-specific composite score, so
// the same battery reads differently for a sprinter vs a soccer player. This is
// the "by sport" layer — an emphasis model, not fabricated per-sport percentiles.
export const SPORT_KEYS = [
  "general", "sprint_track", "soccer", "basketball", "american_football",
  "rugby", "tennis", "hockey", "combat", "court_volley",
] as const;
export type SportKey = typeof SPORT_KEYS[number];

export interface SportProfile {
  key: SportKey;
  label: string;
  /** Tests most predictive of performance in this sport (weighted highest). */
  primary: AthleticTestType[];
  /** Supporting qualities. */
  secondary: AthleticTestType[];
  emphasis: string;
}

export const SPORT_PROFILES: Record<SportKey, SportProfile> = {
  general:           { key: "general",           label: "General Athlete",   primary: ["vertical_jump", "sprint_40yd"], secondary: ["broad_jump", "agility_ttest"], emphasis: "Balanced power, speed, and agility." },
  sprint_track:      { key: "sprint_track",      label: "Sprint / Track",    primary: ["sprint_10m", "sprint_40yd", "rsi"], secondary: ["vertical_jump", "broad_jump"], emphasis: "Acceleration, top speed, and reactive strength." },
  soccer:            { key: "soccer",            label: "Soccer",            primary: ["sprint_10m", "agility_505", "wingate_mean"], secondary: ["vertical_jump", "rsi"], emphasis: "Repeated sprints, change of direction, anaerobic capacity." },
  basketball:        { key: "basketball",        label: "Basketball",        primary: ["vertical_jump", "agility_proagility", "rsi"], secondary: ["sprint_10m", "broad_jump"], emphasis: "Vertical pop, reactive strength, and lateral quickness." },
  american_football: { key: "american_football", label: "American Football", primary: ["sprint_40yd", "agility_proagility", "broad_jump"], secondary: ["vertical_jump", "wingate_peak"], emphasis: "Short-area explosiveness, speed, and change of direction." },
  rugby:             { key: "rugby",             label: "Rugby",             primary: ["sprint_40yd", "wingate_peak", "broad_jump"], secondary: ["agility_505", "vertical_jump"], emphasis: "Power, collision speed, and repeated-effort capacity." },
  tennis:            { key: "tennis",            label: "Tennis",            primary: ["agility_505", "agility_proagility", "sprint_10m"], secondary: ["rsi", "wingate_mean"], emphasis: "Multidirectional agility and repeated short efforts." },
  hockey:            { key: "hockey",            label: "Hockey",            primary: ["wingate_peak", "wingate_mean", "sprint_10m"], secondary: ["broad_jump", "agility_505"], emphasis: "Anaerobic power and acceleration." },
  combat:            { key: "combat",            label: "Combat Sports",     primary: ["wingate_peak", "wingate_fatigue", "rsi"], secondary: ["broad_jump", "agility_ttest"], emphasis: "Explosive power with high anaerobic fatigue resistance." },
  court_volley:      { key: "court_volley",      label: "Volleyball",        primary: ["vertical_jump", "rsi", "agility_proagility"], secondary: ["broad_jump", "sprint_10m"], emphasis: "Maximal and reactive jump ability with court quickness." },
};

export function sportProfile(sport: SportKey | string | null | undefined): SportProfile {
  return (sport && (sport in SPORT_PROFILES)) ? SPORT_PROFILES[sport as SportKey] : SPORT_PROFILES.general;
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
