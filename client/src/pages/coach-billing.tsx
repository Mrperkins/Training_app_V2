import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Check, AlertTriangle, ExternalLink, Users } from "lucide-react";

interface Tier {
  id: "starter" | "professional" | "elite" | "enterprise";
  name: string;
  priceCents: number;
  clientSlots: number;
  blurb: string;
}

interface BillingStatus {
  configured: boolean;
  billingTier: string;
  billingStatus: string;
  currentPeriodEnd: string | null;
  clientSlotLimit: number;
  clientCount: number;
  atLimit: boolean;
  hasStripeCustomer: boolean;
}

export default function CoachBillingPage() {
  const { toast } = useToast();

  const tiersQuery = useQuery<{ tiers: Tier[]; configured: boolean }>({
    queryKey: ["/api/coach/billing/tiers"],
  });

  const statusQuery = useQuery<BillingStatus>({
    queryKey: ["/api/coach/billing/status"],
  });

  const checkout = useMutation({
    mutationFn: async (tierId: string) => {
      const res = await apiRequest("POST", "/api/coach/billing/checkout", { tierId });
      return res.json();
    },
    onSuccess: (r) => {
      if (r?.url) { window.location.href = r.url; return; }
      toast({
        title: "Stripe not configured",
        description: r?.message || "Add Stripe keys to enable upgrades.",
        variant: "destructive",
      });
    },
    onError: (e: any) => toast({ title: "Checkout failed", description: e.message, variant: "destructive" }),
  });

  const portal = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/billing/portal");
      return res.json();
    },
    onSuccess: (r) => {
      if (r?.url) { window.location.href = r.url; return; }
      toast({ title: "Billing portal unavailable", description: r?.message, variant: "destructive" });
    },
  });

  const status = statusQuery.data;
  const tiers = tiersQuery.data?.tiers ?? [];
  const stripeConfigured = tiersQuery.data?.configured;

  return (
    <div className="max-w-5xl mx-auto p-4 space-y-6" data-testid="page-coach-billing">
      <header className="space-y-1">
        <h1 className="text-2xl font-black tracking-tight" data-testid="text-page-title">Trainer billing</h1>
        <p className="text-sm text-muted-foreground">
          Manage your VOLT plan, client capacity, and payment status.
        </p>
      </header>

      {!stripeConfigured && (
        <Card className="border-amber-500/30 bg-amber-950/10" data-testid="card-stripe-warning">
          <CardContent className="p-4 flex gap-3 items-start">
            <AlertTriangle className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-amber-300 mb-1">Stripe is not configured</p>
              <p className="text-muted-foreground">
                Tier upgrades won't be processed until <code className="px-1 rounded bg-muted">STRIPE_SECRET_KEY</code> and the
                price IDs <code className="px-1 rounded bg-muted">STRIPE_PRICE_PROFESSIONAL / ELITE / ENTERPRISE</code> are added to your environment secrets.
                You can still preview tiers and downgrade to the free Starter plan.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {status && (
        <Card data-testid="card-billing-status">
          <CardContent className="p-4 grid sm:grid-cols-3 gap-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Current plan</div>
              <div className="text-xl font-black capitalize" data-testid="text-current-tier">{status.billingTier}</div>
              <Badge variant={status.billingStatus === "active" ? "default" : status.billingStatus === "past_due" ? "destructive" : "outline"} className="mt-1 text-[10px]" data-testid="badge-billing-status">
                {status.billingStatus}
              </Badge>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Athletes</div>
              <div className="text-xl font-black tabular-nums" data-testid="text-client-count">
                {status.clientCount}<span className="text-sm font-medium text-muted-foreground">/{status.clientSlotLimit === 9999 ? "∞" : status.clientSlotLimit}</span>
              </div>
              {status.atLimit && (
                <p className="text-[11px] text-amber-400 mt-1" data-testid="text-at-limit">
                  At capacity — upgrade to invite more.
                </p>
              )}
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Renews</div>
              <div className="text-sm font-bold" data-testid="text-period-end">
                {status.currentPeriodEnd ? new Date(status.currentPeriodEnd).toLocaleDateString() : "—"}
              </div>
              {status.hasStripeCustomer && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 h-7 text-xs"
                  onClick={() => portal.mutate()}
                  disabled={portal.isPending}
                  data-testid="button-billing-portal"
                >
                  Manage payment <ExternalLink className="h-3 w-3 ml-1" />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {status?.billingStatus === "past_due" && (
        <Card className="border-red-500/40 bg-red-950/15" data-testid="card-dunning">
          <CardContent className="p-4 flex gap-3 items-start">
            <AlertTriangle className="h-4 w-4 text-red-400 mt-0.5 shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-red-300 mb-1">Payment failed</p>
              <p className="text-muted-foreground">
                Your last invoice could not be charged. Update your card via the billing portal to keep your roster active.
                Athletes remain accessible during the 7-day grace window.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {tiers.map(t => {
          const current = status?.billingTier === t.id;
          const priceMonthly = (t.priceCents / 100).toFixed(0);
          return (
            <Card key={t.id} className={current ? "border-primary" : ""} data-testid={`card-tier-${t.id}`}>
              <CardContent className="p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider" data-testid={`text-tier-name-${t.id}`}>{t.name}</h3>
                  <div className="text-2xl font-black tabular-nums mt-1" data-testid={`text-tier-price-${t.id}`}>
                    ${priceMonthly}<span className="text-xs font-medium text-muted-foreground">/mo</span>
                  </div>
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                    <Users className="h-3 w-3" /> {t.clientSlots === 9999 ? "Unlimited" : t.clientSlots} athletes
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground" data-testid={`text-tier-blurb-${t.id}`}>
                  <Check className="h-3 w-3 text-primary inline mr-1 -mt-0.5" />{t.blurb}
                </p>
                <Button
                  size="sm"
                  variant={current ? "outline" : "default"}
                  className="w-full h-8 text-xs"
                  disabled={current || checkout.isPending}
                  onClick={() => checkout.mutate(t.id)}
                  data-testid={`button-select-${t.id}`}
                >
                  {current ? "Current plan" : t.id === "starter" ? "Downgrade" : "Upgrade"}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
