// Task #270 — Athlete-side cycle tracking + AI readiness UI.
//
// Three cards (rendered together on the recovery page):
//   1. CycleOptInCard — toggles for "Track menstrual cycle" and "Share with
//      coach (no cycle data — coach only sees AI training emphasis)". The
//      sharing toggle is disabled when tracking is off.
//   2. CycleLogCard — only renders when tracking is on. Lets the athlete
//      record today's period start, flow level, and symptoms.
//   3. ReadinessCard — always renders for every athlete (HRV does not require
//      cycle opt-in). Shows lnRMSSD vs 7-day baseline, ACWR, and the verdict.
//
// All cycle copy is athlete-facing only — the coach sees a scrubbed
// projection in `coach-client-detail.tsx`.

import { todayKey } from "@/lib/dates";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Dots, Num, tint } from "@/lib/volt";
import { Heart, Sparkles, Droplet, Calendar as CalendarIcon, AlertTriangle, Check } from "lucide-react";
import { MENSTRUAL_FLOW_LEVELS, MENSTRUAL_SYMPTOMS, type MenstrualCycleLog, type MenstrualFlowLevel, type MenstrualSymptom } from "@shared/schema";
import { phaseLabel, type CyclePhase } from "@shared/cycle-phase";

type CycleMeResp = {
  trackingOptIn: boolean;
  coachShareOptIn: boolean;
  // Cycle tracking is offered to everyone except male-identified profiles
  // (women, non-binary, and unset-sex athletes). The server derives this from
  // the profile sex so the sex gate stays server-side; the cards below return
  // null when it is false.
  sexEligible: boolean;
  phase: null | {
    phase: CyclePhase;
    dayOfCycle: number | null;
    cycleLengthDays: number;
    ovulationDay: number;
    daysUntilNextPeriod: number | null;
    trainingEmphasis: string;
    trainingDetail: string;
  };
  latestLog: MenstrualCycleLog | null;
  recentLogs: MenstrualCycleLog[];
  // Task #280 — server adds today's luteal-symptom severity (1–5) to the
  // /api/cycle/me payload so the slider can pre-fill without a second
  // round-trip to the logs collection. Null when no entry exists for today
  // or tracking is off.
  todayLutealSymptomSeverity?: number | null;
};

type ReadinessResp = {
  verdict: "green" | "caution" | "stop" | "unknown";
  lnRmssdToday: number | null;
  lnRmssdBaseline: number | null;
  lnRmssdZ: number | null;
  acuteLoad: number;
  chronicLoadWeeklyAvg: number;
  acwr: number | null;
  reasons: string[];
  coachSummary: string;
};

const PHASE_TONE: Record<CyclePhase, string> = {
  menstrual: C.crimson,
  follicular: C.sapphire,
  ovulatory: C.orchid,
  luteal: C.amber,
  unknown: C.t4,
};

function Panel({ accent, testid, children, padding = 16 }: {
  accent: string; testid?: string; children: React.ReactNode; padding?: number;
}) {
  return (
    <div data-testid={testid} style={{
      background: C.ink2, border: `1px solid ${C.seam}`,
      borderLeft: `2px solid ${accent}`, padding,
    }}>{children}</div>
  );
}

// ── 1. Opt-in toggles ────────────────────────────────────────────────────────
export function CycleOptInCard() {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<CycleMeResp>({ queryKey: ["/api/cycle/me"] });
  const updateOptIns = useMutation({
    mutationFn: (body: { trackingOptIn?: boolean; coachShareOptIn?: boolean }) =>
      apiRequest("PATCH", "/api/cycle/opt-ins", body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cycle/me"] });
      toast({ title: "Preferences updated" });
    },
    onError: (e: any) => toast({ title: "Could not update", description: e?.message, variant: "destructive" }),
  });
  if (isLoading || !data) return null;
  if (!data.sexEligible) return null; // everyone except male-identified profiles
  const tracking = data.trackingOptIn;
  const sharing = data.coachShareOptIn;
  return (
    <Panel accent={C.orchid} testid="card-cycle-optins">
      <div className="flex items-center gap-2 mb-2">
        <CalendarIcon className="h-4 w-4" style={{ color: C.orchid }} />
        <h4 style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: C.t1 }}>
          Cycle Tracking
        </h4>
      </div>
      <p style={{ fontSize: 11, color: C.t4, marginBottom: 12 }}>
        Track your menstrual cycle for personalised phase-aware training prompts. Optional, private, and athlete-controlled.
      </p>
      <div className="space-y-2">
        <ToggleRow
          label="Track menstrual cycle"
          description="Surfaces phase indicators on your dashboard and lets you log period days."
          checked={tracking}
          disabled={updateOptIns.isPending}
          testId="toggle-cycle-tracking"
          onChange={(v) => updateOptIns.mutate({ trackingOptIn: v })}
        />
        <ToggleRow
          label="Share AI training emphasis with coach"
          description="Your coach sees an AI-generated training focus only — never your cycle data, phase, or symptoms."
          checked={sharing}
          disabled={!tracking || updateOptIns.isPending}
          testId="toggle-cycle-share"
          onChange={(v) => updateOptIns.mutate({ coachShareOptIn: v })}
        />
      </div>
    </Panel>
  );
}

