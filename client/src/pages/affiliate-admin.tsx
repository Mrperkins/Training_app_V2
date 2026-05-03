/**
 * client/src/pages/affiliate-admin.tsx
 *
 * Page: Affiliate Admin. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C } from "@/lib/volt";

type AffiliateTaxRow = {
  cleared: boolean;
  certified: boolean;
  formType: "w9" | "w8ben" | null;
  legalName: string | null;
  country: string | null;
  classification: string | null;
  taxIdLast4: string | null;
  clearedAt: string | null;
  certifiedAt: string | null;
};

type Affiliate = {
  id: number;
  userId: string;
  code: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
  status: "active" | "disabled";
  isCoach: boolean;
  payoutsEnabled: boolean;
  totalPaidOutCents: number;
  pendingBalanceCents: number;
  tax?: AffiliateTaxRow;
};

type SweepResult = {
  processed: number;
  transferredCents: number;
  skipped: number;
  errors: number;
  skippedReasons: { affiliateId: number; code: string; reason: string }[];
};

type AdminInsights = {
  windowDays: number;
  funnel: {
    clicks: number;
    signups: number;
    paidSignups: number;
    commissionCents: number;
    clickToSignupPct: number;
    signupToPaidPct: number;
  };
  topByMrr: Array<{
    affiliateId: number;
    code: string;
    userId: string;
    tier: string;
    isCoach: boolean;
    activeReferrals: number;
    mrrGeneratedCents: number;
    commissionCents: number;
  }>;
};

const cents = (n: number) => `$${(n / 100).toFixed(2)}`;
// Server already returns the conversion ratios as percentages (e.g.
// 12.4 means 12.4%) rounded to one decimal — display them verbatim.
const fmtPct = (n: number) => `${n.toFixed(1)}%`;

export default function AffiliateAdminPage() {
  const { toast } = useToast();
  const [adjustFor, setAdjustFor] = useState<Affiliate | null>(null);
  const [adjustAmt, setAdjustAmt] = useState("");
  const [adjustNote, setAdjustNote] = useState("");

  const list = useQuery<{ affiliates: Affiliate[] }>({
    queryKey: ["/api/affiliate/admin/list"],
  });

  const insights = useQuery<AdminInsights>({
    queryKey: ["/api/affiliate/admin/insights"],
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: "active" | "disabled" }) => {
      const r = await apiRequest("POST", `/api/affiliate/admin/${id}/status`, { status });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate/admin/list"] });
      toast({ title: "Updated" });
    },
    onError: (e: any) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const adjust = useMutation({
    mutationFn: async () => {
      if (!adjustFor) throw new Error("No affiliate selected");
      const amount = Math.round(Number(adjustAmt) * 100);
      const r = await apiRequest("POST", `/api/affiliate/admin/${adjustFor.id}/adjust`, {
        amountCents: amount,
        note: adjustNote,
      });
      return r.json();
    },
    onSuccess: () => {
      setAdjustFor(null);
      setAdjustAmt("");
      setAdjustNote("");
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate/admin/list"] });
      toast({ title: "Adjustment recorded" });
    },
    onError: (e: any) => toast({ title: "Adjustment failed", description: e.message, variant: "destructive" }),
  });

  const [lastSweep, setLastSweep] = useState<SweepResult | null>(null);
  const runPayouts = useMutation<SweepResult>({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/affiliate/admin/run-payouts");
      return (await r.json()) as SweepResult;
    },
    onSuccess: (j) => {
      setLastSweep(j);
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate/admin/list"] });
      toast({
        title: "Payout sweep complete",
        description: `Processed: ${j.processed} ($${(j.transferredCents / 100).toFixed(2)}), Skipped: ${j.skipped}, Errors: ${j.errors}`,
      });
    },
    onError: (e: Error) => toast({ title: "Sweep failed", description: e.message, variant: "destructive" }),
  });

  const downloadCsv = () => {
    window.location.href = "/api/affiliate/admin/payouts/export";
  };

  const affiliates = list.data?.affiliates ?? [];

  return (
    <div
      className="min-h-screen"
      style={{ background: C.ink, color: C.t1, fontFamily: "'DM Sans',sans-serif" }}
      data-testid="page-affiliate-admin"
    >
      <div className="max-w-6xl mx-auto p-4 space-y-6">
        <header className="flex items-center justify-between">
          <h1
            data-testid="text-page-title"
            style={{
              fontFamily: "'Rajdhani',sans-serif",
              fontWeight: 700,
              fontSize: 32,
              letterSpacing: -0.5,
              lineHeight: 1,
            }}
          >
            Affiliate Admin
          </h1>
          <div className="flex gap-2">
            <button
              data-testid="button-run-payouts"
              onClick={() => runPayouts.mutate()}
              disabled={runPayouts.isPending}
              style={{
                padding: "8px 14px",
                borderRadius: 6,
                background: C.volt,
                color: C.ink,
                border: "none",
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                cursor: "pointer",
              }}
            >
              {runPayouts.isPending ? "Running..." : "Run Payouts Now"}
            </button>
            <button
              data-testid="button-export-csv"
              onClick={downloadCsv}
              style={{
                padding: "8px 14px",
                borderRadius: 6,
                background: "transparent",
                color: C.t1,
                border: `1px solid ${C.seam}`,
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 12,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                cursor: "pointer",
              }}
            >
              Export Payouts CSV
            </button>
          </div>
        </header>

        {list.isLoading && <p style={{ color: C.t4 }}>Loading…</p>}
        {list.error && (
          <p style={{ color: "#ef4444" }} data-testid="text-error">
            {(list.error instanceof Error ? list.error.message : "") || "Forbidden — you must be on the AFFILIATE_ADMIN_USERS list."}
          </p>
        )}

        {/* Funnel summary (clicks → signups → paid → commission $) */}
        <section
          data-testid="section-funnel"
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontFamily: "'Rajdhani',sans-serif",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: C.t4,
              marginBottom: 12,
            }}
          >
            Acquisition Funnel · Last {insights.data?.windowDays ?? 30} days
          </div>
          {insights.isLoading ? (
            <div style={{ color: C.t4, fontSize: 12 }}>Loading…</div>
          ) : insights.error ? (
            <div style={{ color: "#ef4444", fontSize: 12 }}>{insights.error instanceof Error ? insights.error.message : "Failed to load insights."}</div>
          ) : insights.data ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
              <FunnelStat label="Clicks" value={insights.data.funnel.clicks.toLocaleString()} testId="stat-funnel-clicks" />
              <FunnelStat
                label="Signups"
                value={insights.data.funnel.signups.toLocaleString()}
                sub={fmtPct(insights.data.funnel.clickToSignupPct) + " of clicks"}
                testId="stat-funnel-signups"
              />
              <FunnelStat
                label="Paid"
                value={insights.data.funnel.paidSignups.toLocaleString()}
                sub={fmtPct(insights.data.funnel.signupToPaidPct) + " of signups"}
                testId="stat-funnel-paid"
              />
              <FunnelStat
                label="Commission"
                value={cents(insights.data.funnel.commissionCents)}
                sub={`Window: ${insights.data.windowDays}d`}
                testId="stat-funnel-commission"
                highlight
              />
            </div>
          ) : null}
        </section>

        {/* Top-10 by trailing-window MRR */}
        <section
          data-testid="section-top10"
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 8,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontFamily: "'Rajdhani',sans-serif",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: C.t4,
              marginBottom: 12,
            }}
          >
            Top 10 Affiliates by MRR · Last {insights.data?.windowDays ?? 30} days
          </div>
          {insights.data && insights.data.topByMrr.length === 0 && (
            <div style={{ color: C.t4, fontSize: 12 }}>No commissions in window yet.</div>
          )}
          {insights.data && insights.data.topByMrr.length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ color: C.t3, textAlign: "left" }}>
                  <th style={{ padding: 8 }}>#</th>
                  <th style={{ padding: 8 }}>Code</th>
                  <th style={{ padding: 8 }}>Tier</th>
                  <th style={{ padding: 8 }}>Type</th>
                  <th style={{ padding: 8, textAlign: "right" }}>Active Refs</th>
                  <th style={{ padding: 8, textAlign: "right" }}>MRR</th>
                  <th style={{ padding: 8, textAlign: "right" }}>Window $</th>
                </tr>
              </thead>
              <tbody>
                {insights.data.topByMrr.map((row, idx) => (
                  <tr
                    key={row.affiliateId}
                    style={{ borderTop: `1px solid ${C.seam}` }}
                    data-testid={`row-top10-${row.affiliateId}`}
                  >
                    <td style={{ padding: 8, color: C.t4 }}>{idx + 1}</td>
                    <td style={{ padding: 8, fontFamily: "ui-monospace,monospace" }}>{row.code}</td>
                    <td style={{ padding: 8, textTransform: "capitalize" }}>{row.tier}</td>
                    <td style={{ padding: 8, color: C.t3 }}>{row.isCoach ? "Coach" : "Athlete"}</td>
                    <td style={{ padding: 8, textAlign: "right" }}>{row.activeReferrals}</td>
                    <td style={{ padding: 8, textAlign: "right", color: C.t1, fontWeight: 600 }}>{cents(row.mrrGeneratedCents)}</td>
                    <td style={{ padding: 8, textAlign: "right", color: C.volt }}>{cents(row.commissionCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {lastSweep && lastSweep.skippedReasons.length > 0 && (
          <section
            data-testid="section-payout-skips"
            style={{
              padding: 16,
              background: C.ink2,
              border: `1px solid ${C.seam}`,
              borderRadius: 8,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: C.t1 }}>
              Last sweep — skipped affiliates ({lastSweep.skippedReasons.length})
            </div>
            <div style={{ fontSize: 12, color: C.t3, marginBottom: 8 }}>
              These affiliates were not paid in the most recent sweep. Most common reason: tax form not on file.
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: C.ink, color: C.t3, textAlign: "left" }}>
                  <th style={{ padding: 8 }}>Code</th>
                  <th style={{ padding: 8 }}>Reason</th>
                </tr>
              </thead>
              <tbody>
                {lastSweep.skippedReasons.map(s => (
                  <tr
                    key={s.affiliateId}
                    style={{ borderTop: `1px solid ${C.seam}` }}
                    data-testid={`row-skip-${s.affiliateId}`}
                  >
                    <td style={{ padding: 8, fontFamily: "ui-monospace,monospace" }}>{s.code}</td>
                    <td style={{ padding: 8, color: C.t1 }}>{s.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <div
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 8,
            overflow: "hidden",
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: C.ink, color: C.t3, textAlign: "left" }}>
                <th style={{ padding: 10 }}>Code</th>
                <th style={{ padding: 10 }}>User</th>
                <th style={{ padding: 10 }}>Tier</th>
                <th style={{ padding: 10 }}>Status</th>
                <th style={{ padding: 10 }}>Payouts</th>
                <th style={{ padding: 10 }}>Tax</th>
                <th style={{ padding: 10, textAlign: "right" }}>Pending</th>
                <th style={{ padding: 10, textAlign: "right" }}>Paid</th>
                <th style={{ padding: 10 }}></th>
              </tr>
            </thead>
            <tbody>
              {affiliates.map(a => (
                <tr
                  key={a.id}
                  style={{ borderTop: `1px solid ${C.seam}` }}
                  data-testid={`row-affiliate-${a.id}`}
                >
                  <td style={{ padding: 10, fontFamily: "ui-monospace,monospace" }} data-testid={`text-code-${a.id}`}>{a.code}</td>
                  <td style={{ padding: 10, color: C.t3 }}>{a.userId.slice(0, 12)}…</td>
                  <td style={{ padding: 10, textTransform: "capitalize" }}>{a.tier}{a.isCoach ? " (coach)" : ""}</td>
                  <td style={{ padding: 10 }}>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 4,
                        background: a.status === "active" ? C.volt : "#ef4444",
                        color: a.status === "active" ? C.ink : "#fff",
                        fontSize: 10,
                        textTransform: "uppercase",
                      }}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td style={{ padding: 10, color: a.payoutsEnabled ? C.volt : C.t4 }}>
                    {a.payoutsEnabled ? "Connected" : "Not set up"}
                  </td>
                  <td style={{ padding: 10 }} data-testid={`text-tax-${a.id}`}>
                    {a.tax?.cleared ? (
                      <span style={{ color: C.volt }}>
                        {a.tax.formType === "w8ben" ? "W-8BEN" : "W-9"}
                        {a.tax.taxIdLast4 ? ` ••${a.tax.taxIdLast4}` : ""}
                      </span>
                    ) : (
                      <span style={{ color: "#ef4444" }}>Missing</span>
                    )}
                  </td>
                  <td style={{ padding: 10, textAlign: "right" }} data-testid={`text-pending-${a.id}`}>{cents(a.pendingBalanceCents || 0)}</td>
                  <td style={{ padding: 10, textAlign: "right" }} data-testid={`text-paid-${a.id}`}>{cents(a.totalPaidOutCents || 0)}</td>
                  <td style={{ padding: 10, display: "flex", gap: 6 }}>
                    <button
                      data-testid={`button-toggle-${a.id}`}
                      onClick={() => setStatus.mutate({ id: a.id, status: a.status === "active" ? "disabled" : "active" })}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 4,
                        background: "transparent",
                        color: C.t1,
                        border: `1px solid ${C.seam}`,
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      {a.status === "active" ? "Disable" : "Enable"}
                    </button>
                    <button
                      data-testid={`button-adjust-${a.id}`}
                      onClick={() => setAdjustFor(a)}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 4,
                        background: "transparent",
                        color: C.t1,
                        border: `1px solid ${C.seam}`,
                        fontSize: 11,
                        cursor: "pointer",
                      }}
                    >
                      Adjust
                    </button>
                  </td>
                </tr>
              ))}
              {!list.isLoading && affiliates.length === 0 && (
                <tr><td colSpan={9} style={{ padding: 20, textAlign: "center", color: C.t4 }}>No affiliates yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {adjustFor && (
          <div
            data-testid="dialog-adjust"
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.6)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 50,
            }}
            onClick={() => setAdjustFor(null)}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                background: C.ink2,
                border: `1px solid ${C.seam}`,
                borderRadius: 8,
                padding: 20,
                width: 400,
                maxWidth: "90vw",
              }}
            >
              <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, marginBottom: 12 }}>
                Adjust {adjustFor.code}
              </h2>
              <p style={{ color: C.t4, fontSize: 12, marginBottom: 12 }}>
                Positive amounts are bonuses; negative amounts are corrections. Recorded as a pending commission event.
              </p>
              <label style={{ display: "block", marginBottom: 8 }}>
                <span style={{ display: "block", fontSize: 11, color: C.t3, marginBottom: 4 }}>Amount (USD, e.g. 25.00 or -10.50)</span>
                <input
                  data-testid="input-adjust-amount"
                  type="number"
                  step="0.01"
                  value={adjustAmt}
                  onChange={e => setAdjustAmt(e.target.value)}
                  style={{
                    width: "100%",
                    padding: 8,
                    borderRadius: 4,
                    border: `1px solid ${C.seam}`,
                    background: C.ink,
                    color: C.t1,
                    fontSize: 13,
                  }}
                />
              </label>
              <label style={{ display: "block", marginBottom: 12 }}>
                <span style={{ display: "block", fontSize: 11, color: C.t3, marginBottom: 4 }}>Note (audit trail)</span>
                <input
                  data-testid="input-adjust-note"
                  value={adjustNote}
                  onChange={e => setAdjustNote(e.target.value)}
                  placeholder="e.g. manual contest bonus"
                  style={{
                    width: "100%",
                    padding: 8,
                    borderRadius: 4,
                    border: `1px solid ${C.seam}`,
                    background: C.ink,
                    color: C.t1,
                    fontSize: 13,
                  }}
                />
              </label>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button
                  onClick={() => setAdjustFor(null)}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 4,
                    background: "transparent",
                    color: C.t1,
                    border: `1px solid ${C.seam}`,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  data-testid="button-save-adjustment"
                  onClick={() => adjust.mutate()}
                  disabled={adjust.isPending || !adjustAmt || !adjustNote}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 4,
                    background: C.volt,
                    color: C.ink,
                    border: "none",
                    fontFamily: "'Rajdhani',sans-serif",
                    fontWeight: 700,
                    fontSize: 12,
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    cursor: "pointer",
                  }}
                >
                  {adjust.isPending ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FunnelStat({
  label,
  value,
  sub,
  testId,
  highlight,
}: {
  label: string;
  value: string;
  sub?: string;
  testId: string;
  highlight?: boolean;
}) {
  return (
    <div
      data-testid={testId}
      style={{
        background: C.ink,
        border: `1px solid ${C.seam}`,
        borderRadius: 6,
        padding: 12,
      }}
    >
      <div
        style={{
          color: C.t4,
          fontSize: 10,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          fontFamily: "'Rajdhani',sans-serif",
          fontWeight: 600,
        }}
      >
        {label}
      </div>
      <div
        style={{
          marginTop: 4,
          fontSize: 22,
          fontFamily: "'Rajdhani',sans-serif",
          fontWeight: 700,
          color: highlight ? C.volt : C.t1,
          lineHeight: 1.1,
        }}
      >
        {value}
      </div>
      {sub && (
        <div style={{ marginTop: 4, fontSize: 11, color: C.t3 }}>{sub}</div>
      )}
    </div>
  );
}
