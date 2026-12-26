// Task #398 — Sleep Optimization Hub.
// Last-night score, 7/30/90-day HRV/score trend, Tonight's Plan card,
// hygiene checklist + manual log fallback, and a "How sleep affected today"
// readiness-delta panel. Linked from Recovery hub + Home dashboard widget.
import { scrollToForm } from "@/lib/scroll";
import { WEARABLES_ENABLED } from "@shared/features";
import { todayKey } from "@/lib/dates";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { ArrowLeft, Check, Moon, Plus } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { C, Ic, Label as VLabel, Num, tint } from "@/lib/volt";
import type { SleepLog, SleepStages } from "@shared/schema";
import type { SleepPlanScreen } from "@shared/sleep-efficiency";

type SummaryResp = {
  latest: SleepLog | null;
  trend: SleepLog[];
  delta: { todayScore: number | null; baselineScore: number | null; delta: number | null; message: string };
  hrvBaseline: number | null;
  hasWearableSleep: boolean;
};

type TonightResp = {
  bedtimeTarget: string;
  bedtimeWindow: [string, string];
  caffeineCutoff: string;
  lastMealCutoff: string;
  blueLightCutoff: string;
  windDownStart: string;
  magnesiumTime: string | null;
  zmaTime: string | null;
  pathwayNotes: string[];
  supplementCues: { name: string; time: string; rule: string }[];
};

type HygieneItem = { id: string; label: string; weight: number };

function getScoreColor(s: number): string {
  if (s >= 80) return C.emerald;
  if (s >= 60) return C.volt;
  if (s >= 40) return C.amber;
  return C.crimson;
}

function fmtTime(hhmm: string, fmt: "12h" | "24h"): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const mn = m[2];
  if (fmt === "24h") return `${String(h).padStart(2, "0")}:${mn}`;
  const period = h >= 12 ? "pm" : "am";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mn} ${period}`;
}

function shortDate(d: string): string {
  const dt = new Date(d + "T00:00:00Z");
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function Panel({ accent, children, testid, padding = 16 }: {
  accent: string; children: React.ReactNode; testid?: string; padding?: number;
}) {
  return (
    <div data-testid={testid} style={{
      background: C.ink2,
      border: `1px solid ${C.seam}`,
      borderLeft: `2px solid ${accent}`,
      padding,
      marginBottom: 14,
    }}>{children}</div>
  );
}

type EfficiencyResp = {
  avgSe: number | null;
  nights: number;
  avgTimeInBedMin: number | null;
  screen: SleepPlanScreen | null;
  advice: { action: string; timeInBedMin: number | null; reason: string };
};

const SCREEN_QUESTIONS: Array<{ key: keyof Omit<SleepPlanScreen, "answeredAt">; label: string }> = [
  { key: "insomnia", label: "I have trouble falling or staying asleep most nights, for weeks" },
  { key: "sleepApnea", label: "I have (or have been told I may have) sleep apnea, or I snore loudly and stop breathing" },
  { key: "bipolar", label: "I have bipolar disorder" },
  { key: "seizures", label: "I have a seizure disorder" },
  { key: "drowsyAtWheelOrWork", label: "I drive or do safety-critical or shift work while sleepy" },
];

const hm = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} m`;

