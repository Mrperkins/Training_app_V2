/**
 * shared/quick-workout.ts
 *
 * Deterministic quick-workout generator. Works with no network and no AI:
 * given a time budget, a focus, the athlete's goal and the equipment they
 * actually have, it fills movement slots from the shared exercise catalog,
 * sizes sets/reps/rest for the goal and trims to the time budget.
 *
 * Used by:
 *   - POST /api/workouts/micro-session (mode "instant", and as the fallback
 *     when the AI coach is slow or unavailable)
 *   - the static preview (runs entirely in the browser)
 */
import { EXERCISE_CATALOG, type CatalogExercise, type MovementPattern } from "./catalog/exercises";
import { hasEquipment } from "./equipment";
import { GOAL_PROFILES, type TrainingGoalKey } from "./training-goals";

export const QUICK_DURATIONS = [10, 15, 20, 30, 45, 60] as const;
export type QuickDuration = (typeof QUICK_DURATIONS)[number];

export const QUICK_FOCUSES = ["full", "upper", "lower", "push", "pull", "core", "conditioning", "mobility"] as const;
export type QuickFocus = (typeof QUICK_FOCUSES)[number];

export const QUICK_GOALS = ["strength", "hypertrophy", "fatLoss", "general"] as const;
export type QuickGoal = (typeof QUICK_GOALS)[number];

export const FOCUS_LABELS: Record<QuickFocus, string> = {
  full: "Full body", upper: "Upper body", lower: "Lower body", push: "Push",
  pull: "Pull", core: "Core", conditioning: "Conditioning", mobility: "Mobility",
};

export const GOAL_LABELS: Record<QuickGoal, string> = {
  strength: "Strength", hypertrophy: "Muscle", fatLoss: "Fat loss", general: "General fitness",
};

/**
 * The generic dosing family a goal starts from. The goal profile then
 * refines it (goalProfileDose), so ten goals give ten different sessions,
 * not four relabelled ones (founder decision 2026-12-01).
 */
export function quickGoalFor(goal: TrainingGoalKey): QuickGoal {
  switch (goal) {
    case "maximal_strength": case "power": case "athletic_performance": return "strength";
    case "hypertrophy": case "recomp": return "hypertrophy";
    case "fat_loss": case "endurance": return "fatLoss";
    default: return "general";
  }
}

// Goal-profile movement families → catalog patterns.
const FAMILY_PATTERNS: Record<string, MovementPattern[]> = {
  squat: ["squat"], hinge: ["hinge"], lunge: ["lunge"], single_leg: ["lunge"],
  h_push: ["h_push"], v_push: ["v_push"], h_pull: ["h_pull"], v_pull: ["v_pull"],
  isolation: ["curl", "triceps", "chest_iso", "leg_iso", "delts"],
  plyometric: ["plyo"], ballistic: ["plyo"], olympic: ["plyo"],
  carry: ["carry"], core: ["core"], rotation: ["core"], calf: ["calves"],
};

function biasPatterns(goal: TrainingGoalKey): Set<MovementPattern> {
  return new Set(GOAL_PROFILES[goal].training.selectionBias.flatMap(f => FAMILY_PATTERNS[f] ?? []));
}

const midpoint = (r: readonly [number, number]) => (r[0] + r[1]) / 2;

/** A tolerance-based goal never gets jumps, impact or high-skill lifts in a quick session. */
export function isToleranceBased(goal: TrainingGoalKey | null | undefined): boolean {
  return !!goal && GOAL_PROFILES[goal].training.progression === "tolerance_based";
}

function toleranceLimits(input: QuickWorkoutInput): boolean {
  return !!input.tolerance || isToleranceBased(input.trainingGoal);
}

// Impact work a tolerance-based athlete doesn't get, whatever its pattern
// (Burpee is "conditioning", not "plyo").
const IMPACT = /jump|burpee|skater|bound|hop\b|tuck|high knees/i;

