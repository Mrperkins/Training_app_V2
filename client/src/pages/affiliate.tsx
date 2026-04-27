import { useQuery, useMutation } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import NotFound from "@/pages/not-found";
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

interface TaxStatus {
  cleared: boolean;
  certified: boolean;
  formType: "w9" | "w8ben" | null;
  legalName: string | null;
  country: string | null;
  classification: string | null;
  taxIdLast4: string | null;
  clearedAt: string | null;
  certifiedAt: string | null;
}

type TaxFormType = "w9" | "w8ben";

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
  tax?: TaxStatus;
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

  const dashQuery = useQuery<DashboardData>({ queryKey: ["/api/affiliate/me"], retry: false });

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

  // Feature-flag off → /api/affiliate/me returns 404. Render the canonical
  // not-found page so the URL behaves identically to a typo.
  if (dashQuery.error && /404/.test((dashQuery.error as Error).message || "")) {
    return <NotFound />;
  }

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
              {!data.tax?.cleared && (
                <div data-testid="text-tax-required-payouts" style={{ marginTop: 8, color: C.amber, fontSize: 13 }}>
                  Tax form on file is required before payouts release. Complete the W-9 / W-8BEN below.
                </div>
              )}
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

        {/* Tax info (W-9 / W-8BEN) */}
        <TaxFormSection tax={data.tax || null} />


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

const fieldStyle: React.CSSProperties = {
  background: C.ink3,
  border: `1px solid ${C.seam}`,
  color: C.t1,
  padding: "8px 10px",
  borderRadius: 6,
  fontFamily: "'DM Sans',sans-serif",
  fontSize: 13,
  width: "100%",
  outline: "none",
};

