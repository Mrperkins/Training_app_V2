// Task #300 — Hypertrophy pathway graph.
//
// Three sub-programs:
//   hyp.accumulation     — 4-week volume block (default entry point)
//   hyp.intensification  — 4-week intensity block (APRE 6) after meso done
//   hyp.vbtPower         — Velocity-Based Power Block (advanced only)
//
// vbtVelocityLoss is wired as an outbound trigger on hyp.vbtPower so the
// engine has audit visibility when the auto-stop fires (the actual set
// termination happens client-side; the engine's job is to record the
// signal and surface it on the coach feed).

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "hypertrophy",
  initialKey: "hyp.accumulation",
  guardKeys: {
    lowEa: "hyp.accumulation",
    weightLossPlateau: "hyp.accumulation",
  },
  subPrograms: [
    {
      key: "hyp.accumulation",
      label: "Accumulation",
      pathway: "hypertrophy",
      gates: ["parqCleared"],
      transitions: ["pain24h", "lowEa", "mesocycleComplete", "coachOverride"],
    },
    {
      key: "hyp.intensification",
      label: "Intensification (APRE 6)",
      pathway: "hypertrophy",
      gates: ["parqCleared"],
      transitions: ["pain24h", "lowEa", "mesocycleComplete", "coachOverride"],
    },
    {
      key: "hyp.vbtPower",
      label: "Velocity-Based Power Block",
      pathway: "hypertrophy",
      gates: ["parqCleared"],
      transitions: [
        "pain24h",
        "vbtVelocityLoss",
        "mesocycleComplete",
        "coachOverride",
      ],
    },
  ],
});
