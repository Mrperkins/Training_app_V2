/**
 * client/src/pages/coach-ai-usage.tsx
 *
 * Page: Coach Ai Usage. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { C, Ic, Label, Dots, tint } from "@/lib/volt";
import { AlertTriangle, ArrowUpDown, DollarSign, Cpu } from "lucide-react";

interface DayBucket {
  date: string;
  count: number;
  atCap: boolean;
}

interface ClientUsage {
  clientUserId: string;
  displayName: string;
  avatarUrl: string | null;
  tier: string;
  dailyLimit: number;
  last7Days: number;
  capHits: number;
  estimatedCostCents: number;
  days: DayBucket[];
}

interface UsageResponse {
  scope: "coach" | "admin";
  windowDays: number;
  sinceDate: string;
  costPerCheckCents: number;
  totalUsage: number;
  totalEstimatedCostCents: number;
  clients: ClientUsage[];
}

type SortKey = "usage" | "cost" | "capHits" | "name";

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function CoachAiUsage() {
  const [, setLocation] = useLocation();
  const [sortKey, setSortKey] = useState<SortKey>("usage");
  const [hideZero, setHideZero] = useState(false);

  // Admin allowlist is server-side; we always issue the query and let the
  // backend return 403 (caught below) for anyone who is neither a coach nor a
  // platform admin. The query response itself reports `scope` so the UI knows
  // when to label the view as the admin firehose.
  const { data, isLoading, error } = useQuery<UsageResponse>({
    queryKey: ["/api/coach/video-coach-usage"],
    retry: false,
  });
  const forbidden = !!error && /403|forbidden|not a coach|coach or admin/i.test(String((error as Error).message || ""));

  const sortedClients = useMemo(() => {
    if (!data) return [];
    const filtered = hideZero ? data.clients.filter(c => c.last7Days > 0) : [...data.clients];
    filtered.sort((a, b) => {
      switch (sortKey) {
        case "cost":
          return b.estimatedCostCents - a.estimatedCostCents;
        case "capHits":
          return b.capHits - a.capHits || b.last7Days - a.last7Days;
        case "name":
          return (a.displayName || "").localeCompare(b.displayName || "");
        case "usage":
        default:
          return b.last7Days - a.last7Days;
      }
    });
    return filtered;
  }, [data, sortKey, hideZero]);

  if (forbidden) {
    return (
      <div style={{ background: C.ink, minHeight: "100vh" }} className="p-6 max-w-lg mx-auto text-center pt-20">
        <h2 style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, color: C.t1 }} className="text-2xl mb-2 uppercase tracking-wide">Coach or Admin Only</h2>
        <p style={{ color: C.t3 }} className="text-sm mb-4">This dashboard is available to coaches and platform admins.</p>
        <button
          onClick={() => setLocation("/")}
          data-testid="button-back-home"
          style={{ background: C.volt, color: C.ink, borderRadius: 8, padding: "12px 16px", fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase" }}
        >
          Back
        </button>
      </div>
    );
  }

  const peakClient = data?.clients.reduce<ClientUsage | null>((best, c) => {
    if (!best || c.last7Days > best.last7Days) return c;
    return best;
  }, null);

  return (
    <div style={{ background: C.ink, minHeight: "100vh" }} className="p-4 pb-24 space-y-5 max-w-lg mx-auto">
      {/* Header */}
      <div className="space-y-2 pt-2">
        <div className="flex items-center gap-2">
          <Ic n="cpu" sz={18} col={C.volt} />
          <h1
            data-testid="text-ai-usage-title"
            className="truncate"
            style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 24, color: C.t1, letterSpacing: "0.02em", textTransform: "uppercase" }}
          >
            AI Usage & Cost
          </h1>
          {data?.scope === "admin" && (
            <span
              data-testid="badge-admin-scope"
              style={{
                background: tint(C.amber, 16),
                border: `1px solid ${tint(C.amber, 30)}`,
                color: C.amber,
                borderRadius: 6,
                padding: "2px 6px",
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: 2,
                textTransform: "uppercase",
              }}
            >
              Admin
            </span>
          )}
        </div>
        <Label color={C.t4}>
          LAST {data?.windowDays ?? 7} DAYS · UTC
          {data?.scope === "admin" ? " · ALL USERS" : ""}
        </Label>
      </div>

      {/* Summary row */}
      <div className="grid grid-cols-2 gap-2">
        <div
          data-testid="card-total-usage"
          style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12 }}
          className="p-3"
        >
          <div className="flex items-center gap-1.5 mb-1.5">
            <Cpu className="h-3 w-3" style={{ color: C.volt, strokeWidth: 1.6 }} />
            <Label color={C.t4}>Form Checks</Label>
          </div>
          <div
            data-testid="text-total-usage"
            style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 28, color: C.t1, lineHeight: 1 }}
          >
            {data?.totalUsage ?? 0}
          </div>
          <div className="text-[10px] mt-1" style={{ color: C.t4 }}>across roster</div>
        </div>
        <div
          data-testid="card-total-cost"
          style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12 }}
          className="p-3"
        >
          <div className="flex items-center gap-1.5 mb-1.5">
            <DollarSign className="h-3 w-3" style={{ color: C.amber, strokeWidth: 1.6 }} />
            <Label color={C.t4}>Est. Cost</Label>
          </div>
          <div
            data-testid="text-total-cost"
            style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 28, color: C.t1, lineHeight: 1 }}
          >
            {formatCents(data?.totalEstimatedCostCents ?? 0)}
          </div>
          <div className="text-[10px] mt-1" style={{ color: C.t4 }}>
            ~{formatCents(data?.costPerCheckCents ?? 0)}/check
          </div>
        </div>
      </div>

      {peakClient && peakClient.last7Days > 0 && (
        <div
          data-testid="card-peak"
          style={{ background: C.ink2, border: `1px solid ${tint(C.volt, 25)}`, borderRadius: 12, position: "relative", overflow: "hidden" }}
          className="p-3"
        >
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 1.5, background: C.volt }} />
          <Label color={C.t4} style={{ marginBottom: 6 }}>Heaviest User</Label>
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium truncate" style={{ color: C.t1 }} data-testid="text-peak-name">
              {peakClient.displayName}
            </div>
            <div className="text-xs" style={{ color: C.t3 }} data-testid="text-peak-count">
              {peakClient.last7Days} checks · {formatCents(peakClient.estimatedCostCents)}
            </div>
          </div>
        </div>
      )}

      {/* Sort & filter controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <ArrowUpDown className="h-3 w-3" style={{ color: C.t4, strokeWidth: 1.6 }} />
          {(["usage", "cost", "capHits", "name"] as const).map(key => {
            const active = sortKey === key;
            const labels: Record<SortKey, string> = {
              usage: "Usage",
              cost: "Cost",
              capHits: "Cap Hits",
              name: "Name",
            };
            return (
              <button
                key={key}
                onClick={() => setSortKey(key)}
                data-testid={`button-sort-${key}`}
                style={{
                  background: active ? tint(C.volt, 13) : "transparent",
                  border: `1px solid ${active ? C.volt : C.seam}`,
                  color: active ? C.volt : C.t3,
                  borderRadius: 8,
                  padding: "5px 9px",
                  fontSize: 9,
                  fontWeight: 600,
                  letterSpacing: 2.5,
                  textTransform: "uppercase",
                  fontFamily: "'DM Sans',sans-serif",
                }}
              >
                {labels[key]}
              </button>
            );
          })}
        </div>
        <button
          onClick={() => setHideZero(v => !v)}
          data-testid="button-toggle-hide-zero"
          style={{
            background: hideZero ? tint(C.t2, 10) : "transparent",
            border: `1px solid ${C.seam}`,
            color: hideZero ? C.t1 : C.t3,
            borderRadius: 8,
            padding: "5px 9px",
            fontSize: 9,
            fontWeight: 600,
            letterSpacing: 2.5,
            textTransform: "uppercase",
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          {hideZero ? "Show All" : "Hide Zero"}
        </button>
      </div>

      {/* Roster usage list */}
      {isLoading ? (
        <div style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12 }} className="p-6 flex items-center justify-center">
          <Dots />
        </div>
      ) : sortedClients.length === 0 ? (
        <div
          data-testid="text-empty"
          style={{ background: C.ink2, border: `1px solid ${C.seam}`, borderRadius: 12, color: C.t3 }}
          className="p-6 text-sm text-center"
        >
          No usage in the trailing window.
        </div>
      ) : (
        <div className="space-y-2">
          {sortedClients.map(client => {
            const repeatedCapAlert = client.capHits >= 3;
            const todayCount = client.days[client.days.length - 1]?.count ?? 0;
            return (
              <div
                key={client.clientUserId}
                onClick={() => setLocation(`/coach/client/${client.clientUserId}`)}
                data-testid={`card-usage-${client.clientUserId}`}
                className="cursor-pointer hover-elevate"
                style={{
                  background: C.ink2,
                  border: `1px solid ${repeatedCapAlert ? tint(C.crimson, 30) : C.seam}`,
                  borderRadius: 12,
                  padding: 12,
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      style={{
                        width: 28, height: 28, borderRadius: 6,
                        background: tint(C.volt, 10),
                        border: `1px solid ${C.seam}`,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      {client.avatarUrl ? (
                        <img src={client.avatarUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      ) : (
                        <Ic n="person" sz={12} col={C.t3} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate" style={{ color: C.t1 }} data-testid={`text-name-${client.clientUserId}`}>
                        {client.displayName}
                      </div>
                      <div className="text-[10px] uppercase tracking-wider" style={{ color: C.t4 }}>
                        {client.tier} · cap {client.dailyLimit}/day
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      data-testid={`text-checks-${client.clientUserId}`}
                      style={{ fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 20, color: C.t1, lineHeight: 1 }}
                    >
                      {client.last7Days}
                    </div>
                    <div className="text-[10px]" style={{ color: C.t3 }} data-testid={`text-cost-${client.clientUserId}`}>
                      {formatCents(client.estimatedCostCents)}
                    </div>
                  </div>
                </div>

                {/* Daily sparkbar: today on the right */}
                <div className="flex items-end gap-[3px] h-7">
                  {client.days.map(d => {
                    const max = client.dailyLimit || 1;
                    const ratio = Math.min(1, d.count / max);
                    const h = d.count === 0 ? 2 : Math.max(4, ratio * 28);
                    const bg = d.atCap && d.count > 0 ? C.crimson : (d.count > 0 ? C.volt : C.seam);
                    return (
                      <div
                        key={d.date}
                        title={`${d.date}: ${d.count}/${client.dailyLimit}`}
                        style={{
                          flex: 1,
                          height: h,
                          background: bg,
                          borderRadius: 2,
                          opacity: d.count === 0 ? 0.5 : 1,
                        }}
                      />
                    );
                  })}
                </div>

                {(repeatedCapAlert || (client.capHits > 0)) && (
                  <div
                    className="flex items-center gap-1.5 mt-2"
                    style={{ color: repeatedCapAlert ? C.crimson : C.amber }}
                    data-testid={`flag-cap-${client.clientUserId}`}
                  >
                    <AlertTriangle className="h-3 w-3" style={{ strokeWidth: 1.6 }} />
                    <span className="text-[10px] uppercase tracking-wider font-semibold">
                      Hit cap {client.capHits}× in last 7d
                      {todayCount >= client.dailyLimit ? " · capped today" : ""}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