export interface QuickWorkoutInput {
  minutes: number;
  focus: QuickFocus;
  goal: QuickGoal;
  /** Canonical equipment tokens available right now. Bodyweight is implied. */
  equipment: readonly string[];
  experience?: "beginner" | "intermediate" | "advanced" | null;
  /** Onboarding injury labels ("Knees", "Lower Back", …). */
  injuries?: readonly string[] | null;
  /** Exercise names to leave out (e.g. the one being swapped). */
  exclude?: readonly string[];
  /** Variety seed — same seed + same input = same workout. */
  seed?: number;
  /**
   * The athlete's own goal (shared/training-goals.ts). When set, the goal
   * profile — not the four generic chips — sets main-lift reps, rest, effort,
   * movement preferences and the conditioning share. Absent when she picks
   * a chip to override it for one session.
   */
  trainingGoal?: TrainingGoalKey | null;
  /**
   * Her profile goal is tolerance-based (return to activity, or a clinical
   * pathway). Set from the profile whatever chip she picks: a chip changes
   * the dose, never these limits (cold review, 2026-12-15).
   */
  tolerance?: boolean;
}

export interface QuickExercise {
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  notes: string;
  muscleGroup?: string;
  pattern?: MovementPattern;
}

export interface QuickPlan {
  name: string;
  summary: string;
  exercises: QuickExercise[];
  estimatedMinutes: number;
  format: "straight" | "circuit";
  source: "instant" | "ai";
}

// ─── Slots ─────────────────────────────────────────────────────────────
type Slot = MovementPattern[];
const SLOTS: Record<QuickFocus, Slot[]> = {
  full: [["squat", "lunge"], ["h_push", "v_push"], ["hinge", "glute"], ["h_pull", "v_pull"], ["lunge", "squat"], ["core", "carry"], ["v_push", "delts"], ["v_pull", "h_pull"], ["conditioning"], ["curl", "triceps"]],
  upper: [["h_push"], ["h_pull", "v_pull"], ["v_push"], ["v_pull", "h_pull"], ["delts"], ["curl"], ["triceps"], ["chest_iso", "h_push"], ["core"]],
  lower: [["squat"], ["hinge"], ["lunge"], ["glute"], ["leg_iso", "lunge"], ["calves"], ["core"], ["plyo", "conditioning"]],
  push: [["h_push"], ["v_push"], ["h_push", "chest_iso"], ["delts"], ["triceps"], ["triceps", "chest_iso"], ["core"]],
  pull: [["v_pull"], ["h_pull"], ["h_pull", "v_pull"], ["delts"], ["curl"], ["curl", "traps"], ["carry", "core"]],
  core: [["core"], ["core"], ["carry", "core"], ["core"], ["core"], ["core"], ["conditioning"]],
  conditioning: [["conditioning"], ["plyo", "conditioning"], ["squat", "lunge"], ["conditioning"], ["h_push"], ["conditioning", "carry"], ["core"], ["conditioning"]],
  mobility: [["mobility"], ["mobility"], ["mobility"], ["mobility"], ["mobility"], ["mobility"], ["mobility"], ["mobility"]],
};

// Specialist variations that make sense inside a periodised program but not
// in a one-off quick session.
const QUICK_EXCLUDE = /pause|deficit|snatch-grip|block pull|eccentric|behind-the-neck|neck flexion|low-bar|flat-back|sumo box|lean-away|\(both arms\)|weighted (pull|dip)|power clean|kettlebell snatch|dumbbell snatch/i;

const INJURY_RULES: Record<string, (e: CatalogExercise) => boolean> = {
  "Knees": e => e.pattern === "plyo" || /jump|pistol|sissy|skater|box jump|walking lunge|burpee/i.test(e.name),
  "Lower Back": e => (e.pattern === "hinge" && e.equipment === "barbell") || /good morning|pendlay|barbell row|superman|v sit-up|sit-up/i.test(e.name),
  "Shoulders": e => /behind-the-neck|upright row|dip|military|overhead press|push press|snatch|pullover|kipping/i.test(e.name),
  "Wrists": e => /push-up|burpee|bear crawl|plank shoulder|renegade|front squat|clean/i.test(e.name),
  "Elbows": e => /skull|dip|close-grip|diamond/i.test(e.name),
  "Hips": e => e.pattern === "plyo" || /pistol|deep squat|lateral lunge|skater/i.test(e.name),
  "Ankles": e => e.pattern === "plyo" || /jump|skater|high knees|burpee/i.test(e.name),
  "Neck": e => /neck|shrug|behind-the-neck/i.test(e.name),
  "Hamstrings": e => /nordic|glute ham|snatch-grip|good morning/i.test(e.name),
};

