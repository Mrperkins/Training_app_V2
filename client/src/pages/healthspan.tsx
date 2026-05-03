// Task #436 — Redesigned Healthspan / Longevity dashboard.
// Pixel-equivalent of the attached mockup: 430px mobile-first dark layout,
// Bebas Neue + DM Sans, teal #00C8A0 accent, hero w/ Longevity Score,
// sticky tabs, VO₂-derived bio age, Needs Attention list, Programming Bias,
// expandable BioCards w/ sparklines, bottom-sheet log form. All data is
// pulled from /api/healthspan/dashboard, /api/healthspan/programming-bias,
// and /api/profile; manual readings POST to /api/healthspan/manual.
import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const D = {
  bg: "#090909", card: "#111", card2: "#161616",
  border: "#1e1e1e", border2: "#262626",
  volt: "#C8FF00", white: "#fff", off: "#ccc", muted: "#444", soft: "#666",
  red: "#FF453A", orange: "#FF9F0A", blue: "#0A84FF",
  green: "#30D158", purple: "#BF5AF2", teal: "#5AC8FA",
  disp: "'Bebas Neue','Anton',sans-serif",
  sans: "'DM Sans','Helvetica Neue',sans-serif",
};
const HEALTH = "#00C8A0";

type ServerStatus = "optimal" | "warn" | "off" | "unknown";
type UiStatus = "on_target" | "approaching" | "off_target" | null;

interface TrajectoryPoint {
  date: string; value: number; source: string;
  labReportId: number | null; biomarkerPanelId: number | null;
}
interface BiomarkerTarget {
  optimal: number; warn: number; unit: string;
  direction: "higher_better" | "lower_better" | "stable";
  rationale: string;
}
interface TrajectoryCard {
  key: string; label: string; unit: string;
  series: TrajectoryPoint[];
  latest: { date: string; value: number; source: string } | null;
  previous: { date: string; value: number } | null;
  target: BiomarkerTarget | null;
  status: ServerStatus;
  summary: string;
  category: string;
  sourceLabel: string;
  labNormal: string;
  why: string;
  citation: string;
  howToImprove: string[];
  uiDirection: "higher" | "lower";
  tab: "fitness" | "blood" | "body";
}
interface DerivedCard {
  key: string; label: string; value: number | null; unit: string;
  status: ServerStatus; summary: string; rationale: string;
  components: Array<{ key: string; value: number | null; date: string | null }>;
}
interface DashboardResp {
  cards: TrajectoryCard[];
  derived: DerivedCard[];
  programmingChanges: unknown[];
  compositeStatus: ServerStatus;
  missing: { key: string; label: string }[];
}
interface ProgrammingBiasResp {
  active: boolean;
  bias: {
    cardioWeek: {
      zone2SessionsPerWeek: number; zone2MinutesPerSession: number;
      vo2IntervalsPerWeek: number; vo2IntervalProtocol: string;
      rationale: string;
    };
    resistanceBias: {
      preferredLifts: string[]; avoidLifts: string[];
      minHeavyLowerBodySessionsPerWeek: number; rationale: string;
    };
  };
}

const STATUS_META: Record<Exclude<UiStatus, null>, { color: string; short: string }> = {
  on_target:   { color: D.green,  short: "ON TARGET"   },
  approaching: { color: D.orange, short: "APPROACHING" },
  off_target:  { color: D.red,    short: "OFF TARGET"  },
};

function toUiStatus(s: ServerStatus): UiStatus {
  if (s === "optimal") return "on_target";
  if (s === "warn")    return "approaching";
  if (s === "off")     return "off_target";
  return null;
}

function shortDate(d: string | null | undefined): string {
  if (!d) return "";
  const dt = new Date(d + "T00:00:00Z");
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function fmtNum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 100) return String(Math.round(n));
  if (Math.abs(n) >= 10)  return n.toFixed(1);
  return n.toFixed(2);
}

function StatusBadge({ status, small = false }: { status: UiStatus; small?: boolean }) {
  if (!status) return null;
  const m = STATUS_META[status];
  return (
    <div data-testid={`status-badge-${status}`} style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      background: `${m.color}15`, border: `1px solid ${m.color}35`,
      borderRadius: 20, padding: small ? "2px 8px" : "4px 10px", flexShrink: 0,
    }}>
      <div style={{ width: 5, height: 5, borderRadius: "50%", background: m.color }} />
      <span style={{
        fontSize: small ? 8 : 9, fontWeight: 700, color: m.color,
        letterSpacing: 0.8, textTransform: "uppercase",
      }}>{m.short}</span>
    </div>
  );
}

