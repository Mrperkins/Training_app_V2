/**
 * server/cardio-engine.ts
 *
 * Cardio prescription engine. Computes Zone-2 / VO2max / interval targets from current HR + history.
 */

import { HttpError } from "./http-errors";

function clamp(x: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, x));
}

function round(x: number, digits = 0): number {
  const p = Math.pow(10, digits);
  return Math.round(x * p) / p;
}

function lbsFromKg(kg: number): number {
  return kg * 2.2046226218;
}

function kgFromLb(lb: number): number {
  return lb / 2.2046226218;
}

// ─── ACSM metabolic equations (task #271) ───────────────────────────────
// All VO2 returned in mL/kg/min. Inputs use the units listed inline.
//   Walking:       VO2 = 0.1 * speed_m_min + 1.8 * speed_m_min * grade + 3.5
//   Running:       VO2 = 0.2 * speed_m_min + 0.9 * speed_m_min * grade + 3.5
//   Leg ergometer: VO2 = (1.8 * work_rate_kgm_min) / mass_kg + 7
// Walking is valid up to ~3.7 mph (100 m/min); above that, use running.
// Running is valid down to ~5.0 mph for true running (or ≥3.0 mph if the
// athlete is jogging). We use 5.0 mph as the walk/run crossover threshold
// for prescription so we never recommend a "run" speed someone would walk.
const MPH_TO_M_MIN = 26.8224;       // 1 mph = 26.8224 m/min
const WALK_MAX_MPH = 3.7;           // ACSM walking equation upper bound
const RUN_MIN_MPH = 5.0;            // Below this we prefer the walking eq
export function vo2WalkingMlKgMin({
  speedMph, gradePct,
}: { speedMph: number; gradePct: number }): number {
  const s = speedMph * MPH_TO_M_MIN;
  const g = gradePct / 100;
  return 0.1 * s + 1.8 * s * g + 3.5;
}
export function vo2RunningMlKgMin({
  speedMph, gradePct,
}: { speedMph: number; gradePct: number }): number {
  const s = speedMph * MPH_TO_M_MIN;
  const g = gradePct / 100;
  return 0.2 * s + 0.9 * s * g + 3.5;
}

// Leg cycle ergometer. Work rate in watts (W). Mass in kg.
//   1 W = 6.12 kgm/min, so work_rate_kgm_min = watts * 6.12.
export function vo2LegErgMlKgMin({
  watts, massKg,
}: { watts: number; massKg: number }): number {
  if (massKg <= 0) return 7;
  const wr = watts * 6.12;
  return (1.8 * wr) / massKg + 7;
}

// METs from VO2 (mL/kg/min). 1 MET ≡ 3.5 mL/kg/min.
export function metsFromVo2(vo2: number): number {
  return vo2 / 3.5;
}

// Energy expenditure for a steady session.
//   kcal = METs * 3.5 * weight_kg / 200 * minutes
export function kcalForSession({
  vo2, weightKg, minutes,
}: { vo2: number; weightKg: number; minutes: number }): number {
  const mets = metsFromVo2(vo2);
  return (mets * 3.5 * weightKg / 200) * minutes;
}

// Reverse the ACSM walking equation for a target VO2 at a fixed grade.
// Returns the speed in mph (positive). Falls back to walking-pace floor if
// the target is below resting cost at that grade.
export function speedFromTargetVo2Walk({
  targetVo2, gradePct,
}: { targetVo2: number; gradePct: number }): number {
  const g = gradePct / 100;
  // VO2 - 3.5 = s * (0.1 + 1.8 * g)  (s in m/min)
  const denom = 0.1 + 1.8 * g;
  if (denom <= 0) return 1.5; // pathological grade — bail
  const sMmin = Math.max(0, (targetVo2 - 3.5) / denom);
  return clamp(sMmin / MPH_TO_M_MIN, 1.5, WALK_MAX_MPH);
}
export function speedFromTargetVo2Run({
  targetVo2, gradePct,
}: { targetVo2: number; gradePct: number }): number {
  const g = gradePct / 100;
  const denom = 0.2 + 0.9 * g;
  if (denom <= 0) return RUN_MIN_MPH;
  const sMmin = Math.max(0, (targetVo2 - 3.5) / denom);
  return clamp(sMmin / MPH_TO_M_MIN, RUN_MIN_MPH, 12.0);
}

// Reverse leg-ergometer to find watts for a target VO2 at given body mass.
export function wattsFromTargetVo2LegErg({
  targetVo2, massKg,
}: { targetVo2: number; massKg: number }): number {
  if (massKg <= 0) return 50;
  // (targetVo2 - 7) * massKg = 1.8 * wr,  wr = watts * 6.12
  const wr = Math.max(0, (targetVo2 - 7) * massKg / 1.8);
  return clamp(wr / 6.12, 25, 400);
}

