// Task #300 — Intrapartum (prenatal) pathway graph.
//
// Three trimester-gated sub-programs:
//   int.t1Base       — Trimester 1 Base Building (entry point)
//   int.t2t3Mods     — Trimester 2 & 3 Modifications (supine + balance lock)
//   int.pelvicBio    — Pelvic Biomechanics & Opening (last 4 weeks)
//
// Transitions fire off the trimester trigger which reads dueDate (EDD)
// and computes gestational age. Every sub-program also requires the ACOG
// screen gate so an unscreened pregnant athlete can never auto-progress.
//
// guardKeys is empty — RED-S and plateau detectors should NOT route a
// pregnant athlete into a guard sub-program. Their nutrition needs are
// orthogonal to the standard fat-loss / recomp signals; we surface
// informational alerts via the coach feed and let the coach handle them
// out of band.

import { registerPathwayGraph } from "../registry";

registerPathwayGraph({
  pathway: "intrapartum",
  initialKey: "int.t1Base",
  guardKeys: {},
  subPrograms: [
    {
      key: "int.t1Base",
      label: "Trimester 1 Base Building",
      pathway: "intrapartum",
      gates: ["parqCleared", "acogScreen"],
      transitions: ["pain24h", "trimester", "coachOverride"],
    },
    {
      key: "int.t2t3Mods",
      label: "Trimester 2 & 3 Modifications",
      pathway: "intrapartum",
      gates: ["parqCleared", "acogScreen"],
      transitions: ["pain24h", "trimester", "coachOverride"],
    },
    {
      key: "int.pelvicBio",
      label: "Pelvic Biomechanics & Opening",
      pathway: "intrapartum",
      gates: ["parqCleared", "acogScreen"],
      transitions: ["pain24h", "trimester", "coachOverride"],
    },
  ],
});
