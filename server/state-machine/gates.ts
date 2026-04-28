// Task #299 — Entry-gate registry for the state-machine substrate.
//
// A gate answers: "Is this athlete *allowed* to enter this sub-program?"
// Gates are checked AFTER a trigger picks a target sub-program but BEFORE
// the engine commits the transition. If any required gate fails, the
// engine writes a row with applied=false + blockedReason so the coach can
// see why the transition was held back.
//
// Built-in gates cover the cross-cutting clearances the spec calls out
// (PAR-Q+ disqualifier-cleared, ACL LSI ≥ 90%, H:Q ratio ≥ 60%, ACOG
// pregnancy-screen passed). Pathways register additional gates as needed.

import type { GateEvaluation, GateKey } from "@shared/state-machine";
import type { UserProfile } from "@shared/schema";

export interface GateContext {
  userId: string;
  profile: UserProfile | null;
  now: Date;
  /**
   * Task #300 — target sub-program the engine is trying to enter. Allows
   * cross-cutting gates (tier, locked-exercise availability) to look up
   * the SUB_PROGRAM_METADATA row without each gate having to be specialised.
   */
  targetSubProgramKey?: string;
}

export type GateEvalFn = (
  ctx: GateContext,
) => Promise<GateEvaluation> | GateEvaluation;

const registry = new Map<GateKey, GateEvalFn>();

export function registerGate(key: GateKey, fn: GateEvalFn): void {
  registry.set(key, fn);
}

export function getGate(key: GateKey): GateEvalFn | undefined {
  return registry.get(key);
}

export function listRegisteredGates(): GateKey[] {
  return Array.from(registry.keys());
}

export function _resetGateRegistryForTests(): void {
  registry.clear();
  registerBuiltInGates();
}

// ─────────────────────────────────────────────────────────────────────────
// Built-in gates
// ─────────────────────────────────────────────────────────────────────────

// PAR-Q+ clearance — coach must have acknowledged the disqualifier risk on
// the most recent assessment before the athlete can enter any sub-program
// gated by `parqCleared`. Gates are OPT-IN at the pathway level: only sub-
// programs that explicitly declare this gate consult it, so the absence of
// a PAR-Q+ on file when the gate IS declared is a hard fail (fail-closed).
// Pathways that don't require medical clearance simply don't attach the
// gate to their sub-programs.
//
// Canonical assessmentType is "parq_plus" per shared/schema.ts
// ASSESSMENT_TYPES enum. We accept "parq" as a defensive legacy alias in
// case any pre-canonicalization rows still exist, but the writer path is
// "parq_plus" only.
//
// Disqualifier signal comes from the row's `hasDisqualifier` boolean
// column (derived server-side in storage.deriveAssessmentDerived from the
// flat PAR-Q+ answer fields), not from the raw answers JSON — the column
// is the canonical truth and is what coach UI surfaces consult. Clearance
// audit comes from the acknowledgedAt timestamp added in the task #279
// ensure-block.
const parqCleared: GateEvalFn = async (ctx) => {
  const { storage } = await import("../storage");
  const all = await storage.getClinicalAssessments(ctx.userId);
  const parq = all.find(
    (a) => a.assessmentType === "parq_plus" || a.assessmentType === "parq",
  );
  if (!parq) {
    return { pass: false, reason: "No PAR-Q+ on file — gate not cleared" };
  }
  const row = parq as unknown as Record<string, unknown>;
  const hasDisqualifier =
    row.hasDisqualifier === true || row.has_disqualifier === true;
  const ack = row.acknowledgedAt ?? row.acknowledged_at ?? null;
  if (!hasDisqualifier) return { pass: true, reason: "PAR-Q+ on file with no disqualifiers" };
  if (ack) return { pass: true, reason: "PAR-Q+ disqualifiers acknowledged by coach" };
  return { pass: false, reason: "PAR-Q+ has open disqualifiers awaiting coach clearance" };
};

// ACL Limb Symmetry Index ≥ 90% — RTS gate.
const aclLsi90: GateEvalFn = async (ctx) => {
  const { storage } = await import("../storage");
  const tests = await storage.getAclTestResults(ctx.userId);
  const latest = tests.find((t) => t.lsiPercent != null);
  if (!latest || latest.lsiPercent == null) {
    return { pass: false, reason: "No LSI test on file — RTS gate not cleared" };
  }
  if (latest.lsiPercent >= 90) {
    return { pass: true, reason: `LSI ${latest.lsiPercent}% (≥90%)` };
  }
  return { pass: false, reason: `LSI ${latest.lsiPercent}% (<90%)` };
};

// H:Q ratio ≥ 60% — also part of ACL RTS gate, evaluated independently so
// a pathway can require one or both.
const hqRatio60: GateEvalFn = async (ctx) => {
  const { storage } = await import("../storage");
  const tests = await storage.getAclTestResults(ctx.userId);
  const latest = tests.find((t) => t.hqRatioPercent != null);
  if (!latest || latest.hqRatioPercent == null) {
    return { pass: false, reason: "No H:Q ratio on file — RTS gate not cleared" };
  }
  if (latest.hqRatioPercent >= 60) {
    return { pass: true, reason: `H:Q ${latest.hqRatioPercent}% (≥60%)` };
  }
  return { pass: false, reason: `H:Q ${latest.hqRatioPercent}% (<60%)` };
};

