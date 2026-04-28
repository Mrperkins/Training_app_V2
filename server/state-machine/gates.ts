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

export function registerBuiltInGates(): void {
  registerGate("parqCleared", parqCleared);
  registerGate("aclLsi90", aclLsi90);
  registerGate("hqRatio60", hqRatio60);
  registerGate("acogScreen", acogScreen);
}

registerBuiltInGates();
