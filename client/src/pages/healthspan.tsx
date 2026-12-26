// Task #415 — Healthspan / Longevity dashboard.
// Trajectory cards for VO2 max, ApoB, hs-CRP, BMD, RMR, lipids — each
// rendering the longitudinal series + the longevity-optimal target line +
// a status chip + delta-vs-previous. Linked from Recovery Hub.
import { todayKey } from "@/lib/dates";
import { useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ArrowLeft, HeartPulse, Plus, X } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, ReferenceLine,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, tint } from "@/lib/volt";

// Brand accent (was a fixed teal that clashed with every skin).
const TEAL = C.volt;

type Direction = "higher_better" | "lower_better" | "stable";
type Status = "optimal" | "warn" | "off" | "unknown";

interface TrajectoryPoint {
  date: string; value: number;
  source: string;
  labReportId: number | null;
  biomarkerPanelId: number | null;
}
interface BiomarkerTarget {
  optimal: number; warn: number; unit: string; direction: Direction; rationale: string;
}
interface WindowBand {
  windowMonths: 3 | 6 | 12;
  min: number; max: number; mean: number; count: number;
}
interface TrajectoryCard {
  key: string; label: string; unit: string;
  series: TrajectoryPoint[];
  latest: { date: string; value: number; source: string; labReportId: number | null; biomarkerPanelId: number | null } | null;
  previous: { date: string; value: number } | null;
  target: BiomarkerTarget | null;
  status: Status;
  summary: string;
  bands: WindowBand[];
  dexaScores?: { tScore: number | null; zScore: number | null } | null;
}
interface DerivedCard {
  key: string; label: string; value: number | null; unit: string;
  status: Status; summary: string; rationale: string;
  components: Array<{ key: string; value: number | null; date: string | null }>;
}
interface ProgrammingChange {
  observedDate: string; key: string; label: string; value: number;
  unit: string; source: string; programmingImpact: string;
}
interface DashboardResp {
  cards: TrajectoryCard[];
  derived: DerivedCard[];
  programmingChanges: ProgrammingChange[];
  compositeStatus: Status;
  missing: { key: string; label: string }[];
}

interface ProgrammingBiasResp {
  active: boolean;
  bias: {
    cardioWeek: {
      zone2SessionsPerWeek: number;
      zone2MinutesPerSession: number;
      vo2IntervalsPerWeek: number;
      vo2IntervalProtocol: string;
      rationale: string;
    };
    resistanceBias: {
      preferredLifts: string[];
      avoidLifts: string[];
      minHeavyLowerBodySessionsPerWeek: number;
      rationale: string;
    };
  };
}

function statusColor(s: Status): string {
  if (s === "optimal") return C.emerald;
  if (s === "warn")    return C.amber;
  if (s === "off")     return C.crimson;
  return C.t3;
}

function statusLabel(s: Status): string {
  if (s === "optimal") return "On Target";
  if (s === "warn")    return "Approaching";
  if (s === "off")     return "Off Target";
  return "No Data";
}

function shortDate(d: string): string {
  const dt = new Date(d + "T00:00:00Z");
  return dt.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
}

function fmtNum(n: number): string {
  if (Math.abs(n) >= 100) return String(Math.round(n));
  if (Math.abs(n) >= 10)  return n.toFixed(1);
  return n.toFixed(2);
}

function deltaText(card: TrajectoryCard): { text: string; color: string } | null {
  if (!card.latest || !card.previous || !card.target) return null;
  const diff = card.latest.value - card.previous.value;
  if (diff === 0) return { text: "no change", color: C.t3 };
  const dir = card.target.direction;
  const better = dir === "higher_better" ? diff > 0
    : dir === "lower_better" ? diff < 0
    : Math.abs(card.latest.value - card.target.optimal) < Math.abs(card.previous.value - card.target.optimal);
  const sign = diff > 0 ? "+" : "";
  return {
    text: `${sign}${fmtNum(diff)} ${card.unit} vs prev`,
    color: better ? C.emerald : C.crimson,
  };
}

