// Task #299 — Dynamic programming state-machine substrate (shared types).
//
// This module defines the cross-cutting types every pathway plugs into. The
// concrete sub-program graphs (MED Base, APRE 10, McGill Big 3, ACL RTS,
// Trimester locks, Lactation kcal injection, etc.) live with the pathway
// implementations (Task #300) and are *registered* at runtime against the
// types declared here — the substrate itself never enumerates them.
//
// Design notes:
//   • Sub-programs are STRING KEYS, not DB rows. A pathway plug-in supplies
//     a `PathwayGraph` describing the keys, the ordering, the entry gates,
//     and the trigger conditions that drive transitions. This means a new
//     pathway can be added or an existing graph reshaped without a schema
//     migration.
//   • Trigger keys are likewise strings. Server/state-machine/triggers.ts
//     ships built-ins (pain24h, lowEa, weightLossPlateau, anchorDate,
//     mesocycleComplete) and exposes a `registerTrigger` API so a pathway
//     can plug in custom triggers (e.g. ACL hop test, postpartum DRA
//     phase advance) without touching the engine.
//   • Gate keys mirror the trigger pattern. A sub-program declares the
//     entry gates that must pass before the engine will move an athlete
//     into it (e.g. PAR-Q+ cleared, LSI ≥ 90%, ACOG screen passed).
//   • Decisions are coarse — `advance | hold | regress | swap | none` —
//     because finer-grained load/rep tweaks remain the responsibility of
//     the existing progression-engine.ts. The state machine decides which
//     sub-program a user is on; the progression engine decides what
//     happens *inside* that sub-program.

export const EXPERIENCE_TIERS = ["novice", "intermediate", "advanced"] as const;
export type ExperienceTier = (typeof EXPERIENCE_TIERS)[number];

// Trigger keys — opaque strings; the substrate ships these built-ins and
// pathways may register more. Listed here for documentation only; the
// trigger registry is the source of truth at runtime.
export type BuiltInTriggerKey =
  | "pain24h"
  | "lowEa"
  | "weightLossPlateau"
  | "anchorDate"
  | "mesocycleComplete"
  | "coachOverride";
export type TriggerKey = BuiltInTriggerKey | (string & {});

// Gate keys — same pattern. Entry requirements a sub-program can declare.
export type BuiltInGateKey =
  | "parqCleared"
  | "aclLsi90"
  | "hqRatio60"
  | "acogScreen";
export type GateKey = BuiltInGateKey | (string & {});

// Coarse decisions the engine emits per evaluation. The engine's job is to
// either pin the athlete on the same sub-program (`none`) or switch them
// to a different key (`swap`); `advance | hold | regress` are emitted by
// the pain-rule trigger to signal informational transitions that do not
// necessarily change the active sub-program but DO write a transition row
// so the coach can see the signal in the feed.
export type DecisionKind = "advance" | "hold" | "regress" | "swap" | "none";

// Severity is shared across triggers and gates so the coach alert engine
// can use a single mapping when deciding whether to surface a transition
// as a high-priority alert.
export type Severity = "info" | "warn" | "high";

// Result of evaluating one trigger for one athlete. The engine collects
// these from every trigger registered against the active sub-program's
// `transitions` array and, if any one fires with a non-null `nextKey`,
// performs the transition (subject to gates + coach overrides).
export interface TriggerEvaluation {
  fired: boolean;
  // The sub-program the athlete should move to if `fired === true`.
  // null/undefined means "fired but informational" — the engine writes a
  // transition row with applied=false and the original key preserved.
  nextKey?: string | null;
  severity: Severity;
  reason: string;
  // Optional structured payload for the transition row + coach UI.
  payload?: Record<string, unknown>;
}

// Result of evaluating one gate. Sub-programs use these to refuse entry
// when the athlete hasn't satisfied prerequisites (e.g. PAR-Q+ clearance,
// hop-test LSI, ACOG screen).
export interface GateEvaluation {
  pass: boolean;
  reason: string;
}

// Per-sub-program declaration. The pathway plug-in supplies these.
export interface SubProgramDefinition {
  key: string;            // unique within the pathway (e.g. "wed.realization")
  label: string;          // human-readable for UI (e.g. "Realization / Peak Week")
  pathway: string;        // pathway this sub-program belongs to
  // Entry gates — every gate must pass before the engine will move the
  // athlete into this sub-program. An empty/undefined array means no
  // gates (default for substrate's bundled "base" placeholder).
  gates?: GateKey[];
  // Outbound transitions — when one of these triggers fires, the engine
  // routes the athlete to the trigger's `nextKey`. Order matters: the
  // first trigger that fires wins, so pathway authors should list the
  // most urgent transitions first (e.g. pain24h before mesocycleComplete).
  transitions?: TriggerKey[];
}

export interface PathwayGraph {
  pathway: string;
  // The sub-program the engine seeds an athlete onto when first joining
  // the pathway (or after a coach clears the override).
  initialKey: string;
  subPrograms: SubProgramDefinition[];
  // Substrate-level transition contract for cross-cutting detectors.
  // When `lowEa`, `weightLossPlateau`, etc. fire WITHOUT picking a
  // pathway-specific `nextKey`, the engine consults this map to route
  // the athlete into a guard sub-program (e.g. RED-S guard, diet-break
  // block). Without an entry here a fired detector remains
  // informational, which is sometimes desirable (e.g. anchor-date-only
  // pathways that don't carry nutrition guards).
  guardKeys?: Partial<Record<TriggerKey, string>>;
}
