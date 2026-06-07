// Aithos.Fit GoalSliders — goal step in onboarding + standalone editor.
// Panel A: goal type + target amount. Panel B: date + aggressiveness + live projection.
import { useState, useMemo } from "react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine,
  ResponsiveContainer, Legend, ReferenceDot,
} from "recharts";
import { Slider } from "@/components/ui/slider";
import { C, Ic, tint } from "@/lib/volt";
import {
  type GoalSubType,
  computeProjection,
  GOAL_SUB_TYPE_META,
  AGGRESSIVENESS_META,
  describeAggressiveness,
  FAT_LOSS_OFFSETS,
  MUSCLE_GAIN_OFFSETS,
} from "@/lib/goal-projection";

export interface GoalSlidersValue {
  goalSubType: GoalSubType;
  goalTargetValue: number | null;     // amount to lose/gain (NOT target weight)
  goalTargetDate: Date | null;
  goalAggressiveness: number;         // 1-5
  goalType: string;                   // base goal type for macro calc
}

interface GoalSlidersProps {
  currentWeightLb: number;
  bodyFatPercent?: number | null;     // if null, hides lose_fat_percent option
  tdee?: number | null;
  value: GoalSlidersValue;
  onChange: (v: GoalSlidersValue) => void;
}

const SUB_TYPES_BASE: GoalSubType[] = ["lose_weight", "gain_muscle", "recomp", "maintain"];