// ─── Cardiometabolic safety guardrails (task #271) ──────────────────────
// HTN/T2D clients are capped at 75% HRmax. The lower bound (55%) defines
// the floor of the working zone; use 0.75 as the ceiling for prescription.
const SAFETY_HR_FLOOR_PCT = 0.55;
const SAFETY_HR_CEIL_PCT = 0.75;
// VO2 ceiling derived from %HRmax via Karvonen (HRR ≈ %VO2R). With a
// resting metabolic baseline of 3.5 mL/kg/min this maps roughly to 60-70%
// of VO2max for the 75% HRmax cap. We use 0.70 as a conservative match.
const SAFETY_VO2_CEIL_PCT = 0.70;
// MICT weekly aerobic-minute window (ACSM/AHA).
export const MICT_MIN_PER_WEEK_FLOOR = 150;
export const MICT_MIN_PER_WEEK_CEIL = 300;
// Diabetic gap-of-concern. Glycemic control benefits decay past 48h.
export const DIABETIC_MAX_GAP_HOURS = 48;
export interface SafetyGuardrails {
  hrCapBpm: number | null;
  hrFloorBpm: number | null;
  vo2CapPct: number | null;     // fraction of VO2max
  vo2CapMlKgMin: number | null; // absolute cap (computed from currentVo2)
  reasons: string[];            // human-readable conditions that triggered the cap
}
export function safetyGuardrails({
  hasHypertension = false,
  hasType2Diabetes = false,
  hrMax = null,
  currentVo2 = null,
}: {
  hasHypertension?: boolean;
  hasType2Diabetes?: boolean;
  hrMax?: number | null;
  currentVo2?: number | null;
}): SafetyGuardrails {
  const reasons: string[] = [];
  if (hasHypertension) reasons.push("Hypertension");
  if (hasType2Diabetes) reasons.push("Type 2 Diabetes");
  if (reasons.length === 0) {
    return { hrCapBpm: null, hrFloorBpm: null, vo2CapPct: null, vo2CapMlKgMin: null, reasons: [] };
  }
  const hrCapBpm = hrMax ? Math.round(hrMax * SAFETY_HR_CEIL_PCT) : null;
  const hrFloorBpm = hrMax ? Math.round(hrMax * SAFETY_HR_FLOOR_PCT) : null;
  const vo2CapMlKgMin = currentVo2 ? round(currentVo2 * SAFETY_VO2_CEIL_PCT, 1) : null;
  return {
    hrCapBpm,
    hrFloorBpm,
    vo2CapPct: SAFETY_VO2_CEIL_PCT,
    vo2CapMlKgMin,
    reasons,
  };
}

// ─── Treadmill / leg-ergometer prescription ─────────────────────────────
// Picks a reasonable grade for the requested intensity (Z2 → flat to 1%,
// Tempo → 1–2%, VO2 → 2–3%) and reverses the ACSM equation to find the
// matching speed. Caps applied if the client has HTN/T2D flags.
export interface PrescriptionInput {
  modalityId: "treadmill" | "walkingPad" | "outdoorWalkRun" | "bike" | "assaultBike";
  targetVo2Pct: number;          // 0..1
  currentVo2: number;            // mL/kg/min, from latest test
  weightLb?: number | null;
  hrMax?: number | null;
  durationMinutes: number;
  hasHypertension?: boolean;
  hasType2Diabetes?: boolean;
  preferGradePct?: number | null; // coach can pin a grade
  // Task #415 — Healthspan pathway integration. When the athlete is on
  // the longevity pathway and the prescription falls in the Z2 (<=70%
  // VO2) zone, we enforce a 45-minute floor so each session accumulates
  // enough mitochondrial-density stimulus to move VO2 / ApoB / hsCRP.
  // Outside Z2 the engine respects the requested duration as-is.
  pathway?: string | null;
}
export interface PrescriptionResult {
  modalityId: string;
  modalityDisplay: string;
  targetVo2Pct: number;
  targetVo2: number;
  achievedVo2: number;
  achievedVo2Pct: number;
  speedMph: number | null;
  gradePct: number | null;
  watts: number | null;
  gait: "walk" | "run" | "cycle";
  hrCapBpm: number | null;
  hrFloorBpm: number | null;
  hrTargetBpm: number | null;     // midpoint of safe band when capped
  kcalEstimate: number;
  durationMinutes: number;
  capped: boolean;
  capReasons: string[];
  notes: string[];
}

