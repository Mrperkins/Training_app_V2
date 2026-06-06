// Task #402 — Athlete pain report flow.
//
// Single-page wizard: pick location → rate severity → describe (type, onset,
// aggravators, notes) → submit. Server runs the triage engine and returns a
// PainReport with `outcome` + `modificationsApplied`. Outcome screen surfaces
// the engine's reasoning and the concrete modifications, with a "Print
// summary" affordance for the see_professional case so the athlete can hand
// the page to a clinician.

import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Printer, Check, AlertTriangle, Activity, Pause, Stethoscope, HeartPulse, ArrowRight, type LucideIcon } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, tint } from "@/lib/volt";
import {
  PAIN_BODY_LOCATIONS, PAIN_TYPES, PAIN_ONSETS,
  type PainReport, type PainBodyLocation, type PainType, type PainOnset, type PainOutcome,
} from "@shared/schema";
import { regionForLocation } from "@shared/rehab-protocols";
import { referralResourcesFor } from "@shared/referral-resources";

const LOCATION_LABELS: Record<PainBodyLocation, string> = {
  neck: "Neck", upper_back: "Upper back", lower_back: "Lower back",
  shoulder_left: "L. shoulder", shoulder_right: "R. shoulder",
  chest: "Chest", abdomen: "Abdomen",
  elbow_left: "L. elbow", elbow_right: "R. elbow",
  wrist_hand_left: "L. wrist/hand", wrist_hand_right: "R. wrist/hand",
  hip_left: "L. hip", hip_right: "R. hip",
  knee_left: "L. knee", knee_right: "R. knee",
  ankle_foot_left: "L. ankle/foot", ankle_foot_right: "R. ankle/foot",
};

const TYPE_LABELS: Record<PainType, string> = {
  sharp: "Sharp", dull_ache: "Dull ache", burning: "Burning",
  joint: "Joint", muscle: "Muscle", tingling_numb: "Tingling/numb",
};

const ONSET_LABELS: Record<PainOnset, string> = {
  today: "Today", this_week: "This week", this_month: "This month", longer: "Longer",
};

const AGGRAVATORS = [
  "Lifting", "Twisting", "Sitting", "Walking", "Running",
  "Pressing overhead", "Squatting", "Pushing", "Pulling",
  "At night", "Weakness", "After sleep",
];

const OUTCOME_VISUALS: Record<PainOutcome, { color: string; icon: LucideIcon; title: string }> = {
  train_around:    { color: C.emerald, icon: Activity,    title: "Train around it" },
  reduce_load:     { color: C.amber,   icon: Activity,    title: "Reduce load" },
  rest:            { color: C.orange,  icon: Pause,       title: "Rest the area" },
  see_professional:{ color: C.crimson, icon: Stethoscope, title: "See a professional" },
};

type Step = "location" | "severity" | "describe" | "outcome";

