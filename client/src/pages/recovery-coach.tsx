// Page: Recovery Coach — the non-licensed "PT coach".
//
// Routes an athlete's reported pain/injury into a phased, PT-style recovery
// path (corrective work, mobility, recovery actions) with progression criteria
// and red-flag warnings. Suggests a path from the latest active pain report,
// and lets the user start / advance / finish a guided protocol. Every surface
// keeps the safety disclaimer + red-flag escalation visible.

import { useState, type CSSProperties } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  HeartPulse, ShieldAlert, ChevronRight, ChevronDown, CheckCircle2,
  ArrowRight, Activity, Stethoscope,
} from "lucide-react";
import { C } from "@/lib/volt";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type {
  RehabProtocol, RegionKey, RehabPhaseKey, RehabPhase, RehabDrill,
} from "@shared/rehab-protocols";

const D = {
  bg: C.ink, card: C.ink2, card2: C.ink3, border: C.seam, volt: C.volt,
  t1: C.t1, t2: C.t2, t3: C.t3, t4: C.t4,
  emerald: C.emerald, amber: C.amber, crimson: C.crimson, sapphire: C.sapphire,
  sans: "'DM Sans',sans-serif", disp: "'Rajdhani',sans-serif",
};

type ProtocolsResp = {
  disclaimer: string;
  universalRedFlags: string[];
  regions: Array<{ region: RegionKey; title: string; label: string; commonPatterns: string[] }>;
  protocols: Record<RegionKey, RehabProtocol>;
  phaseLabels: Record<RehabPhaseKey, string>;
  active: { id: number; region: RegionKey; phase: RehabPhaseKey; startedAt: string } | null;
  suggestion: { region: RegionKey; label: string; painReportId: number; severity: number } | null;
};

function Card({ children, style }: { children: React.ReactNode; style?: CSSProperties }) {
  return <div style={{ background: D.card, border: `1px solid ${D.border}`, borderRadius: 12, padding: "18px 20px", ...style }}>{children}</div>;
}

function DrillRow({ d, accent }: { d: RehabDrill; accent: string }) {
  return (
    <div style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: `1px solid ${D.border}` }}>
      <div style={{ width: 4, borderRadius: 2, background: accent, flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: D.t1 }}>{d.name} <span style={{ color: accent, fontWeight: 800 }}>· {d.dose}</span></div>
        <div style={{ fontSize: 12, color: D.t3, marginTop: 2, lineHeight: 1.4 }}>{d.cue}</div>
      </div>
    </div>
  );
}