// ─── Dosing ────────────────────────────────────────────────────────────
interface Dose { sets: number; reps: string; rest: number }
function doseFor(ex: CatalogExercise, goal: QuickGoal, focus: QuickFocus, isPrimary: boolean): Dose {
  const side = ex.name.match(/single|split|lunge|step-up|bulgarian|pistol|one-arm|single-arm|kettlebell (press|row)|renegade|suitcase|side plank|lateral lunge|bird dog|dead bug|pallof|woodchop|russian twist|skater/i) ? "/side" : "";
  const timed = /plank|hold|wall sit|dead hang|hollow|carry|bear crawl|mountain climber|high knees|jumping jack|jump rope|battle rope|stretch|squat hold|halo|floss|rocks|cat-cow|open book|90\/90|foam roll|pass-through/i.test(ex.name);
  if (ex.pattern === "mobility") return { sets: 1, reps: timed ? "60s" : `8${side}`, rest: 10 };
  if (ex.pattern === "conditioning") {
    if (/rower|bike|ski erg|treadmill/i.test(ex.name)) {
      if (/treadmill/i.test(ex.name)) return { sets: 1, reps: "8 min", rest: 0 };
      return goal === "fatLoss" || focus === "conditioning"
        ? { sets: 6, reps: "20s hard / 40s easy", rest: 0 }
        : { sets: 4, reps: "30s hard / 30s easy", rest: 0 };
    }
    if (/sled/i.test(ex.name)) return { sets: 4, reps: "20m", rest: 60 };
    return { sets: focus === "conditioning" ? 4 : 3, reps: timed ? "40s" : "12", rest: focus === "conditioning" ? 20 : 30 };
  }
  if (ex.pattern === "plyo") return { sets: 3, reps: `5${side}`, rest: 60 };
  if (ex.pattern === "carry") return { sets: 3, reps: side ? "40m/side" : "40m", rest: 45 };
  if (timed) return { sets: 3, reps: side ? "30s/side" : "40s", rest: 30 };
  const iso = ["curl", "triceps", "delts", "chest_iso", "leg_iso", "calves", "traps", "core", "glute"].includes(ex.pattern);
  const bw = ex.needs.every(n => n === "bodyweight");
  switch (goal) {
    case "strength":
      if (iso) return { sets: 2, reps: `10-12${side}`, rest: 60 };
      if (bw) return /push-up|pull-up|chin-up|dip|inverted row|suspension/i.test(ex.name)
        ? { sets: 4, reps: `AMRAP-2${side}`, rest: 75 }
        : { sets: 4, reps: `12-15${side}`, rest: 60 };
      return isPrimary ? { sets: 4, reps: `5${side}`, rest: 150 } : { sets: 3, reps: `6-8${side}`, rest: 120 };
    case "hypertrophy":
      if (iso) return { sets: 3, reps: `12-15${side}`, rest: 60 };
      if (bw) return { sets: 3, reps: `12-20${side}`, rest: 60 };
      return { sets: 3, reps: `8-12${side}`, rest: 90 };
    case "fatLoss":
      if (iso) return { sets: 2, reps: `15${side}`, rest: 30 };
      return { sets: 3, reps: bw ? `15${side}` : `10-12${side}`, rest: 40 };
    default:
      if (iso) return { sets: 2, reps: `12${side}`, rest: 45 };
      return { sets: 3, reps: bw ? `12${side}` : `8-10${side}`, rest: 75 };
  }
}

/** What the goal profile changes about a dose, and the effort cue it adds. */
interface GoalDose extends Dose { effort: string | null }

/**
 * Refine a generic dose with the athlete's goal profile. Only resistance
 * work changes: conditioning, plyometrics, carries, mobility and timed holds
 * keep their own dosing. Loaded compound lifts take the profile's main rep
 * range, isolation lifts its accessory range, the first two lifts its rest
 * (capped for a short session); every
 * resistance move gets the profile's reps-in-reserve cue. A quick session has
 * no ramp-up sets, so no range starts below 3 reps.
 */