export default function PainReportPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Allow deep-link back to a saved outcome via ?id=N.
  const params = new URLSearchParams(window.location.search);
  const existingId = Number(params.get("id"));
  const hasExisting = Number.isFinite(existingId) && existingId > 0;

  const existingQuery = useQuery<PainReport>({
    queryKey: ["/api/pain-reports", existingId],
    enabled: hasExisting,
  });

  const { data: telehealthStatus } = useQuery<{ shouldRefer: boolean; message: string | null }>({
    queryKey: ["/api/telehealth/referral-status"],
  });

  const [step, setStep] = useState<Step>(hasExisting ? "outcome" : "location");
  const [loc, setLoc] = useState<PainBodyLocation | null>(null);
  const [severity, setSeverity] = useState<number>(4);
  const [painType, setPainType] = useState<PainType | null>(null);
  const [onset, setOnset] = useState<PainOnset | null>(null);
  const [aggravators, setAggravators] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<PainReport | null>(null);

  useEffect(() => {
    if (existingQuery.data) setResult(existingQuery.data);
  }, [existingQuery.data]);

  const submit = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/pain-reports", {
        location: loc, severity,
        painType: painType ?? undefined,
        onset: onset ?? undefined,
        aggravators,
        notes: notes.trim() || undefined,
      });
      return (await res.json()) as PainReport;
    },
    onSuccess: (row) => {
      setResult(row);
      setStep("outcome");
      queryClient.invalidateQueries({ queryKey: ["/api/pain-reports"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pain-reports/active"] });
    },
    onError: (e: any) => {
      toast({ title: "Couldn't save report", description: e?.message || "Try again.", variant: "destructive" });
    },
  });

  const canSubmit = !!loc && severity >= 1 && severity <= 10;

  const wrap = {
    minHeight: "100vh", background: C.void, color: C.t1,
    padding: "16px 16px 80px", maxWidth: 560, margin: "0 auto",
  } as const;
  const titleStyle = {
    fontFamily: "'Bebas Neue','Anton',sans-serif",
    fontSize: 36, lineHeight: 0.9, letterSpacing: 1.2,
    textTransform: "uppercase" as const,
  };
  const labelStyle = {
    fontSize: 11, fontWeight: 700, color: C.t4,
    letterSpacing: 1.4, textTransform: "uppercase" as const, marginBottom: 8,
  };
  const card = {
    background: tint(C.ink, 60), border: `1px solid ${C.seam}`,
    borderRadius: 14, padding: "16px",
  } as const;

  return (
    <div style={wrap} data-testid="page-pain-report">
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
        <button
          onClick={() => (step === "outcome" ? setLocation("/") : window.history.back())}
          data-testid="button-back-pain"
          style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}
        >
          <ArrowLeft size={20} color={C.t3} />
        </button>
        <div style={{ ...titleStyle, fontSize: 20, color: C.t2 }}>Pain report</div>
      </div>

      {telehealthStatus?.shouldRefer && (
        <div
          data-testid="banner-telehealth-referral"
          style={{
            marginBottom: 16,
            padding: "12px 14px",
            background: tint(C.amber, 7),
            border: `1px solid ${tint(C.amber, 30)}`,
            borderLeft: `3px solid ${C.amber}`,
            borderRadius: 10,
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
          }}
        >
          <AlertTriangle size={15} color={C.amber} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.amber, letterSpacing: 0.4 }}>
              Unresolved pain on record
            </div>
            <div style={{ fontSize: 12, color: C.t2, marginTop: 3, lineHeight: 1.5 }}>
              {telehealthStatus.message ?? "You have concerning pain reports that may benefit from professional evaluation."}
            </div>
          </div>
        </div>
      )}

      {step !== "outcome" && (
        <div style={{ marginBottom: 18 }}>
          <div style={titleStyle}>
            <span style={{ color: C.volt }}>Tell us</span> what hurts
          </div>
          <div style={{ fontSize: 13, color: C.t3, marginTop: 6 }}>
            We'll route you to the right action — train around it, reduce load, rest, or see a pro.
          </div>
        </div>
      )}

      {/* STEP 1 — Location: visual body map (front view) with hit zones for
          every PainBodyLocation enum. Tap a region to advance. The right-hand
          side keeps an accessible button list of any locations not on the
          front map (e.g. upper/lower back) so every enum value remains
          reachable. */}
      {step === "location" && (
        <div style={card} data-testid="card-step-location">
          <div style={labelStyle}>Where is the pain?</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, alignItems: "center" }}>
            <BodyMapSelector value={loc} onChange={(l) => { setLoc(l); setStep("severity"); }} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 6 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.t3, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 4 }}>
                Or pick from list
              </div>
              {PAIN_BODY_LOCATIONS.map(l => (
                <button
                  key={l}
                  type="button"
                  data-testid={`button-loc-${l}`}
                  onClick={() => { setLoc(l); setStep("severity"); }}
                  style={{
                    padding: "8px 10px", borderRadius: 8,
                    background: loc === l ? tint(C.volt, 14) : tint(C.t4, 4),
                    color: loc === l ? C.volt : C.t1,
                    border: `1px solid ${loc === l ? C.volt : C.seam}`,
                    fontSize: 12, fontWeight: 600, cursor: "pointer",
                    textAlign: "left",
                  }}
                >{LOCATION_LABELS[l]}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* STEP 2 — Severity */}
      {step === "severity" && loc && (
        <div style={card} data-testid="card-step-severity">
          <div style={labelStyle}>How severe in the {LOCATION_LABELS[loc].toLowerCase()}?</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
              <button
                key={n}
                type="button"
                data-testid={`button-sev-${n}`}
                onClick={() => setSeverity(n)}
                style={{
                  width: 38, height: 38, borderRadius: 8, fontSize: 14, fontWeight: 700,
                  background: severity === n ? C.volt : "transparent",
                  color: severity === n ? "#000" : C.t1,
                  border: `1px solid ${severity === n ? C.volt : C.seam}`,
                  cursor: "pointer",
                }}
              >{n}</button>
            ))}
          </div>
          <div style={{ fontSize: 12, color: C.t3, marginBottom: 14 }}>
            1 = barely notice it · 5 = makes me change technique · 10 = can't move that area.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              data-testid="button-severity-back"
              onClick={() => setStep("location")}
              style={btnGhost()}
            >Back</button>
            <button
              type="button"
              data-testid="button-severity-next"
              onClick={() => setStep("describe")}
              style={btnPrimary()}
            >Continue</button>
          </div>
        </div>
      )}

      {/* STEP 3 — Describe */}
      {step === "describe" && loc && (
        <div style={card} data-testid="card-step-describe">
          <div style={labelStyle}>Type of pain</div>
          <ChipRow
            options={PAIN_TYPES.map(t => ({ id: t, label: TYPE_LABELS[t] }))}
            selected={painType ? [painType] : []}
            onToggle={(id) => setPainType(painType === id ? null : (id as PainType))}
            testidPrefix="chip-type"
          />

          <div style={{ ...labelStyle, marginTop: 16 }}>When did it start?</div>
          <ChipRow
            options={PAIN_ONSETS.map(o => ({ id: o, label: ONSET_LABELS[o] }))}
            selected={onset ? [onset] : []}
            onToggle={(id) => setOnset(onset === id ? null : (id as PainOnset))}
            testidPrefix="chip-onset"
          />

          <div style={{ ...labelStyle, marginTop: 16 }}>What makes it worse? (multi-select)</div>
          <ChipRow
            options={AGGRAVATORS.map(a => ({ id: a, label: a }))}
            selected={aggravators}
            onToggle={(id) => setAggravators(s =>
              s.includes(id) ? s.filter(x => x !== id) : [...s, id]
            )}
            testidPrefix="chip-agg"
          />

          <div style={{ ...labelStyle, marginTop: 16 }}>Notes (optional)</div>
          <textarea
            data-testid="input-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            maxLength={2000}
            style={{
              width: "100%", padding: 10, borderRadius: 10,
              background: tint(C.t4, 6), color: C.t1,
              border: `1px solid ${C.seam}`, fontSize: 13, resize: "vertical",
            }}
          />

          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button type="button" data-testid="button-describe-back" onClick={() => setStep("severity")} style={btnGhost()}>Back</button>
            <button
              type="button"
              data-testid="button-submit-pain-report"
              onClick={() => submit.mutate()}
              disabled={!canSubmit || submit.isPending}
              style={{ ...btnPrimary(), opacity: !canSubmit || submit.isPending ? 0.6 : 1 }}
            >
              {submit.isPending ? "Triaging…" : "Get my plan"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4 — Outcome */}
      {step === "outcome" && result && (
        <OutcomeScreen
          report={result}
          onDone={() => setLocation("/")}
        />
      )}
    </div>
  );
}