function TrajectoryChart({ card }: { card: TrajectoryCard }) {
  const data = card.series.map(p => ({ ...p, dateLabel: shortDate(p.date) }));
  const target = card.target?.optimal ?? null;
  // Y-axis padding so the target line + the values both fit comfortably.
  const values = card.series.map(p => p.value).concat(target != null ? [target] : []);
  const lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.2 || hi * 0.1 || 1;
  const yMin = Math.max(0, lo - pad);
  const yMax = hi + pad;
  return (
    <div style={{ width: "100%", height: 110 }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`grad-${card.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor={TEAL} stopOpacity={0.4} />
              <stop offset="100%" stopColor={TEAL} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="dateLabel" stroke={C.t3} fontSize={9} tick={{ fill: C.t3 }} axisLine={false} tickLine={false} />
          <YAxis domain={[yMin, yMax]} stroke={C.t3} fontSize={9} tick={{ fill: C.t3 }} axisLine={false} tickLine={false} width={28} />
          <Tooltip
            contentStyle={{ background: C.ink, border: `1px solid ${C.seam}`, fontSize: 11 }}
            labelStyle={{ color: C.t2 }}
            formatter={(v: number) => [`${fmtNum(v)} ${card.unit}`, card.label]}
          />
          {target != null && (
            <ReferenceLine y={target} stroke={C.emerald} strokeDasharray="3 3" strokeOpacity={0.7}
              label={{ value: "target", fill: C.emerald, fontSize: 9, position: "right" }} />
          )}
          <Area type="monotone" dataKey="value" stroke={TEAL} strokeWidth={2}
            fill={`url(#grad-${card.key})`} dot={{ r: 3, fill: TEAL }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function sourceLabel(source: string): string {
  switch (source) {
    case "biomarker_panel": return "Blood panel";
    case "dexa":            return "DEXA scan";
    case "vo2max":          return "VO₂ max test";
    case "rmr":             return "RMR test";
    case "manual":          return "Manual entry";
    default:                return source;
  }
}

function DerivedTile({ card }: { card: DerivedCard }) {
  const color = statusColor(card.status);
  return (
    <div data-testid={`card-derived-${card.key}`} style={{
      background: C.ink2, border: `1px solid ${C.seam}`,
      borderLeft: `2px solid ${color}`, padding: 14, marginBottom: 12,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1, textTransform: "uppercase" }}>
            {card.label}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 2 }}>
            <div data-testid={`text-derived-value-${card.key}`} style={{ fontFamily: "var(--font-display)", fontSize: 28, color: C.t1, fontWeight: 700 }}>
              {card.value != null ? fmtNum(card.value) : "—"}
            </div>
            <div style={{ fontSize: 11, color: C.t3 }}>{card.unit}</div>
          </div>
        </div>
        <div data-testid={`derived-status-${card.key}`} style={{
          padding: "2px 8px", borderRadius: 10,
          background: tint(color, 12), border: `1px solid ${tint(color, 30)}`,
          fontSize: 10, color, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", height: "fit-content",
        }}>
          {statusLabel(card.status)}
        </div>
      </div>
      <div style={{ fontSize: 12, color: C.t1, marginBottom: 6, lineHeight: 1.4 }}>{card.summary}</div>
      <div style={{ fontSize: 10, color: C.t3, fontStyle: "italic", lineHeight: 1.4 }}>{card.rationale}</div>
      {card.components.length > 0 && (
        <div style={{ fontSize: 10, color: C.t4, marginTop: 6 }}>
          From: {card.components.map(c => `${c.key}=${c.value ?? "?"}${c.date ? ` (${shortDate(c.date)})` : ""}`).join(" · ")}
        </div>
      )}
    </div>
  );
}

function CardTile({ card }: { card: TrajectoryCard }) {
  const color = statusColor(card.status);
  const delta = deltaText(card);
  return (
    <div data-testid={`card-trajectory-${card.key}`} style={{
      background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${color}`,
      padding: 14, marginBottom: 12,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1, textTransform: "uppercase" }}>
            {card.label}
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 2 }}>
            <div data-testid={`text-value-${card.key}`} style={{ fontFamily: "var(--font-display)", fontSize: 28, color: C.t1, fontWeight: 700 }}>
              {card.latest ? fmtNum(card.latest.value) : "—"}
            </div>
            <div style={{ fontSize: 11, color: C.t3 }}>{card.unit}</div>
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div data-testid={`status-${card.key}`} style={{
            display: "inline-block", padding: "2px 8px", borderRadius: 10,
            background: tint(color, 12), border: `1px solid ${tint(color, 30)}`,
            fontSize: 10, color, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase",
          }}>
            {statusLabel(card.status)}
          </div>
          {card.target && (
            <div style={{ fontSize: 10, color: C.t3, marginTop: 4 }}>
              target {fmtNum(card.target.optimal)} {card.target.unit}
            </div>
          )}
        </div>
      </div>
      <div style={{ fontSize: 11, color: C.t2, marginBottom: 8 }}>{card.summary}</div>
      {card.key === "bmd" && card.dexaScores && (card.dexaScores.tScore != null || card.dexaScores.zScore != null) && (
        <div data-testid={`dexa-scores-${card.key}`} style={{
          fontSize: 11, color: C.t2, marginBottom: 8,
          padding: "4px 8px", background: tint(C.t3, 8),
          borderLeft: `2px solid ${
            card.dexaScores.tScore != null && card.dexaScores.tScore <= -2.5 ? C.crimson
            : card.dexaScores.tScore != null && card.dexaScores.tScore <= -1.0 ? C.amber
            : C.emerald
          }`,
        }}>
          DEXA{" "}
          {card.dexaScores.tScore != null && (
            <span data-testid={`text-tscore-${card.key}`}>
              T-score <strong style={{ color: C.t1 }}>{card.dexaScores.tScore.toFixed(1)}</strong>
              {card.dexaScores.tScore <= -2.5 ? " (osteoporosis)"
                : card.dexaScores.tScore <= -1.0 ? " (osteopenia)"
                : " (normal)"}
            </span>
          )}
          {card.dexaScores.tScore != null && card.dexaScores.zScore != null && " · "}
          {card.dexaScores.zScore != null && (
            <span data-testid={`text-zscore-${card.key}`}>
              Z-score <strong style={{ color: C.t1 }}>{card.dexaScores.zScore.toFixed(1)}</strong>
              {card.dexaScores.zScore <= -2.0 ? " (unexpected for age)" : " (in range for age)"}
            </span>
          )}
        </div>
      )}
      {card.series.length >= 2 ? (
        <TrajectoryChart card={card} />
      ) : (
        <div style={{ fontSize: 11, color: C.t3, padding: "16px 0", textAlign: "center" }}>
          Add another reading to see your trajectory.
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
        <div style={{ fontSize: 10, color: C.t3 }}>
          {card.latest ? `Last: ${shortDate(card.latest.date)}` : ""}
          {card.latest?.source && (
            <span data-testid={`source-${card.key}`} style={{
              marginLeft: 6, padding: "1px 6px", borderRadius: 8,
              background: tint(C.t3, 14), color: C.t2, fontSize: 9, fontWeight: 600,
            }}>
              {sourceLabel(card.latest.source)}
            </span>
          )}
        </div>
        {delta && (
          <div data-testid={`delta-${card.key}`} style={{ fontSize: 10, color: delta.color, fontWeight: 600 }}>
            {delta.text}
          </div>
        )}
      </div>
      {card.bands.length > 0 && (
        <div data-testid={`bands-${card.key}`} style={{
          marginTop: 8, paddingTop: 8, borderTop: `1px dashed ${C.seam}`,
          display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6,
        }}>
          {[3, 6, 12].map(months => {
            const b = card.bands.find(x => x.windowMonths === months);
            return (
              <div key={months} data-testid={`band-${card.key}-${months}m`} style={{ fontSize: 10, color: C.t3, textAlign: "center" }}>
                <div style={{ color: C.t4, fontWeight: 700, letterSpacing: 0.6 }}>{months}M</div>
                {b ? (
                  <div style={{ color: C.t2, marginTop: 2 }}>
                    {fmtNum(b.min)}–{fmtNum(b.max)}
                    <div style={{ color: C.t4, fontSize: 9 }}>μ {fmtNum(b.mean)} · n={b.count}</div>
                  </div>
                ) : (
                  <div style={{ color: C.t4, marginTop: 2 }}>—</div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {card.target?.rationale && (
        <div style={{ fontSize: 10, color: C.t3, marginTop: 8, fontStyle: "italic", lineHeight: 1.4 }}>
          {card.target.rationale}
        </div>
      )}
    </div>
  );
}

const KEY_UNIT_HINT: Record<string, string> = {
  vo2max: "ml/kg/min", apoB: "mg/dL", ldl: "mg/dL", hdl: "mg/dL",
  triglycerides: "mg/dL", lpA: "mg/dL", hsCRP: "mg/L", bmd: "g/cm²",
  rmr: "kcal/day", ferritin: "ng/mL", vitaminD: "ng/mL",
  freeTestosterone: "ng/dL", cortisol: "µg/dL", hemoglobin: "g/dL",
};

function ManualEntryForm({ presetKey, onClose }: { presetKey: string; onClose: () => void }) {
  const { toast } = useToast();
  const [value, setValue] = useState("");
  const [date, setDate] = useState(todayKey());
  const unit = KEY_UNIT_HINT[presetKey] || "";

  const mut = useMutation({
    mutationFn: async () => {
      const v = parseFloat(value);
      if (!Number.isFinite(v)) throw new Error("Enter a numeric value.");
      return apiRequest("POST", "/api/healthspan/manual", {
        key: presetKey, value: v, unit, observedDate: date, notes: null,
      });
    },
    onSuccess: () => {
      toast({ title: "Saved", description: "Trajectory updated." });
      queryClient.invalidateQueries({ queryKey: ["/api/healthspan/dashboard"] });
      onClose();
    },
    onError: (e: any) => toast({ title: "Save failed", description: e?.message, variant: "destructive" }),
  });

  return (
    <div data-testid={`form-manual-${presetKey}`} style={{
      background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${TEAL}`,
      padding: 14, marginBottom: 12,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.t1 }}>
          Add {presetKey} reading
        </div>
        <button aria-label="Close manual" onClick={onClose} data-testid={`button-close-manual-${presetKey}`} style={{ background: "none", border: "none", color: C.t3, cursor: "pointer" }}>
          <X size={16} />
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 10, color: C.t3, marginBottom: 4 }}>VALUE ({unit})</div>
          <Input data-testid={`input-value-${presetKey}`} type="number" step="any" value={value} onChange={e => setValue(e.target.value)} />
        </div>
        <div>
          <div style={{ fontSize: 10, color: C.t3, marginBottom: 4 }}>DATE</div>
          <Input data-testid={`input-date-${presetKey}`} type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
      </div>
      <Button data-testid={`button-save-manual-${presetKey}`} onClick={() => mut.mutate()} disabled={mut.isPending} style={{ width: "100%", background: TEAL, color: C.ink }}>
        {mut.isPending ? "Saving…" : "Save reading"}
      </Button>
    </div>
  );
}

