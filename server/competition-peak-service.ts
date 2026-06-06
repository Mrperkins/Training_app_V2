/**
 * server/competition-peak-service.ts
 *
 * Pure-computation competition peaking calculator. No database access.
 * Takes a competition date, sport, and an optional current date, then
 * returns a fully periodized PeriodizationPlan working backward from the
 * competition through sport-specific training phases.
 *
 * Exported surface:
 *   - generatePeakingPlan(competitionDate, sport, currentDate?) → PeriodizationPlan
 *   - PeriodizationPlan (type)
 *   - PeriodizationPhase (type)
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export type PeakingSport =
  | "powerlifting"
  | "weightlifting"
  | "bodybuilding"
  | "crossfit"
  | "other";

export interface PeriodizationPhase {
  /** Human-readable phase name, e.g. "Hypertrophy Block" */
  name: string;
  /** ISO YYYY-MM-DD */
  startDate: string;
  /** ISO YYYY-MM-DD */
  endDate: string;
  /** How many weeks out from competition this phase starts */
  weeksOut: number;
  /** Primary training focus for the phase */
  focus: string;
  /** e.g. "65–75%" */
  intensityRange: string;
  /** e.g. "High (18–24 sets/muscle/week)" */
  volumeDescriptor: string;
  /** Key exercises or modalities to prioritise during this phase */
  keyExercises: string[];
  /** Plain-language weekly prescription */
  weeklyPrescription: string;
  /** Nutrition guidance specific to this phase */
  nutritionNotes: string;
}

export interface PeriodizationPlan {
  sport: PeakingSport;
  competitionDate: string;
  generatedAt: string;
  totalWeeks: number;
  phases: PeriodizationPhase[];
  /** High-level note about the plan structure */
  planSummary: string;
}

// ─── Date utilities ───────────────────────────────────────────────────────────

function parseIso(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

function addWeeks(date: Date, weeks: number): Date {
  return addDays(date, weeks * 7);
}

function subtractWeeks(date: Date, weeks: number): Date {
  return addWeeks(date, -weeks);
}

function weeksBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / (7 * 86_400_000));
}

// ─── Phase builders ───────────────────────────────────────────────────────────

/**
 * Build a single phase given the competition date and the week offsets
 * (weeksOut counts DOWN from competition: week 1 = competition week).
 */
function buildPhase(
  competitionDate: Date,
  startWeekOut: number,
  endWeekOut: number,
  overrides: Omit<PeriodizationPhase, "startDate" | "endDate" | "weeksOut">
): PeriodizationPhase {
  // startWeekOut is the further-out point; endWeekOut is closer to competition
  const phaseStart = toIso(subtractWeeks(competitionDate, startWeekOut));
  const phaseEnd = toIso(addDays(subtractWeeks(competitionDate, endWeekOut - 1), -1));
  return {
    ...overrides,
    startDate: phaseStart,
    endDate: phaseEnd,
    weeksOut: startWeekOut,
  };
}

// ─── Sport-specific plan generators ──────────────────────────────────────────

