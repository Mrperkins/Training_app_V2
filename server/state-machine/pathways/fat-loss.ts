// Task #300 — Fat Loss pathway graph.
//
// Three sub-programs:
//   fl.medBase     — MED Base for novices / busy professionals (entry point)
//   fl.apre10      — Autoregulated Hypertrophy (APRE 10) for intermediates+
//   fl.metResens   — Metabolic Resensitization diet break (auto-triggered)
//
// guardKeys routes both lowEa AND weightLossPlateau into the diet-break
// sub-program — that's the spec-mandated response to a stuck cut on Fat
// Loss. Coach can clear the override afterwards to resume MED/APRE.

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "fatLoss",
  initialKey: "fl.medBase",
  guardKeys: {
    lowEa: "fl.metResens",
    weightLossPlateau: "fl.metResens",
  },
  subPrograms: [
    {
      key: "fl.medBase",
      label: "MED Base",
      pathway: "fatLoss",
      gates: ["parqCleared"],
      transitions: [
        "pain24h",
        "lowEa",
        "weightLossPlateau",
        "mesocycleComplete",
        "coachOverride",
      ],
    },
    {
      key: "fl.apre10",
      label: "Autoregulated Hypertrophy (APRE 10)",
      pathway: "fatLoss",
      gates: ["parqCleared"],
      transitions: [
        "pain24h",
        "lowEa",
        "weightLossPlateau",
        "mesocycleComplete",
        "coachOverride",
      ],
    },
    {
      key: "fl.metResens",
      label: "Metabolic Resensitization",
      pathway: "fatLoss",
      gates: [],
      transitions: ["pain24h", "coachOverride"],
    },
  ],
});
