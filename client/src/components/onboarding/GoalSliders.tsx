// VOLT GoalSliders — Step 4 of onboarding (and standalone editor).
// Shows goal type, target value, aggressiveness, target date, and a live weight projection.
import { useState, useMemo } from "react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Slider } from "@/components/ui/slider";
import { C, Ic, tint } from "@/lib/volt";
import {
  type GoalSubType,
  computeProjection,
  GOAL_SUB_TYPE_META,
  AGGRESSIVENESS_LABELS,
} from "@/lib/goal-projection";

export interface GoalSlidersValue {
  goalSubType: GoalSubType;
  goalTargetValue: number | null;
  goalTargetDate: Date | null;
  goalAggressiveness: number;
  goalType: string;
}

interface GoalSlidersProps {
  currentWeightLb: number;
  bodyFatPercent?: number | null;
  value: GoalSlidersValue;
  onChange: (v: GoalSlidersValue) => void;
}

const AGGR_COLORS = [C.emerald, C.emerald, C.amber, C.amber, C.crimson];
const SUB_TYPES: GoalSubType[] = ["lose_weight", "lose_fat_percent", "gain_muscle", "recomp", "maintain"];

function shortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: "short", year: "numeric" });
}

export default function GoalSliders({ currentWeightLb, bodyFatPercent, value, onChange }: GoalSlidersProps) {
  const { goalSubType, goalTargetValue, goalTargetDate, goalAggressiveness } = value;
  const meta = GOAL_SUB_TYPE_META[goalSubType];
  const showTarget = goalSubType !== "recomp" && goalSubType !== "maintain";
  const showBFInput = goalSubType === "lose_fat_percent";

  // Default target value if none set
  const effectiveTarget = goalTargetValue ?? (
    goalSubType === "lose_weight" ? Math.max(currentWeightLb - 20, 100) :
    goalSubType === "lose_fat_percent" ? Math.max((bodyFatPercent ?? 20) - 5, 8) :
    goalSubType === "gain_muscle" ? currentWeightLb + 15 :
    currentWeightLb
  );

  const projection = useMemo(() => computeProjection({
    goalSubType,
    aggressiveness: goalAggressiveness,
    currentWeightLb,
    targetValue: effectiveTarget,
    targetDate: goalTargetDate,
    bodyFatPercent,
  }), [goalSubType, goalAggressiveness, currentWeightLb, effectiveTarget, goalTargetDate, bodyFatPercent]);

  const accentColor = AGGR_COLORS[Math.min(4, goalAggressiveness - 1)];
  const aggLabel = AGGRESSIVENESS_LABELS[goalAggressiveness - 1];

  const changeSubType = (st: GoalSubType) => {
    const m = GOAL_SUB_TYPE_META[st];
    onChange({ ...value, goalSubType: st, goalType: m.baseGoalType, goalTargetValue: null });
  };

  const changeTarget = (v: number) => {
    onChange({ ...value, goalTargetValue: v });
  };

  const changeAggr = (a: number) => {
    onChange({ ...value, goalAggressiveness: a });
  };

  const changeDate = (dateStr: string) => {
    onChange({ ...value, goalTargetDate: dateStr ? new Date(dateStr) : null });
  };

  // Slider bounds for target value
  const targetMin = goalSubType === "lose_weight"
    ? Math.max(80, currentWeightLb - 150)
    : goalSubType === "lose_fat_percent"
    ? 5
    : goalSubType === "gain_muscle"
    ? currentWeightLb + 2
    : currentWeightLb;

  const targetMax = goalSubType === "lose_weight"
    ? currentWeightLb - 2
    : goalSubType === "lose_fat_percent"
    ? Math.max(6, (bodyFatPercent ?? 20) - 1)
    : goalSubType === "gain_muscle"
    ? currentWeightLb + 100
    : currentWeightLb + 50;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Sub-type picker */}
      <div>
        <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", marginBottom: 8 }}>
          Goal Type
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {SUB_TYPES.map(st => {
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
                  transition: "border-color 0.15s",
                }}
              >
                <Ic n={m.icon} sz={16} col={active ? C.volt : C.t4} />
                <span style={{
                  color: active ? C.t1 : C.t2, fontSize: 13, fontWeight: active ? 700 : 500,
                  fontFamily: "'DM Sans',sans-serif",
                }}>{m.label}</span>
                {active && <span style={{ marginLeft: "auto" }}><Ic n="check" sz={12} col={C.volt} /></span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Target value */}
      {showTarget && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
            <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
              {showBFInput ? "Target Body Fat %" : goalSubType === "gain_muscle" ? "Target Weight" : "Target Weight"}
            </div>
            <input
              type="number"
              data-testid="input-goal-target-value"
              value={goalTargetValue ?? effectiveTarget}
              onChange={e => changeTarget(parseFloat(e.target.value) || 0)}
              style={{
                background: "transparent", border: "none", borderBottom: `1px solid ${C.seam}`,
                color: C.t1, fontSize: 18, fontWeight: 700, fontFamily: "'DM Sans',sans-serif",
                width: 80, textAlign: "right", outline: "none",
                fontVariantNumeric: "tabular-nums",
              }}
            />
            <span style={{ color: C.t4, fontSize: 12, fontFamily: "'DM Sans',sans-serif", marginLeft: 4 }}>{meta.unit}</span>
          </div>
          <Slider
            min={targetMin}
            max={targetMax}
            step={goalSubType === "lose_fat_percent" ? 0.5 : 1}
            value={[goalTargetValue ?? effectiveTarget]}
            onValueChange={([v]) => changeTarget(v)}
            data-testid="slider-goal-target"
          />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.t4, marginTop: 6, fontFamily: "'DM Sans',sans-serif" }}>
            <span>{targetMin}{meta.unit}</span>
            <span>{targetMax}{meta.unit}</span>
          </div>
        </div>
      )}

      {/* Aggressiveness */}
      {goalSubType !== "maintain" && goalSubType !== "recomp" && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderLeft: `2px solid ${accentColor}`, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
              Pace
            </div>
            <span style={{ color: accentColor, fontSize: 12, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
              {aggLabel}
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
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.t4, marginTop: 6, fontFamily: "'DM Sans',sans-serif" }}>
            {AGGRESSIVENESS_LABELS.map((l, i) => (
              <span key={i} style={{ width: "20%", textAlign: i === 0 ? "left" : i === 4 ? "right" : "center" }}>{l}</span>
            ))}
          </div>
          {goalSubType === "lose_weight" || goalSubType === "lose_fat_percent" ? (
            <div style={{ marginTop: 8, fontSize: 10, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
              ~{Math.abs(projection.weeklyChange).toFixed(2)} lb/week
            </div>
          ) : (
            <div style={{ marginTop: 8, fontSize: 10, color: C.t4, fontFamily: "'DM Sans',sans-serif" }}>
              ~{projection.weeklyChange.toFixed(2)} lb/week
            </div>
          )}
        </div>
      )}

      {/* Target date */}
      <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 14 }}>
        <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif", marginBottom: 10 }}>
          Target Date <span style={{ color: C.t5, fontWeight: 400 }}>(optional)</span>
        </div>
        <input
          type="date"
          data-testid="input-goal-target-date"
          value={goalTargetDate ? goalTargetDate.toISOString().slice(0, 10) : ""}
          min={new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10)}
          onChange={e => changeDate(e.target.value)}
          style={{
            background: C.ink3, border: `1px solid ${C.seam}`,
            color: C.t1, fontSize: 13, padding: "6px 10px",
            width: "100%", fontFamily: "'DM Sans',sans-serif", outline: "none",
          }}
        />
      </div>

      {/* Projection */}
      {showTarget && projection.points.length > 1 && (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
            <div style={{ color: C.t4, fontSize: 10, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", fontFamily: "'DM Sans',sans-serif" }}>
              Projection
            </div>
            {projection.estimatedArrivalDate && (
              <div style={{ color: projection.isAchievable ? C.volt : C.amber, fontSize: 11, fontWeight: 700, fontFamily: "'DM Sans',sans-serif" }}>
                {goalTargetDate ? "" : shortDate(projection.estimatedArrivalDate)}
                {" "}({projection.weeksNeeded}w)
              </div>
            )}
          </div>
          {projection.warningMsg && (
            <div style={{
              background: tint(C.amber, 10), border: `1px solid ${tint(C.amber, 20)}`,
              color: C.amber, fontSize: 10, padding: "6px 10px", marginBottom: 10,
              fontFamily: "'DM Sans',sans-serif",
            }}>
              ⚠ {projection.warningMsg}
            </div>
          )}
          <ResponsiveContainer width="100%" height={120}>
            <AreaChart data={projection.points} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="gw" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--volt)" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="var(--volt)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="weekLabel" tick={{ fill: "var(--t4)", fontSize: 9 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: "var(--t4)", fontSize: 9 }} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{ background: "var(--ink-2)", border: "1px solid var(--seam)", fontSize: 10, fontFamily: "'DM Sans',sans-serif" }}
                labelStyle={{ color: "var(--t4)" }}
                itemStyle={{ color: "var(--t1)" }}
                formatter={(v: number) => [`${v} lb`, "Weight"]}
              />
              <Area
                type="monotone"
                dataKey="weight"
                stroke="var(--volt)"
                strokeWidth={2}
                fill="url(#gw)"
                dot={false}
              />
            </AreaChart>
          </ResponsiveContainer>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.t4, marginTop: 4, fontFamily: "'DM Sans',sans-serif" }}>
            <span>Start: {currentWeightLb} lb</span>
            {goalSubType !== "recomp" && goalSubType !== "maintain" && (
              <span>Target: {(goalTargetValue ?? effectiveTarget).toFixed(1)} {meta.unit}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
