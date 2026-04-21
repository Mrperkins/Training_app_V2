import { useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import {
  Briefcase, DollarSign, TrendingUp, Users, ArrowUpRight, AlertTriangle,
  CreditCard, Palette, Upload, Heart, ChevronRight, ExternalLink, LogOut,
  Calendar, Receipt, Crown,
} from "lucide-react";
import {
  AreaChart, Area, XAxis, Tooltip, ResponsiveContainer,
} from "recharts";

interface Payment {
  id: number;
  clientUserId: string;
  amountCents: number;
  status: string;
  note: string | null;
  paidAt: string | null;
}

interface CoachProfile {
  id: number;
  coachUserId: string;
  businessName: string | null;
  bio: string | null;
  logoUrl?: string | null;
  createdAt?: string | null;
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

const STRIPE_FEE_PCT = 0.029;
const STRIPE_FEE_FLAT_CENTS = 30;

function fmt(cents: number): string {
  return "$" + (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function tierLabel(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function tierColor(id: string): string {
  switch (id) {
    case "enterprise": return "bg-purple-500/15 text-purple-300 border-purple-500/30";
    case "elite": return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    case "professional": return "bg-sky-500/15 text-sky-300 border-sky-500/30";
    default: return "bg-muted text-muted-foreground border-border";
  }
}

export default function CoachProfilePage() {
  const [, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const { toast } = useToast();

  const portal = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/coach/billing/portal");
      return res.json();
    },
    onSuccess: (r: any) => {
      if (r?.url) {
        window.location.href = r.url;
        return;
      }
      toast({
        title: "Stripe portal unavailable",
        description: r?.message || "Connect Stripe to manage payment methods directly.",
        variant: "destructive",
      });
    },
    onError: (e: any) =>
      toast({ title: "Portal failed", description: e.message, variant: "destructive" }),
  });

  const { data: role } = useQuery<{ role: string }>({
    queryKey: ["/api/me/role"],
  });

  const { data: profile, isLoading: profileLoading } = useQuery<CoachProfile | null>({
    queryKey: ["/api/coach/profile"],
    enabled: role?.role === "coach",
  });

  const { data: payments, isLoading: paymentsLoading } = useQuery<Payment[]>({
    queryKey: ["/api/coach/revenue"],
    enabled: role?.role === "coach",
  });

  const { data: billing } = useQuery<BillingStatus>({
    queryKey: ["/api/coach/billing/status"],
    enabled: role?.role === "coach",
  });

  const kpis = useMemo(() => {
    const list = payments ?? [];
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);

    const paid = list.filter(p => p.status === "paid" && p.paidAt);
    const outstanding = list.filter(p => p.status === "past_due");

    const mrrCents = paid
      .filter(p => new Date(p.paidAt!) >= monthStart)
      .reduce((s, p) => s + p.amountCents, 0);

    const ytdCents = paid
      .filter(p => new Date(p.paidAt!) >= yearStart)
      .reduce((s, p) => s + p.amountCents, 0);

    // Net after Stripe fees: 2.9% + 30¢ per paid charge
    const netYtdCents = paid
      .filter(p => new Date(p.paidAt!) >= yearStart)
      .reduce((s, p) => {
        const fee = Math.round(p.amountCents * STRIPE_FEE_PCT) + STRIPE_FEE_FLAT_CENTS;
        return s + Math.max(0, p.amountCents - fee);
      }, 0);

    const outstandingCents = outstanding.reduce((s, p) => s + p.amountCents, 0);

    const activePayerIds = new Set(
      paid
        .filter(p => new Date(p.paidAt!) >= monthStart)
        .map(p => p.clientUserId),
    );

    const lastPayout = paid
      .map(p => new Date(p.paidAt!))
      .sort((a, b) => b.getTime() - a.getTime())[0] || null;

    return {
      mrrCents,
      ytdCents,
      netYtdCents,
      outstandingCents,
      activePayers: activePayerIds.size,
      lastPayout,
    };
  }, [payments]);

  const sparkData = useMemo(() => {
    const list = payments ?? [];
    const paid = list.filter(p => p.status === "paid" && p.paidAt);
    const now = new Date();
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
  }, [payments]);

  useEffect(() => {
    if (role && role.role !== "coach") {
      setLocation("/profile");
    }
  }, [role, setLocation]);

  if (role && role.role !== "coach") {
    return null;
  }

  const memberSince = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    : null;

  const planTier = billing?.billingTier || "starter";
  const renewsOn = billing?.currentPeriodEnd
    ? new Date(billing.currentPeriodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : null;

  return (
    <div className="p-4 pb-24 space-y-5 max-w-lg mx-auto" data-testid="page-coach-profile">
      {/* Identity header */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center gap-3">
          {profile?.logoUrl ? (
            <img
              src={profile.logoUrl}
              alt={profile.businessName || "Business logo"}
              className="w-14 h-14 rounded-2xl object-cover border border-border/50"
              data-testid="img-coach-logo"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <Briefcase className="h-6 w-6 text-amber-400" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <h1
              className="text-xl font-black tracking-tight truncate"
              data-testid="text-business-name"
            >
              {profileLoading ? <Skeleton className="h-6 w-40" /> : (profile?.businessName || "Your Business")}
            </h1>
            <p className="text-xs text-muted-foreground truncate" data-testid="text-coach-name">
              {user?.firstName ? `${user.firstName}${user.lastName ? " " + user.lastName : ""}` : user?.email || "Coach"}
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <Badge
                variant="outline"
                className={`text-[9px] uppercase tracking-wider font-bold ${tierColor(planTier)}`}
                data-testid="badge-plan-tier"
              >
                <Crown className="h-2.5 w-2.5 mr-1" />
                {tierLabel(planTier)}
              </Badge>
              {memberSince && (
                <span className="text-[10px] text-muted-foreground" data-testid="text-member-since">
                  Member since {memberSince}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Financial KPIs */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">
          Business Performance
        </h3>
        {paymentsLoading ? (
          <div className="grid grid-cols-2 gap-2">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Card data-testid="card-kpi-mrr">
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">MRR</span>
                  <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <p className="text-xl font-black tabular-nums" data-testid="text-mrr">{fmt(kpis.mrrCents)}</p>
                <p className="text-[10px] text-muted-foreground">This month</p>
              </CardContent>
            </Card>
            <Card data-testid="card-kpi-ytd">
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">YTD</span>
                  <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
                </div>
                <p className="text-xl font-black tabular-nums" data-testid="text-ytd">{fmt(kpis.ytdCents)}</p>
                <p className="text-[10px] text-muted-foreground">Year to date</p>
              </CardContent>
            </Card>
            <Card data-testid="card-kpi-net">
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Net</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                </div>
                <p className="text-xl font-black tabular-nums" data-testid="text-net">{fmt(kpis.netYtdCents)}</p>
                <p className="text-[10px] text-muted-foreground">After Stripe fees</p>
              </CardContent>
            </Card>
            <Card data-testid="card-kpi-outstanding">
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Past Due</span>
                  <AlertTriangle className={`h-3.5 w-3.5 ${kpis.outstandingCents > 0 ? "text-red-400" : "text-muted-foreground"}`} />
                </div>
                <p className="text-xl font-black tabular-nums" data-testid="text-outstanding">{fmt(kpis.outstandingCents)}</p>
                <p className="text-[10px] text-muted-foreground">Awaiting capture</p>
              </CardContent>
            </Card>
            <Card data-testid="card-kpi-active-payers">
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Payers</span>
                  <Users className="h-3.5 w-3.5 text-amber-400" />
                </div>
                <p className="text-xl font-black tabular-nums" data-testid="text-active-payers">{kpis.activePayers}</p>
                <p className="text-[10px] text-muted-foreground">Active this month</p>
              </CardContent>
            </Card>
            <Card data-testid="card-kpi-last-payout">
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Last Payout</span>
                  <Receipt className="h-3.5 w-3.5 text-sky-400" />
                </div>
                <p className="text-sm font-bold" data-testid="text-last-payout">
                  {kpis.lastPayout
                    ? kpis.lastPayout.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                    : "—"}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {kpis.lastPayout ? kpis.lastPayout.getFullYear() : "No payouts yet"}
                </p>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Revenue trend */}
      <Card
        className="cursor-pointer hover-elevate"
        onClick={() => setLocation("/coach/revenue")}
        data-testid="card-revenue-trend"
      >
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-bold">Revenue trend</h3>
              <p className="text-[10px] text-muted-foreground">Last 6 months · tap for full breakdown</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="h-24" data-testid="chart-revenue-spark">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                  formatter={(v: number) => [`$${v.toLocaleString()}`, "Revenue"]}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  fill="url(#sparkFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Subscription / plan */}
      <Card
        className="bg-gradient-to-br from-amber-950/30 to-orange-950/15 border-amber-900/30"
        data-testid="card-subscription"
      >
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
              <Crown className="h-5 w-5 text-amber-400" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <p className="text-sm font-bold capitalize" data-testid="text-current-plan">
                  {tierLabel(planTier)} plan
                </p>
                <Badge
                  variant={billing?.billingStatus === "past_due" ? "destructive" : "outline"}
                  className="text-[9px]"
                  data-testid="badge-billing-status"
                >
                  {billing?.billingStatus || "inactive"}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground" data-testid="text-plan-capacity">
                {billing
                  ? `${billing.clientCount} / ${billing.clientSlotLimit === 9999 ? "∞" : billing.clientSlotLimit} athletes`
                  : "—"}
                {renewsOn && (
                  <>
                    <span className="mx-1.5">·</span>
                    <Calendar className="h-2.5 w-2.5 inline mr-1 -mt-0.5" />
                    Renews {renewsOn}
                  </>
                )}
              </p>
              <Button
                size="sm"
                className="mt-3 h-8 bg-amber-500 hover:bg-amber-400 text-black font-bold"
                onClick={() => setLocation("/coach/billing")}
                data-testid="button-manage-billing"
              >
                Manage plan & billing
                <ExternalLink className="h-3 w-3 ml-1.5" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Business settings */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">
          Business Settings
        </h3>
        <div className="space-y-2">
          {[
            { kind: "link" as const, href: "/coach/settings", icon: Palette, label: "Branding & White-Label", desc: "Business name, logo, colors", color: "text-fuchsia-400", bg: "bg-fuchsia-500/10" },
            { kind: "link" as const, href: "/coach/migration", icon: Upload, label: "Bulk Import", desc: "Migrate athletes from another platform", color: "text-sky-400", bg: "bg-sky-500/10" },
            { kind: "portal" as const, icon: CreditCard, label: "Stripe Billing Portal", desc: "Update card, view invoices, cancel", color: "text-emerald-400", bg: "bg-emerald-500/10" },
            { kind: "link" as const, href: "/connections", icon: Heart, label: "Wearable Connections", desc: "Connect your own Garmin / WHOOP", color: "text-pink-400", bg: "bg-pink-500/10" },
          ].map(item => (
            <Card
              key={item.label}
              className="cursor-pointer hover-elevate"
              onClick={() => {
                if (item.kind === "portal") {
                  if (!portal.isPending) portal.mutate();
                } else {
                  setLocation(item.href);
                }
              }}
              data-testid={`card-coach-setting-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            >
              <CardContent className="p-3.5 flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl ${item.bg} flex items-center justify-center shrink-0`}>
                  <item.icon className={`h-5 w-5 ${item.color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold">{item.label}</p>
                  <p className="text-[10px] text-muted-foreground">{item.desc}</p>
                </div>
                {item.kind === "portal" ? (
                  <ExternalLink className="h-4 w-4 text-muted-foreground shrink-0" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Account */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">
          Account
        </h3>
        <Card data-testid="card-account">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Name</span>
              <span className="font-semibold" data-testid="text-account-name">
                {user?.firstName ? `${user.firstName}${user.lastName ? " " + user.lastName : ""}` : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Email</span>
              <span className="font-semibold truncate ml-2" data-testid="text-account-email">{user?.email || "—"}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Role</span>
              <Badge variant="outline" className="text-[9px] uppercase tracking-wider" data-testid="badge-account-role">
                Coach
              </Badge>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full mt-2 h-8 text-xs"
              onClick={() => logout()}
              data-testid="button-sign-out"
            >
              <LogOut className="h-3.5 w-3.5 mr-1.5" />
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
