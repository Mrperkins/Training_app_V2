// Task #266 — Coach-facing biomarker triage compute layer.
//
// Pure functions only — no I/O, no DB. Given a manually-entered lab panel,
// derive (a) a Free T:C ratio tier with a coach-recommended action and
// (b) micronutrient flags vs athletic-optimal ranges (ferritin, 25(OH)D,
// hs-CRP, hemoglobin). The coach UI renders the result; the alert engine
// (server/coach-alert-engine.ts) emits an open alert when the tier crosses
// orange / red / hard_stop so the at-risk client surfaces in the triage view.
//
// The numeric cutoffs below are conservative rules-of-thumb drawn from common
// athlete-population reference ranges. They are *not* clinical diagnostic
// thresholds — the system never auto-modifies the program; the coach decides.

import type { BiomarkerPanel, BiomarkerTier } from "@shared/schema";

export type MicronutrientStatus = "optimal" | "watch" | "low" | "deficient" | "high" | "unknown";

export interface MicronutrientFlag {
  /** Display label, e.g. "Ferritin". */
  label: string;
  /** Stable key used by UI/tests. */
  key: "ferritin" | "vitamin_d" | "hs_crp" | "hemoglobin";
  /** Reported value, units rendered separately by the UI. */
  value: number;
  /** Units string for UI ("ng/mL", "mg/L", "g/dL"). */
  unit: string;
  status: MicronutrientStatus;
  /** Coach-facing note explaining the flag and a suggested action. */
  note: string;
}

export interface BiomarkerTriageResult {
  /** Free T:C ratio (free testosterone ng/dL ÷ cortisol µg/dL). */
  tcRatio: number | null;
  tier: BiomarkerTier;
  /** Tier label used by chips/badges, e.g. "Green", "Hard Stop". */
  tierLabel: string;
  /** One-line plain-English action for the coach. */
  recommendedAction: string;
  /** Reasoning string surfaced under the chip (no PII). */
  rationale: string;
  micronutrientFlags: MicronutrientFlag[];
  /** True if any micronutrient is in `low`/`deficient`/`high`. Used by the
   *  alert engine to escalate even when T:C is green. */
  hasMicronutrientFlag: boolean;
}

const TIER_LABELS: Record<BiomarkerTier, string> = {
  green: "Green",
  yellow: "Yellow",
  orange: "Orange",
  red: "Red",
  hard_stop: "Hard Stop",
};

/** Free T (ng/dL) ÷ cortisol (µg/dL). Returns null if either is missing. */
export function computeTcRatio(panel: Pick<BiomarkerPanel, "freeTestosteroneNgDl" | "cortisolUgDl">): number | null {
  const ft = panel.freeTestosteroneNgDl;
  const c = panel.cortisolUgDl;
  if (ft == null || c == null) return null;
  if (!(c > 0)) return null;
  return ft / c;
}

/**
 * Map a Free T:C ratio to a 5-tier traffic light + recommended action.
 * Cutoffs reflect common athletic anabolic-catabolic balance heuristics:
 *  green     ratio ≥ 1.0   — full programming OK
 *  yellow    0.7 ≤ r < 1.0 — mild stress, monitor
 *  orange    0.5 ≤ r < 0.7 — reduce volume ~20%
 *  red       0.3 ≤ r < 0.5 — overreaching, deload week
 *  hard_stop r < 0.3       — significant overtraining; rest + clinical referral
 */
