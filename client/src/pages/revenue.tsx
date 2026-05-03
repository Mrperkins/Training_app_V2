/**
 * client/src/pages/revenue.tsx
 *
 * Page: Revenue. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from "recharts";
import { C, Ic, Label, Num, Delta, tint } from "@/lib/volt";

type Range = "monthly" | "quarterly" | "ytd";

interface Payment {
  id: number;
  clientUserId: string;
  amountCents: number;
  status: string;
  note: string | null;
  paidAt: string | null;
}

interface CoachBillingStatus {
  billingTier: string;
  billingStatus: string;
  pooledAi: {
    cap: number;
    used: number;
    remaining: number;
    overageCount: number;
    overageRateCents: number;
    projectedOverageCents: number;
    cycleStart: string;
  };
}

interface RevenueEnvelope {
  payments: Payment[];
  aiOverage: {
    count: number;
    rateCents: number;
    chargedCents: number;
    cycleStart: string;
  } | null;
}

function fmt(cents: number): string {
  return "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function fmtK(cents: number): string {
  if (cents >= 100000) return "$" + (cents / 100000).toFixed(1) + "k";
  return fmt(cents);
}

function paidPayments(payments: Payment[]) {
  return payments.filter(p => p.status === "paid" && p.paidAt);
}

function buildChartData(payments: Payment[], range: Range) {
  const paid = paidPayments(payments);
  const now = new Date();

  if (range === "monthly") {
    const months: { label: string; key: string }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        label: d.toLocaleString("en-US", { month: "short" }),
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      });
    }
    return months.map(({ label, key }) => {
      const total = paid
        .filter(p => {
          const d = new Date(p.paidAt!);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` === key;
        })
        .reduce((sum, p) => sum + p.amountCents, 0);
      return { label, revenue: Math.round(total / 100) };
    });
  }

  if (range === "quarterly") {
    const quarters: { label: string; start: Date; end: Date }[] = [];
    for (let i = 3; i >= 0; i--) {
      const qMonth = now.getMonth() - i * 3;
      const y = now.getFullYear() + Math.floor(qMonth / 12);
      const m = ((qMonth % 12) + 12) % 12;
      const qNum = Math.floor(m / 3) + 1;
      const start = new Date(y, Math.floor(m / 3) * 3, 1);
      const end = new Date(y, Math.floor(m / 3) * 3 + 3, 0);
      quarters.push({ label: `Q${qNum} '${String(y).slice(2)}`, start, end });
    }
    return quarters.map(({ label, start, end }) => {
      const total = paid
        .filter(p => {
          const d = new Date(p.paidAt!);
          return d >= start && d <= end;
        })
        .reduce((sum, p) => sum + p.amountCents, 0);
      return { label, revenue: Math.round(total / 100) };
    });
  }

  const yearStart = new Date(now.getFullYear(), 0, 1);
  const months: { label: string; key: string }[] = [];
  for (let m = 0; m <= now.getMonth(); m++) {
    const d = new Date(now.getFullYear(), m, 1);
    months.push({
      label: d.toLocaleString("en-US", { month: "short" }),
      key: `${d.getFullYear()}-${String(m + 1).padStart(2, "0")}`,
    });
  }
  return months.map(({ label, key }) => {
    const total = paid
      .filter(p => {
        const d = new Date(p.paidAt!);
        return d >= yearStart && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` === key;
      })
      .reduce((sum, p) => sum + p.amountCents, 0);
    return { label, revenue: Math.round(total / 100) };
  });
}

function buildKpis(payments: Payment[], range: Range) {
  const paid = paidPayments(payments);
  const now = new Date();

  let rangeStart: Date;
  let prevStart: Date;
  let prevEnd: Date;
  if (range === "monthly") {
    rangeStart = new Date(now.getFullYear(), now.getMonth(), 1);
    prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    prevEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  } else if (range === "quarterly") {
    const q = Math.floor(now.getMonth() / 3);
    rangeStart = new Date(now.getFullYear(), q * 3, 1);
    prevStart = new Date(now.getFullYear(), (q - 1) * 3, 1);
    prevEnd = new Date(now.getFullYear(), q * 3, 0);
  } else {
    rangeStart = new Date(now.getFullYear(), 0, 1);
    prevStart = new Date(now.getFullYear() - 1, 0, 1);
    prevEnd = new Date(now.getFullYear() - 1, 11, 31);
  }

  const current = paid.filter(p => new Date(p.paidAt!) >= rangeStart)
    .reduce((s, p) => s + p.amountCents, 0);
  const previous = paid.filter(p => {
    const d = new Date(p.paidAt!);
    return d >= prevStart && d <= prevEnd;
  }).reduce((s, p) => s + p.amountCents, 0);

  const growthPct = previous > 0 ? ((current - previous) / previous) * 100 : null;

  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const mrrClients = new Set(paid.filter(p => new Date(p.paidAt!) >= thisMonthStart).map(p => p.clientUserId));
  const mrr = paid.filter(p => new Date(p.paidAt!) >= thisMonthStart)
    .reduce((s, p) => s + p.amountCents, 0);

  const activeClients = new Set(paid.map(p => p.clientUserId)).size;
  const avgPerClient = activeClients > 0 ? Math.round(mrr / mrrClients.size) : 0;

  const STRIPE_PCT = 0.029;
  const STRIPE_FIXED_CENTS = 30;
  const paidInRange = paid.filter(p => new Date(p.paidAt!) >= rangeStart);
  const feesCents = paidInRange.reduce((s, p) => s + Math.round(p.amountCents * STRIPE_PCT) + STRIPE_FIXED_CENTS, 0);
  const netCurrent = Math.max(0, current - feesCents);

  return { current, previous, growthPct, mrr, activeClients, avgPerClient, netCurrent, feesCents };
}

const RANGE_LABELS: Record<Range, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  ytd: "Year to Date",
};

const cardStyle = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
  padding: 16,
};

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: C.ink3, border: `1px solid ${C.seam}`,
      borderRadius: 8, padding: "8px 12px",
    }}>
      <Label>{label}</Label>
      <div style={{ marginTop: 4 }}>
        <Num size={16}>{`$${payload[0].value.toLocaleString()}`}</Num>
      </div>
    </div>
  );
}

export default function RevenuePage() {
  const [range, setRange] = useState<Range>("monthly");

  const { data: envelope, isLoading } = useQuery<RevenueEnvelope>({
    queryKey: ["/api/coach/revenue"],
  });
  const payments = envelope?.payments;
  const aiOverage = envelope?.aiOverage ?? null;

  const { data: billingStatus } = useQuery<CoachBillingStatus>({
    queryKey: ["/api/coach/billing/status"],
  });

  const chartData = useMemo(
    () => (payments ? buildChartData(payments, range) : []),
    [payments, range],
  );

  const kpis = useMemo(
    () => (payments ? buildKpis(payments, range) : null),
    [payments, range],
  );

  // Net revenue this cycle = client subscriptions current minus platform AI
  // overage charges this billing cycle. Surfaces overage as a real cost line
  // in the dashboard's totals rather than only as a separate informational
  // card.
  const netCurrentAfterPlatform = kpis
    ? Math.max(0, kpis.netCurrent - (aiOverage?.chargedCents ?? 0))
    : 0;

  const maxRev = Math.max(...chartData.map(d => d.revenue), 1);

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1 }}>
      <div className="max-w-4xl mx-auto px-4 pt-6 pb-28">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <div style={{
              fontFamily: "'Rajdhani',sans-serif",
              fontWeight: 700,
              fontSize: 28,
              letterSpacing: -0.5,
              color: C.t1,
              textTransform: "uppercase",
              lineHeight: 1,
            }}>
              Revenue
            </div>
            <div style={{ marginTop: 6 }}>
              <Label>Coaching income tracker</Label>
            </div>
          </div>
        </div>

        {/* Range Toggle */}
        <div
          data-testid="toggle-range"
          style={{
            display: "inline-flex", gap: 4, padding: 4,
            background: C.ink2, border: `1px solid ${C.seam}`,
            borderRadius: 8, marginBottom: 24,
          }}
        >
          {(["monthly", "quarterly", "ytd"] as Range[]).map((r) => {
            const active = range === r;
            return (
              <button
                key={r}
                onClick={() => setRange(r)}
                data-testid={`button-range-${r}`}
                style={{
                  padding: "8px 14px",
                  borderRadius: 6,
                  background: active ? C.volt : "transparent",
                  color: active ? C.ink : C.t3,
                  fontFamily: "'Rajdhani',sans-serif",
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: 0.05 * 16,
                  textTransform: "uppercase",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {RANGE_LABELS[r]}
              </button>
            );
          })}
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {isLoading || !kpis ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={cardStyle}>
                <Skeleton className="h-3 w-20 mb-2" />
                <Skeleton className="h-7 w-28" />
              </div>
            ))
          ) : (
            <>
              <div style={cardStyle} data-testid="card-kpi-revenue">
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <Ic n="bolt" sz={11} col={C.volt} />
                  <Label>{RANGE_LABELS[range]}</Label>
                </div>
                <Num size={26} color={C.volt}>{fmtK(kpis.current)}</Num>
                {kpis.growthPct !== null && (
                  <div style={{ marginTop: 8 }}>
                    <Delta val={Number(kpis.growthPct.toFixed(1))} />
                  </div>
                )}
              </div>

              <div style={cardStyle} data-testid="card-kpi-net">
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <Ic n="check" sz={11} col={C.emerald} />
                  <Label>{aiOverage && aiOverage.chargedCents > 0 ? "Net (fees + AI)" : "Net (after fees)"}</Label>
                </div>
                <Num size={26} color={C.emerald}>
                  <span data-testid="text-net-revenue">{fmtK(netCurrentAfterPlatform)}</span>
                </Num>
                <div style={{ marginTop: 8 }} data-testid="text-fees">
                  <Label>
                    Stripe ~{fmtK(kpis.feesCents)}
                    {aiOverage && aiOverage.chargedCents > 0
                      ? ` · AI ${fmtK(aiOverage.chargedCents)}`
                      : ""}
                  </Label>
                </div>
              </div>

              <div style={cardStyle} data-testid="card-kpi-mrr">
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <Ic n="trend" sz={11} col={C.sapphire} />
                  <Label>MRR</Label>
                </div>
                <Num size={26} color={C.sapphire}>{fmtK(kpis.mrr)}</Num>
                <div style={{ marginTop: 8 }}>
                  <Label>this month</Label>
                </div>
              </div>

              <div style={cardStyle} data-testid="card-kpi-clients">
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <Ic n="person" sz={11} col={C.orchid} />
                  <Label>Paying Clients</Label>
                </div>
                <Num size={26} color={C.t1}>{kpis.activeClients}</Num>
                <div style={{ marginTop: 8 }}>
                  <Label>total lifetime</Label>
                </div>
              </div>

              <div style={cardStyle} data-testid="card-kpi-avg">
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                  <Ic n="bar" sz={11} col={C.amber} />
                  <Label>Avg / Client</Label>
                </div>
                <Num size={26} color={C.t1}>{fmt(kpis.avgPerClient)}</Num>
                <div style={{ marginTop: 8 }}>
                  <Label>per month</Label>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Platform AI Overage (this cycle) */}
        {billingStatus && billingStatus.pooledAi.cap > 0 && (
          <div
            data-testid="card-ai-overage"
            style={{
              ...cardStyle,
              padding: 16,
              marginBottom: 24,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div style={{
                width: 32, height: 32, borderRadius: 16,
                background: tint(C.amber, 13),
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
              }}>
                <Ic n="bolt" sz={14} col={C.amber} />
              </div>
              <div style={{ minWidth: 0 }}>
                <Label>Platform AI Overage</Label>
                <div style={{ marginTop: 4, color: C.t4, fontSize: 11, fontFamily: "'DM Sans',sans-serif" }}>
                  Pool {billingStatus.pooledAi.used.toLocaleString()} / {billingStatus.pooledAi.cap.toLocaleString()} this cycle
                </div>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <Num size={22} color={billingStatus.pooledAi.overageCount > 0 ? C.amber : C.t2}>
                <span data-testid="text-ai-overage-charge">
                  {fmt(billingStatus.pooledAi.projectedOverageCents)}
                </span>
              </Num>
              <div style={{ marginTop: 4 }} data-testid="text-ai-overage-count">
                <Label color={billingStatus.pooledAi.overageCount > 0 ? C.amber : undefined}>
                  {billingStatus.pooledAi.overageCount > 0
                    ? `${billingStatus.pooledAi.overageCount} overage @ $${(billingStatus.pooledAi.overageRateCents / 100).toFixed(2)}`
                    : "no overage yet"}
                </Label>
              </div>
            </div>
          </div>
        )}

        {/* Chart */}
        <div style={{ ...cardStyle, padding: 20, position: "relative", overflow: "hidden" }} data-testid="card-revenue-chart">
          <div style={{
            position: "absolute", top: 0, left: 0, right: 0, height: 1.5,
            background: C.volt,
          }} />
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <div style={{
                fontFamily: "'Rajdhani',sans-serif",
                fontWeight: 700,
                fontSize: 16,
                color: C.t1,
                textTransform: "uppercase",
                letterSpacing: 0.5,
              }}>
                Revenue Trend
              </div>
              <div style={{ marginTop: 6 }}>
                <Label>{RANGE_LABELS[range]} breakdown</Label>
              </div>
            </div>
            {kpis && (
              <div style={{ textAlign: "right" }}>
                <Num size={22} color={C.volt}>{fmtK(kpis.current)}</Num>
                <div style={{ marginTop: 6 }}>
                  <Label>total</Label>
                </div>
              </div>
            )}
          </div>

          {isLoading ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={C.volt} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={C.volt} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={C.seam} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "var(--t4)" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "var(--t4)" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`}
                  domain={[0, Math.ceil(maxRev * 1.15)]}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: C.seam }} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke={C.volt}
                  strokeWidth={2.5}
                  fill="url(#revenueGrad)"
                  dot={{ r: 4, fill: C.volt, strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: C.volt, strokeWidth: 2, stroke: C.ink }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="mt-6">
          <div style={{
            fontFamily: "'Rajdhani',sans-serif",
            fontWeight: 700,
            fontSize: 16,
            color: C.t1,
            textTransform: "uppercase",
            letterSpacing: 0.5,
            marginBottom: 12,
          }}>
            Recent Transactions
          </div>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} style={cardStyle} className="flex items-center gap-3">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <div className="flex-1">
                    <Skeleton className="h-4 w-32 mb-1" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                  <Skeleton className="h-5 w-16" />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {(payments ?? [])
                .filter(p => p.paidAt)
                .slice(0, 20)
                .map((p) => {
                  const date = new Date(p.paidAt!);
                  const isPending = p.status === "pending";
                  const accent = isPending ? C.amber : C.emerald;
                  return (
                    <div
                      key={p.id}
                      data-testid={`row-payment-${p.id}`}
                      style={{
                        ...cardStyle,
                        padding: 14,
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                      }}
                    >
                      <div style={{
                        width: 36, height: 36, borderRadius: 18,
                        background: tint(accent, 13),
                        display: "flex", alignItems: "center", justifyContent: "center",
                        flexShrink: 0,
                      }}>
                        <Ic n="bolt" sz={16} col={accent} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          color: C.t1, fontSize: 13, fontWeight: 500,
                          fontFamily: "'DM Sans',sans-serif",
                          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                        }}>
                          {p.note || "Coaching subscription"}
                        </div>
                        <div style={{ marginTop: 4 }}>
                          <Label>
                            {date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </Label>
                        </div>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <Num size={16} color={isPending ? C.amber : C.t1}>{fmt(p.amountCents)}</Num>
                        {isPending && (
                          <div style={{ marginTop: 4 }}>
                            <Label color={C.amber}>Pending</Label>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
