/**
 * client/src/pages/body-composition.tsx
 *
 * Page: Body Composition. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useUnits } from "@/hooks/use-units";
import { kgToLb, lbToKg } from "@/lib/units";
import { C, Ic, Arc, Num, Label, ThinBar, Rule, tint } from "@/lib/volt";
import type { BodyComposition, InsertBodyComposition, UserProfile, UserProgram, Program } from "@shared/schema";

type TabKey = "overview" | "checkin" | "trends" | "photos" | "log";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "checkin",  label: "Check-in" },
  { key: "trends",   label: "Trends" },
  { key: "photos",   label: "Photos" },
  { key: "log",      label: "Log" },
];

const STEPS = ["Weigh-In", "Measurements", "Wellbeing", "Photos"] as const;
type StepIdx = 0 | 1 | 2 | 3;

const TREND_METRICS = [
  { id: "weight",  label: "Body Weight", unit: "lb", color: C.volt,    invert: false },
  { id: "bodyFat", label: "Body Fat %",  unit: "%",  color: C.amber,   invert: true  },
] as const;

const CIRC_METRICS = [
  { id: "waist",  label: "Waist",  color: C.amber,    invert: true,  schemaKey: "waistInches" as const },
  { id: "chest",  label: "Chest",  color: C.sapphire, invert: false, schemaKey: "chestInches" as const },
  { id: "arms",   label: "Arms",   color: C.emerald,  invert: false, schemaKey: null },
  { id: "hip",    label: "Hips",   color: C.orchid,   invert: true,  schemaKey: "hipInches" as const },
  { id: "quads",  label: "Quads",  color: C.volt,     invert: false, schemaKey: null },
  { id: "calves", label: "Calves", color: C.crimson,  invert: false, schemaKey: null },
] as const;

const WELLBEING_LABELS = [
  { id: "energy", label: "Energy", invert: false },
  { id: "sleep",  label: "Sleep",  invert: false },
  { id: "stress", label: "Stress", invert: true  },
] as const;
type WellId = typeof WELLBEING_LABELS[number]["id"];

// Helpers
const toNum = (s: string): number | null => {
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};
/**
 * Weights are stored in pounds. The weigh-in field is in her unit, so a kg
 * athlete's "80" is 80 kg (176.4 lb), not 80 lb.
 */
const typedWeightLb = (s: string, unit: string): number | null => {
  const n = toNum(s);
  if (n == null) return null;
  return unit === "kg" ? Math.round(kgToLb(n) * 100) / 100 : n;
};

const fmt = (v: number | null | undefined, digits = 1): string =>
  v == null || !Number.isFinite(v) ? "—" : v.toFixed(digits);
const fmtSign = (v: number | null | undefined, digits = 1): string => {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(digits)}`;
};
const fmtDate = (d: Date | string | null | undefined, fmtStr: "short" | "long" = "short") => {
  if (!d) return "—";
  const dt = new Date(d);
  return fmtStr === "short"
    ? dt.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    : dt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
};
const addDays = (d: Date, n: number): Date => {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
};
function deltaColor(delta: number | null, invert: boolean): string {
  if (delta == null || delta === 0) return C.t4;
  const isPositive = delta > 0;
  const good = invert ? !isPositive : isPositive;
  return good ? C.emerald : C.crimson;
}

// Phase derived from currentWeek vs totalWeeks (when no explicit phase data exists).
function derivePhase(week: number | null, total: number | null): string {
  if (!week || !total || total < 2) return "Foundation";
  const pct = week / total;
  if (week >= total) return "Deload";
  if (pct <= 0.30) return "Foundation";
  if (pct <= 0.65) return "Build";
  if (pct <= 0.90) return "Peak";
  return "Realize";
}

// Trend chart with drag/touch tooltip + goal line + MA
type TrendPoint = { x: number; y: number | null; label: string };
function TrendChart({
  points, color, unit, goal, invert = false, showMa = false,
  height = 180, onActiveChange,
}: {
  points: TrendPoint[];
  color: string;
  unit: string;
  goal?: number | null;
  invert?: boolean;
  showMa?: boolean;
  height?: number;
  onActiveChange?: (idx: number | null) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const valid = points.filter(p => p.y != null) as { x: number; y: number; label: string }[];

  useEffect(() => { onActiveChange?.(activeIdx); }, [activeIdx, onActiveChange]);

  if (valid.length < 2) {
    return (
      <div style={{
        height, display: "flex", alignItems: "center", justifyContent: "center",
        border: `1px dashed ${C.seam}`, borderRadius: 10, color: C.t4, fontSize: 11,
      }}>
        Log at least two check-ins to see your trend.
      </div>
    );
  }

  const W = 320, H = height;
  const padL = 26, padR = 14, padT = 18, padB = 22;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const ys = valid.map(p => p.y);
  let yMin = Math.min(...ys, goal ?? Infinity);
  let yMax = Math.max(...ys, goal ?? -Infinity);
  if (yMin === yMax) { yMin -= 1; yMax += 1; }
  const range = yMax - yMin;
  yMin -= range * 0.12;
  yMax += range * 0.12;
  const xs = valid.map(p => p.x);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const xRange = xMax - xMin || 1;
  const sx = (x: number) => padL + ((x - xMin) / xRange) * innerW;
  const sy = (y: number) => padT + (1 - (y - yMin) / (yMax - yMin)) * innerH;

  const path = valid.map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x)} ${sy(p.y)}`).join(" ");
  const area = `${path} L ${sx(valid[valid.length - 1].x)} ${padT + innerH} L ${sx(valid[0].x)} ${padT + innerH} Z`;

  // Moving average (3-window)
  const maPts: { x: number; y: number }[] = [];
  if (showMa && valid.length >= 3) {
    for (let i = 1; i < valid.length - 1; i++) {
      const avg = (valid[i - 1].y + valid[i].y + valid[i + 1].y) / 3;
      maPts.push({ x: valid[i].x, y: avg });
    }
  }
  const maPath = maPts.map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x)} ${sy(p.y)}`).join(" ");

  const handleMove = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const x = ((clientX - rect.left) / rect.width) * W;
    let bestI = 0, bestD = Infinity;
    valid.forEach((p, i) => {
      const d = Math.abs(sx(p.x) - x);
      if (d < bestD) { bestD = d; bestI = i; }
    });
    setActiveIdx(bestI);
  };

  const active = activeIdx != null ? valid[activeIdx] : valid[valid.length - 1];
  const prevForDelta = activeIdx != null && activeIdx > 0 ? valid[activeIdx - 1] : valid[valid.length - 2];
  const stepDelta = active && prevForDelta ? active.y - prevForDelta.y : null;
  const onTrack = goal != null && active != null
    ? (invert ? active.y <= goal : active.y >= goal)
    : null;

  return (
    <div>
      {/* Tooltip header */}
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "baseline",
        marginBottom: 6, gap: 8,
      }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <Num size={22} color={C.t1} unit={unit} unitSize={11}>{fmt(active?.y ?? null)}</Num>
          {stepDelta != null && (
            <span style={{
              fontSize: 10, fontWeight: 700,
              color: deltaColor(stepDelta, invert),
              fontFamily: "var(--font-sans)",
            }}>{fmtSign(stepDelta)} {unit}</span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {onTrack != null && (
            <span style={{
              fontSize: 8, fontWeight: 700, letterSpacing: 1,
              padding: "2px 7px", borderRadius: 20, textTransform: "uppercase",
              color: onTrack ? C.emerald : C.amber,
              background: tint(onTrack ? C.emerald : C.amber, 12),
              border: `1px solid ${tint(onTrack ? C.emerald : C.amber, 25)}`,
            }} data-testid="text-trend-track-pill">
              {onTrack ? "On Track" : "Needs Attention"}
            </span>
          )}
          <span style={{ fontSize: 9, color: C.t4 }}>{active?.label}</span>
        </div>
      </div>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        style={{ display: "block", touchAction: "pan-y" }}
        onMouseMove={e => handleMove(e.clientX)}
        onMouseLeave={() => setActiveIdx(null)}
        onTouchMove={e => handleMove(e.touches[0].clientX)}
        onTouchEnd={() => setActiveIdx(null)}
      >
        <defs>
          <linearGradient id={`g-${color.replace(/[^a-z0-9]/gi, "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {/* gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((p, i) => (
          <line key={i}
            x1={padL} x2={W - padR} y1={padT + innerH * p} y2={padT + innerH * p}
            stroke={C.seam} strokeWidth={0.5} />
        ))}
        {/* y labels */}
        {[0, 1].map(p => (
          <text key={p} x={4} y={padT + innerH * (1 - p) + 3}
            fill={C.t5} fontSize={8} fontFamily="var(--font-sans)">
            {fmt(yMin + (yMax - yMin) * p)}
          </text>
        ))}
        {/* goal line */}
        {goal != null && (
          <g>
            <line x1={padL} x2={W - padR} y1={sy(goal)} y2={sy(goal)}
              stroke={C.emerald} strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
            <text x={W - padR - 2} y={sy(goal) - 3} fill={C.emerald} fontSize={8}
              textAnchor="end" fontFamily="var(--font-sans)">
              GOAL {fmt(goal)}
            </text>
          </g>
        )}
        <path d={area} fill={`url(#g-${color.replace(/[^a-z0-9]/gi, "")})`} />
        <path d={path} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
        {showMa && maPath && (
          <path d={maPath} fill="none" stroke={C.t3} strokeWidth={1.2}
            strokeDasharray="4 3" opacity={0.85} />
        )}
        {valid.map((p, i) => {
          const isActive = activeIdx == null ? i === valid.length - 1 : i === activeIdx;
          return (
            <circle key={i} cx={sx(p.x)} cy={sy(p.y)}
              r={isActive ? 4 : 2.5}
              fill={isActive ? color : C.ink}
              stroke={color}
              strokeWidth={1.5}
              opacity={isActive ? 1 : 0.55} />
          );
        })}
        {/* x labels: first / mid / last */}
        {[0, Math.floor(valid.length / 2), valid.length - 1].map((i, k) => (
          <text key={k} x={sx(valid[i].x)} y={H - 4}
            textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}
            fill={C.t5} fontSize={8} fontFamily="var(--font-sans)">
            {valid[i].label}
          </text>
        ))}
      </svg>
    </div>
  );
}