export function tcRatioToTier(ratio: number | null): { tier: BiomarkerTier; recommendedAction: string; rationale: string } {
  if (ratio == null) {
    return {
      tier: "green",
      recommendedAction: "Enter free testosterone and cortisol to compute the anabolic:catabolic ratio.",
      rationale: "Free T:C ratio not available — only micronutrients evaluated.",
    };
  }
  if (ratio >= 1.0) {
    return {
      tier: "green",
      recommendedAction: "Anabolic balance looks healthy — continue current programming.",
      rationale: `Free T:C ratio ${ratio.toFixed(2)} is in the anabolic-dominant range (≥ 1.0).`,
    };
  }
  if (ratio >= 0.7) {
    return {
      tier: "yellow",
      recommendedAction: "Mild stress signal — keep volume but watch sleep and check in next week.",
      rationale: `Free T:C ratio ${ratio.toFixed(2)} is mildly suppressed (0.70–0.99).`,
    };
  }
  if (ratio >= 0.5) {
    return {
      tier: "orange",
      recommendedAction: "Reduce session volume by ~20% and add an extra recovery day this week.",
      rationale: `Free T:C ratio ${ratio.toFixed(2)} is moderately suppressed (0.50–0.69).`,
    };
  }
  if (ratio >= 0.3) {
    return {
      tier: "red",
      recommendedAction: "Programmed deload week — drop intensity 30% and prioritise sleep + protein.",
      rationale: `Free T:C ratio ${ratio.toFixed(2)} indicates overreaching (0.30–0.49).`,
    };
  }
  return {
    tier: "hard_stop",
    recommendedAction: "Pause loaded training and refer to a physician — markers point to overtraining.",
    rationale: `Free T:C ratio ${ratio.toFixed(2)} is in the hard-stop range (< 0.30).`,
  };
}

const TIER_RANK: Record<BiomarkerTier, number> = {
  green: 0, yellow: 1, orange: 2, red: 3, hard_stop: 4,
};

/** Returns the more severe of two tiers. */
function maxTier(a: BiomarkerTier, b: BiomarkerTier): BiomarkerTier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

function flagFerritin(value: number | null | undefined): MicronutrientFlag | null {
  if (value == null) return null;
  let status: MicronutrientStatus;
  let note: string;
  if (value < 15) {
    status = "deficient";
    note = "Severely low ferritin — refer for iron studies before next loading block.";
  } else if (value < 30) {
    status = "low";
    note = "Iron stores below athletic floor — discuss iron-rich foods or supplementation.";
  } else if (value < 50) {
    status = "watch";
    note = "Below athlete-optimal (≥ 50 ng/mL) — monitor and consider dietary iron support.";
  } else if (value <= 200) {
    status = "optimal";
    note = "Iron stores in athlete-optimal band (50–200 ng/mL).";
  } else {
    status = "high";
    note = "Elevated ferritin — could reflect inflammation or iron overload; investigate.";
  }
  return { label: "Ferritin", key: "ferritin", value, unit: "ng/mL", status, note };
}

function flagVitaminD(value: number | null | undefined): MicronutrientFlag | null {
  if (value == null) return null;
  let status: MicronutrientStatus;
  let note: string;
  if (value < 20) {
    status = "deficient";
    note = "25(OH)D deficient — supplementation indicated; revisit in 8 weeks.";
  } else if (value < 30) {
    status = "low";
    note = "Insufficient 25(OH)D — start D3 supplementation and recheck in 8 weeks.";
  } else if (value < 40) {
    status = "watch";
    note = "Below athlete-optimal (≥ 40 ng/mL) — modest D3 dose plus sun exposure.";
  } else if (value <= 80) {
    status = "optimal";
    note = "25(OH)D in athlete-optimal band (40–80 ng/mL).";
  } else {
    status = "high";
    note = "Elevated 25(OH)D — review supplementation dose to avoid toxicity.";
  }
  return { label: "Vitamin D 25(OH)D", key: "vitamin_d", value, unit: "ng/mL", status, note };
}

function flagHsCrp(value: number | null | undefined): MicronutrientFlag | null {
  if (value == null) return null;
  let status: MicronutrientStatus;
  let note: string;
  if (value <= 1.0) {
    status = "optimal";
    note = "Low systemic inflammation — recovery markers look clean.";
  } else if (value <= 3.0) {
    status = "watch";
    note = "Moderate inflammation — verify recent illness or heavy training week before acting.";
  } else if (value <= 10.0) {
    status = "high";
    note = "High inflammation — pause heavy loading and look for an underlying cause.";
  } else {
    status = "deficient";
    note = "hs-CRP > 10 mg/L — clinical referral; do not load until cause is understood.";
  }
  return { label: "hs-CRP", key: "hs_crp", value, unit: "mg/L", status, note };
}

