/**
 * shared/pathways.ts
 *
 * Pathway registry — single source of truth for PathwayKey, definitions, and pathway → goal mapping.
 */

export type PathwayKey =
  | "fatLoss"
  | "hypertrophy"
  | "recomp"
  | "rehab"
  | "wedding"
  | "intrapartum"
  | "postpartum"
  | "healthspan";
export interface PathwayDefinition {
  key: PathwayKey;
  label: string;
  /** Muted categorical tone; sits with every skin (no neon). */
  color: string;
  tagline: string;
  description: string;
  idealFor: string;
  badge: "Clinical" | "Specialized" | null;
  clinical: boolean;
  contraindications: string[];
  redFlags: string[];
}
export const PATHWAYS: Record<PathwayKey, PathwayDefinition> = {
  fatLoss: {
    key: "fatLoss",
    label: "Fat Loss",
    color: "#8AA4C8",
    tagline: "Sustainable deficit. Lean for life.",
    description: "Moderate calorie deficit paired with strength preservation training.",
    idealFor: "Anyone targeting body fat reduction without sacrificing muscle.",
    badge: null,
    clinical: false,
    contraindications: [],
    redFlags: [],
  },
  hypertrophy: {
    key: "hypertrophy",
    label: "Hypertrophy",
    color: "#C9A86A",
    tagline: "Progressive overload. Maximum muscle.",
    description: "Volume and intensity progression engineered for muscle gain.",
    idealFor: "Athletes prioritizing size and strength over the next 8-16 weeks.",
    badge: null,
    clinical: false,
    contraindications: [],
    redFlags: [],
  },
  recomp: {
    key: "recomp",
    label: "Body Recomp",
    color: "#A08CC4",
    tagline: "Burn fat. Build muscle. Simultaneously.",
    description: "Slight deficit, high protein, and lift-first programming.",
    idealFor: "Lifters with 2+ years of training experience holding bodyweight steady.",
    badge: null,
    clinical: false,
    contraindications: [],
    redFlags: [],
  },
  rehab: {
    key: "rehab",
    label: "Rehabilitation",
    color: "#7FB5A8",
    tagline: "Clinical recovery. Pain-free movement.",
    description: "Pain-gated progression with regression-first defaults.",
    idealFor: "Athletes returning from injury or working alongside a clinician.",
    badge: "Clinical",
    clinical: true,
    contraindications: ["maximal lifts", "ballistic plyometrics", "loaded spinal flexion"],
    redFlags: ["sharp pain", "numbness", "loss of range", "swelling"],
  },
  wedding: {
    key: "wedding",
    label: "Wedding Prep",
    color: "#D49AA4",
    tagline: "Look and feel extraordinary on your day.",
    description: "Date-anchored timeline with social-event nutrition buffers.",
    idealFor: "Athletes preparing for a wedding, photoshoot, or other anchor event.",
    badge: "Specialized",
    clinical: false,
    contraindications: [],
    redFlags: [],
  },
  intrapartum: {
    key: "intrapartum",
    label: "Intrapartum (Prenatal)",
    color: "#D9B07A",
    tagline: "ACOG-aligned prenatal training, week-by-week.",
    description: "Trimester-aware programming with supine and balance lockouts after week 16, plus pelvic biomechanics work for delivery prep.",
    idealFor: "Pregnant athletes cleared by their care provider to continue training.",
    badge: "Clinical",
    clinical: true,
    contraindications: [
      "supine after 16 weeks",
      "high-impact jumping",
      "extreme balance",
      "valsalva",
      "loaded spinal flexion",
    ],
    redFlags: ["bleeding", "leaking fluid", "contractions", "dizziness", "calf pain"],
  },
  postpartum: {
    key: "postpartum",
    label: "Postpartum",
    color: "#CF9F6A",
    tagline: "Safe, validated recovery for new mothers.",
    description: "Pelvic-floor-aware progression validated against postpartum guidelines.",
    idealFor: "Mothers returning to training, including in the first 12 months postpartum.",
    badge: "Clinical",
    clinical: true,
    contraindications: [
      "heavy axial loading",
      "high-impact jumping",
      "deep abdominal compression in first 12 weeks",
    ],
    redFlags: ["bleeding", "incontinence", "doming", "pelvic pressure"],
  },
  // Task #415 — Healthspan / longevity pathway. Biases programming toward
  // Zone-2 cardio + weekly VO2 Max intervals + bone-loading resistance work,
  // and tracks biomarker trajectories (VO2, ApoB, hs-CRP, BMD, RMR) over
  // years rather than weeks. No hard contraindications (it's not a clinical
  // pathway), but we keep loaded spinal flexion off the menu by default to
  // protect older athletes' lumbar discs and BMD trajectory.
  healthspan: {
    key: "healthspan",
    label: "Healthspan",
    color: "#86B7A6",
    tagline: "Train for the next 30 years.",
    description: "Longevity-first programming with Zone-2 base, weekly VO2 max intervals, and bone-loading lifts. Tracks biomarker trajectories over years.",
    idealFor: "Athletes optimizing for lifespan + healthspan — VO2 max, ApoB, hs-CRP, bone density.",
    badge: "Specialized",
    clinical: false,
    contraindications: ["loaded spinal flexion"],
    redFlags: ["chest pain", "fainting", "new shortness of breath"],
  },
};
export const PATHWAY_KEYS: PathwayKey[] = [
  "fatLoss",
  "hypertrophy",
  "recomp",
  "rehab",
  "wedding",
  "intrapartum",
  "postpartum",
  "healthspan",
];
export const CLINICAL_PATHWAY_KEYS: PathwayKey[] = PATHWAY_KEYS.filter(
  k => PATHWAYS[k].clinical && PATHWAYS[k].contraindications.length > 0,
);
export type AdaptedSessionType =
  | "proceed"
  | "reduce_volume"
  | "lighter"
  | "mobility"
  | "rest";
