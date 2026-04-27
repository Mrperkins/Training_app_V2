import { useQuery, useMutation } from "@tanstack/react-query";
import { useMemo, useState, useEffect, type CSSProperties } from "react";
import NotFound from "@/pages/not-found";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, Label, Num, ThinBar, Rule, tint } from "@/lib/volt";

// ── Types — mirror server contracts in server/affiliate-service.ts ────────────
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
  isPaid?: boolean;
}
type ActivityEntry =
  | { type: "click"; ts: string; subId: string | null; landingPath: string | null; referer: string | null }
  | { type: "signup"; ts: string; subId: string | null; sourceCode: string }
  | { type: "first_paid"; ts: string; subId: string | null }
  | { type: "commission"; ts: string; kind: string; amountCents: number; status: string; note: string | null }
  | { type: "payout"; ts: string; amountCents: number; status: string };
interface TimeseriesRow {
  date: string;
  clicks: number;
  signups: number;
  paidSignups: number;
  commissionCents: number;
}
interface CampaignRow {
  subId: string;
  clicks: number;
  signups: number;
  paidSignups: number;
  commissionCents: number;
  conversionPct: number;
}
interface Creative {
  id: string;
  category: "graphic" | "email" | "social" | "video";
  title: string;
  description: string;
  size?: string;
  copy?: string;
  asset?: string;
}

// ── Style tokens ──────────────────────────────────────────────────────────────
// On-brand surfaces, tuned for the dark VOLT canvas. All colors come from
// the CSS variable palette via `C.*` so theme changes flow through without
// per-file edits.
const card: CSSProperties = {
  background: C.ink2,
  border: `1px solid ${C.seam}`,
  borderRadius: 12,
  padding: 16,
};
const cardSubtle: CSSProperties = {
  background: C.ink3,
  border: `1px solid ${C.seam}`,
  borderRadius: 10,
  padding: 12,
};
const voltCta: CSSProperties = {
  background: C.volt,
  color: C.ink,
  borderRadius: 8,
  padding: "10px 16px",
  fontFamily: "'Rajdhani',sans-serif",
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  border: "none",
  cursor: "pointer",
  fontSize: 12,
};
const ghostBtn: CSSProperties = {
  background: "transparent",
  border: `1px solid ${C.seam}`,
  color: C.t2,
  borderRadius: 8,
  padding: "10px 14px",
  fontFamily: "'DM Sans',sans-serif",
  fontWeight: 600,
  cursor: "pointer",
  fontSize: 13,
};
const fieldStyle: CSSProperties = {
  background: C.ink3,
  border: `1px solid ${C.seam}`,
  color: C.t1,
  padding: "9px 11px",
  borderRadius: 8,
  fontFamily: "'DM Sans',sans-serif",
  fontSize: 13,
  width: "100%",
  outline: "none",
};

// ── Helpers ───────────────────────────────────────────────────────────────────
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
  if (k === "adjustment") return "Adjustment";
  return k;
}
function statusColor(s: string) {
  if (s === "paid") return C.emerald;
  if (s === "pending") return C.t2;
  if (s === "clawed_back") return C.crimson;
  if (s === "failed") return C.crimson;
  return C.t4;
}
function timeAgo(iso: string): string {
  const d = new Date(iso);
  const ms = Date.now() - d.getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString();
}

// ── Page ──────────────────────────────────────────────────────────────────────
type TabId = "overview" | "links" | "creatives" | "activity" | "commissions" | "payouts" | "subs" | "resources";
const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: "overview",    label: "Overview",       icon: "trend" },
  { id: "links",       label: "Links",          icon: "arrow" },
  { id: "creatives",   label: "Creatives",      icon: "drop" },
  { id: "activity",    label: "Activity",       icon: "activity" },
  { id: "commissions", label: "Commissions",    icon: "bar" },
  { id: "payouts",     label: "Payouts",        icon: "trophy" },
  { id: "subs",        label: "Sub-affiliates", icon: "person" },
  { id: "resources",   label: "Resources",      icon: "pencil" },
];

export default function AffiliatePage() {
  const dashQuery = useQuery<DashboardData>({ queryKey: ["/api/affiliate/me"], retry: false });
  const [tab, setTab] = useState<TabId>("overview");

  // Feature-flag off → server returns 404. Render the canonical not-found
  // page so the URL behaves identically to a typo from the user's POV.
  if (dashQuery.error && /404/.test((dashQuery.error as Error).message || "")) {
    return <NotFound />;
  }
  if (dashQuery.isLoading || !dashQuery.data) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t2, padding: 24, fontFamily: "'DM Sans',sans-serif" }} data-testid="state-loading">
        Loading affiliate program…
      </div>
    );
  }
  const data = dashQuery.data;
  if (!data.affiliate) {
    return (
      <div style={{ padding: 24, color: C.t2 }} data-testid="state-error">
        Unable to load affiliate program.
      </div>
    );
  }
  const a = data.affiliate;
  const tm = tierMeta(a.tier);
  const shareUrl = data.shareUrl
    ? (data.shareUrl.startsWith("http") ? data.shareUrl : `${window.location.origin}${data.shareUrl}`)
    : `${window.location.origin}/r/${a.code}`;
  const isPaid = data.isPaid === true;

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, paddingBottom: 96 }} data-testid="page-affiliate">
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "20px 16px 0" }}>
        <Header a={a} tm={tm} isPaid={isPaid} />
        <ShareCard shareUrl={shareUrl} code={a.code} tm={tm} a={a} />
        <TabNav active={tab} onChange={setTab} />
        <div style={{ marginTop: 12 }}>
          {tab === "overview"    && <OverviewTab data={data} a={a} tm={tm} isPaid={isPaid} />}
          {tab === "links"       && <LinksTab shareUrl={shareUrl} code={a.code} />}
          {tab === "creatives"   && <CreativesTab shareUrl={shareUrl} />}
          {tab === "activity"    && <ActivityTab />}
          {tab === "commissions" && <CommissionsTab />}
          {tab === "payouts"     && <PayoutsTab data={data} a={a} />}
          {tab === "subs"        && <SubAffiliatesTab subs={data.subAffiliates} />}
          {tab === "resources"   && <ResourcesTab />}
        </div>
      </div>
    </div>
  );
}

