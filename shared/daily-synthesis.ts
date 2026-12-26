// Unified Daily Synthesis — the cross-domain "one plan" engine.
//
// Every other domain in VOLT already produces its own signal in isolation:
// readiness (HRV × ACWR), energy availability, pain triage, sleep, menstrual
// cycle phase, and circadian (shift-work) load. Historically each of those
// surfaced its own card/alert and the athlete (or coach) had to mentally fuse
// them. This module is the fusion layer: a single PURE function that takes the
// already-computed signals and emits ONE compound recommendation spanning
// training load, nutrition, recovery, and hydration — plus a human headline.
//
// Pure + dependency-free so it lives in `shared/` and can be unit-tested and
// reused on both server and client. The server service
// (`server/daily-synthesis-service.ts`) is responsible for gathering the
// signals from the existing engines and persisting the result.

export type ReadinessVerdict = "green" | "caution" | "stop" | "unknown";
export type EATier = "optimal" | "reduced" | "low_clinical" | "insufficient_data";
export type PainOutcome = "train_around" | "reduce_load" | "rest" | "see_professional";
export type CyclePhase = "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown";
export type CircadianSeverity = "none" | "mild" | "severe";

/** The fully-normalized signal bundle the synthesizer consumes. */
export interface DailySynthesisSignals {
  /** A "yes" on the PAR-Q+ health screen that nobody has cleared. Outranks every other signal. */
  medicalClearancePending?: boolean;
  readinessVerdict: ReadinessVerdict;
  readinessReasons: string[];
  acwr: number | null;
  /** Null when no EA snapshot exists yet. */
  eaTier: EATier | null;
  /** The athlete's active pathway (fatLoss, hypertrophy, recomp, rehab, …). */
  pathway: string | null;
  /** Most severe currently-active pain outcome, or null. */
  painOutcome: PainOutcome | null;
  painLocationLabel: string | null;
  /** Replacement modalities the pain plan recommended (rest/see_professional). */
  painAlternativeModalities: string[];
  /** Only present when the athlete opted into cycle tracking. */
  cyclePhase: CyclePhase | null;
  circadianSeverity: CircadianSeverity | null;
  /** 0–100 composite sleep score from the latest night, or null. */
  sleepScore: number | null;
  daysSinceLastWorkout: number | null;
  /** True when a forced-deload window (from auto-deload) is currently active. */
  forcedDeloadActive: boolean;
  /** Today's hydration as a fraction of goal (0–1+), or null if none logged. */
  hydrationPct: number | null;
}

export type TrainingDirective = "full" | "reduce" | "deload" | "rest";
export type SynthesisPriority = "normal" | "elevated" | "high";

export interface DailySynthesis {
  /** YYYY-MM-DD the synthesis represents. */
  date: string;
  headline: string;
  priority: SynthesisPriority;
  training: {
    directive: TrainingDirective;
    /** Suggested ceiling on today's working load, as a % of normal. */
    loadPct: number;
    note: string;
  };
  nutrition: {
    /** Suggested kcal delta vs the athlete's normal target for today. */
    kcalDelta: number;
    note: string;
  };
  recovery: {
    modalities: string[];
    note: string;
    /** Concrete, ordered recovery actions auto-prescribed from the modalities
     * (audit interconnection #7) — so a "stop"/"rest" verdict produces an actual
     * session, not just advice to "take it easy". */
    session: RecoverySessionItem[];
  };
  hydration: {
    note: string;
  };
  /** Cross-domain callouts worth surfacing as chips. */
  flags: string[];
  /** The signals that drove this synthesis, echoed for transparency/debug. */
  drivers: string[];
  /**
   * What the athlete has told us today (set by the server service, not by
   * `synthesize()`): lets Today ask for the one input that would change the
   * plan instead of guessing.
   */
  inputs?: {
    checkedInToday: boolean;
    /** True when HRV/ACWR produced a verdict (wearable or logged HRV). */
    objectiveReadiness: boolean;
  };
}

