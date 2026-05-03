// Task #414 — Shift-work / Circadian-aware modulator.
//
// Pure functions used by both the server (readiness + adaptation engine,
// nutrition retiming, coach alert) and the client (preview / banner copy).
// Stacks ON TOP of the existing pathway adaptation engine — clinical
// regressions (rehab/postpartum red flags, pain → mobility) always win;
// circadian disruption only ever escalates a "proceed" toward "lighter"
// or "lighter" toward "mobility", never the reverse.

export type ShiftType =
  | "rotating_nights"
  | "fixed_nights"
  | "12h_days"
  | "12h_nights"
  | "24h_oncall"
  | "48h_oncall"
  | "irregular";

export const SHIFT_TYPE_LABELS: Record<ShiftType, string> = {
  rotating_nights: "Rotating nights",
  fixed_nights: "Fixed nights",
  "12h_days": "12-hour day shift",
  "12h_nights": "12-hour night shift",
  "24h_oncall": "24-hour on-call",
  "48h_oncall": "48-hour on-call",
  irregular: "Irregular / unscheduled",
};

function shiftLabel(t: string | null | undefined): string {
  if (!t) return "shift";
  return (SHIFT_TYPE_LABELS as Record<string, string>)[t] ?? t.replace(/_/g, " ");
}

export interface DefaultShiftSchedule {
  type: ShiftType;
  pattern?: string; // freeform e.g. "4 on / 4 off"
}

export interface CircadianInputs {
  // Profile state. Persisted columns are wide string types (drizzle text() /
  // jsonb) so we accept the loose shape and narrow internally — callers don't
  // have to cast at every API boundary.
  defaultShiftSchedule?: { type: string; pattern?: string | null } | null;
  currentShiftType?: string | null;
  currentShiftStartedAt?: Date | string | null;
  currentShiftEndsAt?: Date | string | null;
  lastLongHaulTravelAt?: Date | string | null;
  // Today's check-in disruption signals
  onShift?: boolean | null;
  shiftSleepStart?: Date | string | null;
  shiftSleepEnd?: Date | string | null;
  crossedTimezones?: boolean | null;
  sleepHours?: number | null;
  now?: Date;
}

export type CircadianSeverity = "none" | "mild" | "severe";

export interface CircadianDisruption {
  disrupted: boolean;
  severity: CircadianSeverity;
  reasons: string[];
  /** Hours awake since last meaningful sleep block (null if unknown). */
  hoursAwake: number | null;
  /** Total sleep in the recent block (null if unknown). */
  sleepBlockHours: number | null;
  /** Convenience flag — should we swap heavy axial work? */
  swapHeavyAxial: boolean;
  /** Convenience flag — should nutrition retime around the shift window? */
  retimeMacros: boolean;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function asDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
}