function goalProfileDose(ex: CatalogExercise, base: Dose, goal: TrainingGoalKey | null | undefined, isPrimary: boolean): GoalDose {
  if (!goal) return { ...base, effort: null };
  const t = GOAL_PROFILES[goal].training;
  const timed = /\d+\s?(s|m|min)\b|hard \//.test(base.reps);
  if (timed || ["conditioning", "plyo", "carry", "mobility"].includes(ex.pattern)) {
    return { ...base, effort: null };
  }
  const effort = `Leave ${t.rir[0]}–${t.rir[1]} reps in reserve.`;
  const bw = ex.needs.every(n => n === "bodyweight");
  const iso = ["curl", "triceps", "delts", "chest_iso", "leg_iso", "calves", "traps", "core", "glute"].includes(ex.pattern);
  if (bw) return { ...base, effort };
  const side = /\/side$/.test(base.reps) ? "/side" : "";
  // Compound lifts take the main range wherever they sit; isolation work the
  // accessory range. The first two lifts also take the goal's rest, capped
  // at 150 s so a short session still has room for its working sets.
  const range = iso ? t.accessoryReps : t.mainReps;
  const lo = Math.max(3, range[0]);
  const hi = Math.max(lo, range[1]);
  const rest = isPrimary && !iso ? Math.max(30, Math.min(150, t.restSec[0])) : base.rest;
  return { sets: base.sets, reps: `${lo === hi ? lo : `${lo}-${hi}`}${side}`, rest, effort };
}

function secondsFor(d: Dose, reps: string): number {
  // Interval reps already include their own rest.
  const m = reps.match(/(\d+)s hard \/ (\d+)s easy/);
  if (m) return d.sets * (Number(m[1]) + Number(m[2]));
  const minutes = reps.match(/^(\d+) min$/);
  if (minutes) return Number(minutes[1]) * 60;
  const timed = reps.match(/^(\d+)s$/);
  const work = timed ? Number(timed[1]) : /\/side/.test(reps) ? 60 : 40;
  return d.sets * (work + d.rest);
}

// ─── RNG ───────────────────────────────────────────────────────────────
function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function eligible(input: QuickWorkoutInput): CatalogExercise[] {
  const available = new Set(["bodyweight", ...input.equipment]);
  const limited = toleranceLimits(input);
  const maxSkill = input.experience === "beginner" || limited ? 2 : 3;
  const injuryRules = (input.injuries ?? []).map(i => INJURY_RULES[i]).filter(Boolean);
  const exclude = new Set((input.exclude ?? []).map(n => n.toLowerCase()));
  return EXERCISE_CATALOG.filter(e =>
    !QUICK_EXCLUDE.test(e.name)
    && !exclude.has(e.name.toLowerCase())
    && e.skill <= maxSkill
    && hasEquipment(available, e.needs)
    && !(limited && (e.pattern === "plyo" || IMPACT.test(e.name)))
    && !injuryRules.some(rule => rule(e)));
}

// Staple lifts every coach would reach for first — keeps instant workouts
// recognisable instead of random-but-valid.
const STAPLES = new Set([
  "Back Squat", "Front Squat", "Goblet Squat", "Kettlebell Goblet Squat", "Air Squat", "Leg Press",
  "Deadlift", "Romanian Deadlift", "Trap Bar Deadlift", "Dumbbell Romanian Deadlift", "Kettlebell Swing", "Hip Thrust", "Barbell Hip Thrust", "Glute Bridge",
  "Barbell Bench Press", "Dumbbell Bench Press", "Incline Dumbbell Bench Press", "Push-Up", "Machine Chest Press",
  "Overhead Press", "Standing Dumbbell Shoulder Press", "Kettlebell Press", "Pike Push-Up", "Landmine Press",
  "Pull-Up", "Chin-Up", "Lat Pulldown", "Band-Assisted Pull-Up", "Band Lat Pulldown",
  "Barbell Row", "Dumbbell Row", "Dumbbell Bent-Over Row", "Seated Cable Row", "Inverted Row", "Kettlebell Row", "Band Row", "Chest-Supported Dumbbell Row",
  "Bulgarian Split Squat", "Dumbbell Walking Lunge", "Dumbbell Reverse Lunge", "Bodyweight Reverse Lunge", "Walking Lunge", "Dumbbell Split Squat",
  "Plank", "Dead Bug", "Pallof Press", "Side Plank", "Hanging Knee Raise", "Dumbbell Farmer Carry", "Suitcase Carry",
  "Face Pull", "Dumbbell Lateral Raise", "Cable Lateral Raise", "Hammer Curl", "Barbell Curl", "Rope Tricep Pressdown", "Overhead Dumbbell Tricep Extension",
  "Leg Extension", "Lying Leg Curl", "Seated Leg Curl", "Standing Calf Raise", "Calf Raise",
  "Burpee", "Kettlebell Swing", "Dumbbell Thruster", "Rower Intervals", "Air Bike Sprint", "Mountain Climber",
]);

