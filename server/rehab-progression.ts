/**
 * server/rehab-progression.ts
 *
 * Rehab Progression module. See AUDIT_REPORT.md for the pre-launch audit
 * notes that cover this file.
 */

import type { RehabPainCheckin, AclTestResult } from "@shared/schema";

// ─────────────────────────────────────────────────────────────────────────────
// Task #277 — Rehab pathway progression engine
//
// Two pure functions that the routes / UI consume:
//   1. decideNextSession(latestCheckin) — applies the 24-hour pain rule
//      to the most recent post-session check-in and returns the next
//      session's load adjustment, rest-day count, and explanation.
//   2. computeAclGate(latestTest)       — given the most recent ACL test
//      result, returns whether the jump/run/agility unlock is met and
//      the H:Q risk-multiplier copy the coach view renders.
//
// Both are framework-agnostic and side-effect-free so they can be unit-
// tested and reused on the client (the gate copy is identical wherever it
// renders).
// ─────────────────────────────────────────────────────────────────────────────

export type RehabDecision = "advance" | "hold" | "regress";

// Task #269 — Traffic-light tier driving the next-session prescription.
//   • green  — ≤ 3/10  worst score → advance +7.5%
//   • yellow — 4-5/10 worst score → hold load (0%)
//   • red    — ≥ 6/10 worst score → -10% + 2 active recovery days
// Worst score = max(painLevel from 24-h follow-up, painDuringSessionLevel
// from in-session NPRS). The legacy `painDuringSession` boolean only
// contributes when an explicit in-session level is *not* on file — in
// that legacy case it acts as a Yellow-tier baseline (4/10). Once an
// explicit numeric in-session level exists, that number is authoritative
// and the bool no longer escalates.
export type RehabTrafficLight = "green" | "yellow" | "red";
export interface TrafficLightDecision {
  tier: RehabTrafficLight;
  loadChangePct: number;
  // Active recovery days (≥1 only on Red). Distinct from "rest days" so
  // the UI can describe the two days as light cardio / breathwork rather
  // than lay-off — matches the spec's "active recovery" wording.
  activeRecoveryDays: number;
}
export interface NextSessionDecision {
  decision: RehabDecision;
  // Percentage to apply to the next session's working loads. Positive for
  // advance, zero for hold, negative for regress (one level down).
  loadChangePct: number;
  // Days off Aithos.Fit recommends before the next session. ≥ 1 only when the
  // 24-hour pain rule trips (>2/10 lingering or pain during session).
  restDays: number;
  // Task #269 — Traffic-light tier the decision corresponds to.
  trafficLight: RehabTrafficLight;
  // Number of light "active recovery" days appended to a Red tier
  // decision. Equal to restDays for Red and 0 otherwise.
  activeRecoveryDays: number;
  // Athlete + coach-facing single-sentence explanation of *why* this
  // decision was made — surfaced verbatim in the next-session card.
  reasoning: string;
  // Echo of the source check-in so the UI can show "based on Mon's
  // session, pain reported 1/10". Null when no check-in yet.
  basedOn: {
    checkinId: number;
    workoutLogId: number | null;
    painLevel: number;
    painDuringSession: boolean;
    painDuringSessionLevel: number | null;
    worstPain: number;
    recordedAt: string | Date | null;
  } | null;
}

/**
 * Pure traffic-light tier from a single 0-10 worst-pain input. Exported
 * so the client (dashboard / coach view) can colour-code the same way.
 */
export function decideTrafficLight(worstPain: number): TrafficLightDecision {
  const p = Math.max(0, Math.min(10, Math.round(worstPain)));
  if (p >= 6) return { tier: "red", loadChangePct: -10, activeRecoveryDays: 2 };
  if (p >= 4) return { tier: "yellow", loadChangePct: 0, activeRecoveryDays: 0 };
  return { tier: "green", loadChangePct: 7.5, activeRecoveryDays: 0 };
}

/**
 * Apply the 24-hour pain rule from the spec:
 *   • painLevel ≤ 2 AND no pain during session → advance load 5–10% (we
 *     pick +7.5% — midpoint of the band).
 *   • painLevel  > 2 OR painDuringSession      → regress one level
 *     (-10%) AND prescribe 2 rest days.
 *   • No check-in available                    → hold (0%) and prompt
 *     the athlete to log their 24-hour score.
 */