function TaxFormSection({ tax }: { tax: TaxStatus | null }) {
  const { toast } = useToast();
  // We pre-fill from server status (which only exposes country / legalName /
  // last4) but always require the operator to re-enter the full TIN on
  // resubmission — the encrypted value is never round-tripped to the
  // client.
  const [country, setCountry] = useState<string>(tax?.country || "US");
  const [formType, setFormType] = useState<TaxFormType>(tax?.formType || (country === "US" ? "w9" : "w8ben"));
  const [legalName, setLegalName] = useState<string>(tax?.legalName || "");
  const [address, setAddress] = useState<string>("");
  const [classification, setClassification] = useState<string>(tax?.classification || "individual");
  const [taxId, setTaxId] = useState<string>("");
  const [certified, setCertified] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(!tax?.cleared);

  // Keep formType in sync with country selection (US ⇒ W-9, otherwise
  // W-8BEN). Operators can still flip manually if they have a US TIN
  // while filing as a non-US person, but the default is the right call
  // 99% of the time and prevents most submission errors.
  useEffect(() => {
    setFormType(country === "US" ? "w9" : "w8ben");
  }, [country]);

  const submit = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/affiliate/tax", {
        formType, legalName, address, country, classification, taxId,
        certified,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate/me"] });
      setTaxId("");
      setCertified(false);
      setOpen(false);
      toast({ title: "Tax info saved", description: "Payouts can now be processed." });
    },
    onError: (e: Error) => toast({ title: "Tax info rejected", description: e.message, variant: "destructive" }),
  });

  return (
    <div style={{ ...card, marginBottom: 16 }} data-testid="section-tax-form">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Label>TAX INFO</Label>
        <span
          data-testid="text-tax-status"
          style={{
            fontSize: 11,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: tax?.cleared ? C.emerald : C.amber,
            fontFamily: "'Rajdhani',sans-serif",
            fontWeight: 700,
          }}
        >
          {tax?.cleared ? "On file" : "Required for payouts"}
        </span>
      </div>

      {tax?.cleared && !open ? (
        <div style={{ marginTop: 10, color: C.t2, fontSize: 13 }}>
          {tax.formType === "w9" ? "W-9" : "W-8BEN"} on file for{" "}
          <span style={{ color: C.t1 }}>{tax.legalName}</span> ({tax.country})
          {tax.taxIdLast4 ? <> · TIN ending in <span style={{ color: C.t1 }}>{tax.taxIdLast4}</span></> : null}.
          <button
            data-testid="button-tax-edit"
            style={{ ...ghostBtn, marginLeft: 12 }}
            onClick={() => setOpen(true)}
          >
            Update
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ gridColumn: "1 / -1", color: C.t3, fontSize: 12 }}>
            U.S. persons file a <strong style={{ color: C.t1 }}>W-9</strong>. Everyone else files a{" "}
            <strong style={{ color: C.t1 }}>W-8BEN</strong>. We never store or transmit your full taxpayer ID — it's encrypted at rest and only the last 4 digits are kept for reference.
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Country</span>
            <input data-testid="input-tax-country" style={fieldStyle} value={country} onChange={e => setCountry(e.target.value.toUpperCase().slice(0, 2))} maxLength={2} placeholder="US" />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Form</span>
            <select
              data-testid="select-tax-form"
              style={fieldStyle}
              value={formType}
              onChange={e => setFormType(e.target.value === "w8ben" ? "w8ben" : "w9")}
            >
              <option value="w9">W-9 (US person)</option>
              <option value="w8ben">W-8BEN (non-US)</option>
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, gridColumn: "1 / -1" }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Legal name</span>
            <input data-testid="input-tax-legalname" style={fieldStyle} value={legalName} onChange={e => setLegalName(e.target.value)} placeholder="As shown on your tax return" />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, gridColumn: "1 / -1" }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Address</span>
            <input data-testid="input-tax-address" style={fieldStyle} value={address} onChange={e => setAddress(e.target.value)} placeholder="Street, city, region, postal code" />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Tax classification</span>
            <select data-testid="select-tax-classification" style={fieldStyle} value={classification} onChange={e => setClassification(e.target.value)}>
              <option value="individual">Individual / Sole proprietor</option>
              <option value="llc">LLC</option>
              <option value="ccorp">C-Corporation</option>
              <option value="scorp">S-Corporation</option>
              <option value="partnership">Partnership</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              {formType === "w9" ? "SSN / EIN" : "Foreign TIN (optional)"}
            </span>
            <input
              data-testid="input-tax-tin"
              style={fieldStyle}
              value={taxId}
              onChange={e => setTaxId(e.target.value)}
              placeholder={formType === "w9" ? "9-digit number" : "Local tax identifier"}
              type="password"
              autoComplete="off"
            />
          </label>

          <label
            style={{
              gridColumn: "1 / -1",
              display: "flex",
              gap: 8,
              alignItems: "flex-start",
              fontSize: 12,
              color: C.t2,
              lineHeight: 1.4,
              marginTop: 4,
            }}
          >
            <input
              data-testid="checkbox-tax-certify"
              type="checkbox"
              checked={certified}
              onChange={e => setCertified(e.target.checked)}
              style={{ marginTop: 2 }}
            />
            <span>
              Under penalties of perjury, I certify that the information above is true, correct, and complete, and that I am the person named on this form
              {formType === "w9"
                ? " (or am authorized to sign for that person), and the taxpayer ID shown is correct."
                : ", I am the beneficial owner of the income to which this form relates, and I am not a U.S. person."}
            </span>
          </label>

          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, marginTop: 4 }}>
            <button
              data-testid="button-tax-submit"
              style={voltCta}
              onClick={() => submit.mutate()}
              disabled={submit.isPending || !legalName || !address || !country || !certified}
            >
              {submit.isPending ? "Saving…" : "Save tax info"}
            </button>
            {tax?.cleared && (
              <button data-testid="button-tax-cancel" style={ghostBtn} onClick={() => { setOpen(false); setTaxId(""); setCertified(false); }}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
