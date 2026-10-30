// Weight-based supplement dosing engine. Implements ISSN position-stand
// guidance for the v1 supplement catalog: creatine (loading/maintenance),
// caffeine (pre-training), beta-alanine (split daily), citrulline malate
// (pre-training), per-meal protein, and omega-3 EPA+DHA. The engine is
// shared so client and server compute identical doses; the server simply
// surfaces the result via /api/supplements while pages render the same
// "X mg/kg → Y mg" calculation strings.

export type SupplementKey =
  | "creatine"
  | "caffeine"
  | "beta_alanine"
  | "citrulline"
  | "protein"
  | "omega_3";
export type DosingPhase = "loading" | "maintenance" | "single";
export interface DosingInput {
  // Canonical supplement type. If null/unknown the engine returns null and
  // the row is treated as a free-form supplement (legacy behaviour).
  supplementKey: SupplementKey | null | undefined;
  // Body weight in kilograms. Required for every weight-based supplement.
  bodyWeightKg: number | null | undefined;
  // Lean body mass in kg, used by per-meal protein dosing when available.
  leanBodyMassKg?: number | null;
  // Whether today is a training day (drives caffeine pre-workout timing
  // suggestion + citrulline). Defaults to false.
  isTrainingDayToday?: boolean;
  // ISO timestamp of the next scheduled training session (or null when
  // none is on the calendar). Used to emit pre-workout timing windows
  // relative to the actual session — e.g. "take at 4:15 pm (45 min before
  // 5:00 pm session)" — instead of generic "30 min pre-training" copy.
  nextWorkoutAt?: string | null;
  // Caller-supplied "now" so the engine is deterministic and SSR-safe.
  // Defaults to Date.now() when omitted.
  nowMs?: number;
  // Number of full days the user has spent in the loading phase so far.
  // 0 means today is day-1 of loading, 7 means loading is complete.
  // Computed by the caller from `loadingStartDate` on the user supplement.
  loadingDaysElapsed?: number | null;
  // Coach-set or user-set override for total daily dose (in grams). When
  // present the engine returns this value as the canonical recommendation
  // but still surfaces the formula and evidence note.
  overrideDailyDoseG?: number | null;
}
export interface DoseTiming {
  // Short label e.g. "Morning", "Pre-training", "Split AM/PM"
  label: string;
  // mg or g for this single dose.
  amount: string;
  // Free-form context: "30–45 min before training"
  note?: string;
}
export interface DosingResult {
  supplementKey: SupplementKey;
  displayName: string;
  // Canonical recommended daily total in grams.
  dailyDoseG: number;
  // Phase descriptor for creatine + beta-alanine. "single" for one-shot doses.
  phase: DosingPhase;
  // For creatine: total loading length (days). 0 when not loading.
  loadingDaysTotal: number;
  // For creatine: how many loading days are still ahead (≥0). 0 when finished.
  loadingDaysRemaining: number;
  // The formula used, for transparency: "0.1 g/kg × 80 kg".
  formula: string;
  // Per-dose breakdown / timing. May be 1..N entries.
  schedule: DoseTiming[];
  // Plain-language ISSN reference for the recommendation card.
  evidenceNote: string;
  // True when the result was clamped to an override value rather than the
  // computed formula. UI surfaces a small "override" badge in this case.
  overridden: boolean;
  // Soft warnings: e.g. low body weight, missing weight, dose ceiling hit.
  warnings: string[];
}

