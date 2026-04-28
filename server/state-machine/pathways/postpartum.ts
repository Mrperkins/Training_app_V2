// Task #300 — Postpartum pathway graph.
//
// Three sub-programs replace the legacy single-phase postpartum logic:
//   pp.phase1            — Phase 1 Core Restoration (0-6 wks)  [entry point]
//   pp.phase2            — Phase 2 Load Transfer    (6-12 wks)
//   pp.returnToRunning   — Return to Running        (12+ wks)
//
// Transitions fire off the postpartumPhase trigger which reads the
// athlete's postpartumStartDate. Phase 2 entry requires the
// noActiveDoming30d gate so a vision-detected (or self-reported) doming
// flag in the prior 30 days holds the athlete back. Return to Running
// also requires noActiveDoming30d AND the 12+ week window gate.
//
// domingDetected is wired as an outbound trigger on Phase 2 specifically
// — when the camera doming detector flags a rep, the engine instantly
// regresses to Phase 1 and emits a high-severity coach alert. Phase 1
// already lists pain24h + coachOverride; doming on Phase 1 itself just
// writes a deduped audit row (the athlete is already at the safest key).

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "postpartum",
  initialKey: "pp.phase1",
  guardKeys: {
    // Lactating mothers commonly trip the EA detector by virtue of
    // breastfeeding's energy cost — surface as informational, do not
    // auto-route into a guard sub-program. The lactationAdjustment
    // helper in shared/postpartum.ts handles the kcal/protein injection
    // separately.
  },
  subPrograms: [
    {
      key: "pp.phase1",
      label: "Phase 1 — Core Restoration",
      pathway: "postpartum",
      // Task #300 — week-window gate enforces the 0-6 wks invariant so
      // even a stale cached state can't violate the safety boundary.
      gates: ["parqCleared", "weeks0to6Postpartum"],
      transitions: ["pain24h", "postpartumPhase", "coachOverride"],
    },
    {
      key: "pp.phase2",
      label: "Phase 2 — Load Transfer",
      pathway: "postpartum",
      gates: ["parqCleared", "noActiveDoming30d", "weeks6to12Postpartum"],
      transitions: ["pain24h", "domingDetected", "postpartumPhase", "coachOverride"],
    },
    {
      key: "pp.returnToRunning",
      label: "Return to Running",
      pathway: "postpartum",
      gates: ["parqCleared", "noActiveDoming30d", "weeks12PlusPostpartum"],
      transitions: ["pain24h", "domingDetected", "postpartumPhase", "coachOverride"],
    },
  ],
});