function SleepWindowCard({ timeFormat, latestWake }: { timeFormat: "12h" | "24h"; latestWake: string | null }) {
  const { toast } = useToast();
  const q = useQuery<EfficiencyResp>({ queryKey: ["/api/sleep/efficiency"] });
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const save = useMutation({
    mutationFn: async (body: Record<string, boolean>) => (await apiRequest("PUT", "/api/sleep/plan-screen", body)).json(),
    onSuccess: () => { setOpen(false); queryClient.invalidateQueries({ queryKey: ["/api/sleep/efficiency"] }); },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const d = q.data;
  if (!d) return null;
  const { advice } = d;
  const showWindow = advice.timeInBedMin != null && ["expand", "hold", "compress", "at_floor"].includes(advice.action);
  let bedFor: string | null = null;
  if (showWindow && latestWake) {
    const [h, m] = latestWake.split(":").map(Number);
    const bed = ((h * 60 + m - advice.timeInBedMin!) % 1440 + 1440) % 1440;
    bedFor = `${String(Math.floor(bed / 60)).padStart(2, "0")}:${String(bed % 60).padStart(2, "0")}`;
  }
  const startScreen = () => {
    const prev = d.screen ?? null;
    setAnswers(Object.fromEntries(SCREEN_QUESTIONS.map(({ key }) => [key, prev ? !!prev[key] : false])));
    setOpen(true);
  };
  return (
    <Panel accent={C.sapphire} testid="card-sleep-efficiency">
      <VLabel color={C.t3}>Sleep efficiency</VLabel>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 6 }}>
        <span data-testid="text-sleep-efficiency" style={{ fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700, color: C.t1 }}>
          {d.avgSe != null ? `${Math.round(d.avgSe)}%` : "—"}
        </span>
        <span style={{ fontSize: 12, color: C.t3 }}>
          {d.avgSe != null ? `time asleep vs. time in bed, last ${d.nights} night${d.nights === 1 ? "" : "s"}` : "No nights with bedtime, wake time and hours slept yet"}
        </span>
      </div>
      {d.avgTimeInBedMin != null && (
        <div style={{ fontSize: 12, color: C.t3, marginTop: 2 }}>Average time in bed {hm(d.avgTimeInBedMin)}</div>
      )}

      {showWindow && (
        <div data-testid="text-sleep-window" style={{ marginTop: 12, fontSize: 13, color: C.t1 }}>
          This week: {hm(advice.timeInBedMin!)} in bed{bedFor && latestWake ? `, bed at ${fmtTime(bedFor, timeFormat)} for a ${fmtTime(latestWake, timeFormat)} wake-up` : ""}
        </div>
      )}
      {(d.screen || showWindow) && (
        <div data-testid="text-sleep-advice" style={{ marginTop: 6, fontSize: 12, color: C.t2, lineHeight: 1.5 }}>{advice.reason}</div>
      )}

      {!open && (
        <div style={{ marginTop: 12 }}>
          <Button variant="outline" size="sm" onClick={startScreen} data-testid="button-sleep-screen">
            {d.screen ? "Update sleep plan answers" : "Trouble sleeping? Start a sleep plan"}
          </Button>
        </div>
      )}
      {open && (
        <div data-testid="form-sleep-screen" style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, color: C.t3, lineHeight: 1.5 }}>
            The plan adjusts your time in bed each week based on how much of it you spend asleep. Tick anything that applies so we can check it's safe for you.
          </div>
          {SCREEN_QUESTIONS.map(({ key, label }) => (
            <label key={key} style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, color: C.t1, cursor: "pointer" }}>
              <input type="checkbox" checked={!!answers[key]} data-testid={`check-screen-${key}`}
                onChange={(e) => setAnswers((a) => ({ ...a, [key]: e.target.checked }))} style={{ marginTop: 3 }} />
              <span>{label}</span>
            </label>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <Button size="sm" onClick={() => save.mutate(answers)} disabled={save.isPending} data-testid="button-save-sleep-screen">Save answers</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </Panel>
  );
}

function ScoreRing({ score, color, size = 110, strokeWidth = 8 }: {
  score: number; color: string; size?: number; strokeWidth?: number;
}) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(score, 100) / 100);
  const cen = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} data-testid="gauge-sleep-score">
      <circle cx={cen} cy={cen} r={r} fill="none" stroke={C.seam} strokeWidth={strokeWidth} />
      <circle cx={cen} cy={cen} r={r} fill="none" stroke={color} strokeWidth={strokeWidth}
        strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off}
        transform={`rotate(-90 ${cen} ${cen})`}
        style={{ transition: "stroke-dashoffset 1s cubic-bezier(.4,0,.2,1)" }} />
    </svg>
  );
}