function buildPowerliftingPlan(
  competitionDate: Date,
  weeksOut: number
): PeriodizationPhase[] {
  const phases: PeriodizationPhase[] = [];

  // Extended base block if > 16 weeks out
  if (weeksOut > 16) {
    phases.push(
      buildPhase(competitionDate, weeksOut, 17, {
        name: "Base / Accumulation Block",
        focus: "General strength base, work capacity, technique refinement",
        intensityRange: "60–70%",
        volumeDescriptor: "Very high (20–30 sets/week on main lifts)",
        keyExercises: ["Squat variations", "Romanian deadlift", "Pause bench", "Barbell rows"],
        weeklyPrescription:
          "4–5 training days. Emphasis on movement quality and volume accumulation. 3–5 sets × 8–12 reps on main lifts. Accessory work for weak-point development.",
        nutritionNotes:
          "Moderate caloric surplus (200–300 kcal/day). Protein ≥ 1 g/lb BW. Carb periodisation around training days.",
      })
    );
  }

  // Hypertrophy block: weeks 12–9 (or compressed if < 12 weeks)
  const hypertrophyStart = Math.min(weeksOut, 12);
  if (hypertrophyStart >= 9) {
    phases.push(
      buildPhase(competitionDate, hypertrophyStart, 9, {
        name: "Hypertrophy Block",
        focus: "Muscle cross-section, movement pattern reinforcement, volume tolerance",
        intensityRange: "65–75%",
        volumeDescriptor: "High (16–22 sets/muscle/week)",
        keyExercises: ["High-bar squat", "Paused deadlift", "Close-grip bench", "Romanian deadlift", "Leg press"],
        weeklyPrescription:
          "4 training days (U/L or PPL). Main lifts: 3–4 sets × 8–12 reps. Accessories: 2–3 sets × 10–15 reps. Deload at end of block if cumulative fatigue is high.",
        nutritionNotes:
          "Caloric surplus of 200–400 kcal/day. High carbohydrate intake on training days. Creatine monohydrate 3–5 g/day throughout.",
      })
    );
  }

  // Strength block: weeks 8–5
  const strengthStart = Math.min(hypertrophyStart - 1, 8);
  if (strengthStart >= 5) {
    phases.push(
      buildPhase(competitionDate, strengthStart, 5, {
        name: "Strength Block",
        focus: "Force production, competition movement specificity, intensity ramp",
        intensityRange: "75–85%",
        volumeDescriptor: "Moderate (12–16 sets/week on main lifts)",
        keyExercises: [
          "Competition-stance squat",
          "Conventional / sumo deadlift",
          "Competition-grip bench",
          "Pause squats at 70%",
        ],
        weeklyPrescription:
          "3–4 training days. Main lifts: 4–5 sets × 4–6 reps. Reduce accessory volume by ~30% vs hypertrophy block. Track RPE — keep top sets at RPE 8.",
        nutritionNotes:
          "Maintenance to slight surplus. Prioritise performance-day nutrition: 1–2 g carbs/lb BW on training days. Begin practising competition-day meal timing.",
      })
    );
  }

  // Peaking block: weeks 4–2
  phases.push(
    buildPhase(competitionDate, 4, 2, {
      name: "Peaking Block",
      focus: "Neural potentiation, technique under near-maximal load, fatigue management",
      intensityRange: "85–97%",
      volumeDescriptor: "Low (6–10 working sets/week per main lift)",
      keyExercises: [
        "Competition squat (no variations)",
        "Competition deadlift (no variations)",
        "Competition bench (no variations)",
        "Speed / contrast sets at 70%",
      ],
      weeklyPrescription:
        "3 training days. Main lifts only: 4–6 sets × 1–3 reps, mostly singles and doubles above 90% by week 3. No new accessory movements. Sleep 8–9 hours.",
      nutritionNotes:
        "Maintain bodyweight if in-class, or begin controlled cut if needed (≤1 lb/week). High carb days around every training session. Sodium control if cutting water weight.",
    })
  );

  // Peak / competition week: week 1
  phases.push(
    buildPhase(competitionDate, 1, 1, {
      name: "Peak Week",
      focus: "Final openers, CNS freshness, logistics and mental preparation",
      intensityRange: "50–90% (openers only)",
      volumeDescriptor: "Very low (2–3 heavy singles total)",
      keyExercises: ["Opener squat (90–93% of best)", "Opener bench", "Opener deadlift"],
      weeklyPrescription:
        "Mon–Tue: light technique work at 50–60%. Wed: opener day — 1 single per lift at planned opener. Thu–Fri: complete rest or light mobility. Weigh-in Saturday; compete Sunday (adjust to actual schedule).",
      nutritionNotes:
        "If cutting: rehydrate + refeed 24 h post weigh-in. Carb load 600–800 g/day for 2 days before. Competition morning: familiar high-carb meal 2–3 h before. Bring intra-meet snacks (rice cakes, gels).",
    })
  );

  return phases;
}