export interface RecoverySessionItem {
  modality: string;
  label: string;
  durationMin: number;
  how: string;
}

// Modality key → concrete prescribed action. Drives the auto-generated recovery
// session so a readiness "stop"/"rest" verdict yields a real to-do list.
const RECOVERY_MODALITY_ACTIONS: Record<string, Omit<RecoverySessionItem, "modality">> = {
  mobility:        { label: "Mobility flow",        durationMin: 12, how: "Full-body dynamic mobility — hips, t-spine, shoulders. Easy, pain-free range." },
  breathwork:      { label: "Breathwork",           durationMin: 8,  how: "Box or 4-7-8 nasal breathing to drop into parasympathetic recovery." },
  zone2_cardio:    { label: "Zone-2 cardio",        durationMin: 25, how: "Easy nasal-breathing pace (you can hold a conversation). Walk, bike, or row." },
  sleep_hygiene:   { label: "Sleep protocol",       durationMin: 5,  how: "Set tonight up: cool, dark room, screens off 60 min before bed, consistent window." },
  low_impact:      { label: "Low-impact movement",  durationMin: 15, how: "Gentle walk, swim, or yoga — keep it symptom-soothing." },
  light_management:{ label: "Light management",     durationMin: 5,  how: "Bright light early, dim/blue-light filter in the evening to re-anchor your clock." },
  see_clinician:   { label: "See a professional",   durationMin: 0,  how: "Your symptoms warrant a licensed PT/physician — hold loaded training until cleared." },
  medical_clearance: { label: "Get cleared by a doctor", durationMin: 0, how: "Your health screen flagged something a doctor should check. Hold all exercise, including cardio, until you're cleared." },
};

/** Recovery items that are not exercise: the only ones kept while a health screen awaits clearance. */
const NON_EXERCISE_MODALITIES = new Set(["sleep_hygiene", "light_management", "medical_clearance"]);

/** Map a set of modality keys to an ordered, concrete recovery session. */
export function prescribeRecoverySession(modalities: string[]): RecoverySessionItem[] {
  const order = ["medical_clearance", "see_clinician", "mobility", "breathwork", "zone2_cardio", "low_impact", "sleep_hygiene", "light_management"];
  const seen = new Set(modalities);
  return order
    .filter((m) => seen.has(m) && RECOVERY_MODALITY_ACTIONS[m])
    .map((m) => ({ modality: m, ...RECOVERY_MODALITY_ACTIONS[m] }));
}

const PRIORITY_RANK: Record<SynthesisPriority, number> = { normal: 0, elevated: 1, high: 2 };
function maxPriority(a: SynthesisPriority, b: SynthesisPriority): SynthesisPriority {
  return PRIORITY_RANK[a] >= PRIORITY_RANK[b] ? a : b;
}

function painLabel(outcome: PainOutcome): string {
  switch (outcome) {
    case "see_professional": return "flagged for professional review";
    case "rest": return "rest prescribed";
    case "reduce_load": return "reduce load";
    case "train_around": return "training around it";
  }
}

/**
 * Fuse all domain signals into one compound daily recommendation.
 *
 * Decision order (highest-authority override first): pain →
 * forced-deload/readiness-stop → readiness-caution/reduce-load/severe-circadian
 * → green. Nutrition is driven primarily by energy availability (which now
 * matters on EVERY pathway), recovery by the training cut + sleep, hydration by
 * training load + circadian. Cycle phase nuances the notes but never overrides
 * a harder signal (pain/readiness/EA).
 */
