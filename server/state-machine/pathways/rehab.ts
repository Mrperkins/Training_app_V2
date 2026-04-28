// Task #300 — Rehab pathway graph.
//
// Four condition-specific sub-programs. Unlike the goal-driven pathways,
// the rehab graph is "pick one and stay there" — the rehab intake routes
// the athlete to ONE of these on enrollment via the coachOverride
// mechanism, and the engine's own auto-transitions are limited to safety
// (pain24h) and clinical clearance gates (LSI, H:Q). Phase progression
// inside each sub-program is handled by the rehab-progression service
// rather than the state machine.
//
// initialKey defaults to lumbar — the most common presentation in the
// rehab intake — so the engine never crashes on a rehab athlete with no
// coach override yet. The intake flow always sets the override before the
// athlete's first session.

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "rehab",
  initialKey: "reh.lumbar",
  guardKeys: {
    // Rehab pathway intentionally has no RED-S / plateau guard sub-program
    // — those detectors fire informationally and the coach handles them
    // out-of-band. We DON'T want a stuck rehab athlete getting yanked from
    // their condition-specific protocol.
  },
  subPrograms: [
    {
      key: "reh.lumbar",
      label: "Lumbar Disc / Low Back",
      pathway: "rehab",
      gates: ["parqCleared"],
      transitions: ["pain24h", "coachOverride"],
    },
    {
      key: "reh.rotatorCuff",
      label: "Rotator Cuff Post-Op (ERAS)",
      pathway: "rehab",
      gates: ["parqCleared"],
      transitions: ["pain24h", "postOpWeek", "coachOverride"],
    },
    {
      key: "reh.aclRts",
      label: "ACL Return-to-Sport",
      pathway: "rehab",
      // LSI ≥ 90% AND H:Q ≥ 60% required for entry into RTS.
      gates: ["parqCleared", "aclLsi90", "hqRatio60"],
      transitions: ["pain24h", "coachOverride"],
    },
    {
      key: "reh.ankle",
      label: "Lateral Ankle Sprain",
      pathway: "rehab",
      gates: ["parqCleared"],
      transitions: ["pain24h", "coachOverride"],
    },
  ],
});
