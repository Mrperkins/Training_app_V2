// Recovery Coach corrective block — injected into the active workout screen.
//
// When the user has an active guided recovery protocol, this prepends the
// current phase's corrective + mobility drills to today's session ("do these
// first"), plus the phase's load-gating warning. The protocol content is pure
// shared data, so we only need to fetch the user's active region/phase.

import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { HeartPulse, ArrowRight } from "lucide-react";
import { C } from "@/lib/volt";
import {
  REHAB_PROTOCOLS, REHAB_PHASE_LABELS,
  type RegionKey, type RehabPhaseKey, type RehabDrill,
} from "@shared/rehab-protocols";

type ActiveResp = { active: { id: number; region: RegionKey; phase: RehabPhaseKey } | null };

function Drill({ d }: { d: RehabDrill }) {
  return (
    <div style={{ display: "flex", gap: 8, padding: "6px 0", borderTop: `1px solid ${C.seam}` }}>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.t1 }}>
        {d.name} <span style={{ color: C.volt, fontWeight: 800 }}>· {d.dose}</span>
      </span>
    </div>
  );
}

export default function RecoveryCoachBlock() {
  const [, navigate] = useLocation();
  const { data } = useQuery<ActiveResp>({ queryKey: ["/api/rehab/protocols/active"] });
  const active = data?.active;
  if (!active || !(active.region in REHAB_PROTOCOLS)) return null;

  const protocol = REHAB_PROTOCOLS[active.region];
  const phase = protocol.phases.find((p) => p.key === active.phase) ?? protocol.phases[0];
  const phaseLabel = REHAB_PHASE_LABELS[phase.key];
  const showAvoid = phase.key !== "return" && protocol.avoidWhileAcute.length > 0;

  return (
    <div
      data-testid="block-recovery-coach-workout"
      style={{
        margin: "12px 16px 0", padding: "14px 16px",
        background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `3px solid ${C.volt}`,
        borderRadius: 12,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
        <HeartPulse size={15} color={C.volt} />
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: C.volt }}>
          Recovery Coach · {protocol.title.replace(" Recovery Path", "")} · {phaseLabel}
        </span>
      </div>
      <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.4, marginBottom: 8 }}>
        Do these first today — {phase.goal.charAt(0).toLowerCase() + phase.goal.slice(1)}
      </div>

      {showAvoid && (
        <div style={{ fontSize: 11.5, color: C.amber, marginBottom: 8, lineHeight: 1.4 }}>
          ⚠ Lay off while you recover: {protocol.avoidWhileAcute.join(" · ")}
        </div>
      )}

      <div>
        {phase.exercises.map((d, i) => <Drill key={`e${i}`} d={d} />)}
        {phase.stretches.map((d, i) => <Drill key={`s${i}`} d={d} />)}
      </div>

      <button
        type="button"
        data-testid="button-open-recovery-coach"
        onClick={() => navigate("/recovery-coach")}
        style={{
          marginTop: 10, display: "inline-flex", alignItems: "center", gap: 5,
          padding: "6px 12px", borderRadius: 8, background: "transparent",
          color: C.volt, border: `1px solid ${C.seam}`, fontSize: 11.5, fontWeight: 700, cursor: "pointer",
        }}
      >
        Open Recovery Coach <ArrowRight size={13} />
      </button>
    </div>
  );
}
