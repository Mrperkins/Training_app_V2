// Task #300 — Sub-program metadata registry.
//
// The state-machine substrate (Task #299) is intentionally minimal: it knows
// keys, gates, and transitions but nothing about the *meaning* of a sub-
// program. This module is the single source of truth for everything the UI
// (athlete dashboard, workout screen, coach client-detail) wants to render
// about each sub-program: its human label, the rationale that explains
// "why am I on this block", which exercise categories are locked, which
// volume / intensity band the lifter is in, and which clinical gates govern
// it.
//
// Both client and server import from here so the description never drifts
// between what the engine commits and what the UI shows. Pathway plug-ins
// in server/state-machine/pathways/*.ts register the same `key` strings
// against the registry so a new entry must be added in BOTH places — the
// `assertSubProgramMetadataParity` smoke check in
// server/state-machine/pathways/index.ts catches drift at boot.

import type { PathwayKey } from "./pathways";

export interface SubProgramMetadata {
  key: string;
  pathway: PathwayKey;
  label: string;
  /** One-paragraph "why am I here" explanation for the athlete card. */
  rationale: string;
  /** Required experience tier(s) for this sub-program. Empty = any. */
  tierRequirement?: ("novice" | "intermediate" | "advanced")[];
  /**
   * Phrases the UI surfaces under "What's locked out". These match the
   * CONTRAINDICATION_KEYWORDS lookup in shared/pathways.ts so the workout
   * screen can fall back to keyword-based exercise screening when a row
   * isn't curated.
   */
  lockedExercises: string[];
  /** Working intensity band — for the "Today's intensity" chip. */
  intensityBand: string;
  /** Volume guidance — short string for the same chip. */
  volumeBand: string;
  /** Gate names a coach should see in the client-detail "Gates" section. */
  gates: string[];
  /** Pathway-specific tags surfaced as colored chips on the card. */
  tags: string[];
}

const m = (entry: SubProgramMetadata): [string, SubProgramMetadata] => [entry.key, entry];