function defaultGradeForIntensity(pct: number): number {
  if (pct <= 0.65) return 1.0;
  if (pct <= 0.80) return 2.0;
  return 2.5;
}
export function prescribeCardio(input: PrescriptionInput): PrescriptionResult {
  const {
    modalityId, targetVo2Pct, currentVo2,
    weightLb = null, hrMax = null,
    hasHypertension = false, hasType2Diabetes = false,
    preferGradePct = null,
    pathway = null,
  } = input;
  let { durationMinutes } = input;

  // Task #415 — Healthspan Z2 floor. Programming bias for longevity is
  // "minimum 45 min Z2 sessions"; enforce here so coach prescriptions
  // and engine-driven prescriptions agree on the contract.
  const healthspanNotes: string[] = [];
  if (pathway === "healthspan" && targetVo2Pct <= 0.70 && durationMinutes < 45) {
    healthspanNotes.push(
      `Healthspan Z2 floor applied: extended ${durationMinutes} → 45 min for mitochondrial stimulus.`
    );
    durationMinutes = 45;
  }

  const guard = safetyGuardrails({ hasHypertension, hasType2Diabetes, hrMax, currentVo2 });

  // 1. Resolve effective target intensity, applying VO2 cap if flagged.
  const requestedPct = clamp(targetVo2Pct, 0.4, 1.0);
  const effectivePct = (guard.vo2CapPct != null)
    ? Math.min(requestedPct, guard.vo2CapPct)
    : requestedPct;
  const capped = effectivePct < requestedPct - 1e-6;
  const targetVo2 = currentVo2 * effectivePct;

  // 2. Pick a grade (coach pin wins, otherwise heuristic by intensity).
  const gradePct = preferGradePct != null
    ? clamp(preferGradePct, 0, 15)
    : defaultGradeForIntensity(effectivePct);

  // 3. Solve the right ACSM equation for speed (or watts for cycling).
  const isCycle = modalityId === "bike" || modalityId === "assaultBike";
  const massKg = weightLb ? kgFromLb(weightLb) : 75;

  let speedMph: number | null = null;
  let watts: number | null = null;
  let gait: "walk" | "run" | "cycle" = "walk";
  let achievedVo2 = targetVo2;

  if (isCycle) {
    gait = "cycle";
    watts = round(wattsFromTargetVo2LegErg({ targetVo2, massKg }), 0);
    achievedVo2 = vo2LegErgMlKgMin({ watts, massKg });
  } else {
    // Try walking first; if the required walking speed exceeds the walk cap
    // (3.7 mph) and the gait is not "walking pad" only, switch to running.
    const tryWalk = speedFromTargetVo2Walk({ targetVo2, gradePct });
    const wouldNeedRun =
      tryWalk >= WALK_MAX_MPH - 0.05 &&
      modalityId !== "walkingPad" &&
      vo2WalkingMlKgMin({ speedMph: WALK_MAX_MPH, gradePct }) < targetVo2;

    if (wouldNeedRun) {
      gait = "run";
      speedMph = round(speedFromTargetVo2Run({ targetVo2, gradePct }), 1);
      achievedVo2 = vo2RunningMlKgMin({ speedMph, gradePct });
    } else {
      gait = "walk";
      speedMph = round(tryWalk, 1);
      achievedVo2 = vo2WalkingMlKgMin({ speedMph, gradePct });
    }
  }

  // 4. Energy expenditure from the achieved VO2.
  const kcalEstimate = round(kcalForSession({ vo2: achievedVo2, weightKg: massKg, minutes: durationMinutes }), 0);

  // 5. HR target = midpoint of safe band when guard rails apply, otherwise
  //    derive a single-point HR from %HRmax to give the athlete a number.
  let hrTargetBpm: number | null = null;
  if (hrMax) {
    if (guard.hrCapBpm != null && guard.hrFloorBpm != null) {
      hrTargetBpm = Math.round((guard.hrCapBpm + guard.hrFloorBpm) / 2);
    } else {
      // Karvonen-lite mapping: %VO2max ≈ %HRmax for prescription purposes.
      hrTargetBpm = Math.round(hrMax * effectivePct);
    }
  }

  const notes: string[] = [];
  if (capped) {
    notes.push(`Intensity capped at ${Math.round(effectivePct * 100)}% VO2max for ${guard.reasons.join(" + ")}.`);
  }
  if (guard.hrCapBpm) {
    notes.push(`Stay under ${guard.hrCapBpm} bpm (${Math.round(SAFETY_HR_CEIL_PCT * 100)}% HRmax).`);
  }
  if (gait === "walk" && (speedMph ?? 0) >= WALK_MAX_MPH - 0.05) {
    notes.push("Walking equation pinned at upper bound — increase grade or switch to running for higher VO2.");
  }
  // Task #415 — surface healthspan-pathway adjustments to the athlete.
  for (const n of healthspanNotes) notes.push(n);

  const modalityDisplay = getModality(modalityId).displayName;

  return {
    modalityId,
    modalityDisplay,
    targetVo2Pct: round(effectivePct, 2),
    targetVo2: round(targetVo2, 1),
    achievedVo2: round(achievedVo2, 1),
    achievedVo2Pct: round(achievedVo2 / currentVo2, 2),
    speedMph,
    gradePct: round(gradePct, 1),
    watts,
    gait,
    hrCapBpm: guard.hrCapBpm,
    hrFloorBpm: guard.hrFloorBpm,
    hrTargetBpm,
    kcalEstimate,
    durationMinutes,
    capped,
    capReasons: guard.reasons,
    notes,
  };
}