function buildWeightliftingPlan(
  competitionDate: Date,
  weeksOut: number
): PeriodizationPhase[] {
  const phases: PeriodizationPhase[] = [];

  if (weeksOut > 16) {
    phases.push(
      buildPhase(competitionDate, weeksOut, 13, {
        name: "General Physical Preparedness",
        focus: "Overhead strength, positional drills, posterior chain development",
        intensityRange: "60–72%",
        volumeDescriptor: "High (daily training, 4–6 sessions/week)",
        keyExercises: [
          "Overhead squat",
          "Snatch pull",
          "Clean deadlift",
          "Press variations",
          "Front squat",
        ],
        weeklyPrescription:
          "5–6 days/week. Technical drilling 30 min/session. Back squat for leg strength. Snatch and clean & jerk at submaximal loads (70–75%).",
        nutritionNotes:
          "Modest surplus for strength and muscle gains. High protein (1–1.2 g/lb). Complex carbs throughout day to fuel multiple daily sessions.",
      })
    );
  }

  const intensBlock = Math.min(weeksOut, 12);
  if (intensBlock >= 8) {
    phases.push(
      buildPhase(competitionDate, intensBlock, 8, {
        name: "Intensification Block",
        focus: "Movement precision under load, percentage-based progression on competition lifts",
        intensityRange: "75–85%",
        volumeDescriptor: "Moderate",
        keyExercises: ["Snatch", "Clean & jerk", "Pause snatch", "Front squat", "Jerk from blocks"],
        weeklyPrescription:
          "5 days/week. Snatch + clean & jerk daily at escalating percentages. Back squat 2×/week. Limit missed attempts — prioritise technical consistency.",
        nutritionNotes:
          "Maintenance calories. Match carbohydrate intake to training load. Begin monitoring bodyweight relative to competition class.",
      })
    );
  }

  phases.push(
    buildPhase(competitionDate, 7, 2, {
      name: "Competition Prep Block",
      focus: "Near-maximal singles, competition rhythm, attempt selection practice",
      intensityRange: "85–97%",
      volumeDescriptor: "Low — quality over quantity",
      keyExercises: ["Snatch singles 90–100%", "Clean & jerk singles 90–100%", "Power snatch (speed)", "Front squat"],
      weeklyPrescription:
        "4–5 days/week. At least 2 mock-meet sessions with opening attempts. Video every heavy lift. Begin narrowing attempt range for competition planning.",
      nutritionNotes:
        "Weight management priority. Controlled deficit if cutting class (≤0.5 kg/week). Maintain performance by keeping carbs high on training days.",
    })
  );

  phases.push(
    buildPhase(competitionDate, 1, 1, {
      name: "Peak Week",
      focus: "CNS activation, weight cut protocol, meet-day logistics",
      intensityRange: "70–90% (openers)",
      volumeDescriptor: "Minimal",
      keyExercises: ["Opener snatch", "Opener clean & jerk"],
      weeklyPrescription:
        "Mon: light snatch and C&J at 70–75%. Tue: opener singles. Wed: rest. Thu–Fri: minimal movement, weigh-in. Compete per meet schedule.",
      nutritionNotes:
        "If water cut: rehydrate aggressively after weigh-in (500–750 ml/h). Prioritise easily digestible carbs 90 min before lifting. Avoid new foods on meet day.",
    })
  );

  return phases;
}

