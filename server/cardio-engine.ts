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

function intensityTargets({ hrMax, hrRest, zone }: { hrMax: number | null; hrRest: number | null; zone: string }) {
  const map: Record<string, { hrr: [number, number]; hrMaxPct: [number, number]; rpe: typeof RPE_BANDS.Z2 }> = {
    Z2: { hrr: [0.60, 0.75], hrMaxPct: [0.65, 0.80], rpe: RPE_BANDS.Z2 },
    TEMPO: { hrr: [0.75, 0.85], hrMaxPct: [0.80, 0.88], rpe: RPE_BANDS.TEMPO },
    VO2: { hrr: [0.80, 0.90], hrMaxPct: [0.85, 0.95], rpe: RPE_BANDS.VO2 },
  };

  const cfg = map[zone] || map.Z2;

  return {
    rpe: cfg.rpe,
    hrMaxPct: hrMax ? { min: cfg.hrMaxPct[0], max: cfg.hrMaxPct[1] } : null,
    hrBpmFromHrMax: hrMax
      ? { min: hrMaxPctBpm({ hrMax, pct: cfg.hrMaxPct[0] }), max: hrMaxPctBpm({ hrMax, pct: cfg.hrMaxPct[1] }) }
      : null,
    hrBpmFromHrr: (hrMax && hrRest)
      ? { min: hrrBpm({ hrMax, hrRest, intensity: cfg.hrr[0] }), max: hrrBpm({ hrMax, hrRest, intensity: cfg.hrr[1] }) }
      : null,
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
  if (!test) throw new Error(`Unknown test: ${testId}`);
  const estimatedVo2 = test.estimate(payload);
  return {
    testId,
    name: test.name,
    estimatedVo2,
    recommendedRetestWeeks: test.recommendedRetestWeeks,
    instructions: test.instructions,
  };
}

export function buildZones({ hrMax, hrRest }: { hrMax: number | null; hrRest: number | null }) {
  return {
    Z2: intensityTargets({ hrMax, hrRest, zone: "Z2" }),
    TEMPO: intensityTargets({ hrMax, hrRest, zone: "TEMPO" }),
    VO2: intensityTargets({ hrMax, hrRest, zone: "VO2" }),
  };
}

function makeVO2Session({ modalityId, week, hrMax, hrRest }: { modalityId: string; week: number; hrMax: number | null; hrRest: number | null }) {
  const modality = getModality(modalityId);
  const zones = buildZones({ hrMax, hrRest });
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

function makeZ2Session({ modalityId, week, hrMax, hrRest }: { modalityId: string; week: number; hrMax: number | null; hrRest: number | null }) {
  const modality = getModality(modalityId);
  const zones = buildZones({ hrMax, hrRest });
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

function makeTempoSession({ modalityId, week, hrMax, hrRest }: { modalityId: string; week: number; hrMax: number | null; hrRest: number | null }) {
  const modality = getModality(modalityId);
  const zones = buildZones({ hrMax, hrRest });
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
    sessions.push(makeZ2Session({ modalityId, week: w, hrMax, hrRest }));
    sessions.push(makeVO2Session({ modalityId, week: w, hrMax, hrRest }));
    sessions.push(makeZ2Session({ modalityId, week: w, hrMax, hrRest }));

    if (daysPerWeek >= 4) {
      sessions.push(makeZ2Session({ modalityId, week: w, hrMax, hrRest }));
    }

    if (hiitPerWeek === 2) {
      sessions.push(makeVO2Session({ modalityId, week: w, hrMax, hrRest }));
    }

    if (wantTempo) {
      sessions.push(makeTempoSession({ modalityId, week: w, hrMax, hrRest }));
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