export interface AdaptationResult {
  adaptedSessionType: AdaptedSessionType;
  adaptationReason: string;
}
export interface CheckInInputs {
  pathway: PathwayKey | null | undefined;
  sleepHours: number | null;
  energy: number | null;
  sorenessLevel: number | null;
  painLocation: string | null;
  // Task #280 — Optional cycle context. Only consumed when both fields are
  // present AND the athlete has opted into cycle tracking (the caller is
  // responsible for that gate). When the phase is luteal and severity is
  // elevated, the engine prefers a regression-friendly session rather than
  // pushing through. The engine intentionally never says "menstrual" or
  // "luteal" in its reason text — those are athlete-private data points; the
  // adaptation reason simply references "elevated symptom load".
  cyclePhase?: "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown" | null;
  lutealSymptomSeverity?: number | null;
  // Task #414 — Shift-work / Circadian modulator. Stacks ON TOP of clinical
  // safeguards (rehab/postpartum red flags + pain branches always win).
  // Severe → mobility, mild → lighter; never escalates above the clinical
  // floor since the clinical branches return earlier in computeAdaptation.
  circadianSeverity?: "none" | "mild" | "severe" | null;
  circadianReason?: string | null;
}

/**
 * VOLT Life-Happens adaptive engine.
 * Pure function — used both by the server route and any client-side preview.
 */