// Helpers to format date
function fmtDate(d: Date) {
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function fmtWeeks(n: number) {
  return n === 1 ? "1 week" : `${n} weeks`;
}

// Determine aggressiveness description that mentions the actual offset
function aggrDesc(goalSubType: GoalSubType, level: number): string {
  const idx = Math.max(0, Math.min(4, level - 1));
  const meta = AGGRESSIVENESS_META[idx];
  if (goalSubType === "gain_muscle") {
    const surplus = MUSCLE_GAIN_OFFSETS[idx];
    return `${meta.label} · +${surplus} kcal/day surplus`;
  }
  if (goalSubType === "lose_weight" || goalSubType === "lose_fat_percent") {
    const deficit = Math.abs(FAT_LOSS_OFFSETS[idx]);
    return `${meta.label} · −${deficit} kcal/day deficit`;
  }
  return meta.label;
}

export default function GoalSliders({ currentWeightLb, bodyFatPercent, tdee, value, onChange }: GoalSlidersProps) {
  const [panel, setPanel] = useState<"A" | "B">("A");
  const { goalSubType, goalTargetValue, goalTargetDate, goalAggressiveness } = value;
  const hasBf = bodyFatPercent != null && bodyFatPercent > 0;

  const availableTypes: GoalSubType[] = hasBf
    ? ["lose_weight", "lose_fat_percent", "gain_muscle", "recomp", "maintain"]
    : SUB_TYPES_BASE;

  const meta = GOAL_SUB_TYPE_META[goalSubType];
  const needsTarget = goalSubType !== "recomp" && goalSubType !== "maintain";

  // Effective target value for projection (use slider default if not set)
  const defaultTarget = goalSubType === "lose_weight" ? 20
    : goalSubType === "lose_fat_percent" ? Math.max(8, (bodyFatPercent ?? 20) - 5)
    : goalSubType === "gain_muscle" ? 10
    : 0;
  const effectiveTarget = goalTargetValue ?? defaultTarget;

  // Slider bounds for *amount*
  const [sliderMin, sliderMax, sliderStep] = goalSubType === "lose_weight" ? [5, 150, 1]
    : goalSubType === "lose_fat_percent" ? [5, Math.min(40, (bodyFatPercent ?? 20) - 0.5), 0.5]
    : goalSubType === "gain_muscle" ? [2, 40, 0.5]
    : [0, 10, 1];

  const projection = useMemo(() => computeProjection({
    goalSubType,
    aggressiveness: goalAggressiveness,
    startingWeightLb: currentWeightLb,
    startingBodyFatPercent: bodyFatPercent,
    targetValue: effectiveTarget,
    targetDate: goalTargetDate,
    tdee,
  }), [goalSubType, goalAggressiveness, currentWeightLb, bodyFatPercent, effectiveTarget, goalTargetDate, tdee]);

  // Build chart data with dashed goal line
  const chartData = useMemo(() => {
    return projection.points.map(p => ({
      name: p.week === 0 ? "Now" : `W${p.week}`,
      weight: p.weightLb,
      lean: p.leanMassLb,
      fat: p.fatMassLb,
    }));
  }, [projection.points]);

  // Markers: start, midpoint, target
  const startPt = projection.points[0];
  const midIdx  = Math.floor(projection.points.length / 2);
  const midPt   = projection.points[midIdx];
  const endPt   = projection.points[projection.points.length - 1];

  // Goal line = EXPLICIT target value in chart units (not projected endpoint)
  // For lose_weight: target weight = startWeight - amountToLose
  // For gain_muscle: target lean = startLean + amountToGain
  // For lose_fat_percent: target BF% converted to fat mass for fat series
  const startBfPct = startPt ? (1 - startPt.leanMassLb / startPt.weightLb) * 100 : 0;
  const startLeanLb = startPt?.leanMassLb ?? (currentWeightLb * 0.8);
  const goalLineValue = needsTarget ? (() => {
    if (goalSubType === "lose_weight") return currentWeightLb - effectiveTarget;
    if (goalSubType === "gain_muscle") return startLeanLb + effectiveTarget;
    if (goalSubType === "lose_fat_percent") {
      // Target lean mass stays constant; fat mass shrinks to target%
      const targetFatLb = (effectiveTarget / (100 - effectiveTarget)) * startLeanLb;
      return +targetFatLb.toFixed(1);
    }
    return undefined;
  })() : undefined;

  const changeSubType = (st: GoalSubType) => {
    const m = GOAL_SUB_TYPE_META[st];
    onChange({ ...value, goalSubType: st, goalType: m.baseGoalType, goalTargetValue: null });
  };

  const changeTarget = (v: number) => onChange({ ...value, goalTargetValue: v });
  const changeAggr   = (a: number) => onChange({ ...value, goalAggressiveness: a });
  const changeDate   = (s: string) => onChange({ ...value, goalTargetDate: s ? new Date(s) : null });

  const aggrColor = goalAggressiveness <= 2 ? C.emerald : goalAggressiveness <= 3 ? C.amber : C.crimson;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Panel tab switcher */}
      <div style={{ display: "flex", gap: 1, background: C.seam }}>
        {(["A", "B"] as const).map(p => (
          <button
            key={p}
            type="button"
            onClick={() => setPanel(p)}
            style={{
              flex: 1, padding: "8px 12px", border: "none", cursor: "pointer",
              background: panel === p ? tint(C.volt, 12) : C.ink2,
              color: panel === p ? C.volt : C.t4,
              fontSize: 11, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
              fontFamily: "'DM Sans',sans-serif",
              borderBottom: `2px solid ${panel === p ? C.volt : "transparent"}`,
            }}
          >
            {p === "A" ? "Target" : "Pace & Timeline"}
          </button>
        ))}
      </div>

      {/* ── Panel A: goal type + target value ─────────────────────────────── */}
      {panel === "A" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Goal type picker */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {availableTypes.map(st => {
              const m = GOAL_SUB_TYPE_META[st];
              const active = goalSubType === st;
              return (
                <button
                  key={st}
                  type="button"
                  data-testid={`button-subtype-${st}`}
                  onClick={() => changeSubType(st)}
                  style={{
                    width: "100%", textAlign: "left", padding: "10px 12px",
                    background: active ? tint(C.volt, 10) : C.ink2,
                    border: `1px solid ${active ? C.volt : C.seam}`,
                    borderLeft: `2px solid ${active ? C.volt : C.seam}`,
                    cursor: "pointer", display: "flex", alignItems: "center", gap: 10,
                  }}
                >
                  <Ic n={m.icon} sz={15} col={active ? C.volt : C.t4} />
                  <span style={{ color: active ? C.t1 : C.t2, fontSize: 13, fontWeight: active ? 700 : 500, fontFamily: "'DM Sans',sans-serif" }}>
                    {m.label}
                  </span>
                  {active && <Ic n="check" sz={12} col={C.volt} sx={{ marginLeft: "auto" }} />}
                </button>
              );
            })}
          </div>

          {/* Target amount slider (only when relevant) */}
          {needsTarget && (
            <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
                <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
                  {meta.amountLabel}
                </div>
                <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                  <input
                    type="number"
                    data-testid="input-goal-target-value"
                    value={goalTargetValue ?? effectiveTarget}
                    min={sliderMin}
                    max={sliderMax}
                    step={sliderStep}
                    onChange={e => changeTarget(parseFloat(e.target.value) || sliderMin)}
                    style={{
                      background: "transparent", border: "none", borderBottom: `1px solid ${C.seam}`,
                      color: C.volt, fontSize: 22, fontWeight: 700, fontFamily: "'DM Sans',sans-serif",
                      width: 70, textAlign: "right", outline: "none", fontVariantNumeric: "tabular-nums",
                    }}
                  />
                  <span style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif" }}>{meta.unit}</span>
                </div>
              </div>
              <Slider
                min={sliderMin}
                max={sliderMax}
                step={sliderStep}
                value={[goalTargetValue ?? effectiveTarget]}
                onValueChange={([v]) => changeTarget(v)}
                data-testid="slider-goal-target"
              />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.t4, marginTop: 5, fontFamily: "'DM Sans',sans-serif" }}>
                <span>{sliderMin} {meta.unit}</span>
                <span>{sliderMax} {meta.unit}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Panel B: aggressiveness + target date ─────────────────────────── */}
      {panel === "B" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Aggressiveness (only for goals that have a deficit/surplus) */}
          {(goalSubType === "lose_weight" || goalSubType === "lose_fat_percent" || goalSubType === "gain_muscle") && (
            <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${aggrColor}`, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>Pace</div>
                <span style={{ color: aggrColor, fontSize: 12, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
                  {describeAggressiveness(goalAggressiveness).label}
                </span>
              </div>
              <Slider
                min={1}
                max={5}
                step={1}
                value={[goalAggressiveness]}
                onValueChange={([a]) => changeAggr(a)}
                data-testid="slider-aggressiveness"
              />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: C.t4, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
                {AGGRESSIVENESS_META.map((m, i) => (
                  <span key={i} style={{ width: "20%", textAlign: i === 0 ? "left" : i === 4 ? "right" : "center" }}>{m.label}</span>
                ))}
              </div>
              {/* Caloric offset description */}
              <div style={{ marginTop: 10, padding: "6px 10px", background: tint(aggrColor, 8), border: `1px solid ${tint(aggrColor, 16)}` }}>
                <div style={{ color: aggrColor, fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}>
                  {aggrDesc(goalSubType, goalAggressiveness)}
                </div>
                {needsTarget && (
                  <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "'DM Sans',sans-serif" }}>
                    ≈ {Math.abs(projection.weeklyWeightChange).toFixed(2)} lb/week
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Target date picker */}
          <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 14 }}>
            <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", marginBottom: 8 }}>
              Target Date <span style={{ color: C.t5, fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>(optional)</span>
            </div>
            <input
              type="date"
              data-testid="input-goal-target-date"
              value={goalTargetDate ? goalTargetDate.toISOString().slice(0, 10) : ""}
              min={new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)}
              onChange={e => changeDate(e.target.value)}
              style={{
                background: "var(--ink-3)", border: `1px solid ${C.seam}`,
                color: C.t1, fontSize: 13, padding: "6px 10px",
                width: "100%", fontFamily: "'DM Sans',sans-serif", outline: "none",
              }}
            />
            {projection.estimatedArrivalDate && needsTarget && (
              <div style={{ marginTop: 8, fontSize: 11, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
                At this pace: {fmtWeeks(projection.weeksNeeded)} ({fmtDate(projection.estimatedArrivalDate)})
              </div>
            )}
            {projection.warningMsg && (
              <div style={{ marginTop: 8, padding: "6px 10px", background: tint(C.amber, 10), border: `1px solid ${tint(C.amber, 20)}`, color: C.amber, fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}>
                ⚠ {projection.warningMsg}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Live projection chart (always visible below panels) ─────────────── */}
      {needsTarget && chartData.length > 2 && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
            <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
              Projection
            </div>
            {projection.estimatedArrivalDate && (
              <div style={{ color: projection.isAchievable ? C.volt : C.amber, fontSize: 10, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
                {fmtWeeks(projection.weeksNeeded)}
              </div>
            )}
          </div>
          <ResponsiveContainer width="100%" height={140}>
            <LineChart data={chartData} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
              <XAxis dataKey="name" tick={{ fill: "var(--t4)", fontSize: 8 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: "var(--t4)", fontSize: 8 }} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{ background: "var(--ink-2)", border: "1px solid var(--seam)", fontSize: 9, fontFamily: "'DM Sans',sans-serif" }}
                itemStyle={{ color: "var(--t1)" }}
              />
              {/* Goal dashed line */}
              {goalLineValue != null && (
                <ReferenceLine
                  y={goalLineValue}
                  stroke="var(--volt)"
                  strokeDasharray="4 3"
                  strokeWidth={1}
                  label={{ value: "Goal", position: "insideRight", fill: "var(--volt)", fontSize: 8 }}
                />
              )}
              {/* Weight curve */}
              <Line type="monotone" dataKey="weight" stroke="var(--sapphire)" strokeWidth={1.5} dot={false} name="Weight (lb)" />
              {/* Lean mass curve */}
              <Line type="monotone" dataKey="lean" stroke="var(--volt)" strokeWidth={1.5} dot={false} name="Lean Mass (lb)" />
              {/* Fat mass curve */}
              <Line type="monotone" dataKey="fat" stroke="var(--amber)" strokeWidth={1.5} dot={false} name="Fat Mass (lb)" />
              {/* Markers */}
              {startPt && <ReferenceDot x={chartData[0]?.name} y={startPt.weightLb} r={3} fill="var(--sapphire)" label={{ value: "Start", position: "top", fill: "var(--t4)", fontSize: 8 }} />}
              {midPt && midIdx > 0 && <ReferenceDot x={chartData[midIdx]?.name} y={midPt.weightLb} r={3} fill="var(--t3)" label={{ value: "Mid", position: "top", fill: "var(--t4)", fontSize: 8 }} />}
              {endPt && chartData.length > 1 && <ReferenceDot x={chartData[chartData.length - 1]?.name} y={endPt.weightLb} r={3} fill="var(--volt)" label={{ value: "Target", position: "top", fill: "var(--volt)", fontSize: 8 }} />}
            </LineChart>
          </ResponsiveContainer>
          <div style={{ display: "flex", gap: 12, fontSize: 9, color: C.t4, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <span style={{ width: 10, height: 2, background: "var(--sapphire)", display: "inline-block" }} /> Weight
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <span style={{ width: 10, height: 2, background: "var(--volt)", display: "inline-block" }} /> Lean
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
              <span style={{ width: 10, height: 2, background: "var(--amber)", display: "inline-block" }} /> Fat
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
