/**
 * client/src/pages/proposed-updates.tsx
 *
 * Page: Proposed Updates. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, Apple, Dumbbell, Heart, Pill, Loader2, CheckCircle2, XCircle, History } from "lucide-react";
import { C } from "@/lib/volt";
import type { PlanProposal, ProposalChange, ProposalDomain } from "@shared/schema";

import type { LucideIcon } from "lucide-react";
const DOMAIN_META: Record<ProposalDomain, { label: string; icon: LucideIcon; tint: string }> = {
  nutrition:   { label: "Nutrition",   icon: Apple,    tint: "#F59E0B" },
  workout:     { label: "Workout",     icon: Dumbbell, tint: "#3B82F6" },
  supplements: { label: "Supplements", icon: Pill,     tint: "#8B5CF6" },
  recovery:    { label: "Recovery",    icon: Heart,    tint: "#EC4899" },
};

// Touch every surface that consumes proposal-applied state so the
// dashboard, nutrition page, supplements page and recovery view all
// reflect the new plan within one render cycle. Other open tabs pick
// the change up via the dashboard banner's polling + window-focus
// refetch (see dashboard.tsx ProposedUpdatesBanner) and via tanstack's
// refetchOnWindowFocus default on the queries below.
const REFRESH_KEYS = [
  "/api/proposals",
  "/api/profile",
  "/api/supplements",
  "/api/supplements/dosing-context",
  "/api/dashboard",
  "/api/recovery-routines",
  "/api/recovery-status",
  "/api/recovery/today",
  "/api/recovery/routines",
  "/api/nutrition-logs",
  "/api/nutrition/targets",
  "/api/nutrition/energy-availability",
  "/api/biometrics/me",
  "/api/check-in/today",
  "/api/program/active",
  "/api/program/today",
];

function refreshAll() {
  for (const key of REFRESH_KEYS) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

function formatVal(v: number | string | null, unit?: string | null) {
  if (v == null || v === "") return "—";
  if (typeof v === "number") return `${v}${unit ? ` ${unit}` : ""}`;
  return String(v);
}

function ChangeRow({
  change, checked, onToggle, readOnly,
}: {
  change: ProposalChange;
  checked: boolean;
  onToggle?: (id: string, v: boolean) => void;
  readOnly?: boolean;
}) {
  const meta = DOMAIN_META[change.domain];
  const Icon = meta.icon;
  return (
    <div
      className="rounded-lg border p-3 flex gap-3 items-start"
      style={{ borderColor: "rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.02)" }}
      data-testid={`row-change-${change.id}`}
    >
      {!readOnly && (
        <Checkbox
          checked={checked}
          onCheckedChange={(v) => onToggle?.(change.id, v === true)}
          data-testid={`checkbox-change-${change.id}`}
        />
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span
            className="inline-flex items-center justify-center w-6 h-6 rounded"
            style={{ background: `${meta.tint}22`, color: meta.tint }}
          >
            <Icon size={14} />
          </span>
          <span className="text-sm font-semibold text-foreground">{change.label}</span>
          {change.severity === "safety" && (
            <Badge variant="outline" className="text-[10px] uppercase tracking-wide" style={{ borderColor: "#EF4444", color: "#EF4444" }}>
              Safety
            </Badge>
          )}
        </div>
        <div className="flex items-baseline gap-3 mb-2 text-sm">
          <span className="text-zinc-500 line-through" data-testid={`text-before-${change.id}`}>
            {formatVal(change.before, change.unit)}
          </span>
          <span className="text-zinc-400">→</span>
          <span className="font-semibold" style={{ color: C.volt }} data-testid={`text-after-${change.id}`}>
            {formatVal(change.after, change.unit)}
          </span>
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">{change.rationale}</p>
        {/* sourceEngine is an internal engine id (e.g. calculateTDEE) — not shown to athletes. */}
      </div>
    </div>
  );
}

