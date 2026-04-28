// Task #270 — Menstrual cycle phase detection.
//
// Pure functions, shared client + server. Given the most recent period start
// date and the athlete's typical cycle length, return the current phase plus
// the doc's per-phase training emphasis. The detector intentionally does not
// touch wearables, HRV, or workout data — it is calendar-only so the coach
// view stays predictable when an athlete is sparse with logs.
//
// Phase windows (within a normalised cycleLength-day cycle):
//   • menstrual:   day 1  – day 5
//   • follicular:  day 6  – (ovulationDay − 2)
//   • ovulatory:   ovulationDay − 1 – ovulationDay + 1   (3-day window)
//   • luteal:      ovulationDay + 2 – cycleLengthDays
// Ovulation is anchored at cycleLengthDays − 14 (luteal-phase length is more
// stable than follicular). For a 28-day cycle that yields:
//   menstrual 1-5, follicular 6-12, ovulatory 13-15, luteal 16-28.

export type CyclePhase = "menstrual" | "follicular" | "ovulatory" | "luteal" | "unknown";

export interface CyclePhaseInput {
  /** Most recent period start, YYYY-MM-DD. Required to compute a phase. */
  periodStartDate: string | null;
  /** Athlete's typical cycle length in days. Defaults to 28 when null/0. */
  cycleLengthDays?: number | null;
  /** "Today" anchor as a Date (defaults to the system clock at call time). */
  today?: Date;
}

