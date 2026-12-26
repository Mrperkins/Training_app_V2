/**
 * client/src/pages/recovery.tsx
 *
 * Page: Recovery. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { scrollToForm } from "@/lib/scroll";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import type { DailyCheckIn } from "@shared/schema";
import { C, Ic, Label as VLabel, Num, Dots, tint } from "@/lib/volt";
// Task #270 — Athlete-side cycle tracking + AI readiness panels.
import { CycleOptInCard, CycleLogCard, ReadinessCard } from "@/components/cycle-tracking-card";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid
} from "recharts";
import { asDate } from "@/lib/dates";

interface RecoveryStatus {
  readinessScore: number | null;
  recommendation: string | null;
  factors: {
    sleep: { score: number; value: number | null; label: string };
    stress: { score: number; value: number | null; label: string };
    soreness: { score: number; value: number | null; label: string };
    mood: { score: number; value: number | null; label: string };
    energy: { score: number; value: number | null; label: string };
  } | null;
  latestCheckIn: DailyCheckIn | null;
  trend: (DailyCheckIn & { readinessScore: number })[];
}

const STRESS_LABELS = ["None", "Low", "Moderate", "High", "Extreme"];
const SORENESS_LABELS = ["None", "Mild", "Moderate", "Severe", "Extreme"];
const MOOD_LABELS = ["Terrible", "Bad", "Okay", "Good", "Great"];
const ENERGY_LABELS = ["Drained", "Low", "Moderate", "High", "Energized"];

function ScaleSelector({ value, onChange, labels, testIdPrefix, accent }: {
  value: number | null;
  onChange: (v: number | null) => void;
  labels: string[];
  testIdPrefix: string;
  accent: string;
}) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {[1, 2, 3, 4, 5].map((v) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            onClick={() => onChange(value === v ? null : v)}
            data-testid={`${testIdPrefix}-${v}`}
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
              padding: "8px 4px",
              background: active ? tint(accent, 13) : C.ink2,
              border: `1px solid ${active ? tint(accent, 38) : C.seam}`,
              cursor: "pointer",
            }}
          >
            <span style={{
              color: active ? accent : C.t2,
              fontFamily: "var(--font-display)",
              fontSize: 16,
              fontWeight: 700,
              lineHeight: 1,
            }}>{v}</span>
            <span style={{
              color: active ? accent : C.t4,
              fontSize: 9,
              fontFamily: "var(--font-sans)",
              letterSpacing: 0.5,
              lineHeight: 1.1,
            }}>{labels[v - 1]}</span>
          </button>
        );
      })}
    </div>
  );
}

function ReadinessRing({ score, color, size = 120, strokeWidth = 8 }: {
  score: number;
  color: string;
  size?: number;
  strokeWidth?: number;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(score, 100) / 100;
  const strokeDashoffset = circumference * (1 - progress);
  const center = size / 2;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} data-testid="gauge-readiness">
      <circle
        cx={center} cy={center} r={radius}
        fill="none"
        stroke={C.seam}
        strokeWidth={strokeWidth}
      />
      <circle
        cx={center} cy={center} r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
        transform={`rotate(-90 ${center} ${center})`}
        style={{ transition: "stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)" }}
      />
    </svg>
  );
}

function getScoreColor(score: number): string {
  if (score >= 80) return C.emerald;
  if (score >= 60) return C.volt;
  if (score >= 40) return C.amber;
  return C.crimson;
}

const FACTOR_ICONS: Record<string, string> = {
  sleep: "moon",
  stress: "cpu",
  soreness: "activity",
  mood: "heart",
  energy: "bolt",
};

const FACTOR_ACCENTS: Record<string, string> = {
  sleep: C.sapphire,
  stress: C.crimson,
  soreness: C.amber,
  mood: C.emerald,
  energy: C.emerald,
};

function formatShortDate(dateStr: string | Date | null): string {
  if (!dateStr) return "";
  const d = asDate(dateStr);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatFullDate(dateStr: string | Date | null, timeFormat: "12h" | "24h" = "12h"): string {
  if (!dateStr) return "";
  const d = asDate(dateStr);
  return d.toLocaleDateString("en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    hour12: timeFormat === "12h",
  });
}

const Panel = ({ accent, testid, children, padding = 16 }: {
  accent: string; testid?: string; children: React.ReactNode; padding?: number;
}) => (
  <div
    data-testid={testid}
    style={{
      background: C.ink2,
      border: `1px solid ${C.seam}`,
      borderLeft: `2px solid ${accent}`,
      padding,
    }}
  >
    {children}
  </div>
);

const FieldLabel = ({ icon, color, children }: { icon: string; color: string; children: React.ReactNode }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
    <Ic n={icon} sz={12} col={color} />
    <VLabel color={C.t3}>{children}</VLabel>
  </div>
);

export default function Recovery() {
  const { timeFormat } = useUnits();
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [sleepHours, setSleepHours] = useState("");
  const [stressLevel, setStressLevel] = useState<number | null>(null);
  const [sorenessLevel, setSorenessLevel] = useState<number | null>(null);
  const [restingHR, setRestingHR] = useState("");
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [notes, setNotes] = useState("");

  const { data: recoveryStatus, isLoading: statusLoading } = useQuery<RecoveryStatus>({
    queryKey: ["/api/recovery-status"],
  });

  const { data: checkIns, isLoading: checkInsLoading } = useQuery<DailyCheckIn[]>({
    queryKey: ["/api/daily-check-ins"],
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/daily-check-ins", {
        sleepHours: sleepHours ? parseFloat(sleepHours) : null,
        stressLevel,
        sorenessLevel,
        restingHR: restingHR ? parseInt(restingHR) : null,
        mood,
        energy,
        notes: notes || null,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-check-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery-status"] });
      resetForm();
      setShowForm(false);
      toast({ title: "Check-In Logged", description: "Your daily check-in has been recorded." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/daily-check-ins/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/daily-check-ins"] });
      queryClient.invalidateQueries({ queryKey: ["/api/recovery-status"] });
    },
  });

  function resetForm() {
    setSleepHours("");
    setStressLevel(null);
    setSorenessLevel(null);
    setRestingHR("");
    setMood(null);
    setEnergy(null);
    setNotes("");
  }

  const isLoading = statusLoading || checkInsLoading;

  if (isLoading) {
    return (
      <div className="p-4 space-y-4 max-w-lg mx-auto">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const hasData = recoveryStatus?.readinessScore != null;
  const score = recoveryStatus?.readinessScore ?? 0;
  const scoreColor = getScoreColor(score);
  const factors = recoveryStatus?.factors;
  const trend = recoveryStatus?.trend ?? [];

  const sleepChartData = trend.map(t => ({
    date: formatShortDate(t.recordedAt),
    sleep: t.sleepHours,
  }));

  const readinessChartData = trend.map(t => ({
    date: formatShortDate(t.recordedAt),
    readiness: t.readinessScore,
  }));

  return (
    <div className="pb-24 max-w-lg mx-auto">
      <div className="p-4 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <VLabel>Fatigue & Recovery</VLabel>
          <h1
            data-testid="text-recovery-title"
            style={{
              color: C.t1,
              fontFamily: "var(--font-display)",
              fontSize: 28,
              fontWeight: 700,
              letterSpacing: -0.5,
              marginTop: 4,
            }}
          >Recovery</h1>
        </div>
        <Button onClick={() => setShowForm(!showForm)} data-testid="button-toggle-checkin">
          <Ic n="plus" sz={14} col="#000" />
          <span style={{ marginLeft: 6 }}>Log Check-In</span>
        </Button>
      </div>

      {hasData ? (
        <div className="px-4 pb-6">
          <Panel accent={C.sapphire} testid="card-readiness-hero" padding={24}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
              <div style={{ position: "relative" }}>
                <ReadinessRing score={score} color={scoreColor} />
                <div style={{
                  position: "absolute", inset: 0,
                  display: "flex", flexDirection: "column",
                  alignItems: "center", justifyContent: "center",
                }}>
                  <div data-testid="text-readiness-score" style={{ fontVariantNumeric: "tabular-nums" }}>
                    <Num size={48} color={scoreColor}>{score}</Num>
                  </div>
                  <span style={{
                    color: C.t4, fontSize: 9, letterSpacing: 2,
                    textTransform: "uppercase", marginTop: 4,
                    fontFamily: "var(--font-sans)", fontWeight: 600,
                  }}>readiness</span>
                </div>
              </div>
              <div
                data-testid="badge-recommendation"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  background: tint(scoreColor, 10),
                  border: `1px solid ${tint(scoreColor, 30)}`,
                  padding: "5px 10px",
                  color: scoreColor, fontSize: 11, fontWeight: 600,
                  fontFamily: "var(--font-sans)",
                }}
              >
                <Ic
                  n={score >= 70 ? "check" : score >= 40 ? "trend" : "bolt"}
                  sz={12}
                  col={scoreColor}
                />
                {recoveryStatus?.recommendation}
              </div>
            </div>
          </Panel>
        </div>
      ) : (
        <div className="px-4 pb-6">
          <Panel accent={C.sapphire} testid="card-no-checkins" padding={32}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
              <div style={{
                width: 56, height: 56,
                background: tint(C.sapphire, 13),
                border: `1px solid ${tint(C.sapphire, 30)}`,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <Ic n="heart" sz={26} col={C.sapphire} />
              </div>
              <div>
                <p style={{ color: C.t1, fontSize: 16, fontWeight: 600, fontFamily: "var(--font-sans)" }}>No Check-Ins Yet</p>
                <p style={{ color: C.t4, fontSize: 12, marginTop: 6 }}>Log your first daily check-in to see your recovery status</p>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* Task #270 — Always-on AI readiness panel (every athlete). */}
      <div className="px-4 pb-4">
        <ReadinessCard />
      </div>

      {/* Task #270 — Cycle tracking opt-ins + (when on) daily log card. */}
      <div className="px-4 pb-4 space-y-4">
        <CycleOptInCard />
        <CycleLogCard />
      </div>

      {showForm && (
        <div className="px-4 pb-4" ref={scrollToForm}>
          <Panel accent={C.volt} testid="card-checkin-form">
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <FieldLabel icon="moon" color={C.sapphire}>Sleep Hours</FieldLabel>
                <Input
                  id="sleep-hours"
                  type="number"
                  step="0.5"
                  inputMode="decimal"
                  placeholder="7.5"
                  value={sleepHours}
                  onChange={e => setSleepHours(e.target.value)}
                  data-testid="input-sleep-hours"
                />
              </div>

              <div>
                <FieldLabel icon="cpu" color={C.crimson}>Stress Level</FieldLabel>
                <ScaleSelector value={stressLevel} onChange={setStressLevel} labels={STRESS_LABELS} testIdPrefix="button-stress" accent={C.crimson} />
              </div>

              <div>
                <FieldLabel icon="activity" color={C.amber}>Soreness Level</FieldLabel>
                <ScaleSelector value={sorenessLevel} onChange={setSorenessLevel} labels={SORENESS_LABELS} testIdPrefix="button-soreness" accent={C.amber} />
              </div>

              <div>
                <FieldLabel icon="heart" color={C.crimson}>Resting Heart Rate</FieldLabel>
                <Input
                  id="resting-hr"
                  type="number"
                  inputMode="numeric"
                  placeholder="62"
                  value={restingHR}
                  onChange={e => setRestingHR(e.target.value)}
                  data-testid="input-resting-hr"
                />
              </div>

              <div>
                <FieldLabel icon="heart" color={C.emerald}>Mood</FieldLabel>
                <ScaleSelector value={mood} onChange={setMood} labels={MOOD_LABELS} testIdPrefix="button-mood" accent={C.emerald} />
              </div>

              <div>
                <FieldLabel icon="bolt" color={C.emerald}>Energy</FieldLabel>
                <ScaleSelector value={energy} onChange={setEnergy} labels={ENERGY_LABELS} testIdPrefix="button-energy" accent={C.emerald} />
              </div>

              <div>
                <div style={{ marginBottom: 8 }}>
                  <VLabel color={C.t3}>Notes</VLabel>
                </div>
                <Textarea
                  id="checkin-notes"
                  placeholder="How are you feeling today?"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  data-testid="input-checkin-notes"
                />
              </div>

              <Button
                className="w-full"
                onClick={() => addMutation.mutate()}
                disabled={addMutation.isPending}
                data-testid="button-submit-checkin"
              >
                {addMutation.isPending ? <Dots color="#000" /> : "Save Check-In"}
              </Button>
            </div>
          </Panel>
        </div>
      )}

      {factors && (
        <div className="px-4 pb-4">
          <div style={{ marginBottom: 12 }}>
            <VLabel>
              <span data-testid="text-factors-label">Factor Breakdown</span>
            </VLabel>
          </div>
          <div
            data-testid="card-factors"
            style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1, border: `1px solid ${C.seam}` }}
          >
            {Object.entries(factors).map(([key, factor]) => {
              const accent = FACTOR_ACCENTS[key];
              const sColor = getScoreColor(factor.score);
              return (
                <div
                  key={key}
                  data-testid={`row-factor-${key}`}
                  style={{
                    background: C.ink2,
                    borderLeft: `2px solid ${accent}`,
                    padding: "12px 14px",
                    display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                  }}
                >
                  <Ic n={FACTOR_ICONS[key]} sz={16} col={accent} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ color: C.t2, fontSize: 13, fontWeight: 600, fontFamily: "var(--font-sans)" }}>{factor.label}</span>
                      <span
                        data-testid={`text-factor-value-${key}`}
                        style={{ color: C.t4, fontSize: 11, fontVariantNumeric: "tabular-nums", fontFamily: "var(--font-sans)" }}
                      >
                        {factor.value != null ? (key === "sleep" ? `${factor.value}h` : `${factor.value}/5`) : "--"}
                      </span>
                    </div>
                    <div style={{ width: "100%", background: C.seam, height: 3, marginTop: 6, overflow: "hidden" }}>
                      <div
                        data-testid={`progress-factor-${key}`}
                        style={{
                          background: sColor,
                          height: 3,
                          width: `${factor.score}%`,
                          transition: "width 0.5s",
                        }}
                      />
                    </div>
                  </div>
                  <span
                    data-testid={`text-factor-score-${key}`}
                    style={{
                      color: sColor,
                      fontFamily: "var(--font-display)",
                      fontSize: 18,
                      fontWeight: 700,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {factor.score}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {trend.length >= 2 && (
        <div className="px-4 pb-4 space-y-4">
          <div>
            <VLabel>
              <span data-testid="text-trends-label">7-Day Trends</span>
            </VLabel>
          </div>

          <Panel accent={C.sapphire} testid="card-chart-sleep" padding={12}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <Ic n="moon" sz={12} col={C.sapphire} />
              <VLabel color={C.t3}>Sleep Hours</VLabel>
            </div>
            <ResponsiveContainer width="100%" height={120}>
              <AreaChart data={sleepChartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                <defs>
                  <linearGradient id="grad-sleep" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.sapphire} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={C.sapphire} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.seam} vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.t4 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.t4 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip
                  contentStyle={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 0, fontSize: 11 }}
                  labelStyle={{ color: C.t4, fontSize: 10 }}
                  formatter={(value: number) => [`${value}h`, "Sleep"]}
                />
                <Area
                  type="monotone"
                  dataKey="sleep"
                  stroke={C.sapphire}
                  strokeWidth={2}
                  fill="url(#grad-sleep)"
                  dot={{ r: 3, fill: C.sapphire, strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: C.sapphire }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </Panel>

          <Panel accent={C.emerald} testid="card-chart-readiness" padding={12}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <Ic n="check" sz={12} col={C.emerald} />
              <VLabel color={C.t3}>Readiness Score</VLabel>
            </div>
            <ResponsiveContainer width="100%" height={120}>
              <AreaChart data={readinessChartData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
                <defs>
                  <linearGradient id="grad-readiness" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C.emerald} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={C.emerald} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.seam} vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.t4 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 9, fill: C.t4 }} axisLine={false} tickLine={false} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 0, fontSize: 11 }}
                  labelStyle={{ color: C.t4, fontSize: 10 }}
                  formatter={(value: number) => [`${value}`, "Readiness"]}
                />
                <Area
                  type="monotone"
                  dataKey="readiness"
                  stroke={C.emerald}
                  strokeWidth={2}
                  fill="url(#grad-readiness)"
                  dot={{ r: 3, fill: C.emerald, strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: C.emerald }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </Panel>
        </div>
      )}

      {checkIns && checkIns.length > 0 && (
        <div className="px-4 pb-4">
          <div style={{ marginBottom: 12 }}>
            <VLabel>
              <span data-testid="text-history-label">History</span>
            </VLabel>
          </div>
          <div style={{ background: C.seam, display: "flex", flexDirection: "column", gap: 1, border: `1px solid ${C.seam}` }}>
            {checkIns.map((ci) => (
              <div
                key={ci.id}
                data-testid={`card-checkin-${ci.id}`}
                style={{ background: C.ink2, padding: 12 }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p
                      data-testid={`text-checkin-date-${ci.id}`}
                      style={{ color: C.t4, fontSize: 11, fontFamily: "var(--font-sans)" }}
                    >
                      {formatFullDate(ci.recordedAt, timeFormat)}
                    </p>
                    <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
                      {ci.sleepHours != null && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Ic n="moon" sz={12} col={C.sapphire} />
                          <span style={{ color: C.t2, fontSize: 12, fontVariantNumeric: "tabular-nums" }} data-testid={`text-checkin-sleep-${ci.id}`}>{ci.sleepHours}h</span>
                        </div>
                      )}
                      {ci.stressLevel != null && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Ic n="cpu" sz={12} col={C.crimson} />
                          <span style={{ color: C.t2, fontSize: 12, fontVariantNumeric: "tabular-nums" }} data-testid={`text-checkin-stress-${ci.id}`}>{ci.stressLevel}/5</span>
                        </div>
                      )}
                      {ci.sorenessLevel != null && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Ic n="activity" sz={12} col={C.amber} />
                          <span style={{ color: C.t2, fontSize: 12, fontVariantNumeric: "tabular-nums" }} data-testid={`text-checkin-soreness-${ci.id}`}>{ci.sorenessLevel}/5</span>
                        </div>
                      )}
                      {ci.mood != null && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Ic n="heart" sz={12} col={C.emerald} />
                          <span style={{ color: C.t2, fontSize: 12, fontVariantNumeric: "tabular-nums" }} data-testid={`text-checkin-mood-${ci.id}`}>{ci.mood}/5</span>
                        </div>
                      )}
                      {ci.energy != null && (
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Ic n="bolt" sz={12} col={C.emerald} />
                          <span style={{ color: C.t2, fontSize: 12, fontVariantNumeric: "tabular-nums" }} data-testid={`text-checkin-energy-${ci.id}`}>{ci.energy}/5</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <Button aria-label="Delete check-in"
                    variant="ghost"
                    size="icon"
                    onClick={() => deleteMutation.mutate(ci.id)}
                    disabled={deleteMutation.isPending}
                    data-testid={`button-delete-checkin-${ci.id}`}
                  >
                    <Ic n="close" sz={14} col={C.t4} />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