// ─── Weekly aerobic-minute aggregation (task #271) ──────────────────────
// A cardio plan stores week×session JSON; sum the planned aerobic minutes
// per week and label each against the MICT 150–300 min/wk window.
export interface AerobicWeekTotal {
  weekIndex: number;        // 1-based week number (matches cardio-plan.week)
  totalMinutes: number;
  sessionCount: number;
  status: "below" | "in_range" | "above";
  diabeticGapRisk: boolean; // true if the week has fewer than 4 sessions and the athlete is diabetic
}

function totalMinutesForSession(session: any): number {
  if (!session || typeof session !== "object") return 0;
  const s = session.structure || {};
  const warm = Number(s.warmupMin || 0);
  const cool = Number(s.cooldownMin || 0);
  const steady = Number(s.steadyMin || 0);
  const intervals = s.intervals
    ? Number(s.intervals.reps || 0) * (Number(s.intervals.workMin || 0) + Number(s.intervals.recoveryMin || 0))
    : 0;
  return warm + cool + steady + intervals;
}
export function summarizeWeeklyAerobic({
  plan, hasType2Diabetes = false,
}: { plan: any; hasType2Diabetes?: boolean }): AerobicWeekTotal[] {
  if (!plan) return [];
  const weeks: any[] = Array.isArray(plan) ? plan : Array.isArray(plan?.plan) ? plan.plan : [];
  return weeks.map((wk, idx) => {
    const sessions: any[] = Array.isArray(wk?.sessions) ? wk.sessions : [];
    const totalMinutes = sessions.reduce((sum, s) => sum + totalMinutesForSession(s), 0);
    const status: AerobicWeekTotal["status"] =
      totalMinutes < MICT_MIN_PER_WEEK_FLOOR ? "below"
      : totalMinutes > MICT_MIN_PER_WEEK_CEIL ? "above"
      : "in_range";
    // 4 sessions across 7 days guarantees at most a 2-day gap (rest pattern
    // M/T/W/Th/F can fit 4 with a max single 1-day gap; 3 sessions over 7
    // days inevitably opens a 2-day stretch somewhere). For diabetic
    // clients this >48h aerobic-free window is the documented risk.
    const diabeticGapRisk = hasType2Diabetes && sessions.length > 0 && sessions.length < 4;
    return {
      weekIndex: Number(wk?.week ?? idx + 1),
      totalMinutes: Math.round(totalMinutes),
      sessionCount: sessions.length,
      status,
      diabeticGapRisk,
    };
  });
}

const RPE_BANDS = {
  Z1: { min: 2, max: 3, cue: "Very easy (full conversation)" },
  Z2: { min: 3, max: 5, cue: "Easy-moderate (talk in full sentences)" },
  TEMPO: { min: 6, max: 7, cue: "Comfortably hard (short phrases)" },
  VO2: { min: 8, max: 9, cue: "Hard (few words; heavy breathing)" },
};

function hrrBpm({ hrRest, hrMax, intensity }: { hrRest: number | null; hrMax: number | null; intensity: number }): number | null {
  if (!hrRest || !hrMax || hrMax <= hrRest) return null;
  return Math.round(hrRest + intensity * (hrMax - hrRest));
}

function hrMaxPctBpm({ hrMax, pct }: { hrMax: number; pct: number }): number {
  return Math.round(hrMax * pct);
}