export function detectCircadianDisruption(input: CircadianInputs): CircadianDisruption {
  const now = input.now ?? new Date();
  const reasons: string[] = [];
  let severity: CircadianSeverity = "none";
  const escalate = (level: CircadianSeverity) => {
    if (level === "severe") severity = "severe";
    else if (level === "mild" && severity !== "severe") severity = "mild";
  };

  // Sleep block analysis (irregular shift sleep window).
  const sleepStart = asDate(input.shiftSleepStart);
  const sleepEnd = asDate(input.shiftSleepEnd);
  let sleepBlockHours: number | null = null;
  if (sleepStart && sleepEnd && sleepEnd.getTime() > sleepStart.getTime()) {
    sleepBlockHours = (sleepEnd.getTime() - sleepStart.getTime()) / HOUR_MS;
  } else if (typeof input.sleepHours === "number") {
    sleepBlockHours = input.sleepHours;
  }
  if (sleepBlockHours != null && sleepBlockHours < 4) {
    escalate("severe");
    reasons.push(`Severe sleep deficit (${sleepBlockHours.toFixed(1)}h) across the shift window.`);
  } else if (sleepBlockHours != null && sleepBlockHours < 5.5) {
    escalate("mild");
    reasons.push(`Short irregular sleep block (${sleepBlockHours.toFixed(1)}h).`);
  }

  // Hours awake — measured from end of last sleep block.
  let hoursAwake: number | null = null;
  if (sleepEnd) {
    hoursAwake = Math.max(0, (now.getTime() - sleepEnd.getTime()) / HOUR_MS);
    if (hoursAwake >= 24) {
      escalate("severe");
      reasons.push(`Awake ~${Math.round(hoursAwake)}h since last sleep block.`);
    } else if (hoursAwake >= 18) {
      escalate("mild");
      reasons.push(`Extended wakefulness (~${Math.round(hoursAwake)}h).`);
    }
  }

  // Long-haul travel — within last 48h is severe, 48-96h is mild.
  const travelAt = asDate(input.lastLongHaulTravelAt);
  if (travelAt) {
    const ageH = (now.getTime() - travelAt.getTime()) / HOUR_MS;
    if (ageH >= 0 && ageH < 48) {
      escalate("severe");
      reasons.push("Long-haul travel / >3 time zones in last 48h — circadian rhythm desynced.");
    } else if (ageH >= 48 && ageH < 96) {
      escalate("mild");
      reasons.push("Recent long-haul travel still impacting circadian alignment.");
    }
  } else if (input.crossedTimezones) {
    escalate("severe");
    reasons.push("Crossed >3 time zones recently — circadian rhythm desynced.");
  }

  // Currently on a 24h+ on-call shift counts as severe by itself.
  const shiftType = input.currentShiftType ?? input.defaultShiftSchedule?.type ?? null;
  const shiftStartedAt = asDate(input.currentShiftStartedAt);
  // Predictive pre-emption: even when not actively flagged on-shift, an
  // athlete who SAVED a chronic nights/on-call schedule carries baseline
  // circadian load that should pre-empt heavy CNS prescriptions.
  if (!input.onShift && input.defaultShiftSchedule?.type) {
    const t = input.defaultShiftSchedule.type;
    if (t === "fixed_nights" || t === "rotating_nights" || t === "12h_nights" || t === "24h_oncall" || t === "48h_oncall") {
      escalate("mild");
      reasons.push(`Chronic ${shiftLabel(t).toLowerCase()} schedule — baseline circadian load.`);
    }
  }
  if (input.onShift && shiftType) {
    if (shiftType === "24h_oncall" || shiftType === "48h_oncall") {
      escalate("severe");
      reasons.push(`On a ${shiftLabel(shiftType).toLowerCase()} — high cumulative load.`);
    } else if (shiftType === "fixed_nights" || shiftType === "12h_nights" || shiftType === "rotating_nights") {
      escalate("mild");
      reasons.push(`On a ${shiftLabel(shiftType).toLowerCase()} — training outside normal circadian window.`);
    } else {
      escalate("mild");
      reasons.push(`On shift (${shiftLabel(shiftType).toLowerCase()}).`);
    }
    if (shiftStartedAt) {
      const onShiftH = (now.getTime() - shiftStartedAt.getTime()) / HOUR_MS;
      if (onShiftH >= 18) {
        escalate("severe");
        reasons.push(`Has been on shift ~${Math.round(onShiftH)}h.`);
      }
    }
  }

  const disrupted = severity !== "none";
  return {
    disrupted,
    severity,
    reasons,
    hoursAwake,
    sleepBlockHours,
    swapHeavyAxial: (severity as CircadianSeverity) === "severe" || ((severity as CircadianSeverity) === "mild" && (hoursAwake ?? 0) >= 18),
    retimeMacros: !!input.onShift && !!shiftType,
  };
}

/** Heavy axial / CNS-dominant lift heuristics — name-based fallback used by
 *  the workout swap layer when an athlete has no curated alternative. Server
 *  layers also consult exercise_alternatives first. */
export const HEAVY_AXIAL_KEYWORDS = [
  "back squat", "front squat", "barbell squat",
  "deadlift", "sumo deadlift", "stiff-leg deadlift", "rdl",
  "barbell row", "pendlay row",
  "overhead press", "ohp", "push press", "jerk",
  "clean", "snatch", "thruster",
  "good morning",
];

export function isHeavyAxialExercise(name: string | null | undefined): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return HEAVY_AXIAL_KEYWORDS.some(k => lower.includes(k));
}

