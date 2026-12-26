/**
 * client/src/pages/connections.tsx
 *
 * Page: Connections. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { brandName } from "@/lib/tenant";
import { useMemo, useState } from "react";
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
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Activity, Watch, Smartphone, RefreshCw, Plug, PlugZap,
  AlertTriangle, Hourglass, Settings2, CircleDot, Apple,
  CheckCircle2, Heart, Moon, Zap, Scale, Bike, Footprints,
} from "lucide-react";
import { asDate } from "@/lib/dates";

type ProviderId = "garmin" | "whoop" | "oura" | "withings" | "strava" | "fitbit" | "healthkit" | "manual";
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
  // Backend writes either "complete" / "failed" / null, or "running"
  // optionally suffixed with ":NN" where NN is the 0-99 percent done
  // for the in-flight 90-day backfill. Treat any "running" prefix as
  // in-flight; parse the suffix for the progress badge.
  backfillStatus: string | null;
}

function parseBackfillProgress(status: string | null | undefined): number | null {
  if (!status) return null;
  const m = /^running(?::(\d{1,3}))?$/.exec(status);
  if (!m) return null;
  if (!m[1]) return null;
  const pct = Number(m[1]);
  if (!Number.isFinite(pct)) return null;
  return Math.max(0, Math.min(99, Math.round(pct)));
}

function isBackfillRunning(status: string | null | undefined): boolean {
  return !!status && status.startsWith("running");
}

interface ConflictSample { provider: string; recordedDate: string; value: number }
interface Conflict { metric: Metric; samples: ConflictSample[] }
interface MetricPreference { id: number; userId: string; metric: Metric; provider: string }

const ICON: Record<ProviderId, any> = {
  garmin: Watch,
  whoop: Activity,
  oura: CircleDot,
  withings: Scale,
  strava: Bike,
  fitbit: Footprints,
  healthkit: Smartphone,
  manual: Plug,
};

const METRIC_LABEL: Record<Metric, string> = {
  steps: "Steps",
  heart_rate: "Resting heart rate",
  sleep: "Sleep duration",
};

const APPLE_HEALTH_FAQ: Array<{ device: string; note: string }> = [
  { device: "Apple Watch", note: "Workouts, heart rate, ECG, and sleep stages flow in automatically." },
  { device: "Renpho / Wyze / Eufy / Tanita scales", note: "Weigh in on the scale — the vendor app writes weight + body-fat % to Apple Health." },
  { device: "Eight Sleep Pod / Hatch Restore", note: "Sleep duration and HRV from the mattress / clock app." },
  { device: "FreeStyle Libre (CGM)", note: "Glucose readings via the LibreLink → Apple Health bridge." },
  { device: "Tonal / Tempo", note: "Strength workouts logged by the unit's companion app." },
  { device: "Hydrow / Concept2 ErgData", note: "Rowing sessions with distance, pace, and heart rate." },
  { device: "Peloton (Bike / Tread)", note: "Workout summaries with duration and calories burned." },
  { device: "Strava / Nike Run Club / MapMyRun", note: "Outdoor runs and rides logged through their iOS app." },
  { device: "MyFitnessPal / Lose It! / Cronometer", note: "Daily nutrition totals (calories, macros) sync via Apple Health." },
];

const APPLE_HEALTH_STEPS: Array<{ title: string; body: string }> = [
  {
    title: "Install the Aithōs Bridge from the App Store",
    body: "Search “Aithōs Bridge” on your iPhone and install it. The Bridge runs in the background and forwards new Apple Health samples to your app — you only need to install it once.",
  },
  {
    title: "Grant Apple Health read access",
    body: "When the Bridge opens, iOS will ask which categories to share. Enable at least Weight, Heart Rate, Resting Heart Rate, Sleep, and Workouts. You can always change this later under Settings → Health → Data Access.",
  },
  {
    title: "Confirm a test sample arrives",
    body: "Open the Health app and add a sample weight (or wear your watch for a few minutes). Within ~60 seconds it should appear here as “Receiving …”. Tap “Sync now” above if you don’t want to wait.",
  },
];

function detectPlatform(): "ios" | "android" | "other" {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  // iPadOS 13+ reports as Mac; touch + Mac is the canonical fallback.
  const isIOS = /iPad|iPhone|iPod/.test(ua)
    || (ua.includes("Mac") && typeof document !== "undefined" && "ontouchend" in document);
  if (isIOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

interface BiometricRow {
  source: string;
  hrvMs: number | null;
  restingHrBpm: number | null;
  sleepHours: number | null;
  recoveryScore: number | null;
}

const HEALTHKIT_METRIC_DEFS: Array<{
  key: keyof BiometricRow;
  label: string;
  Icon: typeof Heart;
}> = [
  { key: "restingHrBpm", label: "Heart rate", Icon: Heart },
  { key: "sleepHours", label: "Sleep", Icon: Moon },
  { key: "hrvMs", label: "HRV", Icon: Activity },
  { key: "recoveryScore", label: "Recovery", Icon: Zap },
];

function formatRelative(iso: string | null): string {
  if (!iso) return "never";
  const ms = Date.now() - asDate(iso).getTime();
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
  const [healthKitOnboardingOpen, setHealthKitOnboardingOpen] = useState(false);
  const platform = useMemo(detectPlatform, []);

  const { data, isLoading } = useQuery<{ providers: ProviderRow[] }>({
    queryKey: ["/api/wearables/connections"],
  });
  const { data: conflictsData } = useQuery<{ conflicts: Conflict[] }>({
    queryKey: ["/api/wearables/conflicts"],
  });
  const { data: prefsData } = useQuery<{ preferences: MetricPreference[] }>({
    queryKey: ["/api/wearables/metric-preferences"],
  });
  const { data: biometrics } = useQuery<BiometricRow[]>({
    queryKey: ["/api/biometrics/me"],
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
          ? "Pulling your biometric history in the background…"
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

  const activeBackfills = (data?.providers ?? []).filter(p => isBackfillRunning(p.backfillStatus));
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
          Link your wearables so {brandName()} can ingest HRV, sleep, and recovery signals into your training.
        </p>
      </header>

      {activeBackfills.length > 0 && (
        <Card className="border-blue-500/30 bg-blue-500/5" data-testid="banner-backfill-running">
          <CardContent className="p-3 flex items-center gap-3">
            <Hourglass className="h-4 w-4 text-blue-400 animate-pulse" />
            <div className="flex-1 text-sm">
              <span className="font-semibold">Backfilling history</span>{" "}
              <span className="text-muted-foreground">
                from {activeBackfills.map(p => {
                  const pct = parseBackfillProgress(p.backfillStatus);
                  const name = p.deviceLabel || p.label;
                  return pct != null ? `${name} (${pct}%)` : name;
                }).join(", ")}.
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
                We couldn't pull the full history from {failedBackfills.map(p => p.deviceLabel || p.label).join(", ")}.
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
                Choose which one {brandName()} should trust.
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

      {(() => {
        const healthkit = data?.providers.find(p => p.id === "healthkit");
        if (!healthkit) return null;
        const flowingMetrics = HEALTHKIT_METRIC_DEFS.filter(({ key }) =>
          (biometrics ?? []).some(b => b.source === "healthkit" && b[key] != null),
        );
        const isAndroid = platform === "android";
        return (
          <Card
            className="border-emerald-500/30 bg-emerald-500/5"
            data-testid="card-apple-health-hero"
          >
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 rounded-lg bg-background flex items-center justify-center shrink-0">
                  <Apple className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold" data-testid="text-provider-healthkit">
                      Apple Health
                    </h3>
                    <Badge variant="secondary" className="text-[10px] h-5">
                      Catch-all for iOS
                    </Badge>
                    {healthkit.connected && (
                      <Badge variant="default" className="text-[10px] h-5" data-testid="badge-healthkit-status">
                        <PlugZap className="h-3 w-3 mr-1" /> Connected
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Connect any device that writes to Apple Health — scales,
                    sleep mats, CGMs, connected gym equipment — and {brandName()}
                    picks it up automatically. No separate connection
                    needed.
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1.5" data-testid="text-healthkit-sync-meta">
                    {healthkit.connected
                      ? `Last good sync ${formatRelative(healthkit.lastSuccessfulSyncAt)}`
                      : "Not yet connected"}
                  </p>
                </div>
              </div>

              {flowingMetrics.length > 0 && (
                <div className="flex flex-wrap gap-1.5" data-testid="list-healthkit-metrics">
                  <span
                    className="text-[11px] text-muted-foreground self-center"
                    data-testid="text-healthkit-metric-count"
                  >
                    Receiving {flowingMetrics.length} metric{flowingMetrics.length === 1 ? "" : "s"}:
                  </span>
                  {flowingMetrics.map(({ key, label, Icon }) => (
                    <Badge
                      key={key}
                      variant="outline"
                      className="text-[10px] h-5 border-emerald-500/40 text-emerald-300"
                      data-testid={`badge-healthkit-metric-${key}`}
                    >
                      <Icon className="h-3 w-3 mr-1" /> {label}
                    </Badge>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {isAndroid ? (
                  <Badge
                    variant="outline"
                    className="text-[11px]"
                    data-testid="badge-android-coming-soon"
                  >
                    Coming soon: Health Connect for Android
                  </Badge>
                ) : (
                  <>
                    <Button
                      size="sm"
                      onClick={() => setHealthKitOnboardingOpen(true)}
                      data-testid="button-healthkit-setup"
                    >
                      {healthkit.connected ? "Setup guide" : "Set up Apple Health"}
                    </Button>
                    {healthkit.connected && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => disconnect.mutate("healthkit")}
                        disabled={disconnect.isPending}
                        data-testid="button-disconnect-healthkit"
                      >
                        Disconnect
                      </Button>
                    )}
                  </>
                )}
              </div>

              <Accordion type="single" collapsible data-testid="accordion-healthkit-faq">
                <AccordionItem value="devices" className="border-b-0">
                  <AccordionTrigger className="text-xs py-2 hover:no-underline">
                    Which devices work with Apple Health?
                  </AccordionTrigger>
                  <AccordionContent>
                    <ul className="space-y-2 text-xs">
                      {APPLE_HEALTH_FAQ.map(item => (
                        <li
                          key={item.device}
                          className="flex gap-2"
                          data-testid={`text-faq-${item.device.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 text-emerald-400 shrink-0" />
                          <div>
                            <span className="font-semibold">{item.device}</span>{" "}
                            <span className="text-muted-foreground">— {item.note}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </CardContent>
          </Card>
        );
      })()}

      {isLoading ? (
        <Card><CardContent className="p-6 text-sm text-muted-foreground">Loading providers…</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {data?.providers.filter(p => p.id !== "healthkit").map(p => {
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
                      {!p.configured && p.requiresOAuth && !p.connected && (
                        <Badge variant="secondary" className="text-[10px] h-5" data-testid={`badge-${p.id}-config`}>
                          {import.meta.env.DEV ? "Demo mode" : "Coming soon"}
                        </Badge>
                      )}
                      {failing && (
                        <Badge variant="destructive" className="text-[10px] h-5" data-testid={`badge-${p.id}-failing`}>
                          <AlertTriangle className="h-3 w-3 mr-1" /> Sync failing
                        </Badge>
                      )}
                      {isBackfillRunning(p.backfillStatus) && (() => {
                        const pct = parseBackfillProgress(p.backfillStatus);
                        return (
                          <Badge variant="outline" className="text-[10px] h-5 border-blue-500/40 text-blue-300" data-testid={`badge-${p.id}-backfill`}>
                            <Hourglass className="h-3 w-3 mr-1 animate-pulse" />
                            {pct != null ? `Backfilling ${pct}%` : "Backfilling"}
                          </Badge>
                        );
                      })()}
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
                      disabled={connect.isPending || (!p.configured && p.requiresOAuth && !import.meta.env.DEV)}
                      data-testid={`button-connect-${p.id}`}
                    >
                      {!p.configured && p.requiresOAuth && !import.meta.env.DEV ? "Not yet" : "Connect"}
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
                When multiple wearables report the same metric, {brandName()} uses the source you pick here.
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

      <Dialog
        open={healthKitOnboardingOpen}
        onOpenChange={setHealthKitOnboardingOpen}
      >
        <DialogContent data-testid="dialog-healthkit-onboarding">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Apple className="h-5 w-5" /> Set up Apple Health
            </DialogTitle>
            <DialogDescription>
              Three steps. Once finished, every device that writes to
              Apple Health will flow into {brandName()} automatically.
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 py-2">
            {APPLE_HEALTH_STEPS.map((step, idx) => {
              const healthkit = data?.providers.find(p => p.id === "healthkit");
              const done = idx === 2
                ? !!healthkit?.lastSuccessfulSyncAt
                : !!healthkit?.connected;
              return (
                <li
                  key={step.title}
                  className="flex gap-3"
                  data-testid={`step-healthkit-${idx + 1}`}
                >
                  <div className="shrink-0 mt-0.5">
                    {done ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <div className="h-5 w-5 rounded-full border border-muted-foreground/40 flex items-center justify-center text-[11px] font-bold text-muted-foreground">
                        {idx + 1}
                      </div>
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-semibold">{step.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{step.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="ghost"
              onClick={() => setHealthKitOnboardingOpen(false)}
              data-testid="button-healthkit-close"
            >
              Close
            </Button>
            {!data?.providers.find(p => p.id === "healthkit")?.connected && (
              <Button
                onClick={() => connect.mutate("healthkit")}
                disabled={connect.isPending}
                data-testid="button-healthkit-mark-connected"
              >
                I've installed the Bridge
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={pickerMetric !== null} onOpenChange={(open) => { if (!open) setPickerMetric(null); }}>
        <DialogContent data-testid="dialog-source-picker">
          <DialogHeader>
            <DialogTitle>
              Choose source for {pickerMetric ? METRIC_LABEL[pickerMetric] : ""}
            </DialogTitle>
            <DialogDescription>
              {brandName()} will use this provider's reading whenever multiple wearables report this metric.
              You can change it later under Connections.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Select value={pickerProvider} onValueChange={setPickerProvider}>
              <SelectTrigger aria-label="Source provider" data-testid="select-source-provider">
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