const LOAD_TIER: Partial<Record<string, number>> = {
  barbell: 3, trap_bar: 3, dumbbells: 2.6, cable_machine: 2.2, machine: 2, leg_press: 2, smith_machine: 1.6,
  kettlebell: 1.8, landmine: 1.8, trx: 1, pullup_bar: 2, dip_station: 1.5, bands: 0.6,
};

function score(e: CatalogExercise, input: QuickWorkoutInput, primary: boolean): number {
  let s = STAPLES.has(e.name) ? 2 : 0;
  const tier = Math.max(0, ...e.needs.map(n => LOAD_TIER[n] ?? 0));
  if (input.goal === "strength" || input.goal === "hypertrophy") {
    s += tier;
    if (primary && input.goal === "strength" && input.experience !== "beginner" && !toleranceLimits(input) && (e.equipment === "barbell" || e.needs.includes("trap_bar"))) s += 1;
  } else if (input.goal === "fatLoss") {
    if (e.needs.includes("kettlebell") || e.needs.includes("dumbbells")) s += 1;
  } else {
    s += tier * 0.5;
  }
  if (input.experience === "beginner") s += e.skill === 1 ? 1 : -1;
  if (input.trainingGoal && biasPatterns(input.trainingGoal).has(e.pattern)) s += 1.2;
  return s;
}

/** Ordered candidates for a slot, best first, with seeded variety among near-equals. */
function rankSlot(pool: CatalogExercise[], slot: Slot, input: QuickWorkoutInput, primary: boolean, rand: () => number): CatalogExercise[] {
  return pool
    .filter(e => slot.includes(e.pattern))
    .map(e => ({ e, s: score(e, input, primary) + (slot.indexOf(e.pattern) === 0 ? 0.6 : 0) + rand() * 1.3 }))
    .sort((a, b) => b.s - a.s)
    .map(x => x.e);
}

