// Task #267 — Workout-player autoregulation panel.
//
// Renders APRE protocol guidance / Set-4 recommendations and VBT
// load-velocity / fatigue feedback when the current program exercise opts
// in via `progressionMode`. Stays invisible (renders null) when the
// exercise is in default RPE mode, so existing flows are unchanged.

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProgramExercise } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useUnits } from "@/hooks/use-units";
import { formatLoad } from "@shared/weight-entry";

type LoadUnit = "lb" | "kg";

/** "62.5 kg" / "135 lb": a stored pound load in her unit. */
function loadText(lb: number, unit: LoadUnit): string {
  return `${formatLoad(lb, unit)} ${unit}`;
}

/** "+2.5 kg": the change between two pound loads as she reads them. */
function changeText(fromLb: number, toLb: number, unit: LoadUnit): string {
  const d = Math.round((Number(formatLoad(toLb, unit)) - Number(formatLoad(fromLb, unit))) * 100) / 100;
  return `${d > 0 ? "+" : ""}${d} ${unit}`;
}

type ApreSet4Result = {
  protocol: string;
  anchorReps: number;
  bucket: string;
  deltaLb: number;
  proposedWeightLb: number;
  reasoning: string;
};

type ApreNextWeekResult = {
  protocol: string;
  set4Reps: number;
  bucket: string;
  deltaLb: number;
  proposedWeightLb: number;
  reasoning: string;
};

// Task #275 — Last applied APRE adjustment for this user × programExercise.
// Drives the "Last session: 215 lb (+5 lb · APRE-10) — 12 reps on AMRAP"
// header so the athlete sees WHY today's prescribed weight is what it is.
type ApreLastAdjustment = {
  id: number;
  suggestionType: string;
  previousWeightLb: number | null;
  previousReps: number | null;
  proposedWeightLb: number | null;
  deltaLb: number | null;
  reasoning: string;
  appliedAt: string | null;
  approvedAt: string | null;
  status: string;
};

type LvpFit = {
  slope: number;
  intercept: number;
  rSquared: number;
  mvtMps: number;
  e1RmLb: number;
  sampleCount: number;
  distinctLoads: number;
  confidence: "high" | "medium" | "low";
  reasoning: string;
};

type VbtDrop = {
  currentMeanMps: number;
  baselineMeanMps: number;
  dropPct: number;
  level: "ok" | "watch" | "stop";
  recommendation: string;
};

interface CompletedSetSummary {
  setNumber: number;
  weight: number;
  reps: number;
  completed: boolean;
}

interface Props {
  programExercise: ProgramExercise;
  // Snapshot of completed sets used to detect anchor-set logging and the
  // current working weight. Passed by parent so we don't duplicate state.
  completedSets: CompletedSetSummary[];
  // Active set's weight (in lb) — what the next velocity sample will use.
  activeWeightLb: number;
  workoutLogId?: number | null;
}

function panelStyles(borderColor: string): React.CSSProperties {
  return {
    background: "var(--ink-2)",
    border: "1px solid var(--seam)",
    borderLeft: `3px solid ${borderColor}`,
    padding: 12,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  };
}