function buildBodybuildingPlan(
  competitionDate: Date,
  weeksOut: number
): PeriodizationPhase[] {
  const phases: PeriodizationPhase[] = [];

  if (weeksOut > 20) {
    phases.push(
      buildPhase(competitionDate, weeksOut, 17, {
        name: "Off-Season / Muscle-Building Block",
        focus: "Hypertrophy, strength foundation, aesthetic development",
        intensityRange: "65–80%",
        volumeDescriptor: "Very high (16–24 sets/muscle group/week)",
        keyExercises: [
          "Compound movements (squat, deadlift, bench, row)",
          "Isolation accessories",
          "Specialisation work for lagging muscle groups",
        ],
        weeklyPrescription:
          "4–5 training days. Push/pull/legs or body-part split. Progressive overload every 1–2 weeks. Rest 60–90 s between sets.",
        nutritionNotes:
          "Controlled surplus of 250–400 kcal/day. Track macros weekly. Protein 0.9–1.1 g/lb LBM. Prioritise whole foods.",
      })
    );
  }

  const prepStart = Math.min(weeksOut, 16);
  if (prepStart >= 8) {
    phases.push(
      buildPhase(competitionDate, prepStart, 8, {
        name: "Contest Prep — Fat Loss Phase",
        focus: "Lean tissue preservation, progressive caloric deficit, cardiovascular conditioning",
        intensityRange: "65–80%",
        volumeDescriptor: "High (maintain stimulus to preserve muscle)",
        keyExercises: [
          "Compound lifts (maintained loads)",
          "High-rep isolation work",
          "Steady-state cardio 30–45 min",
          "HIIT 2×/week",
        ],
        weeklyPrescription:
          "5 training days: 4 strength + 1 arms/weak points. Add 20–30 min cardio 5×/week. Do not drastically reduce training loads — fatigue management is key.",
        nutritionNotes:
          "500–750 kcal/day deficit. Protein 1.1–1.3 g/lb LBM. Weekly refeed day (150–200% carbs). Track weight 3–4×/week; adjust calories if progress stalls >2 weeks.",
      })
    );
  }

  phases.push(
    buildPhase(competitionDate, 7, 2, {
      name: "Pre-Contest Phase",
      focus: "Conditioning sharpening, posing practice, water and sodium management",
      intensityRange: "60–75%",
      volumeDescriptor: "Moderate-low (fatigue management priority)",
      keyExercises: [
        "Lighter compound movements",
        "High-rep pump training",
        "Posing practice 2×/day",
        "Light cardio (daily steps)",
      ],
      weeklyPrescription:
        "4 training days. Reduce training intensity slightly to aid recovery and conditioning. Add 15–20 min posing practice twice daily. Begin stage-presence rehearsal.",
      nutritionNotes:
        "Calories at 200–300 kcal deficit. Cut sodium to < 1 g/day in final week. Monitor water retention. Introduce moderate diuretic foods (asparagus, dandelion tea) if needed.",
    })
  );

  phases.push(
    buildPhase(competitionDate, 1, 1, {
      name: "Peak Week — Depletion & Carb Load",
      focus: "Muscle glycogen supercompensation, vascularity, stage-ready conditioning",
      intensityRange: "50–70%",
      volumeDescriptor: "Low (depletion workout only)",
      keyExercises: [
        "Full-body depletion session (Mon)",
        "Light pump work (Wed)",
        "Posing practice daily",
      ],
      weeklyPrescription:
        "Mon: full-body depletion (high reps, low rest). Tue–Wed: low carb, moderate protein, low fat. Thu–Fri: carb load (complex carbs, 3–5 g/lb LBM/day). Sat: final check (pump, tan, suit). Show day: backstage pump-up sets.",
      nutritionNotes:
        "Depletion phase (Mon–Wed): carbs < 50 g/day, protein high. Carb load phase (Thu–Fri): carbs 3–5 g/lb LBM from rice, oats, sweet potato. Limit dietary fat to < 20 g during carb load. Distilled water to 1 L/day in final 24 h if needed.",
    })
  );

  return phases;
}