export function synthesize(signals: DailySynthesisSignals, date: string): DailySynthesis {
  const flags: string[] = [];
  const drivers: string[] = [];
  let priority: SynthesisPriority = "normal";

  // ── Training directive ──────────────────────────────────────────────────
  let directive: TrainingDirective = "full";
  let loadPct = 100;
  let trainingNote = "You're clear to train as programmed. Push your top sets with good technique.";

  if (signals.medicalClearancePending) {
    directive = "rest";
    loadPct = 0;
    trainingNote = "Your health screen flagged something a doctor should check first. Hold all training until you're cleared.";
    priority = "high";
    flags.push("Medical clearance needed");
    drivers.push("medical:clearance");
  } else if (signals.painOutcome === "see_professional") {
    directive = "rest";
    loadPct = 0;
    trainingNote = `Pain ${signals.painLocationLabel ? `(${signals.painLocationLabel}) ` : ""}was flagged for professional review. Hold structured training until you're cleared.`;
    priority = "high";
    flags.push(`Pain ${painLabel("see_professional")}`);
    drivers.push("pain:see_professional");
  } else if (signals.painOutcome === "rest" || signals.forcedDeloadActive || signals.readinessVerdict === "stop") {
    directive = signals.painOutcome === "rest" ? "rest" : "deload";
    loadPct = signals.painOutcome === "rest" ? 0 : 70;
    const why = signals.painOutcome === "rest"
      ? `pain ${signals.painLocationLabel ? `(${signals.painLocationLabel}) ` : ""}needs rest`
      : signals.forcedDeloadActive
        ? "a forced-deload window is active"
        : "your readiness is in the Stop band";
    trainingNote = `Back off today — ${why}. ${directive === "rest" ? "Swap to gentle mobility only." : "Cap working sets at ~70% of normal load and trim volume."}`;
    priority = "high";
    if (signals.forcedDeloadActive) flags.push("Forced deload active");
    if (signals.readinessVerdict === "stop") flags.push("Readiness: Stop");
    if (signals.painOutcome === "rest") flags.push(`Pain ${painLabel("rest")}`);
    drivers.push(signals.painOutcome === "rest" ? "pain:rest" : signals.forcedDeloadActive ? "forcedDeload" : "readiness:stop");
  } else if (
    signals.painOutcome === "reduce_load" ||
    signals.readinessVerdict === "caution" ||
    signals.circadianSeverity === "severe" ||
    signals.cyclePhase === "menstrual"
  ) {
    directive = "reduce";
    loadPct = 85;
    // Cycle is the weakest of these triggers — it only sets "reduce" when no
    // pain/readiness/circadian signal already did, so it's a soft, athlete-
    // overridable autoregulation nudge (the athlete opted into cycle tracking).
    const why = signals.painOutcome === "reduce_load"
      ? `pain ${signals.painLocationLabel ? `(${signals.painLocationLabel}) ` : ""}calls for a load cut`
      : signals.readinessVerdict === "caution"
        ? "readiness is in the Caution band"
        : signals.circadianSeverity === "severe"
          ? "severe circadian load (shift/travel) blunts your output"
          : "you're in your menstrual phase, where symptoms can blunt output";
    trainingNote = `Train, but dial it back — ${why}. Aim for ~85% of normal load and stop sets 1–2 reps shy of failure.`;
    priority = maxPriority(priority, "elevated");
    if (signals.readinessVerdict === "caution") flags.push("Readiness: Caution");
    if (signals.circadianSeverity === "severe") flags.push("Severe circadian load");
    if (signals.painOutcome === "reduce_load") flags.push(`Pain: ${painLabel("reduce_load")}`);
    if (signals.painOutcome === "reduce_load") drivers.push("pain:reduce_load");
    else if (signals.readinessVerdict === "caution") drivers.push("readiness:caution");
    else if (signals.circadianSeverity === "severe") drivers.push("circadian:severe");
    else {
      flags.push("Menstrual phase");
      drivers.push("cycle:menstrual");
    }
  } else {
    drivers.push(signals.readinessVerdict === "green" ? "readiness:green" : "readiness:unknown");
    if (signals.readinessVerdict !== "green" && !signals.painOutcome) {
      // No recovery signal was measured. Don't assert "you're clear" — that
      // would be a readiness claim with nothing behind it.
      trainingNote = "No recovery data yet, so there's no adjustment — train as programmed and let how you feel guide the load.";
    }
    if (signals.painOutcome === "train_around") {
      flags.push("Training around pain");
      trainingNote += ` We've swapped exercises around your ${signals.painLocationLabel ?? "reported"} pain.`;
    }
  }

  // ── Nutrition directive (EA-led, all pathways) ──────────────────────────
  let kcalDelta = 0;
  let nutritionNote = "Hit your normal targets for today.";
  if (signals.eaTier === "low_clinical") {
    kcalDelta = 400;
    nutritionNote = "Energy availability is clinically low. Add ~400 kcal today (prioritise carbs + protein) — chronic Low-EA suppresses recovery, hormones, and adaptation.";
    flags.push("Low energy availability");
    priority = maxPriority(priority, "high");
    drivers.push("ea:low_clinical");
  } else if (signals.eaTier === "reduced") {
    kcalDelta = 200;
    nutritionNote = "Energy availability is trending sub-optimal. Nudge intake up ~200 kcal to protect recovery.";
    flags.push("EA sub-optimal");
    priority = maxPriority(priority, "elevated");
    drivers.push("ea:reduced");
  } else if (signals.pathway === "fatLoss") {
    nutritionNote = "Hold your deficit — hit your protein floor and keep calories at target.";
  } else if (directive === "deload" || directive === "rest") {
    nutritionNote = "Lower-output day. Keep protein high, ease total calories toward maintenance, and prioritise whole-food carbs to refill glycogen.";
  }
  // Cycle nuance on nutrition (follicular/late = push carbs; luteal = comfort).
  if (signals.cyclePhase === "follicular" || signals.cyclePhase === "ovulatory") {
    nutritionNote += " Cycle is in a high-tolerance window — fuel the harder sessions.";
  } else if (signals.cyclePhase === "luteal") {
    nutritionNote += " Luteal phase: a small carb bump can blunt cravings and steady energy.";
  }

  // ── Recovery directive ──────────────────────────────────────────────────
  const modalities = new Set<string>();
  let recoveryNote = "Standard recovery — keep your sleep window consistent.";
  if (signals.painAlternativeModalities.length) {
    signals.painAlternativeModalities.forEach(m => modalities.add(m));
  }
  if (directive === "rest" || directive === "deload") {
    ["mobility", "breathwork", "zone2_cardio"].forEach(m => modalities.add(m));
    recoveryNote = "Use today to actively recover: easy mobility, nasal-breathing Zone 2, and an early night.";
  } else if (directive === "reduce") {
    ["mobility", "breathwork"].forEach(m => modalities.add(m));
    recoveryNote = "Add 10–15 min of mobility + breathwork to take the edge off accumulated fatigue.";
  }
  if (signals.sleepScore != null && signals.sleepScore < 50) {
    modalities.add("sleep_hygiene");
    recoveryNote = `Last night scored ${Math.round(signals.sleepScore)}/100 — protect tonight's sleep above everything else (cool, dark, no late screens).`;
    flags.push("Poor sleep");
    priority = maxPriority(priority, "elevated");
    drivers.push("sleep:low");
  }
  if (signals.circadianSeverity === "severe") {
    modalities.add("light_management");
    drivers.push("circadian:severe");
  }
  if (signals.cyclePhase === "menstrual") {
    modalities.add("low_impact");
    recoveryNote += " Menstrual phase: low-impact movement and warmth can help symptoms.";
  }
  // A flagged, uncleared health screen means "hold all training": the plan
  // prescribes no exercise at all — not the rest-day Zone 2 and mobility, not
  // a pain or cycle alternative. Only non-exercise items (sleep, light) stay.
  if (signals.medicalClearancePending) {
    for (const m of [...modalities]) if (!NON_EXERCISE_MODALITIES.has(m)) modalities.delete(m);
    modalities.add("medical_clearance");
    recoveryNote = "Hold all exercise, including cardio and mobility work, until a doctor clears you. Rest, sleep and eat as normal.";
  }

  // ── Hydration nudge (now reads actual logged intake) ────────────────────
  let hydrationNote = "Drink to thirst across the day.";
  if (signals.circadianSeverity === "severe") {
    hydrationNote = "Shift/travel load detected — front-load fluids early and add electrolytes; avoid caffeine within 6 h of your sleep block.";
  } else if (directive === "full" && signals.readinessVerdict === "green") {
    hydrationNote = "Training day — aim for ~35–40 ml/kg bodyweight plus a pinch of salt around your session.";
  }
  // If the athlete is actually logging hydration and is well behind pace,
  // surface it as a flag + concrete nudge (only when meaningfully short, to
  // avoid false positives early in the day).
  if (signals.hydrationPct != null && signals.hydrationPct < 0.4) {
    const remainingPct = Math.round((1 - signals.hydrationPct) * 100);
    hydrationNote = `You're at ${Math.round(signals.hydrationPct * 100)}% of today's water goal — ~${remainingPct}% to go. Keep a bottle within reach.`;
    flags.push("Under-hydrated");
    priority = maxPriority(priority, "elevated");
    drivers.push("hydration:low");
  } else if (signals.hydrationPct != null && signals.hydrationPct >= 1) {
    hydrationNote = "Hydration goal met for today — nice.";
  }

  // ── Inactivity nudge ────────────────────────────────────────────────────
  if (signals.daysSinceLastWorkout != null && signals.daysSinceLastWorkout >= 4 && directive !== "rest") {
    flags.push(`${signals.daysSinceLastWorkout}d since last session`);
    drivers.push("adherence:gap");
    priority = maxPriority(priority, "elevated");
  }

  // ── Headline ────────────────────────────────────────────────────────────
  const headline = buildHeadline(directive, signals, kcalDelta, drivers);

  return {
    date,
    headline,
    priority,
    training: { directive, loadPct, note: trainingNote },
    nutrition: { kcalDelta, note: nutritionNote },
    recovery: { modalities: [...modalities], note: recoveryNote, session: prescribeRecoverySession([...modalities]) },
    hydration: { note: hydrationNote },
    flags: [...new Set(flags)],
    drivers,
  };
}