export function computeAdaptation(inputs: CheckInInputs): AdaptationResult {
  const { pathway, sleepHours, energy, sorenessLevel, painLocation, cyclePhase, lutealSymptomSeverity, circadianSeverity, circadianReason } = inputs;
  const isClinical =
    pathway === "rehab" || pathway === "postpartum";
  const hasPain = !!(painLocation && painLocation.trim().length > 0);

  // Red-flag detection: if the free-text pain note matches a pathway-specific
  // red flag keyword, force a rest day and surface a clinician-facing reason.
  const pathwayDef = pathway ? PATHWAYS[pathway] : null;
  const painText = (painLocation || "").toLowerCase();
  const matchedRedFlag = pathwayDef?.redFlags.find(rf => painText.includes(rf.toLowerCase()));
  if (matchedRedFlag) {
    return {
      adaptedSessionType: "rest",
      adaptationReason: `Red flag detected (${matchedRedFlag}) on the ${pathwayDef!.label} pathway. Today is a full rest day — please contact your coach or clinician before resuming training.`,
    };
  }

  if (hasPain && isClinical) {
    return {
      adaptedSessionType: "mobility",
      adaptationReason: `Pain reported (${painLocation}). Switching to a mobility flow and flagging your coach — clinical pathway always errs toward regression.`,
    };
  }
  if (hasPain) {
    return {
      adaptedSessionType: "lighter",
      adaptationReason: `Pain reported (${painLocation}). Today's session is lightened and any movement loading the affected area is swapped out.`,
    };
  }
  // Task #280 — Luteal-phase symptom routing. Sits AFTER pain (always wins)
  // but BEFORE sleep / energy / soreness so the cycle context can pre-empt
  // a borderline check-in into a recovery session before any other heuristic
  // does it for the wrong reason. Only fires when the caller supplied both a
  // luteal phase and a numeric severity ≥ 3. Reason text is deliberately
  // phase-agnostic so the dashboard / coach view stays cycle-private.
  if (cyclePhase === "luteal" && typeof lutealSymptomSeverity === "number" && Number.isFinite(lutealSymptomSeverity)) {
    if (lutealSymptomSeverity >= 4) {
      return {
        adaptedSessionType: "mobility",
        adaptationReason: `Elevated symptom load (${lutealSymptomSeverity}/5) reported today. Routed to an active recovery / mobility flow — better long-term progress than pushing through.`,
      };
    }
    if (lutealSymptomSeverity >= 3) {
      return {
        adaptedSessionType: "reduce_volume",
        adaptationReason: `Moderate symptom load (${lutealSymptomSeverity}/5) reported today. Top sets held, accessory volume trimmed ~25%.`,
      };
    }
  }
  // Task #414 — Shift-work / Circadian disruption. Sits AFTER pain &
  // luteal (clinical safeguards always win) but BEFORE sleep / energy /
  // soreness heuristics so a disrupted circadian rhythm pre-empts the
  // generic short-sleep branch with a more specific reason and an
  // explicit axial-swap directive in the message.
  if (circadianSeverity === "severe") {
    return {
      adaptedSessionType: "mobility",
      adaptationReason: `${circadianReason || "Severe circadian disruption detected."} Heavy axial / barbell work has been swapped for a mobility + machine-based flow to protect a fatigued CNS.`,
    };
  }
  if (circadianSeverity === "mild") {
    return {
      adaptedSessionType: "lighter",
      adaptationReason: `${circadianReason || "Circadian rhythm disrupted."} Today's session is lighter, with heavy axial lifts swapped for machine / unilateral alternatives.`,
    };
  }
  if (sleepHours != null && sleepHours < 5) {
    return {
      adaptedSessionType: "mobility",
      adaptationReason: `Severe sleep deficit (${sleepHours}h). Routed to a mobility / recovery session. Streak preserved.`,
    };
  }
  if (sleepHours != null && sleepHours < 6) {
    return {
      adaptedSessionType: "lighter",
      adaptationReason: `Short sleep (${sleepHours}h). Today's session adapted to a lighter intensity with reduced top-set load.`,
    };
  }
  if (energy != null && energy <= 2) {
    return {
      adaptedSessionType: "lighter",
      adaptationReason: `Energy is very low (${energy}/5). Volume and intensity scaled down for today.`,
    };
  }
  if (energy != null && energy <= 3) {
    return {
      adaptedSessionType: "reduce_volume",
      adaptationReason: `Lower energy (${energy}/5). Working sets trimmed ~25% — same lifts, less total volume.`,
    };
  }
  if (sorenessLevel != null && sorenessLevel >= 4) {
    return {
      adaptedSessionType: "reduce_volume",
      adaptationReason: `Significant soreness (${sorenessLevel}/5). Top sets reduced and accessory volume trimmed.`,
    };
  }
  if (isClinical && ((energy ?? 5) < 4 || (sorenessLevel ?? 1) > 2)) {
    return {
      adaptedSessionType: "lighter",
      adaptationReason: `${pathway === "postpartum" ? "Postpartum" : "Rehab"} pathway with elevated load signal — defaulting to a lighter, regression-friendly session.`,
    };
  }
  return {
    adaptedSessionType: "proceed",
    adaptationReason: "All recovery markers in range — proceed with today's scheduled session as planned.",
  };
}
export const ADAPTED_SESSION_LABELS: Record<AdaptedSessionType, string> = {
  proceed: "On Plan",
  reduce_volume: "Volume Reduced",
  lighter: "Lighter Session",
  mobility: "Mobility Flow",
  rest: "Active Rest",
};