interface SparkPoint { v: number; d: string }
function Spark({ data, color, goal, h = 40, w = 140, inverted = false }: {
  data: SparkPoint[]; color: string; goal?: number | null; h?: number; w?: number; inverted?: boolean;
}) {
  if (!data || data.length < 2) return null;
  const vals = data.map(d => d.v);
  const max = Math.max(...vals, goal || 0) * 1.05;
  const min = Math.min(...vals, goal || 0) * 0.92;
  const W = w, H = h, p = 4;
  const xS = (W - p * 2) / (data.length - 1);
  const yS = (v: number) => p + (max - v) / (max - min || 1) * (H - p * 2);
  const pts = data.map((d, i) => `${p + i * xS},${yS(d.v)}`).join(" ");
  const area = `M${p},${H} ` +
    data.map((d, i) => `L${p + i * xS},${yS(d.v)}`).join(" ") +
    ` L${p + (data.length - 1) * xS},${H} Z`;
  void inverted; // direction baked into goal-line color, not curve
  const gid = `hg${color.replace("#", "")}-${data.length}-${Math.round(W)}`;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stopColor={color} stopOpacity=".22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {goal != null && (
        <line x1={p} x2={W - p} y1={yS(goal)} y2={yS(goal)}
          stroke={D.green} strokeWidth="1" strokeDasharray="4 3" opacity=".45" />
      )}
      <path d={area} fill={`url(#${gid})`} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round"
        style={{ filter: `drop-shadow(0 0 4px ${color}70)` }} />
      {data.map((d, i) => (
        <circle key={i} cx={p + i * xS} cy={yS(d.v)} r={i === data.length - 1 ? 4 : 2}
          fill={i === data.length - 1 ? color : D.bg} stroke={color} strokeWidth="1.5" />
      ))}
    </svg>
  );
}

function getStatusFromRaw(value: number, target: number, direction: "higher" | "lower"): UiStatus {
  if (!value || !target) return null;
  const ratio = direction === "lower" ? value / target : target / value;
  if (ratio <= 1.10) return "on_target";
  if (ratio <= 1.30) return "approaching";
  return "off_target";
}

// ──────────────────────────────────────────────────────────────────────────────
// Card view
// ──────────────────────────────────────────────────────────────────────────────