// ─── Nutrition timing retimer ────────────────────────────────────────────
//
// Spec: redistribute existing daily targets around the shift window without
// changing totals. Returns 4 anchor slots:
//   1. Pre-shift anchor — protein + complex carbs (~30% of daily kcal)
//   2. Mid-shift stabiliser — lighter carbs, higher protein (~25%)
//   3. Mid-shift fuel — caffeine-aware fuel + electrolytes (~20%)
//   4. Post-shift recovery — rehydration + lighter meal (~25%)

/** Per-exercise circadian swap metadata attached by the program-exercises
 *  endpoint when heavy axial lifts are downgraded. `applied=true` means the
 *  exercise/exerciseId on the same row already points at the replacement. */
export interface CircadianSwap {
  originalExerciseId: number;
  originalName: string;
  replaceWith: { id: number; name: string } | null;
  severity: CircadianSeverity;
  applied: boolean;
  reason: string;
}

export interface ShiftMealSlot {
  key: "pre" | "mid1" | "mid2" | "post";
  label: string;
  timeIso: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  cue: string;
}

export interface ShiftMealPlan {
  shiftStartIso: string;
  shiftEndIso: string;
  slots: ShiftMealSlot[];
  totals: { kcal: number; proteinG: number; carbsG: number; fatG: number };
}

export function computeShiftMealPlan(opts: {
  shiftStart: Date | string;
  shiftEnd: Date | string;
  calories: number | null | undefined;
  proteinG: number | null | undefined;
  carbsG: number | null | undefined;
  fatG: number | null | undefined;
}): ShiftMealPlan | null {
  const start = asDate(opts.shiftStart);
  const end = asDate(opts.shiftEnd);
  const kcal = opts.calories ?? 0;
  const p = opts.proteinG ?? 0;
  const c = opts.carbsG ?? 0;
  const f = opts.fatG ?? 0;
  if (!start || !end || end.getTime() <= start.getTime()) return null;
  if (kcal <= 0) return null;

  const span = end.getTime() - start.getTime();
  // Splits — front-loaded so the athlete builds glycogen & has stable BG
  // through the wakeful "night" window.
  const splits: Array<{ key: ShiftMealSlot["key"]; label: string; offsetMs: number; kcalShare: number; pShare: number; cShare: number; fShare: number; cue: string }> = [
    {
      key: "pre",
      label: "Pre-shift anchor",
      offsetMs: -30 * 60 * 1000,
      kcalShare: 0.30, pShare: 0.30, cShare: 0.40, fShare: 0.25,
      cue: "Protein + slow-digesting carbs (oats, rice, sweet potato). This is the meal that holds you for the next 6–8 hours.",
    },
    {
      key: "mid1",
      label: "Mid-shift stabiliser",
      offsetMs: span * 0.35,
      kcalShare: 0.25, pShare: 0.30, cShare: 0.20, fShare: 0.25,
      cue: "Higher-protein, lighter-carb mini meal. Avoid heavy fats — keeps energy steady without a slump.",
    },
    {
      key: "mid2",
      label: "Mid-shift fuel",
      offsetMs: span * 0.65,
      kcalShare: 0.20, pShare: 0.20, cShare: 0.25, fShare: 0.20,
      cue: "Quick-digesting fuel + electrolytes (sodium, potassium). Skip caffeine within 6h of intended sleep.",
    },
    {
      key: "post",
      label: "Post-shift recovery",
      offsetMs: span + 30 * 60 * 1000,
      kcalShare: 0.25, pShare: 0.20, cShare: 0.15, fShare: 0.30,
      cue: "Rehydrate first (16–20oz with electrolytes), then a smaller protein-forward meal. Wind-down food, not stimulant food.",
    },
  ];

  const slots: ShiftMealSlot[] = splits.map(s => ({
    key: s.key,
    label: s.label,
    timeIso: new Date(start.getTime() + s.offsetMs).toISOString(),
    kcal: Math.round(kcal * s.kcalShare),
    proteinG: Math.round(p * s.pShare),
    carbsG: Math.round(c * s.cShare),
    fatG: Math.round(f * s.fShare),
    cue: s.cue,
  }));

  return {
    shiftStartIso: start.toISOString(),
    shiftEndIso: end.toISOString(),
    slots,
    totals: { kcal, proteinG: p, carbsG: c, fatG: f },
  };
}