// ── Header ────────────────────────────────────────────────────────────────────
function Header({ a, tm, isPaid }: { a: Affiliate; tm: ReturnType<typeof tierMeta>; isPaid: boolean }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.t4, fontSize: 11, letterSpacing: "0.18em", fontFamily: "'DM Sans',sans-serif", textTransform: "uppercase" }}>
        <Ic n="trophy" sz={14} col={C.volt} />
        <span>VOLT Partner Network</span>
      </div>
      <h1
        data-testid="text-affiliate-title"
        style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 30, fontWeight: 700, letterSpacing: "0.04em", margin: "6px 0 4px" }}
      >
        AFFILIATE PORTAL
      </h1>
      <div style={{ color: C.t3, fontSize: 13, lineHeight: 1.45 }}>
        Earn <strong style={{ color: C.volt }}>30–50% recurring</strong> on every athlete or coach you refer.
        {isPaid
          ? <> You're a paying member — <strong style={{ color: C.volt }}>Platinum</strong> floor is unlocked.</>
          : <> Free members start at <strong style={{ color: C.t1 }}>Bronze 30%</strong>; subscribe to lock in Platinum 50%.</>}
      </div>
    </div>
  );
}

// ── Share card (always visible) ───────────────────────────────────────────────
function ShareCard({ shareUrl, code, tm, a }: { shareUrl: string; code: string; tm: ReturnType<typeof tierMeta>; a: Affiliate }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ ...card, marginBottom: 14, position: "relative", overflow: "hidden" }} data-testid="card-share">
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(120% 100% at 0% 0%, ${tint(C.volt, 8)}, transparent 60%)`, pointerEvents: "none" }} />
      <div style={{ position: "relative" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <Label>YOUR REFERRAL LINK</Label>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span style={{
              fontSize: 10, letterSpacing: "0.12em", fontWeight: 700, padding: "3px 8px",
              background: tint(tm.color, 14), color: tm.color, borderRadius: 4,
              fontFamily: "'Rajdhani',sans-serif",
            }} data-testid="text-affiliate-tier">
              {tm.label} · {tm.rate}%
            </span>
            {a.isCoach && (
              <span style={{
                fontSize: 10, letterSpacing: "0.12em", fontWeight: 700, padding: "3px 8px",
                background: tint(C.sapphire, 14), color: C.sapphire, borderRadius: 4,
                fontFamily: "'Rajdhani',sans-serif",
              }}>
                COACH OVERRIDE
              </span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            data-testid="input-share-url"
            readOnly
            value={shareUrl}
            style={{ ...fieldStyle, flex: 1, minWidth: 220, fontFamily: "monospace", fontSize: 13 }}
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
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 10, alignItems: "center", color: C.t3, fontSize: 12, flexWrap: "wrap" }}>
          <span>Code: <strong data-testid="text-affiliate-code" style={{ color: C.volt }}>{code}</strong></span>
          <span style={{ color: C.seamB }}>•</span>
          <span>Cookie: 60d</span>
          <span style={{ color: C.seamB }}>•</span>
          <span>Promo: 20% off 3 months</span>
        </div>
      </div>
    </div>
  );
}

// ── Tab nav (horizontal scroll on mobile) ─────────────────────────────────────
function TabNav({ active, onChange }: { active: TabId; onChange: (t: TabId) => void }) {
  return (
    <div
      data-testid="tabs-affiliate"
      style={{
        display: "flex", gap: 4, overflowX: "auto", marginBottom: 4,
        padding: "2px 0 6px", borderBottom: `1px solid ${C.seam}`,
        scrollbarWidth: "none",
      }}
    >
      {TABS.map(t => {
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            data-testid={`tab-${t.id}`}
            onClick={() => onChange(t.id)}
            style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              padding: "9px 12px",
              background: isActive ? C.ink2 : "transparent",
              border: `1px solid ${isActive ? C.volt : "transparent"}`,
              borderBottomColor: isActive ? C.volt : "transparent",
              color: isActive ? C.volt : C.t3,
              borderRadius: 8,
              fontFamily: "'Rajdhani',sans-serif",
              fontWeight: 700, fontSize: 12, letterSpacing: "0.06em",
              textTransform: "uppercase",
              cursor: "pointer", whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <Ic n={t.icon} sz={14} col={isActive ? C.volt : C.t4} />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

// ── Overview tab ──────────────────────────────────────────────────────────────
function OverviewTab({ data, a, tm, isPaid }: { data: DashboardData; a: Affiliate; tm: ReturnType<typeof tierMeta>; isPaid: boolean }) {
  const tsQuery = useQuery<{ rows: TimeseriesRow[] }>({ queryKey: ["/api/affiliate/timeseries"], retry: false });
  const rows = tsQuery.data?.rows || [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {!isPaid && <PaidUpgradeNudge />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
        <Stat label="ACTIVE" value={String(data.metrics.activeReferrals)} testId="metric-active" />
        <Stat label="LIFETIME" value={String(data.metrics.lifetimeReferrals)} testId="metric-lifetime" />
        <Stat label="MRR (30d)" value={fmt(data.metrics.mrrGeneratedCents)} testId="metric-mrr" />
        <Stat label="PENDING" value={fmt(data.metrics.pendingCents)} testId="metric-pending" />
        <Stat label="PAID OUT" value={fmt(data.metrics.paidCents)} testId="metric-paid" highlight />
      </div>

      <div style={card} data-testid="card-trend">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <Label>30-DAY ACTIVITY</Label>
          <div style={{ display: "flex", gap: 12, fontSize: 11, color: C.t3 }}>
            <LegendDot color={C.volt} label="Clicks" />
            <LegendDot color={C.sapphire} label="Signups" />
            <LegendDot color={C.emerald} label="Paid" />
          </div>
        </div>
        {rows.length > 0
          ? <Sparkline rows={rows} />
          : <div style={{ color: C.t4, fontSize: 12, padding: "24px 0", textAlign: "center" }}>No traffic in the last 30 days yet — share your link to seed the chart.</div>}
      </div>

      <TierLadder a={a} nextTier={data.metrics.nextTier} />
    </div>
  );
}

function PaidUpgradeNudge() {
  return (
    <div data-testid="card-upgrade-nudge" style={{
      ...card,
      borderColor: tint(C.volt, 30),
      background: `linear-gradient(135deg, ${C.ink2}, ${tint(C.volt, 5)})`,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <Ic n="bolt" sz={16} col={C.volt} />
        <Label color={C.volt}>UNLOCK PLATINUM 50%</Label>
      </div>
      <div style={{ color: C.t2, fontSize: 13, lineHeight: 1.5 }}>
        Subscribe to any paid VOLT plan and your tier instantly jumps to <strong style={{ color: C.volt }}>Platinum (50% recurring)</strong> — no application, no minimum referrals. Free members earn 30% recurring at Bronze.
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
        <a href="/pricing" data-testid="link-pricing" style={{ ...voltCta, textDecoration: "none", display: "inline-block" }}>See pricing</a>
        <a href="/coach/billing" data-testid="link-coach-billing" style={{ ...ghostBtn, textDecoration: "none", display: "inline-block" }}>Coach plans</a>
      </div>
    </div>
  );
}

function Stat({ label, value, testId, highlight }: { label: string; value: string; testId: string; highlight?: boolean }) {
  return (
    <div style={card} data-testid={testId}>
      <div style={{ color: C.t4, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ marginTop: 6 }}>
        <Num size={26} color={highlight ? C.volt : C.t1}>{value}</Num>
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
      <span>{label}</span>
    </span>
  );
}

// ── Sparkline (SVG, no deps) ──────────────────────────────────────────────────
// Three overlaid line series + filled area for the primary (clicks) series.
// Renders inside the card with a fixed viewBox so it scales cleanly to any
// width without manual breakpoint math.
function Sparkline({ rows }: { rows: TimeseriesRow[] }) {
  const W = 600;
  const H = 140;
  const pad = { l: 28, r: 8, t: 10, b: 22 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const max = Math.max(
    1,
    ...rows.map(r => Math.max(r.clicks, r.signups, r.paidSignups)),
  );
  const xAt = (i: number) => pad.l + (i / Math.max(1, rows.length - 1)) * innerW;
  const yAt = (v: number) => pad.t + innerH - (v / max) * innerH;

  const linePath = (key: keyof TimeseriesRow) => rows
    .map((r, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(Number(r[key])).toFixed(1)}`)
    .join(" ");
  const areaPath = (key: keyof TimeseriesRow) => {
    if (rows.length === 0) return "";
    const top = rows.map((r, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(Number(r[key])).toFixed(1)}`).join(" ");
    return `${top} L${xAt(rows.length - 1).toFixed(1)},${(pad.t + innerH).toFixed(1)} L${xAt(0).toFixed(1)},${(pad.t + innerH).toFixed(1)} Z`;
  };
  // Dedupe to avoid duplicate React keys when max ≤ 2 (e.g. ticks=[0,1,1]).
  const ticks = Array.from(new Set([0, Math.round(max / 2), max]));
  const xLabels = rows.length > 0
    ? [rows[0], rows[Math.floor(rows.length / 2)], rows[rows.length - 1]]
    : [];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="30-day activity sparkline" data-testid="svg-sparkline">
      <defs>
        <linearGradient id="aff-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={C.volt} stopOpacity={0.3} />
          <stop offset="100%" stopColor={C.volt} stopOpacity={0} />
        </linearGradient>
      </defs>
      {ticks.map(t => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={yAt(t)} y2={yAt(t)} stroke={C.seam} strokeDasharray="2 4" />
          <text x={pad.l - 4} y={yAt(t) + 3} textAnchor="end" fontSize="10" fill={C.t4} fontFamily="'DM Sans',sans-serif">{t}</text>
        </g>
      ))}
      <path d={areaPath("clicks")} fill="url(#aff-area)" />
      <path d={linePath("clicks")} fill="none" stroke={C.volt} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <path d={linePath("signups")} fill="none" stroke={C.sapphire} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <path d={linePath("paidSignups")} fill="none" stroke={C.emerald} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      {xLabels.map((r, idx) => (
        <text
          key={r.date}
          x={idx === 0 ? pad.l : idx === xLabels.length - 1 ? W - pad.r : pad.l + innerW / 2}
          y={H - 6}
          textAnchor={idx === 0 ? "start" : idx === xLabels.length - 1 ? "end" : "middle"}
          fontSize="10" fill={C.t4} fontFamily="'DM Sans',sans-serif"
        >
          {r.date.slice(5)}
        </text>
      ))}
    </svg>
  );
}

// ── Tier ladder ───────────────────────────────────────────────────────────────
const TIERS = [
  { id: "bronze",   label: "Bronze",   rate: 30, min: 0 },
  { id: "silver",   label: "Silver",   rate: 35, min: 5 },
  { id: "gold",     label: "Gold",     rate: 40, min: 15 },
  { id: "platinum", label: "Platinum", rate: 50, min: 50 },
] as const;

function TierLadder({ a, nextTier }: { a: Affiliate; nextTier: { id: string; minReferrals: number; ratePct: number } | null }) {
  return (
    <div style={card} data-testid="card-tier-ladder">
      <Label>TIER LADDER</Label>
      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
        {TIERS.map(t => {
          const reached = TIERS.findIndex(x => x.id === a.tier) >= TIERS.findIndex(x => x.id === t.id);
          const current = a.tier === t.id;
          return (
            <div
              key={t.id}
              data-testid={`tier-row-${t.id}`}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "10px 12px",
                background: current ? tint(C.volt, 8) : C.ink3,
                border: `1px solid ${current ? C.volt : C.seam}`,
                borderRadius: 8,
              }}
            >
              <div style={{
                width: 28, height: 28, borderRadius: "50%",
                background: reached ? C.volt : C.ink2,
                color: reached ? C.ink : C.t4,
                display: "flex", alignItems: "center", justifyContent: "center",
                fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 12,
              }}>
                {t.rate}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ color: current ? C.volt : C.t1, fontWeight: 600, fontSize: 13 }}>
                  {t.label} <span style={{ color: C.t4, fontWeight: 400 }}>· {t.rate}% recurring</span>
                </div>
                <div style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>
                  {t.min === 0 ? "Auto-enrolled (free tier)" : `Unlocks at ${t.min} active referrals`}
                  {t.id === "platinum" && " · or any paid VOLT subscription"}
                </div>
              </div>
              {current && (
                <span style={{
                  fontSize: 9, letterSpacing: "0.16em", fontWeight: 700,
                  padding: "3px 6px", color: C.ink, background: C.volt, borderRadius: 3,
                  fontFamily: "'Rajdhani',sans-serif",
                }}>CURRENT</span>
              )}
            </div>
          );
        })}
      </div>
      {nextTier && (
        <div style={{ marginTop: 10, color: C.t3, fontSize: 12 }} data-testid="text-next-tier">
          {Math.max(0, nextTier.minReferrals - a.activeReferralCount)} more active referrals to reach{" "}
          <strong style={{ color: C.volt }}>{nextTier.id.toUpperCase()}</strong> ({nextTier.ratePct}%).
        </div>
      )}
    </div>
  );
}

// ── Links & Campaigns tab ─────────────────────────────────────────────────────
const DEEP_LINK_PATHS = [
  { value: "/", label: "Home" },
  { value: "/pricing", label: "Pricing" },
  { value: "/about", label: "About" },
  { value: "/coach", label: "Coach landing" },
  { value: "/affiliate-program", label: "Affiliate program page" },
];
function LinksTab({ shareUrl, code }: { shareUrl: string; code: string }) {
  const [path, setPath] = useState("/");
  const [sid, setSid] = useState("");
  const [copied, setCopied] = useState(false);
  const sidValid = sid === "" || /^[A-Za-z0-9_-]{1,40}$/.test(sid);
  const base = shareUrl.replace(/\/$/, "");
  const link = useMemo(() => {
    const url = new URL(base);
    if (sid && sidValid) url.searchParams.set("sid", sid);
    if (path && path !== "/") {
      // We append the destination path as a hint — the SPA's redirect on
      // /r/:code uses the `?ref=` query string; deep linking happens via
      // a follow-up navigation. We add `&to=` so a future enhancement can
      // honor it without reissuing the link.
      url.searchParams.set("to", path);
    }
    return url.toString();
  }, [base, path, sid, sidValid]);

  const campaigns = useQuery<{ rows: CampaignRow[] }>({ queryKey: ["/api/affiliate/campaigns"], retry: false });
  const rows = campaigns.data?.rows || [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="tab-content-links">
      <div style={card}>
        <Label>DEEP-LINK BUILDER</Label>
        <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 10, color: C.t4, letterSpacing: "0.1em", textTransform: "uppercase" }}>Destination</span>
            <select data-testid="select-link-path" style={fieldStyle} value={path} onChange={e => setPath(e.target.value)}>
              {DEEP_LINK_PATHS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 10, color: C.t4, letterSpacing: "0.1em", textTransform: "uppercase" }}>Sub-ID (optional)</span>
            <input
              data-testid="input-link-sid"
              style={{ ...fieldStyle, borderColor: sidValid ? C.seam : C.crimson }}
              value={sid}
              onChange={e => setSid(e.target.value)}
              placeholder="e.g. spring2026"
              maxLength={40}
            />
          </label>
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input data-testid="input-link-output" readOnly value={link} style={{ ...fieldStyle, flex: 1, minWidth: 240, fontFamily: "monospace", fontSize: 12 }} />
            <button
              data-testid="button-copy-deeplink"
              style={voltCta}
              disabled={!sidValid}
              onClick={() => {
                navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div style={{ gridColumn: "1 / -1", color: C.t4, fontSize: 11, lineHeight: 1.4 }}>
            Sub-IDs are alphanumeric (plus <code style={{ background: C.ink3, padding: "1px 4px", borderRadius: 3 }}>-</code> /
            {" "}<code style={{ background: C.ink3, padding: "1px 4px", borderRadius: 3 }}>_</code>) up to 40 chars. Use them
            to tag campaigns ("spring2026", "ig-bio", "newsletter") and watch them roll up below.
          </div>
        </div>
      </div>

      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <Label>CAMPAIGN PERFORMANCE</Label>
          <span style={{ color: C.t4, fontSize: 11 }}>By sub-ID</span>
        </div>
        {rows.length === 0 ? (
          <div style={{ color: C.t4, fontSize: 13, padding: "12px 0" }}>No campaign clicks yet — once you start sharing tagged links they'll appear here.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ color: C.t4, textAlign: "left", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  <th style={{ padding: "8px 4px" }}>Sub-ID</th>
                  <th style={{ padding: "8px 4px", textAlign: "right" }}>Clicks</th>
                  <th style={{ padding: "8px 4px", textAlign: "right" }}>Signups</th>
                  <th style={{ padding: "8px 4px", textAlign: "right" }}>Paid</th>
                  <th style={{ padding: "8px 4px", textAlign: "right" }}>CVR</th>
                  <th style={{ padding: "8px 4px", textAlign: "right" }}>Earned</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.subId} data-testid={`row-campaign-${r.subId}`} style={{ borderTop: `1px solid ${C.seam}` }}>
                    <td style={{ padding: "10px 4px", color: C.t1, fontFamily: "monospace", fontSize: 12 }}>{r.subId}</td>
                    <td style={{ padding: "10px 4px", textAlign: "right", color: C.t2 }}>{r.clicks}</td>
                    <td style={{ padding: "10px 4px", textAlign: "right", color: C.t2 }}>{r.signups}</td>
                    <td style={{ padding: "10px 4px", textAlign: "right", color: C.t2 }}>{r.paidSignups}</td>
                    <td style={{ padding: "10px 4px", textAlign: "right", color: C.t3 }}>{r.conversionPct.toFixed(1)}%</td>
                    <td style={{ padding: "10px 4px", textAlign: "right", color: C.volt, fontWeight: 600 }}>{fmt(r.commissionCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Creatives tab ─────────────────────────────────────────────────────────────
function CreativesTab({ shareUrl }: { shareUrl: string }) {
  const q = useQuery<{ creatives: Creative[] }>({ queryKey: ["/api/affiliate/creatives"], retry: false });
  const all = q.data?.creatives || [];
  const personalize = (s: string) => s.replace(/\{\{shareUrl\}\}/g, shareUrl);
  const groups: { id: Creative["category"]; label: string }[] = [
    { id: "graphic", label: "Social graphics" },
    { id: "email", label: "Emails" },
    { id: "social", label: "Captions & scripts" },
    { id: "video", label: "Video" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }} data-testid="tab-content-creatives">
      <div style={{ color: C.t3, fontSize: 13, lineHeight: 1.5 }}>
        Plug-and-play creatives. Captions auto-replace <code style={{ background: C.ink3, padding: "1px 4px", borderRadius: 3 }}>{`{{shareUrl}}`}</code> with your link.
      </div>
      {groups.map(g => {
        const items = all.filter(c => c.category === g.id);
        if (items.length === 0) return null;
        return (
          <div key={g.id}>
            <div style={{ color: C.t4, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, margin: "0 0 8px" }}>
              {g.label}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 10 }}>
              {items.map(c => <CreativeCard key={c.id} c={c} personalize={personalize} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CreativeCard({ c, personalize }: { c: Creative; personalize: (s: string) => string }) {
  const [copied, setCopied] = useState(false);
  const copy = c.copy ? personalize(c.copy) : "";
  return (
    <div style={card} data-testid={`card-creative-${c.id}`}>
      {c.asset && (
        <div style={{
          background: C.ink3, borderRadius: 8, padding: 8, marginBottom: 10,
          display: "flex", alignItems: "center", justifyContent: "center",
          aspectRatio: "1 / 1", overflow: "hidden",
        }}>
          <img src={c.asset} alt={c.title} style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
        </div>
      )}
      <div style={{ color: C.t1, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 16, letterSpacing: "0.02em" }}>{c.title}</div>
      {c.size && <div style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>{c.size}</div>}
      <div style={{ color: C.t3, fontSize: 12, marginTop: 4, lineHeight: 1.4 }}>{c.description}</div>
      {copy && (
        <pre data-testid={`text-creative-copy-${c.id}`} style={{
          marginTop: 8, padding: 10, background: C.ink3, borderRadius: 6,
          color: C.t2, fontSize: 11, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word",
          fontFamily: "'DM Sans',sans-serif", maxHeight: 160, overflow: "auto",
        }}>{copy}</pre>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        {copy && (
          <button
            data-testid={`button-copy-creative-${c.id}`}
            style={voltCta}
            onClick={() => { navigator.clipboard.writeText(copy); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          >
            {copied ? "Copied" : "Copy text"}
          </button>
        )}
        {c.asset && c.asset.startsWith("data:") && (
          <a
            data-testid={`link-download-creative-${c.id}`}
            href={c.asset}
            download={`${c.id}.svg`}
            style={{ ...ghostBtn, textDecoration: "none", display: "inline-block" }}
          >
            Download
          </a>
        )}
      </div>
    </div>
  );
}

// ── Activity tab ──────────────────────────────────────────────────────────────
function ActivityTab() {
  const q = useQuery<{ entries: ActivityEntry[] }>({ queryKey: ["/api/affiliate/activity"], retry: false });
  const entries = q.data?.entries || [];
  if (q.isLoading) return <div style={{ color: C.t3, padding: 16 }}>Loading activity…</div>;
  if (entries.length === 0) {
    return (
      <div style={{ ...card, color: C.t3, fontSize: 13 }} data-testid="state-no-activity">
        No activity yet. Once you share your link the live feed of clicks, signups, and commissions will appear here.
      </div>
    );
  }
  return (
    <div style={card} data-testid="tab-content-activity">
      <Label>RECENT ACTIVITY</Label>
      <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
        {entries.map((e, i) => (
          <ActivityRow key={`${e.type}-${e.ts}-${i}`} e={e} last={i === entries.length - 1} />
        ))}
      </div>
    </div>
  );
}

function ActivityRow({ e, last }: { e: ActivityEntry; last: boolean }) {
  const meta = activityMeta(e);
  return (
    <div
      data-testid={`row-activity-${e.type}-${e.ts}`}
      style={{
        display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 0",
        borderBottom: last ? "none" : `1px solid ${C.seam}`,
      }}
    >
      <div style={{
        width: 28, height: 28, borderRadius: 6,
        background: tint(meta.color, 14), color: meta.color,
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      }}>
        <Ic n={meta.icon} sz={14} col={meta.color} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ color: C.t1, fontSize: 13, fontWeight: 600 }}>{meta.title}</div>
        {meta.subtitle && (
          <div style={{ color: C.t4, fontSize: 11, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {meta.subtitle}
          </div>
        )}
      </div>
      <div style={{ color: C.t4, fontSize: 11, whiteSpace: "nowrap", flexShrink: 0 }}>{timeAgo(e.ts)}</div>
    </div>
  );
}

function activityMeta(e: ActivityEntry): { icon: string; color: string; title: string; subtitle?: string } {
  if (e.type === "click") {
    return {
      icon: "arrow", color: C.t2,
      title: "Referral click",
      subtitle: [
        e.subId ? `sid=${e.subId}` : null,
        e.landingPath ? `→ ${e.landingPath}` : null,
        e.referer ? `from ${e.referer.replace(/^https?:\/\//, "").split("/")[0]}` : null,
      ].filter(Boolean).join(" · "),
    };
  }
  if (e.type === "signup") {
    return {
      icon: "person", color: C.sapphire,
      title: "New signup attributed",
      subtitle: [`code ${e.sourceCode}`, e.subId ? `sid=${e.subId}` : null].filter(Boolean).join(" · "),
    };
  }
  if (e.type === "first_paid") {
    return {
      icon: "drop", color: C.emerald,
      title: "Referral upgraded to paid",
      subtitle: e.subId ? `sid=${e.subId}` : undefined,
    };
  }
  if (e.type === "commission") {
    return {
      icon: "bar", color: e.status === "clawed_back" ? C.crimson : C.volt,
      title: `${kindLabel(e.kind)} · ${fmt(e.amountCents)}`,
      subtitle: [e.status, e.note].filter(Boolean).join(" · "),
    };
  }
  return {
    icon: "trophy", color: e.status === "paid" ? C.emerald : C.t2,
    title: `Payout ${fmt(e.amountCents)}`,
    subtitle: e.status,
  };
}