// Measurement input field
function MeasField({
  id, label, value, onChange, prev, unit = "in", invert = true, helper,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  prev: number | null;
  unit?: string;
  invert?: boolean;
  helper?: string;
}) {
  const cur = toNum(value);
  const delta = cur != null && prev != null ? cur - prev : null;
  return (
    <div style={{
      background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 10,
      padding: "10px 11px",
    }}>
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "baseline",
        marginBottom: 6,
      }}>
        <Label color={C.t4}>{label}</Label>
        <span style={{ fontSize: 9, color: C.t5 }}>
          prev {prev != null ? `${prev}${unit}` : "—"}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
        <input
          type="number"
          step="0.1"
          inputMode="decimal"
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={prev != null ? String(prev) : "0"}
          data-testid={`input-meas-${id}`}
          style={{
            flex: 1, background: "transparent", border: "none", outline: "none",
            color: C.t1, fontFamily: "var(--font-display)",
            fontSize: 22, fontWeight: 700, padding: 0, minWidth: 0,
          }}
        />
        <span style={{ color: C.t4, fontSize: 11 }}>{unit}</span>
      </div>
      {delta != null && (
        <div style={{
          marginTop: 4, fontSize: 10, fontWeight: 700,
          color: deltaColor(delta, invert),
        }} data-testid={`text-meas-delta-${id}`}>
          {fmtSign(delta)} {unit}
        </div>
      )}
      {helper && (
        <div style={{ marginTop: 6, fontSize: 9, color: C.t5, lineHeight: 1.4 }}>
          {helper}
        </div>
      )}
    </div>
  );
}

// Section card chrome
function Section({
  title, accent = C.volt, children, right,
}: {
  title: string;
  accent?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div style={{
      position: "relative",
      background: C.ink2, border: `1px solid ${tint(accent, 14)}`, borderRadius: 14,
      padding: "14px 14px 16px",
    }}>
      <div style={{
        position: "absolute", top: 0, left: 14, right: 14, height: 2,
        background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
        opacity: 0.55,
      }} />
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        marginBottom: 12,
      }}>
        <Label color={C.t3}>{title}</Label>
        {right}
      </div>
      {children}
    </div>
  );
}