export function decideNextSession(
  latestCheckin: RehabPainCheckin | null | undefined,
): NextSessionDecision {
  if (!latestCheckin) {
    return {
      decision: "hold",
      loadChangePct: 0,
      restDays: 0,
      trafficLight: "yellow",
      activeRecoveryDays: 0,
      reasoning:
        "No 24-hour pain check-in on file yet — log how the area felt the day after your last session and the next prescription will adjust automatically.",
      basedOn: null,
    };
  }

  // -1 sentinel = the in-session NPRS row exists but no 24-h follow-up
  // has been entered yet. Treat the 24-h field as unavailable (0) but
  // still let the in-session score drive the tier.
  const rawPain = latestCheckin.painLevel ?? -1;
  const painLevel = rawPain < 0 ? 0 : Math.max(0, Math.min(10, Math.round(rawPain)));
  const inSessionLevel = latestCheckin.painDuringSessionLevel != null
    ? Math.max(0, Math.min(10, Math.round(latestCheckin.painDuringSessionLevel)))
    : null;
  const duringSession = !!latestCheckin.painDuringSession;

  // Three-tier input = max of the two explicit pain scores. The
  // legacy `painDuringSession` bool only contributes when no explicit
  // in-session number exists (treat the bool as a baseline 4/10 = the
  // Yellow floor). When we DO have an explicit in-session level, that
  // number is authoritative — a 1/10 in-session score must stay Green
  // even if the bool is also set (the bool is derived from the level).
  const inSessionContribution = inSessionLevel != null
    ? inSessionLevel
    : (duringSession ? 4 : 0);
  const worstPain = Math.max(painLevel, inSessionContribution);

  const tl = decideTrafficLight(worstPain);
  const basedOn = {
    checkinId: latestCheckin.id,
    workoutLogId: latestCheckin.workoutLogId,
    painLevel,
    painDuringSession: duringSession,
    painDuringSessionLevel: inSessionLevel,
    worstPain,
    recordedAt: latestCheckin.recordedAt,
  };

  if (tl.tier === "red") {
    const trigger = inSessionLevel != null && inSessionLevel >= painLevel
      ? `${inSessionLevel}/10 pain during the session`
      : `${painLevel}/10 lingering 24h after`;
    return {
      decision: "regress",
      loadChangePct: tl.loadChangePct,
      restDays: tl.activeRecoveryDays,
      trafficLight: "red",
      activeRecoveryDays: tl.activeRecoveryDays,
      reasoning: `Red flag (${trigger}). Drop next session one level (-10% working load) and prescribe 2 active recovery days (light cardio / breathwork) before re-attempting.`,
      basedOn,
    };
  }

  if (tl.tier === "yellow") {
    const trigger = inSessionLevel != null && inSessionLevel >= painLevel
      ? `${inSessionLevel}/10 mid-session`
      : `${painLevel}/10 the day after`;
    return {
      decision: "hold",
      loadChangePct: 0,
      restDays: 0,
      trafficLight: "yellow",
      activeRecoveryDays: 0,
      reasoning: `Yellow zone (${trigger}). Hold load at the current level for the next session — coach has been notified to review.`,
      basedOn,
    };
  }

  return {
    decision: "advance",
    loadChangePct: tl.loadChangePct,
    restDays: 0,
    trafficLight: "green",
    activeRecoveryDays: 0,
    reasoning: `Cleared — worst pain ${worstPain}/10. Next session bumps working load +7.5%.`,
    basedOn,
  };
}

// ── Tendinopathy: Silbernagel pain-monitoring model ─────────────────────
//
// Silbernagel et al. (2007) for Achilles and patellar tendinopathy, as used
// in the APTA tendinopathy guidance: tendons need load, so pain is allowed
// within limits instead of resting.
//   • Pain during exercise up to 5/10 is acceptable.
//   • Pain the next day must settle back to the athlete's baseline.
//   • Next-day pain must not trend upward week to week.
// Breaking a rule regresses to heavy slow isometrics (no rest days: tendons
// lose tolerance when unloaded); 1/10 over baseline holds.

export const TENDON_MAX_DURING = 5;

