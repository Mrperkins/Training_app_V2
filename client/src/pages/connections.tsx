import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Activity, Watch, Smartphone, RefreshCw, Plug, PlugZap } from "lucide-react";

interface ProviderRow {
  id: "garmin" | "whoop" | "healthkit" | "manual";
  label: string;
  configured: boolean;
  requiresOAuth: boolean;
  connected: boolean;
  status: string;
  lastSyncAt: string | null;
  lastError: string | null;
}

const ICON: Record<ProviderRow["id"], any> = {
  garmin: Watch,
  whoop: Activity,
  healthkit: Smartphone,
  manual: Plug,
};

export default function ConnectionsPage() {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<{ providers: ProviderRow[] }>({
    queryKey: ["/api/wearables/connections"],
  });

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
        description: result?.message || "Wearable connection established.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/wearables/connections"] });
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
    },
  });

  return (
    <div className="max-w-3xl mx-auto p-4 space-y-4" data-testid="page-connections">
      <header className="space-y-1">
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-page-title">Connections</h1>
        <p className="text-sm text-muted-foreground">
          Link your wearables so VOLT can ingest HRV, sleep, and recovery signals into your training.
        </p>
      </header>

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
            return (
              <Card key={p.id} data-testid={`card-provider-${p.id}`}>
                <CardContent className="p-4 flex items-center gap-4">
                  <div className="h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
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
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {p.lastSyncAt
                        ? `Last sync ${new Date(p.lastSyncAt).toLocaleString()}`
                        : "Never synced"}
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
    </div>
  );
}