const SUPPLEMENT_LABEL: Record<SupplementKey, string> = {
  creatine: "Creatine Monohydrate",
  caffeine: "Caffeine",
  beta_alanine: "Beta-Alanine",
  citrulline: "Citrulline Malate",
  protein: "Protein (per meal)",
  omega_3: "Omega-3 (EPA+DHA)",
};
export const SUPPLEMENT_CATALOG: { key: SupplementKey; label: string; defaultName: string; defaultSchedule: string; defaultTiming: string; }[] = [
  {
    key: "creatine",
    label: SUPPLEMENT_LABEL.creatine,
    defaultName: "Creatine Monohydrate",
    defaultSchedule: "Daily",
    defaultTiming: "Any time, with food",
  },
  {
    key: "caffeine",
    label: SUPPLEMENT_LABEL.caffeine,
    defaultName: "Caffeine",
    defaultSchedule: "Training days",
    defaultTiming: "30–45 min pre-training",
  },
  {
    key: "beta_alanine",
    label: SUPPLEMENT_LABEL.beta_alanine,
    defaultName: "Beta-Alanine",
    defaultSchedule: "Daily, split doses",
    defaultTiming: "AM + PM with food",
  },
  {
    key: "citrulline",
    label: SUPPLEMENT_LABEL.citrulline,
    defaultName: "Citrulline Malate",
    defaultSchedule: "Training days",
    defaultTiming: "60 min pre-training",
  },
  {
    key: "protein",
    label: SUPPLEMENT_LABEL.protein,
    defaultName: "Whey/Protein per meal",
    defaultSchedule: "Each meal",
    defaultTiming: "Spread across 3–4 meals",
  },
  {
    key: "omega_3",
    label: SUPPLEMENT_LABEL.omega_3,
    defaultName: "Omega-3 (EPA+DHA)",
    defaultSchedule: "Daily",
    defaultTiming: "With largest meal",
  },
];

const round1 = (n: number) => Math.round(n * 10) / 10;
const round0 = (n: number) => Math.round(n);
export function lbToKg(lb: number): number {
  return lb * 0.453592;
}