// Main page
export default function BodyCompositionPage() {
  const { toast } = useToast();
  const { weightUnit } = useUnits();
  const wConv = (lb: number | null | undefined): number | null =>
    lb == null ? null : (weightUnit === "kg" ? lbToKg(lb) : lb);
  const [tab, setTab] = useState<TabKey>("overview");
  const [step, setStep] = useState<StepIdx>(0);
  const [submitted, setSubmitted] = useState<{ id: number; entry: any } | null>(null);
  const [showMa, setShowMa] = useState(false);
  const [activeCirc, setActiveCirc] = useState<typeof CIRC_METRICS[number]["id"]>("waist");
  const [photoCompareWeek, setPhotoCompareWeek] = useState<number | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<number | null>(null);

  // Form state — Check-in
  const [weight, setWeight] = useState("");
  const [waist, setWaist] = useState("");
  const [chest, setChest] = useState("");
  const [arms, setArms] = useState("");      // UI-only
  const [hips, setHips] = useState("");
  const [quads, setQuads] = useState("");    // UI-only
  const [calves, setCalves] = useState("");  // UI-only
  const [bodyFat, setBodyFat] = useState("");
  const [wellbeing, setWellbeing] = useState<Record<WellId, number | null>>({
    energy: null, sleep: null, stress: null,
  });
  const [notes, setNotes] = useState("");
  // Photos: data URLs only (device-local, never uploaded). Persisted in
  // localStorage keyed by body-composition entry id so the Photos tab can
  // surface real captures across sessions on the same device.
  const [photos, setPhotos] = useState<Record<"front" | "side" | "back", string | null>>({
    front: null, side: null, back: null,
  });
  const [photosByEntry, setPhotosByEntry] = useState<Record<number, Record<"front" | "side" | "back", string | null>>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem("volt:body-photos");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem("volt:body-photos", JSON.stringify(photosByEntry));
    } catch {
      // Quota / private mode — fail silently; photos remain in memory.
    }
  }, [photosByEntry]);

  // Data
  const { data: entries, isLoading } = useQuery<BodyComposition[]>({
    queryKey: ["/api/body-composition"],
  });
  const { data: profile } = useQuery<UserProfile | null>({
    queryKey: ["/api/profile"],
  });
  const { data: activeProgram } = useQuery<UserProgram | null>({
    queryKey: ["/api/active-program"],
  });
  const { data: programDetail } = useQuery<Program | undefined>({
    queryKey: ["/api/programs", activeProgram?.programId],
    enabled: activeProgram?.programId != null,
  });
  // Sorted oldest→newest for time-series math
  const series = useMemo(() => {
    if (!entries) return [];
    return [...entries].sort(
      (a, b) => new Date(a.recordedAt || 0).getTime() - new Date(b.recordedAt || 0).getTime()
    );
  }, [entries]);
  const latest = series[series.length - 1];
  const prev = series[series.length - 2];
  const start = series[0];
  const last6 = useMemo(() => series.slice(-6), [series]);

  const currentWeek = activeProgram?.currentWeek ?? null;
  const totalWeeks = programDetail?.totalWeeks ?? null;
  const phase = useMemo(() => derivePhase(currentWeek, totalWeeks), [currentWeek, totalWeeks]);

  // Check-in due: due if no entry in last 7 days OR no entries at all.
  const checkinDue = useMemo(() => {
    if (!latest) return true;
    const last = new Date(latest.recordedAt || 0);
    return Date.now() - last.getTime() > 7 * 86400000 - 60_000;
  }, [latest]);

  const nextCheckinDate = useMemo(() => {
    if (!latest?.recordedAt) return new Date();
    return addDays(new Date(latest.recordedAt), 7);
  }, [latest]);

  // KPI deltas (latest vs first ever — full-history view).
  const weightDelta = latest?.weight != null && start?.weight != null && start.id !== latest.id
    ? (latest.weight - start.weight) : null;
  const waistDelta = latest?.waistInches != null && start?.waistInches != null && start.id !== latest.id
    ? (latest.waistInches - start.waistInches) : null;
  const chestDelta = latest?.chestInches != null && start?.chestInches != null && start.id !== latest.id
    ? (latest.chestInches - start.chestInches) : null;
  const bfDelta = latest?.bodyFatPercent != null && start?.bodyFatPercent != null && start.id !== latest.id
    ? (latest.bodyFatPercent - start.bodyFatPercent) : null;
  // Arms / Quads / Calves are not yet in the schema — surfaced as "—" until
  // follow-up #387 adds the columns. We keep them in the UI so layout is
  // honest about what we'd show once data lands.
  const armsDelta: number | null = null;

  // 6-week snapshot deltas: latest minus the first entry inside the last-6 window.
  const window6First = last6[0];
  const window6Last  = last6[last6.length - 1];
  const sixDelta = (a?: number | null, b?: number | null) =>
    a != null && b != null && window6First?.id !== window6Last?.id ? b - a : null;
  const snap = {
    weight:  sixDelta(window6First?.weight,         window6Last?.weight),
    waist:   sixDelta(window6First?.waistInches,    window6Last?.waistInches),
    chest:   sixDelta(window6First?.chestInches,    window6Last?.chestInches),
    arms:    null as number | null,
    hips:    sixDelta(window6First?.hipInches,      window6Last?.hipInches),
    quads:   null as number | null,
    calves:  null as number | null,
    bodyFat: sixDelta(window6First?.bodyFatPercent, window6Last?.bodyFatPercent),
  };

  // Composition score: 0-100 derived from how the three actionable metrics
  // (waist trend, weight trend vs goal, BF trend) are progressing.
  const compositionScore = useMemo(() => {
    const parts: number[] = [];
    if (waistDelta != null) parts.push(Math.max(0, Math.min(100, 60 - waistDelta * 20)));
    if (bfDelta != null)    parts.push(Math.max(0, Math.min(100, 60 - bfDelta * 8)));
    if (weightDelta != null && profile?.targetWeightLb != null && profile?.startingWeightLb != null) {
      const total = profile.targetWeightLb - profile.startingWeightLb;
      const moved = (latest?.weight ?? profile.startingWeightLb) - profile.startingWeightLb;
      const towardGoal = total === 0 ? 100 : Math.max(0, Math.min(100, (moved / total) * 100));
      parts.push(towardGoal);
    } else if (weightDelta != null) {
      parts.push(50);
    }
    if (parts.length === 0) return null;
    return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
  }, [waistDelta, bfDelta, weightDelta, profile, latest]);

  const scoreLabel =
    compositionScore == null ? "Just Starting"
    : compositionScore >= 75 ? "Excellent"
    : compositionScore >= 50 ? "On Track"
    : "Needs Attention";
  const scoreColor =
    compositionScore == null ? C.t4
    : compositionScore >= 75 ? C.emerald
    : compositionScore >= 50 ? C.volt
    : C.amber;

  // Active goals. Progress = how far the athlete has moved from their
  // starting value toward the goal value, clamped to 0–100%.
  const goals = useMemo(() => {
    const out: Array<{
      id: string; label: string;
      current: number | null; start: number | null; goal: number;
      unit: string; invert: boolean;
    }> = [];
    if (profile?.targetWeightLb != null) {
      const start = profile.startingWeightLb
        ?? series.find(e => e.weight != null)?.weight
        ?? null;
      out.push({
        id: "weight",
        label: "Body Weight",
        current: wConv(latest?.weight ?? start),
        start: wConv(start),
        goal: wConv(profile.targetWeightLb)!,
        unit: weightUnit,
        invert: (start ?? profile.targetWeightLb) > profile.targetWeightLb,
      });
    }
    if (profile?.targetBodyFatPercent != null && latest?.bodyFatPercent != null) {
      const start = profile.startingBodyFatPercent
        ?? series.find(e => e.bodyFatPercent != null)?.bodyFatPercent
        ?? latest.bodyFatPercent
        ?? null;
      out.push({
        id: "bodyFat",
        label: "Body Fat %",
        current: latest.bodyFatPercent,
        start,
        goal: profile.targetBodyFatPercent,
        unit: "%",
        invert: true,
      });
    }
    return out;
  }, [profile, latest, series]);

  // Wellbeing series — only `energy` lives on the body-composition row, so
  // Sleep/Stress remain transient (per-session input) and render an explicit
  // empty state rather than substituting a different metric.
  const wellbeingSeries = useMemo(() => {
    return WELLBEING_LABELS.map(w => {
      if (w.id !== "energy") return { ...w, points: [] as number[], latest: null as number | null };
      const points = last6.map(e => e.energy ?? 0).filter(v => v > 0);
      return { ...w, points, latest: points[points.length - 1] ?? null };
    });
  }, [last6]);

  // Mutation — body composition only. Sleep/Stress are kept in client state
  // and not persisted (no schema column) per the spec.
  const submitMut = useMutation({
    mutationFn: async () => {
      const payload: Partial<InsertBodyComposition> = {
        weight: typedWeightLb(weight, weightUnit),
        waistInches: toNum(waist),
        chestInches: toNum(chest),
        hipInches: toNum(hips),
        bodyFatPercent: toNum(bodyFat),
        energy: wellbeing.energy,
        notes: notes || null,
      };
      const res = await apiRequest("POST", "/api/body-composition", payload);
      return res.json() as Promise<BodyComposition>;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["/api/body-composition"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      // Persist any captured photos under the new entry id so the Photos
      // tab can render real images for this week's slot.
      if (photos.front || photos.side || photos.back) {
        setPhotosByEntry(prev => ({ ...prev, [created.id]: { ...photos } }));
      }
      setSubmitted({ id: created.id, entry: created });
      toast({ title: "Check-in saved", description: `Week ${currentWeek ?? ""} logged.` });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const resetCheckin = () => {
    setWeight(""); setWaist(""); setChest(""); setArms("");
    setHips(""); setQuads(""); setCalves(""); setBodyFat("");
    setWellbeing({ energy: null, sleep: null, stress: null });
    setNotes("");
    setPhotos({ front: null, side: null, back: null });
    setStep(0);
    setSubmitted(null);
  };

  const handleCapturePhoto = useCallback((slot: "front" | "side" | "back") =>
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => setPhotos(p => ({ ...p, [slot]: reader.result as string }));
      reader.readAsDataURL(file);
    }, []);

  if (isLoading) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: C.t4 }}>Loading…</div>
    );
  }

  return (
    <div style={{ background: C.ink, minHeight: "100vh", color: C.t1 }} className="max-w-lg mx-auto pb-8">
      {/* HERO */}
      <div style={{ position: "relative", overflow: "hidden" }}>
        <div style={{
          position: "absolute", inset: 0,
          background: `
            radial-gradient(ellipse at 15% 0%, ${tint(C.volt, 12)}, transparent 55%),
            radial-gradient(ellipse at 88% 70%, ${tint(C.sapphire, 10)}, transparent 50%),
            linear-gradient(170deg, ${C.ink}, ${C.void})`,
        }} />
        <div style={{
          position: "absolute", inset: 0, opacity: 0.06,
          backgroundImage: `linear-gradient(${C.t1} 1px, transparent 1px),
                           linear-gradient(90deg, ${C.t1} 1px, transparent 1px)`,
          backgroundSize: "32px 32px",
        }} />
        <div style={{
          position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
          background: `linear-gradient(180deg, transparent, ${C.volt}, transparent)`,
        }} />
        <div style={{ position: "relative", padding: "20px 20px 22px" }}>
          <div style={{
            fontSize: 10, color: C.t4, letterSpacing: 1.8, fontWeight: 700,
            textTransform: "uppercase", marginBottom: 8,
          }} data-testid="text-hero-microlabel">
            {currentWeek != null && totalWeeks != null
              ? `Week ${currentWeek} of ${totalWeeks} · ${phase}`
              : `${phase}`}
          </div>
          <div data-testid="text-display-title-line1" style={{ fontFamily: "var(--font-sans)", fontSize: 26, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.15, color: "var(--t1)" }}>Body Composition</div>

          {checkinDue && (
            <button
              onClick={() => { setTab("checkin"); setStep(0); }}
              data-testid="button-hero-checkin-due"
              style={{
                marginTop: 14,
                background: tint(C.volt, 18), border: `1px solid ${tint(C.volt, 35)}`,
                borderRadius: 20, padding: "6px 12px",
                color: C.volt, fontSize: 10, fontWeight: 700, letterSpacing: 1.4,
                textTransform: "uppercase", cursor: "pointer",
                display: "inline-flex", alignItems: "center", gap: 6,
              }}
            >
              <span style={{
                width: 6, height: 6, borderRadius: "50%", background: C.volt,
                boxShadow: `0 0 8px ${C.volt}`,
              }} />
              Wk {currentWeek ?? "—"} · Check-in · DUE TODAY
            </button>
          )}

          {/* KPI strip */}
          <div style={{
            marginTop: 14, display: "flex",
            background: tint(C.void, 60), backdropFilter: "blur(8px)",
            border: `1px solid ${C.seam}`, borderRadius: 14, overflow: "hidden",
          }} data-testid="strip-kpi">
            {[
              {
                val: latest?.weight != null ? `${fmt(wConv(latest.weight))}` : "—",
                sub: "Weight", unit: weightUnit, color: C.t1,
              },
              {
                val: weightDelta != null ? fmtSign(wConv(weightDelta)) : "—",
                sub: "Δ Weight", unit: weightUnit,
                color: weightDelta == null ? C.t4
                  : deltaColor(weightDelta, profile?.targetWeightLb != null
                      && profile.startingWeightLb != null
                      && profile.startingWeightLb > profile.targetWeightLb),
              },
              {
                val: waistDelta != null ? fmtSign(waistDelta) : "—",
                sub: "Δ Waist", unit: "in",
                color: waistDelta == null ? C.t4 : deltaColor(waistDelta, true),
              },
              {
                val: armsDelta != null ? fmtSign(armsDelta) : "—",
                sub: "Δ Arms", unit: "in",
                color: armsDelta == null ? C.t4 : deltaColor(armsDelta, false),
              },
            ].map((s, i, arr) => (
              <div key={i} style={{
                flex: 1, padding: "11px 4px", textAlign: "center",
                borderRight: i < arr.length - 1 ? `1px solid ${C.seam}` : "none",
              }} data-testid={`kpi-${s.sub.toLowerCase().replace(/[^a-z]/g, "-")}`}>
                <div style={{
                  fontFamily: "var(--font-display)", fontSize: 19, color: s.color, lineHeight: 1,
                }}>{s.val}<span style={{ fontSize: 9, color: C.t4, marginLeft: 2 }}>{s.unit}</span></div>
                <div style={{
                  fontSize: 8, fontWeight: 700, color: C.t4,
                  textTransform: "uppercase", letterSpacing: 0.6, marginTop: 3,
                }}>{s.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* STICKY TAB BAR */}
      <div style={{
        position: "sticky", top: 0, zIndex: 30,
        background: tint(C.ink, 90), backdropFilter: "blur(20px)",
        borderBottom: `1px solid ${C.seam}`,
        padding: "10px 14px",
      }}>
        <div style={{ display: "flex", gap: 6, overflowX: "auto" }} data-testid="tabbar-body">
          {TABS.map(t => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                data-testid={`tab-${t.key}`}
                style={{
                  flex: 1, minWidth: 70, padding: "8px 10px", borderRadius: 20,
                  background: active ? C.volt : "transparent",
                  border: active ? "none" : `1px solid ${C.seam}`,
                  color: active ? C.ink : C.t3,
                  fontSize: 10, fontWeight: 700, letterSpacing: 1.2,
                  textTransform: "uppercase", cursor: "pointer",
                  fontFamily: "var(--font-sans)",
                }}
              >{t.label}</button>
            );
          })}
        </div>
        {tab === "trends" && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button
              onClick={() => setShowMa(v => !v)}
              data-testid="button-toggle-ma"
              style={{
                background: showMa ? tint(C.volt, 14) : "transparent",
                border: `1px solid ${showMa ? tint(C.volt, 30) : C.seam}`,
                color: showMa ? C.volt : C.t3,
                padding: "4px 10px", borderRadius: 14,
                fontSize: 9, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase",
                cursor: "pointer",
              }}
            >{showMa ? "MA On" : "Show MA"}</button>
          </div>
        )}
      </div>

      <div style={{ padding: "16px 14px", display: "flex", flexDirection: "column", gap: 14 }}>
        {tab === "overview" && (
          <OverviewTab
            score={compositionScore}
            scoreLabel={scoreLabel}
            scoreColor={scoreColor}
            waistDelta={waistDelta}
            chestDelta={chestDelta}
            weightDelta={weightDelta}
            bfDelta={bfDelta}
            snap={snap}
            goals={goals}
            wellbeingSeries={wellbeingSeries}
            currentWeek={currentWeek}
            checkinDue={checkinDue}
            onCheckinClick={() => { setTab("checkin"); setStep(0); }}
            weightUnit={weightUnit}
            wConv={wConv}
          />
        )}

        {tab === "checkin" && (
          submitted ? (
            <CheckinSubmitted
              currentWeek={currentWeek}
              nextDate={addDays(
                submitted.entry.recordedAt
                  ? new Date(submitted.entry.recordedAt)
                  : new Date(),
                7,
              )}
              entry={submitted.entry}
              series={series}
              onTrends={() => { setTab("trends"); setSubmitted(null); resetCheckin(); }}
              onOverview={() => { setTab("overview"); setSubmitted(null); resetCheckin(); }}
              weightUnit={weightUnit}
              wConv={wConv}
            />
          ) : (
            <CheckinFlow
              step={step} setStep={setStep}
              week={currentWeek}
              prev={prev}
              series={series}
              targetWeight={profile?.targetWeightLb ?? null}
              weightUnit={weightUnit}
              wConv={wConv}
              weight={weight} setWeight={setWeight}
              waist={waist} setWaist={setWaist}
              chest={chest} setChest={setChest}
              arms={arms} setArms={setArms}
              hips={hips} setHips={setHips}
              quads={quads} setQuads={setQuads}
              calves={calves} setCalves={setCalves}
              bodyFat={bodyFat} setBodyFat={setBodyFat}
              wellbeing={wellbeing} setWellbeing={setWellbeing}
              notes={notes} setNotes={setNotes}
              photos={photos} onPhotoChange={handleCapturePhoto}
              setPhotos={setPhotos}
              onSubmit={() => submitMut.mutate()}
              submitting={submitMut.isPending}
              canSubmit={toNum(weight) != null}
            />
          )
        )}

        {tab === "trends" && (
          <TrendsTab
            series={series}
            targetWeight={profile?.targetWeightLb ?? null}
            targetBf={profile?.targetBodyFatPercent ?? null}
            showMa={showMa}
            activeCirc={activeCirc}
            setActiveCirc={setActiveCirc}
            wellbeingSeries={wellbeingSeries}
            weightUnit={weightUnit}
            wConv={wConv}
          />
        )}

        {tab === "photos" && (
          <PhotosTab
            series={series}
            currentWeek={currentWeek}
            compareWeek={photoCompareWeek}
            setCompareWeek={setPhotoCompareWeek}
            photosByEntry={photosByEntry}
            onAddPhotos={() => { setTab("checkin"); setStep(3); }}
            weightUnit={weightUnit}
            wConv={wConv}
          />
        )}

        {tab === "log" && (
          <LogTab
            series={series}
            totalWeeks={totalWeeks}
            checkinDue={checkinDue}
            expandedId={expandedLogId}
            setExpandedId={setExpandedLogId}
            weightUnit={weightUnit}
            wConv={wConv}
          />
        )}
      </div>
    </div>
  );
}