function ApreBanner({ programExercise, completedSets, workoutLogId }: Props) {
  const toast = useToast();
  // A kilogram athlete reads kilograms here too (the panel printed "lb").
  const unit: LoadUnit = useUnits().weightUnit === "kg" ? "kg" : "lb";
  const qc = useQueryClient();
  const proto = (programExercise.progressionMode || "").toUpperCase();
  // The anchor set is set 3 of the standard 4-set APRE scheme. If the
  // exercise is configured with fewer sets we treat the second-to-last as
  // the anchor (so a 3-set lift still works); the engine tolerates either.
  const anchorIdx = Math.max(0, Math.min(programExercise.sets - 2, 2));
  const set4Idx = anchorIdx + 1;
  const anchorSet = completedSets.find((s) => s.setNumber === anchorIdx + 1 && s.completed);
  const set4Set = completedSets.find((s) => s.setNumber === set4Idx + 1 && s.completed);

  const anchorMutation = useMutation<{ set4: ApreSet4Result; suggestionId: number | null }>({
    mutationFn: async () => {
      if (!anchorSet) throw new Error("Anchor set not yet logged");
      const res = await apiRequest("POST", "/api/workout/apre/anchor", {
        programExerciseId: programExercise.id,
        anchorReps: anchorSet.reps,
        currentWeightLb: anchorSet.weight,
        workoutLogId: workoutLogId ?? null,
      });
      return await res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
    },
    onError: (e: any) => {
      // Swapped slot (409 slot_swapped): the logger's paused banner says so.
      if (String(e?.message ?? "").includes("slot_swapped")) return;
      toast.toast({ title: "APRE", description: e?.message || "Failed to compute APRE adjustment", variant: "destructive" });
    },
  });

  const nextWeekMutation = useMutation<{ nextWeek: ApreNextWeekResult; suggestionId: number | null }>({
    mutationFn: async () => {
      if (!set4Set) throw new Error("Set 4 not yet logged");
      const res = await apiRequest("POST", "/api/workout/apre/next-week", {
        programExerciseId: programExercise.id,
        set4Reps: set4Set.reps,
        currentWeightLb: set4Set.weight,
        setNumber: set4Idx + 1,
        workoutLogId: workoutLogId ?? null,
      });
      return await res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
    },
    onError: (e: any) => {
      if (String(e?.message ?? "").includes("slot_swapped")) return;
      toast.toast({ title: "APRE", description: e?.message || "Failed to compute next-week load", variant: "destructive" });
    },
  });

  // Auto-fire the anchor computation as soon as the anchor set lands.
  // Track which anchor weight × reps we've already computed for so the
  // mutation doesn't re-fire when the user redoes the set or React
  // re-renders. A ref keeps this stable across StrictMode double-invokes.
  const lastAnchorKey = useRef<string | null>(null);
  const lastSet4Key = useRef<string | null>(null);
  // Keys are scoped by programExercise.id + workoutLogId so navigating
  // between two APRE exercises with the same anchor signature (e.g.,
  // 100 lb × 8) on different lifts still triggers a fresh computation.
  const scope = `${programExercise.id}|${workoutLogId ?? "no-log"}`;
  const anchorKey = anchorSet ? `${scope}|${anchorSet.weight}|${anchorSet.reps}` : null;
  const set4Key = set4Set ? `${scope}|${set4Set.weight}|${set4Set.reps}` : null;

  // Reset dedupe refs whenever the active exercise changes so a remount-
  // less re-render across exercises also re-fires the auto-mutation.
  useEffect(() => {
    lastAnchorKey.current = null;
    lastSet4Key.current = null;
  }, [programExercise.id, workoutLogId]);

  useEffect(() => {
    if (anchorSet && anchorKey && lastAnchorKey.current !== anchorKey && !anchorMutation.isPending) {
      lastAnchorKey.current = anchorKey;
      anchorMutation.mutate();
    }
  }, [anchorKey, anchorSet, anchorMutation]);

  useEffect(() => {
    if (set4Set && set4Key && lastSet4Key.current !== set4Key && !nextWeekMutation.isPending) {
      lastSet4Key.current = set4Key;
      nextWeekMutation.mutate();
    }
  }, [set4Key, set4Set, nextWeekMutation]);

  const result = anchorMutation.data?.set4;
  const nextWeek = nextWeekMutation.data?.nextWeek;

  // Task #275 — Pull the previous session's APRE adjustment so the panel
  // can show "Last session: 215 lb (+5 lb · APRE-10) — 12 reps on AMRAP".
  // null when this is the athlete's first APRE session on this lift.
  const { data: lastAdj } = useQuery<ApreLastAdjustment | null>({
    queryKey: ["/api/workout/apre/last-adjustment", programExercise.id],
    queryFn: async () => {
      const res = await fetch(`/api/workout/apre/last-adjustment/${programExercise.id}`, { credentials: "include" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  return (
    <div style={panelStyles("var(--volt)")} data-testid={`panel-apre-${programExercise.id}`}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, color: "var(--volt)", textTransform: "uppercase", fontFamily: "var(--font-sans)" }}>
          {proto} · Autoregulated
        </div>
        <div style={{ fontSize: 10, color: "var(--t-4)", fontFamily: "var(--font-sans)" }}>
          Anchor: Set {anchorIdx + 1}
        </div>
      </div>

      {/* Task #275 — Last-session "why this weight?" header. Only renders
          when the engine has previously adjusted load for this lift. */}
      {lastAdj && lastAdj.proposedWeightLb != null && (
        <div
          style={{
            background: "var(--ink-1)",
            border: "1px solid var(--seam)",
            padding: "6px 10px",
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
          data-testid={`text-apre-last-adjustment-${programExercise.id}`}
        >
          <div style={{ fontSize: 10, color: "var(--t-4)", textTransform: "uppercase", letterSpacing: 1.2, fontFamily: "var(--font-sans)" }}>
            {/* "Most recent" rather than "Last session" — the suggestion may
                be approved-but-not-yet-applied (still drives today's prefill). */}
            Most recent adjustment
          </div>
          <div style={{ fontSize: 12, color: "var(--t-1)", fontFamily: "var(--font-display)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ color: "var(--volt)" }}>{loadText(lastAdj.proposedWeightLb, unit)}</span>
            {lastAdj.previousWeightLb != null && lastAdj.deltaLb != null && lastAdj.deltaLb !== 0 && (
              <span style={{ color: "var(--t-4)", fontWeight: 500, marginLeft: 6 }}>
                ({changeText(lastAdj.previousWeightLb, lastAdj.proposedWeightLb, unit)} vs prior)
              </span>
            )}
            {lastAdj.previousReps != null && (
              <span style={{ color: "var(--t-4)", fontWeight: 500, marginLeft: 6 }}>
                · {lastAdj.previousReps} reps on AMRAP
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: "var(--t-3)", fontFamily: "var(--font-sans)", fontStyle: "italic", lineHeight: 1.4 }}>
            {lastAdj.reasoning}
          </div>
        </div>
      )}

      {!anchorSet ? (
        <div style={{ fontSize: 12, color: "var(--t-3)", fontFamily: "var(--font-sans)", lineHeight: 1.5 }}>
          Log your AMRAP anchor set (Set {anchorIdx + 1}) at the prescribed working weight. The system will compute Set {set4Idx + 1}'s load, then propose next session's load after Set {set4Idx + 1} is also logged.
        </div>
      ) : anchorMutation.isPending ? (
        <div style={{ fontSize: 12, color: "var(--t-3)" }}>Computing adjustment…</div>
      ) : result ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            data-testid={`text-apre-set4-${programExercise.id}`}
            style={{ fontSize: 14, color: "var(--t-1)", fontFamily: "var(--font-display)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
          >
            Set {set4Idx + 1} → <span style={{ color: "var(--volt)" }}>{loadText(result.proposedWeightLb, unit)}</span>
            <span style={{ color: "var(--t-4)", fontWeight: 500, marginLeft: 8 }}>
              ({anchorSet ? changeText(anchorSet.weight, result.proposedWeightLb, unit) : ""} · {result.bucket.replace("_", " ")})
            </span>
          </div>
          <div style={{ fontSize: 11, color: "var(--t-3)", fontFamily: "var(--font-sans)", fontStyle: "italic", lineHeight: 1.45 }}>
            {result.reasoning}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: "var(--t-3)" }}>Anchor logged — waiting for adjustment…</div>
      )}

      {/* Next-week recommendation appears once Set 4 is logged. The matrix
          re-runs with Set-4 reps to produce the load to use next session. */}
      {set4Set && (
        <div style={{ borderTop: "1px solid var(--seam)", paddingTop: 8, marginTop: 4, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 10, color: "var(--t-4)", letterSpacing: 1.4, textTransform: "uppercase", fontWeight: 700, fontFamily: "var(--font-sans)" }}>
            Next session
          </div>
          {nextWeekMutation.isPending ? (
            <div style={{ fontSize: 12, color: "var(--t-3)" }}>Computing next-week load…</div>
          ) : nextWeek ? (
            <>
              <div
                data-testid={`text-apre-nextweek-${programExercise.id}`}
                style={{ fontSize: 14, color: "var(--t-1)", fontFamily: "var(--font-display)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
              >
                Use <span style={{ color: "var(--volt)" }}>{loadText(nextWeek.proposedWeightLb, unit)}</span>
                <span style={{ color: "var(--t-4)", fontWeight: 500, marginLeft: 8 }}>
                  ({changeText(set4Set.weight, nextWeek.proposedWeightLb, unit)} · {nextWeek.bucket.replace("_", " ")})
                </span>
              </div>
              <div style={{ fontSize: 11, color: "var(--t-3)", fontFamily: "var(--font-sans)", fontStyle: "italic", lineHeight: 1.45 }}>
                {nextWeek.reasoning}
              </div>
              {nextWeekMutation.data?.suggestionId && (
                <div style={{ fontSize: 10, color: "var(--emerald)", letterSpacing: 1.4, textTransform: "uppercase", fontWeight: 700, fontFamily: "var(--font-sans)" }}>
                  Queued for coach approval
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12, color: "var(--t-3)" }}>Set {set4Idx + 1} logged — waiting for next-week recommendation…</div>
          )}
        </div>
      )}
    </div>
  );
}

function VbtBanner({ programExercise, activeWeightLb, workoutLogId }: Props) {
  const unit: LoadUnit = useUnits().weightUnit === "kg" ? "kg" : "lb";
  const toast = useToast();
  const qc = useQueryClient();
  const [repInput, setRepInput] = useState("");
  const [velocityInput, setVelocityInput] = useState("");

  const lvpQuery = useQuery<{ lvp: any | null; recentSamples: any[] }>({
    queryKey: ["/api/workout/vbt/lvp", programExercise.exerciseId],
  });

  const sampleMutation = useMutation<{
    lvpFit: LvpFit | null;
    drop: VbtDrop | null;
    suggestionId: number | null;
  }>({
    mutationFn: async () => {
      const v = parseFloat(velocityInput);
      if (!Number.isFinite(v) || v <= 0) throw new Error("Enter a positive velocity");
      if (!Number.isFinite(activeWeightLb) || activeWeightLb <= 0) throw new Error("Enter the working weight first");
      const r = parseInt(repInput) || null;
      const res = await apiRequest("POST", "/api/workout/vbt/sample", {
        programExerciseId: programExercise.id,
        weightLb: activeWeightLb,
        velocityMps: v,
        repNumber: r,
        workoutLogId: workoutLogId ?? null,
      });
      return await res.json();
    },
    onSuccess: () => {
      setRepInput("");
      setVelocityInput("");
      qc.invalidateQueries({ queryKey: ["/api/workout/vbt/lvp", programExercise.exerciseId] });
      qc.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
    },
    onError: (e: any) => {
      toast.toast({ title: "VBT", description: e?.message || "Failed to log velocity", variant: "destructive" });
    },
  });

  const lvp = lvpQuery.data?.lvp;
  const drop = sampleMutation.data?.drop ?? null;
  const fit = sampleMutation.data?.lvpFit ?? null;

  const dropColor =
    drop?.level === "stop" ? "var(--crimson)" :
    drop?.level === "watch" ? "var(--amber)" :
    "var(--emerald)";

  return (
    <div style={panelStyles("var(--emerald)")} data-testid={`panel-vbt-${programExercise.id}`}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.5, color: "var(--emerald)", textTransform: "uppercase", fontFamily: "var(--font-sans)" }}>
          VBT · Velocity-Based
        </div>
        {lvp && (
          <div
            data-testid={`text-vbt-e1rm-${programExercise.id}`}
            style={{ fontSize: 11, color: "var(--t-3)", fontFamily: "var(--font-sans)" }}
          >
            e1RM <span style={{ color: "var(--t-1)", fontWeight: 700 }}>{loadText(lvp.e1RmLb, unit)}</span>
            <span style={{ marginLeft: 6, color: "var(--t-4)" }}>(r²={Number(lvp.rSquared).toFixed(2)})</span>
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
        <div style={{ flex: 1 }}>
          <Input
            type="number"
            inputMode="decimal"
            placeholder="Velocity (m/s)"
            value={velocityInput}
            onChange={(e) => setVelocityInput(e.target.value)}
            data-testid={`input-vbt-velocity-${programExercise.id}`}
          />
        </div>
        <div style={{ width: 80 }}>
          <Input
            type="number"
            inputMode="numeric"
            placeholder="Rep #"
            value={repInput}
            onChange={(e) => setRepInput(e.target.value)}
            data-testid={`input-vbt-rep-${programExercise.id}`}
          />
        </div>
        <Button
          onClick={() => sampleMutation.mutate()}
          disabled={sampleMutation.isPending || !velocityInput}
          data-testid={`button-vbt-log-${programExercise.id}`}
        >
          {sampleMutation.isPending ? "…" : "Log"}
        </Button>
      </div>

      {drop && (
        <div
          data-testid={`text-vbt-drop-${programExercise.id}`}
          style={{ fontSize: 12, color: dropColor, fontFamily: "var(--font-sans)", lineHeight: 1.45 }}
        >
          <span style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: 1.2, fontSize: 10 }}>{drop.level}</span>
          {" — "}
          {drop.recommendation}
        </div>
      )}

      {fit && fit.confidence === "low" && (
        <div style={{ fontSize: 10, color: "var(--t-4)", fontStyle: "italic", fontFamily: "var(--font-sans)" }}>
          LVP fit is low confidence (r²={fit.rSquared.toFixed(2)}). Log reps across a wider load range for a sharper e1RM.
        </div>
      )}
    </div>
  );
}

export function AutoregPanel(props: Props) {
  const mode = props.programExercise.progressionMode;
  const completedSummary = useMemo(
    () => props.completedSets.filter((s) => s.completed),
    [props.completedSets],
  );
  if (!mode || mode === "rpe") return null;
  if (mode === "vbt") return <VbtBanner {...props} completedSets={completedSummary} />;
  if (mode === "apre-3" || mode === "apre-6" || mode === "apre-10") {
    return <ApreBanner {...props} completedSets={completedSummary} />;
  }
  return null;
}
