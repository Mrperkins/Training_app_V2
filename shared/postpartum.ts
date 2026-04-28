// Task #279 — Postpartum helpers (calorie/protein bands, weeks 0-6 core
// block lock state, doming-regression dictionary). Pure functions used by
// both the server engine and the client UI so the math stays consistent.

export const LACTATION_KCAL_BANDS = {
  // 0-6 mo (exclusive breastfeeding) — Academy of Nutrition & Dietetics 2014
  earlyMonths: { start: 0, end: 6, kcal: 500, proteinPerKg: 1.9 },
  // 6-12 mo (mixed feeding / weaning down) — energy demand falls as solids ramp
  laterMonths: { start: 6, end: 12, kcal: 400, proteinPerKg: 1.8 },
  // > 12 mo or not breastfeeding — no add
  none: { kcal: 0, proteinPerKg: 1.6 },
} as const;

// Days per Gregorian month (avg 30.44) — granular enough for monthly band
// rounding without dragging in date-fns.
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const AVG_DAYS_PER_MONTH = 30.4375;

export function weeksPostpartum(startDate: string | null | undefined, today: Date = new Date()): number | null {
  if (!startDate) return null;
  const start = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const days = Math.floor((today.getTime() - start.getTime()) / MS_PER_DAY);
  if (days < 0) return null;
  return Math.floor(days / 7);
}