function buildCrossfitPlan(
  competitionDate: Date,
  weeksOut: number
): PeriodizationPhase[] {
  const phases: PeriodizationPhase[] = [];

  if (weeksOut > 16) {
    phases.push(
      buildPhase(competitionDate, weeksOut, 13, {
        name: "General Fitness Base",
        focus: "Aerobic base, skill acquisition, structural balance",
        intensityRange: "60–75%",
        volumeDescriptor: "High volume, low intensity",
        keyExercises: [
          "Long aerobic pieces (row, bike, run)",
          "Gymnastics skill work (pull-ups, HSPUs, muscle-ups)",
          "Olympic lifting technique",
          "Assault bike intervals",
        ],
        weeklyPrescription:
          "5–6 sessions/week. Blend of strength + metcon + skill. Keep metcon intensity moderate — Zone 2–3. One long aerobic session per week (20–30 min steady state).",
        nutritionNotes:
          "Maintenance to moderate surplus. High carb to fuel training volume. Hydration focus: 0.5 oz/lb BW per day + electrolytes around sessions.",
      })
    );
  }

  const strengthBlock = Math.min(weeksOut, 12);
  if (strengthBlock >= 8) {
    phases.push(
      buildPhase(competitionDate, strengthBlock, 8, {
        name: "Strength & Skills Block",
        focus: "1–3 RM improvements, competition movement proficiency",
        intensityRange: "75–90% on barbell work",
        volumeDescriptor: "Moderate barbell volume, maintained metcon intensity",
        keyExercises: [
          "Back squat 5×3",
          "Strict press",
          "Snatch + clean & jerk",
          "Chest-to-bar pull-ups",
          "Bar muscle-ups",
        ],
        weeklyPrescription:
          "5 days/week. 2 strength-focused days (heavy barbell + gymnastics). 3 mixed metcon days. One benchmark WOD per week to track fitness. Keep metcons at competition pace.",
        nutritionNotes:
          "Slight caloric surplus on heavy days (+200–300 kcal). Intra-workout carbs for sessions > 60 min (20–40 g/h). Post-workout protein within 30 min.",
      })
    );
  }

  phases.push(
    buildPhase(competitionDate, 7, 2, {
      name: "Competition Conditioning Block",
      focus: "Event-specific fitness, pacing strategy, recovery optimisation",
      intensityRange: "85–100% (competition simulation)",
      volumeDescriptor: "Moderate — quality over quantity",
      keyExercises: [
        "Competition-standard benchmark WODs",
        "Heavy singles/doubles on barbell",
        "Gymnastics under fatigue",
        "Short, high-intensity interval work",
      ],
      weeklyPrescription:
        "4–5 sessions/week. At least 2 full-speed competition simulations. Practise transitions between modalities. Begin scaling strategy review. Sleep 8–9 h.",
      nutritionNotes:
        "Maintenance calories. High carbohydrate intake (3–5 g/lb) on event-simulation days. Sleep and recovery nutrition become paramount.",
    })
  );

  phases.push(
    buildPhase(competitionDate, 1, 1, {
      name: "Taper Week",
      focus: "Freshness, CNS recovery, logistics",
      intensityRange: "60–80% (short, sharp pieces)",
      volumeDescriptor: "Very low (50–60% of normal volume)",
      keyExercises: [
        "Short primer WODs (< 10 min)",
        "Light barbell activation",
        "Mobility and recovery work",
      ],
      weeklyPrescription:
        "Mon–Tue: short, high-intensity primer pieces (< 10 min). Wed: skills and mobility only. Thu: rest or light walk. Fri: event-day logistics and sleep. Compete on weekend.",
      nutritionNotes:
        "Carb load 2 days before: 4–5 g/lb BW from complex carbs. Hydrate well. Familiar foods only. Competition-day breakfast: 1.5–2 g/lb BW carbs 2–3 h before. Keep intra-event nutrition tested and rehearsed.",
    })
  );

  return phases;
}

