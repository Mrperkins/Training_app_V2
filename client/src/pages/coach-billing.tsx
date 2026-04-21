import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ExternalLink } from "lucide-react";
import { C, Ic, Label, Num, ThinBar, tint, Dots } from "@/lib/volt";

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

const cardStyle = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
  padding: 16,
};

const voltCta = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "12px 16px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase" as const,
  border: "none",
};

const ghostBtn = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "'DM Sans',sans-serif",
  fontWeight: 600,
};

function statusColor(s: string) {
  if (s === "active") return C.emerald;
  if (s === "past_due") return C.crimson;
  return C.t4;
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

  const slotPct = status && status.clientSlotLimit > 0 && status.clientSlotLimit !== 9999
    ? status.clientCount / status.clientSlotLimit
    : 0;

  return (
    <div
      className="min-h-screen"
      style={{ background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif" }}
      data-testid="page-coach-billing"
    >
      <div className="max-w-5xl mx-auto p-4 space-y-6">
        <header className="space-y-2">
          <h1
            data-testid="text-page-title"
            style={{
              fontFamily: "'Rajdhani',sans-serif",
              fontWeight: 700,
              fontSize: 32,
              letterSpacing: -0.5,
              color: C.t1,
              lineHeight: 1,
            }}
          >
            Trainer Billing
          </h1>
          <p style={{ color: C.t4, fontSize: 13 }}>
            Manage your VOLT plan, client capacity, and payment status.
          </p>
        </header>

        {tiersQuery.isLoading && (
          <div style={{ ...cardStyle, display: "flex", justifyContent: "center" }}>
            <Dots />
          </div>
        )}

        {!stripeConfigured && !tiersQuery.isLoading && (
          <div
            data-testid="card-stripe-warning"
            style={{
              ...cardStyle,
              background: tint(C.amber, 8),
              border: `1px solid ${tint(C.amber, 30)}`,
              display: "flex",
              gap: 12,
              alignItems: "flex-start",
            }}
          >
            <Ic n="bolt" col={C.amber} sz={16} sx={{ marginTop: 2 }} />
            <div style={{ fontSize: 12 }}>
              <div style={{ color: C.amber, fontWeight: 700, marginBottom: 4 }}>
                Stripe is not configured
              </div>
              <p style={{ color: C.t4, lineHeight: 1.5 }}>
                Tier upgrades won't be processed until{" "}
                <code style={{ background: C.ink3, padding: "1px 5px", borderRadius: 4, color: C.t2 }}>
                  STRIPE_SECRET_KEY
                </code>{" "}
                and the price IDs{" "}
                <code style={{ background: C.ink3, padding: "1px 5px", borderRadius: 4, color: C.t2 }}>
                  STRIPE_PRICE_PROFESSIONAL / ELITE / ENTERPRISE
                </code>{" "}
                are added to your environment secrets. You can still preview tiers and downgrade to the free Starter plan.
              </p>
            </div>
          </div>
        )}

        {status && (
          <div data-testid="card-billing-status" style={cardStyle}>
            <div className="grid sm:grid-cols-3 gap-6">
              <div>
                <Label>Current Plan</Label>
                <div style={{ marginTop: 8 }}>
                  <Num size={28} color={C.t1}>
                    <span style={{ textTransform: "capitalize" }} data-testid="text-current-tier">
                      {status.billingTier}
                    </span>
                  </Num>
                </div>
                <div
                  data-testid="badge-billing-status"
                  style={{
                    display: "inline-block",
                    marginTop: 8,
                    padding: "3px 8px",
                    borderRadius: 4,
                    fontSize: 9,
                    fontWeight: 700,
                    letterSpacing: 2,
                    textTransform: "uppercase",
                    background: tint(statusColor(status.billingStatus), 13),
                    color: statusColor(status.billingStatus),
                  }}
                >
                  {status.billingStatus}
                </div>
              </div>

              <div>
                <Label>Athletes</Label>
                <div style={{ marginTop: 8 }} data-testid="text-client-count">
                  <Num
                    size={28}
                    color={C.t1}
                    unit={`/ ${status.clientSlotLimit === 9999 ? "∞" : status.clientSlotLimit}`}
                    unitSize={13}
                  >
                    {status.clientCount}
                  </Num>
                </div>
                {status.clientSlotLimit !== 9999 && (
                  <div style={{ marginTop: 10 }}>
                    <ThinBar
                      pct={slotPct}
                      color={status.atLimit ? C.crimson : C.volt}
                    />
                  </div>
                )}
                {status.atLimit && (
                  <p
                    data-testid="text-at-limit"
                    style={{ fontSize: 11, color: C.amber, marginTop: 6 }}
                  >
                    At capacity — upgrade to invite more.
                  </p>
                )}
              </div>

              <div>
                <Label>Renews</Label>
                <div
                  data-testid="text-period-end"
                  style={{
                    marginTop: 8,
                    fontFamily: "'Rajdhani',sans-serif",
                    fontWeight: 700,
                    fontSize: 18,
                    color: C.t2,
                  }}
                >
                  {status.currentPeriodEnd ? new Date(status.currentPeriodEnd).toLocaleDateString() : "—"}
                </div>
                {status.hasStripeCustomer && (
                  <button
                    onClick={() => portal.mutate()}
                    disabled={portal.isPending}
                    data-testid="button-billing-portal"
                    style={{
                      ...ghostBtn,
                      marginTop: 10,
                      padding: "8px 12px",
                      fontSize: 11,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      cursor: portal.isPending ? "default" : "pointer",
                      opacity: portal.isPending ? 0.5 : 1,
                    }}
                  >
                    {portal.isPending ? <Dots size={4} /> : <>Manage payment <ExternalLink className="h-3 w-3" /></>}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {status?.billingStatus === "past_due" && (
          <div
            data-testid="card-dunning"
            style={{
              ...cardStyle,
              background: tint(C.crimson, 10),
              border: `1px solid ${tint(C.crimson, 35)}`,
              display: "flex",
              gap: 12,
              alignItems: "flex-start",
            }}
          >
            <Ic n="bolt" col={C.crimson} sz={16} sx={{ marginTop: 2 }} />
            <div style={{ fontSize: 12 }}>
              <div style={{ color: C.crimson, fontWeight: 700, marginBottom: 4 }}>Payment failed</div>
              <p style={{ color: C.t4, lineHeight: 1.5 }}>
                Your last invoice could not be charged. Update your card via the billing portal to keep your roster active.
                Athletes remain accessible during the 7-day grace window.
              </p>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {tiers.map(t => {
            const current = status?.billingTier === t.id;
            const priceMonthly = (t.priceCents / 100).toFixed(0);
            return (
              <div
                key={t.id}
                data-testid={`card-tier-${t.id}`}
                style={{
                  ...cardStyle,
                  border: current ? `1px solid ${C.volt}` : `1px solid ${C.seam}`,
                  background: current ? tint(C.volt, 5) : C.ink2,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                }}
              >
                <div>
                  <Label color={current ? C.volt : C.t4}>
                    <span data-testid={`text-tier-name-${t.id}`}>{t.name}</span>
                  </Label>
                  <div style={{ marginTop: 8 }} data-testid={`text-tier-price-${t.id}`}>
                    <Num size={32} color={C.t1} unit="/mo" unitSize={12}>
                      ${priceMonthly}
                    </Num>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      marginTop: 6,
                      fontSize: 11,
                      color: C.t4,
                    }}
                  >
                    <Ic n="person" col={C.t4} sz={11} />
                    {t.clientSlots === 9999 ? "Unlimited" : t.clientSlots} athletes
                  </div>
                </div>

                <p
                  data-testid={`text-tier-blurb-${t.id}`}
                  style={{ fontSize: 11, color: C.t3, lineHeight: 1.5, display: "flex", gap: 6, alignItems: "flex-start" }}
                >
                  <Ic n="check" col={C.volt} sz={12} sx={{ marginTop: 2 }} />
                  <span>{t.blurb}</span>
                </p>

                <Button
                  disabled={current || checkout.isPending}
                  onClick={() => checkout.mutate(t.id)}
                  data-testid={`button-select-${t.id}`}
                  style={current ? ghostBtn : voltCta}
                  className="w-full"
                >
                  {checkout.isPending ? <Dots color={C.ink} size={4} /> : current ? "Current Plan" : t.id === "starter" ? "Downgrade" : "Upgrade"}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
