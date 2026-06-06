/**
 * client/src/pages/mental-performance.tsx
 *
 * Page: Mental Performance Journal.
 * Daily mental check-in (confidence, focus, motivation, calmness), 30-day
 * trend chart, last-7 entry cards, and AI-derived trend insights.
 * Route: /mental-performance
 */

import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Brain, TrendingUp, TrendingDown, Minus, ArrowLeft, Lightbulb, ClipboardList } from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, tint, Label as VLabel, Rule } from "@/lib/volt";
import type { MentalPerformanceLog } from "@shared/schema";

// ── Types ─────────────────────────────────────────────────────────────────────

interface LogFormState {
  confidence: number | null;
  focus: number | null;
  motivation: number | null;
  anxiety: number | null; // 1=anxious 5=very calm
  notes: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function fmtDate(d: string): string {
  const dt = new Date(d + "T00:00:00Z");
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function shortDate(d: string): string {
  const dt = new Date(d + "T00:00:00Z");
  return dt.toLocaleDateString("en-US", { month: "numeric", day: "numeric", timeZone: "UTC" });
}

function metricColor(metric: string): string {
  switch (metric) {
    case "confidence":  return C.volt;
    case "focus":       return C.sapphire;
    case "motivation":  return C.emerald;
    case "anxiety":     return C.orchid;
    default:            return C.t3;
  }
}

function scoreBadgeColor(v: number): string {
  if (v >= 4) return C.emerald;
  if (v >= 3) return C.amber;
  return C.crimson;
}

/** Compute average of a metric over an array of logs. Returns null if no data. */
function avg(logs: MentalPerformanceLog[], key: keyof MentalPerformanceLog): number | null {
  const vals = logs.map(l => l[key] as number | null).filter((v): v is number => v != null);
  if (vals.length === 0) return null;
  return vals.reduce((s, n) => s + n, 0) / vals.length;
}

/** Compare first-half avg to second-half avg. Returns "up" | "down" | "stable". */
function trendDir(logs: MentalPerformanceLog[], key: keyof MentalPerformanceLog): "up" | "down" | "stable" {
  if (logs.length < 4) return "stable";
  const vals = logs
    .slice()
    .sort((a, b) => a.logDate.localeCompare(b.logDate))
    .map(l => l[key] as number | null)
    .filter((v): v is number => v != null);
  if (vals.length < 4) return "stable";
  const mid = Math.floor(vals.length / 2);
  const older = vals.slice(0, mid).reduce((s, n) => s + n, 0) / mid;
  const newer = vals.slice(mid).reduce((s, n) => s + n, 0) / (vals.length - mid);
  const delta = newer - older;
  if (delta > 0.3) return "up";
  if (delta < -0.3) return "down";
  return "stable";
}

/** Derive human-readable insight messages from trend data. */
function deriveInsights(logs: MentalPerformanceLog[]): string[] {
  if (logs.length < 3) return ["Log a few more sessions to unlock trend insights."];
  const insights: string[] = [];

  const focusDir = trendDir(logs, "focus");
  const focusAvg = avg(logs, "focus");
  const motivDir = trendDir(logs, "motivation");
  const motivAvg = avg(logs, "motivation");
  const confDir = trendDir(logs, "confidence");
  const anxDir = trendDir(logs, "anxiety");

  if (focusDir === "down" && focusAvg != null && focusAvg < 3.2) {
    insights.push("Your focus has been trending down — let's simplify today's session and keep it to 3–4 key movements.");
  } else if (focusDir === "up") {
    insights.push("Focus is improving — great time to tackle technically demanding lifts or new skill work.");
  }

  if (motivDir === "down" && motivAvg != null && motivAvg < 3) {
    insights.push("Motivation is dipping. Consider a deload or choosing an enjoyable session format to rekindle drive.");
  } else if (motivDir === "up") {
    insights.push("Motivation is climbing — channel that energy into progressive overload.");
  }

  if (confDir === "down") {
    insights.push("Confidence has dipped recently. Reviewing your recent PRs and completed sessions can help reset your mindset.");
  } else if (confDir === "up") {
    insights.push("Confidence is building. Now is a good time to push for a training max or test a new goal weight.");
  }

  if (anxDir === "down") {
    insights.push("Calmness is lower than usual — try a 5-minute breathwork warm-up before today's session.");
  }

  if (insights.length === 0) {
    insights.push("Mental performance looks balanced. Keep consistent check-ins to catch early warning signs.");
  }

  return insights;
}

// ── Sub-components ────────────────────────────────────────────────────────────

const METRIC_CONFIGS = [
  {
    key: "confidence" as const,
    label: "Confidence",
    color: C.volt,
    sublabels: ["Very Low", "Low", "Moderate", "High", "Very High"],
  },
  {
    key: "focus" as const,
    label: "Focus",
    color: C.sapphire,
    sublabels: ["Scattered", "Distracted", "Average", "Focused", "Locked In"],
  },
  {
    key: "motivation" as const,
    label: "Motivation",
    color: C.emerald,
    sublabels: ["No Drive", "Low", "Moderate", "Motivated", "On Fire"],
  },
  {
    key: "anxiety" as const,
    label: "Calmness",
    color: C.orchid,
    sublabels: ["Anxious", "Uneasy", "Neutral", "Calm", "Very Calm"],
  },
] as const;

type MetricKey = typeof METRIC_CONFIGS[number]["key"];

function RatingSelector({
  metricKey,
  value,
  onChange,
  color,
  sublabels,
}: {
  metricKey: MetricKey;
  value: number | null;
  onChange: (v: number | null) => void;
  color: string;
  sublabels: readonly string[];
}) {
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {[1, 2, 3, 4, 5].map((v) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            data-testid={`rating-${metricKey}-${v}`}
            onClick={() => onChange(value === v ? null : v)}
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 3,
              padding: "10px 4px",
              background: active ? tint(color, 15) : C.ink3,
              border: `1px solid ${active ? tint(color, 45) : C.seam}`,
              borderRadius: 8,
              cursor: "pointer",
              transition: "background 0.15s, border-color 0.15s",
            }}
          >
            <span style={{
              fontFamily: "'Rajdhani', sans-serif",
              fontSize: 18,
              fontWeight: 700,
              color: active ? color : C.t2,
              lineHeight: 1,
            }}>{v}</span>
            <span style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: 8,
              color: active ? color : C.t4,
              letterSpacing: 0.3,
              textAlign: "center",
              lineHeight: 1.2,
            }}>{sublabels[v - 1]}</span>
          </button>
        );
      })}
    </div>
  );
}

