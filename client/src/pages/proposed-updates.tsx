import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, Apple, Dumbbell, Heart, Pill, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { C } from "@/lib/volt";
import type { PlanProposal, ProposalChange, ProposalDomain } from "@shared/schema";

const DOMAIN_META: Record<ProposalDomain, { label: string; icon: any; tint: string }> = {
  nutrition:   { label: "Nutrition",   icon: Apple,    tint: "#F59E0B" },
  workout:     { label: "Workout",     icon: Dumbbell, tint: "#3B82F6" },
  supplements: { label: "Supplements", icon: Pill,     tint: "#8B5CF6" },
  recovery:    { label: "Recovery",    icon: Heart,    tint: "#EC4899" },
};

function formatVal(v: number | string | null, unit?: string | null) {
  if (v == null || v === "") return "—";
  if (typeof v === "number") return `${v}${unit ? ` ${unit}` : ""}`;
  return String(v);
}

function ChangeRow({
  change, checked, onToggle,
}: {
  change: ProposalChange;
  checked: boolean;
  onToggle: (id: string, v: boolean) => void;
}) {
  const meta = DOMAIN_META[change.domain];
  const Icon = meta.icon;
  return (
    <div
      className="rounded-lg border p-3 flex gap-3 items-start"
      style={{ borderColor: "rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.02)" }}
      data-testid={`row-change-${change.id}`}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onToggle(change.id, v === true)}
        data-testid={`checkbox-change-${change.id}`}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span
            className="inline-flex items-center justify-center w-6 h-6 rounded"
            style={{ background: `${meta.tint}22`, color: meta.tint }}
          >
            <Icon size={14} />
          </span>
          <span className="text-sm font-semibold text-white">{change.label}</span>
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
        <p className="text-[10px] text-zinc-600 mt-1 uppercase tracking-wide">{change.sourceEngine}</p>
      </div>
    </div>
  );
}

function ProposalCard({ proposal }: { proposal: PlanProposal }) {
  const { toast } = useToast();
  const changes = (proposal.changes as ProposalChange[]) ?? [];
  // Default: every change starts checked.
  const [picks, setPicks] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(changes.map((c) => [c.id, true])),
  );
  const togglePick = (id: string, v: boolean) => setPicks((p) => ({ ...p, [id]: v }));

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
      for (const key of [
        "/api/proposals",
        "/api/profile",
        "/api/supplements",
        "/api/dashboard",
        "/api/recovery-routines",
        "/api/recovery-status",
        "/api/nutrition-logs",
        "/api/biometrics/me",
        "/api/check-in/today",
      ]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (err: any) => {
      toast({ title: "Could not save", description: err?.message || "Please try again", variant: "destructive" });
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
    <Card style={{ background: C.panel, borderColor: "rgba(255,255,255,0.08)" }} data-testid={`card-proposal-${proposal.id}`}>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base text-white">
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

export default function ProposedUpdatesPage() {
  const { data, isLoading } = useQuery<PlanProposal[]>({
    queryKey: ["/api/proposals"],
  });

  return (
    <div className="min-h-screen" style={{ background: C.ink, color: "#fff" }}>
      <div className="max-w-3xl mx-auto px-4 py-6">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/" data-testid="link-back-home">
            <Button variant="ghost" size="icon" aria-label="Back">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>
          <div>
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
        ) : !data || data.length === 0 ? (
          <Card style={{ background: C.panel, borderColor: "rgba(255,255,255,0.08)" }} data-testid="status-empty">
            <CardContent className="py-10 text-center">
              <CheckCircle2 className="w-10 h-10 mx-auto mb-3" style={{ color: C.volt }} />
              <h2 className="text-lg font-semibold mb-1">You're all caught up</h2>
              <p className="text-sm text-zinc-400">
                We'll surface new proposals here whenever a lab confirms, you log a new body composition, or your profile changes.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4" data-testid="list-proposals">
            {data.map((p) => <ProposalCard key={p.id} proposal={p} />)}
          </div>
        )}
      </div>
    </div>
  );
}