function StagesBar({ stages }: { stages: SleepStages }) {
  const total = (stages.deepMin ?? 0) + (stages.remMin ?? 0) + (stages.lightMin ?? 0) + (stages.awakeMin ?? 0);
  if (total === 0) return null;
  const segs: { label: string; mins: number; color: string }[] = [
    { label: "Deep",  mins: stages.deepMin ?? 0,  color: C.sapphire },
    { label: "REM",   mins: stages.remMin ?? 0,   color: C.orchid },
    { label: "Light", mins: stages.lightMin ?? 0, color: C.emerald },
    { label: "Awake", mins: stages.awakeMin ?? 0, color: C.amber },
  ];
  return (
    <div data-testid="bar-sleep-stages">
      <div style={{ display: "flex", height: 8, borderRadius: 2, overflow: "hidden", background: C.seam }}>
        {segs.map(s => s.mins > 0 && (
          <div key={s.label} title={`${s.label} ${Math.round(s.mins)} min`}
            data-testid={`stage-${s.label.toLowerCase()}`}
            style={{ flex: s.mins, background: s.color }} />
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
        {segs.map(s => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 8, height: 8, background: s.color, display: "inline-block" }} />
            <span style={{ fontSize: 10, color: C.t3, fontFamily: "var(--font-sans)" }}>
              {s.label} {Math.round(s.mins)}m
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Sleep() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { timeFormat } = useUnits();
  const [trendWindow, setTrendWindow] = useState<7 | 30 | 90>(30);
  const [showManual, setShowManual] = useState(false);
  const [bedtime, setBedtime] = useState("");
  const [waketime, setWaketime] = useState("");
  const [quality, setQuality] = useState<number | null>(null);
  const [hygieneState, setHygieneState] = useState<Record<string, boolean>>({});
  const [hygieneInitDate, setHygieneInitDate] = useState<string | null>(null);

  const summaryQ = useQuery<SummaryResp>({ queryKey: ["/api/sleep/summary"] });
  const tonightQ = useQuery<TonightResp>({ queryKey: ["/api/sleep/tonight"] });
  const hygieneQ = useQuery<HygieneItem[]>({ queryKey: ["/api/sleep/hygiene-items"] });

  // Hydrate hygiene state from the latest log so toggles remember overnight.
  useEffect(() => {
    const latest = summaryQ.data?.latest;
    if (latest && latest.date !== hygieneInitDate) {
      setHygieneState((latest.hygiene as Record<string, boolean>) ?? {});
      setHygieneInitDate(latest.date);
      if (latest.bedtime) setBedtime(latest.bedtime);
      if (latest.waketime) setWaketime(latest.waketime);
      if (latest.qualityRating) setQuality(latest.qualityRating);
    }
  }, [summaryQ.data?.latest, hygieneInitDate]);

  const saveMut = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const r = await apiRequest("POST", "/api/sleep/manual", body);
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sleep/summary"] });
      toast({ title: "Sleep log saved" });
    },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });

  const trendPoints = useMemo(() => {
    const trend = summaryQ.data?.trend ?? [];
    const now = Date.now();
    const cutoffMs = now - trendWindow * 24 * 60 * 60 * 1000;
    return trend
      .filter(t => new Date(t.date + "T00:00:00Z").getTime() >= cutoffMs)
      .map(t => ({
        date: shortDate(t.date),
        score: t.score ?? null,
        duration: t.durationHours ?? null,
        hrv: t.hrvMs ?? null,
      }));
  }, [summaryQ.data?.trend, trendWindow]);

  if (summaryQ.isLoading) {
    return (
      <div style={{ padding: 16, maxWidth: 480, margin: "0 auto" }}>
        <Skeleton className="h-8 w-40 mb-4" />
        <Skeleton className="h-48 w-full mb-3" />
        <Skeleton className="h-32 w-full mb-3" />
      </div>
    );
  }

  const latest = summaryQ.data?.latest ?? null;
  const score = latest?.score ?? 0;
  const scoreColor = getScoreColor(score);
  const hasLatest = !!latest;
  const hasWearable = summaryQ.data?.hasWearableSleep ?? false;

  const saveHygiene = (next: Record<string, boolean>) => {
    setHygieneState(next);
    saveMut.mutate({
      date: latest?.date ?? todayKey(),
      hygiene: next,
    });
  };

  const submitManual = () => {
    if (!bedtime || !waketime) {
      toast({ title: "Add bedtime and wake time", variant: "destructive" });
      return;
    }
    saveMut.mutate({
      date: todayKey(),
      bedtime,
      waketime,
      qualityRating: quality,
      hygiene: hygieneState,
    });
    setShowManual(false);
  };

  const tonight = tonightQ.data;

  return (
    <div style={{ paddingBottom: 96, maxWidth: 480, margin: "0 auto", color: C.t1 }}>
      {/* Header */}
      <div style={{ padding: "16px 16px 0", display: "flex", alignItems: "center", gap: 10 }}>
        <button aria-label="Back"
          data-testid="button-sleep-back"
          onClick={() => navigate("/recovery-hub")}
          style={{
            background: "transparent", border: "none", cursor: "pointer",
            padding: 6, color: C.t3,
          }}
        ><ArrowLeft size={20} /></button>
        <div style={{ flex: 1 }}>
          <VLabel>Recovery</VLabel>
          <h1 data-testid="text-sleep-title" style={{
            fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 700,
            letterSpacing: -0.5, color: C.t1, marginTop: 4,
          }}>Sleep</h1>
        </div>
        <button
          data-testid="button-toggle-manual-log"
          onClick={() => setShowManual(v => !v)}
          style={{
            background: tint(C.sapphire, 12),
            border: `1px solid ${tint(C.sapphire, 30)}`,
            color: C.sapphire, padding: "6px 10px", fontSize: 11,
            fontFamily: "var(--font-sans)", fontWeight: 700,
            display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
          }}
        ><Plus size={12} /> Log</button>
      </div>

      <div style={{ padding: "16px" }}>
        {/* Last night hero */}
        <Panel accent={C.sapphire} testid="card-last-night" padding={20}>
          {hasLatest ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <ScoreRing score={score} color={scoreColor} />
                  <div style={{
                    position: "absolute", inset: 0,
                    display: "flex", flexDirection: "column",
                    alignItems: "center", justifyContent: "center",
                  }}>
                    <Num size={36} color={scoreColor}>{score}</Num>
                    <span style={{
                      fontSize: 8, letterSpacing: 1.5, color: C.t4,
                      textTransform: "uppercase", marginTop: 2,
                      fontFamily: "var(--font-sans)", fontWeight: 700,
                    }}>score</span>
                  </div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                    <div>
                      <VLabel color={C.t4}>Duration</VLabel>
                      <div data-testid="text-sleep-duration" style={{
                        fontFamily: "var(--font-display)", fontSize: 22,
                        fontWeight: 700, color: C.t1, marginTop: 2,
                      }}>{latest!.durationHours?.toFixed(1) ?? "--"}<span style={{ fontSize: 12, color: C.t4 }}>h</span></div>
                    </div>
                    <div>
                      <VLabel color={C.t4}>HRV</VLabel>
                      <div data-testid="text-sleep-hrv" style={{
                        fontFamily: "var(--font-display)", fontSize: 22,
                        fontWeight: 700, color: C.t1, marginTop: 2,
                      }}>{latest!.hrvMs ? Math.round(latest!.hrvMs) : "--"}<span style={{ fontSize: 12, color: C.t4 }}>ms</span></div>
                    </div>
                  </div>
                  {summaryQ.data?.hrvBaseline && latest!.hrvMs && (
                    <div style={{ fontSize: 10, color: C.t4 }}>
                      vs 7-d baseline {Math.round(summaryQ.data.hrvBaseline)} ms
                    </div>
                  )}
                </div>
              </div>
              {latest!.stages && Object.keys(latest!.stages).length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <VLabel color={C.t4}>Stages</VLabel>
                  <div style={{ marginTop: 8 }}>
                    <StagesBar stages={latest!.stages as SleepStages} />
                  </div>
                </div>
              )}
              <div style={{ marginTop: 10, fontSize: 10, color: C.t5 }}>
                {latest!.source === "wearable" ? "Synced from wearable" : "Manual log"} · {shortDate(latest!.date)}
              </div>
            </>
          ) : (
            <div style={{ textAlign: "center", padding: "16px 8px" }}>
              <Moon size={28} color={C.sapphire} />
              <div style={{ fontFamily: "var(--font-sans)", fontSize: 14, color: C.t1, marginTop: 8, fontWeight: 600 }}>
                No sleep data yet
              </div>
              <div style={{ fontSize: 11, color: C.t4, marginTop: 4 }}>
                {hasWearable
                  ? "Waiting for your wearable to sync last night."
                  : WEARABLES_ENABLED ? "Connect a wearable or log your sleep manually." : "Log last night to start your trend."}
              </div>
              <Button
                data-testid="button-log-first-sleep"
                style={{ marginTop: 14 }}
                onClick={() => setShowManual(true)}
              >Log Last Night</Button>
            </div>
          )}
        </Panel>

        {/* Trend chart */}
        <Panel accent={C.orchid} testid="card-sleep-trend">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <VLabel color={C.t3}>Sleep Trend</VLabel>
            <div style={{ display: "flex", gap: 4 }}>
              {([7, 30, 90] as const).map(w => (
                <button
                  key={w}
                  data-testid={`button-trend-${w}d`}
                  onClick={() => setTrendWindow(w)}
                  style={{
                    background: trendWindow === w ? tint(C.orchid, 18) : C.ink,
                    border: `1px solid ${trendWindow === w ? tint(C.orchid, 36) : C.seam}`,
                    color: trendWindow === w ? C.orchid : C.t4,
                    padding: "4px 8px", fontSize: 10, fontWeight: 700,
                    fontFamily: "var(--font-sans)", cursor: "pointer",
                    letterSpacing: 0.5,
                  }}
                >{w}d</button>
              ))}
            </div>
          </div>
          {trendPoints.length === 0 ? (
            <div style={{ padding: "24px 12px", textAlign: "center", color: C.t4, fontSize: 11 }}>
              Not enough data for {trendWindow}-day trend yet.
            </div>
          ) : (
            <div style={{ height: 160 }}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendPoints} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sleepFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.sapphire} stopOpacity={0.5} />
                      <stop offset="100%" stopColor={C.sapphire} stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={C.seam} strokeDasharray="2 4" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 9, fill: C.t4 }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 9, fill: C.t4 }} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{ background: C.ink, border: `1px solid ${C.seam}`, fontSize: 11 }}
                    labelStyle={{ color: C.t3 }}
                  />
                  <Area type="monotone" dataKey="score" stroke={C.sapphire} strokeWidth={2} fill="url(#sleepFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          {trendPoints.length > 0 && trendPoints.some(p => p.hrv != null) && (
            <div style={{ marginTop: 12 }}>
              <VLabel color={C.t4}>HRV ({trendWindow}d)</VLabel>
              <div style={{ height: 80, marginTop: 6 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendPoints} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
                    <XAxis dataKey="date" tick={{ fontSize: 8, fill: C.t5 }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 8, fill: C.t5 }} />
                    <Tooltip contentStyle={{ background: C.ink, border: `1px solid ${C.seam}`, fontSize: 11 }} />
                    <Bar dataKey="hrv" fill={C.orchid} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </Panel>

        {/* Sleep → today readiness delta */}
        {summaryQ.data?.delta && (
          <Panel accent={C.emerald} testid="card-readiness-delta">
            <VLabel color={C.t3}>How sleep affected today</VLabel>
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginTop: 8 }}>
              <div>
                <div data-testid="text-delta-value" style={{
                  fontFamily: "var(--font-display)", fontSize: 28, fontWeight: 700,
                  color: summaryQ.data.delta.delta == null
                    ? C.t3
                    : summaryQ.data.delta.delta >= 0 ? C.emerald : C.crimson,
                }}>
                  {summaryQ.data.delta.delta == null
                    ? "--"
                    : `${summaryQ.data.delta.delta >= 0 ? "+" : ""}${summaryQ.data.delta.delta}`}
                </div>
                <div style={{ fontSize: 9, color: C.t5, letterSpacing: 1, textTransform: "uppercase", marginTop: 2 }}>
                  vs baseline
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: C.t2, lineHeight: 1.5 }}>
                {summaryQ.data.delta.message}
              </div>
            </div>
          </Panel>
        )}

        {/* Tonight's plan */}
        {tonight && (
          <Panel accent={C.volt} testid="card-tonights-plan">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <Moon size={14} color={C.volt} />
              <VLabel color={C.t3}>Tonight's Plan</VLabel>
            </div>
            <div data-testid="text-bedtime-target" style={{
              fontFamily: "var(--font-display)", fontSize: 26, fontWeight: 700,
              color: C.volt, marginBottom: 4,
            }}>
              Bed by {fmtTime(tonight.bedtimeTarget, timeFormat)}
            </div>
            <div style={{ fontSize: 11, color: C.t4, marginBottom: 14 }}>
              Window: {fmtTime(tonight.bedtimeWindow[0], timeFormat)} – {fmtTime(tonight.bedtimeWindow[1], timeFormat)}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[
                { label: "Caffeine cutoff", time: tonight.caffeineCutoff, testid: "text-caffeine-cutoff" },
                { label: "Last meal by",    time: tonight.lastMealCutoff, testid: "text-meal-cutoff" },
                { label: "Blue-light off",  time: tonight.blueLightCutoff, testid: "text-bluelight-cutoff" },
                { label: "Wind-down start", time: tonight.windDownStart, testid: "text-winddown-start" },
              ].map(item => (
                <div key={item.label} style={{
                  background: C.ink, border: `1px solid ${C.seam}`, padding: "8px 10px",
                }}>
                  <div style={{ fontSize: 9, color: C.t5, letterSpacing: 1, textTransform: "uppercase" }}>{item.label}</div>
                  <div data-testid={item.testid} style={{
                    fontFamily: "var(--font-display)", fontSize: 18,
                    fontWeight: 700, color: C.t1, marginTop: 2,
                  }}>{fmtTime(item.time, timeFormat)}</div>
                </div>
              ))}
            </div>
            {(tonight.magnesiumTime || tonight.zmaTime || tonight.supplementCues.length > 0) && (
              <div style={{ marginTop: 12 }}>
                <VLabel color={C.t4}>Pre-sleep supplements</VLabel>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                  {tonight.supplementCues.map(s => (
                    <div key={s.name} data-testid={`row-supplement-${s.name.toLowerCase().replace(/\s+/g, "-")}`}
                      style={{
                        display: "flex", justifyContent: "space-between",
                        background: C.ink, border: `1px solid ${C.seam}`, padding: "6px 10px",
                      }}>
                      <span style={{ fontSize: 12, color: C.t2 }}>{s.name}</span>
                      <span style={{ fontSize: 12, color: C.volt, fontFamily: "var(--font-display)", fontWeight: 700 }}>
                        {fmtTime(s.time, timeFormat)}
                      </span>
                    </div>
                  ))}
                  {tonight.supplementCues.length === 0 && tonight.magnesiumTime && (
                    <div data-testid="row-supplement-magnesium" style={{
                      display: "flex", justifyContent: "space-between",
                      background: C.ink, border: `1px solid ${C.seam}`, padding: "6px 10px",
                    }}>
                      <span style={{ fontSize: 12, color: C.t2 }}>Magnesium (suggested)</span>
                      <span style={{ fontSize: 12, color: C.volt, fontFamily: "var(--font-display)", fontWeight: 700 }}>
                        {fmtTime(tonight.magnesiumTime, timeFormat)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
            {tonight.pathwayNotes.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.seam}` }}>
                {tonight.pathwayNotes.map((n, i) => (
                  <div key={i} data-testid={`text-pathway-note-${i}`}
                    style={{ fontSize: 11, color: C.t3, lineHeight: 1.5, marginBottom: 4 }}>
                    · {n}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        )}

        <SleepWindowCard timeFormat={timeFormat} latestWake={latest?.waketime ?? null} />

        {/* Hygiene checklist */}
        <Panel accent={C.sapphire} testid="card-hygiene-checklist">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <VLabel color={C.t3}>Sleep Hygiene</VLabel>
            {latest?.hygieneScore != null && (
              <span data-testid="text-hygiene-score" style={{
                fontSize: 11, color: getScoreColor(latest.hygieneScore),
                fontFamily: "var(--font-display)", fontWeight: 700,
              }}>{latest.hygieneScore}/100</span>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {(hygieneQ.data ?? []).map(item => {
              const checked = !!hygieneState[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`button-hygiene-${item.id}`}
                  onClick={() => saveHygiene({ ...hygieneState, [item.id]: !checked })}
                  style={{
                    display: "flex", alignItems: "center", gap: 10,
                    background: checked ? tint(C.sapphire, 10) : C.ink,
                    border: `1px solid ${checked ? tint(C.sapphire, 30) : C.seam}`,
                    padding: "9px 12px", cursor: "pointer", textAlign: "left",
                  }}
                >
                  <div style={{
                    width: 18, height: 18, flexShrink: 0,
                    background: checked ? C.sapphire : "transparent",
                    border: `1.5px solid ${checked ? C.sapphire : C.seam}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {checked && <Check size={12} color={C.void} strokeWidth={3} />}
                  </div>
                  <span style={{
                    flex: 1, fontSize: 12, color: checked ? C.t1 : C.t3,
                    fontFamily: "var(--font-sans)",
                  }}>{item.label}</span>
                </button>
              );
            })}
          </div>
        </Panel>

        {/* Manual log form */}
        {showManual && (<div ref={scrollToForm}>
          <Panel accent={C.amber} testid="card-manual-log-form">
            <VLabel color={C.t3}>Manual Sleep Log</VLabel>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 12 }}>
              <div>
                <div style={{ fontSize: 9, color: C.t4, letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 }}>Bedtime</div>
                <Input
                  type="time"
                  data-testid="input-bedtime"
                  value={bedtime}
                  onChange={e => setBedtime(e.target.value)}
                />
              </div>
              <div>
                <div style={{ fontSize: 9, color: C.t4, letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 }}>Wake time</div>
                <Input
                  type="time"
                  data-testid="input-waketime"
                  value={waketime}
                  onChange={e => setWaketime(e.target.value)}
                />
              </div>
            </div>
            <div style={{ marginTop: 14 }}>
              <div style={{ fontSize: 9, color: C.t4, letterSpacing: 1, textTransform: "uppercase", marginBottom: 6 }}>Quality (1–5)</div>
              <div style={{ display: "flex", gap: 6 }}>
                {[1, 2, 3, 4, 5].map(v => (
                  <button
                    key={v}
                    type="button"
                    data-testid={`button-quality-${v}`}
                    onClick={() => setQuality(quality === v ? null : v)}
                    style={{
                      flex: 1, padding: "10px 0",
                      background: quality === v ? tint(C.amber, 14) : C.ink,
                      border: `1px solid ${quality === v ? tint(C.amber, 36) : C.seam}`,
                      color: quality === v ? C.amber : C.t3,
                      fontFamily: "var(--font-display)", fontSize: 16,
                      fontWeight: 700, cursor: "pointer",
                    }}
                  >{v}</button>
                ))}
              </div>
            </div>
            <Button
              className="w-full mt-4"
              onClick={submitManual}
              disabled={saveMut.isPending}
              data-testid="button-submit-manual-log"
            >{saveMut.isPending ? "Saving…" : "Save Sleep Log"}</Button>
          </Panel>
        </div>)}
      </div>
    </div>
  );
}