function ChipRow({
  options, selected, onToggle, testidPrefix,
}: {
  options: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  testidPrefix: string;
}) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {options.map(o => {
        const active = selected.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            data-testid={`${testidPrefix}-${o.id}`}
            onClick={() => onToggle(o.id)}
            style={{
              padding: "7px 11px", borderRadius: 999, fontSize: 12, fontWeight: 600,
              background: active ? tint(C.volt, 14) : "transparent",
              color: active ? C.volt : C.t2,
              border: `1px solid ${active ? C.volt : C.seam}`,
              cursor: "pointer",
            }}
          >{o.label}</button>
        );
      })}
    </div>
  );
}

function OutcomeScreen({ report, onDone }: { report: PainReport; onDone: () => void }) {
  const [, navigate] = useLocation();
  const plan = report.modificationsApplied;
  const visuals = OUTCOME_VISUALS[report.outcome];
  const Icon = visuals.icon;
  // Self-serve guided recovery is offered for everything except the red-flag
  // case (see_professional), where we route to a clinician instead. Available
  // to every user — no coach relationship required.
  const offerCoach = report.outcome !== "see_professional"
    && regionForLocation(report.location) != null;

  const labelStyle = {
    fontSize: 11, fontWeight: 700, color: C.t4,
    letterSpacing: 1.4, textTransform: "uppercase" as const, marginBottom: 8,
  };

  return (
    <div data-testid="screen-pain-outcome" id="pain-outcome-printable">
      <div
        style={{
          background: tint(visuals.color, 8),
          border: `1px solid ${tint(visuals.color, 30)}`,
          borderLeft: `4px solid ${visuals.color}`,
          borderRadius: 14, padding: "18px 16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon size={22} color={visuals.color} />
          <div
            style={{
              fontFamily: "'Bebas Neue','Anton',sans-serif",
              fontSize: 30, color: visuals.color, letterSpacing: 1.2,
              textTransform: "uppercase",
            }}
            data-testid="text-pain-outcome"
          >{visuals.title}</div>
        </div>
        <div style={{ fontSize: 13, color: C.t2, marginTop: 8, lineHeight: 1.5 }}>
          For your <b>{(report.location || "").replace(/_/g, " ")}</b> at <b>{report.severity}/10</b>.
        </div>
      </div>

      {plan.redFlags?.length > 0 && (
        <div
          data-testid="card-pain-redflags"
          style={{
            marginTop: 14,
            background: tint(C.crimson, 6), border: `1px solid ${tint(C.crimson, 25)}`,
            borderLeft: `3px solid ${C.crimson}`, borderRadius: 12, padding: "12px 14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <AlertTriangle size={14} color={C.crimson} />
            <div style={{ fontSize: 11, fontWeight: 700, color: C.crimson, textTransform: "uppercase", letterSpacing: 1.2 }}>
              Why we recommend a clinician
            </div>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: C.t1, lineHeight: 1.55 }}>
            {plan.redFlags.map((f, i) => <li key={i} data-testid={`text-redflag-${i}`}>{f}</li>)}
          </ul>
        </div>
      )}

      <div style={{ marginTop: 16, padding: 14, background: tint(C.ink, 60), border: `1px solid ${C.seam}`, borderRadius: 12 }}>
        <div style={labelStyle}>Reasoning</div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: C.t1, lineHeight: 1.6 }}>
          {plan.reasoning.map((r, i) => <li key={i} data-testid={`text-pain-reason-${i}`}>{r}</li>)}
        </ul>
      </div>

      <div style={{ marginTop: 14, padding: 14, background: tint(C.ink, 60), border: `1px solid ${C.seam}`, borderRadius: 12 }}>
        <div style={labelStyle}>Modifications applied — next {plan.windowDays} days</div>
        {plan.avoidMuscleGroups.length > 0 && (
          <Row label="Avoid loaded work on" value={plan.avoidMuscleGroups.join(", ")} testid="text-pain-avoid" />
        )}
        {plan.reduceLoadMuscleGroups.length > 0 && (
          <Row
            label={`Cut working weight ${plan.loadReductionPct}% on`}
            value={plan.reduceLoadMuscleGroups.join(", ")}
            testid="text-pain-reduce"
          />
        )}
        {plan.alternativeModalities.length > 0 && (
          <Row label="Replace with" value={plan.alternativeModalities.join(", ").replace(/_/g, " ")} testid="text-pain-modalities" />
        )}
        {plan.avoidMuscleGroups.length === 0 && plan.reduceLoadMuscleGroups.length === 0 && (
          <div style={{ fontSize: 13, color: C.t3 }}>No exercise restrictions.</div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 18, flexWrap: "wrap" }}>
        <button
          type="button"
          data-testid="button-print-summary"
          onClick={() => window.print()}
          style={btnGhost()}
        >
          <Printer size={14} style={{ marginRight: 6, display: "inline" }} /> Print summary
        </button>
        <button
          type="button"
          data-testid="button-pain-done"
          onClick={onDone}
          style={btnPrimary()}
        >
          <Check size={14} style={{ marginRight: 6, display: "inline" }} /> Done
        </button>
      </div>

      {offerCoach && (
        <div
          data-testid="card-recovery-coach-cta"
          style={{
            marginTop: 18, padding: "16px 14px",
            background: tint(C.volt, 7), border: `1px solid ${tint(C.volt, 28)}`,
            borderLeft: `3px solid ${C.volt}`, borderRadius: 12,
            display: "flex", flexDirection: "column", gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <HeartPulse size={16} color={C.volt} />
            <div style={{ fontSize: 13, fontWeight: 700, color: C.volt, letterSpacing: 0.3 }}>
              Start a guided recovery path
            </div>
          </div>
          <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.55 }}>
            Your Recovery Coach can guide you through phased corrective work, stretches, and recovery for this area — and add the right drills to your workouts. Educational guidance, not a substitute for a clinician.
          </div>
          <button
            type="button"
            data-testid="button-outcome-recovery-coach"
            onClick={() => navigate("/recovery-coach")}
            style={{
              display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
              padding: "10px 14px", background: C.volt, color: C.ink, borderRadius: 8, border: "none",
              fontSize: 12, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase", cursor: "pointer",
            }}
          >
            Open Recovery Coach <ArrowRight size={14} />
          </button>
        </div>
      )}

      {(report.outcome === "see_professional" || report.outcome === "rest") && (
        <div
          data-testid="card-telehealth-cta"
          style={{
            marginTop: 18,
            padding: "16px 14px",
            background: tint(C.sapphire, 7),
            border: `1px solid ${tint(C.sapphire, 28)}`,
            borderLeft: `3px solid ${C.sapphire}`,
            borderRadius: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Stethoscope size={16} color={C.sapphire} />
            <div style={{ fontSize: 13, fontWeight: 700, color: C.sapphire, letterSpacing: 0.3 }}>
              Talk to a Sports Medicine Professional
            </div>
          </div>
          <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.55 }}>
            Your symptoms may need professional evaluation. A licensed PT or sports-medicine physician can diagnose the root cause, rule out structural injury, and build a return-to-training plan so you recover faster and safer.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {referralResourcesFor(report.outcome === "see_professional" ? "red_flag" : "standard").map((r) => (
              <a
                key={r.id}
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`link-referral-${r.id}`}
                style={{
                  display: "block", padding: "10px 12px", borderRadius: 8,
                  background: r.type === "urgent" ? tint(C.crimson, 10) : tint(C.sapphire, 10),
                  border: `1px solid ${r.type === "urgent" ? tint(C.crimson, 30) : tint(C.sapphire, 25)}`,
                  textDecoration: "none",
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: r.type === "urgent" ? C.crimson : C.sapphire }}>
                  {r.label} →
                </div>
                <div style={{ fontSize: 11, color: C.t3, marginTop: 2, lineHeight: 1.4 }}>{r.description}</div>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, testid }: { label: string; value: string; testid: string }) {
  return (
    <div style={{ display: "flex", gap: 8, fontSize: 13, marginTop: 6 }}>
      <span style={{ color: C.t4, minWidth: 130 }}>{label}:</span>
      <span style={{ color: C.t1, flex: 1 }} data-testid={testid}>{value}</span>
    </div>
  );
}

function btnPrimary() {
  return {
    flex: 1, padding: "11px 14px", borderRadius: 10,
    background: C.volt, color: "#000", border: "none",
    fontWeight: 700, fontSize: 13, letterSpacing: 0.6,
    textTransform: "uppercase" as const, cursor: "pointer",
  };
}
function btnGhost() {
  return {
    flex: 1, padding: "11px 14px", borderRadius: 10,
    background: "transparent", color: C.t2, border: `1px solid ${C.seam}`,
    fontWeight: 600, fontSize: 13, cursor: "pointer",
  };
}

// ── Body-map selector (Task #402) ────────────────────────────────────────
// Compact front-view SVG silhouette with a hit zone for every
// PainBodyLocation. Tapping a region calls onChange with the enum value;
// the selected region renders highlighted. Back-only locations
// (upper_back, lower_back) are reachable via the dorsal toggle so the
// map covers the full enum without bloating the UI.
function BodyMapSelector({ value, onChange }: {
  value: PainBodyLocation | null;
  onChange: (loc: PainBodyLocation) => void;
}) {
  const [view, setView] = useState<"front" | "back">("front");
  const fill = (loc: PainBodyLocation) =>
    value === loc ? C.volt : tint(C.t4, 18);
  const stroke = (loc: PainBodyLocation) =>
    value === loc ? C.volt : tint(C.t4, 38);
  const tap = (loc: PainBodyLocation) => () => onChange(loc);

  return (
    <div data-testid="bodymap-selector" style={{ width: "100%" }}>
      <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
        {(["front", "back"] as const).map(v => (
          <button
            key={v}
            type="button"
            data-testid={`button-bodymap-${v}`}
            onClick={() => setView(v)}
            style={{
              flex: 1, padding: "6px 0", borderRadius: 8,
              background: view === v ? tint(C.volt, 14) : "transparent",
              color: view === v ? C.volt : C.t3,
              border: `1px solid ${view === v ? C.volt : C.seam}`,
              fontSize: 11, fontWeight: 700, letterSpacing: 1,
              textTransform: "uppercase", cursor: "pointer",
            }}
          >{v}</button>
        ))}
      </div>
      <svg viewBox="0 0 200 380" style={{ width: "100%", maxWidth: 180, display: "block", margin: "0 auto" }}
        aria-label={view === "front" ? "Front body map" : "Back body map"}>
        {/* Outline silhouette */}
        <ellipse cx="100" cy="34" rx="22" ry="26" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="68" y="58" width="64" height="14" rx="4" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="58" y="72" width="84" height="100" rx="10" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="44" y="78" width="20" height="80" rx="8" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="136" y="78" width="20" height="80" rx="8" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="40" y="158" width="22" height="50" rx="6" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="138" y="158" width="22" height="50" rx="6" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="64" y="172" width="32" height="110" rx="10" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="104" y="172" width="32" height="110" rx="10" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="64" y="282" width="32" height="80" rx="8" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />
        <rect x="104" y="282" width="32" height="80" rx="8" fill={tint(C.t4, 8)} stroke={tint(C.t4, 30)} strokeWidth="1" />

        {view === "front" && (
          <>
            <circle cx="100" cy="60" r="9" fill={fill("neck")} stroke={stroke("neck")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("neck")} data-testid="bodymap-neck" />
            <circle cx="64" cy="80" r="10" fill={fill("shoulder_left")} stroke={stroke("shoulder_left")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("shoulder_left")} data-testid="bodymap-shoulder_left" />
            <circle cx="136" cy="80" r="10" fill={fill("shoulder_right")} stroke={stroke("shoulder_right")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("shoulder_right")} data-testid="bodymap-shoulder_right" />
            <rect x="82" y="92" width="36" height="28" rx="4" fill={fill("chest")} stroke={stroke("chest")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("chest")} data-testid="bodymap-chest" />
            <rect x="82" y="128" width="36" height="32" rx="4" fill={fill("abdomen")} stroke={stroke("abdomen")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("abdomen")} data-testid="bodymap-abdomen" />
            <circle cx="50" cy="130" r="8" fill={fill("elbow_left")} stroke={stroke("elbow_left")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("elbow_left")} data-testid="bodymap-elbow_left" />
            <circle cx="150" cy="130" r="8" fill={fill("elbow_right")} stroke={stroke("elbow_right")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("elbow_right")} data-testid="bodymap-elbow_right" />
            <circle cx="48" cy="180" r="9" fill={fill("wrist_hand_left")} stroke={stroke("wrist_hand_left")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("wrist_hand_left")} data-testid="bodymap-wrist_hand_left" />
            <circle cx="152" cy="180" r="9" fill={fill("wrist_hand_right")} stroke={stroke("wrist_hand_right")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("wrist_hand_right")} data-testid="bodymap-wrist_hand_right" />
            <circle cx="78" cy="178" r="9" fill={fill("hip_left")} stroke={stroke("hip_left")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("hip_left")} data-testid="bodymap-hip_left" />
            <circle cx="122" cy="178" r="9" fill={fill("hip_right")} stroke={stroke("hip_right")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("hip_right")} data-testid="bodymap-hip_right" />
            <circle cx="80" cy="240" r="10" fill={fill("knee_left")} stroke={stroke("knee_left")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("knee_left")} data-testid="bodymap-knee_left" />
            <circle cx="120" cy="240" r="10" fill={fill("knee_right")} stroke={stroke("knee_right")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("knee_right")} data-testid="bodymap-knee_right" />
            <circle cx="80" cy="350" r="10" fill={fill("ankle_foot_left")} stroke={stroke("ankle_foot_left")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("ankle_foot_left")} data-testid="bodymap-ankle_foot_left" />
            <circle cx="120" cy="350" r="10" fill={fill("ankle_foot_right")} stroke={stroke("ankle_foot_right")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("ankle_foot_right")} data-testid="bodymap-ankle_foot_right" />
          </>
        )}
        {view === "back" && (
          <>
            <circle cx="100" cy="60" r="9" fill={fill("neck")} stroke={stroke("neck")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("neck")} data-testid="bodymap-back-neck" />
            <rect x="78" y="80" width="44" height="44" rx="4" fill={fill("upper_back")} stroke={stroke("upper_back")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("upper_back")} data-testid="bodymap-upper_back" />
            <rect x="78" y="128" width="44" height="40" rx="4" fill={fill("lower_back")} stroke={stroke("lower_back")} strokeWidth="1.5"
              style={{ cursor: "pointer" }} onClick={tap("lower_back")} data-testid="bodymap-lower_back" />
          </>
        )}
      </svg>
      {value && (
        <div style={{ textAlign: "center", marginTop: 6, fontSize: 12, color: C.volt, fontWeight: 600 }}
          data-testid="text-bodymap-selected">
          Selected: {LOCATION_LABELS[value]}
        </div>
      )}
    </div>
  );
}