// ── Pathway-aware exercise screening ────────────────────────────────
//
// PATHWAYS is the single source of truth for which contraindication
// phrases apply to which pathway (PATHWAYS[pathway].contraindications).
// The table below is purely a phrase → exercise-keyword lookup used by
// the athlete UI (exercise library, programs list, in-workout warnings)
// to surface a clear "caution" signal when a movement conflicts with
// the user's pathway. Phrases not listed here are still shown in the
// UI explainer panels but won't auto-flag exercises (the safe default —
// better to under-flag than over-flag and erode trust).
const CONTRAINDICATION_KEYWORDS: Record<string, string[]> = {
  "maximal lifts": ["1rm", "max effort", "heavy single", "max single"],
  "ballistic plyometrics": [
    "plyometric",
    "depth jump",
    "box jump",
    "broad jump",
    "bound",
    "burpee",
    "jump squat",
  ],
  "loaded spinal flexion": [
    "sit-up",
    "sit up",
    "crunch",
    "good morning",
    "leg raise",
    "v-up",
    "v up",
    "toes to bar",
  ],
  "heavy axial loading": [
    "back squat",
    "front squat",
    "barbell squat",
    "deadlift",
    "barbell row",
    "overhead press",
    "barbell press",
    "clean",
    "snatch",
    "good morning",
  ],
  "high-impact jumping": [
    "jump",
    "plyometric",
    "burpee",
    "box jump",
    "broad jump",
    "bound",
    "hop",
  ],
  "deep abdominal compression in first 12 weeks": [
    "sit-up",
    "sit up",
    "crunch",
    "v-up",
    "v up",
    "leg raise",
    "hollow",
    "toes to bar",
    "hanging leg",
  ],
};

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Word-aware match: keyword must be bounded by non-alphanumeric
// characters (or string boundaries). Avoids "row" matching "narrow",
// "hop" matching "shoppe", "1rm" matching "100rmx", etc.
function keywordMatchesText(keyword: string, lowerText: string): boolean {
  const re = new RegExp(
    `(^|[^a-z0-9])${escapeRegex(keyword.toLowerCase())}(?=$|[^a-z0-9])`,
    "i",
  );
  return re.test(lowerText);
}

/**
 * Returns true if the supplied free-text mentions any keyword associated
 * with one of the pathway's contraindications (sourced from PATHWAYS).
 * Word-aware and case-insensitive.
 */
