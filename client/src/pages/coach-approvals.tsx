import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ArrowLeft, RefreshCw, Sparkles, Check, X, Pencil } from "lucide-react";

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
}

function confidenceTone(c: number) {
  if (c >= 92) return { ring: "border-green-500/40", text: "text-green-400", btn: "bg-green-500 hover:bg-green-500/90 text-black" };
  if (c >= 80) return { ring: "border-primary/40", text: "text-primary", btn: "bg-primary hover:bg-primary/90 text-primary-foreground" };
  if (c >= 70) return { ring: "border-amber-500/40", text: "text-amber-400", btn: "bg-amber-500 hover:bg-amber-500/90 text-black" };
  return { ring: "border-muted/40", text: "text-muted-foreground", btn: "bg-muted hover:bg-muted/90 text-foreground" };
}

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

  // When deep-linked from Command Center via ?edit=<id>, hydrate the inline
  // editor with the suggestion's proposed values once data has arrived.
  useEffect(() => {
    if (initialEditId == null || !suggestionsQuery.data) return;
    const target = suggestionsQuery.data.find(s => s.id === initialEditId);
    if (!target) return;
    setEditWeight(target.proposedWeight != null ? String(target.proposedWeight) : "");
    setEditReps(target.proposedReps != null ? String(target.proposedReps) : "");
    setEditReasoning(target.reasoning ?? "");
  }, [initialEditId, suggestionsQuery.data]);

  // When the user clicks Edit on a row, hydrate from that row.
  useEffect(() => {
    if (editingId == null || !suggestionsQuery.data) return;
    const target = suggestionsQuery.data.find(s => s.id === editingId);
    if (!target) return;
    setEditWeight(target.proposedWeight != null ? String(target.proposedWeight) : "");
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
  });

  const approveOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/approve`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Pushed to client" });
    },
  });

  const dismissOne = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/coach/progression/suggestions/${id}/dismiss`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "Dismissed" });
    },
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
  });

  const saveEdit = useMutation({
    mutationFn: (data: { id: number; proposedWeight: number; proposedReps: number; reasoning?: string }) =>
      apiRequest("PATCH", `/api/coach/progression/suggestions/${data.id}`, {
        proposedWeight: data.proposedWeight,
        proposedReps: data.proposedReps,
        ...(data.reasoning !== undefined ? { reasoning: data.reasoning } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      setEditingId(null);
      toast({ title: "Suggestion updated" });
    },
  });

  const suggestions = suggestionsQuery.data ?? [];

  function startEdit(s: ProgressionSuggestion) {
    setEditingId(s.id);
    setEditWeight(s.proposedWeight != null ? String(s.proposedWeight) : "");
    setEditReps(s.proposedReps != null ? String(s.proposedReps) : "");
  }

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border px-4 py-3 flex items-center gap-3">
        <button onClick={() => setLocation("/coach")} data-testid="button-back" className="hover-elevate p-1.5 rounded-md">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex-1">
          <div className="font-display text-lg leading-none">Pending Approvals</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">VOLT AI progression suggestions</div>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => scanProgression.mutate()}
          disabled={scanProgression.isPending}
          data-testid="button-scan"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${scanProgression.isPending ? "animate-spin" : ""}`} />
          {scanProgression.isPending ? "Scanning…" : "Scan"}
        </Button>
      </header>

      <div className="p-4 space-y-3">
        {suggestions.length > 0 && (
          <Button
            className="w-full font-display tracking-wider"
            onClick={() => bulkApprove.mutate(suggestions.map(s => s.id))}
            disabled={bulkApprove.isPending}
            data-testid="button-bulk-approve"
          >
            <Sparkles className="h-4 w-4 mr-2" />
            APPROVE ALL & PUSH ▶
          </Button>
        )}

        {suggestionsQuery.isLoading ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : suggestions.length === 0 ? (
          <Card className="border-dashed border-border/60 bg-card/40">
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              No pending progression suggestions. Run a scan after your clients log new sessions.
            </CardContent>
          </Card>
        ) : (
          suggestions.map(s => {
            const tone = confidenceTone(s.confidence);
            const isEditing = editingId === s.id;
            return (
              <Card key={s.id} className={`bg-card border ${tone.ring}`} data-testid={`card-suggestion-${s.id}`}>
                <CardContent className="p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-foreground" data-testid={`text-client-${s.id}`}>{s.clientName}</div>
                      <div className={`text-[12px] ${tone.text} mt-0.5`}>
                        {s.liftLabel}: {s.currentWeight ?? "—"} → {s.proposedWeight ?? "—"} lbs ({s.proposedReps} reps)
                        {s.edited && <span className="ml-2 text-[10px] uppercase text-muted-foreground">edited</span>}
                      </div>
                      <div className="text-[11px] text-muted-foreground italic mt-1">{s.reasoning}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`text-[11px] font-bold ${tone.text}`}>{s.confidence}%</div>
                      <div className="text-[9px] text-muted-foreground">confidence</div>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] uppercase text-muted-foreground">Weight (lbs)</label>
                          <Input
                            value={editWeight}
                            onChange={e => setEditWeight(e.target.value)}
                            inputMode="decimal"
                            data-testid={`input-edit-weight-${s.id}`}
                            className="h-8 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] uppercase text-muted-foreground">Reps</label>
                          <Input
                            value={editReps}
                            onChange={e => setEditReps(e.target.value)}
                            inputMode="numeric"
                            data-testid={`input-edit-reps-${s.id}`}
                            className="h-8 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] uppercase text-muted-foreground">Reasoning</label>
                        <Textarea
                          value={editReasoning}
                          onChange={e => setEditReasoning(e.target.value)}
                          rows={2}
                          data-testid={`input-edit-reasoning-${s.id}`}
                          className="text-xs"
                        />
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          className="flex-1"
                          onClick={() => {
                            const w = parseFloat(editWeight);
                            const r = parseInt(editReps, 10);
                            if (isFinite(w) && isFinite(r)) {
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
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingId(null)}
                          data-testid={`button-cancel-edit-${s.id}`}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => approveOne.mutate(s.id)}
                        disabled={approveOne.isPending}
                        data-testid={`button-approve-${s.id}`}
                        className={`flex-1 ${tone.btn} rounded-md text-[11px] font-bold py-1.5 disabled:opacity-50 inline-flex items-center justify-center gap-1`}
                      >
                        <Check className="h-3 w-3" /> APPROVE & PUSH
                      </button>
                      <button
                        onClick={() => startEdit(s)}
                        data-testid={`button-edit-${s.id}`}
                        className="border border-border rounded-md text-[11px] text-muted-foreground px-3 py-1.5 hover-elevate inline-flex items-center gap-1"
                      >
                        <Pencil className="h-3 w-3" /> EDIT
                      </button>
                      <button
                        onClick={() => dismissOne.mutate(s.id)}
                        disabled={dismissOne.isPending}
                        data-testid={`button-dismiss-${s.id}`}
                        className="border border-border rounded-md text-[11px] text-muted-foreground px-2.5 py-1.5 hover-elevate inline-flex items-center"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