function PhaseBlock({ phase, phaseLabel, accent }: { phase: RehabPhase; phaseLabel: string; accent: string }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: accent, fontFamily: D.disp, letterSpacing: 0.5, textTransform: "uppercase" }}>{phaseLabel}</span>
        <span style={{ fontSize: 11, color: D.t4 }}>{phase.durationGuide}</span>
      </div>
      <p style={{ fontSize: 12.5, color: D.t2, margin: "4px 0 12px", lineHeight: 1.45 }}>{phase.goal}</p>

      <SubHead>Corrective work</SubHead>
      {phase.exercises.map((d, i) => <DrillRow key={i} d={d} accent={D.volt} />)}

      <SubHead>Mobility &amp; stretches</SubHead>
      {phase.stretches.map((d, i) => <DrillRow key={i} d={d} accent={D.sapphire} />)}

      <SubHead>Recovery</SubHead>
      <ul style={{ margin: "4px 0 12px", paddingLeft: 16 }}>
        {phase.recovery.map((r, i) => <li key={i} style={{ fontSize: 12.5, color: D.t2, marginBottom: 3, lineHeight: 1.4 }}>{r}</li>)}
      </ul>

      <SubHead>Move on when</SubHead>
      <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>
        {phase.progressionCriteria.map((r, i) => (
          <li key={i} style={{ fontSize: 12.5, color: D.emerald, marginBottom: 3, lineHeight: 1.4 }}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

function SubHead({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: D.t4, margin: "12px 0 2px" }}>{children}</div>;
}

function RedFlags({ regionFlags, universal }: { regionFlags: string[]; universal: string[] }) {
  return (
    <Card style={{ background: "rgba(239,68,68,0.06)", borderColor: "rgba(239,68,68,0.35)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <ShieldAlert size={16} color={D.crimson} />
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: D.crimson }}>Stop &amp; see a professional if…</span>
      </div>
      <ul style={{ margin: 0, paddingLeft: 16 }}>
        {[...regionFlags, ...universal].map((f, i) => (
          <li key={i} style={{ fontSize: 12.5, color: D.t2, marginBottom: 4, lineHeight: 1.4 }}>{f}</li>
        ))}
      </ul>
    </Card>
  );
}

export default function RecoveryCoachPage() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { data, isLoading } = useQuery<ProtocolsResp>({ queryKey: ["/api/rehab/protocols"] });
  const [openRegion, setOpenRegion] = useState<RegionKey | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["/api/rehab/protocols"] });
  const startMut = useMutation({
    mutationFn: async (vars: { region: RegionKey; painReportId?: number }) =>
      apiRequest("POST", "/api/rehab/protocols/start", vars),
    onSuccess: () => { invalidate(); toast({ title: "Recovery path started" }); },
    onError: (e: any) => toast({ title: "Could not start", description: e?.message, variant: "destructive" }),
  });
  const advanceMut = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/rehab/protocols/advance", {}),
    onSuccess: (r: any) => { invalidate(); toast({ title: r?.completed ? "Path complete — nice work" : "Advanced to next phase" }); },
    onError: (e: any) => toast({ title: "Could not advance", description: e?.message, variant: "destructive" }),
  });
  const stopMut = useMutation({
    mutationFn: async (abandon: boolean) => apiRequest("POST", "/api/rehab/protocols/complete", { abandon }),
    onSuccess: () => { invalidate(); toast({ title: "Path closed" }); },
    onError: (e: any) => toast({ title: "Could not close", description: e?.message, variant: "destructive" }),
  });

  const wrap: CSSProperties = { minHeight: "100vh", background: D.bg, color: D.t1, fontFamily: D.sans, padding: "24px 16px 64px", maxWidth: 760, margin: "0 auto" };

  if (isLoading || !data) {
    return <div style={wrap} data-testid="page-recovery-coach"><div style={{ color: D.t4 }}>Loading recovery paths…</div></div>;
  }

  const active = data.active;
  const activeProtocol = active ? data.protocols[active.region] : null;
  const activePhase = active && activeProtocol ? activeProtocol.phases.find(p => p.key === active.phase) : null;
  const isFinalPhase = activeProtocol && active ? activeProtocol.phases[activeProtocol.phases.length - 1].key === active.phase : false;

  return (
    <div style={wrap} data-testid="page-recovery-coach">
      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <HeartPulse size={22} color={D.volt} />
          <span style={{ fontSize: 22, fontWeight: 700, fontFamily: D.disp, letterSpacing: 1, textTransform: "uppercase" }}>Recovery Coach</span>
        </div>
        <div style={{ color: D.t4, fontSize: 13 }}>PT-style guided paths for your aches &amp; injuries</div>
      </div>

      {/* Persistent safety disclaimer */}
      <Card style={{ background: "rgba(245,158,11,0.06)", borderColor: "rgba(245,158,11,0.3)", marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <Stethoscope size={15} color={D.amber} style={{ flexShrink: 0, marginTop: 2 }} />
          <p style={{ fontSize: 12, color: D.t2, margin: 0, lineHeight: 1.5 }}>{data.disclaimer}</p>
        </div>
      </Card>

      {/* Suggestion from latest active pain report */}
      {!active && data.suggestion && (
        <Card style={{ marginBottom: 16, borderColor: D.volt }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <Activity size={16} color={D.volt} />
            <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", color: D.volt }}>Suggested for you</span>
          </div>
          <p style={{ fontSize: 13.5, color: D.t1, margin: "0 0 12px", lineHeight: 1.45 }}>
            You reported <b>{data.suggestion.label}</b> pain ({data.suggestion.severity}/10). Start the matching recovery path?
          </p>
          <button
            data-testid="button-start-suggested"
            onClick={() => startMut.mutate({ region: data.suggestion!.region, painReportId: data.suggestion!.painReportId })}
            disabled={startMut.isPending}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9, background: D.volt, color: C.ink, border: "none", fontSize: 13, fontWeight: 800, cursor: "pointer" }}
          >
            Start {data.suggestion.label} path <ArrowRight size={15} />
          </button>
        </Card>
      )}

      {/* Active protocol */}
      {active && activeProtocol && activePhase && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 18 }}>
          <Card style={{ borderColor: D.volt }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <span style={{ fontSize: 16, fontWeight: 800, color: D.t1 }}>{activeProtocol.title}</span>
              <span style={{ fontSize: 10, fontWeight: 800, color: D.volt, letterSpacing: 0.5, textTransform: "uppercase" }}>Active</span>
            </div>
            {/* Phase progress */}
            <div style={{ display: "flex", gap: 6, margin: "10px 0 16px" }}>
              {activeProtocol.phases.map((p) => {
                const reached = activeProtocol.phases.findIndex(x => x.key === active.phase) >= activeProtocol.phases.findIndex(x => x.key === p.key);
                return (
                  <div key={p.key} style={{ flex: 1, textAlign: "center" }}>
                    <div style={{ height: 4, borderRadius: 2, background: reached ? D.volt : D.border }} />
                    <div style={{ fontSize: 9.5, marginTop: 4, color: p.key === active.phase ? D.volt : D.t4, fontWeight: p.key === active.phase ? 800 : 600 }}>{data.phaseLabels[p.key]}</div>
                  </div>
                );
              })}
            </div>

            {activeProtocol.avoidWhileAcute.length > 0 && active.phase !== "return" && (
              <div style={{ fontSize: 11.5, color: D.amber, marginBottom: 12 }}>
                ⚠ Lay off: {activeProtocol.avoidWhileAcute.join(" · ")}
              </div>
            )}

            <PhaseBlock phase={activePhase} phaseLabel={data.phaseLabels[activePhase.key]} accent={D.volt} />

            <div style={{ display: "flex", gap: 8, marginTop: 18, flexWrap: "wrap" }}>
              <button
                data-testid="button-advance-phase"
                onClick={() => advanceMut.mutate()}
                disabled={advanceMut.isPending}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9, background: D.volt, color: C.ink, border: "none", fontSize: 13, fontWeight: 800, cursor: "pointer" }}
              >
                {isFinalPhase ? <><CheckCircle2 size={15} /> Mark recovered</> : <>Advance phase <ChevronRight size={15} /></>}
              </button>
              <button
                data-testid="button-stop-path"
                onClick={() => stopMut.mutate(true)}
                disabled={stopMut.isPending}
                style={{ padding: "9px 14px", borderRadius: 9, background: "transparent", color: D.t3, border: `1px solid ${D.border}`, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
              >
                Stop path
              </button>
            </div>
          </Card>

          <RedFlags regionFlags={activeProtocol.redFlags} universal={data.universalRedFlags} />
        </div>
      )}

      {/* Region browser */}
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: D.t4, margin: "4px 0 10px" }}>
        {active ? "Other recovery paths" : "Choose a recovery path"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {data.regions.map((r) => {
          const proto = data.protocols[r.region];
          const isOpen = openRegion === r.region;
          return (
            <Card key={r.region} style={{ padding: 0, overflow: "hidden" }}>
              <button
                data-testid={`button-region-${r.region}`}
                onClick={() => setOpenRegion(isOpen ? null : r.region)}
                style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "16px 18px", background: "transparent", border: "none", color: D.t1, cursor: "pointer", textAlign: "left" }}
              >
                <span style={{ minWidth: 0 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 800 }}>{r.title}</span>
                  <span style={{ display: "block", fontSize: 11.5, color: D.t4, marginTop: 3 }}>{r.commonPatterns.join(" · ")}</span>
                </span>
                {isOpen ? <ChevronDown size={18} color={D.t3} /> : <ChevronRight size={18} color={D.t3} />}
              </button>
              {isOpen && (
                <div style={{ padding: "0 18px 18px", borderTop: `1px solid ${D.border}` }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 14 }}>
                    {proto.phases.map((p) => (
                      <PhaseBlock key={p.key} phase={p} phaseLabel={data.phaseLabels[p.key]} accent={D.sapphire} />
                    ))}
                  </div>
                  <div style={{ marginTop: 16, fontSize: 12, color: D.crimson }}>
                    Red flags: {proto.redFlags.join(" · ")}
                  </div>
                  {!active && (
                    <button
                      data-testid={`button-start-${r.region}`}
                      onClick={() => startMut.mutate({ region: r.region })}
                      disabled={startMut.isPending}
                      style={{ marginTop: 14, display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9, background: D.volt, color: C.ink, border: "none", fontSize: 13, fontWeight: 800, cursor: "pointer" }}
                    >
                      Start this path <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Report-pain entry point */}
      <Card style={{ marginTop: 16, textAlign: "center" }}>
        <p style={{ fontSize: 12.5, color: D.t3, margin: "0 0 10px" }}>Not sure which path? Report your pain and we'll triage it first.</p>
        <button
          data-testid="button-report-pain"
          onClick={() => navigate("/pain-report")}
          style={{ padding: "8px 16px", borderRadius: 9, background: "transparent", color: D.t1, border: `1px solid ${D.border}`, fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
        >
          Report pain
        </button>
      </Card>

      {/* Universal red flags always visible when no active path */}
      {!active && (
        <div style={{ marginTop: 16 }}>
          <RedFlags regionFlags={[]} universal={data.universalRedFlags} />
        </div>
      )}
    </div>
  );
}
