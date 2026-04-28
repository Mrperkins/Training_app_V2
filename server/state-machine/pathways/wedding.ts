// Task #300 — Wedding Prep pathway graph.
//
// Three time-anchored sub-programs (the substrate's bundled wedding example
// from Task #299 is replaced/expanded here to include the dedicated peak
// week block):
//   wed.accumulation  — Hypertrophy Base (12-4 weeks out) [entry point]
//   wed.realization   — Fatigue-Shedding Taper (14-7 days out)
//   wed.peakWeek      — Peak Week Manipulation (7-1 days out)
//   wed.transition    — Post-Event recovery
//
// All transitions fire off the anchorDate trigger which reads the wedding
// event date from userProfiles.weddingEventDate and consults
// shared/wedding-prep.ts to pick the block. We add wed.peakWeek as a
// distinct key from wed.realization so the workout layer can apply the
// glycogen-loading nutrition cues only in the final 7 days.

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "wedding",
  initialKey: "wed.accumulation",
  guardKeys: {
    lowEa: "wed.redsGuard",
    weightLossPlateau: "wed.redsGuard",
  },
  subPrograms: [
    {
      key: "wed.accumulation",
      label: "Hypertrophy Base (Accumulation)",
      pathway: "wedding",
      gates: ["parqCleared"],
      transitions: [
        "anchorDate",
        "pain24h",
        "lowEa",
        "weightLossPlateau",
        "coachOverride",
      ],
    },
    {
      key: "wed.realization",
      label: "Fatigue-Shedding Taper",
      pathway: "wedding",
      gates: [],
      transitions: [
        "anchorDate",
        "pain24h",
        "lowEa",
        "weightLossPlateau",
        "coachOverride",
      ],
    },
    {
      key: "wed.peakWeek",
      label: "Peak Week Manipulation",
      pathway: "wedding",
      gates: [],
      transitions: ["anchorDate", "pain24h", "coachOverride"],
    },
    {
      key: "wed.transition",
      label: "Post-Event Transition",
      pathway: "wedding",
      gates: [],
      transitions: ["anchorDate", "pain24h", "lowEa", "coachOverride"],
    },
    {
      key: "wed.redsGuard",
      label: "RED-S / Plateau Guard",
      pathway: "wedding",
      gates: [],
      transitions: ["pain24h", "coachOverride"],
    },
  ],
});