export function monthsPostpartum(startDate: string | null | undefined, today: Date = new Date()): number | null {
  if (!startDate) return null;
  const start = new Date(`${startDate}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const days = Math.floor((today.getTime() - start.getTime()) / MS_PER_DAY);
  if (days < 0) return null;
  // Floor to whole months so a 5.9-month-PP mom still gets the +500 band.
  return Math.floor(days / AVG_DAYS_PER_MONTH);
}

export interface LactationAdjustment {
  kcalAdd: number;
  proteinPerKg: number;
  proteinFloorG: number;     // max(weightKg * proteinPerKg, baselineProteinG + 20)
  band: "0-6mo" | "6-12mo" | "none";
  note: string;
}

// Derives the kcal add + protein floor for the given month / weight / baseline.
// Spec (task #279):
//   • 0-6 mo BF  → +500 kcal, protein floor max(1.7-1.9 g/kg, baseline + 20 g)
//   • 6-12 mo BF → +400 kcal, protein floor stays elevated
//   • >12 mo OR not BF → 0 add, baseline protein
// We use 1.9 g/kg in early months (mid-band of 1.7-1.9), 1.8 g/kg later. The
// "+20 g over baseline" rule wins whenever the athlete already eats higher
// protein for a different goal (e.g. recomp), preventing a downward step.
export function lactationAdjustment(
  isBreastfeeding: boolean,
  monthsPp: number | null,
  weightKg: number,
  baselineProteinG: number,
): LactationAdjustment {
  if (!isBreastfeeding || monthsPp == null || monthsPp >= 12) {
    // Preserve the athlete's existing baseline protein when it's already
    // higher than 1.6 g/kg (e.g. recomp goal) — without this max, the
    // postpartum branch would silently downgrade their target.
    const fromKg = weightKg * LACTATION_KCAL_BANDS.none.proteinPerKg;
    const proteinFloorG = Math.round(Math.max(fromKg, baselineProteinG));
    return {
      kcalAdd: 0,
      proteinPerKg: LACTATION_KCAL_BANDS.none.proteinPerKg,
      proteinFloorG,
      band: "none",
      note: monthsPp != null && monthsPp >= 12
        ? "More than 12 months postpartum — no lactation calorie add. Standard protein floor applies."
        : "Not breastfeeding — no lactation calorie add.",
    };
  }
  const band = monthsPp < 6 ? LACTATION_KCAL_BANDS.earlyMonths : LACTATION_KCAL_BANDS.laterMonths;
  const fromKg = weightKg * band.proteinPerKg;
  const fromBaseline = baselineProteinG + 20;
  const proteinFloorG = Math.round(Math.max(fromKg, fromBaseline));
  const bandLabel = monthsPp < 6 ? "0-6mo" : "6-12mo";
  const note = `Lactation: +${band.kcal} kcal/day, protein floor ${band.proteinPerKg.toFixed(1)} g/kg (${proteinFloorG} g) — ${monthsPp} mo postpartum.`;
  return { kcalAdd: band.kcal, proteinPerKg: band.proteinPerKg, proteinFloorG, band: bandLabel, note };
}

// ── Weeks 0-6 deep-TrA core block lock ─────────────────────────────────────
// During the first six weeks the spec mandates the program defaults to
// diaphragmatic-breathing + deep TrA work; "standard crunches/planks remain
// locked (they already are by the contraindication list)". This helper just
// surfaces the state to the dashboard / workout pages so we can render the
// clinical explainer and a do-only drill list.

export const DEEP_TRA_DRILLS = [
  "Diaphragmatic (360°) breathing — supine, knees bent, 5 min",
  "Transverse abdominis activation — supine bracing exhale, 3×8",
  "Heel slides — supine, brace + slow alternating, 3×8/leg",
  "Bent-knee march — supine, slow, 3×8/leg",
  "Glute bridge — feet flat, 3×10",
  "Bird dog — quadruped, 3×6/side",
] as const;

export interface CoreBlockLockState {
  weeksPostpartum: number | null;
  locked: boolean;            // true during weeks 0-6
  allowedDrills: string[];
  explainer: string;
}

export function coreBlockLockState(weeksPp: number | null): CoreBlockLockState {
  if (weeksPp == null) {
    return {
      weeksPostpartum: null,
      locked: false,
      allowedDrills: [],
      explainer: "Add your delivery date so we can stage the postpartum core return.",
    };
  }
  // Weeks 0-6 inclusive — the protected window covers days 0 through the
  // end of week 6 (day 48). `weeksPostpartum` floors days/7, so weeksPp
  // values 0,1,2,3,4,5,6 must all return locked=true. Week 7 (day 49+)
  // is the first unlocked week.
  if (weeksPp <= 6) {
    return {
      weeksPostpartum: weeksPp,
      locked: true,
      allowedDrills: [...DEEP_TRA_DRILLS],
      explainer: `Week ${weeksPp} postpartum — the core block is locked to diaphragmatic breathing + deep transverse abdominis activation. Standard crunches, planks, sit-ups, and leg raises are off-limits through the end of week 6. Loaded compounds (squat, deadlift, press, row) stay in the program but every set fires the in-session doming/sinking self-check.`,
    };
  }
  return {
    weeksPostpartum: weeksPp,
    locked: false,
    allowedDrills: [],
    explainer: `Week ${weeksPp} postpartum — beyond the protected 0-6 week window. Loaded core work is permitted; the in-session doming/sinking self-check still fires on every core or loaded compound movement.`,
  };
}

// ── Doming regression dictionary ───────────────────────────────────────────
// Keyword → safer regression. Used by both the workout-page swap dialog and
// the doming-flag route so the recommendation matches what the athlete sees.
// Lowercase substring match; first hit wins. Intentionally conservative —
// when no match, the route returns null and the UI tells the athlete to
// stop the set and log the symptom.

interface RegressionRule {
  match: RegExp;
  regressionName: string;
  rationale: string;
}

const REGRESSION_RULES: RegressionRule[] = [
  { match: /\bplank\b/i,      regressionName: "Wall Plank",                  rationale: "Move to a wall plank — vertical loading reduces intra-abdominal pressure and lets the linea alba reapproximate." },
  { match: /sit[-\s]?up|crunch/i, regressionName: "Heel Slide",              rationale: "Swap to heel slides — same hip-flexion intent without the rectus shortening that drives doming." },
  { match: /russian twist|rotational med ball|wood ?chop/i, regressionName: "Pallof Press", rationale: "Replace rotational loading with a Pallof press — anti-rotation TrA work without the doming-prone curl." },
  { match: /leg raise|hanging knee/i, regressionName: "Dead Bug (Tabletop)", rationale: "Drop to a tabletop dead bug — the lever is shorter so the abdominal wall stays flat." },
  { match: /squat/i,          regressionName: "Box Squat (above parallel)", rationale: "Switch to a box squat above parallel — controls depth and lets you exhale on the ascent to manage IAP." },
  { match: /deadlift|romanian/i, regressionName: "Hip Hinge w/ Dowel",      rationale: "Move to an unloaded hip-hinge drill with a dowel along the spine — re-grooves the pattern at zero load." },
  { match: /overhead press|push press|jerk/i, regressionName: "Half-Kneeling Landmine Press", rationale: "Half-kneeling landmine press cuts the spinal extension component that recruits the rectus and provokes doming." },
  { match: /bench press|push[-\s]?up/i, regressionName: "Incline Push-Up", rationale: "Elevate the hands to an incline push-up — reduces the load on the anterior chain and gives the TrA more time to brace." },
  { match: /\brow\b/i,        regressionName: "Chest-Supported DB Row",    rationale: "Chest-supported row removes the anti-extension demand on the trunk." },
];

export function domingRegressionFor(exerciseName: string): { regressionName: string; rationale: string } | null {
  const name = exerciseName.trim();
  if (!name) return null;
  for (const rule of REGRESSION_RULES) {
    if (rule.match.test(name)) {
      return { regressionName: rule.regressionName, rationale: rule.rationale };
    }
  }
  return null;
}

// True for any exercise where the workout UI should expose the doming
// self-check button. We stay conservative and surface it on every core
// movement plus any loaded compound that drives intra-abdominal pressure.
export function isDomingPromptCandidate(exerciseName: string, muscleGroup: string | null): boolean {
  const n = exerciseName.toLowerCase();
  const mg = (muscleGroup || "").toLowerCase();
  if (mg.includes("core") || mg.includes("abs") || mg.includes("abdom")) return true;
  return /\b(squat|deadlift|press|row|plank|crunch|sit[-\s]?up|leg raise|wood ?chop|russian twist|push[-\s]?up|jerk)\b/.test(n);
}

// Helper: extract the verb-phrase prefix and strip a trailing 's' so the
// allow-list match handles both "Heel Slide" (regression target, singular)
// and "Heel slides — supine, brace + slow alternating, 3×8/leg" (drill
// list entry, plural).
function allowPrefix(s: string): string {
  const head = s.split("—")[0].trim().toLowerCase();
  return head.replace(/s\b/g, ""); // crude but sufficient for our drill names
}

// Allow-list derived from a single source of truth: every DEEP_TRA_DRILLS
// entry plus every regression target that domingRegressionFor can return.
// Without admitting the regression targets here, the same set-log gate
// would refuse to log a set on the regressed exercise the doming flow
// just auto-swapped to (e.g. "Heel Slide", "Pallof Press", "Dead Bug").
const CORE_BLOCK_ALLOW_PREFIXES = [
  ...DEEP_TRA_DRILLS.map(allowPrefix),
  // Common cue / variant naming we want to admit alongside the canonical
  // dashboard list.
  "pelvic tilt",
  // Doming regression targets — auto-swap destinations must always pass
  // the lock so the triage flow is not undermined by enforcement.
  "wall plank",
  "heel slide",
  "pallof press",
  "dead bug",
  "box squat",
  "hip hinge",
  "half-kneeling landmine press",
  "half kneeling landmine press",
  "incline push-up",
  "incline push up",
  "chest-supported db row",
  "chest supported db row",
  "chest-supported dumbbell row",
  "chest supported dumbbell row",
];

// True when an exercise is locked during the weeks 0-6 protected window.
// Spec scope is the *core block* (crunches/planks/sit-ups/leg-raises and
// any explicitly core-tagged movement), NOT loaded compounds. Loaded
// compounds (squat/deadlift/press/row) still receive the in-session
// doming self-check via isDomingPromptCandidate, but they are not locked
// out of the program. Allow-list of approved drills (DEEP_TRA_DRILLS
// prefixes + safe regression targets) overrides the block so the
// dashboard's recommended drills always pass.
export function isCoreLockedExercise(exerciseName: string, muscleGroup: string | null): boolean {
  const n = exerciseName.trim().toLowerCase();
  if (!n) return false;
  if (CORE_BLOCK_ALLOW_PREFIXES.some((a) => a && n.includes(a))) return false;
  const mg = (muscleGroup || "").toLowerCase();
  if (mg.includes("core") || mg.includes("abs") || mg.includes("abdom")) return true;
  return /\b(plank|crunch|sit[-\s]?up|leg raise|wood ?chop|russian twist|hanging knee)\b/.test(n);
}