function buildHeadline(directive: TrainingDirective, s: DailySynthesisSignals, kcalDelta: number, drivers: string[] = []): string {
  if (s.medicalClearancePending) return "See a doctor before you train — your health screen needs clearing.";
  if (directive === "rest") {
    return s.painOutcome === "see_professional" || s.painOutcome === "rest"
      ? "Rest & recover today — pain takes priority."
      : "Full rest day — let your system reset.";
  }
  if (directive === "deload") return "Deload day — keep it light and refuel well.";
  if (directive === "reduce") {
    return kcalDelta > 0
      ? "Train lighter and eat a little more — recovery is the priority."
      : "Dial training back ~15% today and bank the recovery.";
  }
  // full
  // Nothing was measured (only the "readiness:unknown" placeholder driver):
  // say so rather than declaring the athlete green.
  if (drivers.length === 1 && drivers[0] === "readiness:unknown" && kcalDelta === 0) {
    // A logged workout alone does not change readiness, so do not tell the
    // athlete it will — only recovery inputs move this.
    return "Not enough recovery data yet — log sleep or a daily check-in for a personalised read.";
  }
  if (kcalDelta >= 400) return "Green to train — but eat more, your energy is running low.";
  if (s.cyclePhase === "follicular" || s.cyclePhase === "ovulatory") return "Green across the board — great day to push for PRs.";
  return "All systems go — train as programmed.";
}