function median(xs: number[]): number {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Next-session decision for a tendinopathy. `checkins` newest first. */
export function decideTendonSession(checkins: RehabPainCheckin[]): NextSessionDecision {
  const latest = checkins[0];
  if (!latest) return decideNextSession(null);
  const t = (c: RehabPainCheckin) => new Date(c.recordedAt as any).getTime() || 0;
  const clamp = (n: number) => Math.max(0, Math.min(10, Math.round(n)));
  const during = latest.painDuringSessionLevel != null
    ? clamp(latest.painDuringSessionLevel)
    : (latest.painDuringSession ? 4 : 0);
  const nextDay = latest.painLevel != null && latest.painLevel >= 0 ? clamp(latest.painLevel) : null;
  const basedOn = {
    checkinId: latest.id, workoutLogId: latest.workoutLogId,
    painLevel: nextDay ?? 0, painDuringSession: !!latest.painDuringSession,
    painDuringSessionLevel: latest.painDuringSessionLevel ?? null,
    worstPain: Math.max(during, nextDay ?? 0), recordedAt: latest.recordedAt,
  };
  const regress = (why: string): NextSessionDecision => ({
    decision: "regress", loadChangePct: -10, restDays: 0, trafficLight: "red", activeRecoveryDays: 0,
    reasoning: `${why} Keep the tendon loaded but switch to heavy slow isometric holds (about 5 x 30-45 s) and cut working load 10% until pain settles, then rebuild. Don't rest it completely.`,
    basedOn,
  });
  const hold = (why: string): NextSessionDecision => ({
    decision: "hold", loadChangePct: 0, restDays: 0, trafficLight: "yellow", activeRecoveryDays: 0,
    reasoning: `${why} Hold the current load next session.`, basedOn,
  });

  if (during > TENDON_MAX_DURING) {
    return regress(`${during}/10 pain during the session is above the 5/10 limit for tendon loading.`);
  }
  const prior = checkins.slice(1)
    .filter((c) => c.painLevel != null && c.painLevel >= 0 && t(latest) - t(c) <= 28 * 86_400_000)
    .map((c) => ({ at: t(c), pain: clamp(c.painLevel) }));
  if (nextDay === null) {
    return hold(`${during}/10 during the session is within limits. Log how the tendon feels tomorrow morning to confirm it settled.`);
  }
  if (!prior.length) {
    return hold(`First check-in: next-day pain ${nextDay}/10 becomes your baseline.`);
  }
  const baseline = median(prior.map((p) => p.pain));
  if (nextDay >= baseline + 2) {
    return regress(`Next-day pain ${nextDay}/10 didn't settle back to your baseline (${baseline}/10).`);
  }
  if (nextDay >= baseline + 1) {
    return hold(`Next-day pain ${nextDay}/10 is slightly above your baseline (${baseline}/10).`);
  }
  // Week-over-week trend of next-day pain.
  const week = (from: number, to: number) => {
    const xs = [{ at: t(latest), pain: nextDay }, ...prior]
      .filter((p) => t(latest) - p.at >= from * 86_400_000 && t(latest) - p.at < to * 86_400_000)
      .map((p) => p.pain);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const thisWeek = week(0, 7);
  const lastWeek = week(7, 14);
  if (thisWeek !== null && lastWeek !== null && thisWeek - lastWeek >= 1) {
    return hold(`Next-day pain is trending up this week (${thisWeek.toFixed(1)} vs ${lastWeek.toFixed(1)}/10 last week).`);
  }
  return {
    decision: "advance", loadChangePct: 7.5, restDays: 0, trafficLight: "green", activeRecoveryDays: 0,
    reasoning: `Within the tendon rules: ${during}/10 during, back to baseline (${baseline}/10) the next day, no upward trend. Next session bumps working load +7.5%.`,
    basedOn,
  };
}

/** Pick the rule set for the athlete's rehab sub-pathway. `checkins` newest first. */
export function decideRehabNextSession(checkins: RehabPainCheckin[], rehabPathway?: string | null): NextSessionDecision {
  if (rehabPathway === "tendinopathy") return decideTendonSession(checkins);
  return decideNextSession(checkins[0]);
}

// ── ACL Return-to-Sport gate ──────────────────────────────────────────────

export const ACL_LSI_THRESHOLD = 90;   // %
export const ACL_HQ_THRESHOLD = 60;    // %
export interface AclGateMetric {
  value: number | null;       // most recent recorded value
  threshold: number;          // pass cut-off
  pass: boolean;              // value != null && value >= threshold
  recordedAt: string | Date | null;
  unit: "%";
  label: string;
}
export interface AclGateStatus {
  // Athlete may not be on ACL protocol — pathway routes still fan in to
  // this fn so the UI can render the "not flagged" state cleanly.
  enabled: boolean;
  unlocked: boolean;
  lsi: AclGateMetric;
  hq: AclGateMetric;
  // Plain-English checklist surfaced to the athlete ("X to unlock").
  checklist: string[];
  // Risk-multiplier note shown to the coach (per the spec): every 10%
  // below 60% ≈ 10.6× higher graft re-rupture risk. We compute the
  // current multiplier so the copy stays specific.
  hqRiskNote: string;
  hqRiskMultiplier: number; // e.g. 1, 10.6, 21.2 — purely illustrative
}

function pickLatest<T>(rows: T[], pred: (r: T) => number | null | undefined):
  { value: number; recordedAt: string | Date | null } | null {
  // Inputs are ordered newest-first; return the first row with a non-null value.
  // Caller passes the date getter.
  for (const r of rows) {
    const v = pred(r);
    if (v != null && Number.isFinite(v)) {
      const recordedAt = (r as unknown as { recordedAt: string | Date | null }).recordedAt ?? null;
      return { value: v, recordedAt };
    }
  }
  return null;
}

/**
 * Build the gate status from the athlete's ACL test history. Pass an
 * empty array when no tests are on file — both metrics will report as
 * "not yet recorded" and the gate stays locked.
 *
 * `enabled` is the athlete's profile flag — the routes pass it through
 * so the UI can render an empty-state ("ACL protocol off") without
 * branching here.
 */
export function computeAclGate(
  enabled: boolean,
  testHistoryNewestFirst: AclTestResult[],
): AclGateStatus {
  const latestLsi = pickLatest(testHistoryNewestFirst, (r) => r.lsiPercent);
  const latestHq = pickLatest(testHistoryNewestFirst, (r) => r.hqRatioPercent);

  const lsi: AclGateMetric = {
    value: latestLsi?.value ?? null,
    threshold: ACL_LSI_THRESHOLD,
    pass: latestLsi != null && latestLsi.value >= ACL_LSI_THRESHOLD,
    recordedAt: latestLsi?.recordedAt ?? null,
    unit: "%",
    label: "Limb Symmetry Index (hop test)",
  };

  const hq: AclGateMetric = {
    value: latestHq?.value ?? null,
    threshold: ACL_HQ_THRESHOLD,
    pass: latestHq != null && latestHq.value >= ACL_HQ_THRESHOLD,
    recordedAt: latestHq?.recordedAt ?? null,
    unit: "%",
    label: "Hamstring : Quadriceps ratio (60°/s)",
  };

  const checklist: string[] = [];
  if (!lsi.pass) {
    checklist.push(
      lsi.value == null
        ? `Record a hop-test LSI — need ≥ ${ACL_LSI_THRESHOLD}% to unlock.`
        : `Hit ≥ ${ACL_LSI_THRESHOLD}% LSI on hop tests (currently ${lsi.value.toFixed(0)}%).`,
    );
  }
  if (!hq.pass) {
    checklist.push(
      hq.value == null
        ? `Record an isokinetic H:Q ratio at 60°/s — need ≥ ${ACL_HQ_THRESHOLD}% to unlock.`
        : `Hit ≥ ${ACL_HQ_THRESHOLD}% H:Q ratio at 60°/s (currently ${hq.value.toFixed(0)}%).`,
    );
  }

  // H:Q risk multiplier — spec: every 10% below 60% ≈ 10.6× re-rupture.
  // We compound linearly (×10.6 per 10% deficit): deficit 0 → 1×, 10 → 10.6×,
  // 20 → 21.2×. Surfaces a numeric multiplier the coach view shows next to
  // the input.
  let hqRiskMultiplier = 1;
  let hqRiskNote =
    `H:Q ratio ≥ ${ACL_HQ_THRESHOLD}% at 60°/s clears the strength side of the gate. Every 10% below ${ACL_HQ_THRESHOLD}% ≈ 10.6× higher graft re-rupture risk.`;
  if (hq.value != null && hq.value < ACL_HQ_THRESHOLD) {
    const deficit = ACL_HQ_THRESHOLD - hq.value;
    hqRiskMultiplier = Math.max(1, (deficit / 10) * 10.6);
    hqRiskNote = `Currently ${hq.value.toFixed(0)}% — that's ${deficit.toFixed(0)}% below the ${ACL_HQ_THRESHOLD}% threshold, ≈ ${hqRiskMultiplier.toFixed(1)}× higher graft re-rupture risk per the H:Q research.`;
  }

  return {
    enabled,
    unlocked: enabled ? lsi.pass && hq.pass : true,
    lsi,
    hq,
    checklist,
    hqRiskNote,
    hqRiskMultiplier,
  };
}

// ── Task #269 — Postpartum DRA progression phases ─────────────────────────
//
// Four-phase loading model for athletes recovering from Diastasis Recti
// Abdominis. Each phase declares the exercise families allowed during it
// (the program builder + UI use these for guidance — server-side movement
// blocking is *not* enforced for DRA, by design: the coach owns the call,
// these lists drive the athlete's "do / don't" card and the coach
// promotion checklist).
//
// Promotions advance one phase at a time and require the coach to confirm
// three criteria: no abdominal doming, controlled intra-abdominal
// pressure (IAP), and no symptom regression. Regressions and initial
// "set" actions skip the checklist.

export interface DraPhaseDefinition {
  phase: 1 | 2 | 3 | 4;
  label: string;
  entryGoal: string;
  // Plain-English families the athlete may train in this phase.
  allowedFamilies: string[];
  // Families they should AVOID — surfaced verbatim on the athlete card.
  avoidFamilies: string[];
  // Criteria the coach must tick to PROMOTE OUT of this phase. Same three
  // criteria across all phases so the UI stays consistent; the labels
  // give phase-appropriate context.
  promotionCriteria: { key: "noDoming" | "controlledIap" | "noSymptomRegression"; label: string }[];
}
export const DRA_PHASES: DraPhaseDefinition[] = [
  {
    phase: 1,
    label: "Phase 1 — Breath & Connection",
    entryGoal: "Restore diaphragmatic breath, transverse abdominis activation, and pelvic floor coordination before adding load.",
    allowedFamilies: [
      "Diaphragmatic breathing drills",
      "Transverse abdominis activations (e.g. heel slides, dead bug regressions)",
      "Pelvic floor coordination (Kegel + reverse Kegel)",
      "Walking, easy stationary cycling",
    ],
    avoidFamilies: [
      "Crunches, sit-ups, planks",
      "Front-loaded carries / bilateral overhead pressing",
      "High-impact running, jumping, plyometrics",
    ],
    promotionCriteria: [
      { key: "noDoming",            label: "No abdominal doming during Phase 1 drills" },
      { key: "controlledIap",       label: "Athlete demonstrates controlled IAP under breath" },
      { key: "noSymptomRegression", label: "No leakage, low-back pain or pelvic heaviness reported" },
    ],
  },
  {
    phase: 2,
    label: "Phase 2 — Foundational Strength (Bodyweight)",
    entryGoal: "Layer bodyweight whole-body movement on top of Phase 1 connection, no external load yet.",
    allowedFamilies: [
      "Bodyweight squats, hip hinges, glute bridges",
      "Quadruped + side-plank progressions (knees down)",
      "Bird-dog, dead bug variations",
      "Step-ups, walking lunges",
    ],
    avoidFamilies: [
      "Heavy bilateral lifts (back squat, deadlift)",
      "Olympic lifts, kipping pull-ups",
      "Sprinting, plyometric jumps",
    ],
    promotionCriteria: [
      { key: "noDoming",            label: "No doming on Phase 2 bodyweight movements" },
      { key: "controlledIap",       label: "Maintains IAP / brace on bodyweight load" },
      { key: "noSymptomRegression", label: "No leakage, prolapse symptoms, or back pain after sessions" },
    ],
  },
  {
    phase: 3,
    label: "Phase 3 — Loaded Compound Progressions",
    entryGoal: "Reintroduce external load — goblet, dumbbell, then barbell — under coach supervision.",
    allowedFamilies: [
      "Goblet squats, RDLs, hip thrusts",
      "Single-arm DB presses, rows, carries",
      "Step-ups loaded, split squats",
      "Cable / band rotational work (light)",
    ],
    avoidFamilies: [
      "Maximal singles / 1RM testing",
      "Bilateral overhead jerks, snatches",
      "True high-impact (depth jumps, sprints)",
    ],
    promotionCriteria: [
      { key: "noDoming",            label: "No doming on loaded compound work" },
      { key: "controlledIap",       label: "Brace + breath strategy holds at working loads" },
      { key: "noSymptomRegression", label: "No leakage / prolapse / back pain across the loading wave" },
    ],
  },
  {
    phase: 4,
    label: "Phase 4 — Return to High Impact",
    entryGoal: "Layer plyometrics, running, and rotational power back in as tolerated.",
    allowedFamilies: [
      "Running progressions (walk-jog → continuous)",
      "Plyometrics (low-amplitude → full)",
      "Rotational power (med-ball throws, cable chops)",
      "Olympic lift variations under coach supervision",
    ],
    avoidFamilies: [
      "Anything that re-triggers symptoms (regress immediately)",
    ],
    promotionCriteria: [
      { key: "noDoming",            label: "No doming under high-impact + power work" },
      { key: "controlledIap",       label: "IAP + pelvic floor coordination remains intact" },
      { key: "noSymptomRegression", label: "Tolerates full athletic demands without symptoms" },
    ],
  },
];
export function getDraPhase(phase: number | null | undefined): DraPhaseDefinition | null {
  if (!phase) return null;
  const def = DRA_PHASES.find(p => p.phase === phase);
  return def ?? null;
}
export interface DraPromotionEvaluation {
  eligible: boolean;
  // Names of the criteria not yet confirmed. Empty when eligible.
  missing: string[];
  // Whether a higher phase exists at all (Phase 4 cannot promote further).
  hasNextPhase: boolean;
}

/**
 * Coach-side promotion check. Pass the CURRENT phase the athlete is in
 * and the criteria the coach has ticked. The route handler enforces the
 * `eligible` result before mutating draPhase.
 */
export function evaluateDraPromotion(
  currentPhase: number,
  criteriaPicked: { noDoming?: boolean; controlledIap?: boolean; noSymptomRegression?: boolean },
): DraPromotionEvaluation {
  const def = getDraPhase(currentPhase);
  if (!def) return { eligible: false, missing: ["Unknown current phase"], hasNextPhase: false };
  const hasNextPhase = currentPhase < 4;
  if (!hasNextPhase) return { eligible: false, missing: ["Already at Phase 4 — no further promotion."], hasNextPhase: false };
  const missing: string[] = [];
  for (const c of def.promotionCriteria) {
    if (!criteriaPicked[c.key]) missing.push(c.label);
  }
  return { eligible: missing.length === 0, missing, hasNextPhase };
}

// ── Movement-category lock ────────────────────────────────────────────────
//
// While the ACL gate is unmet, jump / run / agility movements stay locked
// in the athlete's program builder. We keyword-scan the exercise name +
// muscle group + (optional) description so unreviewed library rows still
// catch a best-effort lock — same approach as
// `pathwayMatchesText` in shared/pathways.ts. Word-aware to avoid false
// positives like "narrow" → "row" or "shoppe" → "hop".

const ACL_LOCKED_KEYWORDS = [
  "jump", "jumping",
  "plyometric", "plyo", "plyos",
  "hop", "hopping",
  "bound", "bounding",
  "sprint", "sprinting",
  "agility",
  "cutting",
  "shuffle",
  "run", "running",
  "depth jump", "box jump", "broad jump",
  "burpee", "skater", "lateral bound",
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function keywordMatches(keyword: string, lowerHaystack: string): boolean {
  const re = new RegExp(
    `(^|[^a-z0-9])${escapeRegex(keyword.toLowerCase())}(?=$|[^a-z0-9])`,
    "i",
  );
  return re.test(lowerHaystack);
}
export interface AclMovementProbe {
  name?: string | null;
  muscleGroup?: string | null;
  description?: string | null;
}

/**
 * Returns the matched lock keyword (e.g. "jump") if the exercise falls
 * inside the jump/run/agility lockout for an ACL-flagged athlete whose
 * gate is not yet met — otherwise null. Designed to be called from
 * `/api/programs/pathway-compatibility` and any in-app program builder
 * UI so both surfaces stay consistent.
 */
export function isAclLockedMovement(probe: AclMovementProbe): string | null {
  const haystack = [probe.name || "", probe.muscleGroup || "", probe.description || ""]
    .join(" ")
    .toLowerCase();
  if (!haystack.trim()) return null;
  for (const kw of ACL_LOCKED_KEYWORDS) {
    if (keywordMatches(kw, haystack)) return kw;
  }
  return null;
}