function flagHemoglobin(value: number | null | undefined, sex: string | null | undefined): MicronutrientFlag | null {
  if (value == null) return null;
  // Sex-specific anemia thresholds (g/dL) following common adult ranges.
  const isFemale = sex === "female";
  const lowFloor = isFemale ? 12.0 : 13.5;
  const watchFloor = isFemale ? 12.5 : 14.0;
  const highCeiling = isFemale ? 16.0 : 17.5;
  let status: MicronutrientStatus;
  let note: string;
  if (value < lowFloor) {
    status = "deficient";
    note = `Hemoglobin below the ${isFemale ? "female" : "male"} anemia threshold (${lowFloor.toFixed(1)} g/dL) — refer for workup.`;
  } else if (value < watchFloor) {
    status = "watch";
    note = "Borderline hemoglobin — review iron intake and recovery before next intensity block.";
  } else if (value <= highCeiling) {
    status = "optimal";
    note = "Hemoglobin in healthy range for sex-matched athletes.";
  } else {
    status = "high";
    note = "Elevated hemoglobin — verify hydration and altitude exposure; rule out clinical causes.";
  }
  return { label: "Hemoglobin", key: "hemoglobin", value, unit: "g/dL", status, note };
}

/** Tiers a single micronutrient flag into the panel-wide 5-tier ladder. */
function microFlagToTier(f: MicronutrientFlag): BiomarkerTier {
  switch (f.status) {
    case "deficient":
      // Severe iron / hgb / hs-CRP deficiency or extreme inflammation = hard stop.
      return f.key === "hs_crp" ? "hard_stop" : "red";
    case "low":
      return "orange";
    case "high":
      return "orange";
    case "watch":
      return "yellow";
    case "optimal":
    case "unknown":
    default:
      return "green";
  }
}

/** Compose the full triage result from a panel row. */
export function buildTriageResult(panel: BiomarkerPanel): BiomarkerTriageResult {
  const tcRatio = computeTcRatio(panel);
  const ratioMapping = tcRatioToTier(tcRatio);

  const flags: MicronutrientFlag[] = [];
  const ferritin = flagFerritin(panel.ferritinNgMl); if (ferritin) flags.push(ferritin);
  const vitD = flagVitaminD(panel.vitaminDNgMl); if (vitD) flags.push(vitD);
  const crp = flagHsCrp(panel.hsCrpMgL); if (crp) flags.push(crp);
  const hgb = flagHemoglobin(panel.hemoglobinGDl, panel.sex); if (hgb) flags.push(hgb);

  let combinedTier: BiomarkerTier = ratioMapping.tier;
  for (const f of flags) combinedTier = maxTier(combinedTier, microFlagToTier(f));

  const escalatedFlags = flags.filter(f => f.status === "low" || f.status === "deficient" || f.status === "high");
  const hasMicronutrientFlag = escalatedFlags.length > 0;

  // If micronutrients drove the tier above the T:C result, prepend a short
  // explanation so the coach knows *which* marker is driving the badge.
  let rationale = ratioMapping.rationale;
  let recommendedAction = ratioMapping.recommendedAction;
  if (hasMicronutrientFlag && TIER_RANK[combinedTier] > TIER_RANK[ratioMapping.tier]) {
    const driver = escalatedFlags[0];
    rationale = `${driver.label} ${driver.value} ${driver.unit} flagged ${driver.status}. ${rationale}`;
    recommendedAction = driver.note;
  }

  return {
    tcRatio,
    tier: combinedTier,
    tierLabel: TIER_LABELS[combinedTier],
    recommendedAction,
    rationale,
    micronutrientFlags: flags,
    hasMicronutrientFlag,
  };
}

/** Tiers that should surface as an open coach alert in the triage view. */
export const ALERTABLE_TIERS: ReadonlySet<BiomarkerTier> = new Set<BiomarkerTier>(["orange", "red", "hard_stop"]);

/** Severity to use when emitting the alert. Maps to coach-alert convention. */
export function tierToAlertSeverity(t: BiomarkerTier): "info" | "medium" | "high" {
  if (t === "hard_stop" || t === "red") return "high";
  if (t === "orange") return "medium";
  return "info";
}
