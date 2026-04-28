// Task #300 — Pathway-graph plug-in barrel.
//
// Importing this file activates registration for all seven pathway graphs
// (registerPathwayGraph is called as a side effect of each module load).
// server/index.ts boot path imports this barrel exactly once, before the
// state-machine scheduler kicks off, so getPathwayGraph() always resolves
// to a real graph by the time any worker can land.

import "./fat-loss";
import "./hypertrophy";
import "./recomp";
import "./rehab";
import "./wedding";
import "./intrapartum";
import "./postpartum";

import { listRegisteredPathways, getPathwayGraph } from "../registry";
import { SUB_PROGRAM_METADATA } from "@shared/sub-programs";

// Boot-time parity check: every sub-program key the state-machine engine
// can land on MUST also have a metadata entry so the UI can render
// label + rationale + locked-exercise list. Missing entries warn loudly
// at boot — better to surface a UI label gap on day one than silently
// render an unlabelled "active sub-program: hyp.intensification" card
// to the athlete.
export function assertSubProgramMetadataParity(): void {
  const missing: string[] = [];
  for (const pathway of listRegisteredPathways()) {
    const graph = getPathwayGraph(pathway);
    for (const sub of graph.subPrograms) {
      if (!SUB_PROGRAM_METADATA[sub.key]) {
        missing.push(`${pathway}:${sub.key}`);
      }
    }
  }
  if (missing.length > 0) {
    console.warn(
      `[state-machine] sub-program metadata missing for: ${missing.join(", ")} — UI will fall back to the raw key`,
    );
  } else {
    console.log(
      `[state-machine] all ${listRegisteredPathways().length} pathways registered with sub-program metadata coverage`,
    );
  }
}

assertSubProgramMetadataParity();