function BioCard({ card, onLog }: { card: TrajectoryCard; onLog: (c: TrajectoryCard) => void }) {
  const [open, setOpen] = useState(false);
  const ui = toUiStatus(card.status);
  const sm = ui ? STATUS_META[ui] : null;
  const barColor = sm?.color || D.muted;
  const target = card.target?.optimal ?? null;
  const value = card.latest?.value ?? null;
  const dir = card.uiDirection;

  const pctToTarget = value != null && target != null
    ? dir === "lower"
      ? Math.max(0, Math.min(1, target / value))
      : Math.max(0, Math.min(1, value / target))
    : 0;

  const history: SparkPoint[] = card.series.map(p => ({ v: p.value, d: p.date }));
  const lastDate = card.latest?.date ?? null;

  const delta = (() => {
    if (!card.previous || value == null) return null;
    const d = value - card.previous.value;
    if (d === 0) return { text: "0", color: D.muted };
    const good = dir === "lower" ? d < 0 : d > 0;
    const sign = d > 0 ? "+" : "";
    return { text: `${sign}${d.toFixed(1)}`, color: good ? D.green : D.red };
  })();

  return (
    <div data-testid={`bio-card-${card.key}`} style={{
      background: D.card, borderRadius: 18, marginBottom: 10, overflow: "hidden",
      border: `1px solid ${open || ui === "off_target" ? barColor + "28" : D.border}`,
      position: "relative",
    }}>
      <div style={{
        position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
        background: value != null ? barColor : D.border2,
      }} />

      <div onClick={() => setOpen(o => !o)} data-testid={`bio-card-header-${card.key}`} style={{ padding: "14px 16px 14px 18px", cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
              <span style={{ fontSize: 9, fontWeight: 700, color: HEALTH, textTransform: "uppercase", letterSpacing: 1 }}>
                {card.category}
              </span>
              <span style={{ fontSize: 9, color: D.muted }}>·</span>
              <span style={{ fontSize: 9, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 0.8 }}>
                {card.sourceLabel}
              </span>
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: D.white, lineHeight: 1.2, marginBottom: 4 }}>
              {card.label}
            </div>

            {value != null ? (
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
                <span data-testid={`bio-value-${card.key}`} style={{ fontFamily: D.disp, fontSize: 28, color: barColor, lineHeight: 1 }}>
                  {fmtNum(value)}
                </span>
                <span style={{ fontSize: 12, color: D.muted }}>{card.unit}</span>
                {delta && (
                  <span data-testid={`bio-delta-${card.key}`} style={{ fontSize: 11, fontWeight: 700, color: delta.color }}>
                    {delta.text}
                  </span>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: D.muted }}>No reading logged</div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
            {ui && <StatusBadge status={ui} />}
            {target != null && (
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 8, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 0.8 }}>
                  Longevity target
                </div>
                <div style={{ fontFamily: D.disp, fontSize: 14, color: D.muted, lineHeight: 1.2 }}>
                  {dir === "lower" ? "<" : ">"}{fmtNum(target)} {card.unit}
                </div>
              </div>
            )}
          </div>
        </div>

        {value != null && target != null && (
          <div style={{ marginTop: 10 }}>
            <div style={{ height: 4, background: D.border2, borderRadius: 2, overflow: "hidden" }}>
              <div style={{
                height: "100%", borderRadius: 2,
                width: `${pctToTarget * 100}%`,
                background: `linear-gradient(90deg,${barColor}70,${barColor})`,
                boxShadow: `0 0 8px ${barColor}50`,
                transition: "width 1s ease",
              }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
              <span style={{ fontSize: 8, color: D.muted }}>
                {Math.round(pctToTarget * 100)}% to longevity target
              </span>
              {lastDate && (
                <span style={{ fontSize: 8, color: D.muted }}>Last: {shortDate(lastDate)}</span>
              )}
            </div>
          </div>
        )}

        {history.length > 1 && (
          <div style={{ marginTop: 8 }}>
            <Spark data={history} color={barColor} goal={target ?? null}
              h={42} w={340} inverted={dir === "lower"} />
          </div>
        )}
      </div>

      {open && (
        <div data-testid={`bio-detail-${card.key}`} style={{ borderTop: `1px solid ${D.border}`, padding: "14px 18px" }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: HEALTH, textTransform: "uppercase", letterSpacing: 1.1, marginBottom: 5 }}>
              Why This Matters
            </div>
            <div style={{ fontSize: 13, color: D.soft, lineHeight: 1.75 }}>{card.why}</div>
          </div>

          <div style={{
            background: "#0a0f0e", border: `1px solid ${HEALTH}18`,
            borderRadius: 12, padding: "12px 13px", marginBottom: 12,
          }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: HEALTH, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>
              Longevity Target vs Lab "Normal"
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              {[
                { l: "Lab 'normal'",      v: card.labNormal,                                                                  c: D.muted },
                { l: "Longevity optimal", v: target != null ? `${dir === "lower" ? "<" : ">"} ${fmtNum(target)} ${card.unit}` : "—", c: HEALTH },
                { l: "Your value",        v: value != null ? `${fmtNum(value)} ${card.unit}` : "—",                            c: barColor },
              ].map((row, i) => (
                <div key={i} style={{ flex: 1, background: "rgba(0,0,0,.3)", borderRadius: 10, padding: "8px 10px" }}>
                  <div style={{ fontSize: 8, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 0.7, marginBottom: 3 }}>
                    {row.l}
                  </div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: row.c, lineHeight: 1.25 }}>{row.v}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{
            background: "#0a0a0a", border: "1px solid #1a1a1a",
            borderRadius: 10, padding: "8px 11px", marginBottom: 12,
          }}>
            <div style={{ fontSize: 8, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 3 }}>
              Source
            </div>
            <div style={{ fontSize: 10, color: D.muted, lineHeight: 1.5, fontStyle: "italic" }}>
              {card.citation}
            </div>
          </div>

          {card.howToImprove?.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: D.volt, textTransform: "uppercase", letterSpacing: 1, marginBottom: 5 }}>
                How to Improve
              </div>
              {card.howToImprove.map((tip, i) => (
                <div key={i} style={{ display: "flex", gap: 8, marginBottom: 5 }}>
                  <div style={{ width: 4, height: 4, borderRadius: "50%", background: D.volt, flexShrink: 0, marginTop: 5 }} />
                  <div style={{ fontSize: 12, color: D.soft, lineHeight: 1.65 }}>{tip}</div>
                </div>
              ))}
            </div>
          )}

          <button data-testid={`button-log-${card.key}`} onClick={() => onLog(card)} style={{
            width: "100%", height: 40, borderRadius: 11,
            background: `${HEALTH}12`, border: `1px solid ${HEALTH}28`, cursor: "pointer",
            fontSize: 12, fontWeight: 700, color: HEALTH,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            fontFamily: D.sans,
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={HEALTH} strokeWidth="2.5" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Log New Reading
          </button>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Log bottom sheet
// ──────────────────────────────────────────────────────────────────────────────

function LogSheet({ card, onClose }: { card: TrajectoryCard; onClose: () => void }) {
  const { toast } = useToast();
  const [val, setVal] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const target = card.target?.optimal ?? null;
  const dir = card.uiDirection;

  const mut = useMutation({
    mutationFn: async () => {
      const v = parseFloat(val);
      if (!Number.isFinite(v)) throw new Error("Enter a numeric value.");
      return apiRequest("POST", "/api/healthspan/manual", {
        key: card.key, value: v, unit: card.unit, observedDate: date, notes: null,
      });
    },
    onSuccess: () => {
      toast({ title: "Saved", description: `${card.label} reading logged.` });
      queryClient.invalidateQueries({ queryKey: ["/api/healthspan/dashboard"] });
      onClose();
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const previewStatus = val && target != null
    ? getStatusFromRaw(parseFloat(val), target, dir)
    : null;

  return (
    <div data-testid="log-sheet" onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 300,
      background: "rgba(0,0,0,.85)", backdropFilter: "blur(8px)",
      display: "flex", alignItems: "flex-end", fontFamily: D.sans,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        width: "100%", maxWidth: 430, margin: "0 auto",
        background: "#141414", borderRadius: "22px 22px 0 0",
        border: "1px solid #242424", borderBottom: "none",
        padding: "20px 20px 44px", color: D.white,
      }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: "#2a2a2a", margin: "0 auto 16px" }} />

        <div style={{ fontFamily: D.disp, fontSize: 22, letterSpacing: 0.5, marginBottom: 4 }}>
          LOG READING
        </div>
        <div style={{ fontFamily: D.disp, fontSize: 22, color: HEALTH, letterSpacing: 0.5, marginBottom: 16 }}>
          {card.label.toUpperCase()}
        </div>

        {target != null && (
          <div style={{
            background: `${HEALTH}08`, border: `1px solid ${HEALTH}18`,
            borderRadius: 12, padding: "10px 12px", marginBottom: 14,
            display: "flex", justifyContent: "space-between", alignItems: "center",
          }}>
            <span style={{ fontSize: 11, color: D.soft }}>Longevity target</span>
            <span style={{ fontFamily: D.disp, fontSize: 16, color: HEALTH }}>
              {dir === "lower" ? "<" : "≥"}{fmtNum(target)} {card.unit}
            </span>
          </div>
        )}

        <div style={{
          background: D.card, border: `1.5px solid ${HEALTH}30`,
          borderRadius: 16, padding: "16px 18px", marginBottom: 12, textAlign: "center",
        }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 6 }}>
            New Value
          </div>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 8 }}>
            <input data-testid="input-log-value" type="number" value={val} onChange={e => setVal(e.target.value)}
              placeholder="0" autoFocus
              style={{
                background: "none", border: "none", outline: "none", textAlign: "center",
                fontFamily: D.disp, fontSize: 54, color: HEALTH, lineHeight: 1, width: 180,
              }} />
            <span style={{ fontSize: 18, color: D.muted }}>{card.unit}</span>
          </div>
          {previewStatus && (
            <div style={{ marginTop: 10, display: "flex", justifyContent: "center" }}>
              <StatusBadge status={previewStatus} />
            </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 8, marginBottom: 16 }}>
          <div style={{ background: D.card, border: "1px solid #2a2a2a", borderRadius: 12, padding: "10px 12px" }}>
            <div style={{ fontSize: 8, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
              Date
            </div>
            <input data-testid="input-log-date" type="date" value={date} onChange={e => setDate(e.target.value)}
              style={{
                background: "none", border: "none", outline: "none",
                fontSize: 12, color: D.white, fontFamily: D.sans, fontWeight: 600, width: "100%",
                colorScheme: "dark",
              }} />
          </div>
        </div>

        <button data-testid="button-save-reading" onClick={() => mut.mutate()}
          disabled={!val || mut.isPending} style={{
            width: "100%", height: 50, borderRadius: 14,
            background: val && !mut.isPending ? HEALTH : "#1a1a1a",
            border: `1px solid ${val && !mut.isPending ? HEALTH : "#2a2a2a"}`,
            cursor: val && !mut.isPending ? "pointer" : "not-allowed",
            fontFamily: D.disp, fontSize: 18, letterSpacing: 2, color: D.bg,
            boxShadow: val && !mut.isPending ? `0 4px 20px ${HEALTH}35` : "none",
          }}>
          {mut.isPending ? "SAVING…" : "SAVE READING →"}
        </button>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Page
// ──────────────────────────────────────────────────────────────────────────────

type TabId = "overview" | "fitness" | "blood" | "body" | "log";

function calcLongevityScore(cards: TrajectoryCard[]): number | null {
  const withValue = cards.filter(c => c.latest);
  if (withValue.length === 0) return null;
  const total = withValue.reduce((s, c) => {
    const ui = toUiStatus(c.status);
    return s + (ui === "on_target" ? 100 : ui === "approaching" ? 60 : 20);
  }, 0);
  return Math.round(total / withValue.length);
}

export default function HealthspanPage() {
  const [tab, setTab] = useState<TabId>("overview");
  const [logTarget, setLogTarget] = useState<TrajectoryCard | null>(null);

  const dashQuery = useQuery<DashboardResp>({ queryKey: ["/api/healthspan/dashboard"] });
  const biasQuery = useQuery<ProgrammingBiasResp>({ queryKey: ["/api/healthspan/programming-bias"] });
  const profileQuery = useQuery<{ age?: number | null; sex?: string | null } | null>({
    queryKey: ["/api/profile"],
  });

  const cards = dashQuery.data?.cards ?? [];
  const derived = dashQuery.data?.derived ?? [];
  const missing = dashQuery.data?.missing ?? [];
  const chronoAge = profileQuery.data?.age ?? null;

  const longevityScore = useMemo(() => calcLongevityScore(cards), [cards]);
  const scoreColor = longevityScore == null ? D.muted
    : longevityScore >= 80 ? D.green
    : longevityScore >= 55 ? D.orange : D.red;

  const onTargetCt   = cards.filter(c => c.status === "optimal").length;
  const approachCt   = cards.filter(c => c.status === "warn").length;
  const offTargetCt  = cards.filter(c => c.status === "off").length;
  const noDataCt     = missing.length;

  const bioAgeCard = derived.find(d => d.key === "biological_age_vo2");
  const bioAge = bioAgeCard?.value ?? null;
  const vo2Card = cards.find(c => c.key === "vo2max");

  const offTargetCards = cards.filter(c => c.status === "off");

  const tabFor = (c: TrajectoryCard): TabId => c.tab;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=DM+Sans:wght@400;500;600;700&display=swap');
        .healthspan-root, .healthspan-root * { box-sizing: border-box; }
        .healthspan-root button { font-family: 'DM Sans', sans-serif; cursor: pointer; }
        .healthspan-root button:active { transform: scale(.97); }
        .healthspan-root input { font-family: 'DM Sans', sans-serif; }
        .healthspan-root input::-webkit-calendar-picker-indicator { filter: invert(.6); }
      `}</style>

      <div className="healthspan-root" data-testid="page-healthspan" style={{
        maxWidth: 430, margin: "0 auto", minHeight: "100vh",
        background: D.bg, fontFamily: D.sans, color: D.white, paddingBottom: 24,
      }}>

        {/* HERO */}
        <div style={{ position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", inset: 0, background: `
            radial-gradient(ellipse at 15% 0%,#001a16,transparent 55%),
            radial-gradient(ellipse at 85% 65%,#0a1800,transparent 50%),
            linear-gradient(170deg,#001410,#090909)` }} />
          <svg style={{ position: "absolute", inset: 0, opacity: 0.05 }} width="100%" height="100%" viewBox="0 0 430 260" preserveAspectRatio="none">
            {Array.from({ length: 16 }).map((_, i) => (
              <line key={i} x1={i * 34 - 180} y1={0} x2={i * 34 + 200} y2={260}
                stroke={HEALTH} strokeWidth=".8" />
            ))}
          </svg>
          <div style={{
            position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
            background: `linear-gradient(180deg,transparent,${HEALTH},transparent)`,
          }} />

          <div style={{ position: "relative", padding: "32px 20px 22px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16, gap: 12 }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: "#383838", letterSpacing: 1.8, textTransform: "uppercase", marginBottom: 3 }}>
                  Longevity · Attia / Sniderman / Cooper
                </div>
                <div style={{ fontFamily: D.disp, fontSize: 46, color: D.white, letterSpacing: 1.5, lineHeight: 0.88 }}>HEALTH</div>
                <div data-testid="text-hero-title" style={{ fontFamily: D.disp, fontSize: 46, color: HEALTH, letterSpacing: 1.5, lineHeight: 0.88 }}>SPAN</div>
              </div>
              <div data-testid="card-longevity-score" style={{
                background: `${scoreColor}12`, border: `1px solid ${scoreColor}30`,
                borderRadius: 18, padding: "14px 16px", textAlign: "center", marginTop: 8,
              }}>
                <div style={{ fontFamily: D.disp, fontSize: 36, color: scoreColor, lineHeight: 1 }}>
                  {longevityScore ?? "—"}
                </div>
                <div style={{ fontSize: 8, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 0.8, marginTop: 2 }}>
                  Longevity Score
                </div>
                <div style={{ fontSize: 8, fontWeight: 700, color: scoreColor, marginTop: 3 }}>
                  {longevityScore == null ? "NO DATA"
                    : longevityScore >= 80 ? "OPTIMAL"
                    : longevityScore >= 55 ? "PROGRESSING" : "OFF TARGET"}
                </div>
              </div>
            </div>

            <div style={{
              display: "flex", background: "rgba(0,0,0,.45)", backdropFilter: "blur(8px)",
              border: "1px solid #262626", borderRadius: 14, overflow: "hidden",
            }}>
              {[
                { val: onTargetCt,  sub: "On Target",   color: D.green,  testId: "stat-on-target"   },
                { val: approachCt,  sub: "Approaching", color: D.orange, testId: "stat-approaching" },
                { val: offTargetCt, sub: "Off Target",  color: D.red,    testId: "stat-off-target"  },
                { val: noDataCt,    sub: "No Data",     color: D.muted,  testId: "stat-no-data"     },
              ].map((s, i) => (
                <div key={i} data-testid={s.testId} style={{
                  flex: 1, padding: "11px 4px", textAlign: "center",
                  borderRight: i < 3 ? "1px solid #262626" : "none",
                }}>
                  <div style={{ fontFamily: D.disp, fontSize: 22, color: s.color, lineHeight: 1 }}>{s.val}</div>
                  <div style={{ fontSize: 7, fontWeight: 700, color: D.muted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 2 }}>
                    {s.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ABOUT THESE TARGETS */}
        <div style={{
          margin: "14px 20px 0",
          background: "#0a1010", border: `1px solid ${HEALTH}18`,
          borderRadius: 14, padding: "11px 13px",
        }}>
          <div style={{ fontSize: 9, fontWeight: 700, color: HEALTH, textTransform: "uppercase", letterSpacing: 1.1, marginBottom: 4 }}>
            About These Targets
          </div>
          <div style={{ fontSize: 11, color: D.muted, lineHeight: 1.65 }}>
            These are <span style={{ color: HEALTH, fontWeight: 700 }}>longevity-optimal thresholds</span> from
            the cardiometabolic literature (Attia, Sniderman, Cooper Institute) — not standard lab reference ranges.
            Lab "normals" reflect population averages, not optimal biology. Every marker shows both for comparison.
          </div>
        </div>

        {/* TABS */}
        <div style={{
          display: "flex", background: D.card, borderBottom: "1px solid #1e1e1e",
          position: "sticky", top: 0, zIndex: 40, margin: "14px 0 0",
        }}>
          {([
            { id: "overview", l: "Overview" },
            { id: "fitness",  l: "Fitness"  },
            { id: "blood",    l: "Blood Work" },
            { id: "body",     l: "Body" },
            { id: "log",      l: "Log" },
          ] as const).map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`} style={{
              flex: 1, height: 44, border: "none",
              background: tab === t.id ? HEALTH : "transparent",
              fontSize: 10, fontWeight: 700,
              color: tab === t.id ? D.bg : D.muted,
              letterSpacing: 0.3, transition: "all .15s",
            }}>{t.l}</button>
          ))}
        </div>

        {/* LOADING */}
        {dashQuery.isLoading && (
          <div style={{ padding: 30, textAlign: "center", color: D.muted, fontSize: 12 }} data-testid="status-loading">
            Loading trajectory…
          </div>
        )}

        {/* OVERVIEW */}
        {tab === "overview" && !dashQuery.isLoading && (
          <div style={{ padding: "20px 20px 0" }}>
            {bioAge != null && chronoAge != null && (
              <div data-testid="card-bio-age" style={{
                background: `linear-gradient(135deg,${HEALTH}12,${HEALTH}05)`,
                border: `1px solid ${HEALTH}30`, borderRadius: 18,
                padding: 18, marginBottom: 14, position: "relative", overflow: "hidden",
              }}>
                <div style={{
                  position: "absolute", top: 0, left: 0, right: 0, height: 2,
                  background: `linear-gradient(90deg,${HEALTH}80,transparent)`,
                }} />
                <div style={{ fontSize: 9, fontWeight: 700, color: HEALTH, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 6 }}>
                  Biological Age (VO₂-derived)
                </div>
                <div style={{ display: "flex", alignItems: "flex-end", gap: 14, marginBottom: 10, flexWrap: "wrap" }}>
                  <div>
                    <div data-testid="text-bio-age" style={{ fontFamily: D.disp, fontSize: 52, color: HEALTH, lineHeight: 1 }}>
                      {bioAge}
                    </div>
                    <div style={{ fontSize: 11, color: D.muted }}>Biological age (years)</div>
                  </div>
                  <div style={{ paddingBottom: 4 }}>
                    <div style={{ fontFamily: D.disp, fontSize: 28, color: D.muted, lineHeight: 1 }}>vs {chronoAge}</div>
                    <div style={{ fontSize: 11, color: D.muted }}>Chronological age</div>
                  </div>
                  {bioAge < chronoAge && (
                    <div style={{ flex: 1, textAlign: "right", paddingBottom: 4 }}>
                      <div style={{ fontFamily: D.disp, fontSize: 24, color: D.green, lineHeight: 1 }}>
                        −{chronoAge - bioAge} yrs
                      </div>
                      <div style={{ fontSize: 10, color: D.green, fontWeight: 700 }}>younger</div>
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 11, color: D.soft, lineHeight: 1.65, marginBottom: 6 }}>
                  {vo2Card?.latest
                    ? <>Estimated by mapping your VO₂max of {fmtNum(vo2Card.latest.value)} ml/kg/min to the Cooper Institute age-band "Excellent" norms. A {chronoAge}-year-old with this VO₂max performs at the level of a {bioAge}-year-old at the Excellent threshold.</>
                    : bioAgeCard?.summary}
                </div>
                <div style={{ fontSize: 9, color: D.muted, fontStyle: "italic" }}>
                  Not a clinical diagnostic. Reflects cardiorespiratory fitness age only — a robust longevity trajectory marker.
                </div>
              </div>
            )}

            {/* NEEDS ATTENTION */}
            {offTargetCards.length > 0 && (
              <div style={{ marginBottom: 14 }} data-testid="section-needs-attention">
                <div style={{ fontFamily: D.disp, fontSize: 20, letterSpacing: 0.5, marginBottom: 10 }}>
                  NEEDS ATTENTION
                </div>
                {offTargetCards.map(c => {
                  const v = c.latest!.value;
                  const t = c.target!.optimal;
                  const pct = c.uiDirection === "lower"
                    ? `+${Math.round((v / t - 1) * 100)}%`
                    : `−${Math.round((1 - v / t) * 100)}%`;
                  return (
                    <div key={c.key} data-testid={`needs-attention-${c.key}`} onClick={() => setTab(tabFor(c))} style={{
                      background: `${D.red}08`, border: "1px solid rgba(255,69,58,.2)",
                      borderLeft: `3px solid ${D.red}`,
                      borderRadius: 14, padding: "12px 14px", marginBottom: 8, cursor: "pointer",
                      display: "flex", alignItems: "center", gap: 12,
                    }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: D.white, marginBottom: 2 }}>{c.label}</div>
                        <div style={{ fontSize: 11, color: D.muted }}>
                          {fmtNum(v)} {c.unit} → target {c.uiDirection === "lower" ? "<" : "≥"}{fmtNum(t)}
                        </div>
                      </div>
                      <div style={{ fontFamily: D.disp, fontSize: 16, color: D.red }}>{pct}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* PROGRAMMING BIAS */}
            {biasQuery.data && (
              <>
                <div style={{ fontFamily: D.disp, fontSize: 20, letterSpacing: 0.5, marginBottom: 10 }}>
                  PROGRAMMING BIAS
                </div>
                <div data-testid="card-programming-bias" style={{
                  background: D.card, border: `1px solid ${HEALTH}20`,
                  borderRadius: 18, overflow: "hidden", marginBottom: 14, position: "relative",
                }}>
                  <div style={{
                    position: "absolute", top: 0, left: 0, right: 0, height: 2,
                    background: `linear-gradient(90deg,${HEALTH}70,transparent)`,
                  }} />
                  <div style={{ padding: "14px 16px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: D.white }}>
                        {biasQuery.data.active ? "Active on your plan" : "Reference protocol"}
                      </span>
                      <div data-testid="badge-bias-active" style={{
                        background: `${HEALTH}14`, border: `1px solid ${HEALTH}28`,
                        borderRadius: 20, padding: "3px 10px",
                        fontSize: 8, fontWeight: 700, color: HEALTH, letterSpacing: 0.8,
                      }}>{biasQuery.data.active ? "ACTIVE" : "INFO"}</div>
                    </div>
                    {[
                      {
                        label: "Cardio", color: D.teal,
                        val: `${biasQuery.data.bias.cardioWeek.zone2SessionsPerWeek}× Zone 2 (${biasQuery.data.bias.cardioWeek.zone2MinutesPerSession} min at 60–70% HRmax) + ${biasQuery.data.bias.cardioWeek.vo2IntervalsPerWeek}× VO₂max intervals (${biasQuery.data.bias.cardioWeek.vo2IntervalProtocol})`,
                      },
                      {
                        label: "Lifting", color: D.volt,
                        val: `≥${biasQuery.data.bias.resistanceBias.minHeavyLowerBodySessionsPerWeek} heavy lower-body sessions/week. Avoid ${biasQuery.data.bias.resistanceBias.avoidLifts.join(", ")} (spinal loading at end-range).`,
                      },
                      {
                        label: "Rationale", color: D.muted, italic: true,
                        val: biasQuery.data.bias.cardioWeek.rationale,
                      },
                    ].map((r, i, arr) => (
                      <div key={r.label} style={{
                        display: "flex", gap: 10, paddingBottom: i < arr.length - 1 ? 10 : 0,
                        borderBottom: i < arr.length - 1 ? "1px solid #1a1a1a" : "none",
                        marginBottom: i < arr.length - 1 ? 10 : 0,
                      }}>
                        <div style={{ width: 3, borderRadius: 2, background: r.color, flexShrink: 0, opacity: 0.8 }} />
                        <div>
                          <div style={{ fontSize: 9, fontWeight: 700, color: r.color, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 2 }}>
                            {r.label}
                          </div>
                          <div style={{ fontSize: 12, color: r.italic ? D.muted : D.soft, lineHeight: 1.65, fontStyle: r.italic ? "italic" : "normal" }}>
                            {r.val}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* ALL MARKERS */}
            <div style={{ fontFamily: D.disp, fontSize: 20, letterSpacing: 0.5, marginBottom: 10 }}>
              ALL MARKERS
            </div>
            {cards.map(c => {
              const ui = toUiStatus(c.status);
              const color = ui ? STATUS_META[ui].color : D.muted;
              return (
                <div key={c.key} data-testid={`row-marker-${c.key}`} onClick={() => setTab(tabFor(c))} style={{
                  display: "flex", alignItems: "center", gap: 10,
                  padding: "10px 0", borderBottom: "1px solid #1a1a1a", cursor: "pointer",
                }}>
                  <div style={{ width: 3, height: 32, borderRadius: 2, background: c.latest ? color : D.border2, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: D.white }}>{c.label}</div>
                    <div style={{ fontSize: 10, color: D.muted }}>{c.category}</div>
                  </div>
                  {c.latest ? (
                    <>
                      <div style={{ fontFamily: D.disp, fontSize: 18, color, lineHeight: 1 }}>{fmtNum(c.latest.value)}</div>
                      <div style={{ fontSize: 10, color: D.muted, width: 36, textAlign: "right" }}>{c.unit}</div>
                      <StatusBadge status={ui} small />
                    </>
                  ) : (
                    <div style={{ fontSize: 10, fontWeight: 700, color: D.muted }}>No data</div>
                  )}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={D.muted} strokeWidth="2.5" strokeLinecap="round">
                    <path d="M9 18l6-6-6-6" />
                  </svg>
                </div>
              );
            })}
            {missing.map(m => (
              <div key={m.key} data-testid={`row-missing-${m.key}`} onClick={() => setTab("log")} style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "10px 0", borderBottom: "1px solid #1a1a1a", cursor: "pointer",
              }}>
                <div style={{ width: 3, height: 32, borderRadius: 2, background: D.border2, flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: D.white }}>{m.label}</div>
                  <div style={{ fontSize: 10, color: D.muted }}>Add a reading to start tracking</div>
                </div>
                <div style={{ fontSize: 10, fontWeight: 700, color: D.muted }}>No data</div>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={D.muted} strokeWidth="2.5" strokeLinecap="round">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </div>
            ))}
            <div style={{ height: 20 }} />
          </div>
        )}

        {/* FITNESS / BLOOD / BODY */}
        {(tab === "fitness" || tab === "blood" || tab === "body") && !dashQuery.isLoading && (
          <div style={{ padding: "20px 20px 0" }}>
            <div style={{ fontFamily: D.disp, fontSize: 22, letterSpacing: 1, marginBottom: 4 }}>
              {tab === "fitness" ? "AEROBIC & STRENGTH"
                : tab === "blood" ? "BLOOD BIOMARKERS"
                : "BODY COMPOSITION"}
            </div>
            <div style={{ fontSize: 11, color: D.muted, lineHeight: 1.65, marginBottom: 16 }}>
              {tab === "fitness" && "VO₂max is the most powerful fitness-based predictor of longevity. Tap any card for detailed explanations and protocols."}
              {tab === "blood"   && "Lipids, inflammation, and metabolic markers. Each target below is the longevity-optimal value — not the lab reference range. The difference matters."}
              {tab === "body"    && "Structural and metabolic body composition markers. DXA-derived values are the gold standard."}
            </div>
            {cards.filter(c => c.tab === tab).map(c => (
              <BioCard key={c.key} card={c} onLog={setLogTarget} />
            ))}
            {cards.filter(c => c.tab === tab).length === 0 && (
              <div style={{ padding: 20, textAlign: "center", color: D.muted, fontSize: 12 }} data-testid={`empty-${tab}`}>
                No readings in this category yet — head to the Log tab to add one.
              </div>
            )}
            <div style={{ height: 20 }} />
          </div>
        )}

        {/* LOG TAB */}
        {tab === "log" && !dashQuery.isLoading && (
          <div style={{ padding: "20px 20px 0" }}>
            <div style={{ fontFamily: D.disp, fontSize: 22, letterSpacing: 1, marginBottom: 6 }}>
              LOG A READING
            </div>
            <div style={{ fontSize: 11, color: D.muted, lineHeight: 1.65, marginBottom: 16 }}>
              Tap any marker to log a new value. Readings are saved to your trajectory and used to retune your programming.
            </div>
            {[...cards, ...missing.map(m => ({ ...m, asMissing: true } as { key: string; label: string; asMissing: true }))].map(item => {
              const c = (item as { asMissing?: true }).asMissing
                ? null
                : (item as TrajectoryCard);
              const key = (item as { key: string }).key;
              const label = (item as { label: string }).label;
              return (
                <div key={key} data-testid={`log-row-${key}`} onClick={() => {
                  if (c) setLogTarget(c);
                  else {
                    // Synthesize a minimal card so LogSheet can post a manual entry
                    // for a marker that has no history yet.
                    const placeholder: TrajectoryCard = {
                      key, label,
                      unit: KEY_UNIT_HINT[key] || "",
                      series: [], latest: null, previous: null,
                      target: null, status: "unknown", summary: "",
                      category: "Marker", sourceLabel: "",
                      labNormal: "", why: "", citation: "",
                      howToImprove: [], uiDirection: "higher", tab: "blood",
                    };
                    setLogTarget(placeholder);
                  }
                }} style={{
                  background: D.card, border: "1px solid #1e1e1e",
                  borderRadius: 14, padding: "12px 16px", marginBottom: 6,
                  display: "flex", alignItems: "center", gap: 12, cursor: "pointer",
                  position: "relative", overflow: "hidden",
                }}>
                  <div style={{
                    position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
                    background: c?.latest ? HEALTH : D.border2,
                  }} />
                  <div style={{ flex: 1, paddingLeft: 4, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: D.white }}>{label}</div>
                    <div style={{ fontSize: 10, color: D.muted }}>
                      {c?.latest
                        ? `Last: ${fmtNum(c.latest.value)} ${c.unit} · ${shortDate(c.latest.date)}`
                        : "No readings yet"}
                    </div>
                  </div>
                  <div style={{
                    width: 32, height: 32, borderRadius: 9,
                    background: `${HEALTH}12`, border: `1px solid ${HEALTH}25`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={HEALTH} strokeWidth="2.5" strokeLinecap="round">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                  </div>
                </div>
              );
            })}
            <div style={{ height: 20 }} />
          </div>
        )}
      </div>

      {logTarget && <LogSheet card={logTarget} onClose={() => setLogTarget(null)} />}
    </>
  );
}

const KEY_UNIT_HINT: Record<string, string> = {
  vo2max: "ml/kg/min", apoB: "mg/dL", ldl: "mg/dL", hdl: "mg/dL",
  triglycerides: "mg/dL", lpA: "mg/dL", hsCRP: "mg/L", bmd: "g/cm²",
  rmr: "kcal/day", ferritin: "ng/mL", vitaminD: "ng/mL",
  freeTestosterone: "ng/dL", cortisol: "µg/dL", hemoglobin: "g/dL",
};
