export type PathwayKey =
  | "fatLoss"
  | "hypertrophy"
  | "recomp"
  | "rehab"
  | "wedding"
  | "postpartum";

export interface PathwayDefinition {
  key: PathwayKey;
  label: string;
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
    color: "#3A8EFF",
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
    color: "#C8FF00",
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
    color: "#9966FF",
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
    color: "#00C4B4",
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
    color: "#FF5580",
    tagline: "Look and feel extraordinary on your day.",
    description: "Date-anchored timeline with social-event nutrition buffers.",
    idealFor: "Athletes preparing for a wedding, photoshoot, or other anchor event.",
    badge: "Specialized",
    clinical: false,
    contraindications: [],
    redFlags: [],
  },
  postpartum: {
    key: "postpartum",
    label: "Postpartum",
    color: "#F5A623",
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
};

export const PATHWAY_KEYS: PathwayKey[] = [
  "fatLoss",
  "hypertrophy",
  "recomp",
  "rehab",
  "wedding",
  "postpartum",
];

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
}

/**
 * VOLT Life-Happens adaptive engine.
 * Pure function — used both by the server route and any client-side preview.
 */
export function computeAdaptation(inputs: CheckInInputs): AdaptationResult {
  const { pathway, sleepHours, energy, sorenessLevel, painLocation } = inputs;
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