function StatChip({ label, value, color }: { label: string; value: number | null; color: string }) {
  return (
    <div style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: 3,
      padding: "10px 14px",
      background: C.ink3,
      border: `1px solid ${C.seam}`,
      borderRadius: 10,
      minWidth: 64,
    }}>
      <span style={{
        fontFamily: "'Rajdhani', sans-serif",
        fontSize: 22,
        fontWeight: 700,
        color: value != null ? color : C.t4,
        lineHeight: 1,
      }}>
        {value != null ? value.toFixed(1) : "—"}
      </span>
      <span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 9, color: C.t4, letterSpacing: 1.5, textTransform: "uppercase" }}>
        {label}
      </span>
    </div>
  );
}

function InsightCard({ text }: { text: string }) {
  return (
    <div style={{
      display: "flex",
      gap: 10,
      padding: "12px 14px",
      background: tint(C.volt, 5),
      border: `1px solid ${tint(C.volt, 18)}`,
      borderRadius: 10,
      marginBottom: 8,
    }}>
      <Lightbulb size={15} color={C.volt} style={{ flexShrink: 0, marginTop: 1 }} />
      <span style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 13, color: C.t2, lineHeight: 1.45 }}>{text}</span>
    </div>
  );
}

function TrendIcon({ dir }: { dir: "up" | "down" | "stable" }) {
  if (dir === "up") return <TrendingUp size={13} color={C.emerald} />;
  if (dir === "down") return <TrendingDown size={13} color={C.crimson} />;
  return <Minus size={13} color={C.t4} />;
}

