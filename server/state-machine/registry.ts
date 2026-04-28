// Task #299 — Pathway-graph registry for the state-machine substrate.
//
// A pathway graph maps the pathway name (the value already on
// userProfiles.pathway) to the set of sub-programs that pathway uses, the
// initial sub-program every athlete starts on, and (via each
// SubProgramDefinition) the gates and transitions that govern movement
// through the graph.
//
// The substrate ships only a tiny `default` graph (a single "base" sub-
// program with no triggers) so any pathway that hasn't yet registered a
// graph still works without crashing the engine. Real pathway graphs are
// registered by `pathway-default.ts` (this task — wedding example) and by
// the pathway plug-ins delivered in Task #300.

import type { PathwayGraph, SubProgramDefinition } from "@shared/state-machine";

const graphs = new Map<string, PathwayGraph>();

export const DEFAULT_PATHWAY_KEY = "_default";
export const DEFAULT_SUB_PROGRAM_KEY = "base";

const defaultGraph: PathwayGraph = {
  pathway: DEFAULT_PATHWAY_KEY,
  initialKey: DEFAULT_SUB_PROGRAM_KEY,
  subPrograms: [
    {
      key: DEFAULT_SUB_PROGRAM_KEY,
      label: "Base",
      pathway: DEFAULT_PATHWAY_KEY,
      gates: [],
      // The default graph still listens for the cross-cutting safety
      // triggers (pain24h, lowEa, coachOverride) so even an unregistered
      // pathway gets the substrate's pain rule + RED-S guard for free.
      // pain24h has no nextKey, so it's informational here — the engine
      // surfaces the alert without changing the active key.
      transitions: ["pain24h", "lowEa", "coachOverride"],
    },
  ],
};

graphs.set(DEFAULT_PATHWAY_KEY, defaultGraph);

export function registerPathwayGraph(graph: PathwayGraph): void {
  graphs.set(graph.pathway, graph);
}

// Returns the graph for `pathway`, falling back to the default. Callers
// always get something usable — never undefined — which keeps the engine
// loop free of null-checks.
export function getPathwayGraph(pathway: string | null | undefined): PathwayGraph {
  if (!pathway) return graphs.get(DEFAULT_PATHWAY_KEY)!;
  return graphs.get(pathway) ?? graphs.get(DEFAULT_PATHWAY_KEY)!;
}

export function findSubProgram(
  pathway: string | null | undefined,
  key: string | null | undefined,
): SubProgramDefinition | undefined {
  if (!key) return undefined;
  const graph = getPathwayGraph(pathway);
  return graph.subPrograms.find((s) => s.key === key);
}

// "One level back" in the graph — used by the pain regression flow so a
// high pain score regresses an athlete by exactly one step (per spec)
// rather than dumping them all the way back to initialKey. Order is the
// authored order of `subPrograms` in the pathway's PathwayGraph; pathway
// authors put earlier blocks first by convention. If the athlete is
// already on the first sub-program, the predecessor is the same key
// (engine then writes a deduped audit row instead of a key change).
export function findPredecessor(
  graph: PathwayGraph,
  currentKey: string,
): string {
  const idx = graph.subPrograms.findIndex((s) => s.key === currentKey);
  if (idx <= 0) return currentKey;
  return graph.subPrograms[idx - 1].key;
}

export function listRegisteredPathways(): string[] {
  return Array.from(graphs.keys());
}

export function _resetGraphRegistryForTests(): void {
  graphs.clear();
  graphs.set(DEFAULT_PATHWAY_KEY, defaultGraph);
}