// Task #344 — VT-anchored zone bands. When the athlete has a measured
// VO2 max test with ventilatory thresholds we re-anchor the Z2 / TEMPO /
// VO2 targets to those numbers so the cardio engine prescribes off real
// physiology instead of % of HRmax. Mapping rationale:
//   • Z2     → finishes at VT1 (true aerobic ceiling), starts ~12 bpm below.
//   • TEMPO  → between VT1 and VT2 (the heavy/threshold band).
//   • VO2    → at-or-above VT2 up to peak HR.
// HRmax-derived bands are still computed alongside so callers (and the UI)
// can show both. `intensityMethod` tells the consumer which one is the
// primary, prescriptive band.
function intensityTargets({
  hrMax, hrRest, zone, vt1Hr, vt2Hr,
}: {
  hrMax: number | null;
  hrRest: number | null;
  zone: string;
  vt1Hr?: number | null;
  vt2Hr?: number | null;
}) {
  const map: Record<string, { hrr: [number, number]; hrMaxPct: [number, number]; rpe: typeof RPE_BANDS.Z2 }> = {
    Z2: { hrr: [0.60, 0.75], hrMaxPct: [0.65, 0.80], rpe: RPE_BANDS.Z2 },
    TEMPO: { hrr: [0.75, 0.85], hrMaxPct: [0.80, 0.88], rpe: RPE_BANDS.TEMPO },
    VO2: { hrr: [0.80, 0.90], hrMaxPct: [0.85, 0.95], rpe: RPE_BANDS.VO2 },
  };

  const cfg = map[zone] || map.Z2;

  // Build VT-anchored band whenever the threshold(s) needed for this zone
  // are present. We support partial-threshold cases (VT1 only or VT2 only)
  // so a single measured threshold still beats falling back fully to
  // HRmax%, instead of being ignored unless both are known.
  //   • Z2 anchors on VT1 (true aerobic ceiling).
  //   • TEMPO anchors between VT1 and VT2 — when only one is known we
  //     pair it with the HR-max-derived band edge for the other side.
  //   • VO2 anchors on VT2 (heavy/threshold floor).
  // HRmax-derived bands are still computed alongside as a comparison.
  let hrBpmFromVt: { min: number; max: number } | null = null;
  if (zone === "Z2" && vt1Hr) {
    hrBpmFromVt = { min: Math.max(60, vt1Hr - 12), max: vt1Hr };
  } else if (zone === "TEMPO") {
    if (vt1Hr && vt2Hr) {
      hrBpmFromVt = { min: vt1Hr, max: vt2Hr };
    } else if (vt1Hr) {
      // Only the lower threshold is measured — use VT1 as the floor and
      // an HR-max-derived ceiling so the upper end still has a number.
      const upper = hrMax ? hrMaxPctBpm({ hrMax, pct: cfg.hrMaxPct[1] }) : vt1Hr + 15;
      if (upper > vt1Hr) hrBpmFromVt = { min: vt1Hr, max: upper };
    } else if (vt2Hr) {
      // Only the upper threshold is measured — use VT2 as the ceiling and
      // an HR-max-derived floor.
      const lower = hrMax ? hrMaxPctBpm({ hrMax, pct: cfg.hrMaxPct[0] }) : Math.max(60, vt2Hr - 15);
      if (lower < vt2Hr) hrBpmFromVt = { min: lower, max: vt2Hr };
    }
  } else if (zone === "VO2" && vt2Hr) {
    // Cap the upper bound at HRmax when known so the band can't exceed
    // the athlete's tested ceiling.
    const ceiling = hrMax && hrMax > vt2Hr ? hrMax : vt2Hr + 12;
    hrBpmFromVt = { min: vt2Hr, max: ceiling };
  }

  return {
    rpe: cfg.rpe,
    intensityMethod: hrBpmFromVt ? ("vt_thresholds" as const) : ("hr_max_percent" as const),
    hrMaxPct: hrMax ? { min: cfg.hrMaxPct[0], max: cfg.hrMaxPct[1] } : null,
    hrBpmFromHrMax: hrMax
      ? { min: hrMaxPctBpm({ hrMax, pct: cfg.hrMaxPct[0] }), max: hrMaxPctBpm({ hrMax, pct: cfg.hrMaxPct[1] }) }
      : null,
    hrBpmFromHrr: (hrMax && hrRest)
      ? { min: hrrBpm({ hrMax, hrRest, intensity: cfg.hrr[0] }), max: hrrBpm({ hrMax, hrRest, intensity: cfg.hrr[1] }) }
      : null,
    hrBpmFromVt,
  };
}

interface Modality {
  id: string;
  displayName: string;
  metricHints: string[];
  cues: Record<string, string>;
}