function buildGenericPlan(
  competitionDate: Date,
  weeksOut: number
): PeriodizationPhase[] {
  const phases: PeriodizationPhase[] = [];

  if (weeksOut > 14) {
    phases.push(
      buildPhase(competitionDate, weeksOut, 11, {
        name: "Foundation Block",
        focus: "Base fitness, work capacity, technical fundamentals",
        intensityRange: "60–72%",
        volumeDescriptor: "High",
        keyExercises: [
          "Sport-specific movement patterns",
          "Compound strength work",
          "Aerobic conditioning",
        ],
        weeklyPrescription:
          "4–5 training days. High volume at low-moderate intensity. Prioritise movement quality and consistency.",
        nutritionNotes:
          "Slight surplus or maintenance depending on body composition goals. Focus on protein (0.9–1.1 g/lb BW) and consistent meal timing.",
      })
    );
  }

  const strengthStart = Math.min(weeksOut, 10);
  if (strengthStart >= 6) {
    phases.push(
      buildPhase(competitionDate, strengthStart, 6, {
        name: "Strength & Specific Block",
        focus: "Sport-specific strength, performance peak preparation",
        intensityRange: "75–87%",
        volumeDescriptor: "Moderate",
        keyExercises: [
          "Primary competition movements",
          "Strength compound lifts",
          "Speed and power work",
        ],
        weeklyPrescription:
          "4 training days. Increase loading on key movements. Reduce general accessory volume. Introduce competition-specific scenarios.",
        nutritionNotes:
          "Maintenance calories. Fine-tune meal timing for training performance. Begin hydration strategy practice.",
      })
    );
  }

  phases.push(
    buildPhase(competitionDate, 5, 2, {
      name: "Peaking Block",
      focus: "Near-maximal efforts, fatigue dissipation, competition preparation",
      intensityRange: "85–97%",
      volumeDescriptor: "Low",
      keyExercises: [
        "Competition attempts / simulations",
        "Specific warm-up protocols",
      ],
      weeklyPrescription:
        "3 training days. Quality over quantity. Run at least one full competition simulation. Refine logistics, warm-up timing, and mental preparation.",
      nutritionNotes:
        "Maintain bodyweight. Avoid drastic dietary changes. Practise competition-day nutrition protocol.",
    })
  );

  phases.push(
    buildPhase(competitionDate, 1, 1, {
      name: "Taper / Competition Week",
      focus: "CNS freshness, final prep, mental readiness",
      intensityRange: "50–75%",
      volumeDescriptor: "Very low",
      keyExercises: ["Activation work", "Light sport-specific movement"],
      weeklyPrescription:
        "2 short sessions early in the week. 2–3 full rest days before event. Prioritise sleep and familiar routine.",
      nutritionNotes:
        "High-carb diet 2 days before. Familiar foods only. Pre-event meal 2–3 h before with tested foods. Electrolytes and hydration.",
    })
  );

  return phases;
}

// ─── Condensed plan for < 4 weeks out ────────────────────────────────────────

function buildCondensedPlan(
  competitionDate: Date,
  weeksOut: number
): PeriodizationPhase[] {
  if (weeksOut <= 0) {
    return [
      buildPhase(competitionDate, 1, 1, {
        name: "Immediate Competition Prep",
        focus: "Openers, logistics, and rest",
        intensityRange: "50–85%",
        volumeDescriptor: "Minimal",
        keyExercises: ["Opening attempts only"],
        weeklyPrescription:
          "1–2 short activation sessions. Complete rest 48 h before competition. Focus on sleep, nutrition, and mental preparation.",
        nutritionNotes:
          "Carb load 2 days before. Stay hydrated. Competition-morning: familiar high-carb meal 2–3 h before.",
      }),
    ];
  }

  const phases: PeriodizationPhase[] = [];

  if (weeksOut >= 2) {
    phases.push(
      buildPhase(competitionDate, weeksOut, 2, {
        name: "Condensed Peaking",
        focus: "Maintain fitness, reduce fatigue, practise openers",
        intensityRange: "80–92%",
        volumeDescriptor: "Low",
        keyExercises: [
          "Opening attempts on primary lifts/events",
          "Light accessory work",
          "Mobility and recovery",
        ],
        weeklyPrescription:
          "3 sessions total. Session 1: moderate intensity, feel the weight. Session 2: planned openers. Session 3: light activation only.",
        nutritionNotes:
          "Maintain bodyweight. High carbs on training days. Begin carb loading 48 h before competition.",
      })
    );
  }

  phases.push(
    buildPhase(competitionDate, 1, 1, {
      name: "Final Prep Week",
      focus: "CNS freshness and confidence",
      intensityRange: "50–70%",
      volumeDescriptor: "Minimal",
      keyExercises: ["Light activation only"],
      weeklyPrescription:
        "2 days of light activation (Mon and Wed). Full rest Thu–Fri before weekend competition.",
      nutritionNotes:
        "Carb load 2 days before event. Hydrate consistently. Familiar foods only — no dietary experiments.",
    })
  );

  return phases;
}