export function generateQuickWorkout(input: QuickWorkoutInput): QuickPlan {
  const minutes = Math.max(5, Math.min(90, Math.round(input.minutes)));
  const rand = rng(input.seed ?? Date.now());
  const pool = eligible(input);
  const tg = input.trainingGoal ?? null;
  const profile = tg ? GOAL_PROFILES[tg] : null;
  let slots = SLOTS[input.focus] ?? SLOTS.full;
  if (profile && input.focus !== "mobility" && input.focus !== "conditioning" && input.focus !== "core") {
    // Power and sport goals open with a jump while she is fresh (dropped
    // when no jump is eligible: knees, ankles, hips, return to activity).
    const bias = biasPatterns(profile.key);
    if (bias.has("plyo") && (input.focus === "full" || input.focus === "lower")) slots = [["plyo"], ...slots];
    // Engine-led goals keep conditioning in even a short session.
    if (midpoint(profile.training.conditioningShare) >= 0.35) slots = [...slots.slice(0, 2), ["conditioning"], ...slots.slice(2)];
  }
  const warmup = input.focus === "mobility" ? 0 : minutes >= 20 ? 180 : 60;
  const budget = minutes * 60 - warmup;
  const circuit = input.focus === "conditioning"
    || (input.goal === "fatLoss" && input.focus !== "mobility")
    || (!!profile && input.focus !== "mobility" && midpoint(profile.training.conditioningShare) >= 0.5);

  // Pass 1 — pick movements. Each slot is costed at a minimal dose (2 sets)
  // so short sessions still get a balanced spread instead of two exercises.
  const perExercise = input.focus === "core" || input.focus === "conditioning" ? 4 : input.goal === "strength" ? 10 : input.goal === "hypertrophy" ? 8 : 7;
  const maxCount = input.focus === "mobility"
    ? Math.max(4, Math.min(10, Math.round(minutes / 1.2)))
    : Math.max(2, Math.min(slots.length, Math.floor(minutes / perExercise) + 1));
  const chosen: Array<{ ex: CatalogExercise; dose: Dose; effort: string | null }> = [];
  let mainLifts = 0;
  const used = new Set<string>();
  const minCost = (d: Dose) => secondsFor({ ...d, sets: Math.min(d.sets, /hard \/|min$/.test(d.reps) ? d.sets : 2) }, d.reps);
  let floor = 0;
  for (let i = 0; i < slots.length && chosen.length < maxCount; i++) {
    // The first two strength slots are the main lifts (a lead jump or an
    // inserted conditioning block is not).
    const strengthSlot = !slots[i].every(p => p === "plyo" || p === "conditioning");
    const primary = profile ? strengthSlot && mainLifts < 2 : i < 2;
    const ranked = rankSlot(pool, slots[i], input, primary, rand).filter(e => !used.has(e.name));
    // Avoid back-to-back hits on the same muscle where possible.
    const prev = chosen[chosen.length - 1]?.ex.muscleGroup;
    const pick = ranked.find(e => e.muscleGroup !== prev) ?? ranked[0];
    if (!pick) continue;
    const { effort, ...dose } = goalProfileDose(pick, doseFor(pick, input.goal, input.focus, primary), tg, primary);
    const cost = minCost(dose);
    if (chosen.length >= 2 && floor + cost > budget) continue;
    chosen.push({ ex: pick, dose, effort }); used.add(pick.name); floor += cost;
    if (primary) mainLifts++;
  }

  // Pass 2 — start everything at the minimal dose, then add sets back
  // (primaries first) while the session still fits the time budget.
  const full = chosen.map(c => c.dose);
  chosen.forEach(c => { if (!/hard \/|min$/.test(c.dose.reps)) c.dose = { ...c.dose, sets: Math.min(c.dose.sets, 2) }; });
  let total = chosen.reduce((s, c) => s + secondsFor(c.dose, c.dose.reps), 0);
  let grew = true;
  while (grew) {
    grew = false;
    for (let i = 0; i < chosen.length; i++) {
      const c = chosen[i];
      if (c.dose.sets >= full[i].sets) continue;
      const next = { ...c.dose, sets: c.dose.sets + 1 };
      const delta = secondsFor(next, next.reps) - secondsFor(c.dose, c.dose.reps);
      if (total + delta > budget * 1.04) continue;
      c.dose = next; total += delta; grew = true;
    }
  }
  // Tiny windows: shave sets until it fits.
  while (total > budget * 1.1) {
    const biggest = chosen.filter(c => c.dose.sets > 1 && !/hard \/|min$/.test(c.dose.reps)).sort((a, b) => b.dose.sets - a.dose.sets)[0];
    if (!biggest) break;
    biggest.dose = { ...biggest.dose, sets: biggest.dose.sets - 1 };
    total = chosen.reduce((s, c) => s + secondsFor(c.dose, c.dose.reps), 0);
  }
  // Mobility flows loop the list to fill the time.
  if (input.focus === "mobility" && chosen.length) {
    const rounds = Math.max(1, Math.min(4, Math.floor(budget / Math.max(1, total))));
    chosen.forEach(c => { c.dose = { ...c.dose, sets: rounds }; });
    total *= rounds;
  }

  const exercises: QuickExercise[] = chosen.map(({ ex, dose, effort }) => ({
    name: ex.name,
    sets: dose.sets,
    reps: dose.reps,
    restSeconds: circuit && dose.rest > 0 ? Math.min(dose.rest, 30) : dose.rest,
    notes: effort ? `${effort} ${cueFor(ex)}`.trim() : cueFor(ex),
    muscleGroup: ex.muscleGroup,
    pattern: ex.pattern,
  }));

  const usedKit = new Set(chosen.flatMap(c => c.ex.needs).filter(n => n !== "bodyweight"));
  const kitText = usedKit.size ? `Uses ${[...usedKit].map(k => k.replace(/_/g, " ")).join(", ")}.` : "No equipment needed.";
  const formatText = input.focus === "mobility"
    ? "Move slowly and breathe — loop the list."
    : circuit
      ? "Circuit: move straight between exercises, rest at the end of each round."
      : "Straight sets: finish every set of one exercise before moving on.";
  // Say what her goal changed, so the dose is explainable.
  const goalText = profile && input.focus !== "mobility"
    ? ` Built for ${profile.label.toLowerCase()}: main lifts ${Math.max(3, profile.training.mainReps[0])}–${Math.max(3, profile.training.mainReps[1])} reps, ${profile.training.rir[0]}–${profile.training.rir[1]} reps in reserve.`
    : "";
  const goalLabel = profile ? profile.label : GOAL_LABELS[input.goal];
  return {
    name: `${minutes}-min ${FOCUS_LABELS[input.focus]}${input.focus === "mobility" || input.focus === "conditioning" ? "" : ` · ${goalLabel}`}`,
    summary: `${formatText}${goalText} ${kitText}${warmup ? ` Includes ${Math.round(warmup / 60)} min to warm up.` : ""}`,
    exercises,
    estimatedMinutes: Math.max(1, Math.round((total + warmup) / 60)),
    format: circuit ? "circuit" : "straight",
    source: "instant",
  };
}

