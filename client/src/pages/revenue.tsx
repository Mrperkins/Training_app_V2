import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DollarSign, TrendingUp, Users, ArrowUpRight, ArrowDownRight, CreditCard } from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from "recharts";

type Range = "monthly" | "quarterly" | "ytd";

interface Payment {
  id: number;
  clientUserId: string;
  amountCents: number;
  status: string;
  note: string | null;
  paidAt: string | null;
}

function fmt(cents: number): string {
  return "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function fmtK(cents: number): string {
  if (cents >= 100000) return "$" + (cents / 100000).toFixed(1) + "k";
  return fmt(cents);
}

// ── date helpers ──────────────────────────────────────────────────────────────
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function paidPayments(payments: Payment[]) {
  return payments.filter(p => p.status === "paid" && p.paidAt);
}

// Build chart data based on the selected range
function buildChartData(payments: Payment[], range: Range) {
  const paid = paidPayments(payments);
  const now = new Date();

  if (range === "monthly") {
    // Last 6 months, grouped by month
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
    // Last 4 quarters (Q labels)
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

  // YTD — current year month by month up to today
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

  // Range bounds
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

  // MRR: unique paying clients this month × their last payment amount
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const mrrClients = new Set(paid.filter(p => new Date(p.paidAt!) >= thisMonthStart).map(p => p.clientUserId));
  const mrr = paid.filter(p => new Date(p.paidAt!) >= thisMonthStart)
    .reduce((s, p) => s + p.amountCents, 0);

  // Active clients = unique client IDs with at least one paid payment
  const activeClients = new Set(paid.map(p => p.clientUserId)).size;
  const avgPerClient = activeClients > 0 ? Math.round(mrr / mrrClients.size) : 0;

  // Net revenue after Stripe processing fees (2.9% + 30¢ per successful charge).
  // Coaches care about take-home, not gross — see /coach/billing for plan cost.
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

// Custom tooltip
function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border/50 bg-card/95 backdrop-blur-md px-3 py-2.5 shadow-xl text-sm">
      <p className="text-muted-foreground text-xs mb-0.5">{label}</p>
      <p className="font-bold text-foreground">${payload[0].value.toLocaleString()}</p>
    </div>
  );
}

