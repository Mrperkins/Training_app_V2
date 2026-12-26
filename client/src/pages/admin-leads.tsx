/**
 * client/src/pages/admin-leads.tsx
 *
 * Page: Admin Leads. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { friendlyError } from "@/lib/errors";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Mail } from "lucide-react";
import { C, tint } from "@/lib/volt";
import { Button } from "@/components/ui/button";

type Lead = {
  id: number;
  email: string;
  source: string;
  meta: Record<string, any> | null;
  capturedAt: string;
};

interface FunnelData { days: number; visits: { event: string; source: string; count: number }[]; accounts: Record<string, number> }
const STEPS: [string, string][] = [["landing_view", "Landing page"], ["pricing_view", "Pricing"], ["signup_open", "Opened sign-up"], ["signup_done", "Signed up"], ["setup_done", "Finished setup"], ["checkout_open", "Opened checkout"]];

/** The last 30 days: how far visitors get, and where they came from. */
function Funnel() {
  const { data } = useQuery<FunnelData>({ queryKey: ["/api/admin/funnel"] });
  if (!data) return null;
  const total = (event: string) => data.visits.filter((v) => v.event === event).reduce((n, v) => n + v.count, 0);
  const rows: [string, number][] = [...STEPS.map(([k, label]) => [label, total(k)] as [string, number]), ["Finished a workout", data.accounts.trained ?? 0], ["Paying", data.accounts.paying ?? 0]];
  const sources = data.visits.filter((v) => v.event === "landing_view").slice(0, 8);
  const card: React.CSSProperties = { background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12, padding: 18 };
  const line: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 12, padding: "7px 0", fontSize: 14, fontVariantNumeric: "tabular-nums" };
  return (
    <div data-testid="card-funnel" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, marginBottom: 24 }}>
      <div style={card}>
        <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Last {data.days} days</h2>
        {rows.map(([label, n]) => <div key={label} style={line}><span style={{ color: C.t2 }}>{label}</span><span>{n.toLocaleString()}</span></div>)}
      </div>
      <div style={card}>
        <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Where visitors came from</h2>
        {sources.length ? sources.map((s) => <div key={s.source} style={line}><span style={{ color: C.t2 }}>{s.source}</span><span>{s.count.toLocaleString()}</span></div>)
          : <p style={{ fontSize: 14, color: C.t2 }}>No visits counted yet. Add ?utm_source=instagram to a link to see it here.</p>}
      </div>
    </div>
  );
}

export default function AdminLeadsPage() {
  useEffect(() => {
    document.title = "Leads · Admin · Aithōs";
  }, []);

  const { data, isLoading, isError, error } = useQuery<Lead[]>({
    queryKey: ["/api/admin/leads"],
  });

  const leads = data ?? [];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: C.ink,
        color: C.t1,
        fontFamily: "var(--font-sans)",
        padding: "32px 16px",
      }}
      data-testid="page-admin-leads"
    >
      <div style={{ maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <div>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: 28,
                letterSpacing: "0.02em",
                textTransform: "uppercase",
              }}
            >
              Leads
            </h1>
            <p style={{ color: C.t4, fontSize: 13, marginTop: 4 }}>
              {isLoading ? "Loading…" : `${leads.length} captured`}
            </p>
          </div>
          <a href="/api/admin/leads.csv" data-testid="link-export-csv">
            <Button variant="outline">
              <Download style={{ width: 14, height: 14, marginRight: 6 }} />
              Export CSV
            </Button>
          </a>
        </div>

        <Funnel />

        {isError && (
          <div
            style={{
              border: `1px solid ${tint(C.crimson, 28)}`,
              background: tint(C.crimson, 8),
              padding: 14,
              borderRadius: 10,
              color: C.crimson,
              fontSize: 13,
            }}
            data-testid="text-error"
          >
            {friendlyError(error)}
          </div>
        )}

        <div
          style={{
            background: C.ink2,
            border: `1px solid ${C.seam}`,
            borderRadius: 12,
            overflow: "hidden",
          }}
        >
          {isLoading ? (
            <div style={{ padding: 24, color: C.t4 }}>Loading…</div>
          ) : leads.length === 0 ? (
            <div style={{ padding: 32, textAlign: "center", color: C.t4 }} data-testid="text-empty">
              <Mail style={{ width: 28, height: 28, color: C.t5, margin: "0 auto 8px" }} />
              No leads yet
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: C.ink3, color: C.t4, textAlign: "left" }}>
                    {["Email", "Source", "Captured", "Meta"].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: "10px 14px",
                          fontSize: 11,
                          letterSpacing: "0.12em",
                          textTransform: "uppercase",
                          fontWeight: 700,
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {leads.map((l) => (
                    <tr key={l.id} style={{ borderTop: `1px solid ${C.seam}` }} data-testid={`row-lead-${l.id}`}>
                      <td style={{ padding: "10px 14px", color: C.t1 }} data-testid={`text-email-${l.id}`}>
                        {l.email}
                      </td>
                      <td style={{ padding: "10px 14px", color: C.t3 }}>{l.source}</td>
                      <td style={{ padding: "10px 14px", color: C.t4 }}>
                        {new Date(l.capturedAt).toLocaleString()}
                      </td>
                      <td style={{ padding: "10px 14px", color: C.t4, fontFamily: "monospace", fontSize: 11 }}>
                        {l.meta ? JSON.stringify(l.meta) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