export interface CyclePhaseResult {
  phase: CyclePhase;
  /** 1-indexed day of the *current* cycle (1..cycleLengthDays) or null. */
  dayOfCycle: number | null;
  /** Effective cycle length used for the calculation (clamped to [21, 45]). */
  cycleLengthDays: number;
  /** Ovulation day (1-indexed) for the effective cycle length. */
  ovulationDay: number;
  /** Days until next predicted period start. */
  daysUntilNextPeriod: number | null;
  /** Coach-facing one-liner summarising the recommended training emphasis. */
  trainingEmphasis: string;
  /** Longer paragraph for coach detail / athlete dashboard hover. */
  trainingDetail: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseISO(d: string | null | undefined): Date | null {
  if (!d) return null;
  // YYYY-MM-DD → UTC midnight to dodge timezone drift on long deltas.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

const PHASE_COPY: Record<Exclude<CyclePhase, "unknown">, { emphasis: string; detail: string }> = {
  menstrual: {
    emphasis: "Deload-friendly: lighter sessions, mobility, low-impact cardio.",
    detail: "Days 1–5: estrogen and progesterone are at their lowest and many athletes feel fatigued. Favor lower volume, sub-maximal loads, and active recovery. This is a natural place to schedule a deload week.",
  },
  follicular: {
    emphasis: "Build phase: stack volume and progressive overload through late follicular.",
    detail: "Days 6 to ~ovulation: rising estrogen supports recovery and tissue tolerance. Push volume, accumulate hard sets, and target PR attempts in the late follicular window when testosterone-to-estrogen ratios peak.",
  },
  ovulatory: {
    emphasis: "Peak intensity tolerance — schedule heavy/PR sessions if available.",
    detail: "Ovulation ± 1 day: short window of peak strength and neural drive. Reasonable to test 1RMs or run intensity-heavy sessions. Watch for slightly elevated joint laxity — keep technical execution non-negotiable.",
  },
  luteal: {
    emphasis: "Maintenance: hold intensity, taper volume, prioritize sleep + carbs.",
    detail: "Post-ovulation through pre-menses: progesterone elevates resting HR and core temperature, recovery slows, and perceived exertion climbs. Keep loads challenging but cap volume; expect to back off in the late luteal week leading into menses.",
  },
};

/**
 * Compute the athlete's current cycle phase from their most recent period
 * start. Returns `phase: "unknown"` when periodStartDate is missing or the
 * computed cycle would be older than 75 days (we treat that as stale and
 * stop guessing rather than rolling forward indefinitely).
 */
export function computeCyclePhase(input: CyclePhaseInput): CyclePhaseResult {
  const cycleLengthRaw = Number(input.cycleLengthDays);
  const cycleLength = Number.isFinite(cycleLengthRaw) && cycleLengthRaw > 0
    ? Math.max(21, Math.min(45, Math.round(cycleLengthRaw)))
    : 28;
  const ovulationDay = Math.max(7, cycleLength - 14);

  const todayBase = input.today ?? new Date();
  const today = startOfUtcDay(todayBase);

  const start = parseISO(input.periodStartDate);
  if (!start) {
    return {
      phase: "unknown",
      dayOfCycle: null,
      cycleLengthDays: cycleLength,
      ovulationDay,
      daysUntilNextPeriod: null,
      trainingEmphasis: "Cycle data not yet available — log your most recent period start to enable phase guidance.",
      trainingDetail: "Once you record a period start date, your phase will update automatically each day. Coaches see the same phase to time intensity blocks.",
    };
  }

  const elapsedDays = Math.floor((today.getTime() - start.getTime()) / DAY_MS);
  // Stale guard: if the most recent period start is older than ~2.5 cycles,
  // stop guessing — the athlete is overdue and a fresh log is needed.
  if (elapsedDays < 0 || elapsedDays > cycleLength * 2.5) {
    return {
      phase: "unknown",
      dayOfCycle: null,
      cycleLengthDays: cycleLength,
      ovulationDay,
      daysUntilNextPeriod: null,
      trainingEmphasis: "Cycle anchor is stale — log your latest period start to refresh phase guidance.",
      trainingDetail: "We stop projecting phases automatically once the recorded period start is more than two cycles old to avoid surfacing misleading data.",
    };
  }

  // Roll forward through full cycles to land in the current cycle.
  const dayOfCycle = (elapsedDays % cycleLength) + 1; // 1-indexed
  const daysUntilNextPeriod = cycleLength - dayOfCycle + 1;

  let phase: Exclude<CyclePhase, "unknown">;
  if (dayOfCycle <= 5) phase = "menstrual";
  else if (dayOfCycle < ovulationDay - 1) phase = "follicular";
  else if (dayOfCycle <= ovulationDay + 1) phase = "ovulatory";
  else phase = "luteal";

  const copy = PHASE_COPY[phase];
  return {
    phase,
    dayOfCycle,
    cycleLengthDays: cycleLength,
    ovulationDay,
    daysUntilNextPeriod,
    trainingEmphasis: copy.emphasis,
    trainingDetail: copy.detail,
  };
}

/** Pretty label for the phase chip (capitalised). Athlete-side only. */
export function phaseLabel(p: CyclePhase): string {
  switch (p) {
    case "menstrual":  return "Menstrual";
    case "follicular": return "Follicular";
    case "ovulatory":  return "Ovulatory";
    case "luteal":     return "Luteal";
    default:           return "Unknown";
  }
}

// ── Coach-neutral projection ────────────────────────────────────────────────
// The coach must never see cycle terminology (no "menstrual", "follicular",
// "ovulatory", "luteal", "phase", "day of cycle", "ovulation"). They get a
// generic AI-training-emphasis label and a one-liner that describes the
// recommended training change only. We attribute the recommendation to "the
// platform AI" so neither athlete nor coach has to discuss the underlying
// signal. Source-of-truth for that mapping lives here so any consumer that
// renders coach-facing copy stays consistent.
export interface CoachTrainingEmphasis {
  /** Short label for a chip on the client-detail header. */
  label: string;
  /** One-liner shown under the label. */
  emphasis: string;
  /** Longer paragraph for a hover/expand state. */
  detail: string;
  /** Suggested intensity bias: "lower" | "build" | "peak" | "maintain". */
  intensityBias: "lower" | "build" | "peak" | "maintain";
}

const COACH_NEUTRAL: Record<Exclude<CyclePhase, "unknown">, CoachTrainingEmphasis> = {
  menstrual: {
    label: "Recovery focus",
    emphasis: "Lighter sessions, mobility, low-impact cardio. Good window for a deload.",
    detail: "The platform AI suggests deloading or backing off accumulated volume this week. Favor sub-maximal loads, mobility work, and low-impact conditioning.",
    intensityBias: "lower",
  },
  follicular: {
    label: "Build phase",
    emphasis: "Stack volume and progressive overload — capacity is high right now.",
    detail: "The platform AI suggests pushing volume and progressive overload this week. Capacity and recovery look favorable for accumulating hard sets.",
    intensityBias: "build",
  },
  ovulatory: {
    label: "Peak intensity window",
    emphasis: "Schedule heavy or PR sessions if available.",
    detail: "The platform AI suggests scheduling the heaviest work of the block here. Reasonable window for 1RM tests or top-set intensity work.",
    intensityBias: "peak",
  },
  luteal: {
    label: "Maintenance focus",
    emphasis: "Hold intensity, taper volume, prioritize sleep and fueling.",
    detail: "The platform AI suggests holding intensity but capping volume. Recovery is slower this week — back off accessory volume and emphasize sleep and carbohydrate intake.",
    intensityBias: "maintain",
  },
};

/**
 * Coach-facing projection of the phase result. Returns null when the
 * underlying phase is unknown OR when the athlete has not opted in to share
 * with their coach. The caller is responsible for the share-opt-in gate; this
 * function only handles the unknown-phase case.
 */
export function coachTrainingEmphasisFor(phase: CyclePhase): CoachTrainingEmphasis | null {
  if (phase === "unknown") return null;
  return COACH_NEUTRAL[phase];
}

// ── Task #280 — Phase-aware carbohydrate modulator ──────────────────────────
// Spec: Follicular phase increases carb tolerance and glycogen storage —
// athletes train hardest here. Layer +10–30 g of carbohydrate on top of the
// athlete's mode-specific base, scaled to the magnitude of the base so a
// small/cutting athlete gets +10g and a heavy bulking athlete gets +30g.
// Late luteal can run a small carb bump too (cravings + slightly elevated
// thermogenesis) but the spec is conservative — we keep that at 0 today.
//
// Returns 0 for any non-Follicular phase (or unknown), so callers can layer
// the result unconditionally. The delta is always a non-negative integer.
export function cycleCarbAdjustmentG(
  phase: CyclePhase,
  baseCarbsG: number | null | undefined,
): { deltaG: number; rationale: string } {
  const base = Number(baseCarbsG);
  if (!Number.isFinite(base) || base <= 0) {
    return { deltaG: 0, rationale: "" };
  }
  if (phase === "follicular") {
    // Three-tier ramp anchored on common base-carb ranges:
    //   • base ≤ 200g  → +10g  (small/cutting athlete)
    //   • 200 < base ≤ 350g → +20g (mid-range build)
    //   • base > 350g  → +30g  (high-output / bulking athlete)
    let deltaG = 10;
    if (base > 350) deltaG = 30;
    else if (base > 200) deltaG = 20;
    return {
      deltaG,
      rationale: `Follicular build phase: +${deltaG}g carbs to support higher training capacity and glycogen replenishment.`,
    };
  }
  if (phase === "ovulatory") {
    return {
      deltaG: 10,
      rationale: "Ovulatory peak: +10g carbs to fuel the high-intensity window.",
    };
  }
  // Menstrual / luteal / unknown — no upward delta. Coaches/athletes can
  // still manually adjust; we deliberately don't push down from base here.
  return { deltaG: 0, rationale: "" };
}