// Renders a pre-workout timing note that's relative to the next scheduled
// training session, e.g. "Take at 4:15 pm — 45 min before your 5:00 pm
// session". Falls back to a generic note when the session isn't on the
// calendar yet, or when the lead-time window has already elapsed.
//
// `leadMinutesMin`/`leadMinutesMax` define the ingestion window before
// the session (e.g. caffeine 30–45 min, citrulline 60 min). The function
// always uses the *max* lead time as the recommended ingestion moment so
// the dose has had time to absorb by the warm-up.
function preWorkoutTimingNote(
  nextWorkoutAt: string | null | undefined,
  nowMs: number,
  leadMinutesMin: number,
  leadMinutesMax: number,
  fallback: string,
): string {
  if (!nextWorkoutAt) return fallback;
  const sessionMs = Date.parse(nextWorkoutAt);
  if (!isFinite(sessionMs)) return fallback;
  const minutesUntil = Math.round((sessionMs - nowMs) / 60000);
  // Past sessions or "right now" → no useful pre-workout timing to give.
  if (minutesUntil <= 0) return `${fallback} (next session not yet scheduled)`;
  const sessionLabel = formatTime(sessionMs);
  // If the session is more than 24 h out we still surface it but soften
  // the copy so the athlete doesn't dose 8 hours early.
  if (minutesUntil > 24 * 60) {
    return `Next session at ${sessionLabel} — dose ${leadMinutesMin}–${leadMinutesMax} min before warm-up`;
  }
  // Inside today's window: target the maximum lead time so absorption is complete.
  const ingestMs = sessionMs - leadMinutesMax * 60_000;
  const ingestLabel = formatTime(ingestMs);
  if (ingestMs <= nowMs) {
    // Window is closing or already passed; tell them to take it now.
    return `Take now — your ${sessionLabel} session is in ${minutesUntil} min`;
  }
  return `Take at ${ingestLabel} — ${leadMinutesMax} min before your ${sessionLabel} session`;
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  // Locale-free hh:mm a so server + client render identical strings.
  let h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? "pm" : "am";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m.toString().padStart(2, "0")} ${ampm}`;
}

// Builds a deterministic dosing result for a given supplement + athlete
// snapshot. Returns null if the supplement is free-form (no canonical key)
// or if the athlete has no body weight on file (caller surfaces the
// "needs weight" empty state instead of fake numbers).
export function computeDosing(input: DosingInput): DosingResult | null {
  const key = input.supplementKey ?? null;
  if (!key) return null;
  const kg = input.bodyWeightKg;
  if (!kg || !isFinite(kg) || kg <= 0) return null;

  const warnings: string[] = [];
  if (kg < 40) warnings.push("Body weight under 40 kg — confirm dosing with the athlete's clinician.");

  switch (key) {
    case "creatine":
      return creatineDosing(kg, input, warnings);
    case "caffeine":
      return caffeineDosing(kg, input, warnings);
    case "beta_alanine":
      return betaAlanineDosing(kg, input, warnings);
    case "citrulline":
      return citrullineDosing(kg, input, warnings);
    case "protein":
      return proteinDosing(kg, input, warnings);
    case "omega_3":
      return omega3Dosing(kg, input, warnings);
  }
}

// ISSN creatine: 0.3 g/kg/day for 5–7 days loading then 0.03 g/kg/day
// maintenance (≈3–5 g for an 80 kg athlete). The lower-dose, no-loading
// path is also valid; the page surfaces both phases so coaches can choose.
// Loading clamps to 25 g/day to match real-world tolerability.
function creatineDosing(kg: number, input: DosingInput, warnings: string[]): DosingResult {
  const loadingDoseG = Math.min(25, round1(0.3 * kg));
  const maintenanceDoseG = Math.max(3, round1(0.03 * kg));
  const loadingDaysTotal = 7;
  const elapsed = Math.max(0, Math.min(loadingDaysTotal, input.loadingDaysElapsed ?? loadingDaysTotal));
  const remaining = loadingDaysTotal - elapsed;
  const inLoading = remaining > 0;

  const computedDaily = inLoading ? loadingDoseG : maintenanceDoseG;
  const overridden = isOverride(input.overrideDailyDoseG);
  const dailyDoseG = overridden ? Number(input.overrideDailyDoseG) : computedDaily;

  const schedule: DoseTiming[] = inLoading
    ? [
        { label: "Dose 1", amount: `${round1(dailyDoseG / 4)} g`, note: "Morning, with carbs" },
        { label: "Dose 2", amount: `${round1(dailyDoseG / 4)} g`, note: "Pre-training or lunch" },
        { label: "Dose 3", amount: `${round1(dailyDoseG / 4)} g`, note: "Post-training" },
        { label: "Dose 4", amount: `${round1(dailyDoseG / 4)} g`, note: "Evening, with food" },
      ]
    : [
        { label: "Single dose", amount: `${round1(dailyDoseG)} g`, note: "Any consistent time, with food" },
      ];

  return {
    supplementKey: "creatine",
    displayName: SUPPLEMENT_LABEL.creatine,
    dailyDoseG,
    phase: inLoading ? "loading" : "maintenance",
    loadingDaysTotal: inLoading ? loadingDaysTotal : 0,
    loadingDaysRemaining: inLoading ? remaining : 0,
    formula: inLoading
      ? `0.3 g/kg × ${round1(kg)} kg = ${round1(0.3 * kg)} g (loading)`
      : `0.03 g/kg × ${round1(kg)} kg = ${round1(0.03 * kg)} g (maintenance)`,
    schedule,
    evidenceNote:
      "ISSN 2017 position stand: 0.3 g/kg/day for 5–7 days fully saturates muscle stores, then 0.03 g/kg/day (≈3–5 g) maintains them. Loading is optional — daily 5 g reaches the same plateau in ~28 days.",
    overridden,
    warnings,
  };
}

// ISSN caffeine: 3–6 mg/kg, 30–60 min pre-training. We pick 4 mg/kg as a
// well-tolerated middle and clamp to 400 mg total (FDA acute ceiling).
function caffeineDosing(kg: number, input: DosingInput, warnings: string[]): DosingResult {
  const lowMg = round0(3 * kg);
  const highMg = round0(6 * kg);
  const targetMg = Math.min(400, round0(4 * kg));
  if (highMg > 400) warnings.push("Upper-end 6 mg/kg dose exceeds 400 mg/day — keep total ≤ 400 mg.");

  const dailyDoseG = targetMg / 1000;
  const overridden = isOverride(input.overrideDailyDoseG);
  const finalDailyG = overridden ? Number(input.overrideDailyDoseG) : dailyDoseG;
  const finalMg = round0(finalDailyG * 1000);
  const nowMs = input.nowMs ?? Date.now();
  const caffeineNote = preWorkoutTimingNote(
    input.nextWorkoutAt,
    nowMs,
    30,
    45,
    "30–45 min before warm-up",
  );

  return {
    supplementKey: "caffeine",
    displayName: SUPPLEMENT_LABEL.caffeine,
    dailyDoseG: finalDailyG,
    phase: "single",
    loadingDaysTotal: 0,
    loadingDaysRemaining: 0,
    formula: `3–6 mg/kg × ${round1(kg)} kg → ${lowMg}–${highMg} mg (target ${targetMg} mg)`,
    schedule: input.isTrainingDayToday || input.nextWorkoutAt
      ? [
          { label: "Pre-training", amount: `${finalMg} mg`, note: caffeineNote },
        ]
      : [
          { label: "Skip today", amount: "—", note: "Off day — caffeine reserved for training sessions" },
        ],
    evidenceNote:
      "ISSN 2021 caffeine position stand: 3–6 mg/kg ingested 30–60 min pre-exercise improves strength, power, and endurance performance. Avoid late-day doses to protect sleep.",
    overridden,
    warnings,
  };
}

// ISSN beta-alanine: 4–6 g/day total, split into 2 g doses with food to
// minimise paresthesia. Saturates carnosine in ~4 weeks of daily use.
function betaAlanineDosing(kg: number, input: DosingInput, warnings: string[]): DosingResult {
  const computedDailyG = 5; // mid-range of 4–6 g/day
  const overridden = isOverride(input.overrideDailyDoseG);
  const dailyDoseG = overridden ? Number(input.overrideDailyDoseG) : computedDailyG;
  const splitG = round1(dailyDoseG / 2);

  return {
    supplementKey: "beta_alanine",
    displayName: SUPPLEMENT_LABEL.beta_alanine,
    dailyDoseG,
    phase: "loading",
    loadingDaysTotal: 28,
    loadingDaysRemaining: Math.max(0, 28 - (input.loadingDaysElapsed ?? 0)),
    formula: `4–6 g/day total · split as 2 × ${splitG} g doses`,
    schedule: [
      { label: "AM dose", amount: `${splitG} g`, note: "Breakfast, with food" },
      { label: "PM dose", amount: `${splitG} g`, note: "Evening meal, with food" },
    ],
    evidenceNote:
      "ISSN 2015 beta-alanine position stand: 4–6 g/day for 2–4 weeks elevates muscle carnosine, improving high-intensity exercise capacity (60–240 s efforts). Split doses minimise paresthesia.",
    overridden,
    warnings,
  };
}

// ISSN citrulline: 6–8 g citrulline malate (or 3–4 g L-citrulline) 60 min
// pre-training to support nitric oxide and high-rep work capacity.
function citrullineDosing(kg: number, input: DosingInput, warnings: string[]): DosingResult {
  const computedDailyG = 8;
  const overridden = isOverride(input.overrideDailyDoseG);
  const dailyDoseG = overridden ? Number(input.overrideDailyDoseG) : computedDailyG;
  const nowMs = input.nowMs ?? Date.now();
  const citrullineNote = preWorkoutTimingNote(
    input.nextWorkoutAt,
    nowMs,
    45,
    60,
    "60 min before lift",
  );

  return {
    supplementKey: "citrulline",
    displayName: SUPPLEMENT_LABEL.citrulline,
    dailyDoseG,
    phase: "single",
    loadingDaysTotal: 0,
    loadingDaysRemaining: 0,
    formula: "6–8 g citrulline malate · single pre-training dose",
    schedule: input.isTrainingDayToday || input.nextWorkoutAt
      ? [
          { label: "Pre-training", amount: `${round1(dailyDoseG)} g`, note: citrullineNote },
        ]
      : [
          { label: "Skip today", amount: "—", note: "Off day — reserve for training sessions" },
        ],
    evidenceNote:
      "Pérez-Guisado & Jakeman (2010) and follow-ups: 6–8 g citrulline malate ~60 min pre-training increases reps to failure and reduces muscle soreness 24–48 h post-session.",
    overridden,
    warnings,
  };
}

// ISSN protein: 1.6–2.2 g/kg/day total, distributed across 3–5 meals at
// 0.4 g/kg per meal (0.55 g/kg if leucine-rich source). When a fat-free
// mass measurement is on file we drive the calculation off LBM instead
// of total bodyweight (Helms et al. 2014: 2.3–3.1 g/kg LBM is more
// accurate for lean/cutting athletes than scaling off total mass).
function proteinDosing(kg: number, input: DosingInput, warnings: string[]): DosingResult {
  const lbm = input.leanBodyMassKg && input.leanBodyMassKg > 0 ? input.leanBodyMassKg : null;
  const useLbm = lbm != null;
  // 2.7 g/kg LBM is the midpoint of the Helms range; 2.0 g/kg total mass
  // is the midpoint of the ISSN 1.6–2.2 g/kg range.
  const dailyTotalG = useLbm ? round1(2.7 * lbm!) : round1(2.0 * kg);
  // Per-meal target uses 0.4 g/kg total mass (ISSN) or 0.55 g/kg LBM
  // (leucine-aware leaner-athlete model).
  const perMealG = useLbm ? round1(0.55 * lbm!) : round1(0.4 * kg);
  const overridden = isOverride(input.overrideDailyDoseG);
  const dailyDoseG = overridden ? Number(input.overrideDailyDoseG) : dailyTotalG;
  const meals = 4;
  const adjustedPerMeal = round1(dailyDoseG / meals);
  if (useLbm && lbm! < kg * 0.55) {
    warnings.push(
      `Lean body mass on file (${round1(lbm!)} kg) is unusually low vs body weight — re-check the DEXA / BIA inputs.`,
    );
  }

  return {
    supplementKey: "protein",
    displayName: SUPPLEMENT_LABEL.protein,
    dailyDoseG,
    phase: "single",
    loadingDaysTotal: 0,
    loadingDaysRemaining: 0,
    formula: useLbm
      ? `0.55 g/kg LBM × ${round1(lbm!)} kg → ${perMealG} g/meal · 2.7 g/kg LBM/day total (Helms 2014)`
      : `0.4 g/kg per meal × ${round1(kg)} kg → ${perMealG} g/meal · 1.6–2.2 g/kg/day total`,
    schedule: [
      { label: "Meal 1", amount: `${adjustedPerMeal} g`, note: "Breakfast" },
      { label: "Meal 2", amount: `${adjustedPerMeal} g`, note: "Lunch" },
      { label: "Meal 3", amount: `${adjustedPerMeal} g`, note: "Post-training or dinner" },
      { label: "Meal 4", amount: `${adjustedPerMeal} g`, note: "Evening / casein source" },
    ],
    evidenceNote:
      "ISSN 2017 protein position stand: 1.6–2.2 g/kg/day in 3–5 meals of ~0.4 g/kg (0.55 g/kg for leucine-rich) maximises muscle protein synthesis. Spread evenly every 3–5 hours.",
    overridden,
    warnings,
  };
}

// Omega-3: about 1–3 g/day combined EPA+DHA (ISSN position stand on
// long-chain omega-3 PUFAs, JISSN 2025). ~1.4 g/day extra raises the omega-3
// index toward 8%; 2 g is the default, food first.
function omega3Dosing(kg: number, input: DosingInput, warnings: string[]): DosingResult {
  // Omega-3 dose is fixed-range (not weight-scaled) per ISSN 2025 — kg
  // accepted only so the call signature stays uniform across the catalog.
  void kg;
  const computedDailyG = 2;
  const overridden = isOverride(input.overrideDailyDoseG);
  const dailyDoseG = overridden ? Number(input.overrideDailyDoseG) : computedDailyG;

  return {
    supplementKey: "omega_3",
    displayName: SUPPLEMENT_LABEL.omega_3,
    dailyDoseG,
    phase: "single",
    loadingDaysTotal: 0,
    loadingDaysRemaining: 0,
    formula: "1–3 g combined EPA+DHA daily, 2 g default (fixed dose, not weight-scaled)",
    schedule: [
      { label: "Daily dose", amount: `${round1(dailyDoseG)} g`, note: "With largest meal of the day" },
    ],
    evidenceNote:
      "ISSN 2025 omega-3 position stand: EPA+DHA supports cardiovascular health and may modestly reduce muscle soreness. Food first (fatty fish twice a week); check with your doctor if you take blood thinners.",
    overridden,
    warnings,
  };
}

function isOverride(v: number | null | undefined): boolean {
  return typeof v === "number" && isFinite(v) && v > 0;
}

// Compute how many full days have elapsed since `loadingStartDate`
// (YYYY-MM-DD, UTC). Returns 0 when missing/invalid (treated as "starting
// today"). The result is clamped to 0 lower bound — negative values would
// indicate a future-dated start which we ignore.
export function loadingDaysElapsedFromDate(
  loadingStartDate: string | null | undefined,
  todayUtcYmd: string,
): number {
  if (!loadingStartDate) return 0;
  const start = Date.parse(`${loadingStartDate}T00:00:00Z`);
  const today = Date.parse(`${todayUtcYmd}T00:00:00Z`);
  if (!isFinite(start) || !isFinite(today)) return 0;
  const diffDays = Math.floor((today - start) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}