// ── Commissions tab (filterable + CSV) ────────────────────────────────────────
function CommissionsTab() {
  const [status, setStatus] = useState<string>("");
  const [kind, setKind] = useState<string>("");
  const queryKey = useMemo(() => {
    const qs = new URLSearchParams();
    if (status) qs.set("status", status);
    if (kind) qs.set("kind", kind);
    qs.set("limit", "100");
    return ["/api/affiliate/commissions", { status, kind }] as const;
  }, [status, kind]);
  const q = useQuery<{ rows: CommissionEvent[]; total: number }>({
    queryKey: queryKey as any,
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (status) qs.set("status", status);
      if (kind) qs.set("kind", kind);
      qs.set("limit", "100");
      const res = await fetch(`/api/affiliate/commissions?${qs.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
    retry: false,
  });
  const rows = q.data?.rows || [];
  const total = q.data?.total || 0;

  const csvUrl = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("format", "csv");
    if (status) qs.set("status", status);
    if (kind) qs.set("kind", kind);
    qs.set("limit", "500");
    return `/api/affiliate/commissions?${qs.toString()}`;
  }, [status, kind]);

  return (
    <div style={card} data-testid="tab-content-commissions">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <Label>COMMISSIONS</Label>
        <a data-testid="link-csv-export" href={csvUrl} style={{ ...ghostBtn, textDecoration: "none", display: "inline-block" }}>
          Export CSV
        </a>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <select data-testid="select-commission-status" style={{ ...fieldStyle, width: "auto", minWidth: 120 }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="paid">Paid</option>
          <option value="clawed_back">Clawed back</option>
        </select>
        <select data-testid="select-commission-kind" style={{ ...fieldStyle, width: "auto", minWidth: 140 }} value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All kinds</option>
          <option value="recurring">Recurring</option>
          <option value="lifetime">Lifetime bonus</option>
          <option value="trial_bonus">Trial bonus</option>
          <option value="override">Sub-affiliate override</option>
          <option value="adjustment">Adjustment</option>
        </select>
        <span style={{ color: C.t4, fontSize: 12, alignSelf: "center" }}>{rows.length} of {total} shown</span>
      </div>

      {rows.length === 0 ? (
        <div style={{ color: C.t4, fontSize: 13, padding: "12px 0" }}>No commissions match. Once your referrals start paying you'll see line items here.</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ color: C.t4, textAlign: "left", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                <th style={{ padding: "8px 4px" }}>Date</th>
                <th style={{ padding: "8px 4px" }}>Kind</th>
                <th style={{ padding: "8px 4px", textAlign: "right" }}>Basis</th>
                <th style={{ padding: "8px 4px", textAlign: "right" }}>Rate</th>
                <th style={{ padding: "8px 4px", textAlign: "right" }}>Amount</th>
                <th style={{ padding: "8px 4px" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(ev => (
                <tr key={ev.id} data-testid={`row-commission-${ev.id}`} style={{ borderTop: `1px solid ${C.seam}` }}>
                  <td style={{ padding: "9px 4px", color: C.t3 }}>{new Date(ev.createdAt).toLocaleDateString()}</td>
                  <td style={{ padding: "9px 4px", color: C.t1 }}>{kindLabel(ev.kind)}{ev.monthIndex ? ` · m${ev.monthIndex}` : ""}</td>
                  <td style={{ padding: "9px 4px", textAlign: "right", color: C.t3 }}>{ev.basisCents > 0 ? fmt(ev.basisCents) : "—"}</td>
                  <td style={{ padding: "9px 4px", textAlign: "right", color: C.t3 }}>{ev.ratePct > 0 ? `${ev.ratePct}%` : "—"}</td>
                  <td style={{ padding: "9px 4px", textAlign: "right", color: C.t1, fontWeight: 600 }}>{fmt(ev.amountCents)}</td>
                  <td style={{ padding: "9px 4px", color: statusColor(ev.status), textTransform: "uppercase", fontSize: 10, letterSpacing: "0.08em" }}>{ev.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Payouts tab (Stripe Connect + tax + history) ──────────────────────────────
function PayoutsTab({ data, a }: { data: DashboardData; a: Affiliate }) {
  const { toast } = useToast();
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
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="tab-content-payouts">
      <div style={card}>
        <Label>STRIPE CONNECT</Label>
        {a.payoutsEnabled ? (
          <div style={{ marginTop: 8 }}>
            <div style={{ color: C.emerald, fontSize: 13 }}>
              <Ic n="check" sz={14} col={C.emerald} sx={{ display: "inline-block", verticalAlign: "-2px", marginRight: 4 }} />
              Stripe Connect ready · payouts run on the 1st for balances ≥ $25
            </div>
            {!data.tax?.cleared && (
              <div data-testid="text-tax-required-payouts" style={{ marginTop: 8, color: C.amber, fontSize: 12 }}>
                Tax form required before payouts release. Complete the W-9 / W-8BEN below.
              </div>
            )}
            <button data-testid="button-sync-connect" style={{ ...ghostBtn, marginTop: 10 }} onClick={() => sync.mutate()}>
              Refresh status
            </button>
          </div>
        ) : (
          <div style={{ marginTop: 8 }}>
            <div style={{ color: C.t3, fontSize: 13, lineHeight: 1.5 }}>
              Connect a payout destination to receive monthly affiliate earnings.
              {a.stripeAccountId && !a.detailsSubmitted ? " (Onboarding incomplete — finish in Stripe to enable payouts.)" : ""}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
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

      <TaxFormSection tax={data.tax || null} />

      <div style={card}>
        <Label>PAYOUT HISTORY</Label>
        {data.payouts.length === 0 ? (
          <div style={{ color: C.t4, fontSize: 13, marginTop: 10 }}>No payouts yet — first eligible balance triggers a transfer on the 1st of next month.</div>
        ) : (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
            {data.payouts.map((p, idx) => (
              <div key={p.id} data-testid={`row-payout-${p.id}`} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "10px 0",
                borderBottom: idx === data.payouts.length - 1 ? "none" : `1px solid ${C.seam}`,
                gap: 10, flexWrap: "wrap",
              }}>
                <span style={{ color: C.t2, fontSize: 12 }}>
                  {new Date(p.periodStart).toLocaleDateString()} – {new Date(p.periodEnd).toLocaleDateString()}
                </span>
                <span style={{ color: C.t1, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 16 }}>{fmt(p.amountCents)}</span>
                <span style={{ color: statusColor(p.status), textTransform: "uppercase", fontSize: 10, letterSpacing: "0.1em", fontWeight: 700, fontFamily: "'Rajdhani',sans-serif" }}>{p.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Sub-affiliates tab ────────────────────────────────────────────────────────
function SubAffiliatesTab({ subs }: { subs: Affiliate[] }) {
  return (
    <div style={card} data-testid="tab-content-subs">
      <Label>SUB-AFFILIATES (5% OVERRIDE)</Label>
      <div style={{ marginTop: 8, color: C.t3, fontSize: 12, lineHeight: 1.5 }}>
        Anyone you refer who themselves becomes an affiliate earns you a <strong style={{ color: C.volt }}>5%</strong> override on their commissions for life. Build a network, multiply your income.
      </div>
      {subs.length === 0 ? (
        <div style={{ color: C.t4, fontSize: 13, marginTop: 14, padding: 12, background: C.ink3, borderRadius: 8 }}>
          No sub-affiliates yet. Refer a coach or athlete who joins the program and they'll appear here automatically.
        </div>
      ) : (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
          {subs.map((s, idx) => {
            const subTm = tierMeta(s.tier);
            return (
              <div key={s.id} data-testid={`row-subaffiliate-${s.id}`} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "10px 0", gap: 10, flexWrap: "wrap",
                borderBottom: idx === subs.length - 1 ? "none" : `1px solid ${C.seam}`,
              }}>
                <div>
                  <div style={{ color: C.t1, fontWeight: 600, fontFamily: "monospace", fontSize: 13 }}>{s.code}</div>
                  <div style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>{subTm.label} · {s.activeReferralCount} active</div>
                </div>
                <div style={{ color: C.volt, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 16 }}>{fmt(s.totalEarningsCents)}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Resources tab ─────────────────────────────────────────────────────────────
function ResourcesTab() {
  const items = [
    { q: "How does attribution work?", a: "When someone clicks your link, a 60-day first-party cookie is set. Any signup or paid conversion within that window is attributed to you — even if they bounce and come back later." },
    { q: "When do I get paid?", a: "Payouts run automatically on the 1st of each month for balances ≥ $25. You'll need a connected Stripe account and a tax form on file (W-9 or W-8BEN)." },
    { q: "What's a sub-ID?", a: "An optional campaign tag appended to your link (`?sid=spring2026`). It lets you measure which campaigns convert best — see the Campaigns tab." },
    { q: "How do I get to Platinum?", a: "Either subscribe to any paid VOLT plan (instant Platinum floor) or refer 50 active paying users — whichever happens first." },
    { q: "What if a referral cancels?", a: "Recurring commissions stop the next billing cycle. Refunded invoices generate a clawback line on your ledger." },
    { q: "Are sub-affiliate overrides limited?", a: "No cap on how many you can have, but the override is one level deep — you only earn on direct referrals' direct commissions." },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="tab-content-resources">
      <div style={card}>
        <Label>PROGRAM TERMS</Label>
        <div style={{ marginTop: 8, color: C.t3, fontSize: 13, lineHeight: 1.6 }}>
          <strong style={{ color: C.t1 }}>30–50% recurring</strong> on every referral. <strong style={{ color: C.t1 }}>5% override</strong> on sub-affiliates. <strong style={{ color: C.t1 }}>60-day cookie</strong>. <strong style={{ color: C.t1 }}>20% off 3 months</strong> auto-applied to your referrals at checkout. Net-30 commission lock; payouts on the 1st.
        </div>
      </div>
      <div style={card}>
        <Label>FAQ</Label>
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {items.map((it, i) => (
            <div key={i} data-testid={`faq-${i}`}>
              <div style={{ color: C.t1, fontWeight: 600, fontSize: 13 }}>{it.q}</div>
              <div style={{ color: C.t3, fontSize: 12, marginTop: 4, lineHeight: 1.5 }}>{it.a}</div>
              {i < items.length - 1 && <Rule my={10} />}
            </div>
          ))}
        </div>
      </div>
      <div style={cardSubtle}>
        <div style={{ color: C.t3, fontSize: 12, lineHeight: 1.5 }}>
          Need help, want a custom creative, or planning a big launch? Email{" "}
          <a href="mailto:partners@volt.fit" style={{ color: C.volt, textDecoration: "none" }}>partners@volt.fit</a>{" "}— we
          stock co-branded landing pages and bonus payouts for high-volume partners.
        </div>
      </div>
    </div>
  );
}

// ── Tax form (preserved from prior version) ───────────────────────────────────
function TaxFormSection({ tax }: { tax: TaxStatus | null }) {
  const { toast } = useToast();
  const [country, setCountry] = useState<string>(tax?.country || "US");
  const [formType, setFormType] = useState<TaxFormType>(tax?.formType || (country === "US" ? "w9" : "w8ben"));
  const [legalName, setLegalName] = useState<string>(tax?.legalName || "");
  const [address, setAddress] = useState<string>("");
  const [classification, setClassification] = useState<string>(tax?.classification || "individual");
  const [taxId, setTaxId] = useState<string>("");
  const [certified, setCertified] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(!tax?.cleared);

  // Keep formType in sync with country (US → W-9, otherwise W-8BEN).
  useEffect(() => { setFormType(country === "US" ? "w9" : "w8ben"); }, [country]);

  const submit = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/affiliate/tax", {
        formType, legalName, address, country, classification, taxId, certified,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/affiliate/me"] });
      setTaxId(""); setCertified(false); setOpen(false);
      toast({ title: "Tax info saved", description: "Payouts can now be processed." });
    },
    onError: (e: Error) => toast({ title: "Tax info rejected", description: e.message, variant: "destructive" }),
  });

  return (
    <div style={card} data-testid="section-tax-form">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Label>TAX INFO</Label>
        <span
          data-testid="text-tax-status"
          style={{
            fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase",
            color: tax?.cleared ? C.emerald : C.amber,
            fontFamily: "'Rajdhani',sans-serif", fontWeight: 700,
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
          <button data-testid="button-tax-edit" style={{ ...ghostBtn, marginLeft: 12 }} onClick={() => setOpen(true)}>Update</button>
        </div>
      ) : (
        <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ gridColumn: "1 / -1", color: C.t3, fontSize: 12, lineHeight: 1.5 }}>
            U.S. persons file a <strong style={{ color: C.t1 }}>W-9</strong>. Everyone else files a{" "}
            <strong style={{ color: C.t1 }}>W-8BEN</strong>. Your full TIN is encrypted at rest — only the last 4 digits are kept for reference.
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Country</span>
            <input data-testid="input-tax-country" style={fieldStyle} value={country} onChange={e => setCountry(e.target.value.toUpperCase().slice(0, 2))} maxLength={2} placeholder="US" />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, color: C.t4, textTransform: "uppercase", letterSpacing: "0.06em" }}>Form</span>
            <select data-testid="select-tax-form" style={fieldStyle} value={formType} onChange={e => setFormType(e.target.value === "w8ben" ? "w8ben" : "w9")}>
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
              data-testid="input-tax-tin" style={fieldStyle} value={taxId}
              onChange={e => setTaxId(e.target.value)}
              placeholder={formType === "w9" ? "9-digit number" : "Local tax identifier"}
              type="password" autoComplete="off"
            />
          </label>
          <label style={{ gridColumn: "1 / -1", display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: C.t2, lineHeight: 1.4, marginTop: 4 }}>
            <input data-testid="checkbox-tax-certify" type="checkbox" checked={certified} onChange={e => setCertified(e.target.checked)} style={{ marginTop: 2 }} />
            <span>
              Under penalties of perjury, I certify that the information above is true, correct, and complete, and that I am the person named on this form
              {formType === "w9"
                ? " (or am authorized to sign for that person), and the taxpayer ID shown is correct."
                : ", I am the beneficial owner of the income to which this form relates, and I am not a U.S. person."}
            </span>
          </label>
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, marginTop: 4 }}>
            <button
              data-testid="button-tax-submit" style={voltCta}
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