// ─── Plan summary helpers ─────────────────────────────────────────────────────

function buildSummary(sport: PeakingSport, weeksOut: number, phaseCount: number): string {
  if (weeksOut < 4) {
    return `Short-notice plan: with only ${weeksOut} week(s) until competition, the focus is entirely on maintaining fitness, reducing fatigue, and nailing your openers. There is no time to build new fitness — the goal is to arrive fresh and confident.`;
  }
  const sportLabel: Record<PeakingSport, string> = {
    powerlifting: "powerlifting",
    weightlifting: "Olympic weightlifting",
    bodybuilding: "physique competition",
    crossfit: "CrossFit competition",
    other: "competition",
  };
  return `${phaseCount}-phase ${sportLabel[sport]} peaking plan over ${weeksOut} weeks. The plan works backward from competition day, progressing from high-volume base work through progressive intensification, a low-volume peaking block, and a tapered competition week. Adjust loads based on daily readiness scores and RPE feedback.`;
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * Generates a periodization plan working backward from the competition date.
 *
 * @param competitionDate - ISO YYYY-MM-DD string for the competition date.
 * @param sport           - One of "powerlifting" | "weightlifting" | "bodybuilding" | "crossfit" | "other".
 * @param currentDate     - Optional ISO YYYY-MM-DD override for "today" (defaults to now).
 * @returns               PeriodizationPlan with sport-specific phases.
 */
export function generatePeakingPlan(
  competitionDate: string,
  sport: string,
  currentDate?: string
): PeriodizationPlan {
  const compDate = parseIso(competitionDate);
  const now = currentDate ? parseIso(currentDate) : new Date();
  const todayIso = toIso(now);

  // Normalise sport string to a known type
  const normalisedSport: PeakingSport = (
    ["powerlifting", "weightlifting", "bodybuilding", "crossfit", "other"] as PeakingSport[]
  ).includes(sport as PeakingSport)
    ? (sport as PeakingSport)
    : "other";

  const totalWeeks = Math.max(0, weeksBetween(now, compDate));

  let phases: PeriodizationPhase[];

  if (totalWeeks < 4) {
    // Condensed plan — not enough time for full periodization
    phases = buildCondensedPlan(compDate, totalWeeks);
  } else {
    switch (normalisedSport) {
      case "powerlifting":
        phases = buildPowerliftingPlan(compDate, totalWeeks);
        break;
      case "weightlifting":
        phases = buildWeightliftingPlan(compDate, totalWeeks);
        break;
      case "bodybuilding":
        phases = buildBodybuildingPlan(compDate, totalWeeks);
        break;
      case "crossfit":
        phases = buildCrossfitPlan(compDate, totalWeeks);
        break;
      default:
        phases = buildGenericPlan(compDate, totalWeeks);
    }
  }

  // Filter phases to only include those that haven't fully passed yet
  // (i.e. their endDate >= today), so the returned plan is always relevant.
  const relevantPhases = phases.filter((p) => p.endDate >= todayIso);

  return {
    sport: normalisedSport,
    competitionDate,
    generatedAt: todayIso,
    totalWeeks,
    phases: relevantPhases,
    planSummary: buildSummary(normalisedSport, totalWeeks, relevantPhases.length),
  };
}
