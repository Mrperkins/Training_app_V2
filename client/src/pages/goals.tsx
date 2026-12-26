/**
 * client/src/pages/goals.tsx
 *
 * Page: Goals. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { todayKey } from "@/lib/dates";
import { brandName } from "@/lib/tenant";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Plus, Trophy, Target, Trash2, Sparkles, X } from "lucide-react";
import type { Goal, GoalMilestone, Exercise } from "@shared/schema";

type GoalProgressResp = {
  goal: Goal;
  milestones: GoalMilestone[];
  currentValue: number | null;
  percent: number;
  daysRemaining: number;
  nextMilestoneIdx: number | null;
};

const V = {
  volt: "var(--volt)",
  bg: "var(--ink)",
  card: "var(--ink-3)",
  border: "var(--seam)",
  white: "var(--t1)",
  muted: "var(--t3)",
  dim: "var(--t5)",
  red: "#FF453A",
  green: "#30D158",
  blue: "#0A84FF",
};

const METRIC_OPTIONS: Array<{
  key: string;
  label: string;
  type: "strength" | "bodycomp" | "cardio";
  unit: string;
  defaultDirection: "up" | "down";
  needsExercise?: boolean;
}> = [
  { key: "exercise_e1rm", label: "Estimated 1RM (lb)", type: "strength", unit: "lb", defaultDirection: "up", needsExercise: true },
  { key: "exercise_top_weight", label: "Top set weight (lb)", type: "strength", unit: "lb", defaultDirection: "up", needsExercise: true },
  { key: "body_weight_lb", label: "Body weight (lb)", type: "bodycomp", unit: "lb", defaultDirection: "down" },
  { key: "body_fat_percent", label: "Body fat (%)", type: "bodycomp", unit: "%", defaultDirection: "down" },
  { key: "lean_mass_lb", label: "Lean mass (lb)", type: "bodycomp", unit: "lb", defaultDirection: "up" },
  { key: "vo2_max", label: "VO₂ max (ml/kg/min)", type: "cardio", unit: "ml/kg/min", defaultDirection: "up" },
];

function fmtVal(v: number | null, unit: string): string {
  if (v == null) return "—";
  const r = Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${r}${unit ? ` ${unit}` : ""}`;
}

function GoalCard({ p, onDelete }: { p: GoalProgressResp; onDelete: () => void }) {
  const meta = METRIC_OPTIONS.find(m => m.key === p.goal.metricKey);
  const unit = meta?.unit ?? "";
  const isDone = p.goal.status === "completed";
  const pctInt = Math.round(p.percent * 100);
  const accent = isDone ? V.green : pctInt >= 75 ? V.volt : V.blue;
  return (
    <div
      data-testid={`card-goal-${p.goal.id}`}
      style={{
        background: V.card,
        border: `1px solid ${V.border}`,
        borderLeft: `3px solid ${accent}`,
        borderRadius: 10,
        padding: 14,
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h3 data-testid={`text-goal-title-${p.goal.id}`} style={{ fontSize: 15, fontWeight: 800, color: V.white, margin: 0 }}>
              {p.goal.title}
            </h3>
            {isDone && (
              <span data-testid={`badge-goal-completed-${p.goal.id}`} style={{
                background: `${V.green}26`, color: V.green, borderRadius: 4,
                padding: "2px 6px", fontSize: 9, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
              }}>Completed</span>
            )}
          </div>
          <div style={{ fontSize: 11, color: V.muted, marginTop: 3 }}>
            {fmtVal(p.goal.startValue, unit)} → <span style={{ color: V.white, fontWeight: 700 }}>{fmtVal(p.currentValue, unit)}</span> → target {fmtVal(p.goal.targetValue, unit)}
            {!isDone && p.daysRemaining > 0 && <> · {p.daysRemaining}d left</>}
          </div>
        </div>
        <button
          onClick={onDelete}
          data-testid={`button-delete-goal-${p.goal.id}`}
          aria-label="Delete goal"
          style={{ background: "transparent", border: "none", color: V.muted, cursor: "pointer", padding: 4 }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div style={{
        marginTop: 10, height: 10, background: "#1a1a1a", borderRadius: 5, overflow: "hidden", position: "relative",
      }}>
        <div
          data-testid={`bar-goal-progress-${p.goal.id}`}
          style={{
            width: `${pctInt}%`, height: "100%", background: accent, transition: "width .3s",
          }}
        />
      </div>
      <div style={{ fontSize: 10, color: V.muted, marginTop: 4, fontWeight: 700 }}>{pctInt}% complete</div>

      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
        {p.milestones.map(m => {
          const hit = !!m.hitAt;
          return (
            <div key={m.id} data-testid={`milestone-${m.id}`} style={{
              display: "flex", alignItems: "center", gap: 8, fontSize: 11,
              color: hit ? V.green : V.muted,
              opacity: hit ? 1 : 0.85,
            }}>
              <div style={{
                width: 14, height: 14, borderRadius: 7,
                border: `1.5px solid ${hit ? V.green : V.dim}`,
                background: hit ? V.green : "transparent",
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
              }}>
                {hit && <span style={{ color: "#000", fontWeight: 900, fontSize: 9, lineHeight: 1 }}>✓</span>}
              </div>
              <span style={{ flex: 1 }}>{m.label}</span>
              {hit && <span style={{ fontSize: 9, fontWeight: 700, color: V.green }}>HIT</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CreateGoalDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const [metricKey, setMetricKey] = useState("exercise_e1rm");
  const [title, setTitle] = useState("");
  const [exerciseId, setExerciseId] = useState<string>("");
  const [startValue, setStartValue] = useState("");
  const [targetValue, setTargetValue] = useState("");
  const [targetDate, setTargetDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 3);
    return d.toISOString().slice(0, 10);
  });
  const meta = METRIC_OPTIONS.find(m => m.key === metricKey)!;
  const exercisesQ = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
    enabled: meta.needsExercise === true,
  });
  const createMut = useMutation({
    mutationFn: () => {
      const startNum = parseFloat(startValue);
      const targetNum = parseFloat(targetValue);
      const direction: "up" | "down" = targetNum >= startNum ? "up" : "down";
      return apiRequest("POST", "/api/goals", {
        type: meta.type,
        title: title || meta.label,
        metricKey,
        exerciseId: meta.needsExercise && exerciseId ? parseInt(exerciseId, 10) : null,
        direction,
        startValue: startNum,
        targetValue: targetNum,
        startDate: todayKey(),
        targetDate,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/goals"] });
      queryClient.invalidateQueries({ queryKey: ["/api/goals/closest"] });
      toast({ title: "Goal created", description: "Milestones generated automatically." });
      onClose();
    },
    onError: (e: any) => toast({ title: "Couldn't create goal", description: e?.message, variant: "destructive" }),
  });
  const valid = !!startValue && !!targetValue && !!targetDate
    && (!meta.needsExercise || !!exerciseId)
    && parseFloat(startValue) !== parseFloat(targetValue);
  return (
    <div
      role="dialog"
      data-testid="dialog-create-goal"
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,.7)", zIndex: 100,
        display: "flex", alignItems: "flex-end", justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: V.card, color: V.white,
          width: "100%", maxWidth: 520,
          borderTopLeftRadius: 16, borderTopRightRadius: 16,
          padding: 20, maxHeight: "90vh", overflowY: "auto",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>New Goal</h2>
          <button aria-label="Close dialog" onClick={onClose} data-testid="button-close-dialog" style={{ background: "transparent", border: "none", color: V.muted, cursor: "pointer" }}>
            <X size={18} />
          </button>
        </div>

        <label style={{ display: "block", fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: V.muted, marginBottom: 4 }}>What to track</label>
        <select
          data-testid="select-goal-metric"
          value={metricKey}
          onChange={e => setMetricKey(e.target.value)}
          style={{ width: "100%", padding: 10, background: "#0a0a0a", color: V.white, border: `1px solid ${V.border}`, borderRadius: 8, marginBottom: 12 }}
        >
          {METRIC_OPTIONS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>

        {meta.needsExercise && (
          <>
            <label style={{ display: "block", fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: V.muted, marginBottom: 4 }}>Exercise</label>
            <select
              data-testid="select-goal-exercise"
              value={exerciseId}
              onChange={e => setExerciseId(e.target.value)}
              style={{ width: "100%", padding: 10, background: "#0a0a0a", color: V.white, border: `1px solid ${V.border}`, borderRadius: 8, marginBottom: 12 }}
            >
              <option value="">Choose an exercise…</option>
              {(exercisesQ.data ?? []).map(ex => (
                <option key={ex.id} value={ex.id}>{ex.name}</option>
              ))}
            </select>
          </>
        )}

        <label style={{ display: "block", fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: V.muted, marginBottom: 4 }}>Title (optional)</label>
        <input
          data-testid="input-goal-title"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={`e.g. Bench 1.5× BW, Lose 6 kg`}
          style={{ width: "100%", padding: 10, background: "#0a0a0a", color: V.white, border: `1px solid ${V.border}`, borderRadius: 8, marginBottom: 12 }}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: V.muted, marginBottom: 4 }}>Start ({meta.unit})</label>
            <input
              data-testid="input-goal-start-value"
              type="number" step="0.1" inputMode="decimal"
              value={startValue}
              onChange={e => setStartValue(e.target.value)}
              style={{ width: "100%", padding: 10, background: "#0a0a0a", color: V.white, border: `1px solid ${V.border}`, borderRadius: 8 }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: V.muted, marginBottom: 4 }}>Target ({meta.unit})</label>
            <input
              data-testid="input-goal-target-value"
              type="number" step="0.1" inputMode="decimal"
              value={targetValue}
              onChange={e => setTargetValue(e.target.value)}
              style={{ width: "100%", padding: 10, background: "#0a0a0a", color: V.white, border: `1px solid ${V.border}`, borderRadius: 8 }}
            />
          </div>
        </div>

        <label style={{ display: "block", fontSize: 10, fontWeight: 800, letterSpacing: 1.2, textTransform: "uppercase", color: V.muted, margin: "12px 0 4px" }}>Target date</label>
        <input
          data-testid="input-goal-target-date"
          type="date"
          value={targetDate}
          onChange={e => setTargetDate(e.target.value)}
          style={{ width: "100%", padding: 10, background: "#0a0a0a", color: V.white, border: `1px solid ${V.border}`, borderRadius: 8 }}
        />

        <div style={{ marginTop: 10, padding: 10, background: "color-mix(in srgb, var(--volt) 6%, transparent)", border: `1px solid color-mix(in srgb, ${V.volt} 20%, transparent)`, borderRadius: 8, fontSize: 11, color: V.muted, display: "flex", gap: 8, alignItems: "flex-start" }}>
          <Sparkles size={14} color={V.volt} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>We'll auto-generate 4 evenly-spaced milestones and update progress from your training, body comp, and cardio data — no manual entry needed.</span>
        </div>

        <button
          data-testid="button-submit-goal"
          disabled={!valid || createMut.isPending}
          onClick={() => createMut.mutate()}
          style={{
            marginTop: 16, width: "100%", padding: "12px 16px",
            background: valid ? V.volt : V.dim, color: valid ? "#000" : V.muted,
            border: "none", borderRadius: 8, fontSize: 13, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
            cursor: valid ? "pointer" : "not-allowed",
          }}
        >
          {createMut.isPending ? "Creating…" : "Create goal"}
        </button>
      </div>
    </div>
  );
}

export default function GoalsPage() {
  const [showCreate, setShowCreate] = useState(false);
  const { toast } = useToast();
  const q = useQuery<GoalProgressResp[]>({ queryKey: ["/api/goals"] });
  const deleteMut = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/goals/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/goals"] });
      queryClient.invalidateQueries({ queryKey: ["/api/goals/closest"] });
    },
    onError: (e: any) => toast({ title: "Couldn't delete", description: e?.message, variant: "destructive" }),
  });
  const goals = q.data ?? [];
  const active = useMemo(() => goals.filter(g => g.goal.status === "active"), [goals]);
  const completed = useMemo(() => goals.filter(g => g.goal.status === "completed"), [goals]);

  return (
    <div style={{ background: V.bg, minHeight: "100vh", color: V.white, paddingBottom: 80 }}>
      <title>{`Goals · ${brandName()}`}</title>
      <meta name="description" content="Track your training, body composition, and cardio goals with auto-generated milestones." />

      <header style={{
        display: "flex", alignItems: "center", padding: "14px 16px",
        borderBottom: `1px solid ${V.border}`, position: "sticky", top: 0, background: V.bg, zIndex: 10,
      }}>
        <Link href="/" aria-label="Back to Today" data-testid="link-back-home" style={{ color: V.white, marginRight: 8 }}>
          <ArrowLeft size={20} />
        </Link>
        <h1 style={{ fontSize: 18, fontWeight: 800, margin: 0, flex: 1 }}>Goals</h1>
        <button
          data-testid="button-new-goal"
          onClick={() => setShowCreate(true)}
          style={{
            background: V.volt, color: "#000", border: "none", borderRadius: 8,
            padding: "6px 12px", fontSize: 11, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
            display: "flex", alignItems: "center", gap: 4, cursor: "pointer",
          }}
        >
          <Plus size={14} /> New
        </button>
      </header>

      {q.isLoading && (
        <div style={{ padding: 24, color: V.muted, fontSize: 12 }} data-testid="status-loading">Loading…</div>
      )}

      {!q.isLoading && goals.length === 0 && (
        <div data-testid="empty-no-goals" style={{
          margin: 16, padding: 24, background: V.card, border: `1px solid ${V.border}`, borderRadius: 12, textAlign: "center",
        }}>
          <Target size={32} color={V.volt} style={{ margin: "0 auto 12px" }} />
          <h2 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 6px", color: V.white }}>No goals yet</h2>
          <p style={{ fontSize: 12, color: V.muted, margin: "0 0 14px", lineHeight: 1.5 }}>
            Pick a target — bench 1.5× bodyweight, lose 6 kg, hit a VO₂ max of 50. We auto-track progress from your existing data.
          </p>
          <button
            data-testid="button-create-first-goal"
            onClick={() => setShowCreate(true)}
            style={{
              background: V.volt, color: "#000", border: "none", borderRadius: 8,
              padding: "10px 16px", fontSize: 12, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase",
              cursor: "pointer",
            }}
          >Create your first goal</button>
        </div>
      )}

      {active.length > 0 && (
        <section style={{ padding: "16px 16px 0" }}>
          <h2 style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: V.muted, marginBottom: 10 }}>Active</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {active.map(p => (
              <GoalCard key={p.goal.id} p={p} onDelete={() => deleteMut.mutate(p.goal.id)} />
            ))}
          </div>
        </section>
      )}

      {completed.length > 0 && (
        <section style={{ padding: "20px 16px 0" }}>
          <h2 style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", color: V.green, marginBottom: 10, display: "flex", alignItems: "center", gap: 6 }}>
            <Trophy size={12} /> Completed
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {completed.map(p => (
              <GoalCard key={p.goal.id} p={p} onDelete={() => deleteMut.mutate(p.goal.id)} />
            ))}
          </div>
        </section>
      )}

      {showCreate && <CreateGoalDialog onClose={() => setShowCreate(false)} />}
    </div>
  );
}