/** Same-slot alternatives for swapping one exercise in a generated plan. */
/**
 * The exercises in a plan written by a language model that her limits rule
 * out: impact or jump work for a tolerance-based athlete (return to
 * activity, rehab, postpartum, intrapartum) and moves her injuries exclude —
 * the same rules the catalog generator applies. The model is told her
 * pathway but its output was used unchecked: a postpartum athlete got Box
 * Jump and Burpee from "Have your Head Coach build it" (Session B,
 * 2026-12-15). Deterministic engines own clinical constraints; any
 * violation means the plan is not used.
 */
export function quickPlanViolations(names: readonly string[], input: Pick<QuickWorkoutInput, "injuries" | "tolerance" | "trainingGoal">): string[] {
  return names.filter(name => exerciseLimitReason(name, input) !== null);
}

// ─── Names outside the catalog (model-written) ─────────────────────────
// A model writes "Lateral Hops", "Sumo Deadlift" or "Barbell RDL", not the
// catalog's names. Judged by the name alone, all of these passed her limits:
// a postpartum athlete kept pogo hops, depth drops and hill sprints, and a
// Lower Back athlete kept sumo, conventional and stiff-leg deadlifts while the
// catalog's "Deadlift" was removed (Session B, 2026-12-22). These read a
// model-written name as the catalog move it is; the rules themselves are
// unchanged.

// Impact work by another name. A sprint is impact on foot, not on a machine.
const IMPACT_NAME = /jump|bound|hops?\b|plyo|pogo|depth drop|clap|double[- ]?unders?|\bskip(s|ping)?\b/i;
const FOOT_SPRINT = /\bsprints?\b/i;
const MACHINE = /bike|rower|\brow(ing)?\b|erg\b|ski\b|cycl|swim|sled/i;
// High-skill lifts outside the catalog (the catalog's own `skill` covers the rest).
const HIGH_SKILL_NAME = /snatch|\bclean\b|\bjerk\b|muscle[- ]?ups?\b|pistol|handstand|nordic|get[- ]?up\b/i;
// Barbell hinges by another name; an implement named in it wins over the default.
const HINGE_NAME = /deadlift|good morning|rack pull|stiff[- ]leg/i;
const OTHER_IMPLEMENT = /dumbbell|kettlebell|trap[- ]?bar|hex[- ]?bar|band|cable|machine|landmine|smith|single[- ]leg|one[- ]leg/i;

/** The catalog's wording for a model-written name: abbreviations spelled out, asides dropped. */
function canonicalExerciseName(name: string): string {
  return name.toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/\brdls?\b/g, "romanian deadlift")
    .replace(/\bsldls?\b/g, "stiff-leg deadlift")
    .replace(/\bohp\b|\bstrict press\b|\bz[- ]press\b|\bhandstand push[- ]?ups?\b/g, "overhead press")
    .replace(/\bdb\b/g, "dumbbell").replace(/\bbb\b/g, "barbell").replace(/\bkb\b/g, "kettlebell")
    .replace(/\bbent[- ]over\s+/g, "")
    .replace(/\s+/g, " ").trim();
}

function isImpactName(name: string): boolean {
  return IMPACT_NAME.test(name) || (FOOT_SPRINT.test(name) && !MACHINE.test(name));
}

/**
 * The catalog exercise a name stands for, or a stand-in judged from the name
 * (and the equipment the model gave, when it gave one).
 */
