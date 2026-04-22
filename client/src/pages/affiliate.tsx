import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, Label, Num } from "@/lib/volt";

interface Affiliate {
  id: number;
  userId: string;
  code: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  status: string;
  isCoach: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
  stripeAccountId: string | null;
  totalEarningsCents: number;
  pendingCents: number;
  paidCents: number;
  activeReferralCount: number;
  vetted: boolean;
}

interface CommissionEvent {
  id: number;
  kind: string;
  amountCents: number;
  basisCents: number;
  ratePct: number;
  monthIndex: number | null;
  status: string;
  payableAt: string;
  createdAt: string;
  note: string | null;
}

interface AffiliatePayout {
  id: number;
  amountCents: number;
  status: string;
  periodStart: string;
  periodEnd: string;
  paidAt: string | null;
  failureReason: string | null;
}

interface DashboardData {
  affiliate: Affiliate | null;
  shareUrl: string | null;
  metrics: {
    activeReferrals: number;
    lifetimeReferrals: number;
    mrrGeneratedCents: number;
    pendingCents: number;
    paidCents: number;
    totalEarningsCents: number;
    nextTier: { id: string; minReferrals: number; ratePct: number } | null;
  };
  subAffiliates: Affiliate[];
  recentCommissions: CommissionEvent[];
  payouts: AffiliatePayout[];
}

const card = {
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
  cursor: "pointer",
};

const ghostBtn = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "'DM Sans',sans-serif",
  fontWeight: 600,
  cursor: "pointer",
};

