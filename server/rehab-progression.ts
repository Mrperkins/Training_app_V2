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

export interface NextSessionDecision {
  decision: RehabDecision;
  // Percentage to apply to the next session's working loads. Positive for
  // advance, zero for hold, negative for regress (one level down).
  loadChangePct: number;
  // Days off VOLT recommends before the next session. ≥ 1 only when the
  // 24-hour pain rule trips (>2/10 lingering or pain during session).
  restDays: number;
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
    recordedAt: string | Date | null;
  } | null;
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
      reasoning:
        "No 24-hour pain check-in on file yet — log how the area felt the day after your last session and the next prescription will adjust automatically.",
      basedOn: null,
    };
  }

  const painLevel = Math.max(0, Math.min(10, Math.round(latestCheckin.painLevel ?? 0)));
  const duringSession = !!latestCheckin.painDuringSession;
  const basedOn = {
    checkinId: latestCheckin.id,
    workoutLogId: latestCheckin.workoutLogId,
    painLevel,
    painDuringSession: duringSession,
    recordedAt: latestCheckin.recordedAt,
  };

  if (painLevel > 2 || duringSession) {
    const trigger = duringSession
      ? `pain during the session itself${painLevel > 2 ? ` and ${painLevel}/10 the day after` : ""}`
      : `${painLevel}/10 lingering 24h after`;
    return {
      decision: "regress",
      loadChangePct: -10,
      restDays: 2,
      reasoning: `24-hour pain rule tripped (${trigger}). Take 2 days off and drop the next session one level (-10% working load) before re-attempting.`,
      basedOn,
    };
  }

  // Spec says "advance load 5–10%" — split the difference at +7.5%.
  return {
    decision: "advance",
    loadChangePct: 7.5,
    restDays: 0,
    reasoning: `24-hour pain check-in came in at ${painLevel}/10 with no mid-session pain. Cleared to advance — next session bumps working load +7.5%.`,
    basedOn,
  };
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
