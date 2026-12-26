import { CoachDataNotice } from "@/components/coach-data-notice";
/**
 * client/src/pages/coach-approvals.tsx
 *
 * Page: Coach Approvals. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, Label, Num, Dots, tint } from "@/lib/volt";
import { editedLoadLb, lbToEntryText, loadChangeText, type EntryWeightUnit } from "@shared/weight-entry";

interface ProgressionSuggestion {
  id: number;
  clientName: string;
  clientUserId: string;
  liftLabel: string;
  suggestionType: string;
  currentWeight: number | null;
  proposedWeight: number | null;
  proposedReps: number | null;
  proposedSets: number | null;
  reasoning: string;
  confidence: number;
  status: string;
  edited: boolean;
  /** The athlete's unit; loads are stored in pounds and shown/edited in it. */
  clientUnit?: EntryWeightUnit;
}

const unitOf = (s: { clientUnit?: EntryWeightUnit }): EntryWeightUnit => (s.clientUnit === "kg" ? "kg" : "lb");

function confidenceColor(c: number): string {
  if (c >= 92) return C.emerald;
  if (c >= 80) return C.volt;
  if (c >= 70) return C.amber;
  return C.t4;
}

const ctaPrimary = {
  background: C.volt,
  color: C.ink,
  border: "none",
  borderRadius: 8,
  padding: "12px 16px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase" as const,
  fontSize: 13,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
};

const ctaGhost = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-sans)",
  fontWeight: 600,
  fontSize: 12,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
};

const cardSurface = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};

