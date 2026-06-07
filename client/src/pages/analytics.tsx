/**
 * client/src/pages/analytics.tsx
 *
 * Page: Analytics. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import {
  useState,
  useRef,
  useCallback,
  useMemo,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { C, tint } from "@/lib/volt";
import { Skeleton } from "@/components/ui/skeleton";
import { useUnits } from "@/hooks/use-units";
import { lbToKg } from "@/lib/units";

// ─── Local design tokens — map mockup palette onto Aithos.Fit system ────────
const D = {
  bg: C.ink,
  card: C.ink2,
  card2: C.ink3,
  border: C.seam,
  border2: C.seamB,

  volt: C.volt,
  white: C.t1,
  off: C.t2,
  soft: C.t3,
  muted: C.t4,

  red: C.crimson,
  orange: C.amber,
  blue: C.sapphire,
  green: C.emerald,
  purple: C.orchid,
  teal: C.sapphireD,

  disp: "'Bebas Neue','Rajdhani',sans-serif",
  sans: "'DM Sans',sans-serif",
};

// ─── Backend types ────────────────────────────────────────────────────
interface BodyComp {
  id: number;
  recordedAt: string | null;
  weight: number | null;
  bodyFatPercent: number | null;
}
interface RecompSnapshot {
  id: number;
  recordedAt: string | null;
  weightLb: number | null;
  leanMassLb: number | null;
  fatMassLb: number | null;
  waterPercent: number | null;
}
interface AnalyticsOverview {
  volumeHistory: Array<Record<string, any>>;
  totalVolumeHistory: Array<{ week: string; volume: number }>;
  strengthCurves: Record<string, {
    exerciseId: number;
    exerciseName: string;
    muscleGroup: string;
    dataPoints: Array<{ date: string; weight: number; reps: number; e1rm: number }>;
    bestE1rm: number;
    latestE1rm: number;
    progression: number;
  }>;
  muscleGroups: string[];
  totalWorkouts: number;
}
interface Adherence {
  completionRate: number;
  exerciseCompletionRate: number;
  currentStreak: number;
  longestStreak: number;
  totalWorkouts: number;
  totalSets: number;
  totalVolume: number;
}
interface ReportCard {
  period: string;
  workouts: number;
  expectedWorkouts: number;
  adherenceRate: number;
  adherenceGrade: string;
  setCompletionRate: number;
  completionGrade: string;
  totalVolume: number;
  volumeChange: number;
  volumeGrade: string;
  weightChange: number | null;
  overallScore: number;
  overallGrade: string;
}
interface Profile {
  startingWeightLb: number | null;
  targetWeightLb: number | null;
  goalType: string | null;
  goalSubType: string | null;
  recommendedCalories: number | null;
  recommendedProteinG: number | null;
  recommendedCarbsG: number | null;
  recommendedFatG: number | null;
}
interface NutritionLog {
  id: number;
  logDate: string;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}
interface RecompStats {
  recompLevel: number;
  totalXP: number;
  streakDays: number;
  workoutCount: number;
  achievements: Array<{ id: string; name: string; unlocked: boolean }>;
}
interface ActivityResp {
  totalWorkouts: number;
  workouts: Array<{ id: number; completedAt: string | null }>;
}

// ─── Utils ────────────────────────────────────────────────────────────
const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
const movAvg = (data: number[], w = 5) =>
  data.map((_, i) => {
    const s = Math.max(0, i - Math.floor(w / 2));
    const e = Math.min(data.length, i + Math.ceil(w / 2));
    return data.slice(s, e).reduce((a, b) => a + b, 0) / Math.max(1, e - s);
  });
const linReg = (data: number[]) => {
  const n = data.length;
  if (n < 2) return data.slice();
  const xs = data.map((_, i) => i);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = data.reduce((a, b) => a + b, 0) / n;
  const num = xs.reduce((s, x, i) => s + (x - mx) * (data[i] - my), 0);
  const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1;
  const slope = num / den;
  const intercept = my - slope * mx;
  return data.map((_, i) => slope * i + intercept);
};
const todayISO = () => new Date().toISOString().slice(0, 10);
const shiftISO = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};
const monthDay = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleString("en-US", { month: "short", day: "numeric" });
};

type Series = { color: string; data: number[]; unit?: string };
type Annotation = { idx: number; label: string; color?: string };

// ─── InteractiveChart ─────────────────────────────────────────────────
const CHART_W = 390;

function InteractiveChart({
  series,
  labels,
  height = 180,
  bufferPct = 0.12,
  showAvg = false,
  showTrend = false,
  annotations = [],
  activeColor = D.volt,
  testId,
}: {
  series: Series[];
  labels: string[];
  height?: number;
  bufferPct?: number;
  showAvg?: boolean;
  showTrend?: boolean;
  annotations?: Annotation[];
  activeColor?: string;
  testId?: string;
}) {
  const [idx, setIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const pad = { l: 46, r: 14, t: 22, b: 28 };
  const W = CHART_W;
  const H = height;
  const w = W - pad.l - pad.r;
  const h = H - pad.t - pad.b;

  const allVals = series.flatMap((s) => s.data);
  if (allVals.length === 0 || labels.length === 0) {
    return (
      <div
        style={{
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: D.muted,
          fontSize: 11,
          border: `1px dashed ${D.border2}`,
          borderRadius: 10,
          fontFamily: D.sans,
        }}
        data-testid={testId ? `${testId}-empty` : undefined}
      >
        No data yet
      </div>
    );
  }

  const dMin = Math.min(...allVals);
  const dMax = Math.max(...allVals);
  const range = dMax - dMin || Math.max(1, Math.abs(dMax) * 0.1);
  const yMin = dMin - range * bufferPct;
  const yMax = dMax + range * bufferPct * 0.4;
  const yRange = yMax - yMin || 1;

  const xCoord = (i: number) =>
    labels.length === 1
      ? pad.l + w / 2
      : pad.l + (i / (labels.length - 1)) * w;
  const yCoord = (v: number) => pad.t + h - ((v - yMin) / yRange) * h;

  const polyPts = (data: number[]) =>
    data.map((v, i) => `${xCoord(i).toFixed(1)},${yCoord(v).toFixed(1)}`).join(" ");
  const areaPath = (data: number[]) => {
    const pts = data.map((v, i) => `${xCoord(i).toFixed(1)},${yCoord(v).toFixed(1)}`).join(" L");
    return `M${xCoord(0).toFixed(1)},${(pad.t + h).toFixed(1)} L${pts} L${xCoord(data.length - 1).toFixed(1)},${(pad.t + h).toFixed(1)} Z`;
  };

  const avgData = showAvg ? series.map((s) => movAvg(s.data, 5)) : [];
  const trendData = showTrend ? series.map((s) => linReg(s.data)) : [];

  const yTicks = [dMin, (dMin + dMax) / 2, dMax].map((v) => parseFloat(v.toFixed(1)));

  const getIdx = useCallback(
    (clientX: number, rect: DOMRect) => {
      const svgX = ((clientX - rect.left) / rect.width) * W;
      const chartX = svgX - pad.l;
      return Math.max(
        0,
        Math.min(labels.length - 1, Math.round((chartX / w) * (labels.length - 1))),
      );
    },
    [labels.length, w, pad.l],
  );
  const onMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const cx = "touches" in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    setIdx(getIdx(cx, rect));
  };
  const onEnd = () => setIdx(null);

  const tipX = idx != null ? xCoord(idx) : 0;
  const tipLeft = tipX > W * 0.65 ? "auto" : `${(tipX / W) * 100}%`;
  const tipRight = tipX > W * 0.65 ? `${((W - tipX) / W) * 100}%` : "auto";

  return (
    <div style={{ position: "relative", userSelect: "none" }} data-testid={testId}>
      <svg
        ref={svgRef}
        width="100%"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ touchAction: "none", cursor: "crosshair" }}
        onMouseMove={onMove}
        onMouseLeave={onEnd}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
        onTouchStart={onMove}
      >
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`ig${i}-${testId || "c"}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={idx != null ? 0.15 : 0.3} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>

        {yTicks.map((v, i) => (
          <g key={i}>
            <line
              x1={pad.l}
              y1={yCoord(v)}
              x2={W - pad.r}
              y2={yCoord(v)}
              stroke={D.border2}
              strokeWidth={0.6}
              strokeDasharray="3,4"
            />
            <text
              x={pad.l - 5}
              y={yCoord(v) + 4}
              fontSize={8.5}
              fill={D.muted}
              textAnchor="end"
              fontFamily={D.sans}
            >
              {v}
            </text>
          </g>
        ))}

        {labels.map((l, i) =>
          l ? (
            <text
              key={i}
              x={xCoord(i)}
              y={H - 3}
              fontSize={8.5}
              fill={idx === i ? D.white : D.muted}
              textAnchor="middle"
              fontFamily={D.sans}
              fontWeight={idx === i ? 700 : 400}
            >
              {l}
            </text>
          ) : null,
        )}

        {annotations.map((a, i) =>
          a.idx >= 0 && a.idx < labels.length ? (
            <g key={i}>
              <line
                x1={xCoord(a.idx)}
                y1={pad.t}
                x2={xCoord(a.idx)}
                y2={pad.t + h}
                stroke={a.color || D.orange}
                strokeWidth={0.8}
                strokeDasharray="2,3"
                strokeOpacity={0.6}
              />
              <text
                x={xCoord(a.idx)}
                y={pad.t - 4}
                fontSize={8}
                fill={a.color || D.orange}
                textAnchor="middle"
                fontFamily={D.sans}
              >
                {a.label}
              </text>
            </g>
          ) : null,
        )}

        {series.map((s, i) => (
          <path
            key={`a${i}`}
            d={areaPath(s.data)}
            fill={`url(#ig${i}-${testId || "c"})`}
          />
        ))}

        {trendData.map((td, i) => (
          <polyline
            key={`tr${i}`}
            points={polyPts(td)}
            fill="none"
            stroke={series[i].color}
            strokeWidth={1}
            strokeDasharray="4,3"
            strokeOpacity={0.4}
          />
        ))}

        {avgData.map((ad, i) => (
          <polyline
            key={`av${i}`}
            points={polyPts(ad)}
            fill="none"
            stroke={series[i].color}
            strokeWidth={1.5}
            strokeDasharray="6,3"
            strokeOpacity={0.6}
          />
        ))}

        {series.map((s, i) => (
          <g key={`l${i}`}>
            <polyline
              points={polyPts(s.data)}
              fill="none"
              stroke={s.color}
              strokeWidth={idx != null ? 1.6 : 2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                filter: `drop-shadow(0 0 4px ${tint(s.color, 38)})`,
                transition: "stroke-width .15s",
              }}
            />
            {s.data.map((v, j) => (
              <circle
                key={j}
                cx={xCoord(j)}
                cy={yCoord(v)}
                r={2.5}
                fill={D.bg}
                stroke={s.color}
                strokeWidth={1.5}
                opacity={idx != null && idx !== j ? 0.25 : 0.9}
              />
            ))}
          </g>
        ))}

        {idx != null && (
          <g>
            <line
              x1={xCoord(idx)}
              y1={pad.t - 6}
              x2={xCoord(idx)}
              y2={pad.t + h}
              stroke={activeColor}
              strokeWidth={1}
              strokeDasharray="3,3"
              strokeOpacity={0.8}
            />
            {series.map((s, i) => (
              <circle
                key={i}
                cx={xCoord(idx)}
                cy={yCoord(s.data[idx])}
                r={5.5}
                fill={s.color}
                stroke={D.bg}
                strokeWidth={2}
                style={{ filter: `drop-shadow(0 0 6px ${s.color})` }}
              />
            ))}
          </g>
        )}
      </svg>

      {idx != null && (
        <div
          style={{
            position: "absolute",
            top: 4,
            left: tipLeft,
            right: tipRight,
            background: tint(D.card2, 95),
            backdropFilter: "blur(10px)",
            border: `1px solid ${D.border2}`,
            borderRadius: 10,
            padding: "8px 12px",
            pointerEvents: "none",
            zIndex: 10,
            minWidth: 100,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: D.muted,
              textTransform: "uppercase",
              letterSpacing: 0.8,
              marginBottom: 4,
            }}
          >
            {labels[idx] || `Point ${idx + 1}`}
          </div>
          {series.map((s, i) => {
            const v = s.data[idx];
            const prev = idx > 0 ? s.data[idx - 1] : null;
            const diff = prev != null ? v - prev : null;
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  marginBottom: i < series.length - 1 ? 3 : 0,
                }}
              >
                <div
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: s.color,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontFamily: D.disp,
                    fontSize: 18,
                    color: s.color,
                    lineHeight: 1,
                  }}
                >
                  {Number.isFinite(v) ? (Math.round(v * 10) / 10) : "—"}
                  {s.unit || ""}
                </span>
                {i === 0 && diff != null && diff !== 0 && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: diff < 0 ? D.green : D.red,
                      marginLeft: 2,
                    }}
                  >
                    {diff < 0 ? "-" : "+"}
                    {Math.abs(diff).toFixed(1)}
                    {s.unit || ""}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── 270° Arc gauge ───────────────────────────────────────────────────
function Arc270({
  pct,
  color,
  size = 76,
  sw = 7,
  label,
  sub,
}: {
  pct: number;
  color: string;
  size?: number;
  sw?: number;
  label?: ReactNode;
  sub?: ReactNode;
}) {
  const r = size / 2 - sw;
  const circ = 2 * Math.PI * r;
  const trackDash = circ * 0.75;
  const fill = Math.min(1, Math.max(0, pct)) * trackDash;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={{ transform: "rotate(135deg)" }}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={D.border2}
          strokeWidth={sw}
          strokeDasharray={`${trackDash} ${circ - trackDash}`}
          strokeLinecap="round"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={sw}
          strokeDasharray={`${fill} ${circ - fill}`}
          strokeLinecap="round"
          style={{
            filter: `drop-shadow(0 0 6px ${tint(color, 50)})`,
            transition: "stroke-dasharray 1s ease",
          }}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          marginTop: 6,
        }}
      >
        {label != null && (
          <div style={{ fontFamily: D.disp, fontSize: size * 0.22, color, lineHeight: 1 }}>
            {label}
          </div>
        )}
        {sub != null && (
          <div
            style={{
              fontSize: size * 0.1,
              color: D.muted,
              fontWeight: 600,
              textAlign: "center",
              lineHeight: 1.2,
            }}
          >
            {sub}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Chevron ──────────────────────────────────────────────────────────
const Chev = ({ open, color = D.muted }: { open: boolean; color?: string }) => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth={2.5}
    strokeLinecap="round"
    style={{
      transform: open ? "rotate(180deg)" : "none",
      transition: "transform .2s",
      flexShrink: 0,
    }}
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

// ─── Card shell (with top accent line + open glow) ───────────────────
function ProgCard({
  accent,
  open,
  onToggle,
  children,
  testId,
  style,
}: {
  accent: string;
  open: boolean;
  onToggle?: () => void;
  children: ReactNode;
  testId?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        background: D.card,
        border: `1px solid ${open ? tint(accent, 31) : D.border}`,
        borderRadius: 18,
        overflow: "hidden",
        position: "relative",
        transition: "border-color .2s",
        ...style,
      }}
      data-testid={testId}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: `linear-gradient(90deg,${tint(accent, 50)},transparent)`,
        }}
      />
      <div style={{ cursor: onToggle ? "pointer" : "default" }} onClick={onToggle}>
        {children}
      </div>
    </div>
  );
}

// ─── Hero stat strip cell ─────────────────────────────────────────────
function HeroStat({
  val,
  sub,
  color,
  borderRight,
  testId,
}: {
  val: ReactNode;
  sub: string;
  color: string;
  borderRight: boolean;
  testId: string;
}) {
  return (
    <div
      style={{
        flex: 1,
        padding: "12px 8px",
        textAlign: "center",
        borderRight: borderRight ? `1px solid ${D.border2}` : "none",
      }}
      data-testid={testId}
    >
      <div style={{ fontFamily: D.disp, fontSize: 22, color, lineHeight: 1 }}>{val}</div>
      <div
        style={{
          fontSize: 9,
          fontWeight: 600,
          color: D.muted,
          textTransform: "uppercase",
          letterSpacing: 0.7,
          marginTop: 2,
        }}
      >
        {sub}
      </div>
    </div>
  );
}

// ─── Stat tile ────────────────────────────────────────────────────────
function StatTile({ k, v, color = D.white, testId }: {
  k: string; v: ReactNode; color?: string; testId?: string;
}) {
  return (
    <div
      style={{
        background: D.card2,
        border: `1px solid ${D.border2}`,
        borderRadius: 12,
        padding: "10px 12px",
      }}
      data-testid={testId}
    >
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          color: D.muted,
          textTransform: "uppercase",
          letterSpacing: 0.8,
          marginBottom: 2,
        }}
      >
        {k}
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color }}>{v}</div>
    </div>
  );
}

const SectionTitle = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      fontFamily: D.disp,
      fontSize: 22,
      letterSpacing: 1,
      marginBottom: 10,
      color: D.white,
    }}
  >
    {children}
  </div>
);

const RowDivider = () => <div style={{ height: 1, background: D.border }} />;

// ─── Muscle key for volume by-group chart ─────────────────────────────
const MUSCLES_KEY: Array<{ key: string; label: string; color: string }> = [
  { key: "quads", label: "Quads", color: D.blue },
  { key: "back", label: "Back", color: D.volt },
  { key: "chest", label: "Chest", color: D.red },
  { key: "shoulders", label: "Shoulders", color: D.orange },
  { key: "biceps", label: "Arms", color: D.purple },
];

// ─── Page ─────────────────────────────────────────────────────────────
export default function Analytics() {
  const [, setLocation] = useLocation();
  const { weightUnit } = useUnits();
  const wConv = (lb: number) => (weightUnit === "kg" ? lbToKg(lb) : lb);
  const wUnitSuffix = ` ${weightUnit}`;
  // Cast: chart series accept a numeric array. We coerce nulls to NaN so
  // the chart's own gap-detection logic (which checks `Number.isFinite`)
  // continues to skip missing days without a type widening across callers.
  const convertSeriesData = (data: Array<number | null>): number[] =>
    data.map((v) => (v == null ? NaN : wConv(v)));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setOpen((p) => ({ ...p, [id]: !p[id] }));
  const isOpen = (id: string) => !!open[id];

  const [chartTab, setChartTab] = useState<"volume" | "strength" | "comparison">("volume");
  const [volMuscle, setVolMuscle] = useState<string | null>(null);
  const [compPer, setCompPer] = useState<"week" | "month">("week");
  const [strLiftIdx, setStrLiftIdx] = useState(0);

  const { data: analytics, isLoading: loadingAnalytics } = useQuery<AnalyticsOverview>({
    queryKey: ["/api/analytics/overview"],
  });
  const { data: bodyEntries } = useQuery<BodyComp[]>({ queryKey: ["/api/body-composition"] });
  const { data: snapshots } = useQuery<RecompSnapshot[]>({ queryKey: ["/api/recomp-snapshots"] });
  const { data: adherence } = useQuery<Adherence>({ queryKey: ["/api/adherence"] });
  const { data: reportCard } = useQuery<ReportCard>({
    queryKey: ["/api/report-card?period=weekly"],
  });
  const { data: profile } = useQuery<Profile | null>({ queryKey: ["/api/profile"] });
  const { data: nutritionToday } = useQuery<NutritionLog[]>({
    queryKey: [`/api/nutrition-logs?date=${todayISO()}`],
  });
  const { data: nutritionAll } = useQuery<NutritionLog[]>({ queryKey: ["/api/nutrition-logs"] });
  const { data: recompStats } = useQuery<RecompStats>({ queryKey: ["/api/recomp-stats"] });
  const { data: activity } = useQuery<ActivityResp>({ queryKey: ["/api/activity"] });

  // ─── Hero header context ─────────────────────────────────────────
  const todayStr = useMemo(
    () =>
      new Date().toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
    [],
  );

  // ─── 28-day weight series (carry-forward day to day) ─────────────
  const weight28 = useMemo(() => {
    if (!bodyEntries) return { data: [] as number[], labels: [] as string[], hasData: false };
    const sorted = [...bodyEntries]
      .filter((b) => b.recordedAt && typeof b.weight === "number" && (b.weight as number) > 0)
      .sort((a, b) => new Date(a.recordedAt!).getTime() - new Date(b.recordedAt!).getTime());
    if (sorted.length === 0) return { data: [], labels: [], hasData: false };
    const today = todayISO();
    const start = shiftISO(today, -27);
    const byDay = new Map<string, number>();
    for (const e of sorted) {
      const d = new Date(e.recordedAt!).toISOString().slice(0, 10);
      byDay.set(d, e.weight as number);
    }
    // Seed with the most recent entry on/before the 28-day window's start.
    // Entries are sorted ascending by date, so the last one with d <= start wins.
    let last: number | null = null;
    for (const e of sorted) {
      const d = new Date(e.recordedAt!).toISOString().slice(0, 10);
      if (d <= start) last = e.weight as number;
      else break;
    }
    // Fallback: no prior entry → use the earliest entry inside the window.
    if (last == null) last = sorted[0].weight as number;
    const data: number[] = [];
    const labels: string[] = [];
    for (let i = 0; i < 28; i++) {
      const iso = shiftISO(start, i);
      if (byDay.has(iso)) last = byDay.get(iso) as number;
      data.push(Number((last as number).toFixed(1)));
      labels.push(i % 7 === 0 ? monthDay(iso) : "");
    }
    return { data, labels, hasData: true };
  }, [bodyEntries]);

  const latestWeight = weight28.hasData ? weight28.data[weight28.data.length - 1] : null;
  const startWeight28 = weight28.hasData ? weight28.data[0] : null;
  const change28 =
    latestWeight != null && startWeight28 != null
      ? Math.round((latestWeight - startWeight28) * 10) / 10
      : null;
  const avgPerDay =
    change28 != null ? Math.round((change28 / 28) * 100) / 100 : null;
  const proj30 =
    avgPerDay != null && latestWeight != null
      ? Math.round((latestWeight + avgPerDay * 30) * 10) / 10
      : null;
  const latestBfPct = useMemo(() => {
    if (!bodyEntries) return null;
    const withBf = [...bodyEntries]
      .filter((b) => b.recordedAt && typeof b.bodyFatPercent === "number")
      .sort((a, b) => new Date(b.recordedAt!).getTime() - new Date(a.recordedAt!).getTime());
    return withBf.length ? (withBf[0].bodyFatPercent as number) : null;
  }, [bodyEntries]);
  const leanMass =
    latestWeight != null && latestBfPct != null
      ? Math.round(latestWeight * (1 - latestBfPct / 100) * 10) / 10
      : null;

  // ─── Composition (recomp snapshots delta) ─────────────────────────
  const composition = useMemo(() => {
    if (!snapshots || snapshots.length < 2) return null;
    const sorted = [...snapshots].sort(
      (a, b) =>
        new Date(a.recordedAt || 0).getTime() - new Date(b.recordedAt || 0).getTime(),
    );
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const fatDelta =
      last.fatMassLb != null && first.fatMassLb != null
        ? Math.round((last.fatMassLb - first.fatMassLb) * 10) / 10
        : null;
    const leanDelta =
      last.leanMassLb != null && first.leanMassLb != null
        ? Math.round((last.leanMassLb - first.leanMassLb) * 10) / 10
        : null;
    const waterDelta =
      last.waterPercent != null && first.waterPercent != null
        ? Math.round((last.waterPercent - first.waterPercent) * 10) / 10
        : null;
    return { fatDelta, leanDelta, waterDelta, first, last };
  }, [snapshots]);

  // ─── Workout day set for streak calendar ─────────────────────────
  const workoutDaySet = useMemo(() => {
    const s = new Set<string>();
    if (!activity?.workouts) return s;
    for (const w of activity.workouts) {
      if (w.completedAt) s.add(new Date(w.completedAt).toISOString().slice(0, 10));
    }
    return s;
  }, [activity]);
  const last30 = useMemo(() => {
    const today = todayISO();
    return Array.from({ length: 30 }, (_, i) => shiftISO(today, -(29 - i)));
  }, []);
  const streakDays30 = last30.filter((d) => workoutDaySet.has(d)).length;

  // ─── Nutrition (today + 7-day history) ───────────────────────────
  const todayMacros = useMemo(() => {
    const sum = { protein: 0, carbs: 0, fat: 0 };
    for (const log of nutritionToday || []) {
      sum.protein += log.proteinG || 0;
      sum.carbs += log.carbsG || 0;
      sum.fat += log.fatG || 0;
    }
    return {
      protein: Math.round(sum.protein),
      carbs: Math.round(sum.carbs),
      fat: Math.round(sum.fat),
    };
  }, [nutritionToday]);
  const macroHistory7 = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => shiftISO(todayISO(), -(6 - i)));
    const sums: Record<string, { protein: number; carbs: number; fat: number }> = {};
    for (const d of days) sums[d] = { protein: 0, carbs: 0, fat: 0 };
    for (const l of nutritionAll || []) {
      if (sums[l.logDate]) {
        sums[l.logDate].protein += l.proteinG || 0;
        sums[l.logDate].carbs += l.carbsG || 0;
        sums[l.logDate].fat += l.fatG || 0;
      }
    }
    return {
      labels: days.map((d) => new Date(d + "T00:00:00").toLocaleString("en-US", { weekday: "short" })),
      protein: days.map((d) => Math.round(sums[d].protein)),
      carbs: days.map((d) => Math.round(sums[d].carbs)),
      fat: days.map((d) => Math.round(sums[d].fat)),
    };
  }, [nutritionAll]);

  // ─── Volume tab ───────────────────────────────────────────────────
  const volumeRows = analytics?.totalVolumeHistory || [];
  const volumeLast8 = volumeRows.slice(-8);
  const volTotalSeries = volumeLast8.map((r) => r.volume);
  const volLabels = volumeLast8.map((r) => monthDay(r.week).split(" ")[1] || "");
  const volPctChange =
    volumeLast8.length >= 2 && volumeLast8[0].volume > 0
      ? Math.round(
          ((volumeLast8[volumeLast8.length - 1].volume - volumeLast8[0].volume) /
            volumeLast8[0].volume) *
            100,
        )
      : null;
  const volBreakdown = useMemo(() => {
    const rows = (analytics?.volumeHistory || []).slice(-8);
    return MUSCLES_KEY.map((m) => ({
      ...m,
      data: rows.map((r) => Math.round(((r as any)[m.key] as number) || 0)),
    }));
  }, [analytics]);
  const volSeries: Series[] = (volMuscle
    ? volBreakdown.filter((m) => m.label === volMuscle)
    : volBreakdown
  ).map((m) => ({ color: m.color, data: m.data, unit: "" }));
  const weeklyVolBars = volumeLast8.slice().reverse().slice(0, 4);
  const maxWeekVol = Math.max(1, ...volumeLast8.map((r) => r.volume));

  // ─── Strength tab ────────────────────────────────────────────────
  const strengthCurves = analytics?.strengthCurves || {};
  const liftsList = useMemo(() => {
    const all = Object.values(strengthCurves);
    return all
      .filter((c) => c.dataPoints.length >= 2)
      .sort((a, b) => b.bestE1rm - a.bestE1rm)
      .slice(0, 4)
      .map((c, i) => ({
        key: c.exerciseName,
        label: c.exerciseName,
        color: [D.red, D.blue, D.volt, D.orange][i] || D.purple,
        data: c.dataPoints.map((p) => Math.round(p.e1rm)),
        labels: c.dataPoints.map((_, j) => `S${j + 1}`),
      }));
  }, [strengthCurves]);
  const strSafeIdx = Math.min(strLiftIdx, Math.max(0, liftsList.length - 1));
  const activeLift = liftsList[strSafeIdx];

  // ─── Comparison tab — true date-window math ───────────────────────
  const comp = useMemo(() => {
    const days = compPer === "week" ? 7 : 30;
    const now = new Date();
    const ms = (d: number) => d * 24 * 60 * 60 * 1000;
    const curStart = now.getTime() - ms(days);
    const priStart = now.getTime() - ms(days * 2);
    const inRange = (iso: string | null, lo: number, hi: number) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= lo && t < hi;
    };
    // Sessions: count actual completed workouts in each window.
    const wks = activity?.workouts || [];
    const curSessions = wks.filter((w) => inRange(w.completedAt, curStart, now.getTime())).length;
    const priSessions = wks.filter((w) => inRange(w.completedAt, priStart, curStart)).length;
    // Volume: sum across weekly buckets that fall in each window.
    const totalVol = analytics?.totalVolumeHistory || [];
    const sumWindowVol = (lo: number, hi: number) =>
      totalVol.reduce((s, r) => {
        const t = new Date(r.week + "T00:00:00").getTime();
        return t >= lo && t < hi ? s + r.volume : s;
      }, 0);
    // Best e1RM: max across all curves' datapoints within window.
    const allCurves = Object.values(strengthCurves);
    const bestE1rmInWindow = (lo: number, hi: number) => {
      let best = 0;
      for (const c of allCurves) {
        for (const p of c.dataPoints) {
          const t = new Date(p.date).getTime();
          if (t >= lo && t < hi && p.e1rm > best) best = p.e1rm;
        }
      }
      return Math.round(best);
    };
    return {
      cur: {
        vol: sumWindowVol(curStart, now.getTime()),
        sessions: curSessions,
        e1rm: bestE1rmInWindow(curStart, now.getTime()),
      },
      pri: {
        vol: sumWindowVol(priStart, curStart),
        sessions: priSessions,
        e1rm: bestE1rmInWindow(priStart, curStart),
      },
    };
  }, [analytics, strengthCurves, activity, compPer]);

  // ─── Hero KPIs ───────────────────────────────────────────────────
  const lastWeekVol = volumeRows.length ? volumeRows[volumeRows.length - 1].volume : 0;
  const bestE1rm = useMemo(() => {
    const all = Object.values(strengthCurves);
    return all.length ? Math.max(...all.map((c) => c.bestE1rm)) : 0;
  }, [strengthCurves]);

  const totalSessions = adherence?.totalWorkouts ?? analytics?.totalWorkouts ?? 0;

  // ─── Recomp Quest ────────────────────────────────────────────────
  const recompPct = useMemo(() => {
    if (!profile?.startingWeightLb || !profile?.targetWeightLb || latestWeight == null) {
      return null;
    }
    const span = profile.startingWeightLb - profile.targetWeightLb;
    if (Math.abs(span) < 0.1) return null;
    const traveled = profile.startingWeightLb - latestWeight;
    const pct = traveled / span;
    return Math.max(0, Math.min(1, pct));
  }, [profile, latestWeight]);
  const recompTrend = useMemo(() => {
    if (!snapshots || snapshots.length < 2) return null;
    const sorted = [...snapshots]
      .filter((s) => typeof s.weightLb === "number")
      .sort(
        (a, b) =>
          new Date(a.recordedAt || 0).getTime() - new Date(b.recordedAt || 0).getTime(),
      )
      .slice(-7);
    if (sorted.length < 2) return null;
    return {
      data: sorted.map((s) => Math.round((s.weightLb as number) * 10) / 10),
      labels: sorted.map((_, i) =>
        i === sorted.length - 1 ? "Now" : `Wk${i + 1}`,
      ),
    };
  }, [snapshots]);

  // ─── Loading skeleton ────────────────────────────────────────────
  if (loadingAnalytics) {
    return (
      <div style={{ background: D.bg, minHeight: "100vh", color: D.white, fontFamily: D.sans }}>
        <div className="max-w-lg mx-auto" style={{ padding: 20 }}>
          <Skeleton className="h-32 w-full mb-4" />
          <Skeleton className="h-48 w-full mb-3" />
          <div className="grid grid-cols-2 gap-2 mb-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
          <Skeleton className="h-40 w-full mb-3" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  const goalLabel =
    profile?.goalSubType === "lose_weight"
      ? "Cut Phase"
      : profile?.goalSubType === "gain_muscle"
      ? "Build Phase"
      : profile?.goalSubType === "recomp"
      ? "Recomp Phase"
      : profile?.goalType === "lose_fat"
      ? "Cut Phase"
      : profile?.goalType === "gain_muscle"
      ? "Build Phase"
      : profile?.goalType === "recomp"
      ? "Recomp Phase"
      : "Load Phase";

  return (
    <div
      style={{
        background: D.bg,
        minHeight: "100vh",
        color: D.white,
        fontFamily: D.sans,
      }}
      data-testid="page-progress"
    >
      <div className="max-w-lg mx-auto" style={{ position: "relative" }}>
        {/* ══ HERO ═══════════════════════════════════════════════ */}
        <div style={{ position: "relative", overflow: "hidden" }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse at 20% 0%, ${tint(D.volt, 12)}, transparent 55%),
                radial-gradient(ellipse at 85% 65%, ${tint(D.volt, 8)}, transparent 50%),
                linear-gradient(170deg, ${tint(D.volt, 5)}, ${D.bg})`,
            }}
          />
          <svg
            style={{ position: "absolute", inset: 0, opacity: 0.05 }}
            width="100%"
            height="100%"
            viewBox="0 0 430 260"
            preserveAspectRatio="none"
          >
            {Array.from({ length: 16 }).map((_, i) => (
              <line
                key={i}
                x1={i * 34 - 180}
                y1={0}
                x2={i * 34 + 200}
                y2={260}
                stroke={D.volt}
                strokeWidth={0.8}
              />
            ))}
          </svg>
          <svg
            style={{ position: "absolute", right: -10, top: 24, opacity: 0.05 }}
            width={220}
            height={220}
            viewBox="0 0 24 24"
          >
            <path
              d="M22 12h-4l-3 9L9 3l-3 9H2"
              fill="none"
              stroke={D.volt}
              strokeWidth={1.2}
            />
          </svg>
          <div
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: 3,
              background: `linear-gradient(180deg,transparent,${D.volt},transparent)`,
            }}
          />

          <div style={{ position: "relative", padding: "24px 20px 22px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: 18,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: D.muted,
                    letterSpacing: 1.8,
                    textTransform: "uppercase",
                    marginBottom: 6,
                  }}
                  data-testid="text-hero-date"
                >
                  {todayStr}
                  {adherence?.currentStreak ? ` · Week ${adherence.currentStreak}` : ""}
                </div>
                <div
                  style={{
                    fontFamily: D.disp,
                    fontSize: 52,
                    color: D.white,
                    letterSpacing: 1.5,
                    lineHeight: 0.88,
                  }}
                >
                  YOUR
                </div>
                <div
                  style={{
                    fontFamily: D.disp,
                    fontSize: 52,
                    color: D.volt,
                    letterSpacing: 1.5,
                    lineHeight: 0.88,
                  }}
                >
                  PROGRESS
                </div>
              </div>
              <div
                style={{
                  marginTop: 8,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  alignItems: "flex-end",
                }}
              >
                <div
                  style={{
                    background: tint(D.bg, 55),
                    backdropFilter: "blur(10px)",
                    border: `1px solid ${tint(D.volt, 21)}`,
                    borderRadius: 22,
                    padding: "6px 13px",
                  }}
                  data-testid="badge-phase"
                >
                  <span style={{ fontSize: 10, fontWeight: 700, color: D.volt, letterSpacing: 0.5 }}>
                    {goalLabel}
                  </span>
                </div>
                {totalSessions > 0 && (
                  <div
                    style={{
                      background: tint(D.bg, 55),
                      backdropFilter: "blur(10px)",
                      border: `1px solid ${tint(D.green, 21)}`,
                      borderRadius: 22,
                      padding: "6px 13px",
                    }}
                    data-testid="badge-sessions"
                  >
                    <span style={{ fontSize: 10, fontWeight: 700, color: D.green, letterSpacing: 0.5 }}>
                      {totalSessions} session{totalSessions === 1 ? "" : "s"} ↑
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                background: tint(D.bg, 40),
                backdropFilter: "blur(8px)",
                border: `1px solid ${D.border2}`,
                borderRadius: 14,
                overflow: "hidden",
              }}
            >
              <HeroStat
                val={totalSessions}
                sub="Sessions"
                color={D.volt}
                borderRight
                testId="kpi-sessions"
              />
              <HeroStat
                val={latestWeight != null ? wConv(latestWeight).toFixed(1) : "—"}
                sub={latestWeight != null ? `${weightUnit} today` : "no weight"}
                color={D.green}
                borderRight
                testId="kpi-weight"
              />
              <HeroStat
                val={lastWeekVol > 0 ? fmt(lastWeekVol) : "—"}
                sub="Vol/week"
                color={D.blue}
                borderRight
                testId="kpi-volume"
              />
              <HeroStat
                val={bestE1rm > 0 ? Math.round(wConv(bestE1rm)) : "—"}
                sub={`${weightUnit} e1RM`}
                color={D.orange}
                borderRight={false}
                testId="kpi-e1rm"
              />
            </div>
          </div>
        </div>

        <div style={{ padding: "20px 20px 32px" }}>
          {/* ══ BODY COMP ═══════════════════════════════════════ */}
          <SectionTitle>BODY COMP</SectionTitle>
          <ProgCard
            accent={D.green}
            open={isOpen("wt")}
            onToggle={() => toggle("wt")}
            testId="card-body-weight"
            style={{ marginBottom: 10 }}
          >
            <div style={{ padding: 16 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginBottom: 14,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.green,
                      textTransform: "uppercase",
                      letterSpacing: 1.2,
                      marginBottom: 4,
                    }}
                  >
                    Body Weight · 28 Days
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                    <div
                      style={{
                        fontFamily: D.disp,
                        fontSize: 38,
                        color: D.white,
                        lineHeight: 1,
                      }}
                      data-testid="text-current-weight"
                    >
                      {latestWeight != null ? latestWeight.toFixed(1) : "—"}
                    </div>
                    {change28 != null && (
                      <div>
                        <div
                          style={{
                            fontFamily: D.disp,
                            fontSize: 22,
                            color: change28 < 0 ? D.green : change28 > 0 ? D.red : D.white,
                            lineHeight: 1,
                          }}
                          data-testid="text-weight-change"
                        >
                          {change28 > 0 ? "+" : ""}
                          {wConv(change28).toFixed(1)} {weightUnit}
                        </div>
                        <div style={{ fontSize: 10, color: D.muted }}>28-day change</div>
                      </div>
                    )}
                  </div>
                </div>
                <Chev open={isOpen("wt")} color={D.green} />
              </div>
              {weight28.hasData ? (
                <InteractiveChart
                  series={[{ color: D.green, data: convertSeriesData(weight28.data), unit: wUnitSuffix }]}
                  labels={weight28.labels}
                  height={130}
                  bufferPct={0.06}
                  activeColor={D.green}
                  testId="chart-weight-28"
                />
              ) : (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setLocation("/body");
                  }}
                  style={{
                    width: "100%",
                    padding: "20px 12px",
                    background: D.card2,
                    border: `1px dashed ${D.border2}`,
                    borderRadius: 12,
                    color: D.muted,
                    fontSize: 12,
                    fontFamily: D.sans,
                  }}
                  data-testid="button-empty-weight"
                >
                  No body-weight entries yet · tap to log
                </button>
              )}
              {weight28.hasData && (
                <div
                  style={{
                    display: "flex",
                    gap: 12,
                    marginTop: 8,
                    justifyContent: "center",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span
                      style={{
                        width: 16,
                        borderTop: `1.5px dashed ${D.green}`,
                        opacity: 0.5,
                      }}
                    />
                    <span style={{ fontSize: 9, color: D.muted }}>Drag to explore</span>
                  </div>
                </div>
              )}
            </div>

            {isOpen("wt") && weight28.hasData && (
              <div
                style={{ borderTop: `1px solid ${D.border}`, padding: 16 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    color: D.muted,
                    textTransform: "uppercase",
                    letterSpacing: 1.2,
                    marginBottom: 4,
                  }}
                >
                  28-Day Trend · Drag to inspect
                </div>
                <div style={{ display: "flex", gap: 12, marginBottom: 10 }}>
                  {[
                    ["—", D.green, "Actual"],
                    ["- -", D.green, "5-day avg"],
                  ].map(([sym, c, l]) => (
                    <div
                      key={l as string}
                      style={{ display: "flex", alignItems: "center", gap: 4 }}
                    >
                      <span style={{ fontSize: 11, color: c as string, opacity: 0.7 }}>
                        {sym as string}
                      </span>
                      <span style={{ fontSize: 9, color: D.muted }}>{l as string}</span>
                    </div>
                  ))}
                </div>
                <InteractiveChart
                  series={[{ color: D.green, data: convertSeriesData(weight28.data), unit: wUnitSuffix }]}
                  labels={weight28.labels}
                  height={160}
                  bufferPct={0.05}
                  showAvg
                  showTrend
                  activeColor={D.green}
                  testId="chart-weight-detail"
                />

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 8,
                    marginTop: 14,
                  }}
                >
                  <StatTile
                    k="Start"
                    v={`${wConv(startWeight28!).toFixed(1)} ${weightUnit}`}
                    color={D.white}
                    testId="stat-start"
                  />
                  <StatTile
                    k="Current"
                    v={`${wConv(latestWeight!).toFixed(1)} ${weightUnit}`}
                    color={D.green}
                    testId="stat-current"
                  />
                  <StatTile
                    k={change28! < 0 ? "Lost" : change28! > 0 ? "Gained" : "Flat"}
                    v={`${wConv(Math.abs(change28!)).toFixed(1)} ${weightUnit}`}
                    color={change28! < 0 ? D.green : change28! > 0 ? D.red : D.white}
                    testId="stat-delta"
                  />
                  <StatTile
                    k="Avg/day"
                    v={`${avgPerDay! > 0 ? "+" : ""}${wConv(avgPerDay!).toFixed(2)} ${weightUnit}`}
                    color={avgPerDay! < 0 ? D.green : avgPerDay! > 0 ? D.red : D.white}
                    testId="stat-avg"
                  />
                  <StatTile
                    k="Proj 30-day"
                    v={proj30 != null ? `${wConv(proj30).toFixed(1)} ${weightUnit}` : "—"}
                    color={D.teal}
                    testId="stat-proj"
                  />
                  <StatTile
                    k="Goal"
                    v={
                      profile?.targetWeightLb
                        ? `${wConv(profile.targetWeightLb).toFixed(1)} ${weightUnit}`
                        : "Not set"
                    }
                    color={D.volt}
                    testId="stat-goal"
                  />
                  <StatTile
                    k="Fat %"
                    v={latestBfPct != null ? `${latestBfPct.toFixed(1)}%` : "—"}
                    color={D.white}
                    testId="stat-bf"
                  />
                  <StatTile
                    k="Lean Mass"
                    v={leanMass != null ? `${wConv(leanMass).toFixed(1)} ${weightUnit}` : "—"}
                    color={D.blue}
                    testId="stat-lean"
                  />
                </div>

                {composition && (composition.fatDelta != null || composition.leanDelta != null) && (
                  <div style={{ marginTop: 14 }}>
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: D.muted,
                        textTransform: "uppercase",
                        letterSpacing: 1.2,
                        marginBottom: 10,
                      }}
                    >
                      Composition Change
                    </div>
                    {[
                      composition.fatDelta != null && {
                        label: composition.fatDelta < 0 ? "Fat Lost" : "Fat Gained",
                        val: `${composition.fatDelta > 0 ? "+" : ""}${wConv(composition.fatDelta).toFixed(1)} ${weightUnit}`,
                        pct: Math.min(1, Math.abs(composition.fatDelta) / 10),
                        color: composition.fatDelta < 0 ? D.green : D.red,
                      },
                      composition.leanDelta != null && {
                        label: composition.leanDelta >= 0 ? "Muscle Gained" : "Muscle Lost",
                        val: `${composition.leanDelta > 0 ? "+" : ""}${wConv(composition.leanDelta).toFixed(1)} ${weightUnit}`,
                        pct: Math.min(1, Math.abs(composition.leanDelta) / 10),
                        color: composition.leanDelta >= 0 ? D.blue : D.red,
                      },
                      composition.waterDelta != null && {
                        label: "Water %",
                        val: `${composition.waterDelta > 0 ? "+" : ""}${composition.waterDelta}%`,
                        pct: Math.min(1, Math.abs(composition.waterDelta) / 10),
                        color: D.purple,
                      },
                    ]
                      .filter(Boolean)
                      .map((r: any) => (
                        <div key={r.label} style={{ marginBottom: 10 }}>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              marginBottom: 4,
                            }}
                          >
                            <span style={{ fontSize: 12, color: D.soft }}>{r.label}</span>
                            <span
                              style={{ fontSize: 12, fontWeight: 700, color: r.color }}
                            >
                              {r.val}
                            </span>
                          </div>
                          <div
                            style={{
                              height: 6,
                              background: D.border2,
                              borderRadius: 3,
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                height: "100%",
                                width: `${r.pct * 100}%`,
                                background: r.color,
                                borderRadius: 3,
                                boxShadow: `0 0 8px ${tint(r.color, 31)}`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </ProgCard>

          {/* ══ REPORT CARD + STREAK ════════════════════════════ */}
          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            {/* Report Card */}
            <ProgCard
              accent={D.volt}
              open={isOpen("rc")}
              onToggle={() => toggle("rc")}
              testId="card-report"
              style={{ flex: 1 }}
            >
              <div style={{ padding: 14 }}>
                <div
                  style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}
                >
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.volt,
                      textTransform: "uppercase",
                      letterSpacing: 1,
                    }}
                  >
                    Report Card
                  </div>
                  <Chev open={isOpen("rc")} color={D.volt} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Arc270
                    pct={(reportCard?.overallScore ?? 0) / 100}
                    color={D.volt}
                    size={72}
                    sw={6}
                    label={reportCard?.overallGrade || "—"}
                    sub={
                      reportCard?.overallScore != null
                        ? `${reportCard.overallScore}%`
                        : "n/a"
                    }
                  />
                  <div>
                    <div
                      style={{ fontSize: 12, fontWeight: 700, color: D.white, marginBottom: 3 }}
                    >
                      Last Week
                    </div>
                    <div style={{ fontSize: 11, color: D.muted }}>
                      {reportCard
                        ? `${reportCard.workouts} of ${reportCard.expectedWorkouts} sessions`
                        : "No data"}
                    </div>
                  </div>
                </div>
              </div>
              {isOpen("rc") && (
                <div
                  style={{ borderTop: `1px solid ${D.border}`, padding: 14 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.muted,
                      textTransform: "uppercase",
                      letterSpacing: 1,
                      marginBottom: 8,
                    }}
                  >
                    This Week's Marks
                  </div>
                  {reportCard ? (
                    [
                      [
                        "Workouts",
                        `${reportCard.workouts}/${reportCard.expectedWorkouts}`,
                        `${reportCard.adherenceRate}%`,
                        D.volt,
                      ],
                      [
                        "Volume",
                        `${fmt(Math.round(wConv(reportCard.totalVolume)))} ${weightUnit}`,
                        reportCard.volumeChange !== 0
                          ? `${reportCard.volumeChange > 0 ? "↑" : "↓"}${Math.abs(reportCard.volumeChange)}%`
                          : "—",
                        reportCard.volumeChange >= 0 ? D.blue : D.red,
                      ],
                      [
                        "Set completion",
                        `${reportCard.setCompletionRate}%`,
                        reportCard.completionGrade,
                        D.green,
                      ],
                      [
                        "Weight change",
                        reportCard.weightChange != null
                          ? `${reportCard.weightChange > 0 ? "+" : ""}${wConv(reportCard.weightChange).toFixed(1)} ${weightUnit}`
                          : "—",
                        "",
                        reportCard.weightChange != null && reportCard.weightChange < 0
                          ? D.green
                          : D.orange,
                      ],
                    ].map(([l, v, d, c]) => (
                      <div
                        key={l as string}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "7px 0",
                          borderBottom: `1px solid ${D.border}`,
                        }}
                      >
                        <span style={{ fontSize: 11, color: D.soft }}>{l as string}</span>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: D.white }}>
                            {v as string}
                          </span>
                          {d ? (
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 700,
                                color: c as string,
                              }}
                            >
                              {d as string}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: 11, color: D.muted, padding: "8px 0" }}>
                      Log a workout to generate a report card.
                    </div>
                  )}
                  <button
                    onClick={() => setLocation("/report-card")}
                    style={{
                      marginTop: 10,
                      width: "100%",
                      background: "transparent",
                      border: `1px solid ${tint(D.volt, 21)}`,
                      borderRadius: 10,
                      padding: "8px 0",
                      color: D.volt,
                      fontFamily: D.sans,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: 0.5,
                      cursor: "pointer",
                      textTransform: "uppercase",
                    }}
                    data-testid="button-open-report"
                  >
                    Full report →
                  </button>
                </div>
              )}
            </ProgCard>

            {/* Streak */}
            <ProgCard
              accent={D.orange}
              open={isOpen("ch")}
              onToggle={() => toggle("ch")}
              testId="card-streak"
              style={{ flex: 1 }}
            >
              <div style={{ padding: 14 }}>
                <div
                  style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}
                >
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.orange,
                      textTransform: "uppercase",
                      letterSpacing: 1,
                    }}
                  >
                    30-Day Activity
                  </div>
                  <Chev open={isOpen("ch")} color={D.orange} />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Arc270
                    pct={streakDays30 / 30}
                    color={D.orange}
                    size={72}
                    sw={6}
                    label={streakDays30}
                    sub="/ 30"
                  />
                  <div>
                    <div
                      style={{ fontSize: 12, fontWeight: 700, color: D.white, marginBottom: 3 }}
                    >
                      {adherence?.currentStreak ?? 0}-week streak
                    </div>
                    <div style={{ fontSize: 11, color: D.muted }}>
                      Best: {adherence?.longestStreak ?? 0} wks
                    </div>
                  </div>
                </div>
              </div>
              {isOpen("ch") && (
                <div
                  style={{ borderTop: `1px solid ${D.border}`, padding: 14 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.muted,
                      textTransform: "uppercase",
                      letterSpacing: 1,
                      marginBottom: 8,
                    }}
                  >
                    Last 30 Days
                  </div>
                  <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                    {last30.map((iso, i) => {
                      const trained = workoutDaySet.has(iso);
                      return (
                        <div
                          key={iso}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 7,
                            background: trained ? D.orange : D.border2,
                            border: `1px solid ${trained ? D.orange : D.border}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                          data-testid={`day-${i}`}
                        >
                          {trained ? (
                            <svg
                              width={10}
                              height={10}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke={D.bg}
                              strokeWidth={3}
                              strokeLinecap="round"
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          ) : (
                            <span style={{ fontSize: 8, color: D.muted }}>
                              {new Date(iso + "T00:00:00").getDate()}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div
                    style={{
                      marginTop: 12,
                      padding: 10,
                      background: D.card2,
                      borderRadius: 10,
                      border: `1px solid ${D.border2}`,
                    }}
                  >
                    <div style={{ fontSize: 11, color: D.soft, lineHeight: 1.6 }}>
                      Filled tiles are days you logged training. Aim for {Math.max(streakDays30 + 5, 20)} of 30 to keep momentum.
                    </div>
                  </div>
                </div>
              )}
            </ProgCard>
          </div>

          {/* ══ RECOMP QUEST ═════════════════════════════════════ */}
          <ProgCard
            accent={D.green}
            open={isOpen("rq")}
            onToggle={() => toggle("rq")}
            testId="card-recomp"
            style={{ marginBottom: 20 }}
          >
            <div style={{ padding: 16 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.green,
                      textTransform: "uppercase",
                      letterSpacing: 1.2,
                      marginBottom: 4,
                    }}
                  >
                    Recomp Quest
                    {recompStats?.recompLevel ? ` · Lv ${recompStats.recompLevel}` : ""}
                  </div>
                  <div style={{ fontFamily: D.disp, fontSize: 26, letterSpacing: 0.5 }}>
                    {profile?.goalSubType === "gain_muscle"
                      ? "Build Muscle"
                      : profile?.goalSubType === "lose_weight"
                      ? "Cut Weight"
                      : "Body Recomp"}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    style={{ fontFamily: D.disp, fontSize: 28, color: D.green }}
                    data-testid="text-recomp-pct"
                  >
                    {recompPct != null ? `${Math.round(recompPct * 100)}%` : "—"}
                  </div>
                  <Chev open={isOpen("rq")} color={D.green} />
                </div>
              </div>
              <div
                style={{
                  position: "relative",
                  height: 8,
                  background: D.border2,
                  borderRadius: 4,
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${(recompPct ?? 0) * 100}%`,
                    borderRadius: 4,
                    background: `linear-gradient(90deg,${tint(D.green, 50)},${D.green})`,
                    boxShadow: `0 0 10px ${tint(D.green, 31)}`,
                  }}
                />
                {[25, 50, 75].map((p) => (
                  <div
                    key={p}
                    style={{
                      position: "absolute",
                      top: "50%",
                      left: `${p}%`,
                      transform: "translate(-50%,-50%)",
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      background: (recompPct ?? 0) * 100 >= p ? D.green : D.border2,
                      border: `2px solid ${D.bg}`,
                    }}
                  />
                ))}
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {[
                  {
                    l: "Fat",
                    v:
                      composition?.fatDelta != null
                        ? `${composition.fatDelta > 0 ? "+" : ""}${wConv(composition.fatDelta).toFixed(1)} ${weightUnit}`
                        : "—",
                    c: composition?.fatDelta != null && composition.fatDelta < 0 ? D.green : D.muted,
                  },
                  {
                    l: "Muscle",
                    v:
                      composition?.leanDelta != null
                        ? `${composition.leanDelta > 0 ? "+" : ""}${wConv(composition.leanDelta).toFixed(1)} ${weightUnit}`
                        : "—",
                    c:
                      composition?.leanDelta != null && composition.leanDelta >= 0 ? D.blue : D.muted,
                  },
                  {
                    l: "Workouts",
                    v: recompStats?.workoutCount ?? totalSessions,
                    c: D.orange,
                  },
                ].map((s) => (
                  <div
                    key={s.l}
                    style={{
                      flex: 1,
                      background: D.card2,
                      border: `1px solid ${D.border2}`,
                      borderRadius: 10,
                      padding: "10px 8px",
                      textAlign: "center",
                    }}
                  >
                    <div style={{ fontFamily: D.disp, fontSize: 20, color: s.c }}>{s.v}</div>
                    <div
                      style={{
                        fontSize: 9,
                        color: D.muted,
                        textTransform: "uppercase",
                        letterSpacing: 0.7,
                        marginTop: 2,
                      }}
                    >
                      {s.l}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {isOpen("rq") && (
              <div
                style={{ borderTop: `1px solid ${D.border}`, padding: 16 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    color: D.muted,
                    textTransform: "uppercase",
                    letterSpacing: 1.2,
                    marginBottom: 8,
                  }}
                >
                  Weight Trend · Drag to inspect
                </div>
                {recompTrend ? (
                  <InteractiveChart
                    series={[{ color: D.green, data: convertSeriesData(recompTrend.data), unit: wUnitSuffix }]}
                    labels={recompTrend.labels}
                    height={130}
                    bufferPct={0.06}
                    showTrend
                    activeColor={D.green}
                    testId="chart-recomp"
                  />
                ) : (
                  <div
                    style={{
                      padding: "20px 12px",
                      border: `1px dashed ${D.border2}`,
                      borderRadius: 10,
                      textAlign: "center",
                      color: D.muted,
                      fontSize: 11,
                    }}
                  >
                    Need at least 2 recomp snapshots to plot a trend.
                  </div>
                )}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 8,
                    marginTop: 14,
                  }}
                >
                  <StatTile
                    k="Start BF%"
                    v={
                      composition?.first?.fatMassLb && composition.first.weightLb
                        ? `${((composition.first.fatMassLb / composition.first.weightLb) * 100).toFixed(1)}%`
                        : "—"
                    }
                    color={D.white}
                  />
                  <StatTile
                    k="Current BF%"
                    v={latestBfPct != null ? `${latestBfPct.toFixed(1)}%` : "—"}
                    color={D.white}
                  />
                  <StatTile
                    k="Lean Start"
                    v={
                      composition?.first?.leanMassLb
                        ? `${wConv(composition.first.leanMassLb).toFixed(1)} ${weightUnit}`
                        : "—"
                    }
                    color={D.white}
                  />
                  <StatTile
                    k="Lean Now"
                    v={
                      composition?.last?.leanMassLb
                        ? `${wConv(composition.last.leanMassLb).toFixed(1)} ${weightUnit}`
                        : leanMass != null
                        ? `${wConv(leanMass).toFixed(1)} ${weightUnit}`
                        : "—"
                    }
                    color={D.white}
                  />
                  <StatTile
                    k="Rate/wk"
                    v={
                      avgPerDay != null
                        ? `${wConv(avgPerDay * 7).toFixed(1)} ${weightUnit}`
                        : "—"
                    }
                    color={
                      avgPerDay != null && avgPerDay < 0 ? D.green : D.white
                    }
                  />
                  <StatTile
                    k="Goal"
                    v={
                      profile?.targetWeightLb
                        ? `${wConv(profile.targetWeightLb).toFixed(1)} ${weightUnit}`
                        : "Not set"
                    }
                    color={D.volt}
                  />
                </div>
                <button
                  onClick={() => setLocation("/recomp")}
                  style={{
                    marginTop: 12,
                    width: "100%",
                    background: "transparent",
                    border: `1px solid ${tint(D.green, 21)}`,
                    borderRadius: 10,
                    padding: "10px 0",
                    color: D.green,
                    fontFamily: D.sans,
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 0.5,
                    cursor: "pointer",
                    textTransform: "uppercase",
                  }}
                  data-testid="button-open-recomp"
                >
                  Open Recomp Quest →
                </button>
              </div>
            )}
          </ProgCard>

          {/* ══ NUTRITION ═══════════════════════════════════════ */}
          <SectionTitle>NUTRITION</SectionTitle>
          <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
            {[
              {
                l: "Protein",
                v: todayMacros.protein,
                g: profile?.recommendedProteinG ?? 0,
                c: D.blue,
                id: "prot",
                hist: macroHistory7.protein,
              },
              {
                l: "Carbs",
                v: todayMacros.carbs,
                g: profile?.recommendedCarbsG ?? 0,
                c: D.orange,
                id: "carb",
                hist: macroHistory7.carbs,
              },
              {
                l: "Fat",
                v: todayMacros.fat,
                g: profile?.recommendedFatG ?? 0,
                c: D.purple,
                id: "fat",
                hist: macroHistory7.fat,
              },
            ].map((m) => {
              const hasGoal = m.g > 0;
              const pct = hasGoal ? Math.min(1, m.v / m.g) : 0;
              const opn = isOpen(m.id);
              const histAvg = m.hist.length
                ? Math.round(m.hist.reduce((a, b) => a + b, 0) / m.hist.length)
                : 0;
              return (
                <ProgCard
                  key={m.id}
                  accent={m.c}
                  open={opn}
                  onToggle={() => toggle(m.id)}
                  testId={`card-${m.id}`}
                  style={{ flex: 1, borderRadius: 16 }}
                >
                  <div style={{ padding: 12 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 6,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          color: m.c,
                          textTransform: "uppercase",
                          letterSpacing: 1,
                        }}
                      >
                        {m.l}
                      </div>
                      <Chev open={opn} color={m.c} />
                    </div>
                    <div
                      style={{
                        fontFamily: D.disp,
                        fontSize: 26,
                        color: m.c,
                        lineHeight: 1,
                        marginBottom: 2,
                      }}
                      data-testid={`macro-${m.id}-cur`}
                    >
                      {m.v}g
                    </div>
                    <div style={{ fontSize: 9, color: D.muted, marginBottom: 8 }}>
                      {hasGoal ? `of ${m.g}g goal` : "set goal"}
                    </div>
                    <Arc270
                      pct={pct}
                      color={m.c}
                      size={56}
                      sw={5}
                      label={hasGoal ? `${Math.round(pct * 100)}%` : "—"}
                    />
                  </div>
                  {opn && (
                    <div
                      style={{ borderTop: `1px solid ${D.border}`, padding: 12 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          color: D.muted,
                          textTransform: "uppercase",
                          letterSpacing: 1,
                          marginBottom: 6,
                        }}
                      >
                        7-Day History
                      </div>
                      {m.hist.some((v) => v > 0) ? (
                        <InteractiveChart
                          series={[{ color: m.c, data: m.hist, unit: "g" }]}
                          labels={macroHistory7.labels}
                          height={90}
                          bufferPct={0.15}
                          activeColor={m.c}
                          testId={`chart-${m.id}-7`}
                        />
                      ) : (
                        <div
                          style={{
                            fontSize: 11,
                            color: D.muted,
                            padding: 10,
                            textAlign: "center",
                            border: `1px dashed ${D.border2}`,
                            borderRadius: 8,
                          }}
                        >
                          No nutrition logs yet
                        </div>
                      )}
                      {[
                        ["Today", `${m.v}g`, m.c],
                        ["Target", hasGoal ? `${m.g}g` : "—", D.off],
                        [
                          "Remaining",
                          hasGoal ? `${m.g - m.v >= 0 ? "+" : ""}${m.g - m.v}g` : "—",
                          hasGoal && m.g - m.v >= 0 ? D.green : D.red,
                        ],
                        ["7-day avg", `${histAvg}g`, D.soft],
                      ].map(([l, v, c]) => (
                        <div
                          key={l as string}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            padding: "6px 0",
                            borderBottom: `1px solid ${D.border}`,
                          }}
                        >
                          <span style={{ fontSize: 11, color: D.muted }}>{l as string}</span>
                          <span
                            style={{ fontSize: 12, fontWeight: 700, color: c as string }}
                          >
                            {v as string}
                          </span>
                        </div>
                      ))}
                      <button
                        onClick={() => setLocation("/nutrition")}
                        style={{
                          marginTop: 10,
                          width: "100%",
                          background: "transparent",
                          border: `1px solid ${tint(m.c, 21)}`,
                          borderRadius: 10,
                          padding: "8px 0",
                          color: m.c,
                          fontFamily: D.sans,
                          fontSize: 10,
                          fontWeight: 700,
                          letterSpacing: 0.5,
                          cursor: "pointer",
                          textTransform: "uppercase",
                        }}
                        data-testid={`button-open-nutrition-${m.id}`}
                      >
                        Log meal →
                      </button>
                    </div>
                  )}
                </ProgCard>
              );
            })}
          </div>

          {/* ══ ANALYTICS ════════════════════════════════════════ */}
          <SectionTitle>ANALYTICS</SectionTitle>
          <div
            style={{
              display: "flex",
              background: D.card,
              border: `1px solid ${D.border}`,
              borderRadius: 14,
              overflow: "hidden",
              marginBottom: 12,
            }}
            data-testid="tabs-analytics"
          >
            {[
              { id: "volume", l: "Volume" },
              { id: "strength", l: "Strength" },
              { id: "comparison", l: "Compare" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setChartTab(t.id as any)}
                style={{
                  flex: 1,
                  height: 42,
                  background: chartTab === t.id ? D.volt : "transparent",
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: 0.3,
                  color: chartTab === t.id ? D.bg : D.muted,
                  transition: "background .15s",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: D.sans,
                }}
                data-testid={`tab-${t.id}`}
              >
                {t.l}
              </button>
            ))}
          </div>

          {chartTab === "volume" && (
            <ProgCard
              accent={D.volt}
              open={isOpen("vol")}
              onToggle={() => toggle("vol")}
              testId="card-volume"
              style={{ marginBottom: 12 }}
            >
              <div style={{ padding: 16 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    marginBottom: 12,
                  }}
                >
                  <div>
                    <div style={{ fontFamily: D.disp, fontSize: 22, letterSpacing: 0.5 }}>
                      Volume Progression
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: D.muted,
                        marginTop: 1,
                        textTransform: "uppercase",
                        letterSpacing: 0.8,
                      }}
                    >
                      {weightUnit} lifted per week · drag to inspect
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {volPctChange != null && (
                      <div
                        style={{
                          background: tint(volPctChange >= 0 ? D.green : D.red, 9),
                          border: `1px solid ${tint(volPctChange >= 0 ? D.green : D.red, 16)}`,
                          borderRadius: 20,
                          padding: "4px 10px",
                          fontSize: 9,
                          fontWeight: 700,
                          color: volPctChange >= 0 ? D.green : D.red,
                        }}
                        data-testid="badge-vol-change"
                      >
                        {volPctChange >= 0 ? "+" : ""}
                        {volPctChange}% {volPctChange >= 0 ? "↑" : "↓"}
                      </div>
                    )}
                    <Chev open={isOpen("vol")} color={D.volt} />
                  </div>
                </div>
                <InteractiveChart
                  series={[{ color: D.volt, data: volTotalSeries, unit: "" }]}
                  labels={volLabels}
                  height={160}
                  bufferPct={0.1}
                  showTrend
                  activeColor={D.volt}
                  testId="chart-vol-total"
                />
              </div>
              {isOpen("vol") && (
                <div
                  style={{ borderTop: `1px solid ${D.border}`, padding: 16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.muted,
                      textTransform: "uppercase",
                      letterSpacing: 1.2,
                      marginBottom: 8,
                    }}
                  >
                    By Muscle Group · Drag to inspect
                  </div>
                  <InteractiveChart
                    series={volSeries}
                    labels={volLabels}
                    height={200}
                    bufferPct={0.12}
                    activeColor={D.volt}
                    testId="chart-vol-muscle"
                  />
                  <div
                    style={{
                      display: "flex",
                      gap: 6,
                      overflowX: "auto",
                      marginTop: 12,
                      paddingBottom: 2,
                    }}
                  >
                    {MUSCLES_KEY.map((m) => {
                      const sel = volMuscle === m.label;
                      const dim = volMuscle && !sel;
                      return (
                        <button
                          key={m.label}
                          onClick={() => setVolMuscle(sel ? null : m.label)}
                          style={{
                            flexShrink: 0,
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "5px 12px",
                            borderRadius: 20,
                            background: sel ? tint(m.color, 13) : "transparent",
                            border: `1px solid ${sel ? tint(m.color, 31) : D.border2}`,
                            opacity: dim ? 0.35 : 1,
                            cursor: "pointer",
                            fontFamily: D.sans,
                          }}
                          data-testid={`filter-${m.key}`}
                        >
                          <div
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: "50%",
                              background: m.color,
                            }}
                          />
                          <span style={{ fontSize: 10, fontWeight: 700, color: m.color }}>
                            {m.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ marginTop: 14 }}>
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: D.muted,
                        textTransform: "uppercase",
                        letterSpacing: 1.2,
                        marginBottom: 8,
                      }}
                    >
                      Recent Weeks
                    </div>
                    {weeklyVolBars.map((w, i) => {
                      const prev = volumeLast8[volumeLast8.length - 2 - i];
                      const delta = prev && prev.volume > 0
                        ? Math.round(((w.volume - prev.volume) / prev.volume) * 100)
                        : null;
                      return (
                        <div
                          key={w.week}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "8px 0",
                            borderBottom: `1px solid ${D.border}`,
                          }}
                        >
                          <span style={{ fontSize: 11, color: D.soft, width: 50 }}>
                            {monthDay(w.week)}
                          </span>
                          <div
                            style={{
                              flex: 1,
                              height: 5,
                              background: D.border2,
                              borderRadius: 3,
                              overflow: "hidden",
                              margin: "0 12px",
                            }}
                          >
                            <div
                              style={{
                                height: "100%",
                                width: `${(w.volume / maxWeekVol) * 100}%`,
                                background: D.volt,
                                borderRadius: 3,
                              }}
                            />
                          </div>
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: D.white,
                              width: 50,
                              textAlign: "right",
                            }}
                          >
                            {fmt(w.volume)}
                          </span>
                          {delta != null && (
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 700,
                                color: delta >= 0 ? D.green : D.red,
                                width: 36,
                                textAlign: "right",
                              }}
                            >
                              {delta >= 0 ? "+" : ""}
                              {delta}%
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => setLocation("/volume")}
                    style={{
                      marginTop: 12,
                      width: "100%",
                      background: "transparent",
                      border: `1px solid ${tint(D.volt, 21)}`,
                      borderRadius: 10,
                      padding: "10px 0",
                      color: D.volt,
                      fontFamily: D.sans,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: 0.5,
                      cursor: "pointer",
                      textTransform: "uppercase",
                    }}
                    data-testid="button-open-volume"
                  >
                    Open Volume Detail →
                  </button>
                </div>
              )}
            </ProgCard>
          )}

          {chartTab === "strength" && (
            <ProgCard
              accent={activeLift?.color || D.volt}
              open={isOpen("str")}
              onToggle={() => toggle("str")}
              testId="card-strength"
              style={{ marginBottom: 12 }}
            >
              <div style={{ padding: 16 }}>
                {liftsList.length === 0 ? (
                  <div
                    style={{
                      padding: "30px 16px",
                      textAlign: "center",
                      color: D.muted,
                      fontSize: 12,
                    }}
                  >
                    Log a few sessions to chart e1RM progression.
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        overflowX: "auto",
                        marginBottom: 14,
                        paddingBottom: 2,
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {liftsList.map((l, i) => (
                        <button
                          key={l.key}
                          onClick={() => setStrLiftIdx(i)}
                          style={{
                            flexShrink: 0,
                            padding: "6px 14px",
                            borderRadius: 20,
                            background: strSafeIdx === i ? l.color : D.card2,
                            border: `1px solid ${strSafeIdx === i ? l.color : D.border2}`,
                            fontSize: 11,
                            fontWeight: 700,
                            color: strSafeIdx === i ? D.bg : D.muted,
                            transition: "all .15s",
                            cursor: "pointer",
                            fontFamily: D.sans,
                          }}
                          data-testid={`lift-${i}`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 12,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontFamily: D.disp,
                            fontSize: 34,
                            color: activeLift!.color,
                            lineHeight: 1,
                          }}
                          data-testid="text-active-lift"
                        >
                          {wConv(activeLift!.data[activeLift!.data.length - 1] ?? 0).toFixed(weightUnit === "kg" ? 1 : 0)} {weightUnit}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: D.muted,
                            marginTop: 2,
                            textTransform: "uppercase",
                            letterSpacing: 0.8,
                          }}
                        >
                          e1RM · drag to inspect
                        </div>
                      </div>
                      {(() => {
                        const delta = activeLift!.data[activeLift!.data.length - 1] - activeLift!.data[0];
                        return (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <div
                              style={{
                                background: tint(delta >= 0 ? D.green : D.red, 9),
                                border: `1px solid ${tint(delta >= 0 ? D.green : D.red, 16)}`,
                                borderRadius: 10,
                                padding: "4px 12px",
                                fontSize: 12,
                                fontWeight: 700,
                                color: delta >= 0 ? D.green : D.red,
                              }}
                            >
                              {delta >= 0 ? "+" : ""}
                              {wConv(delta).toFixed(weightUnit === "kg" ? 1 : 0)} {weightUnit}
                            </div>
                            <Chev open={isOpen("str")} color={activeLift!.color} />
                          </div>
                        );
                      })()}
                    </div>
                    <InteractiveChart
                      series={[{ color: activeLift!.color, data: convertSeriesData(activeLift!.data), unit: wUnitSuffix }]}
                      labels={activeLift!.labels}
                      height={160}
                      bufferPct={0.1}
                      showTrend
                      activeColor={activeLift!.color}
                      testId="chart-strength"
                    />
                  </>
                )}
              </div>
              {isOpen("str") && liftsList.length > 0 && (
                <div
                  style={{ borderTop: `1px solid ${D.border}`, padding: 16 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      color: D.muted,
                      textTransform: "uppercase",
                      letterSpacing: 1.2,
                      marginBottom: 12,
                    }}
                  >
                    All Lifts
                  </div>
                  {liftsList.map((l) => {
                    const delta = l.data[l.data.length - 1] - l.data[0];
                    return (
                      <div key={l.key} style={{ marginBottom: 16 }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginBottom: 6,
                          }}
                        >
                          <span style={{ fontSize: 12, fontWeight: 700, color: D.white }}>
                            {l.label}
                          </span>
                          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                            <span
                              style={{ fontFamily: D.disp, fontSize: 18, color: l.color }}
                            >
                              {wConv(l.data[l.data.length - 1] ?? 0).toFixed(weightUnit === "kg" ? 1 : 0)} {weightUnit}
                            </span>
                            <span
                              style={{
                                fontSize: 9,
                                fontWeight: 700,
                                color: delta >= 0 ? D.green : D.red,
                              }}
                            >
                              {delta >= 0 ? "+" : ""}
                              {delta}
                            </span>
                          </div>
                        </div>
                        <InteractiveChart
                          series={[{ color: l.color, data: convertSeriesData(l.data), unit: wUnitSuffix }]}
                          labels={l.labels}
                          height={80}
                          bufferPct={0.08}
                          activeColor={l.color}
                          testId={`chart-mini-${l.key}`}
                        />
                      </div>
                    );
                  })}
                  <button
                    onClick={() => setLocation("/records")}
                    style={{
                      marginTop: 4,
                      width: "100%",
                      background: "transparent",
                      border: `1px solid ${tint(D.volt, 21)}`,
                      borderRadius: 10,
                      padding: "10px 0",
                      color: D.volt,
                      fontFamily: D.sans,
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: 0.5,
                      cursor: "pointer",
                      textTransform: "uppercase",
                    }}
                    data-testid="button-open-records"
                  >
                    Open Records →
                  </button>
                </div>
              )}
            </ProgCard>
          )}

          {chartTab === "comparison" && (
            <div
              style={{
                background: D.card,
                border: `1px solid ${D.border}`,
                borderLeft: `3px solid ${D.volt}`,
                borderRadius: 18,
                padding: 16,
                marginBottom: 12,
              }}
              data-testid="card-compare"
            >
              <div
                style={{ fontFamily: D.disp, fontSize: 22, letterSpacing: 0.5, marginBottom: 12 }}
              >
                Progress Comparison
              </div>
              <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
                {[
                  { id: "week", l: "Week" },
                  { id: "month", l: "Month" },
                ].map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setCompPer(p.id as any)}
                    style={{
                      flex: 1,
                      height: 34,
                      borderRadius: 10,
                      background: compPer === p.id ? D.volt : D.card2,
                      fontSize: 11,
                      fontWeight: 700,
                      color: compPer === p.id ? D.bg : D.muted,
                      border: `1px solid ${compPer === p.id ? D.volt : D.border2}`,
                      transition: "all .15s",
                      cursor: "pointer",
                      fontFamily: D.sans,
                    }}
                    data-testid={`compare-${p.id}`}
                  >
                    {p.l}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
                {[
                  { l: "Current", c: D.volt, v: comp.cur },
                  { l: "Prior", c: D.muted, v: comp.pri },
                ].map((p) => (
                  <div
                    key={p.l}
                    style={{
                      flex: 1,
                      background: D.card2,
                      border: `1px solid ${D.border2}`,
                      borderRadius: 12,
                      padding: 12,
                    }}
                    data-testid={`compare-${p.l.toLowerCase()}`}
                  >
                    <div
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        color: D.muted,
                        textTransform: "uppercase",
                        letterSpacing: 1,
                        marginBottom: 4,
                      }}
                    >
                      {p.l}
                    </div>
                    <div
                      style={{
                        fontFamily: D.disp,
                        fontSize: 22,
                        color: p.c,
                        lineHeight: 1,
                      }}
                    >
                      {fmt(Math.round(wConv(p.v.vol)))} {weightUnit}
                    </div>
                    <div style={{ fontSize: 10, color: D.muted, marginTop: 2 }}>
                      total volume
                    </div>
                  </div>
                ))}
              </div>
              {[
                {
                  label: "Total Volume",
                  cur: comp.cur.vol,
                  pri: comp.pri.vol,
                  color: D.blue,
                  f: (v: number) => fmt(v),
                },
                {
                  label: "Sessions",
                  cur: comp.cur.sessions,
                  pri: comp.pri.sessions,
                  color: D.volt,
                  f: (v: number) => `${v}`,
                },
                {
                  label: "Best e1RM",
                  cur: comp.cur.e1rm,
                  pri: comp.pri.e1rm,
                  color: D.purple,
                  f: (v: number) => `${wConv(v).toFixed(weightUnit === "kg" ? 1 : 0)} ${weightUnit}`,
                },
              ].map((row) => {
                const maxV = Math.max(row.cur, row.pri, 1);
                const delta = row.pri > 0
                  ? Math.round(((row.cur - row.pri) / row.pri) * 100)
                  : null;
                return (
                  <div key={row.label} style={{ marginBottom: 16 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 6,
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 700, color: D.white }}>
                        {row.label}
                      </span>
                      {delta != null && (
                        <div
                          style={{
                            background: tint(delta >= 0 ? D.green : D.red, 9),
                            border: `1px solid ${tint(delta >= 0 ? D.green : D.red, 16)}`,
                            borderRadius: 8,
                            padding: "2px 8px",
                            fontSize: 9,
                            fontWeight: 700,
                            color: delta >= 0 ? D.green : D.red,
                          }}
                        >
                          {delta >= 0 ? "+" : ""}
                          {delta}%
                        </div>
                      )}
                    </div>
                    {[
                      {
                        w: (row.cur / maxV) * 100,
                        v: row.f(row.cur),
                        c: row.color,
                        l: "Current",
                      },
                      { w: (row.pri / maxV) * 100, v: row.f(row.pri), c: D.muted, l: "Prior" },
                    ].map((b) => (
                      <div
                        key={b.l}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 5,
                        }}
                      >
                        <div
                          style={{ width: 46, fontSize: 10, color: D.muted, flexShrink: 0 }}
                        >
                          {b.l}
                        </div>
                        <div
                          style={{
                            flex: 1,
                            height: 8,
                            background: D.border2,
                            borderRadius: 4,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              height: "100%",
                              width: `${Math.min(b.w, 100)}%`,
                              background:
                                b.l === "Current"
                                  ? `linear-gradient(90deg,${tint(b.c, 50)},${b.c})`
                                  : b.c,
                              borderRadius: 4,
                              boxShadow:
                                b.l === "Current" ? `0 0 8px ${tint(b.c, 31)}` : "none",
                            }}
                          />
                        </div>
                        <div
                          style={{
                            width: 56,
                            fontSize: 11,
                            fontWeight: 700,
                            color: b.l === "Current" ? D.white : D.muted,
                            textAlign: "right",
                            flexShrink: 0,
                          }}
                        >
                          {b.v}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