// ACOG pregnancy screen — postpartum/prenatal pathways require a passed
// screen. Like PAR-Q+, this gate is OPT-IN at the pathway level: only sub-
// programs that explicitly declare it consult it, so the absence of a
// screen on file when the gate IS declared is a hard fail (fail-closed).
// Non-pregnant athletes never see this gate because their pathway doesn't
// attach it.
const acogScreen: GateEvalFn = async (ctx) => {
  const { storage } = await import("../storage");
  const all = await storage.getClinicalAssessments(ctx.userId);
  const acog = all.find((a) => a.assessmentType === "acog");
  if (!acog) return { pass: false, reason: "No ACOG screen on file — gate not cleared" };
  const row = acog as unknown as Record<string, unknown>;
  const flagsRaw = row.flags ?? row.disqualifierFlags ?? null;
  const hasFlags = Array.isArray(flagsRaw) ? flagsRaw.length > 0 : false;
  const ack = row.acknowledgedAt ?? row.acknowledged_at ?? null;
  if (!hasFlags) return { pass: true, reason: "ACOG screen passed" };
  if (ack) return { pass: true, reason: "ACOG flags acknowledged by coach" };
  return { pass: false, reason: "ACOG screen has open flags awaiting coach clearance" };
};

// ─────────────────────────────────────────────────────────────────────────
// Task #300 gates
// ─────────────────────────────────────────────────────────────────────────

const ms = (h: number) => h * 60 * 60 * 1000;

function weeksPostpartum(profile: { postpartumStartDate?: string | null } | null, now: Date): number | null {
  if (!profile?.postpartumStartDate) return null;
  const d = new Date(`${profile.postpartumStartDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / (7 * 24 * 60 * 60 * 1000)));
}

// 0-6 weeks postpartum gate. Fail-closed when no start date is on file —
// the postpartum sub-program graph won't seed without it anyway, so this
// never blocks legitimate athletes; it only prevents the graph from
// putting someone in Phase 1 when we don't yet know they're postpartum.
const weeks0to6Postpartum: GateEvalFn = (ctx) => {
  const w = weeksPostpartum(ctx.profile, ctx.now);
  if (w == null) return { pass: false, reason: "No postpartum start date" };
  if (w < 6) return { pass: true, reason: `${w} weeks postpartum (<6)` };
  return { pass: false, reason: `${w} weeks postpartum (≥6) — past Phase 1 window` };
};

const weeks6to12Postpartum: GateEvalFn = (ctx) => {
  const w = weeksPostpartum(ctx.profile, ctx.now);
  if (w == null) return { pass: false, reason: "No postpartum start date" };
  if (w >= 6 && w < 12) return { pass: true, reason: `${w} weeks postpartum (6-12)` };
  return { pass: false, reason: `${w} weeks postpartum — outside Phase 2 window` };
};

const weeks12PlusPostpartum: GateEvalFn = (ctx) => {
  const w = weeksPostpartum(ctx.profile, ctx.now);
  if (w == null) return { pass: false, reason: "No postpartum start date" };
  if (w >= 12) return { pass: true, reason: `${w} weeks postpartum (≥12)` };
  return { pass: false, reason: `${w} weeks postpartum (<12) — RTR not yet open` };
};

// "No active doming in last 30 days" gate. Hard requirement before the
// engine can promote a postpartum athlete from Phase 2 → Return to Running:
// any doming flag (self-report OR vision-detected) in the recent window
// blocks the promotion until the regression window passes.
const noActiveDoming30d: GateEvalFn = async (ctx) => {
  const { storage } = await import("../storage");
  const flags = await storage.getRecentDomingFlags(ctx.userId, 50);
  const cutoff = ctx.now.getTime() - ms(24 * 30);
  const recent = flags.find((f) => f.recordedAt && f.recordedAt.getTime() >= cutoff);
  if (!recent) return { pass: true, reason: "No doming flag in last 30 days" };
  const days = Math.floor((ctx.now.getTime() - (recent.recordedAt?.getTime() ?? 0)) / (24 * 60 * 60 * 1000));
  return { pass: false, reason: `Doming flag ${days}d ago on "${recent.exerciseName}" — 30-day clear required` };
};

// Task #300 — Experience-tier gate. Reads SUB_PROGRAM_METADATA's
// tierRequirement for the target sub-program and checks the athlete's
// recomputed tier on user_profiles. Empty/undefined tierRequirement = any.
// Missing target key or missing tier defaults to PASS (don't block on
// metadata holes); missing-from-allowed list = FAIL.
const tierAllowed: GateEvalFn = async (ctx) => {
  if (!ctx.targetSubProgramKey) return { pass: true, reason: "No target key" };
  const { SUB_PROGRAM_METADATA } = await import("@shared/sub-programs");
  const meta = SUB_PROGRAM_METADATA[ctx.targetSubProgramKey];
  const required = meta?.tierRequirement;
  if (!required || required.length === 0) {
    return { pass: true, reason: "No tier requirement on target" };
  }
  const tier = ctx.profile?.experienceTier;
  if (!tier) return { pass: true, reason: "No tier yet — allow (fresh user)" };
  if (required.includes(tier as "novice" | "intermediate" | "advanced")) {
    return { pass: true, reason: `Tier ${tier} ∈ {${required.join(",")}}` };
  }
  return {
    pass: false,
    reason: `Tier ${tier} not in required {${required.join(",")}}`,
  };
};

export function registerBuiltInGates(): void {
  registerGate("parqCleared", parqCleared);
  registerGate("aclLsi90", aclLsi90);
  registerGate("hqRatio60", hqRatio60);
  registerGate("acogScreen", acogScreen);
  // Task #300 additions
  registerGate("weeks0to6Postpartum", weeks0to6Postpartum);
  registerGate("weeks6to12Postpartum", weeks6to12Postpartum);
  registerGate("weeks12PlusPostpartum", weeks12PlusPostpartum);
  registerGate("noActiveDoming30d", noActiveDoming30d);
  registerGate("tierAllowed", tierAllowed);
}

registerBuiltInGates();
