// Task #226 — pathway flags on the shared exercise library. Coaches read
// them; accounts on the admin allowlist can edit. Lists every exercise, lets an
// admin add/remove pathway keys to `exercises.contraindicatedFor`, and
// shows whether each row is currently "Reviewed" (curated tag wins) or
// "Heuristic" (column is null → keyword scan). Edits hit
// `PATCH /api/coach/exercises/:id/pathway-tags` and invalidate the
// public `/api/exercises` cache so athletes see the new flags
// immediately.
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { C, Ic, Label, tint } from "@/lib/volt";
import { PATHWAYS, CLINICAL_PATHWAY_KEYS, type PathwayKey, exerciseConflictsWithPathway } from "@shared/pathways";
import type { Exercise } from "@shared/schema";

// Filter chips above the list. "All" shows everything; "Reviewed" /
// "Unreviewed" partition rows by whether `contraindicatedFor` is a
// concrete array vs. null; "Flagged" only shows rows with at least one
// pathway tag.
type ListFilter = "all" | "reviewed" | "unreviewed" | "flagged";

const FILTER_LABELS: Record<ListFilter, string> = {
  all: "All",
  reviewed: "Reviewed",
  unreviewed: "Unreviewed",
  flagged: "Flagged",
};

export default function CoachExerciseTagsPage() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ListFilter>("all");
  const [draftTags, setDraftTags] = useState<Record<number, PathwayKey[] | null>>({});

  const { data: exercises, isLoading } = useQuery<Exercise[]>({
    queryKey: ["/api/exercises"],
  });

  // The flags are shared by every athlete on Aithos, so only the platform's
  // own reviewers change them. Coaches read them.
  const { data: access } = useQuery<{ admin: boolean }>({ queryKey: ["/api/me/admin"] });
  const canEdit = access?.admin === true;

  const saveMutation = useMutation({
    mutationFn: async ({ id, tags }: { id: number; tags: PathwayKey[] | null }) => {
      const res = await apiRequest("PATCH", `/api/coach/exercises/${id}/pathway-tags`, {
        contraindicatedFor: tags,
      });
      return res.json();
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/exercises"] });
      setDraftTags(prev => {
        const { [vars.id]: _omit, ...rest } = prev;
        return rest;
      });
      toast({ title: "Saved", description: "Pathway flags updated for this exercise." });
    },
    onError: (err: Error) => {
      toast({
        title: "Could not save",
        description: err.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const filtered = useMemo(() => {
    if (!exercises) return [];
    let result = exercises;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.muscleGroup.toLowerCase().includes(q),
      );
    }
    if (filter === "reviewed") {
      result = result.filter(e => Array.isArray(e.contraindicatedFor));
    } else if (filter === "unreviewed") {
      result = result.filter(e => !Array.isArray(e.contraindicatedFor));
    } else if (filter === "flagged") {
      result = result.filter(e => Array.isArray(e.contraindicatedFor) && e.contraindicatedFor.length > 0);
    }
    return result.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, search, filter]);

  // KPI counts driven by the curated column (matches what the athlete
  // exercise library / workout banner will see).
  const counts = useMemo(() => {
    if (!exercises) return { total: 0, reviewed: 0, flagged: 0, heuristic: 0 };
    let reviewed = 0;
    let flagged = 0;
    let heuristic = 0;
    for (const ex of exercises) {
      if (Array.isArray(ex.contraindicatedFor)) {
        reviewed++;
        if (ex.contraindicatedFor.length > 0) flagged++;
      } else {
        // Approximate: count rows that the keyword scan *would* still
        // flag for at least one clinical pathway. Useful as a "to-do"
        // signal — these rows have no clinician decision yet.
        const wouldFlag =
          exerciseConflictsWithPathway("postpartum", ex) ||
          exerciseConflictsWithPathway("rehab", ex);
        if (wouldFlag) heuristic++;
      }
    }
    return { total: exercises.length, reviewed, flagged, heuristic };
  }, [exercises]);

  const toggleTag = (ex: Exercise, key: PathwayKey) => {
    const current = (draftTags[ex.id] !== undefined ? draftTags[ex.id] : ex.contraindicatedFor) as
      | PathwayKey[]
      | null;
    // First click on an unreviewed row promotes it to reviewed [].
    const base: PathwayKey[] = Array.isArray(current) ? [...current] : [];
    const idx = base.indexOf(key);
    if (idx >= 0) base.splice(idx, 1);
    else base.push(key);
    setDraftTags(prev => ({ ...prev, [ex.id]: base }));
  };

  // Resets a row back to "unreviewed" (null) so the keyword scan
  // re-engages — useful if a coach wants to undo a curation.
  const markUnreviewed = (ex: Exercise) => {
    setDraftTags(prev => ({ ...prev, [ex.id]: null }));
  };

  const cancelDraft = (id: number) => {
    setDraftTags(prev => {
      const { [id]: _omit, ...rest } = prev;
      return rest;
    });
  };

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }}>
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "16px 20px 96px" }}>
        {/* ── Header ────────────────────────────────────────────── */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <Link
            href="/coach/settings"
            aria-label="Back to settings" data-testid="link-back-to-settings"
            style={{
              width: 32, height: 32, borderRadius: 8,
              border: `1px solid ${C.seam}`, background: C.ink2,
              display: "flex", alignItems: "center", justifyContent: "center",
              textDecoration: "none",
            }}
          >
            <Ic n="chevR" sz={14} col={C.t3} sx={{ transform: "rotate(180deg)" }} />
          </Link>
          <div style={{ flex: 1 }}>
            <h1
              data-testid="text-page-title"
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 26, color: C.t1, lineHeight: 1, letterSpacing: 0.5,
              }}
            >
              EXERCISE PATHWAY FLAGS
            </h1>
            <div style={{ color: C.t4, fontSize: 11, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", marginTop: 4 }}>
              {canEdit ? "Shared with every athlete" : "Which moves are flagged for whom"}
            </div>
          </div>
        </div>

        {/* ── KPI strip ──────────────────────────────────────────── */}
        <div
          data-testid="strip-kpi"
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr 1fr",
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 12,
            marginBottom: 16,
          }}
        >
          {[
            { val: counts.total, label: "Total", color: C.t1, testId: "kpi-total" },
            { val: counts.reviewed, label: "Reviewed", color: C.emerald, testId: "kpi-reviewed" },
            { val: counts.flagged, label: "Flagged", color: C.crimson, testId: "kpi-flagged" },
            { val: counts.heuristic, label: "Keyword-only", color: C.amber, testId: "kpi-heuristic" },
          ].map((k, i, arr) => (
            <div
              key={k.label}
              data-testid={k.testId}
              style={{
                padding: "12px 8px",
                textAlign: "center",
                borderRight: i < arr.length - 1 ? `1px solid ${C.seamB}` : "none",
              }}
            >
              <div style={{ fontFamily: "var(--font-display)", fontSize: 24, color: k.color, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
                {k.val}
              </div>
              <div style={{ fontSize: 9, fontWeight: 600, color: C.t4, textTransform: "uppercase", letterSpacing: 0.7, marginTop: 2 }}>
                {k.label}
              </div>
            </div>
          ))}
        </div>

        {/* ── Search + filter ───────────────────────────────────── */}
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <input
            data-testid="input-search"
            type="text"
            placeholder="Search exercises…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: 1,
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderRadius: 10,
              padding: "10px 12px",
              color: C.t1,
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              outline: "none",
            }}
          />
        </div>
        <div style={{ display: "flex", gap: 6, marginBottom: 14, overflowX: "auto" }}>
          {(Object.keys(FILTER_LABELS) as ListFilter[]).map(key => {
            const active = filter === key;
            return (
              <button
                key={key}
                data-testid={`filter-${key}`}
                onClick={() => setFilter(key)}
                style={{
                  background: active ? C.volt : C.ink2,
                  border: `1px solid ${active ? C.volt : C.seam}`,
                  color: active ? C.ink : C.t2,
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontFamily: "var(--font-sans)",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {FILTER_LABELS[key]}
              </button>
            );
          })}
        </div>

        {/* ── List ───────────────────────────────────────────────── */}
        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {[1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div
            data-testid="empty-state"
            style={{
              padding: "40px 20px", textAlign: "center", color: C.t4,
              border: `1px dashed ${C.seam}`, borderRadius: 12,
            }}
          >
            No exercises match this filter.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {filtered.map(ex => {
              const draft = draftTags[ex.id];
              const dirty = draft !== undefined;
              const effectiveTags = (dirty ? draft : ex.contraindicatedFor) as PathwayKey[] | null;
              const isReviewed = Array.isArray(effectiveTags);
              return (
                <div
                  key={ex.id}
                  data-testid={`row-exercise-${ex.id}`}
                  style={{
                    background: C.ink2,
                    border: `1px solid ${dirty ? tint(C.volt, 35) : C.seam}`,
                    borderRadius: 12,
                    padding: "12px 14px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        data-testid={`text-name-${ex.id}`}
                        style={{
                          color: C.t1, fontFamily: "var(--font-sans)",
                          fontSize: 14, fontWeight: 700, marginBottom: 2,
                        }}
                      >
                        {ex.name}
                      </div>
                      <div style={{ color: C.t4, fontSize: 11, fontFamily: "var(--font-sans)", textTransform: "capitalize" }}>
                        {ex.muscleGroup} · {ex.equipment}
                      </div>
                    </div>
                    <span
                      data-testid={`badge-status-${ex.id}`}
                      style={{
                        background: isReviewed ? tint(C.emerald, 14) : tint(C.amber, 14),
                        color: isReviewed ? C.emerald : C.amber,
                        border: `1px solid ${isReviewed ? tint(C.emerald, 35) : tint(C.amber, 35)}`,
                        padding: "3px 8px",
                        borderRadius: 999,
                        fontSize: 9,
                        fontWeight: 700,
                        letterSpacing: 0.7,
                        textTransform: "uppercase",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {isReviewed ? "Reviewed" : "Heuristic"}
                    </span>
                  </div>

                  <Label color={C.t5} style={{ marginBottom: 6 }}>Contraindicated for</Label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                    {CLINICAL_PATHWAY_KEYS.map(key => {
                      const def = PATHWAYS[key];
                      const on = Array.isArray(effectiveTags) && effectiveTags.includes(key);
                      return (
                        <button
                          key={key}
                          data-testid={`toggle-${key}-${ex.id}`}
                          onClick={() => toggleTag(ex, key)}
                          disabled={!canEdit}
                          aria-pressed={on}
                          style={{
                            background: on ? tint(def.color, 18) : C.ink3,
                            border: `1px solid ${on ? tint(def.color, 50) : C.seam}`,
                            color: on ? def.color : C.t3,
                            padding: "5px 10px",
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 600,
                            fontFamily: "var(--font-sans)",
                            cursor: canEdit ? "pointer" : "default",
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                          }}
                        >
                          {on && <Ic n="check" sz={10} col={def.color} />}
                          {def.label}
                        </button>
                      );
                    })}
                  </div>

                  {dirty ? (
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button
                        data-testid={`button-save-${ex.id}`}
                        disabled={saveMutation.isPending}
                        onClick={() => saveMutation.mutate({ id: ex.id, tags: draft })}
                        style={{
                          background: C.volt,
                          color: C.ink,
                          border: "none",
                          padding: "8px 14px",
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 700,
                          fontFamily: "var(--font-sans)",
                          cursor: "pointer",
                          opacity: saveMutation.isPending ? 0.6 : 1,
                        }}
                      >
                        {saveMutation.isPending ? "Saving…" : "Save"}
                      </button>
                      <button
                        data-testid={`button-cancel-${ex.id}`}
                        onClick={() => cancelDraft(ex.id)}
                        style={{
                          background: "transparent",
                          color: C.t3,
                          border: `1px solid ${C.seam}`,
                          padding: "8px 12px",
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 600,
                          fontFamily: "var(--font-sans)",
                          cursor: "pointer",
                        }}
                      >
                        Cancel
                      </button>
                      {isReviewed && (
                        <button
                          data-testid={`button-mark-unreviewed-${ex.id}`}
                          onClick={() => markUnreviewed(ex)}
                          style={{
                            marginLeft: "auto",
                            background: "transparent",
                            color: C.t4,
                            border: "none",
                            fontSize: 11,
                            fontFamily: "var(--font-sans)",
                            cursor: "pointer",
                            textDecoration: "underline",
                          }}
                        >
                          Mark unreviewed
                        </button>
                      )}
                    </div>
                  ) : (
                    canEdit && isReviewed && (
                      <button
                        data-testid={`button-mark-unreviewed-${ex.id}`}
                        onClick={() => markUnreviewed(ex)}
                        style={{
                          background: "transparent",
                          color: C.t4,
                          border: "none",
                          fontSize: 11,
                          fontFamily: "var(--font-sans)",
                          cursor: "pointer",
                          textDecoration: "underline",
                          padding: 0,
                        }}
                      >
                        Mark unreviewed (re-enable keyword fallback)
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
