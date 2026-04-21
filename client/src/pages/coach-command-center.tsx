import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Zap, RefreshCw, AlertTriangle, Users, Megaphone, Video, UserPlus,
  Clock, CheckCircle2, ChevronRight, Sparkles, Inbox,
} from "lucide-react";

interface CoachAlert {
  id: number;
  coachUserId: string;
  clientUserId: string;
  type: string;
  severity: string;
  message: string | null;
  suggestedAction: string | null;
  payload: Record<string, unknown> | null;
  resolved: boolean;
  snoozedUntil: string | null;
  createdAt: string | null;
}

interface CoachBriefing {
  id: number;
  body: string;
  briefingDate: string;
  generatedAt: string | null;
}

interface CoachClientRow {
  clientUserId: string;
  displayName: string | null;
  totalWorkouts: number;
  lastWorkout: string | null;
}

const ALERT_LABEL: Record<string, string> = {
  hrv: "Recovery",
  nutrition: "Nutrition",
  missed: "Missed Sessions",
  pain: "Pain Report",
  pr: "Personal Record",
  billing: "Billing",
  pain_reported: "Pain Report",
  rough_session: "Rough Session",
};

const ALERT_TONE: Record<string, { bg: string; border: string; text: string; chip: string }> = {
  pain: { bg: "bg-red-500/10", border: "border-red-500/40", text: "text-red-300", chip: "bg-red-500 text-black" },
  pain_reported: { bg: "bg-red-500/10", border: "border-red-500/40", text: "text-red-300", chip: "bg-red-500 text-black" },
  missed: { bg: "bg-red-500/10", border: "border-red-500/40", text: "text-red-300", chip: "bg-red-500 text-black" },
  billing: { bg: "bg-orange-500/10", border: "border-orange-500/40", text: "text-orange-300", chip: "bg-orange-500 text-black" },
  hrv: { bg: "bg-orange-500/10", border: "border-orange-500/40", text: "text-orange-300", chip: "bg-orange-500 text-black" },
  rough_session: { bg: "bg-orange-500/10", border: "border-orange-500/40", text: "text-orange-300", chip: "bg-orange-500 text-black" },
  nutrition: { bg: "bg-blue-500/10", border: "border-blue-500/40", text: "text-blue-300", chip: "bg-blue-500 text-black" },
  pr: { bg: "bg-primary/10", border: "border-primary/40", text: "text-primary", chip: "bg-primary text-primary-foreground" },
};

function toneFor(type: string) {
  return ALERT_TONE[type] || { bg: "bg-muted/30", border: "border-border", text: "text-muted-foreground", chip: "bg-muted text-foreground" };
}

function formatToday(): string {
  const d = new Date();
  return d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }).toUpperCase();
}