// Custom tooltip for the chart
function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; color: string }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div style={{
      background: C.ink2,
      border: `1px solid ${C.seam}`,
      borderRadius: 8,
      padding: "8px 12px",
      fontSize: 12,
      fontFamily: "'DM Sans', sans-serif",
    }}>
      <div style={{ color: C.t3, marginBottom: 6, fontWeight: 600 }}>{label}</div>
      {payload.map((p) => (
        <div key={p.name} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: p.color, display: "inline-block" }} />
          <span style={{ color: C.t2 }}>{p.name}: </span>
          <span style={{ color: p.color, fontWeight: 700 }}>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function MentalPerformance() {
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [form, setForm] = useState<LogFormState>({
    confidence: null,
    focus: null,
    motivation: null,
    anxiety: null,
    notes: "",
  });

  const today = todayStr();

  // ── Data fetching ──────────────────────────────────────────────────────────

  const logsQ = useQuery<MentalPerformanceLog[]>({
    queryKey: ["/api/mental-performance"],
  });

  const logs: MentalPerformanceLog[] = logsQ.data ?? [];

  // ── Derived data ───────────────────────────────────────────────────────────

  const todayLogged = useMemo(() => logs.some(l => l.logDate === today), [logs, today]);

  const last7 = useMemo(() =>
    logs
      .slice()
      .sort((a, b) => b.logDate.localeCompare(a.logDate))
      .slice(0, 7),
    [logs],
  );

  const chartData = useMemo(() => {
    const sorted = logs
      .slice()
      .sort((a, b) => a.logDate.localeCompare(b.logDate))
      .slice(-30);
    return sorted.map(l => ({
      date: shortDate(l.logDate),
      Confidence: l.confidence ?? undefined,
      Focus: l.focus ?? undefined,
      Motivation: l.motivation ?? undefined,
      Calmness: l.anxiety ?? undefined,
    }));
  }, [logs]);

  const overallAvgs = useMemo(() => ({
    confidence: avg(logs.slice(0, 30), "confidence"),
    focus: avg(logs.slice(0, 30), "focus"),
    motivation: avg(logs.slice(0, 30), "motivation"),
    anxiety: avg(logs.slice(0, 30), "anxiety"),
  }), [logs]);

  const trends = useMemo(() => ({
    confidence: trendDir(logs, "confidence"),
    focus: trendDir(logs, "focus"),
    motivation: trendDir(logs, "motivation"),
    anxiety: trendDir(logs, "anxiety"),
  }), [logs]);

  const insights = useMemo(() => deriveInsights(logs), [logs]);

  // ── Submit mutation ────────────────────────────────────────────────────────

  const submitMut = useMutation({
    mutationFn: async (body: {
      confidence: number | null;
      focus: number | null;
      motivation: number | null;
      anxiety: number | null;
      notes: string;
      logDate: string;
    }) => {
      const r = await apiRequest("POST", "/api/mental-performance", body);
      if (!r.ok) {
        const text = (await r.text()) || r.statusText;
        throw new Error(`${r.status}: ${text}`);
      }
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/mental-performance"] });
      toast({ title: "Mental check-in saved!" });
      setForm({ confidence: null, focus: null, motivation: null, anxiety: null, notes: "" });
    },
    onError: (e: Error) =>
      toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });

  const handleSubmit = () => {
    if (form.confidence == null && form.focus == null && form.motivation == null && form.anxiety == null) {
      toast({ title: "Rate at least one metric", description: "Tap a number to log it.", variant: "destructive" });
      return;
    }
    submitMut.mutate({ ...form, logDate: today });
  };

  // ── Loading state ──────────────────────────────────────────────────────────

  if (logsQ.isLoading) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, padding: "24px 16px" }}>
        <Skeleton style={{ height: 28, width: 180, marginBottom: 24, borderRadius: 6 }} />
        <Skeleton style={{ height: 180, borderRadius: 12, marginBottom: 16 }} />
        <Skeleton style={{ height: 260, borderRadius: 12, marginBottom: 16 }} />
        <Skeleton style={{ height: 200, borderRadius: 12 }} />
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      data-testid="page-mental-performance"
      style={{ minHeight: "100vh", background: C.ink, paddingBottom: 40 }}
    >
      {/* Header */}
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "20px 16px 16px",
        borderBottom: `1px solid ${C.seam}`,
        background: C.ink,
        position: "sticky",
        top: 0,
        zIndex: 10,
      }}>
        <button
          type="button"
          data-testid="btn-back"
          onClick={() => navigate(-1 as never)}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            padding: 4,
            display: "flex",
            alignItems: "center",
            color: C.t3,
          }}
        >
          <ArrowLeft size={18} />
        </button>
        <Brain size={20} color={C.volt} />
        <div>
          <div style={{
            fontFamily: "'Rajdhani', sans-serif",
            fontSize: 20,
            fontWeight: 700,
            color: C.t1,
            lineHeight: 1,
          }}>Mental Performance</div>
          <div style={{
            fontFamily: "'DM Sans', sans-serif",
            fontSize: 11,
            color: C.t4,
            marginTop: 2,
          }}>Daily mindset check-in</div>
        </div>
      </div>

      <div style={{ padding: "20px 16px", maxWidth: 640, margin: "0 auto" }}>

        {/* ── Today's Check-in Form ── */}
        {!todayLogged ? (
          <div style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 16,
            padding: 20,
            marginBottom: 20,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <ClipboardList size={16} color={C.volt} />
              <VLabel color={C.volt}>Today&apos;s Check-In</VLabel>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              {METRIC_CONFIGS.map(({ key, label, color, sublabels }) => (
                <div key={key}>
                  <div style={{
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: 13,
                    fontWeight: 600,
                    color: C.t2,
                    marginBottom: 8,
                  }}>
                    {label}
                    {key === "anxiety" && (
                      <span style={{ fontWeight: 400, color: C.t4, marginLeft: 6 }}>
                        (1 = Anxious, 5 = Very Calm)
                      </span>
                    )}
                  </div>
                  <RatingSelector
                    metricKey={key}
                    value={form[key]}
                    onChange={(v) => setForm(prev => ({ ...prev, [key]: v }))}
                    color={color}
                    sublabels={sublabels}
                  />
                </div>
              ))}

              <div>
                <div style={{
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: 13,
                  fontWeight: 600,
                  color: C.t2,
                  marginBottom: 8,
                }}>Notes (optional)</div>
                <Textarea
                  placeholder="How are you feeling mentally today? Any stressors, wins, or intentions..."
                  value={form.notes}
                  onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
                  data-testid="input-notes"
                  style={{
                    background: C.ink3,
                    border: `1px solid ${C.seam}`,
                    color: C.t1,
                    borderRadius: 8,
                    fontSize: 13,
                    fontFamily: "'DM Sans', sans-serif",
                    resize: "vertical",
                    minHeight: 72,
                  }}
                />
              </div>

              <Button
                type="button"
                data-testid="btn-submit-checkin"
                onClick={handleSubmit}
                disabled={submitMut.isPending}
                style={{
                  background: C.volt,
                  color: C.ink,
                  fontFamily: "'Rajdhani', sans-serif",
                  fontWeight: 700,
                  fontSize: 15,
                  letterSpacing: 0.5,
                  borderRadius: 8,
                  height: 44,
                }}
              >
                {submitMut.isPending ? "Saving…" : "Save Today's Check-In"}
              </Button>
            </div>
          </div>
        ) : (
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "14px 16px",
            background: tint(C.emerald, 8),
            border: `1px solid ${tint(C.emerald, 25)}`,
            borderRadius: 12,
            marginBottom: 20,
          }}>
            <div style={{
              width: 28, height: 28, borderRadius: "50%",
              background: tint(C.emerald, 18),
              display: "flex", alignItems: "center", justifyContent: "center",
              flexShrink: 0,
            }}>
              <span style={{ color: C.emerald, fontSize: 14 }}>✓</span>
            </div>
            <div>
              <div style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 13, fontWeight: 600, color: C.emerald }}>
                Today&apos;s check-in complete
              </div>
              <div style={{ fontFamily: "'DM Sans', sans-serif", fontSize: 11, color: C.t4, marginTop: 1 }}>
                Come back tomorrow to log again
              </div>
            </div>
          </div>
        )}

        {/* ── 30-day Averages ── */}
        {logs.length > 0 && (
          <div style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 16,
            padding: 20,
            marginBottom: 20,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <TrendingUp size={15} color={C.t4} />
              <VLabel color={C.t4}>30-Day Averages</VLabel>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {METRIC_CONFIGS.map(({ key, label, color }) => (
                <div key={key} style={{ flex: "1 1 120px" }}>
                  <StatChip
                    label={label}
                    value={overallAvgs[key]}
                    color={color}
                  />
                </div>
              ))}
            </div>

            {/* Trend indicators */}
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 14 }}>
              {METRIC_CONFIGS.map(({ key, label }) => (
                <div key={key} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <TrendIcon dir={trends[key]} />
                  <span style={{
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: 11,
                    color: trends[key] === "up" ? C.emerald : trends[key] === "down" ? C.crimson : C.t4,
                  }}>
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── 30-day Trend Chart ── */}
        {chartData.length > 1 && (
          <div style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 16,
            padding: 20,
            marginBottom: 20,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
              <TrendingUp size={15} color={C.sapphire} />
              <VLabel color={C.t4}>30-Day Trend</VLabel>
            </div>

            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                <CartesianGrid stroke={C.seam} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: C.t4, fontSize: 10, fontFamily: "'DM Sans', sans-serif" }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[1, 5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fill: C.t4, fontSize: 10, fontFamily: "'DM Sans', sans-serif" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend
                  wrapperStyle={{
                    paddingTop: 12,
                    fontFamily: "'DM Sans', sans-serif",
                    fontSize: 11,
                    color: C.t3,
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="Confidence"
                  stroke={C.volt}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: C.volt }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="Focus"
                  stroke={C.sapphire}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: C.sapphire }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="Motivation"
                  stroke={C.emerald}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: C.emerald }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="Calmness"
                  stroke={C.orchid}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, fill: C.orchid }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* ── AI Insights ── */}
        {logs.length >= 3 && (
          <div style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 16,
            padding: 20,
            marginBottom: 20,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <Lightbulb size={15} color={C.volt} />
              <VLabel color={C.volt}>Trend Insights</VLabel>
            </div>
            {insights.map((text, i) => (
              <InsightCard key={i} text={text} />
            ))}
          </div>
        )}

        {/* ── Last 7 Entries ── */}
        {last7.length > 0 && (
          <div style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 16,
            padding: 20,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <ClipboardList size={15} color={C.t4} />
              <VLabel color={C.t4}>Recent Entries</VLabel>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {last7.map((log, idx) => (
                <div
                  key={log.id}
                  data-testid={`entry-${idx}`}
                  style={{
                    background: C.ink3,
                    border: `1px solid ${C.seam}`,
                    borderRadius: 12,
                    padding: "12px 14px",
                  }}
                >
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                  }}>
                    <span style={{
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: 13,
                      fontWeight: 600,
                      color: C.t2,
                    }}>
                      {fmtDate(log.logDate)}
                      {log.logDate === today && (
                        <span style={{
                          marginLeft: 8,
                          fontFamily: "'DM Sans', sans-serif",
                          fontSize: 10,
                          fontWeight: 600,
                          color: C.volt,
                          background: tint(C.volt, 12),
                          padding: "2px 7px",
                          borderRadius: 4,
                          letterSpacing: 0.8,
                          textTransform: "uppercase",
                        }}>Today</span>
                      )}
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {METRIC_CONFIGS.map(({ key, label, color }) => {
                      const val = log[key] as number | null;
                      if (val == null) return null;
                      return (
                        <div
                          key={key}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "4px 8px",
                            background: tint(color, 8),
                            border: `1px solid ${tint(color, 20)}`,
                            borderRadius: 6,
                          }}
                        >
                          <span style={{
                            fontFamily: "'DM Sans', sans-serif",
                            fontSize: 10,
                            color: C.t4,
                          }}>{label}</span>
                          <span style={{
                            fontFamily: "'Rajdhani', sans-serif",
                            fontSize: 14,
                            fontWeight: 700,
                            color: scoreBadgeColor(val),
                          }}>{val}</span>
                        </div>
                      );
                    })}
                  </div>

                  {log.notes && (
                    <div style={{
                      marginTop: 8,
                      fontFamily: "'DM Sans', sans-serif",
                      fontSize: 12,
                      color: C.t4,
                      fontStyle: "italic",
                      lineHeight: 1.4,
                      borderTop: `1px solid ${C.seam}`,
                      paddingTop: 8,
                    }}>
                      {log.notes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Empty state */}
        {logs.length === 0 && !logsQ.isLoading && (
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            padding: "40px 20px",
            color: C.t4,
          }}>
            <Brain size={40} color={C.seam} />
            <div style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: 14,
              color: C.t4,
              textAlign: "center",
              lineHeight: 1.5,
            }}>
              No mental performance logs yet.<br />Complete today&apos;s check-in above to get started.
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
