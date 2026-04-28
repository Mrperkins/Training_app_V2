// Task #299 — Bundled wedding pathway as proof-of-substrate.
//
// This file shows how Task #300's pathway plug-ins will register their
// graphs. The wedding pathway has three sub-programs the engine moves
// through purely on the anchor-date trigger:
//   wed.accumulation  → high-volume base block, default entry point
//   wed.realization   → 14d-out peaking block (computeWeddingPrepBlock)
//   wed.transition    → post-event recovery
//
// Every sub-program also listens to pain24h + lowEa + coachOverride so
// the safety triggers apply across the whole graph, not just one node.
//
// Importing this file from server/index.ts (or routes.ts boot) is what
// activates the registration — the registry is purely in-memory.

import { registerPathwayGraph } from "./registry";

registerPathwayGraph({
  pathway: "wedding",
  initialKey: "wed.accumulation",
  subPrograms: [
    {
      key: "wed.accumulation",
      label: "Accumulation / Intensification",
      pathway: "wedding",
      gates: [],
      // anchorDate first so we route into Realization the moment the
      // calendar is within 14d of the event; safety triggers second.
      transitions: ["anchorDate", "pain24h", "lowEa", "coachOverride"],
    },
    {
      key: "wed.realization",
      label: "Realization / Peak Week",
      pathway: "wedding",
      gates: [],
      transitions: ["anchorDate", "pain24h", "lowEa", "coachOverride"],
    },
    {
      key: "wed.transition",
      label: "Post-Event Transition",
      pathway: "wedding",
      gates: [],
      transitions: ["anchorDate", "pain24h", "lowEa", "coachOverride"],
    },
  ],
});