export default function HealthspanPage() {
  const [, navigate] = useLocation();
  const [openManual, setOpenManual] = useState<string | null>(null);

  const { data, isLoading } = useQuery<DashboardResp>({
    queryKey: ["/api/healthspan/dashboard"],
  });
  const biasQuery = useQuery<ProgrammingBiasResp>({
    queryKey: ["/api/healthspan/programming-bias"],
  });

  const composite = data?.compositeStatus ?? "unknown";
  const compColor = statusColor(composite);

  const totalCards = data?.cards.length ?? 0;
  const onTargetCount = useMemo(
    () => (data?.cards ?? []).filter(c => c.status === "optimal").length,
    [data],
  );

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, paddingBottom: 60 }}>
      {/* Header */}
      <div style={{
        position: "sticky", top: 0, zIndex: 10,
        background: C.ink, borderBottom: `1px solid ${C.seam}`,
        padding: "14px 16px", display: "flex", alignItems: "center", gap: 10,
      }}>
        <button aria-label="Back" data-testid="button-back" onClick={() => navigate("/recovery-hub")} style={{ background: "none", border: "none", color: C.t1, cursor: "pointer" }}>
          <ArrowLeft size={20} />
        </button>
        <HeartPulse size={20} color={TEAL} />
        <div className="page-title" style={{ fontFamily: "var(--font-sans)", fontSize: 20, fontWeight: 500, letterSpacing: "-0.01em", color: C.t1 }}>
          Healthspan
        </div>
      </div>

      <div style={{ padding: 16, maxWidth: 720, margin: "0 auto" }}>
        {/* Hero — composite trajectory status */}
        <div style={{
          background: `linear-gradient(135deg, ${tint(TEAL, 14)}, ${tint(TEAL, 4)})`,
          border: `1px solid ${tint(TEAL, 24)}`, borderLeft: `3px solid ${TEAL}`,
          padding: 16, marginBottom: 18,
        }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: TEAL, letterSpacing: 1.2, textTransform: "uppercase" }}>
            Longevity-Optimal Trajectory
          </div>
          {isLoading ? (
            <Skeleton style={{ height: 28, width: 200, marginTop: 8 }} />
          ) : (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 6 }}>
              <div data-testid="text-composite-status" style={{
                fontFamily: "var(--font-display)", fontSize: 28, color: compColor, fontWeight: 700,
              }}>
                {statusLabel(composite)}
              </div>
              <div data-testid="text-on-target-count" style={{ fontSize: 12, color: C.t2 }}>
                {onTargetCount} / {totalCards} on target
              </div>
            </div>
          )}
          <div style={{ fontSize: 12, color: C.t2, marginTop: 6, lineHeight: 1.5 }}>
            We score your trajectory against longevity-optimal numbers — not "not-sick" lab norms.
            Targets reflect the cardio-metabolic literature (Attia, Sniderman, Cooper).
          </div>
        </div>

        {/* Programming bias — visible to every athlete so they understand
            the longevity playbook, with a callout when the pathway is
            actually active and driving their plan. */}
        {biasQuery.data && (
          <div data-testid="card-programming-bias" style={{
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderLeft: `2px solid ${TEAL}`, padding: 14, marginBottom: 18,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1.2, textTransform: "uppercase" }}>
                Programming Bias
              </div>
              <div data-testid="badge-bias-active" style={{
                fontSize: 10, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase",
                color: biasQuery.data.active ? C.emerald : C.t3,
              }}>
                {biasQuery.data.active ? "Active on your plan" : "Not your pathway"}
              </div>
            </div>
            <div style={{ fontSize: 12, color: C.t1, lineHeight: 1.5 }}>
              <strong>Cardio:</strong> {biasQuery.data.bias.cardioWeek.zone2SessionsPerWeek}× Zone-2 ({biasQuery.data.bias.cardioWeek.zone2MinutesPerSession} min) + {biasQuery.data.bias.cardioWeek.vo2IntervalsPerWeek}× VO₂ ({biasQuery.data.bias.cardioWeek.vo2IntervalProtocol}).
            </div>
            <div style={{ fontSize: 12, color: C.t1, marginTop: 4, lineHeight: 1.5 }}>
              <strong>Lifting:</strong> ≥{biasQuery.data.bias.resistanceBias.minHeavyLowerBodySessionsPerWeek} heavy lower-body / week. Avoid: {biasQuery.data.bias.resistanceBias.avoidLifts.join(", ")}.
            </div>
            <div style={{ fontSize: 11, color: C.t3, marginTop: 6, fontStyle: "italic", lineHeight: 1.4 }}>
              {biasQuery.data.bias.cardioWeek.rationale}
            </div>
          </div>
        )}

        {/* Cards */}
        {isLoading && (
          <>
            <Skeleton style={{ height: 200, marginBottom: 12 }} />
            <Skeleton style={{ height: 200, marginBottom: 12 }} />
          </>
        )}

        {!isLoading && (data?.cards ?? []).length === 0 && (
          <div style={{
            background: C.ink2, border: `1px solid ${C.seam}`, padding: 24,
            textAlign: "center", marginBottom: 18,
          }}>
            <div style={{ fontSize: 13, color: C.t1, marginBottom: 6 }}>
              No biomarker history yet.
            </div>
            <div style={{ fontSize: 12, color: C.t2, marginBottom: 14, lineHeight: 1.5 }}>
              Upload a DEXA, VO₂ max, or blood panel from the Lab Uploads page,
              or add a reading manually below to start your trajectory.
            </div>
            <Button data-testid="button-go-uploads" onClick={() => navigate("/lab-uploads")} style={{ background: TEAL, color: C.ink }}>
              Go to Lab Uploads
            </Button>
          </div>
        )}

        {(data?.cards ?? []).map(card => (
          <CardTile key={card.key} card={card} />
        ))}

        {/* Derived composite cards — ApoB × hs-CRP risk index + VO2-derived
            biological age. These render alongside the per-marker cards so
            the athlete sees joint cardiovascular load and longevity-fitness
            trajectory in one place. */}
        {(data?.derived ?? []).length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10 }}>
              Composite Indices
            </div>
            {(data?.derived ?? []).map(card => (
              <DerivedTile key={card.key} card={card} />
            ))}
          </div>
        )}

        {/* "What changed your programming this month" — ties recent lab
            updates to the programming bias surfaces they nudged so the
            athlete (and coach, via the same payload) can see the cause/
            effect chain. Hidden when no relevant updates in the last 30d. */}
        {(data?.programmingChanges ?? []).length > 0 && (
          <div data-testid="section-programming-changes" style={{ marginTop: 24 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10 }}>
              What Changed Your Programming This Month
            </div>
            {(data?.programmingChanges ?? []).map((c, i) => (
              <div
                key={`${c.key}-${c.observedDate}-${i}`}
                data-testid={`programming-change-${c.key}-${i}`}
                style={{
                  background: C.ink2, border: `1px solid ${C.seam}`,
                  borderLeft: `2px solid ${TEAL}`, padding: 12, marginBottom: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: C.t1 }}>
                    {c.label} · {fmtNum(c.value)} {c.unit}
                  </div>
                  <div style={{ fontSize: 10, color: C.t3 }}>
                    {shortDate(c.observedDate)} · {sourceLabel(c.source)}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: C.t2, lineHeight: 1.4 }}>
                  {c.programmingImpact}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add a reading section — surface every missing primary key. */}
        {(data?.missing ?? []).length > 0 && (
          <div style={{ marginTop: 24 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10 }}>
              Backfill or add a reading
            </div>
            {(data?.missing ?? []).map(m => (
              <div key={m.key}>
                {openManual === m.key ? (
                  <ManualEntryForm presetKey={m.key} onClose={() => setOpenManual(null)} />
                ) : (
                  <button
                    data-testid={`button-add-${m.key}`}
                    onClick={() => setOpenManual(m.key)}
                    style={{
                      width: "100%", padding: "10px 14px", marginBottom: 8,
                      background: C.ink2, border: `1px solid ${C.seam}`,
                      borderLeft: `2px solid ${TEAL}`,
                      cursor: "pointer", textAlign: "left",
                      display: "flex", alignItems: "center", gap: 10,
                      color: C.t1, fontSize: 12,
                    }}
                  >
                    <Plus size={14} color={TEAL} />
                    <span style={{ flex: 1 }}>Add {m.label}</span>
                    <span style={{ fontSize: 10, color: C.t3 }}>
                      {KEY_UNIT_HINT[m.key]}
                    </span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Add another reading for cards that already have data */}
        {(data?.cards ?? []).length > 0 && (
          <div style={{ marginTop: 24 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10 }}>
              Add another reading
            </div>
            {(data?.cards ?? []).map(c => (
              <div key={`add-${c.key}`}>
                {openManual === c.key ? (
                  <ManualEntryForm presetKey={c.key} onClose={() => setOpenManual(null)} />
                ) : (
                  <button
                    data-testid={`button-add-existing-${c.key}`}
                    onClick={() => setOpenManual(c.key)}
                    style={{
                      width: "100%", padding: "8px 14px", marginBottom: 6,
                      background: "transparent", border: `1px dashed ${C.seam}`,
                      cursor: "pointer", textAlign: "left",
                      color: C.t2, fontSize: 11,
                    }}
                  >
                    + Log new {c.label}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