export function pathwayMatchesText(
  pathway: PathwayKey | null | undefined,
  text: string | null | undefined,
): boolean {
  if (!pathway || !text) return false;
  const def = PATHWAYS[pathway];
  if (!def || def.contraindications.length === 0) return false;
  const lower = text.toLowerCase();
  for (const phrase of def.contraindications) {
    const keywords = CONTRAINDICATION_KEYWORDS[phrase];
    if (!keywords) continue;
    for (const kw of keywords) {
      if (keywordMatchesText(kw, lower)) return true;
    }
  }
  return false;
}
export interface ExerciseLike {
  name?: string | null;
  muscleGroup?: string | null;
  description?: string | null;
  // Curated, clinician-reviewed pathway flags. See `exercises.contraindicatedFor`
  // in shared/schema.ts for the three-state semantics (null → unreviewed
  // → fall back to keyword scan; [] → reviewed safe; [...] → flagged for
  // those pathways only).
  contraindicatedFor?: string[] | null;
}

/**
 * Returns the matched contraindication phrase (from
 * PATHWAYS[pathway].contraindications) if the exercise conflicts with the
 * supplied pathway. Decision order:
 *   1. If the exercise has a non-null curated `contraindicatedFor` list
 *      (clinician-reviewed), trust it absolutely. Returns the first
 *      pathway-specific contraindication phrase when the user's pathway
 *      is on the list, otherwise null — even if the keyword scan would
 *      have flagged the exercise. This eliminates over-flagging (e.g. a
 *      bodyweight squat for a postpartum athlete) and under-flagging
 *      (e.g. "Good Morning" missed by the "back squat / deadlift"
 *      keyword set) once a clinician has signed off on the row.
 *   2. Otherwise (column is null → not yet reviewed) fall back to the
 *      legacy keyword scan against name / muscleGroup / description so
 *      unseeded exercises still surface a best-effort warning.
 * Word-aware and case-insensitive in the fallback path.
 */
export function exerciseConflictsWithPathway(
  pathway: PathwayKey | null | undefined,
  exercise: ExerciseLike,
): string | null {
  if (!pathway) return null;
  const def = PATHWAYS[pathway];
  if (!def) return null;

  // ── 1. Curated-tag path (preferred when present) ────────────────
  // Drizzle returns text[] columns as `string[] | null`. Treat
  // `[]` as "reviewed, no flags" (returns null below) and only fall
  // through to the keyword scan when the column is genuinely null
  // (i.e. nobody has reviewed this row yet).
  if (Array.isArray(exercise.contraindicatedFor)) {
    if (!exercise.contraindicatedFor.includes(pathway)) return null;
    // Return a phrase the UI banner / chip can render. Prefer the
    // pathway's first listed contraindication so the copy stays
    // pathway-appropriate (e.g. "heavy axial loading" for postpartum,
    // "loaded spinal flexion" for rehab). Fall back to a generic
    // clinical label for non-clinical pathways with no listed phrases
    // (we still want the UI to render *something* if a clinician
    // tagged it).
    return def.contraindications[0] ?? `${def.label.toLowerCase()} caution`;
  }

  // ── 2. Keyword-scan fallback (unreviewed exercises) ─────────────
  if (def.contraindications.length === 0) return null;
  const haystack = [
    exercise.name || "",
    exercise.muscleGroup || "",
    exercise.description || "",
  ]
    .join(" ")
    .toLowerCase();
  for (const phrase of def.contraindications) {
    const keywords = CONTRAINDICATION_KEYWORDS[phrase];
    if (!keywords) continue;
    for (const kw of keywords) {
      if (keywordMatchesText(kw, haystack)) return phrase;
    }
  }
  return null;
}

/**
 * A pathway's identity colour made readable as TEXT on the current theme.
 * Raw pathway colours (e.g. hypertrophy lime) vanish on light surfaces; this
 * mixes toward the theme's primary ink, so it darkens on light skins and
 * stays bright on dark ones. Use the raw colour for fills/borders.
 */
export function pathwayInk(color: string): string {
  return `color-mix(in srgb, ${color} 58%, var(--t1))`;
}
