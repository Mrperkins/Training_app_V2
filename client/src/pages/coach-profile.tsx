/**
 * client/src/pages/coach-profile.tsx
 *
 * Page: Coach Profile. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { WEARABLES_ENABLED } from "@shared/features";
import { useEffect, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { C, Ic, Label, Num, tint } from "@/lib/volt";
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

function tierAccent(id: string): string {
  switch (id) {
    case "enterprise": return C.orchid;
    case "elite": return C.amber;
    case "professional": return C.sapphire;
    default: return C.t4;
  }
}

const cardStyle = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
};

const ctaStyle = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-display)",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase" as const,
  fontSize: 12,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  cursor: "pointer",
  border: "none",
};

const ghostStyle = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "var(--font-sans)",
  fontWeight: 600,
  fontSize: 12,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  cursor: "pointer",
  width: "100%",
};

function KpiCard({
  testId, label, icon, color, value, sub, isLarge = true,
}: {
  testId: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  value: React.ReactNode;
  sub: string;
  isLarge?: boolean;
}) {
  return (
    <div data-testid={testId} style={{ ...cardStyle, padding: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <Label>{label}</Label>
        <div style={{ color }}>{icon}</div>
      </div>
      {isLarge ? (
        <Num size={22}>{value}</Num>
      ) : (
        <div style={{ color: C.t1, fontFamily: "var(--font-sans)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      )}
      <div style={{ color: C.t4, fontSize: 10, marginTop: 4, fontFamily: "var(--font-sans)" }}>{sub}</div>
    </div>
  );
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

  const { data: revenue, isLoading: paymentsLoading } = useQuery<{ payments: Payment[]; aiOverage?: unknown }>({
    queryKey: ["/api/coach/revenue"],
    enabled: role?.role === "coach",
  });
  const payments = revenue?.payments;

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
  const planAccent = tierAccent(planTier);
  const renewsOn = billing?.currentPeriodEnd
    ? new Date(billing.currentPeriodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : null;

  const billingStatusColor =
    billing?.billingStatus === "past_due" ? C.crimson :
    billing?.billingStatus === "active" ? C.emerald : C.t4;

  return (
    <div
      className="p-4 pb-24 max-w-lg mx-auto"
      style={{ background: C.ink, minHeight: "100vh", display: "flex", flexDirection: "column", gap: 20 }}
      data-testid="page-coach-profile"
    >
      {/* Identity header */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {profile?.logoUrl ? (
            <img
              src={profile.logoUrl}
              alt={profile.businessName || "Business logo"}
              style={{ width: 56, height: 56, borderRadius: 12, objectFit: "cover", border: `1px solid ${C.seam}` }}
              data-testid="img-coach-logo"
            />
          ) : (
            <div style={{
              width: 56, height: 56, borderRadius: 12,
              background: tint(C.amber, 13),
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Briefcase style={{ width: 24, height: 24, color: C.amber, strokeWidth: 1.6 }} />
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 22,
                fontWeight: 700,
                color: C.t1,
                letterSpacing: -0.3,
                lineHeight: 1.1,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}
              data-testid="text-business-name"
            >
              {profileLoading ? <Skeleton className="h-6 w-40" /> : (profile?.businessName || "Your Business")}
            </h1>
            <p
              style={{ fontSize: 11, color: C.t4, fontFamily: "var(--font-sans)", marginTop: 2,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              data-testid="text-coach-name"
            >
              {user?.firstName ? `${user.firstName}${user.lastName ? " " + user.lastName : ""}` : user?.email || "Coach"}
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <div
                style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  padding: "3px 8px", borderRadius: 4,
                  background: tint(planAccent, 13),
                  color: planAccent,
                  border: `1px solid ${tint(planAccent, 30)}`,
                  fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
                data-testid="badge-plan-tier"
              >
                <Crown style={{ width: 10, height: 10 }} />
                {tierLabel(planTier)}
              </div>
              {memberSince && (
                <span
                  style={{ fontSize: 10, color: C.t5, fontFamily: "var(--font-sans)" }}
                  data-testid="text-member-since"
                >
                  Member since {memberSince}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Financial KPIs */}
      <div>
        <Label style={{ marginBottom: 12 }}>Business Performance</Label>
        {paymentsLoading ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-20 rounded-xl" />)}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <KpiCard
              testId="card-kpi-mrr"
              label="MRR"
              icon={<DollarSign style={{ width: 14, height: 14, strokeWidth: 1.6 }} />}
              color={C.emerald}
              value={<span data-testid="text-mrr">{fmt(kpis.mrrCents)}</span>}
              sub="This month"
            />
            <KpiCard
              testId="card-kpi-ytd"
              label="YTD"
              icon={<TrendingUp style={{ width: 14, height: 14, strokeWidth: 1.6 }} />}
              color={C.sapphire}
              value={<span data-testid="text-ytd">{fmt(kpis.ytdCents)}</span>}
              sub="Year to date"
            />
            <KpiCard
              testId="card-kpi-net"
              label="Net"
              icon={<ArrowUpRight style={{ width: 14, height: 14, strokeWidth: 1.6 }} />}
              color={C.emerald}
              value={<span data-testid="text-net">{fmt(kpis.netYtdCents)}</span>}
              sub="After Stripe fees"
            />
            <KpiCard
              testId="card-kpi-outstanding"
              label="Past Due"
              icon={<AlertTriangle style={{ width: 14, height: 14, strokeWidth: 1.6 }} />}
              color={kpis.outstandingCents > 0 ? C.crimson : C.t4}
              value={<span data-testid="text-outstanding">{fmt(kpis.outstandingCents)}</span>}
              sub="Awaiting capture"
            />
            <KpiCard
              testId="card-kpi-active-payers"
              label="Payers"
              icon={<Users style={{ width: 14, height: 14, strokeWidth: 1.6 }} />}
              color={C.amber}
              value={<span data-testid="text-active-payers">{kpis.activePayers}</span>}
              sub="Active this month"
            />
            <KpiCard
              testId="card-kpi-last-payout"
              label="Last Payout"
              icon={<Receipt style={{ width: 14, height: 14, strokeWidth: 1.6 }} />}
              color={C.sapphire}
              value={
                <span data-testid="text-last-payout">
                  {kpis.lastPayout
                    ? kpis.lastPayout.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                    : "—"}
                </span>
              }
              sub={kpis.lastPayout ? String(kpis.lastPayout.getFullYear()) : "No payouts yet"}
              isLarge={false}
            />
          </div>
        )}
      </div>

      {/* Revenue trend */}
      <div
        onClick={() => setLocation("/coach/revenue")}
        className="hover-elevate"
        style={{ ...cardStyle, padding: 16, cursor: "pointer", position: "relative", overflow: "hidden" }}
        data-testid="card-revenue-trend"
      >
        <div style={{
          position: "absolute", top: 0, left: 0, right: 0, height: 1.5,
          background: C.volt,
        }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div>
            <div style={{ color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)" }}>
              Revenue trend
            </div>
            <div style={{ color: C.t4, fontSize: 10, marginTop: 2, fontFamily: "var(--font-sans)" }}>
              Last 6 months · tap for full breakdown
            </div>
          </div>
          <ChevronRight style={{ width: 16, height: 16, color: C.t4, strokeWidth: 1.6 }} />
        </div>
        <div style={{ height: 96 }} data-testid="chart-revenue-spark">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sparkData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.volt} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={C.volt} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis
                dataKey="label"
                tick={{ fontSize: 9, fill: "var(--t4)" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: C.ink3,
                  border: `1px solid ${C.seam}`,
                  borderRadius: 8,
                  fontSize: 11,
                }}
                formatter={(v: number) => [`$${v.toLocaleString()}`, "Revenue"]}
              />
              <Area
                type="monotone"
                dataKey="revenue"
                stroke={C.volt}
                strokeWidth={2}
                fill="url(#sparkFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Subscription / plan */}
      <div
        style={{ ...cardStyle, padding: 16, borderLeft: `3px solid ${planAccent}` }}
        data-testid="card-subscription"
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <div style={{
            width: 40, height: 40, borderRadius: 8,
            background: tint(planAccent, 13),
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>
            <Crown style={{ width: 20, height: 20, color: planAccent, strokeWidth: 1.6 }} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 2 }}>
              <span
                style={{ color: C.t1, fontSize: 13, fontWeight: 700, fontFamily: "var(--font-sans)" }}
                data-testid="text-current-plan"
              >
                {tierLabel(planTier)} plan
              </span>
              <span
                style={{
                  display: "inline-flex", alignItems: "center",
                  padding: "2px 6px", borderRadius: 4,
                  background: tint(billingStatusColor, 13),
                  color: billingStatusColor,
                  border: `1px solid ${tint(billingStatusColor, 30)}`,
                  fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
                data-testid="badge-billing-status"
              >
                {billing?.billingStatus || "inactive"}
              </span>
            </div>
            <div
              style={{ fontSize: 11, color: C.t4, fontFamily: "var(--font-sans)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}
              data-testid="text-plan-capacity"
            >
              <span>
                {billing
                  ? `${billing.clientCount} / ${billing.clientSlotLimit === 9999 ? "∞" : billing.clientSlotLimit} athletes`
                  : "—"}
              </span>
              {renewsOn && (
                <>
                  <span>·</span>
                  <Calendar style={{ width: 10, height: 10, display: "inline" }} />
                  <span>Renews {renewsOn}</span>
                </>
              )}
            </div>
            <button
              type="button"
              style={{ ...ctaStyle, marginTop: 12 }}
              onClick={() => setLocation("/coach/billing")}
              data-testid="button-manage-billing"
            >
              Manage Plan & Billing
              <ExternalLink style={{ width: 12, height: 12 }} />
            </button>
          </div>
        </div>
      </div>

      {/* Business settings */}
      <div>
        <Label style={{ marginBottom: 12 }}>Business Settings</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {[
            { kind: "link" as const, href: "/coach/settings", icon: Palette, label: "Branding & White-Label", desc: "Business name, logo, colors", color: C.orchid },
            { kind: "link" as const, href: "/coach/migration", icon: Upload, label: "Bulk Import", desc: "Migrate athletes from another platform", color: C.sapphire },
            { kind: "portal" as const, icon: CreditCard, label: "Stripe Billing Portal", desc: "Update card, view invoices, cancel", color: C.emerald },
            ...(WEARABLES_ENABLED ? [{ kind: "link" as const, href: "/connections", icon: Heart, label: "Wearable Connections", desc: "Connect your own Garmin / WHOOP", color: C.crimson }] : []),
          ].map(item => (
            <div
              key={item.label}
              className="hover-elevate"
              style={{ ...cardStyle, padding: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 12 }}
              onClick={() => {
                if (item.kind === "portal") {
                  if (!portal.isPending) portal.mutate();
                } else {
                  setLocation(item.href);
                }
              }}
              data-testid={`card-coach-setting-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            >
              <div style={{
                width: 40, height: 40, borderRadius: 8,
                background: tint(item.color, 13),
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <item.icon style={{ width: 20, height: 20, color: item.color, strokeWidth: 1.6 }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: C.t1, fontSize: 13, fontWeight: 600, fontFamily: "var(--font-sans)" }}>
                  {item.label}
                </div>
                <div style={{ color: C.t4, fontSize: 10, fontFamily: "var(--font-sans)", marginTop: 2 }}>
                  {item.desc}
                </div>
              </div>
              {item.kind === "portal" ? (
                <ExternalLink style={{ width: 16, height: 16, color: C.t4, strokeWidth: 1.6, flexShrink: 0 }} />
              ) : (
                <ChevronRight style={{ width: 16, height: 16, color: C.t4, strokeWidth: 1.6, flexShrink: 0 }} />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Account */}
      <div>
        <Label style={{ marginBottom: 12 }}>Account</Label>
        <div style={{ ...cardStyle, padding: 16 }} data-testid="card-account">
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
              <span style={{ color: C.t4, fontFamily: "var(--font-sans)" }}>Name</span>
              <span
                style={{ color: C.t1, fontWeight: 600, fontFamily: "var(--font-sans)" }}
                data-testid="text-account-name"
              >
                {user?.firstName ? `${user.firstName}${user.lastName ? " " + user.lastName : ""}` : "—"}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, gap: 8 }}>
              <span style={{ color: C.t4, fontFamily: "var(--font-sans)" }}>Email</span>
              <span
                style={{ color: C.t1, fontWeight: 600, fontFamily: "var(--font-sans)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                data-testid="text-account-email"
              >
                {user?.email || "—"}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
              <span style={{ color: C.t4, fontFamily: "var(--font-sans)" }}>Role</span>
              <span
                style={{
                  display: "inline-flex", alignItems: "center",
                  padding: "2px 6px", borderRadius: 4,
                  border: `1px solid ${C.seam}`, color: C.t2,
                  fontSize: 9, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase",
                  fontFamily: "var(--font-sans)",
                }}
                data-testid="badge-account-role"
              >
                Coach
              </span>
            </div>
            <button
              type="button"
              style={{ ...ghostStyle, marginTop: 4 }}
              onClick={() => logout()}
              data-testid="button-sign-out"
            >
              <LogOut style={{ width: 14, height: 14 }} />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