// OVERVIEW TAB
function OverviewTab({
  score, scoreLabel, scoreColor, waistDelta, chestDelta, weightDelta, bfDelta,
  snap, goals, wellbeingSeries, currentWeek, checkinDue, onCheckinClick, weightUnit, wConv,
}: {
  score: number | null;
  scoreLabel: string;
  scoreColor: string;
  waistDelta: number | null;
  chestDelta: number | null;
  weightDelta: number | null;
  bfDelta: number | null;
  snap: { weight: number | null; waist: number | null; chest: number | null;
          arms: number | null; hips: number | null; quads: number | null;
          calves: number | null; bodyFat: number | null };
  goals: Array<{ id: string; label: string; current: number | null; start: number | null; goal: number; unit: string; invert: boolean }>;
  wellbeingSeries: Array<{ id: WellId; label: string; invert: boolean; points: number[]; latest: number | null }>;
  currentWeek: number | null;
  checkinDue: boolean;
  onCheckinClick: () => void;
  weightUnit: string;
  wConv: (lb: number | null | undefined) => number | null;
}) {
  const snapshot = [
    { label: "Weight",   val: wConv(snap.weight),  unit: weightUnit, invert: false },
    { label: "Waist",    val: snap.waist,   unit: "in", invert: true  },
    { label: "Arms",     val: snap.arms,    unit: "in", invert: false },
    { label: "Body Fat", val: snap.bodyFat, unit: "%",  invert: true  },
  ];

  return (
    <>
      {/* Composition Score */}
      <Section title="Composition Score" accent={scoreColor}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Arc pct={score == null ? 0 : score / 100} size={92} stroke={7} color={scoreColor} glow={score != null}>
            <div style={{ textAlign: "center" }} data-testid="text-composition-score">
              <Num size={28} color={scoreColor}>{score ?? "—"}</Num>
              <div style={{ fontSize: 8, color: C.t4 }}>/ 100</div>
            </div>
          </Arc>
          <div style={{ flex: 1 }}>
            <div style={{
              fontFamily: "var(--font-sans)",
              fontSize: 20, fontWeight: 500, color: scoreColor, letterSpacing: "-0.01em", lineHeight: 1.1,
            }} data-testid="text-score-label">{scoreLabel}</div>
            <div style={{ fontSize: 11, color: C.t3, marginTop: 4, lineHeight: 1.4 }}>
              {score == null
                ? "Log a few check-ins to unlock your composition score."
                : score >= 75 ? "Your trajectory looks dialed-in. Keep stacking weeks."
                : score >= 50 ? "Steady progress. Stay consistent with the plan."
                : "Numbers drifted off-plan. Tighten check-in adherence."}
            </div>
          </div>
        </div>
        <Rule color={C.seam} my={12} />
        <div style={{ display: "flex", gap: 8 }}>
          {[
            { id: "waist",  label: "Waist",  delta: waistDelta,                  unit: "in", invert: true  },
            { id: "arms",   label: "Arms",   delta: null as number | null,       unit: "in", invert: false },
            { id: "weight", label: "Weight", delta: wConv(weightDelta),          unit: weightUnit, invert: false },
          ].map(c => (
            <div key={c.id} style={{
              flex: 1,
              background: c.delta == null ? C.ink3 : tint(deltaColor(c.delta, c.invert), 9),
              border: `1px solid ${c.delta == null ? C.seam : tint(deltaColor(c.delta, c.invert), 22)}`,
              borderRadius: 9, padding: "8px 6px", textAlign: "center",
            }} data-testid={`chip-mini-delta-${c.id}`}>
              <div style={{ fontSize: 8, color: C.t4, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>{c.label}</div>
              <div style={{
                marginTop: 3, fontFamily: "var(--font-display)", fontSize: 16,
                color: c.delta == null ? C.t4 : deltaColor(c.delta, c.invert),
              }}>{c.delta != null ? `${fmtSign(c.delta)} ${c.unit}` : "—"}</div>
            </div>
          ))}
        </div>
      </Section>

      {/* Goal Progress */}
      <Section title="Goal Progress" accent={C.volt}>
        {goals.length === 0 ? (
          <div style={{ fontSize: 11, color: C.t4, lineHeight: 1.5 }}>
            Set a body-weight or body-fat goal in your profile to start tracking progress here.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {goals.map(g => {
              // Progress = (distance moved from start) / (total distance to goal).
              const totalDistance = g.start != null ? Math.abs(g.goal - g.start) : 0;
              const moved = g.current != null && g.start != null
                ? Math.abs(g.current - g.start)
                : 0;
              const pct = totalDistance === 0
                ? (g.current != null && g.current === g.goal ? 1 : 0)
                : Math.max(0, Math.min(1, moved / totalDistance));
              // Goal reached when current is on the goal-side of start.
              // No measurements yet → no verdict (it used to say "On Track").
              const onTrack: boolean | null = g.current != null && g.start != null
                ? (g.invert ? g.current <= g.start : g.current >= g.start)
                : null;
              return (
                <div key={g.id} data-testid={`goal-row-${g.id}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                    <div style={{ fontSize: 11, color: C.t2, fontWeight: 600 }}>{g.label}</div>
                    <span style={{
                      fontSize: 8, fontWeight: 700, padding: "2px 7px", borderRadius: 20,
                      textTransform: "uppercase", letterSpacing: 0.8,
                      color: onTrack == null ? C.t3 : onTrack ? C.emerald : C.amber,
                      background: tint(onTrack == null ? C.t3 : onTrack ? C.emerald : C.amber, 12),
                    }}>{onTrack == null ? "No data yet" : onTrack ? "On Track" : "Behind"}</span>
                  </div>
                  <div style={{
                    display: "flex", justifyContent: "space-between",
                    fontFamily: "var(--font-display)", fontSize: 14, color: C.t3, marginBottom: 6,
                  }}>
                    <span>{fmt(g.current)} {g.unit}</span>
                    <span>→</span>
                    <span style={{ color: C.volt }}>{fmt(g.goal)} {g.unit}</span>
                  </div>
                  <ThinBar pct={pct} color={onTrack ? C.emerald : C.amber} h={4} radius={2} />
                  <div style={{ fontSize: 9, color: C.t4, marginTop: 4, textAlign: "right" }}>
                    {Math.round(pct * 100)}% to goal
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>

      {/* 6-Week Snapshot — last six entries' net change */}
      <Section title="6-Week Snapshot" accent={C.sapphire}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {snapshot.map(s => (
            <div key={s.label} style={{
              background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 10,
              padding: "10px 11px",
            }} data-testid={`tile-snapshot-${s.label.toLowerCase().replace(/\s/g, "-")}`}>
              <Label color={C.t4}>{s.label}</Label>
              <div style={{
                marginTop: 6, fontFamily: "var(--font-display)", fontSize: 22,
                color: s.val == null ? C.t4 : deltaColor(s.val, s.invert),
              }}>{s.val != null ? fmtSign(s.val) : "—"}<span style={{ fontSize: 11, color: C.t4, marginLeft: 4 }}>{s.unit}</span></div>
              <div style={{ fontSize: 9, color: C.t5, marginTop: 2 }}>last 6 weeks</div>
            </div>
          ))}
        </div>
      </Section>

      {/* Wellbeing Trend */}
      <Section title="Wellbeing Trend" accent={C.orchid}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {wellbeingSeries.map(w => {
            const max = w.points.length ? Math.max(...w.points, 5) : 5;
            const last = w.points[w.points.length - 1];
            const delta = w.points.length >= 2 ? last - w.points[w.points.length - 2] : null;
            return (
              <div key={w.id} style={{ display: "flex", alignItems: "center", gap: 10 }}
                data-testid={`row-wellbeing-${w.id}`}>
                <div style={{ width: 60, fontSize: 11, color: C.t2, fontWeight: 600 }}>{w.label}</div>
                <div style={{ flex: 1, display: "flex", gap: 3, alignItems: "flex-end", height: 26 }}>
                  {w.points.length === 0
                    ? <span style={{ fontSize: 9, color: C.t5 }}>No data yet</span>
                    : Array.from({ length: 6 }).map((_, i) => {
                        const v = w.points[i];
                        const h = v != null ? Math.max(4, (v / max) * 24) : 4;
                        return (
                          <div key={i} style={{
                            flex: 1, height: h, background: v != null ? C.orchid : C.seam,
                            opacity: v != null ? 0.3 + (i / 5) * 0.7 : 0.4,
                            borderRadius: 1.5,
                          }} />
                        );
                      })}
                </div>
                <div style={{
                  display: "flex", alignItems: "center", gap: 4, minWidth: 56, justifyContent: "flex-end",
                }}>
                  <span style={{ fontFamily: "var(--font-display)", fontSize: 16, color: C.t1 }}>
                    {last != null ? `${last}/5` : "—"}
                  </span>
                  {delta != null && (
                    <Ic n={delta > 0 ? "arrow" : "arrow"}
                      sz={10} col={delta > 0 ? C.emerald : delta < 0 ? C.crimson : C.t4}
                      sx={{ transform: delta > 0 ? "rotate(-45deg)" : delta < 0 ? "rotate(45deg)" : "rotate(0)" }} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {/* CTA */}
      {checkinDue && (
        <button
          onClick={onCheckinClick}
          data-testid="button-overview-checkin-cta"
          style={{
            background: `linear-gradient(135deg, ${C.volt}, ${tint(C.volt, 70)})`,
            border: "none", borderRadius: 14, padding: "16px 18px",
            color: C.ink, cursor: "pointer", textAlign: "left",
            display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10,
            boxShadow: `0 6px 20px ${tint(C.volt, 25)}`,
          }}
        >
          <div>
            <div style={{
              fontFamily: "var(--font-display)", fontSize: 22,
              letterSpacing: 1, lineHeight: 1,
            }}>WEEK {currentWeek ?? "—"} CHECK-IN</div>
            <div style={{ fontSize: 11, fontWeight: 700, marginTop: 4 }}>Due Today · 4 quick steps</div>
          </div>
          <Ic n="arrow" sz={20} col={C.ink} />
        </button>
      )}
    </>
  );
}

// CHECK-IN FLOW
function CheckinFlow(props: {
  step: StepIdx; setStep: (s: StepIdx) => void;
  week: number | null;
  prev: BodyComposition | undefined;
  series: BodyComposition[];
  targetWeight: number | null;
  weightUnit: string;
  wConv: (lb: number | null | undefined) => number | null;
  weight: string; setWeight: (s: string) => void;
  waist: string; setWaist: (s: string) => void;
  chest: string; setChest: (s: string) => void;
  arms: string;  setArms: (s: string) => void;
  hips: string;  setHips: (s: string) => void;
  quads: string; setQuads: (s: string) => void;
  calves: string; setCalves: (s: string) => void;
  bodyFat: string; setBodyFat: (s: string) => void;
  wellbeing: Record<WellId, number | null>;
  setWellbeing: (w: Record<WellId, number | null>) => void;
  notes: string; setNotes: (s: string) => void;
  photos: Record<"front" | "side" | "back", string | null>;
  onPhotoChange: (slot: "front" | "side" | "back") => (e: React.ChangeEvent<HTMLInputElement>) => void;
  setPhotos: (p: Record<"front" | "side" | "back", string | null>) => void;
  onSubmit: () => void;
  submitting: boolean;
  canSubmit: boolean;
}) {
  const {
    step, setStep, week, prev, series, targetWeight, weightUnit, wConv,
    weight, setWeight, waist, setWaist, chest, setChest, arms, setArms,
    hips, setHips, quads, setQuads, calves, setCalves,
    wellbeing, setWellbeing, notes, setNotes, photos, onPhotoChange,
    onSubmit, submitting, canSubmit,
  } = props;

  const w = typedWeightLb(weight, weightUnit);
  const wDelta = w != null && prev?.weight != null ? w - prev.weight : null;
  const sixAgo = series.length >= 6 ? series[series.length - 6] : series[0];
  const sixDelta = w != null && sixAgo?.weight != null && sixAgo.id !== prev?.id
    ? w - sixAgo.weight : null;

  return (
    <>
      {/* Step progress */}
      <div style={{ display: "flex", gap: 4 }} data-testid="stepbar-checkin">
        {STEPS.map((s, i) => (
          <button
            key={s} onClick={() => setStep(i as StepIdx)}
            data-testid={`step-${i}`}
            style={{
              flex: 1, padding: "8px 4px", borderRadius: 8,
              background: i === step ? tint(C.volt, 14) : C.ink2,
              border: `1px solid ${i === step ? tint(C.volt, 30) : C.seam}`,
              color: i <= step ? C.t1 : C.t4,
              fontSize: 9, fontWeight: 700, letterSpacing: 0.8,
              textTransform: "uppercase", cursor: "pointer",
            }}>
            <div style={{ fontFamily: "var(--font-display)", fontSize: 13 }}>0{i + 1}</div>
            <div>{s}</div>
          </button>
        ))}
      </div>

      {step === 0 && (
        <Section title="Weigh-In" accent={C.volt}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 12 }}>
            <input
              type="number" step="0.1" inputMode="decimal"
              value={weight} onChange={e => setWeight(e.target.value)}
              placeholder="000.0" data-testid="input-weight"
              style={{
                flex: 1, background: "transparent", border: "none", outline: "none",
                fontFamily: "var(--font-display)", fontSize: 56, fontWeight: 700,
                color: C.volt, letterSpacing: -1, padding: 0, minWidth: 0,
              }}
            />
            <span style={{ color: C.t4, fontSize: 14 }}>{weightUnit}</span>
            {wDelta != null && (
              <span style={{
                padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700,
                background: tint(deltaColor(wDelta, false), 12),
                color: deltaColor(wDelta, false),
              }} data-testid="text-weight-vslast">
                {fmtSign(wConv(wDelta))} vs last
              </span>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
            <div style={{
              background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 10, padding: "10px 11px",
            }}>
              <Label color={C.t4}>Last week</Label>
              <div style={{ marginTop: 6, fontFamily: "var(--font-display)", fontSize: 20, color: C.t2 }}>
                {prev?.weight != null ? `${fmt(wConv(prev.weight))} ${weightUnit}` : "—"}
              </div>
            </div>
            <div style={{
              background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 10, padding: "10px 11px",
            }}>
              <Label color={C.t4}>6-Week Change</Label>
              <div style={{
                marginTop: 6, fontFamily: "var(--font-display)", fontSize: 20,
                color: sixDelta == null ? C.t4 : deltaColor(sixDelta, false),
              }}>{sixDelta != null ? `${fmtSign(wConv(sixDelta))} ${weightUnit}` : "—"}</div>
            </div>
          </div>
          <TrendChart
            points={series.slice(-5).map(e => ({
              x: new Date(e.recordedAt || 0).getTime(),
              y: wConv(e.weight),
              label: fmtDate(e.recordedAt),
            }))}
            color={C.volt} unit={weightUnit} goal={wConv(targetWeight)}
          />
        </Section>
      )}

      {step === 1 && (
        <Section title="Measurements" accent={C.sapphire}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
            <MeasField id="waist" label="Waist" value={waist} onChange={setWaist}
              prev={prev?.waistInches ?? null} invert />
            <MeasField id="chest" label="Chest" value={chest} onChange={setChest}
              prev={prev?.chestInches ?? null} invert={false} />
            <MeasField id="arms" label="Arms" value={arms} onChange={setArms}
              prev={null} invert={false} />
            <MeasField id="hips" label="Hips" value={hips} onChange={setHips}
              prev={prev?.hipInches ?? null} invert />
            <MeasField id="quads" label="Quads" value={quads} onChange={setQuads}
              prev={null} invert={false} />
            <MeasField id="calves" label="Calves" value={calves} onChange={setCalves}
              prev={null} invert={false} />
          </div>
          <div style={{
            background: tint(C.sapphire, 6), border: `1px solid ${tint(C.sapphire, 18)}`,
            borderRadius: 10, padding: "10px 12px",
          }}>
            <div style={{
              fontSize: 9, fontWeight: 700, letterSpacing: 1.2, color: C.sapphire,
              textTransform: "uppercase", marginBottom: 4,
            }}>Measurement Protocol</div>
            <div style={{ fontSize: 10, color: C.t3, lineHeight: 1.5 }}>
              First-thing morning, post-bathroom, fasted. Tape parallel to floor with no compression.
              Waist at narrowest point above navel; chest across nipple line; hips at widest.
            </div>
          </div>
        </Section>
      )}

      {step === 2 && (
        <Section title="Wellbeing" accent={C.orchid}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 12 }}>
            {WELLBEING_LABELS.map(w => {
              const cur = wellbeing[w.id];
              return (
                <div key={w.id} data-testid={`wellbeing-${w.id}`}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                    <Label color={C.t3}>{w.label}</Label>
                    <span style={{ fontSize: 9, color: C.t5 }}>
                      {cur != null ? `${cur}/5` : "—"}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {[1, 2, 3, 4, 5].map(v => {
                      const ratio = (v - 1) / 4; // 0..1
                      const segColor = w.invert
                        ? (v <= 2 ? C.emerald : v === 3 ? C.amber : C.crimson)
                        : (v <= 2 ? C.crimson : v === 3 ? C.amber : C.emerald);
                      const active = cur === v;
                      return (
                        <button
                          key={v}
                          onClick={() => setWellbeing({ ...wellbeing, [w.id]: cur === v ? null : v })}
                          data-testid={`button-wellbeing-${w.id}-${v}`}
                          style={{
                            flex: 1, aspectRatio: "1",
                            background: active ? tint(segColor, 22) : C.ink3,
                            border: `1px solid ${active ? segColor : C.seam}`,
                            borderRadius: 10, fontSize: 15, fontWeight: 700,
                            color: active ? segColor : C.t3, cursor: "pointer",
                          }}>{v}</button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{
            background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 10, padding: "10px 12px",
            marginBottom: 12, fontSize: 10, color: C.t4,
          }}>
            Last week: Energy {prev?.energy ?? "—"}/5 · Sleep — · Stress —
          </div>
          <textarea
            value={notes} onChange={e => setNotes(e.target.value)}
            placeholder="Anything notable this week — sleep, life stress, training feel?"
            data-testid="input-checkin-notes"
            style={{
              width: "100%", minHeight: 70, background: C.ink3,
              border: `1px solid ${C.seam}`, borderRadius: 10,
              padding: "8px 10px", color: C.t1, fontSize: 11, resize: "vertical",
              outline: "none", fontFamily: "var(--font-sans)",
            }}
          />
        </Section>
      )}

      {step === 3 && (
        <Section title="Photos" accent={C.amber}>
          <div style={{
            display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12,
            padding: "10px", border: `1px solid ${C.seam}`, borderRadius: 10,
            background: C.ink3,
          }} data-testid="teaser-photo-compare">
            <div style={{ textAlign: "center" }}>
              <div style={{
                fontSize: 9, fontWeight: 700, color: C.t4, letterSpacing: 1,
                textTransform: "uppercase", marginBottom: 6,
              }}>Last week</div>
              <div style={{
                aspectRatio: "3/4", background: C.ink, borderRadius: 8,
                border: `1px dashed ${C.seam}`,
                display: "flex", alignItems: "center", justifyContent: "center",
                color: C.t5, fontSize: 9, letterSpacing: 1, textTransform: "uppercase",
              }}>Previous</div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{
                fontSize: 9, fontWeight: 700, color: C.amber, letterSpacing: 1,
                textTransform: "uppercase", marginBottom: 6,
              }}>This week</div>
              <div style={{
                aspectRatio: "3/4", background: C.ink, borderRadius: 8,
                border: `1px solid ${tint(C.amber, 32)}`, overflow: "hidden",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: C.t5, fontSize: 9, letterSpacing: 1, textTransform: "uppercase",
              }}>
                {photos.front
                  ? <img src={photos.front} alt="this week front"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : "Capture below"}
              </div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 12 }}>
            {(["front", "side", "back"] as const).map(slot => (
              <label
                key={slot}
                data-testid={`photo-tile-${slot}`}
                style={{
                  aspectRatio: "3/4", background: C.ink3,
                  border: `1px dashed ${C.seam}`, borderRadius: 10,
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", overflow: "hidden", position: "relative",
                }}>
                {photos[slot] ? (
                  <img src={photos[slot]!} alt={slot} style={{
                    width: "100%", height: "100%", objectFit: "cover",
                  }} />
                ) : (
                  <>
                    <Ic n="plus" sz={18} col={C.t4} />
                    <span style={{
                      fontSize: 9, color: C.t4, fontWeight: 700,
                      textTransform: "uppercase", letterSpacing: 1, marginTop: 4,
                    }}>{slot}</span>
                  </>
                )}
                <input
                  type="file" accept="image/*" capture="environment"
                  onChange={onPhotoChange(slot)}
                  data-testid={`input-photo-${slot}`}
                  style={{ display: "none" }}
                />
              </label>
            ))}
          </div>
          <div style={{
            background: tint(C.amber, 6), border: `1px solid ${tint(C.amber, 18)}`,
            borderRadius: 10, padding: "10px 12px", marginBottom: 12, fontSize: 10, color: C.t3,
          }}>
            Photos stay on your device unless you explicitly share them. Nothing is uploaded to our servers.
          </div>
          <button
            onClick={onSubmit}
            disabled={!canSubmit || submitting}
            data-testid="button-submit-checkin"
            style={{
              width: "100%", padding: "14px 16px", borderRadius: 12, border: "none",
              background: canSubmit ? C.volt : C.ink4,
              color: canSubmit ? C.ink : C.t4,
              fontFamily: "var(--font-display)", fontSize: 22,
              letterSpacing: 1.5, cursor: canSubmit ? "pointer" : "not-allowed",
              boxShadow: canSubmit ? `0 6px 20px ${tint(C.volt, 25)}` : "none",
            }}>{submitting ? "SAVING…" : "SUBMIT CHECK-IN"}</button>
          <button
            onClick={() => { /* Photos are device-only anyway, so this just submits without setting them */ onSubmit(); }}
            disabled={!canSubmit || submitting}
            data-testid="button-submit-no-photos"
            style={{
              width: "100%", marginTop: 8, padding: "8px",
              background: "transparent", border: "none",
              color: C.t4, fontSize: 10, fontWeight: 700,
              letterSpacing: 1.2, textTransform: "uppercase", cursor: "pointer",
            }}>Submit without photos</button>
        </Section>
      )}

      {step < 3 && (
        <div style={{ display: "flex", gap: 8 }}>
          {step > 0 && (
            <button
              onClick={() => setStep((step - 1) as StepIdx)}
              data-testid="button-step-back"
              style={{
                flex: 1, padding: "12px", borderRadius: 12,
                background: C.ink3, border: `1px solid ${C.seam}`,
                color: C.t2, fontSize: 11, fontWeight: 700, letterSpacing: 1,
                textTransform: "uppercase", cursor: "pointer",
              }}>Back</button>
          )}
          <button
            onClick={() => setStep((step + 1) as StepIdx)}
            data-testid="button-step-next"
            style={{
              flex: 2, padding: "12px", borderRadius: 12, border: "none",
              background: C.volt, color: C.ink,
              fontFamily: "var(--font-display)", fontSize: 18,
              letterSpacing: 1.5, cursor: "pointer",
            }}>Next →</button>
        </div>
      )}
    </>
  );
}

// CHECK-IN SUBMITTED
function CheckinSubmitted({
  currentWeek, nextDate, entry, series, onTrends, onOverview, weightUnit, wConv,
}: {
  currentWeek: number | null;
  nextDate: Date;
  entry: BodyComposition;
  series: BodyComposition[];
  onTrends: () => void;
  onOverview: () => void;
  weightUnit: string;
  wConv: (lb: number | null | undefined) => number | null;
}) {
  // Aithos AI summary lines computed from this entry vs the previous 4-5 weeks.
  const recent = series.slice(-6, -1); // exclude the just-saved one
  const insights = useMemo(() => {
    const weights = recent.map(e => e.weight).filter(v => v != null) as number[];
    const waists  = recent.map(e => e.waistInches).filter(v => v != null) as number[];
    const trend = (() => {
      if (entry.weight == null || weights.length === 0) return "Logged your check-in. Keep stacking weeks to see your trend.";
      const avg = weights.reduce((a, b) => a + b, 0) / weights.length;
      const d = entry.weight - avg;
      if (Math.abs(d) < 0.4) return `Weight is stable around ${fmt(wConv(avg))} ${weightUnit} — composition will tell the real story.`;
      return d > 0
        ? `Trending +${fmt(wConv(d))} ${weightUnit} above your recent ${recent.length}-week average.`
        : `Trending ${fmt(wConv(d))} ${weightUnit} below your recent ${recent.length}-week average.`;
    })();
    const composition = (() => {
      if (entry.waistInches == null) return "Add a waist measurement next time to see how your shape is changing.";
      if (waists.length === 0) return "First waist measurement saved. The next one shows which way it's moving.";
      const avg = waists.reduce((a, b) => a + b, 0) / waists.length;
      const d = entry.waistInches - avg;
      if (d <= -0.3) return `Waist down ${fmt(Math.abs(d))}" vs recent average — fat-loss signal looking strong.`;
      if (d >= 0.3)  return `Waist up ${fmt(d)}" vs recent average — pull cals or steps if this trends two more weeks.`;
      return `Waist holding within ${fmt(Math.abs(d))}" — composition stable.`;
    })();
    const next = (() => {
      if (entry.weight == null) return "Log weight every Sunday morning, fasted, post-bathroom for the cleanest signal.";
      if (entry.waistInches == null) return "Measure your waist too: weight alone can't tell muscle from fat.";
      if (waists.length === 0) return "Measure your waist at the same spot next week to start a trend.";
      return "Stay the course — one more clean week and we'll have a real trend to act on.";
    })();
    return [
      { label: "Trend",              text: trend },
      { label: "Composition Signal", text: composition },
      { label: "Next Week",          text: next },
    ];
  }, [entry, recent]);

  return (
    <>
      <div style={{
        position: "relative", padding: "28px 18px",
        background: `linear-gradient(135deg, ${tint(C.volt, 12)}, ${tint(C.emerald, 8)})`,
        border: `1px solid ${tint(C.volt, 22)}`, borderRadius: 14,
        textAlign: "center",
      }}>
        <div style={{
          width: 64, height: 64, borderRadius: "50%",
          background: tint(C.volt, 18), border: `2px solid ${C.volt}`,
          display: "flex", alignItems: "center", justifyContent: "center",
          margin: "0 auto 12px",
          boxShadow: `0 0 30px ${tint(C.volt, 35)}`,
        }} data-testid="icon-checkin-success">
          <Ic n="check" sz={28} col={C.volt} />
        </div>
        <div style={{
          fontFamily: "var(--font-display)", fontSize: 30,
          color: C.t1, letterSpacing: 1.2, lineHeight: 1,
        }} data-testid="text-success-title">WEEK {currentWeek ?? "—"} LOGGED</div>
        <div style={{
          fontSize: 10, color: C.t3, marginTop: 8, letterSpacing: 1,
          textTransform: "uppercase", fontWeight: 700,
        }} data-testid="text-next-checkin-date">
          Next check-in in 7 days · {fmtDate(nextDate, "long")}
        </div>
      </div>

      <Section title={`${brandName()} AI Summary`} accent={C.volt}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {insights.map(i => (
            <div key={i.label} data-testid={`insight-${i.label.toLowerCase().replace(/\s/g, "-")}`}>
              <div style={{
                fontSize: 9, fontWeight: 700, color: C.volt,
                letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 4,
              }}>{i.label}</div>
              <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>{i.text}</div>
            </div>
          ))}
        </div>
      </Section>

      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={onOverview} data-testid="button-success-overview"
          style={{
            flex: 1, padding: "12px", borderRadius: 12,
            background: C.ink3, border: `1px solid ${C.seam}`, color: C.t2,
            fontSize: 11, fontWeight: 700, letterSpacing: 1,
            textTransform: "uppercase", cursor: "pointer",
          }}>Overview</button>
        <button onClick={onTrends} data-testid="button-success-trends"
          style={{
            flex: 2, padding: "12px", borderRadius: 12, border: "none",
            background: C.volt, color: C.ink,
            fontFamily: "var(--font-display)", fontSize: 18,
            letterSpacing: 1.5, cursor: "pointer",
          }}>VIEW TRENDS →</button>
      </div>
    </>
  );
}

// TRENDS TAB
function TrendsTab({
  series, targetWeight, targetBf, showMa, activeCirc, setActiveCirc, wellbeingSeries, weightUnit, wConv,
}: {
  series: BodyComposition[];
  targetWeight: number | null;
  targetBf: number | null;
  showMa: boolean;
  activeCirc: typeof CIRC_METRICS[number]["id"];
  setActiveCirc: (c: typeof CIRC_METRICS[number]["id"]) => void;
  wellbeingSeries: Array<{ id: WellId; label: string; invert: boolean; points: number[]; latest: number | null }>;
  weightUnit: string;
  wConv: (lb: number | null | undefined) => number | null;
}) {
  const last6 = series.slice(-6);

  const weightPoints = last6.map(e => ({
    x: new Date(e.recordedAt || 0).getTime(),
    y: wConv(e.weight),
    label: fmtDate(e.recordedAt),
  }));
  const bfPoints = last6.map(e => ({
    x: new Date(e.recordedAt || 0).getTime(),
    y: e.bodyFatPercent,
    label: fmtDate(e.recordedAt),
  }));

  const circPoints = (id: typeof CIRC_METRICS[number]["id"]) => {
    const meta = CIRC_METRICS.find(c => c.id === id)!;
    return last6.map(e => ({
      x: new Date(e.recordedAt || 0).getTime(),
      y: meta.schemaKey ? (e[meta.schemaKey] as number | null) : null,
      label: fmtDate(e.recordedAt),
    }));
  };

  return (
    <>
      <Section title="Body Weight" accent={C.volt}>
        <TrendChart points={weightPoints} color={C.volt} unit={weightUnit}
          goal={wConv(targetWeight)} showMa={showMa} />
      </Section>

      <Section title="Est. Body Fat %" accent={C.amber}>
        <TrendChart points={bfPoints} color={C.amber} unit="%"
          goal={targetBf} invert showMa={showMa} />
      </Section>

      <Section title="Circumference" accent={C.sapphire} right={
        <div style={{ display: "flex", gap: 5, overflowX: "auto" }} data-testid="strip-circ-selector">
          {CIRC_METRICS.map(c => {
            const active = activeCirc === c.id;
            return (
              <button key={c.id} onClick={() => setActiveCirc(c.id)}
                data-testid={`chip-circ-${c.id}`}
                style={{
                  padding: "4px 10px", borderRadius: 14,
                  background: active ? tint(c.color, 18) : "transparent",
                  border: `1px solid ${active ? tint(c.color, 32) : C.seam}`,
                  color: active ? c.color : C.t4,
                  fontSize: 9, fontWeight: 700, letterSpacing: 1,
                  textTransform: "uppercase", cursor: "pointer",
                  whiteSpace: "nowrap",
                }}>{c.label}</button>
            );
          })}
        </div>
      }>
        {(() => {
          const meta = CIRC_METRICS.find(c => c.id === activeCirc)!;
          if (meta.schemaKey == null) {
            return (
              <div style={{
                padding: "20px 14px", textAlign: "center",
                border: `1px dashed ${C.seam}`, borderRadius: 10,
                color: C.t4, fontSize: 11, lineHeight: 1.5,
              }} data-testid={`text-circ-empty-${meta.id}`}>
                {meta.label} measurements aren't stored yet.
                Capture them on each check-in to start a trend.
              </div>
            );
          }
          return (
            <TrendChart points={circPoints(activeCirc)} color={meta.color}
              unit="in" invert={meta.invert} showMa={showMa} />
          );
        })()}
      </Section>

      <Section title="Wellbeing" accent={C.orchid}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {wellbeingSeries.map(w => (
            <div key={w.id} data-testid={`trend-wellbeing-${w.id}`}>
              <div style={{
                display: "flex", justifyContent: "space-between", marginBottom: 4,
              }}>
                <span style={{ fontSize: 11, color: C.t2, fontWeight: 600 }}>{w.label}</span>
                <span style={{ fontSize: 10, color: C.t4 }}>
                  {w.latest != null ? `${w.latest}/5` : "—"}
                </span>
              </div>
              <TrendChart
                points={w.points.map((v, i) => ({ x: i, y: v, label: `W${i + 1}` }))}
                color={C.orchid} unit="/5" height={90} showMa={showMa}
              />
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

// PHOTOS TAB
function PhotosTab({
  series, currentWeek, compareWeek, setCompareWeek, photosByEntry, onAddPhotos, weightUnit, wConv,
}: {
  series: BodyComposition[];
  currentWeek: number | null;
  compareWeek: number | null;
  setCompareWeek: (w: number | null) => void;
  photosByEntry: Record<number, Record<"front" | "side" | "back", string | null>>;
  onAddPhotos: () => void;
  weightUnit: string;
  wConv: (lb: number | null | undefined) => number | null;
}) {
  const totalEntries = series.length;
  const startEntry = series[0];
  const latest = series[series.length - 1];
  const cmp = compareWeek != null && series[compareWeek] ? series[compareWeek] : startEntry;

  if (totalEntries === 0) {
    return (
      <Section title="Photos" accent={C.amber}>
        <div style={{ fontSize: 11, color: C.t4, lineHeight: 1.5, marginBottom: 12 }}>
          No check-ins yet. Once you log your first photos, you'll be able to compare them side-by-side here.
        </div>
        <button onClick={onAddPhotos} data-testid="button-add-photos-empty"
          style={{
            width: "100%", padding: "12px", borderRadius: 12, border: "none",
            background: C.volt, color: C.ink,
            fontFamily: "var(--font-display)", fontSize: 18,
            letterSpacing: 1.5, cursor: "pointer",
          }}>ADD PHOTOS →</button>
      </Section>
    );
  }

  const measDelta = (key: "weight" | "waistInches" | "chestInches" | "hipInches", invert: boolean) => {
    const a = cmp[key], b = latest[key];
    if (a == null || b == null) return null;
    const d = b - a;
    return { d, color: deltaColor(d, invert) };
  };

  return (
    <>
      <Section title="Compare Weeks" accent={C.amber}>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", marginBottom: 12 }} data-testid="strip-photo-weeks">
          {series.map((e, i) => {
            const active = (compareWeek ?? 0) === i;
            return (
              <button key={e.id} onClick={() => setCompareWeek(i)}
                data-testid={`chip-week-${i}`}
                style={{
                  padding: "5px 10px", borderRadius: 14,
                  background: active ? tint(C.amber, 18) : "transparent",
                  border: `1px solid ${active ? tint(C.amber, 32) : C.seam}`,
                  color: active ? C.amber : C.t4,
                  fontSize: 9, fontWeight: 700, letterSpacing: 1,
                  whiteSpace: "nowrap", cursor: "pointer",
                }}>W{i + 1}{i === 0 ? " · Start" : ""}</button>
            );
          })}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {([cmp, latest] as const).map((e, side) => (
            <div key={side}>
              <div style={{
                fontSize: 9, fontWeight: 700, color: C.t4, marginBottom: 6,
                textTransform: "uppercase", letterSpacing: 1, textAlign: "center",
              }}>{side === 0 ? `Week ${(compareWeek ?? 0) + 1}${(compareWeek ?? 0) === 0 ? " · Start" : ""}` : "Latest"}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(["Front", "Side", "Back"] as const).map(slot => {
                  const slotKey = slot.toLowerCase() as "front" | "side" | "back";
                  const src = photosByEntry[e.id]?.[slotKey] ?? null;
                  return (
                    <div key={slot} style={{
                      aspectRatio: "3/4", background: C.ink3,
                      border: `1px ${src ? "solid" : "dashed"} ${C.seam}`,
                      borderRadius: 8, overflow: "hidden",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      color: C.t5, fontSize: 9, letterSpacing: 1.2, textTransform: "uppercase",
                    }} data-testid={`photo-slot-${side}-${slot.toLowerCase()}`}>
                      {src
                        ? <img src={src} alt={`${slot} week ${side === 0 ? (compareWeek ?? 0) + 1 : "latest"}`}
                            style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        : slot}
                    </div>
                  );
                })}
              </div>
              <div style={{
                marginTop: 6, fontSize: 10, color: C.t3, textAlign: "center",
                fontFamily: "var(--font-display)",
              }}>
                {e.weight != null ? `${fmt(wConv(e.weight))} ${weightUnit}` : "—"}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="At a Glance" accent={C.sapphire}>
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          fontSize: 11, color: C.t3, marginBottom: 10,
        }}>
          <span>Week {(compareWeek ?? 0) + 1}</span>
          <Ic n="arrow" sz={12} col={C.t4} />
          <span>Latest (Week {totalEntries})</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {[
            { label: "Weight", v: (() => {
              const d = measDelta("weight", false);
              return d == null ? null : { d: wConv(d.d) ?? 0, color: d.color };
            })(), unit: weightUnit },
            { label: "Waist",  v: measDelta("waistInches", true), unit: "in" },
            { label: "Chest",  v: measDelta("chestInches", false), unit: "in" },
            { label: "Hips",   v: measDelta("hipInches", true), unit: "in" },
          ].map(m => (
            <div key={m.label} style={{
              background: C.ink3, border: `1px solid ${C.seam}`, borderRadius: 10,
              padding: "8px 10px",
            }} data-testid={`text-glance-${m.label.toLowerCase()}`}>
              <Label color={C.t4}>{m.label}</Label>
              <div style={{
                marginTop: 4, fontFamily: "var(--font-display)", fontSize: 18,
                color: m.v == null ? C.t4 : m.v.color,
              }}>{m.v == null ? "—" : `${fmtSign(m.v.d)} ${m.unit}`}</div>
            </div>
          ))}
        </div>
      </Section>

      <button onClick={onAddPhotos} data-testid="button-add-photos"
        style={{
          width: "100%", padding: "14px", borderRadius: 12, border: "none",
          background: C.volt, color: C.ink,
          fontFamily: "var(--font-display)", fontSize: 20,
          letterSpacing: 1.5, cursor: "pointer",
        }}>ADD WEEK {currentWeek ?? totalEntries + 1} PHOTOS →</button>
    </>
  );
}

// LOG TAB
function LogTab({
  series, totalWeeks, checkinDue, expandedId, setExpandedId, weightUnit, wConv,
}: {
  series: BodyComposition[];
  totalWeeks: number | null;
  checkinDue: boolean;
  expandedId: number | null;
  setExpandedId: (id: number | null) => void;
  weightUnit: string;
  wConv: (lb: number | null | undefined) => number | null;
}) {
  // Reverse-chronological + show the next "due" placeholder + future weeks.
  const reversed = useMemo(() => [...series].reverse(), [series]);
  const lastWeek = series.length;
  const futureCount = totalWeeks != null ? Math.max(0, totalWeeks - lastWeek - (checkinDue ? 1 : 0)) : 0;

  return (
    <Section title="Check-in Log" accent={C.volt}>
      {series.length === 0 && !checkinDue && (
        <div style={{ fontSize: 11, color: C.t4, lineHeight: 1.5 }}>
          No check-ins yet. Your weekly log will appear here.
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {checkinDue && (
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "12px 12px", background: tint(C.volt, 8),
            border: `1px solid ${tint(C.volt, 22)}`, borderRadius: 10,
          }} data-testid="row-log-due">
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.t1 }}>Week {lastWeek + 1}</div>
              <div style={{ fontSize: 9, color: C.t4, marginTop: 2 }}>Due today</div>
            </div>
            <span style={{
              fontSize: 9, fontWeight: 700, padding: "3px 8px", borderRadius: 20,
              background: tint(C.volt, 18), color: C.volt, letterSpacing: 1,
            }}>DUE</span>
          </div>
        )}

        {reversed.map((e, i) => {
          const weekN = series.length - i;
          const expanded = expandedId === e.id;
          const wPrev = series[series.length - i - 2]?.weight ?? null;
          const wDelta = e.weight != null && wPrev != null ? e.weight - wPrev : null;
          return (
            <div key={e.id}>
              <button onClick={() => setExpandedId(expanded ? null : e.id)}
                data-testid={`row-log-${e.id}`}
                style={{
                  width: "100%", display: "flex", alignItems: "center",
                  padding: "12px", background: C.ink3,
                  border: `1px solid ${C.seam}`,
                  borderRadius: expanded ? "10px 10px 0 0" : 10,
                  cursor: "pointer", textAlign: "left",
                }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: C.t1 }}>Week {weekN}</span>
                    <span style={{ fontSize: 9, color: C.t4 }}>{fmtDate(e.recordedAt, "long")}</span>
                  </div>
                  <div style={{ fontSize: 10, color: C.t3, marginTop: 3 }}>
                    {e.weight != null && `${fmt(wConv(e.weight))} ${weightUnit}`}
                    {e.waistInches != null && ` · Waist ${fmt(e.waistInches)}"`}
                    {e.chestInches != null && ` · Chest ${fmt(e.chestInches)}"`}
                  </div>
                </div>
                <div style={{ textAlign: "right", marginRight: 8 }}>
                  <div style={{ fontFamily: "var(--font-display)", fontSize: 16, color: C.t1 }}>
                    {e.weight != null ? `${fmt(wConv(e.weight))}` : "—"}
                  </div>
                  {wDelta != null && (
                    <div style={{ fontSize: 9, color: deltaColor(wDelta, false), fontWeight: 700 }}>
                      {fmtSign(wConv(wDelta))} {weightUnit}
                    </div>
                  )}
                </div>
                <Ic n="chevD" sz={14} col={C.t4}
                  sx={{ transform: expanded ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }} />
              </button>
              {expanded && (
                <div style={{
                  background: C.ink2, border: `1px solid ${C.seam}`, borderTop: "none",
                  borderRadius: "0 0 10px 10px", padding: "10px 12px 12px",
                }} data-testid={`row-log-detail-${e.id}`}>
                  <Label color={C.t4} style={{ marginBottom: 6 }}>Circumference</Label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6, marginBottom: 10 }}>
                    {[
                      { label: "Waist",  v: e.waistInches },
                      { label: "Chest",  v: e.chestInches },
                      { label: "Arms",   v: null },
                      { label: "Hips",   v: e.hipInches },
                      { label: "Quads",  v: null },
                      { label: "Calves", v: null },
                    ].map(m => (
                      <div key={m.label} style={{
                        background: C.ink3, borderRadius: 8, padding: "6px 8px",
                      }}>
                        <div style={{ fontSize: 8, color: C.t5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase" }}>{m.label}</div>
                        <div style={{
                          fontFamily: "var(--font-display)", fontSize: 14,
                          color: m.v == null ? C.t4 : C.t1,
                        }}>{m.v != null ? `${fmt(m.v)}"` : "—"}</div>
                      </div>
                    ))}
                  </div>
                  <Label color={C.t4} style={{ marginBottom: 6 }}>Wellbeing</Label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
                    {[
                      { label: "Energy", v: e.energy, suffix: "/5" },
                      { label: "Sleep",  v: null,     suffix: "" },
                      { label: "Stress", v: null,     suffix: "" },
                    ].map(m => (
                      <div key={m.label} style={{
                        background: C.ink3, borderRadius: 8, padding: "6px 8px",
                      }}>
                        <div style={{ fontSize: 8, color: C.t5, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase" }}>{m.label}</div>
                        <div style={{
                          fontFamily: "var(--font-display)", fontSize: 14,
                          color: m.v == null ? C.t4 : C.t1,
                        }}>{m.v != null ? `${m.v}${m.suffix || ""}` : "—"}</div>
                      </div>
                    ))}
                  </div>
                  {e.notes && (
                    <div style={{
                      marginTop: 10, padding: "8px 10px", background: C.ink3,
                      borderRadius: 8, fontSize: 11, color: C.t3, lineHeight: 1.4,
                    }}>{e.notes}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {Array.from({ length: futureCount }).slice(0, 6).map((_, i) => (
          <div key={`fut-${i}`} style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "12px", background: C.ink2,
            border: `1px solid ${C.seam}`, borderRadius: 10, opacity: 0.45,
          }} data-testid={`row-log-future-${i}`}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.t3 }}>
                Week {lastWeek + (checkinDue ? 2 : 1) + i}
              </div>
              <div style={{ fontSize: 9, color: C.t5, marginTop: 2 }}>Upcoming</div>
            </div>
            <Ic n="chevR" sz={12} col={C.t5} />
          </div>
        ))}
      </div>
    </Section>
  );
}