const MODALITIES: Modality[] = [
  {
    id: "walkingPad",
    displayName: "Walking Pad",
    metricHints: ["speed_mph_or_kph"],
    cues: {
      Z2: "Brisk walk; you can speak comfortably",
      VO2: "Power walk (high incline if available) or fast walk intervals",
    },
  },
  {
    id: "treadmill",
    displayName: "Treadmill",
    metricHints: ["speed_mph_or_kph", "incline_pct"],
    cues: {
      Z2: "Easy jog or incline walk; steady breathing",
      TEMPO: "Steady strong effort; short phrases only",
      VO2: "Increase speed and/or incline to hard repeatable intervals",
    },
  },
  {
    id: "outdoorWalkRun",
    displayName: "Outdoor Walk/Run",
    metricHints: ["pace_min_per_mile_or_km", "route_type"],
    cues: {
      Z2: "Easy pace; conversational",
      TEMPO: "Comfortably hard; controlled",
      VO2: "Hard repeats on flat route (avoid all-out sprinting early)",
    },
  },
  {
    id: "bike",
    displayName: "Bike (Spin/Road/Stationary)",
    metricHints: ["watts_if_available", "cadence_rpm", "resistance_level"],
    cues: {
      Z2: "Steady spin; light-to-moderate resistance",
      TEMPO: "Strong steady output; controlled breathing",
      VO2: "Hard but repeatable; don't redline first rep",
    },
  },
  {
    id: "assaultBike",
    displayName: "Air Bike (Assault/Echo)",
    metricHints: ["calories_per_min", "rpm", "watts_if_available"],
    cues: {
      Z2: "Easy pedal; low strain",
      VO2: "Hard effort but sustainable across reps (not a sprint test)",
    },
  },
  {
    id: "rower",
    displayName: "Rower (Erg)",
    metricHints: ["split_500m", "stroke_rate_spm", "watts_if_available"],
    cues: {
      Z2: "Smooth strokes; controlled rate",
      TEMPO: "Steady pressure; strong but controlled",
      VO2: "Hard repeats; keep technique clean; rate controlled",
    },
  },
  {
    id: "stairs",
    displayName: "Stairs (Real)",
    metricHints: ["floors_per_min", "steps_per_min"],
    cues: {
      Z2: "Steady climb; not gasping",
      VO2: "Hard repeats; be safe on descents; use landings",
    },
  },
  {
    id: "stairStepper",
    displayName: "Stair Stepper / Climber",
    metricHints: ["level", "steps_per_min"],
    cues: {
      Z2: "Steady level; conversational",
      VO2: "Hard repeats at higher level/step rate; controlled posture",
    },
  },
  {
    id: "elliptical",
    displayName: "Elliptical",
    metricHints: ["resistance_level", "stride_rate"],
    cues: {
      Z2: "Steady easy-moderate; conversational",
      VO2: "Hard repeats; increase resistance and stride rate",
    },
  },
];

interface TestDef {
  id: string;
  name: string;
  modalitySupport: string[];
  inputs: string[];
  estimate: (payload: Record<string, unknown>) => number | null;
  recommendedRetestWeeks: number;
  instructions: string;
}

