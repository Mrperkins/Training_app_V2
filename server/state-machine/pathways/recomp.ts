// Task #300 — Recomp pathway graph.
//
// Three sub-programs:
//   rec.baseline      — LBM-anchored protein, carb cycling (entry point)
//   rec.dup           — Daily Undulating Periodization for intermediates+
//   rec.redsDeload    — Auto-triggered RED-S Prevention Deload (RPE ≤ 6)
//
// guardKeys routes lowEa to the deload — the EA monitor's whole point on
// recomp is to catch under-fueled lifters before they break down. Plateau
// also routes there because for recomp athletes a stalled scale + a
// stalled lift means we recover before pushing.

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "recomp",
  initialKey: "rec.baseline",
  guardKeys: {
    lowEa: "rec.redsDeload",
    weightLossPlateau: "rec.redsDeload",
  },
  subPrograms: [
    {
      key: "rec.baseline",
      label: "Baseline Recomp",
      pathway: "recomp",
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
      key: "rec.dup",
      label: "DUP (Hypertrophy / Power / Strength)",
      pathway: "recomp",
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
      key: "rec.redsDeload",
      label: "RED-S Prevention Deload",
      pathway: "recomp",
      gates: [],
      transitions: ["pain24h", "coachOverride"],
    },
  ],
});
