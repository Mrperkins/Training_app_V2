/**
 * client/src/pages/connections.tsx
 *
 * Page: Connections. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Activity, Watch, Smartphone, RefreshCw, Plug, PlugZap,
  AlertTriangle, Hourglass, Settings2, CircleDot,
} from "lucide-react";

type ProviderId = "garmin" | "whoop" | "oura" | "healthkit" | "manual";
type Metric = "steps" | "heart_rate" | "sleep";

interface ProviderRow {
  id: ProviderId;
  label: string;
  configured: boolean;
  requiresOAuth: boolean;
  connected: boolean;
  status: string;
  lastSyncAt: string | null;
  lastSuccessfulSyncAt: string | null;
  lastError: string | null;
  deviceLabel: string | null;
  backfillStatus: "running" | "complete" | "failed" | null;
}

interface ConflictSample { provider: string; recordedDate: string; value: number }
interface Conflict { metric: Metric; samples: ConflictSample[] }
interface MetricPreference { id: number; userId: string; metric: Metric; provider: string }

const ICON: Record<ProviderId, any> = {
  garmin: Watch,
  whoop: Activity,
  oura: CircleDot,
  healthkit: Smartphone,
  manual: Plug,
};

const METRIC_LABEL: Record<Metric, string> = {
  steps: "Steps",
  heart_rate: "Resting heart rate",
  sleep: "Sleep duration",
};

function formatRelative(iso: string | null): string {
  if (!iso) return "never";
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function ConnectionsPage() {
  const { toast } = useToast();
  const [pickerMetric, setPickerMetric] = useState<Metric | null>(null);
  const [pickerProvider, setPickerProvider] = useState<string>("");

  const { data, isLoading } = useQuery<{ providers: ProviderRow[] }>({
    queryKey: ["/api/wearables/connections"],
  });
  const { data: conflictsData } = useQuery<{ conflicts: Conflict[] }>({
    queryKey: ["/api/wearables/conflicts"],
  });
  const { data: prefsData } = useQuery<{ preferences: MetricPreference[] }>({
    queryKey: ["/api/wearables/metric-preferences"],
  });

  const conflicts = conflictsData?.conflicts ?? [];
  const preferences = prefsData?.preferences ?? [];
  const prefByMetric = new Map(preferences.map(p => [p.metric, p.provider]));
  const connectedProviders = (data?.providers ?? []).filter(p => p.connected);

  const connect = useMutation({
    mutationFn: async (provider: string) => {
      const res = await apiRequest("POST", `/api/wearables/${provider}/connect`);
      return res.json();
    },
    onSuccess: (result) => {
      if (result?.authorizeUrl) {
        window.location.href = result.authorizeUrl;
        return;
      }
      toast({
        title: result?.configured === false ? "Connected (demo mode)" : "Connected",
        description: result?.backfillStarted
          ? "Pulling your last 7 days of biometrics in the background…"
          : (result?.message || "Wearable connection established."),
      });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/connections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/conflicts"] });
    },
    onError: (e: any) => toast({ title: "Connect failed", description: e.message, variant: "destructive" }),
  });

  const disconnect = useMutation({
    mutationFn: async (provider: string) => {
      const res = await apiRequest("DELETE", `/api/wearables/connections/${provider}`);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Disconnected" });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/connections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/conflicts"] });
    },
  });

  const sync = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/wearables/sync");
      return res.json();
    },
    onSuccess: (r) => {
      toast({ title: "Sync complete", description: `${r.synced || 0} sample(s) imported.` });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/connections"] });
      queryClient.invalidateQueries({ queryKey: ["/api/biometrics/me"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/conflicts"] });
    },
  });

  const setPreference = useMutation({
    mutationFn: async (input: { metric: Metric; provider: string }) => {
      const res = await apiRequest("PUT", "/api/wearables/metric-preferences", input);
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Preference saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/metric-preferences"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/conflicts"] });
      setPickerMetric(null);
      setPickerProvider("");
    },
    onError: (e: any) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });

  const activeBackfills = (data?.providers ?? []).filter(p => p.backfillStatus === "running");
  const failedBackfills = (data?.providers ?? []).filter(p => p.backfillStatus === "failed");
  const firstConflict = conflicts[0];

  const openPickerForMetric = (m: Metric) => {
    setPickerMetric(m);
    setPickerProvider(prefByMetric.get(m) ?? "");
  };

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-4" data-testid="page-connections">
      <header className="space-y-1">
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-page-title">Connections</h1>
        <p className="text-sm text-muted-foreground">
          Link your wearables so VOLT can ingest HRV, sleep, and recovery signals into your training.
        </p>
      </header>

      {activeBackfills.length > 0 && (
        <Card className="border-blue-500/30 bg-blue-500/5" data-testid="banner-backfill-running">
          <CardContent className="p-3 flex items-center gap-3">
            <Hourglass className="h-4 w-4 text-blue-400 animate-pulse" />
            <div className="flex-1 text-sm">
              <span className="font-semibold">Backfilling last 7 days</span>{" "}
              <span className="text-muted-foreground">
                from {activeBackfills.map(p => p.deviceLabel || p.label).join(", ")}.
                Charts will fill in shortly.
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {failedBackfills.length > 0 && (
        <Card className="border-amber-500/30 bg-amber-500/5" data-testid="banner-backfill-failed">
          <CardContent className="p-3 flex items-center gap-3">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <div className="flex-1 text-sm">
              <span className="font-semibold">Backfill incomplete</span>{" "}
              <span className="text-muted-foreground">
                We couldn't pull all 7 days from {failedBackfills.map(p => p.deviceLabel || p.label).join(", ")}.
                New data will still flow in normally.
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {firstConflict && (
        <Card className="border-amber-500/40 bg-amber-500/5" data-testid="banner-source-conflict">
          <CardContent className="p-3 flex items-center gap-3">
            <Settings2 className="h-4 w-4 text-amber-400" />
            <div className="flex-1 text-sm">
              <span className="font-semibold">Pick a source for {METRIC_LABEL[firstConflict.metric]}</span>{" "}
              <span className="text-muted-foreground">
                {firstConflict.samples.map(s => s.provider).join(" and ")} both report this metric.
                Choose which one VOLT should trust.
              </span>
            </div>
            <Button
              size="sm"
              onClick={() => openPickerForMetric(firstConflict.metric)}
              data-testid="button-resolve-conflict"
            >
              Choose
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          onClick={() => sync.mutate()}
          disabled={sync.isPending}
          data-testid="button-sync-all"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${sync.isPending ? "animate-spin" : ""}`} />
          Sync now
        </Button>
      </div>

      {isLoading ? (
        <Card><CardContent className="p-6 text-sm text-muted-foreground">Loading providers…</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {data?.providers.map(p => {
            const Icon = ICON[p.id];
            const failing = p.connected && !!p.lastError;
            return (
              <Card key={p.id} data-testid={`card-provider-${p.id}`}>
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold" data-testid={`text-provider-${p.id}`}>{p.label}</h3>
                      {p.connected ? (
                        <Badge variant="default" className="text-[10px] h-5" data-testid={`badge-${p.id}-status`}>
                          <PlugZap className="h-3 w-3 mr-1" /> Connected
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] h-5" data-testid={`badge-${p.id}-status`}>
                          Disconnected
                        </Badge>
                      )}
                      {!p.configured && p.requiresOAuth && (
                        <Badge variant="secondary" className="text-[10px] h-5" data-testid={`badge-${p.id}-config`}>
                          Demo mode
                        </Badge>
                      )}
                      {failing && (
                        <Badge variant="destructive" className="text-[10px] h-5" data-testid={`badge-${p.id}-failing`}>
                          <AlertTriangle className="h-3 w-3 mr-1" /> Sync failing
                        </Badge>
                      )}
                      {p.backfillStatus === "running" && (
                        <Badge variant="outline" className="text-[10px] h-5 border-blue-500/40 text-blue-300" data-testid={`badge-${p.id}-backfill`}>
                          <Hourglass className="h-3 w-3 mr-1 animate-pulse" /> Backfilling
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5" data-testid={`text-${p.id}-sync-meta`}>
                      {p.connected
                        ? `Last good sync ${formatRelative(p.lastSuccessfulSyncAt)}`
                        : (p.lastSyncAt
                          ? `Last sync ${new Date(p.lastSyncAt).toLocaleString()}`
                          : "Never synced")}
                    </p>
                    {p.lastError && (
                      <p className="text-[11px] text-amber-400 mt-1" data-testid={`text-${p.id}-error`}>{p.lastError}</p>
                    )}
                  </div>
                  {p.connected ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => disconnect.mutate(p.id)}
                      disabled={disconnect.isPending}
                      data-testid={`button-disconnect-${p.id}`}
                    >
                      Disconnect
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => connect.mutate(p.id)}
                      disabled={connect.isPending}
                      data-testid={`button-connect-${p.id}`}
                    >
                      Connect
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Settings: per-metric source-of-truth — visible whenever the user
          has 2+ connected providers OR has any preference saved. The latter
          case lets them clear/change a stale pick after disconnecting the
          previously preferred device, instead of being locked out of the
          settings UI. */}
      {(connectedProviders.length >= 2 || preferences.length > 0) && (
        <Card data-testid="card-source-of-truth">
          <CardContent className="p-4 space-y-3">
            <div>
              <h2 className="font-bold text-sm">Source of truth per metric</h2>
              <p className="text-xs text-muted-foreground">
                When multiple wearables report the same metric, VOLT uses the source you pick here.
              </p>
            </div>
            <div className="space-y-2">
              {(["steps", "heart_rate", "sleep"] as const).map(m => {
                const current = prefByMetric.get(m);
                return (
                  <div key={m} className="flex items-center justify-between gap-3 text-sm" data-testid={`row-pref-${m}`}>
                    <span>{METRIC_LABEL[m]}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground" data-testid={`text-pref-${m}`}>
                        {current ?? "auto (most recent)"}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openPickerForMetric(m)}
                        data-testid={`button-change-pref-${m}`}
                      >
                        Change
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={pickerMetric !== null} onOpenChange={(open) => { if (!open) setPickerMetric(null); }}>
        <DialogContent data-testid="dialog-source-picker">
          <DialogHeader>
            <DialogTitle>
              Choose source for {pickerMetric ? METRIC_LABEL[pickerMetric] : ""}
            </DialogTitle>
            <DialogDescription>
              VOLT will use this provider's reading whenever multiple wearables report this metric.
              You can change it later under Connections.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Select value={pickerProvider} onValueChange={setPickerProvider}>
              <SelectTrigger data-testid="select-source-provider">
                <SelectValue placeholder="Select a provider" />
              </SelectTrigger>
              <SelectContent>
                {connectedProviders.map(p => (
                  <SelectItem key={p.id} value={p.id} data-testid={`option-source-${p.id}`}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setPickerMetric(null)}
              data-testid="button-cancel-source"
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (pickerMetric && pickerProvider) {
                  setPreference.mutate({ metric: pickerMetric, provider: pickerProvider });
                }
              }}
              disabled={!pickerProvider || setPreference.isPending}
              data-testid="button-save-source"
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