export default function CoachApprovals() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const initialEditId = useMemo(() => {
    if (typeof window === "undefined") return null;
    const m = window.location.search.match(/edit=(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }, []);
  const [editingId, setEditingId] = useState<number | null>(initialEditId);
  const [editWeight, setEditWeight] = useState("");
  const [editReps, setEditReps] = useState("");
  const [editReasoning, setEditReasoning] = useState("");

  const suggestionsQuery = useQuery<ProgressionSuggestion[]>({
    queryKey: ["/api/coach/progression/suggestions", "pending"],
    queryFn: async () => {
      const res = await fetch(`/api/coach/progression/suggestions?status=pending`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load suggestions");
      return res.json();
    },
  });

  useEffect(() => {
    if (initialEditId == null || !suggestionsQuery.data) return;
    const target = suggestionsQuery.data.find(s => s.id === initialEditId);
    if (!target) return;
    setEditWeight(lbToEntryText(target.proposedWeight, unitOf(target)));
    setEditReps(target.proposedReps != null ? String(target.proposedReps) : "");
    setEditReasoning(target.reasoning ?? "");
  }, [initialEditId, suggestionsQuery.data]);

  useEffect(() => {
    if (editingId == null || !suggestionsQuery.data) return;
    const target = suggestionsQuery.data.find(s => s.id === editingId);
    if (!target) return;
    setEditWeight(lbToEntryText(target.proposedWeight, unitOf(target)));
    setEditReps(target.proposedReps != null ? String(target.proposedReps) : "");
    setEditReasoning(target.reasoning ?? "");
  }, [editingId]);

  const scanProgression = useMutation<{ emitted?: number }, Error, void>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/progression/scan");
      return (await res.json()) as { emitted?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "AI scan complete", description: `${r?.emitted ?? 0} new suggestions` });
    },
    onError: () => toast({ title: "Scan failed", description: "Check the current status and try again.", variant: "destructive" }),
  });

  const approveOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Pushed to client" });
    },
    onError: () => toast({ title: "Approval failed", description: "Check the current status and try again.", variant: "destructive" }),
  });

  const dismissOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/dismiss`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Dismissed" });
    },
    onError: () => toast({ title: "Dismiss failed", description: "Check the current status and try again.", variant: "destructive" }),
  });

  const bulkApprove = useMutation<{ approved?: number }, Error, number[]>({
    mutationFn: async (ids) => {
      const res = await apiRequest("POST", "/api/coach/progression/suggestions/bulk-approve", { ids });
      return (await res.json()) as { approved?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Bulk approved", description: `${r?.approved ?? 0} suggestions pushed` });
    },
    onError: () => toast({ title: "Bulk approval failed", description: "Check the current status and try again.", variant: "destructive" }),
  });

  const saveEdit = useMutation({
    mutationFn: (data: { id: number; proposedWeight?: number; proposedReps: number; reasoning?: string }) =>
      apiRequest("PATCH", `/api/coach/progression/suggestions/${data.id}`, {
        ...(data.proposedWeight !== undefined ? { proposedWeight: data.proposedWeight } : {}),
        proposedReps: data.proposedReps,
        ...(data.reasoning !== undefined ? { reasoning: data.reasoning } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      setEditingId(null);
      toast({ title: "Suggestion updated" });
    },
    onError: () => toast({ title: "Save failed", description: "Check the current status and try again.", variant: "destructive" }),
  });

  const suggestions = suggestionsQuery.data ?? [];

  function startEdit(s: ProgressionSuggestion) {
    setEditingId(s.id);
    setEditWeight(lbToEntryText(s.proposedWeight, unitOf(s)));
    setEditReps(s.proposedReps != null ? String(s.proposedReps) : "");
  }

  return (
    <div style={{ minHeight: "100vh", background: C.ink, paddingBottom: 80, color: C.t1 }}>
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          background: C.ink,
          borderBottom: `1px solid ${C.seam}`,
          padding: "12px 16px",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <button aria-label="Back"
          onClick={() => setLocation("/coach")}
          data-testid="button-back"
          className="hover-elevate"
          style={{
            background: "transparent",
            border: "none",
            padding: 6,
            borderRadius: 6,
            color: C.t2,
            cursor: "pointer",
            display: "inline-flex",
          }}
        >
          <Ic n="arrow" sz={18} col={C.t2} sx={{ transform: "rotate(180deg)" }} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 18, lineHeight: 1, color: C.t1, letterSpacing: "0.02em" }}>
            PENDING APPROVALS
          </div>
          <Label style={{ marginTop: 4 }}>Aithos AI progression suggestions</Label>
        </div>
        <button
          onClick={() => scanProgression.mutate()}
          disabled={scanProgression.isPending}
          data-testid="button-scan"
          style={{ ...ctaGhost, padding: "8px 12px", opacity: scanProgression.isPending ? 0.6 : 1 }}
        >
          {scanProgression.isPending ? <Dots size={4} /> : <Ic n="refresh" sz={13} col={C.t2} />}
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", fontSize: 12 }}>
            {scanProgression.isPending ? "Scanning" : "Scan"}
          </span>
        </button>
      </header>

      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        {suggestions.length > 0 && (
          <button
            onClick={() => bulkApprove.mutate(suggestions.map(s => s.id))}
            disabled={bulkApprove.isPending}
            data-testid="button-bulk-approve"
            style={{ ...ctaPrimary, width: "100%", opacity: bulkApprove.isPending ? 0.6 : 1 }}
          >
            {bulkApprove.isPending ? <Dots color={C.ink} size={5} /> : <Ic n="bolt" sz={14} col={C.ink} />}
            APPROVE ALL & PUSH
          </button>
        )}

        {suggestionsQuery.isError ? (
          <CoachDataNotice testId="error-coach-approvals" title="Approvals unavailable" description="Pending suggestions could not be loaded. Retry before approving changes." onRetry={() => { void suggestionsQuery.refetch(); }} retrying={suggestionsQuery.isFetching} />
        ) : suggestionsQuery.isLoading ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : suggestions.length === 0 ? (
          <div style={{ ...cardSurface, padding: 24, textAlign: "center" }}>
            <div style={{ color: C.t3, fontSize: 13, fontFamily: "var(--font-sans)" }}>
              No pending progression suggestions. Run a scan after your clients log new sessions.
            </div>
          </div>
        ) : (
          suggestions.map(s => {
            const accent = confidenceColor(s.confidence);
            const isEditing = editingId === s.id;
            return (
              <div
                key={s.id}
                data-testid={`card-suggestion-${s.id}`}
                style={{ ...cardSurface, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}
              >
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: C.t1,
                        fontFamily: "var(--font-sans)",
                      }}
                      data-testid={`text-client-${s.id}`}
                    >
                      {s.clientName}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: accent,
                        marginTop: 3,
                        fontFamily: "var(--font-sans)",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <span>
                        {/* Task #269 — pain_rule_* rows have no weight /
                            rep prescription (the engine prescribes
                            advance/hold/regress + active recovery, not
                            a load target), so render the rehab summary
                            line instead of the generic "— → — lbs"
                            template. All three tiers (green/yellow/red)
                            are advisor-only — coach signs off before
                            the next session. */}
                        {(s.suggestionType === "pain_rule_green" || s.suggestionType === "pain_rule_yellow" || s.suggestionType === "pain_rule_red")
                          ? `${s.liftLabel} — review next session`
                          : `${s.liftLabel}: ${loadChangeText(s.currentWeight, s.proposedWeight, unitOf(s))} (${s.proposedReps ?? "—"} reps)`}
                      </span>
                      {s.edited && (
                        <span
                          style={{
                            fontSize: 9,
                            letterSpacing: 2,
                            textTransform: "uppercase",
                            color: C.t4,
                            background: tint(C.t4, 13),
                            padding: "2px 6px",
                            borderRadius: 4,
                          }}
                        >
                          edited
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: 9,
                          letterSpacing: 2,
                          textTransform: "uppercase",
                          color: C.amber,
                          background: tint(C.amber, 13),
                          padding: "2px 6px",
                          borderRadius: 4,
                        }}
                      >
                        pending
                      </span>
                      {(() => {
                        // Task #267: surface APRE / VBT origin so the coach
                        // sees at a glance when a suggestion comes from an
                        // autoregulated protocol rather than the RPE engine.
                        const t = s.suggestionType || "";
                        if (t.startsWith("apre_")) {
                          const proto = t.includes("apre-3") ? "APRE-3"
                            : t.includes("apre-6") ? "APRE-6"
                            : t.includes("apre-10") ? "APRE-10"
                            : "APRE";
                          return (
                            <span
                              data-testid={`badge-suggestion-source-${s.id}`}
                              style={{
                                fontSize: 9,
                                letterSpacing: 2,
                                textTransform: "uppercase",
                                color: C.emerald,
                                background: tint(C.emerald, 13),
                                padding: "2px 6px",
                                borderRadius: 4,
                              }}
                            >
                              {proto}
                            </span>
                          );
                        }
                        if (t.startsWith("vbt_")) {
                          return (
                            <span
                              data-testid={`badge-suggestion-source-${s.id}`}
                              style={{
                                fontSize: 9,
                                letterSpacing: 2,
                                textTransform: "uppercase",
                                color: C.emerald,
                                background: tint(C.emerald, 13),
                                padding: "2px 6px",
                                borderRadius: 4,
                              }}
                            >
                              VBT{t === "vbt_fatigue" ? " · fatigue" : ""}
                            </span>
                          );
                        }
                        // Task #270 — AI-recommended deload (HRV + ACWR
                        // composite). Surfaced in the same queue with a
                        // distinct neutral chip — never references the
                        // underlying physiological signal in coach-facing UI.
                        if (t === "hrv_acwr_deload") {
                          return (
                            <span
                              data-testid={`badge-suggestion-source-${s.id}`}
                              style={{
                                fontSize: 9,
                                letterSpacing: 2,
                                textTransform: "uppercase",
                                color: C.orchid,
                                background: tint(C.orchid, 13),
                                padding: "2px 6px",
                                borderRadius: 4,
                              }}
                            >
                              AI deload
                            </span>
                          );
                        }
                        // Task #269 — Rehab traffic-light suggestions surfaced
                        // in the same queue. Green → advance-load review,
                        // Yellow → hold-load review,
                        // Red → regress + active recovery review.
                        // All three are advisor-only — coach signs off
                        // before the next session.
                        if (t === "pain_rule_red" || t === "pain_rule_yellow" || t === "pain_rule_green") {
                          const tier = t === "pain_rule_red" ? "Red"
                            : t === "pain_rule_yellow" ? "Yellow"
                            : "Green";
                          const col = t === "pain_rule_red" ? C.crimson
                            : t === "pain_rule_yellow" ? C.amber
                            : C.emerald;
                          return (
                            <span
                              data-testid={`badge-suggestion-source-${s.id}`}
                              style={{
                                fontSize: 9,
                                letterSpacing: 2,
                                textTransform: "uppercase",
                                color: col,
                                background: tint(col, 13),
                                padding: "2px 6px",
                                borderRadius: 4,
                              }}
                            >
                              Pain rule · {tier}
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                    {s.reasoning && (
                      <div style={{ fontSize: 11, color: C.t4, fontStyle: "italic", marginTop: 6, fontFamily: "var(--font-sans)" }}>
                        {s.reasoning}
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2, flexShrink: 0 }}>
                    <Num size={22} color={accent}>{s.confidence}</Num>
                    <Label color={C.t4}>confidence</Label>
                  </div>
                </div>

                {isEditing ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 4 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      <div>
                        <Label style={{ marginBottom: 6 }}>Weight ({unitOf(s)})</Label>
                        <Input
                          value={editWeight}
                          onChange={e => setEditWeight(e.target.value)}
                          inputMode="decimal"
                          data-testid={`input-edit-weight-${s.id}`}
                          style={{
                            background: C.ink3,
                            border: `1px solid ${C.seam}`,
                            borderRadius: 8,
                            color: C.t1,
                            height: 36,
                          }}
                        />
                      </div>
                      <div>
                        <Label style={{ marginBottom: 6 }}>Reps</Label>
                        <Input
                          value={editReps}
                          onChange={e => setEditReps(e.target.value)}
                          inputMode="numeric"
                          data-testid={`input-edit-reps-${s.id}`}
                          style={{
                            background: C.ink3,
                            border: `1px solid ${C.seam}`,
                            borderRadius: 8,
                            color: C.t1,
                            height: 36,
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <Label style={{ marginBottom: 6 }}>Reasoning</Label>
                      <Textarea
                        value={editReasoning}
                        onChange={e => setEditReasoning(e.target.value)}
                        rows={2}
                        data-testid={`input-edit-reasoning-${s.id}`}
                        style={{
                          background: C.ink3,
                          border: `1px solid ${C.seam}`,
                          borderRadius: 8,
                          color: C.t1,
                          fontSize: 12,
                        }}
                      />
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={() => {
                          // Typed in her unit, saved in pounds; an untouched field
                          // keeps the stored load (61.2 shown ≠ 135 lb stored).
                          // Text that is not a load ("25 kg") is refused, never saved as "unchanged".
                          const w = editedLoadLb(editWeight, s.proposedWeight, unitOf(s));
                          const r = parseInt(editReps, 10);
                          if (w === null) {
                            toast({ title: "Enter a weight", description: `Type a number in ${unitOf(s)}.`, variant: "destructive" });
                          } else if (isFinite(r)) {
                            saveEdit.mutate({
                              id: s.id,
                              proposedWeight: w,
                              proposedReps: r,
                              reasoning: editReasoning.trim() || undefined,
                            });
                          }
                        }}
                        disabled={saveEdit.isPending}
                        data-testid={`button-save-edit-${s.id}`}
                        style={{ ...ctaPrimary, flex: 1, opacity: saveEdit.isPending ? 0.6 : 1 }}
                      >
                        {saveEdit.isPending ? <Dots color={C.ink} size={5} /> : "Save"}
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        data-testid={`button-cancel-edit-${s.id}`}
                        style={ctaGhost}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      onClick={() => approveOne.mutate(s.id)}
                      disabled={approveOne.isPending}
                      data-testid={`button-approve-${s.id}`}
                      style={{ ...ctaPrimary, flex: 1, opacity: approveOne.isPending ? 0.6 : 1 }}
                      className="hover-elevate active-elevate-2"
                    >
                      <Ic n="check" sz={13} col={C.ink} />
                      APPROVE & PUSH
                    </button>
                    <button
                      onClick={() => startEdit(s)}
                      data-testid={`button-edit-${s.id}`}
                      style={ctaGhost}
                      className="hover-elevate active-elevate-2"
                    >
                      <Ic n="pencil" sz={12} col={C.t2} />
                      <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", fontSize: 12 }}>
                        Edit
                      </span>
                    </button>
                    <button aria-label="Dismiss"
                      onClick={() => dismissOne.mutate(s.id)}
                      disabled={dismissOne.isPending}
                      data-testid={`button-dismiss-${s.id}`}
                      style={{ ...ctaGhost, padding: "10px 12px", opacity: dismissOne.isPending ? 0.6 : 1 }}
                      className="hover-elevate active-elevate-2"
                    >
                      <Ic n="close" sz={13} col={C.t2} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

