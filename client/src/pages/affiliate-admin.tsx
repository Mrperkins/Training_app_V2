import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C } from "@/lib/volt";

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
};

const cents = (n: number) => `$${(n / 100).toFixed(2)}`;

export default function AffiliateAdminPage() {
  const { toast } = useToast();
  const [adjustFor, setAdjustFor] = useState<Affiliate | null>(null);
  const [adjustAmt, setAdjustAmt] = useState("");
  const [adjustNote, setAdjustNote] = useState("");

  const list = useQuery<{ affiliates: Affiliate[] }>({
    queryKey: ["/api/affiliate/admin/list"],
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

  const runPayouts = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/affiliate/admin/run-payouts");
      return r.json();
    },
    onSuccess: (j) => toast({
      title: "Payout sweep complete",
      description: `Processed: ${j?.processed ?? 0} ($${(((j?.transferredCents ?? 0) / 100) || 0).toFixed(2)}), Skipped: ${j?.skipped ?? 0}, Errors: ${j?.errors ?? 0}`,
    }),
    onError: (e: any) => toast({ title: "Sweep failed", description: e.message, variant: "destructive" }),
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
            {(list.error as any).message || "Forbidden — you must be on the AFFILIATE_ADMIN_USERS list."}
          </p>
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
                <tr><td colSpan={8} style={{ padding: 20, textAlign: "center", color: C.t4 }}>No affiliates yet.</td></tr>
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