const TESTS: Record<string, TestDef> = {
  cooper12min: {
    id: "cooper12min",
    name: "Cooper 12-Min Run/Walk",
    modalitySupport: ["treadmill", "outdoorWalkRun"],
    inputs: ["distance_meters"],
    estimate({ distance_meters }) {
      const d = Number(distance_meters);
      if (!isFinite(d) || d <= 0) return null;
      return round((d - 504.9) / 44.73, 1);
    },
    recommendedRetestWeeks: 4,
    instructions: "Warm up 10-15 min easy. Cover as much distance as possible in 12:00 at a hard sustainable effort. Record distance.",
  },
  run1_5mile: {
    id: "run1_5mile",
    name: "1.5-Mile Run Test",
    modalitySupport: ["treadmill", "outdoorWalkRun"],
    inputs: ["time_minutes"],
    estimate({ time_minutes }) {
      const t = Number(time_minutes);
      if (!isFinite(t) || t <= 0) return null;
      return round(3.5 + (483 / t), 1);
    },
    recommendedRetestWeeks: 4,
    instructions: "Warm up 10-15 min easy. Run 1.5 miles as fast as you can sustain. Record total time.",
  },
  rockport1mileWalk: {
    id: "rockport1mileWalk",
    name: "Rockport 1-Mile Walk Test",
    modalitySupport: ["treadmill", "outdoorWalkRun", "walkingPad"],
    inputs: ["time_minutes", "hr_end_bpm", "age", "sex", "weight_kg_or_lb"],
    estimate({ time_minutes, hr_end_bpm, age, sex, weight_kg_or_lb }) {
      const t = Number(time_minutes);
      const hr = Number(hr_end_bpm);
      const a = Number(age);
      const w = Number(weight_kg_or_lb);
      if (![t, hr, a, w].every(v => isFinite(v) && v > 0)) return null;
      const sexM = (String(sex).toUpperCase() === "M") ? 1 : 0;
      const weightLb = (w < 200) ? lbsFromKg(w) : w;
      const vo2 = 132.853 - (0.0769 * weightLb) - (0.3877 * a) + (6.315 * sexM) - (3.2649 * t) - (0.1565 * hr);
      return round(vo2, 1);
    },
    recommendedRetestWeeks: 6,
    instructions: "Walk 1 mile as fast as possible without jogging. Record time and heart rate immediately at finish.",
  },
  queensCollegeStep: {
    id: "queensCollegeStep",
    name: "Queens College 3-Min Step Test",
    modalitySupport: ["stairs", "stairStepper"],
    inputs: ["hr_15sec_post_bpm", "sex"],
    estimate({ hr_15sec_post_bpm, sex }) {
      const hr = Number(hr_15sec_post_bpm);
      if (!isFinite(hr) || hr <= 0) return null;
      const isMale = (String(sex).toUpperCase() === "M");
      const vo2 = isMale ? (111.33 - 0.42 * hr) : (65.81 - 0.1847 * hr);
      return round(vo2, 1);
    },
    recommendedRetestWeeks: 6,
    instructions: "Step up/down for 3 minutes at a steady cadence (standard step height). Measure HR immediately after per protocol and enter BPM.",
  },
};
export function listModalities() {
  return MODALITIES.map(m => ({ id: m.id, displayName: m.displayName, metricHints: m.metricHints }));
}
export function getModality(id: string): Modality {
  return MODALITIES.find(m => m.id === id) || MODALITIES.find(m => m.id === "outdoorWalkRun")!;
}
export function pickModality(equipmentIds: string[] = []): string {
  const priority = [
    "bike", "assaultBike", "treadmill", "rower", "stairStepper", "elliptical", "outdoorWalkRun", "walkingPad", "stairs",
  ];
  for (const id of priority) {
    if (equipmentIds.includes(id)) return id;
  }
  return "outdoorWalkRun";
}
export function listTests() {
  return Object.values(TESTS).map(t => ({
    id: t.id,
    name: t.name,
    modalitySupport: t.modalitySupport,
    inputs: t.inputs,
    recommendedRetestWeeks: t.recommendedRetestWeeks,
  }));
}
export function runTest(testId: string, payload: Record<string, unknown>) {
  const test = TESTS[testId];
  if (!test) throw new HttpError(400, "Unknown test.");
  const estimatedVo2 = test.estimate(payload);
  return {
    testId,
    name: test.name,
    estimatedVo2,
    recommendedRetestWeeks: test.recommendedRetestWeeks,
    instructions: test.instructions,
  };
}
export function buildZones({
  hrMax, hrRest, vt1Hr, vt2Hr,
}: {
  hrMax: number | null;
  hrRest: number | null;
  vt1Hr?: number | null;
  vt2Hr?: number | null;
}) {
  return {
    Z2: intensityTargets({ hrMax, hrRest, zone: "Z2", vt1Hr, vt2Hr }),
    TEMPO: intensityTargets({ hrMax, hrRest, zone: "TEMPO", vt1Hr, vt2Hr }),
    VO2: intensityTargets({ hrMax, hrRest, zone: "VO2", vt1Hr, vt2Hr }),
  };
}

function makeVO2Session({ modalityId, week, hrMax, hrRest, vt1Hr, vt2Hr }: { modalityId: string; week: number; hrMax: number | null; hrRest: number | null; vt1Hr?: number | null; vt2Hr?: number | null }) {
  const modality = getModality(modalityId);
  const zones = buildZones({ hrMax, hrRest, vt1Hr, vt2Hr });
  const deload = (week % 4 === 0);
  const reps = clamp(4 + Math.floor((week - 1) / 4), 4, 6);
  const finalReps = deload ? Math.max(3, reps - 1) : reps;

  return {
    type: "VO2_HIIT",
    title: `VO2 Intervals (${finalReps}x4:00)`,
    modality: modality.displayName,
    modalityId,
    targets: {
      interval: zones.VO2,
      recovery: zones.Z2,
    },
    structure: {
      warmupMin: deload ? 8 : 10,
      intervals: { reps: finalReps, workMin: 4, recoveryMin: 3 },
      cooldownMin: deload ? 5 : 6,
    },
    cues: {
      interval: modality.cues.VO2 || "Hard repeatable effort",
      recovery: modality.cues.Z2 || "Easy recovery",
    },
    metricHints: modality.metricHints,
    notes: [
      "Hard intervals should be repeatable--don't sprint the first rep.",
      "If you can't hold the target on 2+ reps, reduce effort slightly next session.",
    ],
  };
}

function makeZ2Session({ modalityId, week, hrMax, hrRest, vt1Hr, vt2Hr }: { modalityId: string; week: number; hrMax: number | null; hrRest: number | null; vt1Hr?: number | null; vt2Hr?: number | null }) {
  const modality = getModality(modalityId);
  const zones = buildZones({ hrMax, hrRest, vt1Hr, vt2Hr });
  const deload = (week % 4 === 0);
  const base = 30;
  const add = Math.floor((week - 1) / 2) * 5;
  let durationMin = clamp(base + add, 30, 60);
  if (deload) durationMin = Math.max(25, durationMin - 10);

  return {
    type: "Z2_BASE",
    title: `Zone 2 Base (${durationMin}min)`,
    modality: modality.displayName,
    modalityId,
    targets: { steady: zones.Z2 },
    structure: { warmupMin: 5, steadyMin: durationMin, cooldownMin: 3 },
    cues: { steady: modality.cues.Z2 || "Easy steady pace" },
    metricHints: modality.metricHints,
    notes: [
      "Keep it easy--this is base volume, not a test.",
      "If lifting fatigue is high, pick the lowest-impact option you have.",
    ],
  };
}