function fmt(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function tierMeta(t: string) {
  switch (t) {
    case "platinum": return { label: "PLATINUM", rate: 50, color: C.volt };
    case "gold": return { label: "GOLD", rate: 40, color: C.volt };
    case "silver": return { label: "SILVER", rate: 35, color: C.t1 };
    default: return { label: "BRONZE", rate: 30, color: C.t2 };
  }
}

function kindLabel(k: string) {
  if (k === "recurring") return "Recurring";
  if (k === "lifetime") return "Lifetime bonus";
  if (k === "trial_bonus") return "Trial bonus";
  if (k === "override") return "Sub-affiliate override";
  return k;
}

function statusColor(s: string) {
  if (s === "paid") return C.emerald;
  if (s === "pending") return C.t2;
  if (s === "clawed_back") return C.crimson;
  if (s === "failed") return C.crimson;
  return C.t4;
}

export default function AffiliatePage() {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const dashQuery = useQuery<DashboardData>({ queryKey: ["/api/affiliate/me"] });

  const connect = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/affiliate/connect", {});
      return res.json();
    },
    onSuccess: (r) => {
      if (r?.url) { window.location.href = r.url; return; }
      toast({ title: "Connect unavailable", description: r?.error || "Stripe not configured", variant: "destructive" });
    },
    onError: (e: any) => toast({ title: "Connect failed", description: e.message, variant: "destructive" }),
  });

  const sync = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/affiliate/connect/sync", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate/me"] });
      toast({ title: "Synced" });
    },
  });

  if (dashQuery.isLoading) {
    return (
      <div style={{ padding: 24, color: C.t2, fontFamily: "'DM Sans',sans-serif" }}>
        Loading affiliate program…
      </div>
    );
  }

  const data = dashQuery.data;
  if ((data as any)?.notEnrolled) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, padding: 24 }} data-testid="state-not-enrolled">
        <div style={{ maxWidth: 600, margin: "64px auto", textAlign: "center" }}>
          <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 32, fontWeight: 700, letterSpacing: "0.04em", margin: 0 }}>
            VOLT AFFILIATE
          </h1>
          <p style={{ color: C.t3, marginTop: 12, fontSize: 14 }}>
            The affiliate program auto-enrolls every paying member. Subscribe to any paid plan and your referral link unlocks immediately — earn 30–50% recurring commission on everyone you refer.
          </p>
          <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center" }}>
            <a
              href="/pricing"
              data-testid="link-pricing"
              style={{
                padding: "10px 18px",
                borderRadius: 6,
                background: C.volt,
                color: C.ink,
                textDecoration: "none",
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              See Pricing
            </a>
            <a
              href="/coach/billing"
              data-testid="link-coach-billing"
              style={{
                padding: "10px 18px",
                borderRadius: 6,
                background: "transparent",
                color: C.t1,
                border: `1px solid ${C.seam}`,
                textDecoration: "none",
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              Coach Billing
            </a>
          </div>
        </div>
      </div>
    );
  }
  if (!data?.affiliate) {
    return (
      <div style={{ padding: 24, color: C.t2 }}>
        Unable to load affiliate program.
      </div>
    );
  }

  const a = data.affiliate;
  const tm = tierMeta(a.tier);
  const shareUrl = data.shareUrl
    ? (data.shareUrl.startsWith("http") ? data.shareUrl : `${window.location.origin}${data.shareUrl}`)
    : `${window.location.origin}/r/${a.code}`;

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, padding: 24, paddingBottom: 96 }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 32, fontWeight: 700, letterSpacing: "0.04em", margin: 0 }} data-testid="text-affiliate-title">
            VOLT AFFILIATE
          </h1>
          <p style={{ color: C.t3, marginTop: 4 }}>Earn 30–50% recurring commission for every athlete or coach you refer. Auto-enrolled — no application needed.</p>
        </div>

        {/* Share card */}
        <div style={{ ...card, marginBottom: 16 }}>
          <Label>YOUR REFERRAL LINK</Label>
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <input
              data-testid="input-share-url"
              readOnly
              value={shareUrl}
              style={{
                flex: 1,
                minWidth: 240,
                background: C.ink,
                border: `1px solid ${C.seam}`,
                color: C.t1,
                borderRadius: 8,
                padding: "10px 12px",
                fontFamily: "monospace",
              }}
            />
            <button
              data-testid="button-copy-link"
              style={voltCta}
              onClick={() => {
                navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <div style={{ display: "flex", gap: 12, marginTop: 12, alignItems: "center", color: C.t3, fontSize: 13 }}>
            <span>Code: <strong data-testid="text-affiliate-code" style={{ color: C.volt }}>{a.code}</strong></span>
            <span>•</span>
            <span data-testid="text-affiliate-tier">Tier: <strong style={{ color: tm.color }}>{tm.label}</strong> ({tm.rate}%)</span>
            {a.isCoach && <><span>•</span><span style={{ color: C.volt }}>Coach lifetime override active</span></>}
          </div>
        </div>

        {/* Metrics grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginBottom: 16 }}>
          <Metric label="ACTIVE REFERRALS" value={String(data.metrics.activeReferrals)} testId="metric-active" />
          <Metric label="LIFETIME REFERRALS" value={String(data.metrics.lifetimeReferrals)} testId="metric-lifetime" />
          <Metric label="MRR GENERATED (30d)" value={fmt(data.metrics.mrrGeneratedCents)} testId="metric-mrr" />
          <Metric label="PENDING" value={fmt(data.metrics.pendingCents)} testId="metric-pending" />
          <Metric label="PAID OUT" value={fmt(data.metrics.paidCents)} testId="metric-paid" highlight />
        </div>

        {/* Next tier hint */}
        {data.metrics.nextTier && (
          <div style={{ ...card, marginBottom: 16 }}>
            <Label>NEXT TIER</Label>
            <div style={{ marginTop: 8, color: C.t2 }}>
              {Math.max(0, data.metrics.nextTier.minReferrals - data.metrics.activeReferrals)} more active
              referrals to reach <strong style={{ color: C.volt }}>{data.metrics.nextTier.id.toUpperCase()}</strong>
              {" "}({data.metrics.nextTier.ratePct}% commission).
            </div>
          </div>
        )}

        {/* Stripe Connect */}
        <div style={{ ...card, marginBottom: 16 }}>
          <Label>PAYOUTS</Label>
          {a.payoutsEnabled ? (
            <div style={{ marginTop: 8 }}>
              <div style={{ color: C.emerald }}>Stripe Connect ready. Payouts run on the 1st of each month for balances ≥ $25.</div>
              <button data-testid="button-sync-connect" style={{ ...ghostBtn, marginTop: 12 }} onClick={() => sync.mutate()}>
                Refresh status
              </button>
            </div>
          ) : (
            <div style={{ marginTop: 8 }}>
              <div style={{ color: C.t3 }}>
                Connect a payout destination to receive monthly affiliate earnings.
                {a.stripeAccountId && !a.detailsSubmitted ? " (Onboarding incomplete — finish in Stripe to enable payouts.)" : ""}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button data-testid="button-connect-stripe" style={voltCta} onClick={() => connect.mutate()} disabled={connect.isPending}>
                  {connect.isPending ? "Opening Stripe…" : (a.stripeAccountId ? "Continue Stripe onboarding" : "Connect Stripe")}
                </button>
                {a.stripeAccountId && (
                  <button data-testid="button-sync-connect" style={ghostBtn} onClick={() => sync.mutate()}>
                    Refresh status
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sub-affiliates */}
        {data.subAffiliates.length > 0 && (
          <div style={{ ...card, marginBottom: 16 }}>
            <Label>YOUR SUB-AFFILIATES (5% OVERRIDE)</Label>
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              {data.subAffiliates.map(s => (
                <div key={s.id} data-testid={`row-subaffiliate-${s.id}`} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${C.seam}` }}>
                  <span style={{ color: C.t1 }}>{s.code}</span>
                  <span style={{ color: C.t3 }}>{s.activeReferralCount} active • {fmt(s.totalEarningsCents)} earned</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Commissions table */}
        <div style={{ ...card, marginBottom: 16 }}>
          <Label>RECENT COMMISSIONS</Label>
          {data.recentCommissions.length === 0 ? (
            <div style={{ color: C.t3, marginTop: 12 }}>No commissions yet. Share your link to get started.</div>
          ) : (
            <div style={{ marginTop: 12, overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ color: C.t4, textAlign: "left" }}>
                    <th style={{ padding: "8px 0" }}>Date</th>
                    <th>Kind</th>
                    <th>Basis</th>
                    <th>Rate</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentCommissions.map(ev => (
                    <tr key={ev.id} data-testid={`row-commission-${ev.id}`} style={{ borderTop: `1px solid ${C.seam}` }}>
                      <td style={{ padding: "8px 0", color: C.t3 }}>{new Date(ev.createdAt).toLocaleDateString()}</td>
                      <td style={{ color: C.t1 }}>{kindLabel(ev.kind)}{ev.monthIndex ? ` (m${ev.monthIndex})` : ""}</td>
                      <td style={{ color: C.t3 }}>{ev.basisCents > 0 ? fmt(ev.basisCents) : "—"}</td>
                      <td style={{ color: C.t3 }}>{ev.ratePct > 0 ? `${ev.ratePct}%` : "—"}</td>
                      <td style={{ color: C.t1, fontWeight: 600 }}>{fmt(ev.amountCents)}</td>
                      <td style={{ color: statusColor(ev.status), textTransform: "uppercase", fontSize: 11, letterSpacing: "0.05em" }}>{ev.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Payouts */}
        <div style={card}>
          <Label>PAYOUT HISTORY</Label>
          {data.payouts.length === 0 ? (
            <div style={{ color: C.t3, marginTop: 12 }}>No payouts yet — first eligible balance triggers a transfer on the 1st of next month.</div>
          ) : (
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              {data.payouts.map(p => (
                <div key={p.id} data-testid={`row-payout-${p.id}`} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: `1px solid ${C.seam}` }}>
                  <span style={{ color: C.t2 }}>{new Date(p.periodStart).toLocaleDateString()} — {new Date(p.periodEnd).toLocaleDateString()}</span>
                  <span style={{ color: C.t1, fontWeight: 600 }}>{fmt(p.amountCents)}</span>
                  <span style={{ color: statusColor(p.status), textTransform: "uppercase", fontSize: 11, letterSpacing: "0.05em" }}>{p.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, testId, highlight }: { label: string; value: string; testId: string; highlight?: boolean }) {
  return (
    <div style={{ ...card }} data-testid={testId}>
      <div style={{ color: C.t4, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ marginTop: 6, fontSize: 24, fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, color: highlight ? C.volt : C.t1 }}>
        {value}
      </div>
    </div>
  );
}