function ProposalCard({
  proposal,
  picks,
  setPicks,
}: {
  proposal: PlanProposal;
  picks: Record<string, boolean>;
  setPicks: (next: Record<string, boolean>) => void;
}) {
  const { toast } = useToast();
  const changes = (proposal.changes as ProposalChange[]) ?? [];
  const togglePick = (id: string, v: boolean) => setPicks({ ...picks, [id]: v });

  const resolveMutation = useMutation({
    mutationFn: async (mode: "accept" | "reject") => {
      const resolution = Object.fromEntries(
        changes.map((c) => [
          c.id,
          mode === "reject" ? "rejected" as const :
            (picks[c.id] ? "accepted" as const : "rejected" as const),
        ]),
      );
      return apiRequest("POST", `/api/proposals/${proposal.id}/resolve`, {
        resolution, note: mode === "reject" ? "Declined by athlete" : null,
      });
    },
    onSuccess: (_d, mode) => {
      toast({
        title: mode === "reject" ? "Proposal dismissed" : "Updates applied",
        description: mode === "reject"
          ? "Your existing plan stays in place."
          : "Your nutrition, supplement, and recovery plans are updated.",
      });
      refreshAll();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Please try again";
      toast({ title: "Could not save", description: msg, variant: "destructive" });
    },
  });

  const grouped = useMemo(() => {
    const out: Partial<Record<ProposalDomain, ProposalChange[]>> = {};
    for (const c of changes) (out[c.domain] ||= []).push(c);
    return out;
  }, [changes]);

  const acceptedCount = Object.values(picks).filter(Boolean).length;
  const ts = new Date(proposal.createdAt).toLocaleString();

  return (
    <Card style={{ background: C.ink2, borderColor: "rgba(255,255,255,0.08)" }} data-testid={`card-proposal-${proposal.id}`}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base text-foreground">
            {proposal.triggerLabel || "Plan updates proposed"}
          </CardTitle>
          <span className="text-xs text-zinc-500">{ts}</span>
        </div>
        {proposal.rationaleSummary && (
          <p className="text-sm text-zinc-400 mt-1" data-testid={`text-summary-${proposal.id}`}>
            {proposal.rationaleSummary}
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {(Object.keys(grouped) as ProposalDomain[]).map((domain) => (
          <div key={domain}>
            <div className="text-[11px] uppercase tracking-wide text-zinc-500 mb-2">
              {DOMAIN_META[domain].label}
            </div>
            <div className="space-y-2">
              {grouped[domain]!.map((c) => (
                <ChangeRow key={c.id} change={c} checked={!!picks[c.id]} onToggle={togglePick} />
              ))}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button
            onClick={() => resolveMutation.mutate("accept")}
            disabled={resolveMutation.isPending || acceptedCount === 0}
            style={{ background: C.volt, color: "#000" }}
            className="font-semibold hover:opacity-90"
            data-testid={`button-accept-${proposal.id}`}
          >
            {resolveMutation.isPending
              ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
              : <CheckCircle2 className="w-4 h-4 mr-2" />}
            Accept {acceptedCount} of {changes.length}
          </Button>
          <Button
            onClick={() => resolveMutation.mutate("reject")}
            disabled={resolveMutation.isPending}
            variant="outline"
            data-testid={`button-reject-${proposal.id}`}
          >
            <XCircle className="w-4 h-4 mr-2" />
            Dismiss all
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function HistoryCard({ proposal }: { proposal: PlanProposal }) {
  const changes = (proposal.changes as ProposalChange[]) ?? [];
  const ts = proposal.resolvedAt ? new Date(proposal.resolvedAt).toLocaleString() : "—";
  const statusColor = proposal.status === "accepted" ? C.volt : "#777";
  return (
    <Card style={{ background: C.ink2, borderColor: "rgba(255,255,255,0.06)" }} data-testid={`card-history-${proposal.id}`}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm text-foreground">
            {proposal.triggerLabel || "Plan updates"}{" "}
            <span className="text-xs uppercase tracking-wide ml-1" style={{ color: statusColor }}>
              {proposal.status}
            </span>
          </CardTitle>
          <span className="text-xs text-zinc-500">{ts}</span>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {changes.map((c) => <ChangeRow key={c.id} change={c} checked={false} readOnly />)}
      </CardContent>
    </Card>
  );
}

export default function ProposedUpdatesPage() {
  const { toast } = useToast();
  const [showHistory, setShowHistory] = useState(false);

  const pendingQ = useQuery<PlanProposal[]>({ queryKey: ["/api/proposals"] });
  const historyQ = useQuery<PlanProposal[]>({
    queryKey: ["/api/proposals", { status: "all" }],
    queryFn: async () => {
      const r = await fetch("/api/proposals?status=all", { credentials: "include" });
      if (!r.ok) throw new Error("Failed to load history");
      return r.json();
    },
    enabled: showHistory,
  });

  // Page-level pick state, keyed by `${proposalId}:${changeId}`, so the
  // batch buttons can act across every pending bundle in one transaction
  // per bundle.
  const pending = pendingQ.data ?? [];
  const [picksByProposal, setPicksByProposal] = useState<Record<number, Record<string, boolean>>>({});
  const getPicks = (p: PlanProposal): Record<string, boolean> => {
    if (picksByProposal[p.id]) return picksByProposal[p.id];
    const init = Object.fromEntries(((p.changes as ProposalChange[]) ?? []).map((c) => [c.id, true]));
    return init;
  };
  const setPicks = (p: PlanProposal, next: Record<string, boolean>) =>
    setPicksByProposal((prev) => ({ ...prev, [p.id]: next }));

  const batchMutation = useMutation({
    mutationFn: async (mode: "accept" | "reject") => {
      // Single server-side transaction across every pending bundle: all
      // selected changes commit together or none do. The server rolls the
      // entire batch back on any guard failure (stale bundle, missing
      // supplement target, etc.) so we never land in a partial state.
      const bundles = pending.map((p) => {
        const changes = (p.changes as ProposalChange[]) ?? [];
        const picks = getPicks(p);
        return {
          id: p.id,
          resolution: Object.fromEntries(
            changes.map((c) => [
              c.id,
              mode === "reject" ? "rejected" as const :
                (picks[c.id] ? "accepted" as const : "rejected" as const),
            ]),
          ),
          note: mode === "reject" ? "Declined by athlete (batch)" : null,
        };
      });
      return apiRequest("POST", "/api/proposals/resolve-batch", { bundles });
    },
    onSuccess: (_d, mode) => {
      toast({
        title: mode === "reject" ? "All proposals dismissed" : "All updates applied",
        description: `${pending.length} bundle${pending.length === 1 ? "" : "s"} resolved atomically.`,
      });
      refreshAll();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "No changes were applied — please try again.";
      toast({ title: "Batch resolve failed", description: msg, variant: "destructive" });
    },
  });

  const isLoading = pendingQ.isLoading;

  return (
    <div className="min-h-screen" style={{ background: C.ink, color: C.t1 }}>
      <div className="max-w-3xl mx-auto px-4 py-6">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/" data-testid="link-back-home">
            <Button variant="ghost" size="icon" aria-label="Back">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div className="flex-1">
            <h1 className="text-2xl font-bold">Proposed updates</h1>
            <p className="text-sm text-zinc-400">
              Your coaching team recomputes nutrition, supplements, and recovery whenever your numbers change. Review before they go live.
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-zinc-400" data-testid="status-loading">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading…
          </div>
        ) : pending.length === 0 ? (
          <Card style={{ background: C.ink2, borderColor: "rgba(255,255,255,0.08)" }} data-testid="status-empty">
            <CardContent className="py-10 text-center">
              <CheckCircle2 className="w-10 h-10 mx-auto mb-3" style={{ color: C.volt }} />
              <p className="text-sm text-zinc-300">
                No proposed updates — your plan is up to date.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            {pending.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 mb-4" data-testid="batch-actions">
                <span className="text-xs uppercase tracking-wide text-zinc-500 mr-1">
                  {pending.length} pending bundles
                </span>
                <Button
                  size="sm"
                  onClick={() => batchMutation.mutate("accept")}
                  disabled={batchMutation.isPending}
                  style={{ background: C.volt, color: "#000" }}
                  className="font-semibold hover:opacity-90"
                  data-testid="button-accept-all"
                >
                  <CheckCircle2 className="w-4 h-4 mr-2" /> Accept all selected
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => batchMutation.mutate("reject")}
                  disabled={batchMutation.isPending}
                  data-testid="button-reject-all"
                >
                  <XCircle className="w-4 h-4 mr-2" /> Dismiss all
                </Button>
              </div>
            )}
            <div className="space-y-4" data-testid="list-proposals">
              {pending.map((p) => (
                <ProposalCard
                  key={p.id}
                  proposal={p}
                  picks={getPicks(p)}
                  setPicks={(next) => setPicks(p, next)}
                />
              ))}
            </div>
          </>
        )}

        <div className="mt-8 border-t pt-4" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowHistory((v) => !v)}
            data-testid="button-toggle-history"
          >
            <History className="w-4 h-4 mr-2" />
            {showHistory ? "Hide history" : "Show resolved history"}
          </Button>
          {showHistory && (
            <div className="mt-3 space-y-3" data-testid="list-history">
              {historyQ.isLoading ? (
                <div className="text-zinc-500 text-sm flex items-center">
                  <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading history…
                </div>
              ) : (historyQ.data ?? []).filter((p) => p.status !== "pending").length === 0 ? (
                <p className="text-zinc-500 text-sm">No prior proposals yet.</p>
              ) : (
                (historyQ.data ?? [])
                  .filter((p) => p.status !== "pending")
                  .map((p) => <HistoryCard key={p.id} proposal={p} />)
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