function exerciseForLimits(name: string, equipmentHint?: string): CatalogExercise {
  const exact = name.trim().toLowerCase();
  const canonical = canonicalExerciseName(name);
  const hit = EXERCISE_CATALOG.find(e => e.name.toLowerCase() === exact)
    ?? EXERCISE_CATALOG.find(e => e.name.toLowerCase() === canonical);
  if (hit) return hit;
  const hinge = HINGE_NAME.test(canonical);
  const named = /barbell/.test(canonical) ? "barbell" : OTHER_IMPLEMENT.test(canonical) ? "other" : null;
  const hint = (equipmentHint ?? "").trim().toLowerCase();
  const equipment = named === "barbell" || (!named && (hint === "barbell" || (hinge && !hint))) ? "barbell" : "";
  return {
    name: canonical,
    pattern: isImpactName(name) || isImpactName(canonical) ? "plyo" : hinge ? "hinge" : "conditioning",
    equipment, needs: [], skill: HIGH_SKILL_NAME.test(canonical) || HIGH_SKILL_NAME.test(name) ? 3 : 1, muscleGroup: "",
  } as unknown as CatalogExercise;
}

/**
 * Why her deterministic limits rule an exercise out, or null if they don't:
 * `{ kind: "impact" }` for jumps and impact work on a tolerance-based goal,
 * `{ kind: "injury", injury }` for a move her injury rule excludes, and
 * `{ kind: "skill" }` for a high-skill lift on a tolerance-based goal (the
 * catalog generator's skill cap, `eligible()`). Used for model-built quick
 * sessions and AI-built programs (shared/ai-program.ts). `equipmentHint` is
 * the equipment the model gave for it, if any.
 */
export function exerciseLimitReason(
  name: string,
  input: Pick<QuickWorkoutInput, "injuries" | "tolerance" | "trainingGoal">,
  equipmentHint?: string,
): { kind: "impact" } | { kind: "injury"; injury: string } | { kind: "skill" } | null {
  const limited = toleranceLimits(input as QuickWorkoutInput);
  const ex = exerciseForLimits(name, equipmentHint);
  if (limited && (ex.pattern === "plyo" || IMPACT.test(name))) return { kind: "impact" };
  // Her rules see the move as the catalog reads it and as it was written:
  // reading "Handstand Push-Up" as an overhead press must not hide that it is
  // a push-up (Wrists), nor may a dropped aside hide "(Behind-the-Neck)" (Codex, #74).
  const asWritten = { ...ex, name } as CatalogExercise;
  for (const injury of input.injuries ?? []) {
    const rule = INJURY_RULES[injury];
    if (rule && (rule(ex) || rule(asWritten))) return { kind: "injury", injury };
  }
  // The same cap `eligible()` applies to a tolerance-based athlete's quick session.
  if (limited && ex.skill > 2) return { kind: "skill" };
  return null;
}

export function quickAlternatives(name: string, input: QuickWorkoutInput, limit = 6): string[] {
  const target = EXERCISE_CATALOG.find(e => e.name.toLowerCase() === name.toLowerCase());
  if (!target) return [];
  const pool = eligible({ ...input, exclude: [...(input.exclude ?? []), name] });
  const rand = rng(input.seed ?? 1);
  return rankSlot(pool, [target.pattern], input, false, rand).slice(0, limit).map(e => e.name);
}

/** Re-dose a swapped-in exercise for the same goal/focus. */
export function quickExerciseFor(name: string, input: QuickWorkoutInput): QuickExercise | null {
  const ex = EXERCISE_CATALOG.find(e => e.name.toLowerCase() === name.toLowerCase());
  if (!ex) return null;
  const { effort, ...dose } = goalProfileDose(ex, doseFor(ex, input.goal, input.focus, false), input.trainingGoal, false);
  return { name: ex.name, sets: dose.sets, reps: dose.reps, restSeconds: dose.rest, notes: effort ? `${effort} ${cueFor(ex)}`.trim() : cueFor(ex), muscleGroup: ex.muscleGroup, pattern: ex.pattern };
}

function cueFor(ex: CatalogExercise): string {
  // First instruction step makes a decent one-line setup cue.
  const first = ex.instructions?.split("\n")[0]?.replace(/^\d+\.\s*/, "") ?? "";
  return first.length > 110 ? first.slice(0, 107) + "…" : first;
}