export default function CoachCommandCenter() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const briefingQuery = useQuery<CoachBriefing>({ queryKey: ["/api/coach/briefing"] });
  const alertsQuery = useQuery<CoachAlert[]>({ queryKey: ["/api/coach/alerts"] });
  const clientsQuery = useQuery<CoachClientRow[]>({ queryKey: ["/api/coach/clients"] });

  const regenerateBriefing = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/briefing/regenerate");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/briefing"] });
      toast({ title: "Briefing refreshed" });
    },
    onError: (e: Error) => toast({ title: "Couldn't refresh briefing", description: e.message, variant: "destructive" }),
  });

  const triggerScan = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/alerts/scan");
      return res.json();
    },
    onSuccess: (data: { scanned: number; emitted: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: `Scan complete`, description: `${data.scanned} clients · ${data.emitted} new alerts` });
    },
  });

  const resolveAlert = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/coach/alerts/${id}/resolve`, { resolution: "resolved" });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: "Alert resolved" });
    },
  });

  const snoozeAlert = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/coach/alerts/${id}/snooze`, { hours: 24 });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/alerts"] });
      toast({ title: "Snoozed for 24h" });
    },
  });

  const openAlerts = (alertsQuery.data || []).filter(a => !a.resolved && (!a.snoozedUntil || new Date(a.snoozedUntil) < new Date()));
  const clientCount = clientsQuery.data?.length || 0;
  const eliteCount = (clientsQuery.data || []).filter(c => c.totalWorkouts >= 12).length;

  const QUICK_ACTIONS = [
    { label: "Triage", icon: Inbox, color: "text-amber-400", border: "border-amber-500/30", testId: "action-triage", onClick: () => setLocation("/coach/triage") },
    { label: "Broadcast", icon: Megaphone, color: "text-purple-400", border: "border-purple-500/30", testId: "action-broadcast", onClick: () => setLocation("/coach/broadcast") },
    { label: "Form Audit", icon: Video, color: "text-blue-400", border: "border-blue-500/30", testId: "action-formaudit", onClick: () => setLocation("/coach/form-audit") },
    { label: "Roster", icon: Users, color: "text-primary", border: "border-primary/30", testId: "action-roster", onClick: () => setLocation("/coach/roster") },
  ];

  return (
    <div className="max-w-lg mx-auto px-4 pt-6 pb-8 space-y-5">
      {/* Header */}
      <div data-testid="header-command-center">
        <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">{formatToday()}</div>
        <h1 className="font-display text-4xl leading-none mt-1">
          COMMAND<br />
          <span className="text-primary">CENTER</span>
        </h1>
      </div>

      {/* AI Daily Briefing */}
      <Card className="relative overflow-hidden border-primary/30 bg-gradient-to-br from-primary/10 via-primary/5 to-transparent" data-testid="card-briefing">
        <CardContent className="p-4 relative">
          <div className="flex justify-between items-center mb-3">
            <div className="flex gap-2 items-center">
              <Zap className="h-4 w-4 text-primary" fill="currentColor" />
              <span className="text-xs font-bold tracking-wider text-primary">VOLT AI MORNING BRIEFING</span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-primary hover:text-primary"
              onClick={() => regenerateBriefing.mutate()}
              disabled={regenerateBriefing.isPending}
              data-testid="button-regenerate-briefing"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${regenerateBriefing.isPending ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <div className="text-sm whitespace-pre-wrap leading-relaxed text-foreground/85 max-h-64 overflow-y-auto" data-testid="text-briefing-body">
            {briefingQuery.isLoading || regenerateBriefing.isPending
              ? <Skeleton className="h-32 w-full bg-muted/40" />
              : briefingQuery.data?.body || "Generating today's briefing…"}
          </div>
        </CardContent>
      </Card>

      {/* Stat tiles */}
      <div className="grid grid-cols-3 gap-2">
        <StatTile label="Clients" value={clientCount} sub="active" testId="stat-clients" tone="primary" />
        <StatTile label="Alerts" value={openAlerts.length} sub="need attention" testId="stat-alerts" tone={openAlerts.length > 0 ? "danger" : "muted"} />
        <StatTile label="Elite" value={eliteCount} sub="peak form" testId="stat-elite" tone="warning" />
      </div>

      {/* Auto-Regulation Alerts */}
      <section className="space-y-2">
        <div className="flex justify-between items-center">
          <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground flex items-center gap-1.5">
            <AlertTriangle className="h-3 w-3" /> Auto-Regulation Alerts
          </div>
          <button
            type="button"
            className="text-[11px] font-bold text-muted-foreground hover:text-foreground"
            onClick={() => triggerScan.mutate()}
            disabled={triggerScan.isPending}
            data-testid="button-rescan-alerts"
          >
            {triggerScan.isPending ? "Scanning…" : "Rescan now"}
          </button>
        </div>
        {alertsQuery.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : openAlerts.length === 0 ? (
          <Card className="border-border/40 bg-card/50">
            <CardContent className="p-4 flex items-center gap-3 text-sm text-muted-foreground" data-testid="empty-alerts">
              <CheckCircle2 className="h-4 w-4 text-primary" />
              All clear. No open alerts on your roster.
            </CardContent>
          </Card>
        ) : (
          openAlerts.map(a => {
            const tone = toneFor(a.type);
            // Trainer-billing alerts (from Stripe dunning) carry payload.target === "trainer"
            // and are coach-scoped (clientUserId === coachUserId); route them to /coach/billing.
            // Client-billing alerts (from ruleBilling) keep the existing per-client routing.
            const payload = (a.payload ?? {}) as { target?: string };
            const isTrainerBilling = a.type === "billing" && payload.target === "trainer";
            const clientName = isTrainerBilling
              ? "Trainer Billing"
              : (clientsQuery.data?.find(c => c.clientUserId === a.clientUserId)?.displayName || "Client");
            const targetHref = isTrainerBilling ? "/coach/billing" : `/coach/client/${a.clientUserId}`;
            return (
              <Card
                key={a.id}
                className={`${tone.bg} ${tone.border} border`}
                data-testid={`alert-${a.id}`}
              >
                <CardContent className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      onClick={() => setLocation(targetHref)}
                      className="text-left text-sm font-bold hover:underline"
                      data-testid={`alert-client-${a.id}`}
                    >
                      {clientName}
                    </button>
                    <Badge variant="outline" className={`${tone.text} text-[9px] tracking-wider uppercase border-transparent`}>
                      {ALERT_LABEL[a.type] || a.type}
                    </Badge>
                  </div>
                  <div className={`text-[12px] leading-snug ${tone.text}`} data-testid={`alert-message-${a.id}`}>
                    ⚠ {a.message || "Alert flagged"}
                  </div>
                  {a.suggestedAction && (
                    <div className="text-[11px] text-muted-foreground italic">→ {a.suggestedAction}</div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      className={`h-7 px-3 text-[11px] font-bold ${tone.chip} hover:opacity-90`}
                      onClick={() => resolveAlert.mutate(a.id)}
                      disabled={resolveAlert.isPending}
                      data-testid={`button-resolve-${a.id}`}
                    >
                      RESOLVE
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-3 text-[11px]"
                      onClick={() => snoozeAlert.mutate(a.id)}
                      disabled={snoozeAlert.isPending}
                      data-testid={`button-snooze-${a.id}`}
                    >
                      <Clock className="h-3 w-3 mr-1" /> SNOOZE 24H
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </section>

      <PendingApprovalsSection setLocation={setLocation} />


      {/* Quick Actions */}
      <section className="space-y-2">
        <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Quick Actions</div>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_ACTIONS.map(a => (
            <button
              key={a.label}
              onClick={a.onClick}
              data-testid={a.testId}
              className={`flex items-center gap-3 rounded-xl bg-card border ${a.border} px-3 py-3.5 text-left hover-elevate active-elevate-2`}
            >
              <a.icon className={`h-5 w-5 ${a.color}`} />
              <span className={`text-sm font-bold ${a.color}`}>{a.label}</span>
              <ChevronRight className="h-4 w-4 ml-auto text-muted-foreground" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function StatTile({
  label, value, sub, testId, tone,
}: {
  label: string;
  value: number | string;
  sub?: string;
  testId: string;
  tone: "primary" | "danger" | "warning" | "muted";
}) {
  const valueColor = {
    primary: "text-primary",
    danger: "text-red-400",
    warning: "text-orange-400",
    muted: "text-muted-foreground",
  }[tone];
  return (
    <div className="rounded-xl border border-border/60 bg-card px-3 py-3" data-testid={testId}>
      <div className="text-[9px] uppercase tracking-[0.18em] text-muted-foreground mb-1">{label}</div>
      <div className={`font-display text-2xl leading-none ${valueColor}`}>{value}</div>
      {sub && <div className="text-[10px] text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}

interface ProgressionSuggestion {
  id: number;
  clientName: string;
  clientUserId: string;
  liftLabel: string;
  suggestionType: string;
  currentWeight: number | null;
  proposedWeight: number | null;
  proposedReps: number | null;
  reasoning: string;
  confidence: number;
  status: string;
}

function confidenceTone(c: number) {
  if (c >= 92) return { ring: "border-green-500/40", text: "text-green-400", btn: "bg-green-500 hover:bg-green-500/90 text-black" };
  if (c >= 80) return { ring: "border-primary/40", text: "text-primary", btn: "bg-primary hover:bg-primary/90 text-primary-foreground" };
  if (c >= 70) return { ring: "border-amber-500/40", text: "text-amber-400", btn: "bg-amber-500 hover:bg-amber-500/90 text-black" };
  return { ring: "border-muted/40", text: "text-muted-foreground", btn: "bg-muted hover:bg-muted/90 text-foreground" };
}

function PendingApprovalsSection({ setLocation }: { setLocation: (s: string) => void }) {
  const { toast } = useToast();
  const suggestionsQuery = useQuery<ProgressionSuggestion[]>({
    queryKey: ["/api/coach/progression/suggestions", "pending", "limit", 3],
    queryFn: async () => {
      const res = await fetch(`/api/coach/progression/suggestions?status=pending&limit=3`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load suggestions");
      return res.json();
    },
  });
  const scanProgression = useMutation<{ emitted?: number }, Error, void>({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/progression/scan");
      return (await res.json()) as { emitted?: number };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["/api/coach/progression/suggestions"] });
      toast({ title: "AI scan complete", description: `${r?.emitted ?? 0} new progression suggestions` });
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

  const suggestions = (suggestionsQuery.data ?? []).slice(0, 3);

  return (
    <section className="space-y-2" data-testid="section-pending-approvals">
      <div className="flex items-center justify-between">
        <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="h-3 w-3" /> Pending AI Approvals
        </div>
        <button
          onClick={() => setLocation("/coach/approvals")}
          data-testid="button-view-all-approvals"
          className="text-[11px] uppercase tracking-[0.14em] text-primary hover:underline"
        >
          View all
        </button>
      </div>
      {suggestionsQuery.isLoading ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : suggestions.length === 0 ? (
        <Card className="border-dashed border-border/60 bg-card/40" data-testid="card-approvals-empty">
          <CardContent className="p-4 text-sm text-muted-foreground space-y-2">
            <div className="text-[12px] leading-relaxed">No new progression suggestions. Run a scan to evaluate the latest sessions.</div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => scanProgression.mutate()}
              disabled={scanProgression.isPending}
              data-testid="button-scan-progression"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${scanProgression.isPending ? "animate-spin" : ""}`} />
              {scanProgression.isPending ? "Scanning…" : "Scan progressions"}
            </Button>
          </CardContent>
        </Card>
      ) : (
        suggestions.map(s => {
          const tone = confidenceTone(s.confidence);
          return (
            <Card key={s.id} className={`bg-card border ${tone.ring}`} data-testid={`card-approval-${s.id}`}>
              <CardContent className="p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-foreground truncate" data-testid={`text-approval-client-${s.id}`}>{s.clientName}</div>
                    <div className={`text-[12px] ${tone.text} mt-0.5`} data-testid={`text-approval-change-${s.id}`}>
                      {s.liftLabel}: {s.currentWeight ?? "—"} → {s.proposedWeight ?? "—"} lbs ({s.proposedReps} reps)
                    </div>
                    <div className="text-[11px] text-muted-foreground italic mt-1">{s.reasoning}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-[11px] font-bold ${tone.text}`} data-testid={`text-confidence-${s.id}`}>{s.confidence}%</div>
                    <div className="text-[9px] text-muted-foreground">confidence</div>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => approveOne.mutate(s.id)}
                    disabled={approveOne.isPending}
                    data-testid={`button-approve-${s.id}`}
                    className={`flex-1 ${tone.btn} rounded-md text-[11px] font-bold py-1.5 disabled:opacity-50`}
                  >
                    ✓ APPROVE & PUSH
                  </button>
                  <button
                    onClick={() => setLocation(`/coach/approvals?edit=${s.id}`)}
                    data-testid={`button-edit-${s.id}`}
                    className="border border-border rounded-md text-[11px] text-muted-foreground px-3 py-1.5 hover-elevate"
                  >
                    EDIT
                  </button>
                  <button
                    onClick={() => dismissOne.mutate(s.id)}
                    disabled={dismissOne.isPending}
                    data-testid={`button-dismiss-${s.id}`}
                    className="border border-border rounded-md text-[11px] text-muted-foreground px-2.5 py-1.5 hover-elevate"
                  >
                    ✕
                  </button>
                </div>
              </CardContent>
            </Card>
          );
        })
      )}
    </section>
  );
}
