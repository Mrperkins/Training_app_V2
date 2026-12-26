/**
 * client/src/pages/coach-billing.tsx
 *
 * Page: Coach Billing. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { ExternalLink } from "lucide-react";
import { C, Ic, Label, Num, ThinBar, tint, Dots } from "@/lib/volt";

type CoachTierId = "solo" | "studio" | "pro" | "agency";

interface CoachTier {
  id: CoachTierId;
  name: string;
  monthlyCents: number;
  yearlyCents: number;
  activeClientCap: number;
  pooledAiCap: number;
  overageCents: number;
  extraSeatCents: number;
  blurb: string;
  popular?: boolean;
}

interface BillingStatus {
  configured: boolean;
  billingTier: string;
  billingStatus: string;
  standing?: "paying" | "trial" | "ended";
  trialEndsAt?: string;
  billingInterval: "month" | "year" | null;
  currentPeriodEnd: string | null;
  grandfathered: boolean;
  legacyTier: { name: string; clientSlots: number } | null;
  // New per-active-client model
  activeClients: number;
  activeCap: number;
  atActiveLimit: boolean;
  activeWindowDays: number;
  totalClients: number;
  pooledAi: {
    cap: number;
    used: number;
    remaining: number;
    overageCount: number;
    overageRateCents: number;
    projectedOverageCents: number;
    cycleStart: string;
  };
  extraSeats: number;
  extraSeatCents: number;
  // Legacy back-compat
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
  fontFamily: "var(--font-display)",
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
  fontFamily: "var(--font-sans)",
  fontWeight: 600,
};

function statusColor(s: string) {
  if (s === "active" || s === "trialing") return C.emerald;
  if (s === "past_due" || s === "canceled") return C.crimson;
  return C.t4;
}

function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function CoachBillingPage() {
  const { toast } = useToast();
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [refCode, setRefCode] = useState<string>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get("ref");
      return p || localStorage.getItem("volt_ref") || "";
    } catch { return ""; }
  });
  const [refStatus, setRefStatus] = useState<"idle" | "valid" | "invalid">("idle");

  const tiersQuery = useQuery<{ tiers: CoachTier[]; configured: boolean; activeWindowDays: number }>({
    queryKey: ["/api/coach/billing/tiers"],
  });

  const statusQuery = useQuery<BillingStatus>({
    queryKey: ["/api/coach/billing/status"],
  });

  const checkout = useMutation({
    mutationFn: async (vars: { tierId: string; interval: "month" | "year" }) => {
      const res = await apiRequest("POST", "/api/coach/billing/checkout", vars);
      return res.json();
    },
    onSuccess: (r) => {
      if (r?.url) { window.location.href = r.url; return; }
      toast({
        title: "Payments aren't switched on yet",
        description: r?.message || "You haven't been charged. Try again soon.",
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

  const activePct = status && status.activeCap > 0
    ? Math.min(1, status.activeClients / status.activeCap)
    : 0;
  const poolPct = status && status.pooledAi.cap > 0
    ? Math.min(1, status.pooledAi.used / status.pooledAi.cap)
    : 0;

  return (
    <div
      className="min-h-screen"
      style={{ background: C.ink, color: C.t1, fontFamily: "var(--font-sans)" }}
      data-testid="page-coach-billing"
    >
      <div className="max-w-5xl mx-auto p-4 space-y-6">
        <header className="space-y-2">
          <h1
            data-testid="text-page-title"
            style={{
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 32,
              letterSpacing: -0.5,
              color: C.t1,
              lineHeight: 1,
            }}
          >
            Coach Billing
          </h1>
          <p style={{ color: C.t4, fontSize: 13 }}>
            Each plan covers a number of active clients, the ones who trained in the
            last 14 days. Clients you already have are never cut off.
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
                Payments aren't switched on yet
              </div>
              <p style={{ color: C.t4, lineHeight: 1.5 }}>
                You can look at the plans now. Checkout opens as soon as payments
                are on, and nothing is charged until then.
              </p>
            </div>
          </div>
        )}

        {status?.grandfathered && status.legacyTier && (
          <div
            data-testid="card-grandfathered"
            style={{
              ...cardStyle,
              background: tint(C.volt, 6),
              border: `1px solid ${tint(C.volt, 30)}`,
              display: "flex",
              gap: 12,
              alignItems: "flex-start",
            }}
          >
            <Ic n="bolt" col={C.volt} sz={16} sx={{ marginTop: 2 }} />
            <div style={{ fontSize: 12 }}>
              <div style={{ color: C.volt, fontWeight: 700, marginBottom: 4 }}>
                Grandfathered: {status.legacyTier.name}
              </div>
              <p style={{ color: C.t4, lineHeight: 1.5 }}>
                You're on a legacy plan ({status.legacyTier.clientSlots} client
                slots, no pooled AI). Pick any new tier below to migrate — your
                billing history and roster stay intact.
              </p>
            </div>
          </div>
        )}

        {status && (
          <div data-testid="card-billing-status" style={cardStyle}>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Plan */}
              <div>
                <Label>Current Plan</Label>
                <div style={{ marginTop: 8 }}>
                  <Num size={28} color={C.t1}>
                    <span style={{ textTransform: "capitalize" }} data-testid="text-current-tier">
                      {status.standing === "trial" ? "Free trial" : status.standing === "ended" ? "No plan" : status.billingTier}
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
                  {status.standing === "trial" && status.trialEndsAt ? `Ends ${new Date(status.trialEndsAt).toLocaleDateString()}` : status.standing === "ended" ? "Trial ended" : status.billingStatus}{status.billingInterval ? ` · ${status.billingInterval === "year" ? "annual" : "monthly"}` : ""}
                </div>
              </div>

              {/* Active clients */}
              <div>
                <Label>Active Clients ({status.activeWindowDays}d)</Label>
                <div style={{ marginTop: 8 }} data-testid="text-active-count">
                  <Num
                    size={28}
                    color={C.t1}
                    unit={`/ ${status.activeCap >= 9999 ? "∞" : status.activeCap}`}
                    unitSize={13}
                  >
                    {status.activeClients}
                  </Num>
                </div>
                {status.activeCap < 9999 && (
                  <div style={{ marginTop: 10 }}>
                    <ThinBar pct={activePct} color={status.atActiveLimit ? C.amber : C.volt} />
                  </div>
                )}
                <p style={{ fontSize: 10, color: C.t4, marginTop: 6 }}>
                  {status.totalClients} total roster
                </p>
                {status.atActiveLimit && !status.grandfathered && (
                  <p
                    data-testid="text-at-limit"
                    style={{ fontSize: 11, color: C.amber, marginTop: 4 }}
                  >
                    At active cap — upgrade for more.
                  </p>
                )}
              </div>

              {/* Pooled AI */}
              <div>
                <Label>AI Pool (this cycle)</Label>
                <div style={{ marginTop: 8 }} data-testid="text-pool-usage">
                  <Num
                    size={28}
                    color={C.t1}
                    unit={`/ ${status.pooledAi.cap}`}
                    unitSize={13}
                  >
                    {status.pooledAi.used}
                  </Num>
                </div>
                {status.pooledAi.cap > 0 ? (
                  <div style={{ marginTop: 10 }}>
                    <ThinBar pct={poolPct} color={poolPct >= 1 ? C.amber : C.volt} />
                  </div>
                ) : (
                  <p style={{ fontSize: 10, color: C.t4, marginTop: 6 }}>
                    No pooled AI on this tier — clients self-upgrade for AI Video Coach.
                  </p>
                )}
                {status.pooledAi.overageCount > 0 && (
                  <p
                    data-testid="text-overage"
                    style={{ fontSize: 11, color: C.amber, marginTop: 6 }}
                  >
                    +{status.pooledAi.overageCount} overage · projected $
                    {formatCents(status.pooledAi.projectedOverageCents)}
                  </p>
                )}
              </div>

              {/* Renews */}
              <div>
                <Label>Renews</Label>
                <div
                  data-testid="text-period-end"
                  style={{
                    marginTop: 8,
                    fontFamily: "var(--font-display)",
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
                Your last invoice could not be charged. Update your card via the
                billing portal to keep your roster active.
              </p>
            </div>
          </div>
        )}

        {/* Interval toggle */}
        <div
          data-testid="toggle-interval"
          style={{
            display: "inline-flex",
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 8,
            padding: 3,
            gap: 0,
          }}
        >
          {(["month", "year"] as const).map((iv) => {
            const active = interval === iv;
            return (
              <button
                key={iv}
                onClick={() => setInterval(iv)}
                data-testid={`button-interval-${iv}`}
                style={{
                  padding: "8px 16px",
                  borderRadius: 6,
                  background: active ? C.volt : "transparent",
                  color: active ? C.ink : C.t3,
                  border: "none",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: 12,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  cursor: "pointer",
                }}
              >
                {iv === "month" ? "Monthly" : "Annual (save 17%)"}
              </button>
            );
          })}
        </div>

        <div
          data-testid="affiliate-code-coach"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 8,
            padding: 12,
            maxWidth: 480,
          }}
        >
          <input
            data-testid="input-affiliate-code"
            value={refCode}
            onChange={e => { setRefCode(e.target.value.toUpperCase()); setRefStatus("idle"); }}
            placeholder="Affiliate code (optional)"
            style={{
              flex: 1,
              padding: "8px 10px",
              borderRadius: 6,
              border: `1px solid ${C.seam}`,
              background: C.ink,
              color: C.t1,
              fontFamily: "ui-monospace,monospace",
              fontSize: 12,
            }}
          />
          <button
            data-testid="button-apply-affiliate"
            onClick={async () => {
              const code = refCode.trim();
              if (!code) return;
              try {
                const res = await apiRequest("POST", "/api/affiliate/validate", { code });
                const j = await res.json();
                if (j.valid) {
                  setRefStatus("valid");
                  toast({ title: "Code applied", description: `${j.discountPct}% off your first ${j.discountMonths} months.` });
                } else {
                  setRefStatus("invalid");
                  toast({ title: "Invalid code", description: j.error || "Code not recognized.", variant: "destructive" });
                }
              } catch (e: any) {
                setRefStatus("invalid");
                toast({ title: "Couldn't apply code", description: e.message, variant: "destructive" });
              }
            }}
            style={{
              padding: "8px 14px",
              borderRadius: 6,
              background: C.volt,
              color: C.ink,
              border: "none",
              fontFamily: "var(--font-display)",
              fontWeight: 700,
              fontSize: 12,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              cursor: "pointer",
            }}
          >
            Apply
          </button>
          {refStatus === "valid" && (
            <span data-testid="text-affiliate-applied" style={{ color: C.volt, fontSize: 11 }}>✓ Applied</span>
          )}
          {refStatus === "invalid" && (
            <span style={{ color: "#ef4444", fontSize: 11 }}>Invalid</span>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {tiers.map(t => {
            const current = status?.billingTier === t.id && status?.billingInterval === interval;
            const cents = interval === "year" ? t.yearlyCents : t.monthlyCents;
            const display = (cents / 100).toFixed(0);
            const monthlyEquiv = interval === "year" ? (t.yearlyCents / 1200).toFixed(0) : null;
            return (
              <div
                key={t.id}
                data-testid={`card-tier-${t.id}`}
                style={{
                  ...cardStyle,
                  border: current ? `1px solid ${C.volt}` : t.popular ? `1px solid ${tint(C.volt, 50)}` : `1px solid ${C.seam}`,
                  background: current ? tint(C.volt, 5) : C.ink2,
                  display: "flex",
                  flexDirection: "column",
                  gap: 14,
                  position: "relative",
                }}
              >
                {t.popular && !current && (
                  <div
                    style={{
                      position: "absolute",
                      top: -10,
                      right: 12,
                      background: C.volt,
                      color: C.ink,
                      padding: "2px 8px",
                      borderRadius: 4,
                      fontSize: 9,
                      fontWeight: 700,
                      letterSpacing: 1.5,
                      textTransform: "uppercase",
                    }}
                  >
                    Popular
                  </div>
                )}
                <div>
                  <Label color={current ? C.volt : C.t4}>
                    <span data-testid={`text-tier-name-${t.id}`}>{t.name}</span>
                  </Label>
                  <div style={{ marginTop: 8 }} data-testid={`text-tier-price-${t.id}`}>
                    <Num size={32} color={C.t1} unit={interval === "year" ? "/yr" : "/mo"} unitSize={12}>
                      ${display}
                    </Num>
                  </div>
                  {monthlyEquiv && (
                    <div style={{ fontSize: 10, color: C.t4, marginTop: 4 }}>
                      ≈ ${monthlyEquiv}/mo billed annually
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 11, color: C.t3 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <Ic n="person" col={C.volt} sz={11} />
                    <span>{t.activeClientCap} active clients</span>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <Ic n="bolt" col={C.volt} sz={11} />
                    <span>
                      {t.pooledAiCap > 0
                        ? `${t.pooledAiCap.toLocaleString()} pooled AI / mo`
                        : "Clients self-upgrade for AI"}
                    </span>
                  </div>
                  {t.overageCents > 0 && (
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <Ic n="check" col={C.t4} sz={11} />
                      <span>${formatCents(t.overageCents)} per overage analysis</span>
                    </div>
                  )}
                  {t.extraSeatCents > 0 && (
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <Ic n="check" col={C.t4} sz={11} />
                      <span>+${(t.extraSeatCents / 100).toFixed(0)}/extra active seat</span>
                    </div>
                  )}
                </div>

                <p
                  data-testid={`text-tier-blurb-${t.id}`}
                  style={{ fontSize: 11, color: C.t4, lineHeight: 1.5 }}
                >
                  {t.blurb}
                </p>

                <Button
                  disabled={current || checkout.isPending}
                  onClick={() => checkout.mutate({ tierId: t.id, interval })}
                  data-testid={`button-select-${t.id}`}
                  style={current ? ghostBtn : voltCta}
                  className="w-full"
                >
                  {checkout.isPending
                    ? <Dots color={C.ink} size={4} />
                    : current
                      ? "Current Plan"
                      : status?.billingTier === t.id
                        ? "Switch billing"
                        : "Select"}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