function ToggleRow({ label, description, checked, disabled, testId, onChange }: {
  label: string; description: string; checked: boolean; disabled?: boolean; testId: string;
  onChange: (v: boolean) => void;
}) {
  return (
    <div style={{
      display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12,
      padding: 10, background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 6,
      opacity: disabled ? 0.55 : 1,
    }}>
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: C.t1, fontFamily: "var(--font-sans)" }}>{label}</div>
        <div style={{ fontSize: 10.5, color: C.t4, marginTop: 2 }}>{description}</div>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        style={{
          width: 38, height: 22, flexShrink: 0,
          background: checked ? C.orchid : C.seam,
          borderRadius: 11, border: "none", position: "relative",
          cursor: disabled ? "not-allowed" : "pointer", transition: "background 120ms",
        }}
      >
        <span style={{
          position: "absolute", top: 2, left: checked ? 18 : 2,
          width: 18, height: 18, borderRadius: 9, background: "#fff",
          transition: "left 120ms",
        }} />
      </button>
    </div>
  );
}

// ── 2. Daily cycle log + phase indicator ─────────────────────────────────────
export function CycleLogCard() {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<CycleMeResp>({ queryKey: ["/api/cycle/me"] });
  const today = todayKey();

  // Pre-fill the form from today's log if it exists, otherwise the latest log.
  const todaysLog = useMemo(
    () => data?.recentLogs?.find(l => l.logDate === today) ?? null,
    [data, today]
  );

  const [periodStartDate, setPeriodStartDate] = useState<string>("");
  const [cycleLengthDays, setCycleLengthDays] = useState<number>(28);
  const [flowLevel, setFlowLevel] = useState<MenstrualFlowLevel | "">("");
  const [symptoms, setSymptoms] = useState<MenstrualSymptom[]>([]);
  const [notes, setNotes] = useState<string>("");
  // Task #280 — Luteal symptom severity (1=mild → 5=debilitating). Only
  // surfaced on Luteal-phase days; the value drives the daily adaptive
  // engine to route the athlete into reduce_volume / mobility automatically.
  const [lutealSymptomSeverity, setLutealSymptomSeverity] = useState<number | null>(null);

  // Initialise once from server data — including pulling forward the most
  // recent period start date so the athlete doesn't have to retype it.
  useEffect(() => {
    if (!data) return;
    const seed = todaysLog ?? data.latestLog;
    setPeriodStartDate(todaysLog?.periodStartDate ?? data.latestLog?.periodStartDate ?? "");
    setCycleLengthDays(seed?.cycleLengthDays ?? 28);
    setFlowLevel((todaysLog?.flowLevel as MenstrualFlowLevel | undefined) ?? "");
    setSymptoms((todaysLog?.symptoms as MenstrualSymptom[] | undefined) ?? []);
    setNotes(todaysLog?.notes ?? "");
    setLutealSymptomSeverity(
      typeof todaysLog?.lutealSymptomSeverity === "number"
        ? todaysLog.lutealSymptomSeverity
        : (typeof data.todayLutealSymptomSeverity === "number" ? data.todayLutealSymptomSeverity : null)
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.latestLog?.id, todaysLog?.id]);

  // Task #280 — Today's nutrition adjustment (read-only callout). Pulled
  // from /api/nutrition/targets which layers a phase-aware carb delta on
  // top of the athlete's mode-specific base. Failures are silent — the
  // panel just doesn't render the adjustment line.
  const { data: nutrition } = useQuery<{ cycleAdjustment?: { phase: string; carbsDeltaG: number; intensityBias: string; rationale: string } | null }>({
    queryKey: ["/api/nutrition/targets"],
  });

  const saveLog = useMutation({
    mutationFn: () => apiRequest("POST", "/api/cycle/logs", {
      logDate: today,
      periodStartDate: periodStartDate || null,
      cycleLengthDays: Number.isFinite(cycleLengthDays) && cycleLengthDays > 0 ? cycleLengthDays : 28,
      flowLevel: flowLevel || null,
      symptoms: symptoms.length ? symptoms : null,
      notes: notes || null,
      lutealSymptomSeverity: lutealSymptomSeverity ?? null,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/cycle/me"] });
      toast({ title: "Cycle entry saved" });
    },
    onError: (e: any) => toast({ title: "Could not save", description: e?.message, variant: "destructive" }),
  });

  if (isLoading || !data) return null;
  if (!data.sexEligible) return null; // everyone except male-identified profiles
  if (!data.trackingOptIn) return null; // gated on opt-in

  const phase = data.phase;
  const tone = PHASE_TONE[phase?.phase ?? "unknown"];

  return (
    <Panel accent={tone} testid="card-cycle-log" padding={16}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Droplet className="h-4 w-4" style={{ color: tone }} />
          <h4 style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: C.t1 }}>
            Cycle
          </h4>
        </div>
        {phase && phase.phase !== "unknown" && (
          <div className="inline-flex items-center gap-2 px-2 py-1 rounded"
            style={{ background: tint(tone, 18), border: `1px solid ${tint(tone, 40)}` }}
            data-testid="chip-cycle-phase">
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: tone }}>
              {phaseLabel(phase.phase)}
            </span>
            {phase.dayOfCycle != null && (
              <span style={{ fontSize: 10, color: C.t4 }}>Day {phase.dayOfCycle}</span>
            )}
          </div>
        )}
      </div>

      {phase && phase.phase !== "unknown" && (
        <div style={{ marginBottom: 12, padding: 10, background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 6 }}>
          <div style={{ fontSize: 11, color: C.t2 }} data-testid="text-phase-emphasis">{phase.trainingEmphasis}</div>
          {nutrition?.cycleAdjustment && (nutrition.cycleAdjustment.carbsDeltaG > 0 || nutrition.cycleAdjustment.intensityBias !== "maintain") && (
            <div
              style={{ fontSize: 10, color: tone, marginTop: 6, fontWeight: 600, letterSpacing: 0.4, textTransform: "uppercase" }}
              data-testid="text-cycle-adjustments"
            >
              Today's adjustments:
              {nutrition.cycleAdjustment.carbsDeltaG > 0 ? ` +${nutrition.cycleAdjustment.carbsDeltaG}g carbs` : ""}
              {nutrition.cycleAdjustment.carbsDeltaG > 0 && nutrition.cycleAdjustment.intensityBias !== "maintain" ? " · " : " "}
              {nutrition.cycleAdjustment.intensityBias !== "maintain" ? `intensity ${nutrition.cycleAdjustment.intensityBias}` : ""}
            </div>
          )}
          {phase.daysUntilNextPeriod != null && (
            <div style={{ fontSize: 10, color: C.t4, marginTop: 4 }} data-testid="text-phase-days-until">
              {phase.daysUntilNextPeriod === 1 ? "1 day" : `${phase.daysUntilNextPeriod} days`} until predicted next period.
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 mb-3">
        <div>
          <FieldHeader>Most recent period start</FieldHeader>
          <input
            type="date"
            value={periodStartDate}
            onChange={(e) => setPeriodStartDate(e.target.value)}
            data-testid="input-period-start"
            style={inputStyle}
          />
        </div>
        <div>
          <FieldHeader>Typical cycle length (days)</FieldHeader>
          <input
            type="number"
            min={21}
            max={45}
            value={cycleLengthDays}
            onChange={(e) => setCycleLengthDays(parseInt(e.target.value, 10) || 28)}
            data-testid="input-cycle-length"
            style={inputStyle}
          />
        </div>
      </div>

      <div className="mb-3">
        <FieldHeader>Today's flow</FieldHeader>
        <div className="flex gap-1.5 flex-wrap">
          {MENSTRUAL_FLOW_LEVELS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFlowLevel(flowLevel === f ? "" : f)}
              data-testid={`chip-flow-${f}`}
              style={{
                padding: "6px 10px", fontSize: 11, fontWeight: 600,
                borderRadius: 999, cursor: "pointer", textTransform: "capitalize",
                background: flowLevel === f ? tint(tone, 25) : "transparent",
                border: `1px solid ${flowLevel === f ? tone : C.seam}`,
                color: flowLevel === f ? tone : C.t3,
              }}>
              {f.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3">
        <FieldHeader>Symptoms</FieldHeader>
        <div className="flex gap-1.5 flex-wrap">
          {MENSTRUAL_SYMPTOMS.map((s) => {
            const active = symptoms.includes(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSymptoms(active ? symptoms.filter(x => x !== s) : [...symptoms, s])}
                data-testid={`chip-symptom-${s}`}
                style={{
                  padding: "6px 10px", fontSize: 11, fontWeight: 600,
                  borderRadius: 999, cursor: "pointer",
                  background: active ? tint(tone, 25) : "transparent",
                  border: `1px solid ${active ? tone : C.seam}`,
                  color: active ? tone : C.t3,
                }}>
                {s.replace(/_/g, " ")}
              </button>
            );
          })}
        </div>
      </div>

      {phase?.phase === "luteal" && (
        <div className="mb-3" style={{ padding: 10, background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 6 }}>
          <FieldHeader>Today's symptom load</FieldHeader>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={lutealSymptomSeverity ?? 1}
              onChange={(e) => setLutealSymptomSeverity(parseInt(e.target.value, 10))}
              data-testid="slider-luteal-severity"
              style={{ flex: 1 }}
            />
            <div
              style={{ minWidth: 32, textAlign: "center", fontSize: 13, fontWeight: 700, color: tone }}
              data-testid="text-luteal-severity-value"
            >
              {lutealSymptomSeverity ?? "—"}
            </div>
            {lutealSymptomSeverity != null && (
              <button
                type="button"
                onClick={() => setLutealSymptomSeverity(null)}
                data-testid="button-clear-luteal-severity"
                style={{
                  fontSize: 10, color: C.t4, background: "transparent",
                  border: `1px solid ${C.seam}`, borderRadius: 6,
                  padding: "4px 8px", cursor: "pointer",
                }}
              >
                Clear
              </button>
            )}
          </div>
          <div style={{ fontSize: 10, color: C.t4, marginTop: 6 }}>
            1 = mild · 5 = debilitating. The AI will route your session to active recovery if symptoms are high.
          </div>
        </div>
      )}

      <button
        onClick={() => saveLog.mutate()}
        disabled={saveLog.isPending}
        data-testid="button-save-cycle-log"
        style={{
          width: "100%",
          background: tone, color: "#000", border: "none",
          borderRadius: 8, padding: "10px 14px",
          fontFamily: "var(--font-sans)", fontSize: 12, fontWeight: 700,
          cursor: saveLog.isPending ? "not-allowed" : "pointer",
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
          opacity: saveLog.isPending ? 0.6 : 1,
        }}>
        {saveLog.isPending ? <Dots /> : <Check className="h-3.5 w-3.5" />}
        Save today's entry
      </button>
    </Panel>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "8px 10px", borderRadius: 6,
  border: `1px solid ${C.seam}`, background: C.ink3, color: C.t1,
  fontSize: 12, fontFamily: "var(--font-sans)",
};

function FieldHeader({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, letterSpacing: 1.5,
      textTransform: "uppercase", color: C.t4, marginBottom: 6,
    }}>{children}</div>
  );
}

// ── 3. AI readiness panel (HRV + ACWR — every athlete) ───────────────────────
export function ReadinessCard() {
  const { data, isLoading } = useQuery<ReadinessResp>({ queryKey: ["/api/readiness/me"] });
  if (isLoading) {
    return (
      <Panel accent={C.t4} testid="card-readiness-loading">
        <div style={{ fontSize: 12, color: C.t4, display: "inline-flex", alignItems: "center", gap: 6 }}><Dots /> Loading readiness…</div>
      </Panel>
    );
  }
  if (!data) return null;
  const tone = data.verdict === "stop" ? C.crimson
    : data.verdict === "caution" ? C.amber
    : data.verdict === "green" ? C.emerald
    : C.t4;
  const verdictLabel = data.verdict === "stop" ? "Stop"
    : data.verdict === "caution" ? "Caution"
    : data.verdict === "green" ? "Green"
    : "Insufficient data";
  return (
    <Panel accent={tone} testid="card-readiness">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Heart className="h-4 w-4" style={{ color: tone }} />
          <h4 style={{ fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: C.t1 }}>
            AI Readiness
          </h4>
        </div>
        <div style={{
          padding: "4px 10px", borderRadius: 999, background: tint(tone, 18),
          border: `1px solid ${tint(tone, 40)}`,
        }}>
          <span data-testid="chip-readiness-verdict" style={{
            fontSize: 10, fontWeight: 700, letterSpacing: 1.5,
            textTransform: "uppercase", color: tone,
          }}>{verdictLabel}</span>
        </div>
      </div>
      <p style={{ fontSize: 11, color: C.t2, marginBottom: 10 }}>
        7-day rolling HRV (lnRMSSD) vs baseline + acute-to-chronic workload ratio.
      </p>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <Stat label="HRV today" value={data.lnRmssdToday != null ? Math.exp(data.lnRmssdToday) : null} suffix="ms" testId="stat-hrv-today" />
        <Stat label="7-day Z" value={data.lnRmssdZ} suffix="" testId="stat-hrv-z" decimals={2} />
        <Stat label="Load ratio" value={data.acwr} suffix="" testId="stat-acwr" decimals={2} />
      </div>
      {data.reasons.length > 0 && (
        <ul style={{ fontSize: 10.5, color: C.t3, listStyle: "none", padding: 0, margin: 0 }} data-testid="list-readiness-reasons">
          {data.reasons.map((r, i) => (
            <li key={i} style={{ display: "flex", gap: 6, alignItems: "flex-start", marginBottom: 4 }}>
              <AlertTriangle className="h-3 w-3" style={{ color: C.t4, marginTop: 2 }} />
              <span>{r}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Stat({ label, value, suffix, testId, decimals }: {
  label: string; value: number | null; suffix: string; testId: string; decimals?: number;
}) {
  return (
    <div style={{ background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 6, padding: 10 }}>
      <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: C.t4 }}>{label}</div>
      <div data-testid={testId} style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 20, color: C.t1 }}>
        {value != null ? value.toFixed(decimals ?? (suffix === "ms" ? 0 : 1)) : "—"}
        {value != null && suffix && <span style={{ fontSize: 11, color: C.t4, fontWeight: 500, marginLeft: 4 }}>{suffix}</span>}
      </div>
    </div>
  );
}

// ── Compact dashboard pill: current cycle phase ─────────────────────────────
// For dashboard.tsx — tiny chip the athlete can see at a glance. Renders
// nothing when not opted in or phase unknown so the dashboard stays clean
// for every other user.
export function DashboardCyclePhaseChip() {
  const { data } = useQuery<CycleMeResp>({ queryKey: ["/api/cycle/me"] });
  if (!data?.sexEligible || !data?.trackingOptIn || !data.phase || data.phase.phase === "unknown") return null;
  const tone = PHASE_TONE[data.phase.phase];
  return (
    <div data-testid="chip-dashboard-cycle"
      title={data.phase.trainingEmphasis}
      style={{
        display: "inline-flex", alignItems: "center", gap: 6,
        padding: "4px 10px", borderRadius: 999,
        background: tint(tone, 18), border: `1px solid ${tint(tone, 40)}`,
      }}>
      <Droplet className="h-3 w-3" style={{ color: tone }} />
      <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", color: tone }}>
        {phaseLabel(data.phase.phase)}
      </span>
      {data.phase.dayOfCycle != null && (
        <span style={{ fontSize: 10, color: C.t4 }}>D{data.phase.dayOfCycle}</span>
      )}
    </div>
  );
}