function makeTempoSession({ modalityId, week, hrMax, hrRest, vt1Hr, vt2Hr }: { modalityId: string; week: number; hrMax: number | null; hrRest: number | null; vt1Hr?: number | null; vt2Hr?: number | null }) {
  const modality = getModality(modalityId);
  const zones = buildZones({ hrMax, hrRest, vt1Hr, vt2Hr });
  const deload = (week % 4 === 0);
  const tempoMin = deload ? 12 : clamp(15 + Math.floor((week - 1) / 3) * 5, 15, 30);

  return {
    type: "TEMPO",
    title: `Tempo (${tempoMin}min)`,
    modality: modality.displayName,
    modalityId,
    targets: { steady: zones.TEMPO },
    structure: { warmupMin: 10, steadyMin: tempoMin, cooldownMin: 6 },
    cues: { steady: modality.cues.TEMPO || "Comfortably hard steady effort" },
    metricHints: modality.metricHints,
    notes: [
      "Tempo is controlled--should NOT feel like VO2 intervals.",
      "If you're cooked from lifting, swap tempo for Zone 2.",
    ],
  };
}

function estimateWeeksToGoal(currentVo2: number | null, goalVo2: number | null): number {
  const gap = Math.max(0, (goalVo2 ?? 0) - (currentVo2 ?? 0));
  if (gap <= 2) return 8;
  if (gap <= 5) return 12;
  if (gap <= 8) return 16;
  return 20;
}

interface GenerateProgramParams {
  currentVo2: number | null;
  goalVo2: number | null;
  daysPerWeek?: number;
  equipment?: string[];
  preferModalityId?: string | null;
  hrMax?: number | null;
  hrRest?: number | null;
  weeks?: number | null;
  // Task #344 — when the athlete has measured ventilatory thresholds
  // (typically from a confirmed VO2max lab upload), thread them through
  // every generated session so the prescribed HR / pace bands are
  // anchored on real physiology instead of % HRmax.
  vt1Hr?: number | null;
  vt2Hr?: number | null;
}
export function generateVo2Program({
  currentVo2,
  goalVo2,
  daysPerWeek = 4,
  equipment = [],
  preferModalityId = null,
  hrMax = null,
  hrRest = null,
  weeks = null,
  vt1Hr = null,
  vt2Hr = null,
}: GenerateProgramParams) {
  const planWeeks = weeks || estimateWeeksToGoal(currentVo2, goalVo2);
  const modalityId = preferModalityId && equipment.includes(preferModalityId)
    ? preferModalityId
    : pickModality(equipment);

  const wantTempo = daysPerWeek >= 6;
  const hiitPerWeek = (daysPerWeek >= 5) ? 2 : 1;

  const program = [];

  for (let w = 1; w <= planWeeks; w++) {
    const sessions = [];
    sessions.push(makeZ2Session({ modalityId, week: w, hrMax, hrRest, vt1Hr, vt2Hr }));
    sessions.push(makeVO2Session({ modalityId, week: w, hrMax, hrRest, vt1Hr, vt2Hr }));
    sessions.push(makeZ2Session({ modalityId, week: w, hrMax, hrRest, vt1Hr, vt2Hr }));

    if (daysPerWeek >= 4) {
      sessions.push(makeZ2Session({ modalityId, week: w, hrMax, hrRest, vt1Hr, vt2Hr }));
    }

    if (hiitPerWeek === 2) {
      sessions.push(makeVO2Session({ modalityId, week: w, hrMax, hrRest, vt1Hr, vt2Hr }));
    }

    if (wantTempo) {
      sessions.push(makeTempoSession({ modalityId, week: w, hrMax, hrRest, vt1Hr, vt2Hr }));
    }

    program.push({
      week: w,
      deload: (w % 4 === 0),
      sessions: sessions.slice(0, daysPerWeek),
      retestSuggestion: (w % 4 === 0) ? "Consider retesting VO2 this week" : null,
    });
  }

  return {
    meta: {
      currentVo2,
      goalVo2,
      daysPerWeek,
      weeks: planWeeks,
      modalityId,
      modality: getModality(modalityId).displayName,
      intensityMethod: (hrMax && hrRest) ? "HRR + RPE" : (hrMax ? "HRmax% + RPE" : "RPE"),
    },
    program,
  };
}