export const SUB_PROGRAM_METADATA: Record<string, SubProgramMetadata> = Object.fromEntries([
  // ── Fat Loss ────────────────────────────────────────────────────────
  m({
    key: "fl.medBase",
    pathway: "fatLoss",
    label: "MED Base",
    rationale: "Minimum effective dose: 2 full-body sessions/week, 1-3 hard sets per compound. Built for novices and busy professionals — high adherence, low joint stress.",
    tierRequirement: ["novice"],
    lockedExercises: ["maximal lifts", "ballistic plyometrics"],
    intensityBand: "RPE 6-8 · 70-80% e1RM",
    volumeBand: "1-3 hard sets / compound · 2 sessions/wk",
    gates: ["parqCleared"],
    tags: ["MED", "novice-friendly"],
  }),
  m({
    key: "fl.apre10",
    pathway: "fatLoss",
    label: "Autoregulated Hypertrophy (APRE 10)",
    rationale: "Set 4 reps-to-failure auto-adjusts the next session's load using the APRE 10 lookup. Calibrates intensity to your recovered state without you having to estimate RPE.",
    tierRequirement: ["intermediate", "advanced"],
    lockedExercises: ["maximal lifts"],
    intensityBand: "APRE 10 (10RM-anchored) · last set AMRAP",
    volumeBand: "3-4 working sets · 3-4 sessions/wk",
    gates: ["parqCleared"],
    tags: ["APRE", "auto-load"],
  }),
  m({
    key: "fl.metResens",
    pathway: "fatLoss",
    label: "Metabolic Resensitization",
    rationale: "Two-week diet break at maintenance calories with training volume cut 40%. Triggered automatically when ±0.2kg/14d plateau detector fires — restores adaptive capacity before resuming the cut.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics"],
    intensityBand: "RPE 5-6 · maintenance kcal",
    volumeBand: "−40% volume · 2 weeks",
    gates: [],
    tags: ["diet break", "auto-triggered"],
  }),

  // ── Hypertrophy ─────────────────────────────────────────────────────
  m({
    key: "hyp.accumulation",
    pathway: "hypertrophy",
    label: "Accumulation",
    rationale: "4-week volume block at 65-75% e1RM. Weekly tonnage is capped at +10% over the prior week to keep ACWR sane while you bank work.",
    lockedExercises: ["maximal lifts"],
    intensityBand: "65-75% e1RM · RPE 6-8",
    volumeBand: "+10% tonnage cap/wk · 4 weeks",
    gates: ["parqCleared"],
    tags: ["volume", "block 1/3"],
  }),
  m({
    key: "hyp.intensification",
    pathway: "hypertrophy",
    label: "Intensification (APRE 6)",
    rationale: "4-week intensity block at 80-85% e1RM with the APRE 6 autoregulation lookup. Volume drops, load rises — the second peaking lens of the meso.",
    tierRequirement: ["intermediate", "advanced"],
    lockedExercises: [],
    intensityBand: "80-85% e1RM · APRE 6",
    volumeBand: "3-4 working sets · 3-4 sessions/wk",
    gates: ["parqCleared"],
    tags: ["APRE 6", "block 2/3"],
  }),
  m({
    key: "hyp.vbtPower",
    pathway: "hypertrophy",
    label: "Velocity-Based Power Block",
    rationale: "Sets terminate when bar speed drops 10-20% off the rep-1 baseline. Trains rate of force development without grinding — needs a paired BLE transducer or camera bar-speed estimate.",
    tierRequirement: ["advanced"],
    lockedExercises: [],
    intensityBand: "70-85% e1RM · velocity-stop 10-20%",
    volumeBand: "Auto-stopped sets · 3-5 sessions/wk",
    gates: ["parqCleared"],
    tags: ["VBT", "advanced", "block 3/3"],
  }),

  // ── Recomp ──────────────────────────────────────────────────────────
  m({
    key: "rec.baseline",
    pathway: "recomp",
    label: "Baseline Recomp",
    rationale: "Protein anchored to 1.1-1.4 g/lb LBM. Carbs cycle high on training days, low on rest days. Slight kcal deficit — the goal is fat loss without losing strength.",
    lockedExercises: [],
    intensityBand: "RPE 7-9 · slight deficit",
    volumeBand: "3-5 hard sets / compound · 4 sessions/wk",
    gates: ["parqCleared"],
    tags: ["LBM-anchored protein", "carb cycling"],
  }),
  m({
    key: "rec.dup",
    pathway: "recomp",
    label: "DUP (Hypertrophy / Power / Strength)",
    rationale: "Daily Undulating Periodization rotates rep ranges across the week — Hypertrophy day (8-12 reps), Power day (3-5 fast), Strength day (3-5 heavy). Hits all qualities while in caloric deficit.",
    tierRequirement: ["intermediate", "advanced"],
    lockedExercises: [],
    intensityBand: "Variable · 65-90% e1RM by day",
    volumeBand: "3 days · rep range rotates",
    gates: ["parqCleared"],
    tags: ["DUP", "polarized"],
  }),
  m({
    key: "rec.redsDeload",
    pathway: "recomp",
    label: "RED-S Prevention Deload",
    rationale: "Triggered automatically when Energy Availability drops below 30 kcal/kg FFM. RPE capped at 6, accessory volume halved. Re-fed back to maintenance until EA recovers.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics"],
    intensityBand: "RPE ≤ 6",
    volumeBand: "Half volume · maintenance kcal",
    gates: [],
    tags: ["RED-S", "auto-triggered"],
  }),

  // ── Rehab (4 sub-programs) ──────────────────────────────────────────
  m({
    key: "reh.lumbar",
    pathway: "rehab",
    label: "Lumbar Disc / Low Back",
    rationale: "McGill Big 3 (curl-up, side bridge, bird-dog) prescribed daily. Loaded spinal flexion and unsupported good-mornings are locked out until pain ≤ 2/10 for 7 consecutive days.",
    lockedExercises: ["loaded spinal flexion"],
    intensityBand: "Pain-gated · isometric → moderate",
    volumeBand: "3-4 sessions/wk · McGill Big 3 daily",
    gates: ["parqCleared"],
    tags: ["McGill", "spine"],
  }),
  m({
    key: "reh.rotatorCuff",
    pathway: "rehab",
    label: "Rotator Cuff Post-Op (ERAS)",
    rationale: "Three-phase ERAS protocol gated by post-op week: PROM (0-6 wk), AAROM/AROM (6-12 wk), isometrics + light load (12+ wk). Phase advances automatically off the surgery date.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics", "loaded spinal flexion"],
    intensityBand: "Phase-gated · PROM → light load",
    volumeBand: "Daily PROM/AROM · 2-3 strength sessions/wk",
    gates: ["parqCleared"],
    tags: ["ERAS", "post-op", "shoulder"],
  }),
  m({
    key: "reh.aclRts",
    pathway: "rehab",
    label: "ACL Return-to-Sport",
    rationale: "Running and jumping modules are locked behind clinical clearance: Limb Symmetry Index ≥ 90% on hop tests AND Hamstring:Quadriceps ≥ 0.6 on isokinetic dynamometry. Coach enters test results.",
    lockedExercises: ["ballistic plyometrics", "high-impact jumping"],
    intensityBand: "Phase-gated · prog. resistance",
    volumeBand: "3-4 sessions/wk",
    gates: ["parqCleared", "aclLsi90", "hqRatio60"],
    tags: ["ACL", "RTS", "LSI ≥90", "H:Q ≥60"],
  }),
  m({
    key: "reh.ankle",
    pathway: "rehab",
    label: "Lateral Ankle Sprain",
    rationale: "Single-leg proprioception → linear running → multidirectional jumping with self-assessment gates between phases (no swelling, no pain, no instability for 7 consecutive days).",
    lockedExercises: ["high-impact jumping"],
    intensityBand: "Self-paced · 3 phases",
    volumeBand: "Daily proprioception · 3 strength sessions/wk",
    gates: ["parqCleared"],
    tags: ["ankle", "RTS"],
  }),

  // ── Wedding Prep ────────────────────────────────────────────────────
  m({
    key: "wed.accumulation",
    pathway: "wedding",
    label: "Hypertrophy Base (Accumulation)",
    rationale: "12 weeks → 4 weeks out: hypertrophy block in slight deficit. Build the visible musculature now; we taper later.",
    lockedExercises: [],
    intensityBand: "65-80% e1RM · RPE 7-8",
    volumeBand: "3-4 sessions/wk · slight deficit",
    gates: ["parqCleared"],
    tags: ["wedding", "12-4 wk out"],
  }),
  m({
    key: "wed.realization",
    pathway: "wedding",
    label: "Fatigue-Shedding Taper",
    rationale: "14-7 days out: volume −40-50%, intensity preserved. Drop accumulated fatigue while keeping the trained adaptations. Auto-fires off your wedding date.",
    lockedExercises: ["maximal lifts"],
    intensityBand: "Preserved load · −40-50% volume",
    volumeBand: "2-3 sessions/wk",
    gates: [],
    tags: ["taper", "14-7 days out"],
  }),
  m({
    key: "wed.peakWeek",
    pathway: "wedding",
    label: "Peak Week Manipulation",
    rationale: "7-1 days out: glycogen-loading nutrition with sodium / water guardrails. Training pulled to skill maintenance only — you've already built it; now you display it.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics"],
    intensityBand: "Skill-maintenance only",
    volumeBand: "1-2 short sessions",
    gates: [],
    tags: ["peak week", "7-1 days out"],
  }),
  m({
    key: "wed.transition",
    pathway: "wedding",
    label: "Post-Event Transition",
    rationale: "Recovery week after the wedding. Calories return to maintenance, training returns to base volume — no rush back to a hard block.",
    lockedExercises: [],
    intensityBand: "Maintenance",
    volumeBand: "Recovery week",
    gates: [],
    tags: ["recovery"],
  }),
  m({
    key: "wed.redsGuard",
    pathway: "wedding",
    label: "RED-S / Plateau Guard",
    rationale: "EA monitor or plateau detector flagged a problem. You're held here in maintenance until your coach explicitly clears the override.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics"],
    intensityBand: "Maintenance",
    volumeBand: "Held · coach clears",
    gates: [],
    tags: ["safety", "auto-triggered"],
  }),

  // ── Intrapartum (NEW pathway) ───────────────────────────────────────
  m({
    key: "int.t1Base",
    pathway: "intrapartum",
    label: "Trimester 1 Base Building",
    rationale: "ACOG-aligned: 150 min/wk moderate aerobic + light resistance training. No supine restrictions yet — this is your build window before the body starts dictating modifications.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics", "valsalva"],
    intensityBand: "Moderate · RPE 5-7 · talk test",
    volumeBand: "150 min/wk aerobic + 2-3 strength",
    gates: ["parqCleared", "acogScreen"],
    tags: ["ACOG", "T1", "0-13 wks"],
  }),
  m({
    key: "int.t2t3Mods",
    pathway: "intrapartum",
    label: "Trimester 2 & 3 Modifications",
    rationale: "After week 14: supine and extreme-balance exercises auto-locked (uterine pressure on inferior vena cava). Continue strength work modified to standing / supported positions.",
    lockedExercises: ["supine after 16 weeks", "extreme balance", "high-impact jumping", "valsalva", "loaded spinal flexion"],
    intensityBand: "Moderate · RPE 5-7 · no breath-holding",
    volumeBand: "150 min/wk aerobic + 2-3 strength · modified",
    gates: ["parqCleared", "acogScreen"],
    tags: ["ACOG", "T2/T3", "14+ wks", "no supine"],
  }),
  m({
    key: "int.pelvicBio",
    pathway: "intrapartum",
    label: "Pelvic Biomechanics & Opening",
    rationale: "Final 4 weeks: daily diaphragmatic breathing, side-lying releases, forward-leaning inversions. Prepares the pelvis and pelvic floor for delivery while keeping aerobic base intact.",
    lockedExercises: ["supine after 16 weeks", "extreme balance", "high-impact jumping", "valsalva", "loaded spinal flexion", "maximal lifts"],
    intensityBand: "Light · RPE 4-6",
    volumeBand: "Daily breathing + mobility · 2 short strength sessions/wk",
    gates: ["parqCleared", "acogScreen"],
    tags: ["pelvic prep", "36+ wks"],
  }),

  // ── Postpartum (3 phases) ───────────────────────────────────────────
  m({
    key: "pp.phase1",
    pathway: "postpartum",
    label: "Phase 1 — Core Restoration",
    rationale: "0-6 weeks postpartum: traditional core and axial loading are blocked. Daily diaphragmatic breathing + transverse abdominis drills rebuild the inner unit before heavier work resumes.",
    lockedExercises: ["heavy axial loading", "deep abdominal compression in first 12 weeks", "high-impact jumping", "loaded spinal flexion"],
    intensityBand: "Light · RPE 3-5",
    volumeBand: "Daily breathing/TrA · 1-2 short sessions/wk",
    gates: ["parqCleared"],
    tags: ["DRA", "0-6 wks PP", "+500 kcal lactating"],
  }),
  m({
    key: "pp.phase2",
    pathway: "postpartum",
    label: "Phase 2 — Load Transfer",
    rationale: "6-12 weeks: progressive load transfer with vision-based doming detection on every concentric rep. If MediaPipe spots abdominal doming or sinking, the engine instantly regresses the exercise and pings your coach.",
    lockedExercises: ["heavy axial loading", "deep abdominal compression in first 12 weeks", "high-impact jumping"],
    intensityBand: "Moderate · RPE 5-7 · doming-monitored",
    volumeBand: "2-3 sessions/wk · pelvic-floor first",
    gates: ["parqCleared", "noActiveDoming30d"],
    tags: ["doming detection", "6-12 wks PP", "+500 / +400 kcal lactating"],
  }),
  m({
    key: "pp.returnToRunning",
    pathway: "postpartum",
    label: "Return to Running",
    rationale: "12+ weeks: gated on functional load-transfer tests (single-leg squat, step-down, hopping with no doming or leakage). Once cleared, structured running progression begins.",
    lockedExercises: ["high-impact jumping"],
    intensityBand: "Progressive · run-walk → continuous",
    volumeBand: "3 run sessions/wk · 2 strength",
    gates: ["parqCleared", "noActiveDoming30d"],
    tags: ["RTR", "12+ wks PP"],
  }),

  // ── Default substrate guard (kept here so coach UI can render it) ──
  m({
    key: "_guard.redsLow",
    pathway: "fatLoss", // arbitrary — pathway is unused for guard rendering
    label: "RED-S / Plateau Guard",
    rationale: "Cross-cutting safety detector held you here. Coach must explicitly clear the override before normal programming resumes.",
    lockedExercises: ["maximal lifts", "ballistic plyometrics"],
    intensityBand: "Maintenance",
    volumeBand: "Held · coach clears",
    gates: [],
    tags: ["safety", "auto-triggered"],
  }),
  m({
    key: "base",
    pathway: "fatLoss",
    label: "Base",
    rationale: "Default placeholder — your pathway hasn't registered a custom sub-program graph yet, so cross-cutting safety triggers (pain, RED-S, plateau) still apply but the volume / intensity model is the platform default.",
    lockedExercises: [],
    intensityBand: "Default",
    volumeBand: "Default",
    gates: [],
    tags: [],
  }),
]);

export function getSubProgramMetadata(key: string | null | undefined): SubProgramMetadata | null {
  if (!key) return null;
  return SUB_PROGRAM_METADATA[key] ?? null;
}

export function listSubProgramsForPathway(pathway: PathwayKey): SubProgramMetadata[] {
  return Object.values(SUB_PROGRAM_METADATA).filter((s) => s.pathway === pathway);
}