export default function RevenuePage() {
  const [range, setRange] = useState<Range>("monthly");

  const { data: payments, isLoading } = useQuery<Payment[]>({
    queryKey: ["/api/coach/revenue"],
  });

  const chartData = useMemo(
    () => (payments ? buildChartData(payments, range) : []),
    [payments, range],
  );

  const kpis = useMemo(
    () => (payments ? buildKpis(payments, range) : null),
    [payments, range],
  );

  const maxRev = Math.max(...chartData.map(d => d.revenue), 1);

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 pt-6 pb-28">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Revenue</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Coaching income tracker
            </p>
          </div>
        </div>

        {/* Range Toggle */}
        <div className="inline-flex bg-muted/40 rounded-xl p-1 mb-6" data-testid="toggle-range">
          {(["monthly", "quarterly", "ytd"] as Range[]).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              data-testid={`button-range-${r}`}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                range === r
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {isLoading || !kpis ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="border-border/40">
                <CardContent className="p-4">
                  <Skeleton className="h-4 w-20 mb-2" />
                  <Skeleton className="h-7 w-28" />
                </CardContent>
              </Card>
            ))
          ) : (
            <>
              <Card className="border-border/40 bg-primary/5" data-testid="card-kpi-revenue">
                <CardContent className="p-4">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
                    <DollarSign className="h-3.5 w-3.5 text-primary" />
                    {RANGE_LABELS[range]}
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight">{fmtK(kpis.current)}</p>
                  {kpis.growthPct !== null && (
                    <div className={`flex items-center gap-1 text-xs mt-1 font-medium ${kpis.growthPct >= 0 ? "text-green-500" : "text-red-500"}`}>
                      {kpis.growthPct >= 0
                        ? <ArrowUpRight className="h-3 w-3" />
                        : <ArrowDownRight className="h-3 w-3" />}
                      {Math.abs(kpis.growthPct).toFixed(1)}% vs prior
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="border-border/40" data-testid="card-kpi-net">
                <CardContent className="p-4">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
                    <DollarSign className="h-3.5 w-3.5 text-green-400" />
                    Net (after fees)
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight" data-testid="text-net-revenue">{fmtK(kpis.netCurrent)}</p>
                  <p className="text-xs text-muted-foreground mt-1" data-testid="text-fees">Stripe fees ~{fmtK(kpis.feesCents)}</p>
                </CardContent>
              </Card>

              <Card className="border-border/40" data-testid="card-kpi-mrr">
                <CardContent className="p-4">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
                    <TrendingUp className="h-3.5 w-3.5 text-blue-400" />
                    MRR
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight">{fmtK(kpis.mrr)}</p>
                  <p className="text-xs text-muted-foreground mt-1">this month</p>
                </CardContent>
              </Card>

              <Card className="border-border/40" data-testid="card-kpi-clients">
                <CardContent className="p-4">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
                    <Users className="h-3.5 w-3.5 text-purple-400" />
                    Paying Clients
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight">{kpis.activeClients}</p>
                  <p className="text-xs text-muted-foreground mt-1">total lifetime</p>
                </CardContent>
              </Card>

              <Card className="border-border/40" data-testid="card-kpi-avg">
                <CardContent className="p-4">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1.5">
                    <CreditCard className="h-3.5 w-3.5 text-amber-400" />
                    Avg / Client
                  </div>
                  <p className="text-2xl font-extrabold tracking-tight">{fmt(kpis.avgPerClient)}</p>
                  <p className="text-xs text-muted-foreground mt-1">per month</p>
                </CardContent>
              </Card>
            </>
          )}
        </div>

        {/* Chart */}
        <Card className="border-border/40" data-testid="card-revenue-chart">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-base">Revenue Trend</h2>
                <p className="text-xs text-muted-foreground">{RANGE_LABELS[range]} breakdown</p>
              </div>
              {kpis && (
                <div className="text-right">
                  <p className="text-lg font-extrabold text-primary">{fmtK(kpis.current)}</p>
                  <p className="text-xs text-muted-foreground">total</p>
                </div>
              )}
            </div>

            {isLoading ? (
              <Skeleton className="h-56 w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(48 96% 50%)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(48 96% 50%)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border) / 0.3)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`}
                    domain={[0, Math.ceil(maxRev * 1.15)]}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="hsl(48 96% 50%)"
                    strokeWidth={2.5}
                    fill="url(#revenueGrad)"
                    dot={{ r: 4, fill: "hsl(48 96% 50%)", strokeWidth: 0 }}
                    activeDot={{ r: 6, fill: "hsl(48 96% 50%)", strokeWidth: 2, stroke: "hsl(var(--background))" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Recent Transactions */}
        <div className="mt-6">
          <h2 className="font-bold text-base mb-3">Recent Transactions</h2>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Card key={i} className="border-border/30">
                  <CardContent className="p-4 flex items-center gap-3">
                    <Skeleton className="h-9 w-9 rounded-full" />
                    <div className="flex-1">
                      <Skeleton className="h-4 w-32 mb-1" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                    <Skeleton className="h-5 w-16" />
                  </CardContent>
                </Card>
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
                  return (
                    <Card key={p.id} className="border-border/30" data-testid={`row-payment-${p.id}`}>
                      <CardContent className="p-4 flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isPending ? "bg-amber-500/10" : "bg-green-500/10"
                        }`}>
                          <DollarSign className={`h-4 w-4 ${isPending ? "text-amber-500" : "text-green-500"}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            {p.note || "Coaching subscription"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`text-sm font-bold ${isPending ? "text-amber-500" : "text-foreground"}`}>
                            {fmt(p.amountCents)}
                          </p>
                          {isPending && (
                            <span className="text-xs text-amber-500">Pending</span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
