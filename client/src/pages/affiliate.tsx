/**
 * client/src/pages/affiliate.tsx
 *
 * Page: Affiliate. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useQuery, useMutation } from "@tanstack/react-query";
import { useMemo, useState, useEffect, useCallback, useRef, type CSSProperties } from "react";
import { Link } from "wouter";
import QRCode from "qrcode";
import NotFound from "@/pages/not-found";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { C, Ic, Label, Num, ThinBar, Rule, tint } from "@/lib/volt";
import { AFFILIATE_TIERS } from "@shared/schema";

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
  referredCustomer?: string | null;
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
    epcCents: number;
    clicks30d: number;
    nextTier: { id: string; minReferrals: number; ratePct: number } | null;
  };
  subAffiliates: Affiliate[];
  subAffiliateStats?: { id: number; mrrGeneratedCents: number; overrideEarnedCents: number }[];
  recentCommissions: CommissionEvent[];
  payouts: AffiliatePayout[];
  payable?: { rows: CommissionEvent[]; totalCents: number };
  linkClicks?: { path: string; clicks: number }[];
  tax?: TaxStatus;
  isPaid?: boolean;
}
type ActivityEntry =
  | { type: "click"; ts: string; subId: string | null; landingPath: string | null; referer: string | null }
  | { type: "signup"; ts: string; subId: string | null; sourceCode: string }
  | { type: "first_paid"; ts: string; subId: string | null }
  | { type: "commission"; id: number; ts: string; kind: string; amountCents: number; status: string; note: string | null }
  | { type: "payout"; id: number; ts: string; amountCents: number; status: string };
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
function useQrSvg(text: string): string {
  const [svg, setSvg] = useState<string>("");
  useEffect(() => {
    let cancelled = false;
    QRCode.toString(text, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 1,
      color: { dark: "#0a0a0c", light: "#ffffff" },
    })
      .then(s => {
        if (cancelled) return;
        const trimmed = s.trim();
        // qrcode@1 always emits exactly `<?xml…?><svg…>…</svg>`. Anything
        // else means the library or its input was tampered with — drop it.
        if (trimmed.startsWith("<?xml") || trimmed.startsWith("<svg")) {
          setSvg(s);
        } else {
          setSvg("");
        }
      })
      .catch(() => { if (!cancelled) setSvg(""); });
    return () => { cancelled = true; };
  }, [text]);
  return svg;
}

// UTC to match runMonthlyPayouts() server-side scheduler.
function nextPayoutDate(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}
function countdownTo(target: Date, now: Date = new Date()): { days: number; hours: number; label: string } {
  const ms = Math.max(0, target.getTime() - now.getTime());
  const days = Math.floor(ms / (1000 * 60 * 60 * 24));
  const hours = Math.floor((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const label = days >= 1 ? `${days}d ${hours}h` : `${hours}h`;
  return { days, hours, label };
}
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}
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

// Local-storage key prefixes for the onboarding strip + checklist. Each
// key is suffixed with the affiliate id so two different accounts on a
// shared device don't bleed dismiss/copy state into each other. Step 1
// (copy link) is the only step we track client-side — steps 2 and 3 are
// derived from server state (a.payoutsEnabled, data.tax.cleared).
const LS_COPIED_LINK_PREFIX = "volt_aff_copied_link:";
const LS_UPSELL_DISMISSED_PREFIX = "volt_aff_upsell_dismissed:";
const LS_CHECKLIST_DISMISSED_PREFIX = "volt_aff_checklist_dismissed:";

export default function AffiliatePage() {
  const dashQuery = useQuery<DashboardData>({ queryKey: ["/api/affiliate/me"], retry: false });
  const [tab, setTab] = useState<TabId>("overview");
  // The affiliate id isn't known until the dashboard query resolves, so
  // these flags lazy-initialize to false and rehydrate from local storage
  // once we have a stable scoping key.
  const affiliateId = dashQuery.data?.affiliate?.id ?? null;
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const [upsellHidden, setUpsellHidden] = useState<boolean>(false);
  const [checklistDismissed, setChecklistDismissed] = useState<boolean>(false);
  useEffect(() => {
    if (!affiliateId) return;
    try {
      setLinkCopied(localStorage.getItem(`${LS_COPIED_LINK_PREFIX}${affiliateId}`) === "1");
      setUpsellHidden(localStorage.getItem(`${LS_UPSELL_DISMISSED_PREFIX}${affiliateId}`) === "1");
      setChecklistDismissed(localStorage.getItem(`${LS_CHECKLIST_DISMISSED_PREFIX}${affiliateId}`) === "1");
    } catch {}
  }, [affiliateId]);
  const markLinkCopied = useCallback(() => {
    setLinkCopied(true);
    if (!affiliateId) return;
    try { localStorage.setItem(`${LS_COPIED_LINK_PREFIX}${affiliateId}`, "1"); } catch {}
  }, [affiliateId]);
  const dismissUpsell = useCallback(() => {
    setUpsellHidden(true);
    if (!affiliateId) return;
    try { localStorage.setItem(`${LS_UPSELL_DISMISSED_PREFIX}${affiliateId}`, "1"); } catch {}
  }, [affiliateId]);
  const dismissChecklist = useCallback(() => {
    setChecklistDismissed(true);
    if (!affiliateId) return;
    try { localStorage.setItem(`${LS_CHECKLIST_DISMISSED_PREFIX}${affiliateId}`, "1"); } catch {}
  }, [affiliateId]);
  // When the user clicks a commission row in the Activity feed we both
  // switch tabs *and* hand the row id over so CommissionsTab can scroll
  // to and pre-select it. Cleared after consumption.
  const [focusCommissionId, setFocusCommissionId] = useState<number | null>(null);

  // Feature-flag off → 404 → canonical NotFound. All other errors get an
  // explicit failure surface (vs hanging on the loading splash).
  if (dashQuery.error && /404/.test((dashQuery.error as Error).message || "")) {
    return <NotFound />;
  }
  if (dashQuery.isError) {
    return (
      <div style={{ minHeight: "100vh", background: C.ink, color: C.t2, padding: 24, fontFamily: "'DM Sans',sans-serif" }} data-testid="state-error">
        <h1 style={{ fontFamily: "'Rajdhani',sans-serif", fontSize: 22, color: C.t1, margin: "0 0 6px" }}>Affiliate dashboard unavailable</h1>
        <div style={{ color: C.t3, fontSize: 13, marginBottom: 12 }}>
          {(dashQuery.error as Error)?.message || "Something went wrong loading your dashboard."}
        </div>
        <button data-testid="button-retry-dashboard" style={voltCta} onClick={() => dashQuery.refetch()}>
          Retry
        </button>
      </div>
    );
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
    // Auto-enrollment normally guarantees an affiliate row on first
    // /api/affiliate/me hit. If we still don't have one, the most likely
    // causes are (a) a race where the row was created on the server but
    // the cached response predates it, or (b) a transient DB hiccup
    // during ensureAffiliateAndApplyPaidFloor. Either way we render a
    // recoverable state — never a dead end — with an explicit retry
    // that triggers the enrollment path again.
    return (
      <div style={{
        minHeight: "100vh", background: C.ink, color: C.t2, padding: 24,
        fontFamily: "'DM Sans',sans-serif", display: "flex",
        flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16,
      }} data-testid="state-enrollment-retry">
        <div style={{ ...card, maxWidth: 420, textAlign: "center" }}>
          <div style={{ color: C.volt, fontFamily: "'Rajdhani',sans-serif", fontWeight: 700, fontSize: 28, letterSpacing: 2 }}>FINISHING ENROLLMENT</div>
          <div style={{ marginTop: 12, color: C.t3, fontSize: 13, lineHeight: 1.5 }}>
            We're setting up your affiliate account. This usually takes a second — tap below if it's still stuck.
          </div>
          <button
            type="button"
            onClick={() => dashQuery.refetch()}
            data-testid="button-retry-enrollment"
            disabled={dashQuery.isFetching}
            style={{
              marginTop: 16, padding: "10px 20px", background: C.volt, color: C.ink,
              border: "none", borderRadius: 8, fontSize: 14, fontWeight: 700,
              fontFamily: "'Rajdhani',sans-serif", letterSpacing: 1,
              cursor: dashQuery.isFetching ? "wait" : "pointer", opacity: dashQuery.isFetching ? 0.6 : 1,
            }}
          >{dashQuery.isFetching ? "RETRYING…" : "RETRY ENROLLMENT"}</button>
          <div style={{ marginTop: 12, color: C.t4, fontSize: 11 }}>
            Still stuck? Email <a href="mailto:partners@volt.fit" style={{ color: C.volt, textDecoration: "none" }}>partners@volt.fit</a> and we'll spin it up by hand.
          </div>
        </div>
      </div>
    );
  }
  const a = data.affiliate;
  const tm = tierMeta(a.tier);
  // The share URL is always available now — non-subscribers spread the same
  // link as subscribers, just at the lower default tier (paying users get
  // bumped to Platinum 50% by the server's paid-floor logic).
  const shareUrl = data.shareUrl
    ? (data.shareUrl.startsWith("http") ? data.shareUrl : `${window.location.origin}${data.shareUrl}`)
    : `${window.location.origin}/r/${a.code}`;
  const isPaid = data.isPaid === true;
  const taxCleared = data.tax?.cleared === true;
  // If a returning user has already cleared payouts + tax (the only steps
  // that gate getting paid), treat the link-copy step as complete too — we
  // don't want them stranded at "2/3" forever just because the localStorage
  // flag predates this release.
  const linkStepDone = linkCopied || (a.payoutsEnabled && taxCleared);
  const showChecklist = !checklistDismissed && (!linkStepDone || !a.payoutsEnabled || !taxCleared);
  const showUpsell = !isPaid && !upsellHidden;

  return (
    <div style={{ minHeight: "100vh", background: C.ink, color: C.t1, paddingBottom: 96 }} data-testid="page-affiliate">
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "20px 16px 0" }}>
        {showUpsell && <UpsellStrip onDismiss={dismissUpsell} />}
        <Header a={a} tm={tm} isPaid={isPaid} />
        <ShareCard shareUrl={shareUrl} code={a.code} tm={tm} a={a} onCopied={markLinkCopied} />
        {showChecklist && (
          <GetSetUpChecklist
            linkCopied={linkCopied}
            payoutsConnected={a.payoutsEnabled}
            taxCleared={taxCleared}
            onGoToPayouts={() => setTab("payouts")}
            onDismiss={dismissChecklist}
          />
        )}
        <TabNav active={tab} onChange={setTab} />
        <div style={{ marginTop: 12 }}>
          {tab === "overview"    && <OverviewTab data={data} a={a} tm={tm} isPaid={isPaid} />}
          {tab === "links"       && <LinksTab shareUrl={shareUrl} code={a.code} linkClicks={data.linkClicks} />}
          {tab === "creatives"   && <CreativesTab shareUrl={shareUrl} />}
          {tab === "activity"    && <ActivityTab onCommissionClick={(id) => { setFocusCommissionId(id); setTab("commissions"); }} />}
          {tab === "commissions" && <CommissionsTab focusId={focusCommissionId} onConsumeFocus={() => setFocusCommissionId(null)} />}
          {tab === "payouts"     && <PayoutsTab data={data} a={a} />}
          {tab === "subs"        && <SubAffiliatesTab subs={data.subAffiliates} stats={data.subAffiliateStats || []} shareUrl={data.shareUrl} />}
          {tab === "resources"   && <ResourcesTab />}
        </div>
      </div>
    </div>
  );
}

// ── Subscribe upsell strip (non-blocking, dismissible) ────────────────────────
// Shown to non-subscribers above the dashboard header. Pitches the Platinum
// 50% rate they unlock by subscribing — but the dashboard underneath is
// fully usable either way.
function UpsellStrip({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      data-testid="strip-upsell-platinum"
      style={{
        marginBottom: 12,
        padding: "10px 12px",
        background: tint(C.volt, 8),
        border: `1px solid ${tint(C.volt, 22)}`,
        borderRadius: 10,
        display: "flex",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div
        style={{
          width: 26, height: 26, borderRadius: 6, background: C.volt,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        }}
      >
        <Ic n="bolt" sz={13} col="#000" />
      </div>
      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: C.t2, lineHeight: 1.45 }}>
        <strong style={{ color: C.t1 }}>Subscribe to lock in Platinum 50%</strong> on every recurring referral.
        Your link still works at your current tier until you upgrade.
      </div>
      <Link href="/pricing" data-testid="link-upsell-pricing">
        <span
          style={{
            ...voltCta,
            display: "inline-flex", alignItems: "center", padding: "8px 14px",
            fontSize: 11, textDecoration: "none",
          }}
        >
          See plans
        </span>
      </Link>
      <button
        data-testid="button-upsell-dismiss"
        onClick={onDismiss}
        title="Dismiss"
        style={{
          background: "none", border: "none", color: C.t4, cursor: "pointer",
          padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
        }}
      >
        <Ic n="close" sz={12} col={C.t4} />
      </button>
    </div>
  );
}

// ── "Get set up" onboarding checklist ─────────────────────────────────────────
// Three concrete steps that gate getting paid: copy your link, connect
// Stripe, file your tax form. Each row is auto-checked from data already on
// /api/affiliate/me. The card auto-collapses once all three are done; the
// user can also dismiss it explicitly.
function GetSetUpChecklist({
  linkCopied,
  payoutsConnected,
  taxCleared,
  onGoToPayouts,
  onDismiss,
}: {
  linkCopied: boolean;
  payoutsConnected: boolean;
  taxCleared: boolean;
  onGoToPayouts: () => void;
  onDismiss: () => void;
}) {
  const steps = [
    {
      key: "copy",
      done: linkCopied,
      title: "Copy your referral link",
      hint: linkCopied ? "Done — keep sharing it." : "Tap Copy on the share card above to grab your link.",
      action: null as null | { label: string; onClick: () => void },
    },
    {
      key: "stripe",
      done: payoutsConnected,
      title: "Connect Stripe for payouts",
      hint: payoutsConnected
        ? "Payouts ready — earnings transfer on the 1st of every month."
        : "Set up where your monthly commission lands. Takes about 2 minutes.",
      action: payoutsConnected ? null : { label: "Set up payouts", onClick: onGoToPayouts },
    },
    {
      key: "tax",
      done: taxCleared,
      title: "Submit your tax form",
      hint: taxCleared
        ? "On file — payouts will release on schedule."
        : "U.S. residents file a W-9; everyone else files a W-8BEN. Required before your first payout.",
      action: taxCleared ? null : { label: "Open tax form", onClick: onGoToPayouts },
    },
  ];
  const completed = steps.filter(s => s.done).length;
  return (
    <div style={{ ...card, marginBottom: 14 }} data-testid="card-get-set-up">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 10 }}>
        <Label>GET SET UP</Label>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span data-testid="text-checklist-progress" style={{ color: C.t3, fontSize: 11 }}>
            {completed} / {steps.length} complete
          </span>
          <button
            data-testid="button-checklist-dismiss"
            onClick={onDismiss}
            title="Hide checklist"
            style={{
              background: "none", border: "none", color: C.t4, cursor: "pointer",
              padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
            }}
          >
            <Ic n="close" sz={12} col={C.t4} />
          </button>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.map(s => (
          <div
            key={s.key}
            data-testid={`row-checklist-${s.key}`}
            style={{
              display: "flex", alignItems: "flex-start", gap: 10,
              padding: "10px 12px", background: C.ink3, borderRadius: 8,
              border: `1px solid ${s.done ? tint(C.emerald, 18) : C.seam}`,
            }}
          >
            <div
              style={{
                width: 22, height: 22, borderRadius: "50%",
                background: s.done ? tint(C.emerald, 18) : C.ink2,
                border: `1px solid ${s.done ? C.emerald : C.seamB}`,
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                marginTop: 1,
              }}
            >
              {s.done ? <Ic n="check" sz={12} col={C.emerald} /> : null}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  color: s.done ? C.t3 : C.t1,
                  fontSize: 13, fontWeight: 600,
                  textDecoration: s.done ? "line-through" : "none",
                }}
              >
                {s.title}
              </div>
              <div style={{ color: C.t3, fontSize: 12, marginTop: 2, lineHeight: 1.45 }}>
                {s.hint}
              </div>
            </div>
            {s.action && (
              <button
                data-testid={`button-checklist-${s.key}-action`}
                onClick={s.action.onClick}
                style={{
                  ...ghostBtn, padding: "7px 10px", fontSize: 12, flexShrink: 0,
                }}
              >
                {s.action.label}
              </button>
            )}
          </div>
        ))}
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
        <span>Aithos.Fit Partner Network</span>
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
function ShareCard({ shareUrl, code, tm, a, onCopied }: { shareUrl: string; code: string; tm: ReturnType<typeof tierMeta>; a: Affiliate; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const qrSvg = useQrSvg(shareUrl);
  const tierTip =
    `${tm.label} pays ${tm.rate}% recurring on every paid month a referred member stays subscribed. ` +
    `Tier upgrades automatically as your active referral count climbs (Bronze 30 → Silver 35 → Gold 40 → Platinum 50). ` +
    `Paying members are pinned at Platinum.`;
  const coachTip =
    `Coach Override: when one of your sub-affiliates earns a commission, you receive a separate override commission on top — ` +
    `it never reduces their cut. Look for "override" rows in the Commissions tab.`;
  return (
    <div style={{ ...card, marginBottom: 14, position: "relative", overflow: "hidden" }} data-testid="card-share">
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(120% 100% at 0% 0%, ${tint(C.volt, 8)}, transparent 60%)`, pointerEvents: "none" }} />
      <div style={{ position: "relative" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <Label>YOUR REFERRAL LINK</Label>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <span
              title={tierTip}
              data-testid="text-affiliate-tier"
              style={{
                fontSize: 10, letterSpacing: "0.12em", fontWeight: 700, padding: "3px 8px",
                background: tint(tm.color, 14), color: tm.color, borderRadius: 4,
                fontFamily: "'Rajdhani',sans-serif", cursor: "help",
              }}
            >
              {tm.label} · {tm.rate}%
            </span>
            {a.isCoach && (
              <span
                title={coachTip}
                data-testid="badge-coach-override"
                style={{
                  fontSize: 10, letterSpacing: "0.12em", fontWeight: 700, padding: "3px 8px",
                  background: tint(C.sapphire, 14), color: C.sapphire, borderRadius: 4,
                  fontFamily: "'Rajdhani',sans-serif", cursor: "help",
                }}
              >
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
              onCopied?.();
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            data-testid="button-toggle-qr"
            style={ghostBtn}
            onClick={() => setShowQr(s => !s)}
            aria-expanded={showQr}
          >
            {showQr ? "Hide QR" : "QR"}
          </button>
        </div>
        {showQr && (
          <div
            data-testid="block-qr-share"
            style={{
              marginTop: 12, padding: 12, background: C.ink3, borderRadius: 8,
              display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap",
            }}
          >
            <div
              style={{ width: 132, height: 132, background: "#fff", padding: 6, borderRadius: 6, flexShrink: 0 }}
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <div style={{ minWidth: 0, flex: 1, color: C.t3, fontSize: 12, lineHeight: 1.5 }}>
              Print this on flyers, gym posters, or in-person handouts. Scanning sets the
              60-day attribution cookie just like clicking a link — credit follows the lead
              wherever they sign up next.
            </div>
          </div>
        )}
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

  // Roll up the 30-day window for the funnel strip. Clicks/signups/paid come
  // from the same daily series the chart uses so the numbers always agree.
  const funnel = useMemo(() => {
    let clicks = 0, signups = 0, paid = 0;
    for (const r of rows) {
      clicks += Number(r.clicks) || 0;
      signups += Number(r.signups) || 0;
      paid += Number(r.paidSignups) || 0;
    }
    // Fall back to lifetime metrics if the 30-day series is empty so users with
    // older traffic still see useful conversion numbers in the strip.
    if (clicks === 0 && signups === 0 && paid === 0) {
      clicks = data.metrics.clicks30d ?? 0;
      signups = data.metrics.activeReferrals ?? 0;
      paid = data.metrics.activeReferrals ?? 0;
    }
    return { clicks, signups, paid };
  }, [rows, data.metrics.clicks30d, data.metrics.activeReferrals]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {!isPaid && <PaidUpgradeNudge />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10 }}>
        <Stat label="ACTIVE" value={String(data.metrics.activeReferrals)} testId="metric-active" />
        <Stat label="LIFETIME" value={String(data.metrics.lifetimeReferrals)} testId="metric-lifetime" />
        <Stat label="CLICKS (30d)" value={String(data.metrics.clicks30d ?? 0)} testId="metric-clicks" />
        <Stat label="EPC (30d)" value={fmt(data.metrics.epcCents ?? 0)} testId="metric-epc" sub="$/click" />
        <Stat label="MRR (30d)" value={fmt(data.metrics.mrrGeneratedCents)} testId="metric-mrr" />
        <Stat label="PENDING" value={fmt(data.metrics.pendingCents)} testId="metric-pending" />
        <Stat label="PAID OUT" value={fmt(data.metrics.paidCents)} testId="metric-paid" highlight />
      </div>

      <FunnelStrip clicks={funnel.clicks} signups={funnel.signups} paid={funnel.paid} />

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

// Conversion-funnel strip: click → signup → paid with conversion percentages
// and a plain-language explainer when the drop-off is steep, so the affiliate
// can immediately see *which step* their traffic is falling out of and what to
// try next, instead of having to compute it from raw counters above.
function FunnelStrip({ clicks, signups, paid }: { clicks: number; signups: number; paid: number }) {
  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
  const clickToSignup = pct(signups, clicks);
  const signupToPaid = pct(paid, signups);
  const overall = pct(paid, clicks);

  // Heuristic explainer: surface the weakest link so the affiliate knows
  // where to focus. Only emit when there's enough volume to be meaningful
  // (≥10 clicks) so we don't shame a quiet first day.
  let explainer: { text: string; tone: "ok" | "warn" } | null = null;
  if (clicks >= 10) {
    if (signups === 0) {
      explainer = { text: "Plenty of clicks but no signups — check that your link lands on the right page (use the deep-link builder) and that the offer is clear.", tone: "warn" };
    } else if (clickToSignup < 5) {
      explainer = { text: `Only ${clickToSignup}% of clickers sign up. Try a stronger CTA in your post or point to a more relevant page (Pricing converts best).`, tone: "warn" };
    } else if (signups > 0 && paid === 0) {
      explainer = { text: "You're getting signups but they're not upgrading. Free users count as Bronze referrals — paid upgrades unlock recurring commissions.", tone: "warn" };
    } else if (signupToPaid < 10) {
      explainer = { text: `${signupToPaid}% of signups upgrade. The 7-day free trial helps — emphasize what they unlock (programs, AI coaching) in your message.`, tone: "warn" };
    } else {
      explainer = { text: `Healthy funnel: ${overall}% of clicks become paid customers. Keep doing what's working.`, tone: "ok" };
    }
  }

  const Step = ({ label, value, color, sub }: { label: string; value: number; color: string; sub?: string }) => (
    <div style={{ flex: 1, minWidth: 88, textAlign: "center" }}>
      <div style={{ color: C.t4, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600 }}>{label}</div>
      <div style={{ marginTop: 4 }}>
        <Num size={22} color={color}>{String(value)}</Num>
      </div>
      {sub && <div style={{ marginTop: 2, fontSize: 10, color: C.t4 }}>{sub}</div>}
    </div>
  );
  const Arrow = ({ pctLabel }: { pctLabel: string }) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 4px", flexShrink: 0 }}>
      <div style={{ color: C.t4, fontSize: 9, letterSpacing: "0.1em", fontFamily: "'Rajdhani',sans-serif" }}>{pctLabel}</div>
      <div style={{ color: C.seam, fontSize: 16, lineHeight: 1 }}>→</div>
    </div>
  );

  return (
    <div style={card} data-testid="card-funnel">
      <Label>30-DAY FUNNEL</Label>
      <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 4 }}>
        <Step label="Clicks" value={clicks} color={C.volt} />
        <Arrow pctLabel={`${clickToSignup}%`} />
        <Step label="Signups" value={signups} color={C.sapphire} sub={signups > 0 ? `${clickToSignup}% of clicks` : undefined} />
        <Arrow pctLabel={`${signupToPaid}%`} />
        <Step label="Paid" value={paid} color={C.emerald} sub={paid > 0 ? `${signupToPaid}% of signups` : undefined} />
      </div>
      {explainer && (
        <div
          data-testid="text-funnel-explainer"
          style={{
            marginTop: 12,
            padding: "8px 10px",
            borderRadius: 6,
            background: explainer.tone === "warn" ? tint(C.amber, 6) : tint(C.emerald, 6),
            border: `1px solid ${explainer.tone === "warn" ? tint(C.amber, 30) : tint(C.emerald, 30)}`,
            color: C.t2,
            fontSize: 12,
            lineHeight: 1.5,
          }}
        >
          {explainer.text}
        </div>
      )}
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
        Subscribe to any paid Aithos.Fit plan and your tier instantly jumps to <strong style={{ color: C.volt }}>Platinum (50% recurring)</strong> — no application, no minimum referrals. Free members earn 30% recurring at Bronze.
      </div>
      <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
        <a href="/pricing" data-testid="link-pricing" style={{ ...voltCta, textDecoration: "none", display: "inline-block" }}>See pricing</a>
        <a href="/coach/billing" data-testid="link-coach-billing" style={{ ...ghostBtn, textDecoration: "none", display: "inline-block" }}>Coach plans</a>
      </div>
    </div>
  );
}

function Stat({ label, value, testId, highlight, sub }: { label: string; value: string; testId: string; highlight?: boolean; sub?: string }) {
  return (
    <div style={card} data-testid={testId}>
      <div style={{ color: C.t4, fontSize: 10, letterSpacing: "0.14em", textTransform: "uppercase", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ marginTop: 6 }}>
        <Num size={26} color={highlight ? C.volt : C.t1}>{value}</Num>
      </div>
      {sub && <div style={{ marginTop: 2, fontSize: 10, color: C.t4 }}>{sub}</div>}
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
// Threshold and rate values come from the backend authority in
// `shared/schema.ts` so the ladder, attribution copy, and recompute logic
// can never drift. We project the shared shape into the local rendering
// shape (`label`, `rate`, `min`) once here.
const TIERS = AFFILIATE_TIERS.map(t => ({
  id: t.id,
  label: t.name,
  rate: t.ratePct,
  min: t.minReferrals,
}));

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
                  {t.id === "platinum" && " · or any paid Aithos.Fit subscription"}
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
// Canonical 5 destinations from the spec — base "/" plus 4 high-intent
// landing surfaces. Trimmed from earlier drafts that included /coach and
// /about which weren't in the approved set.
const DEEP_LINK_PATHS = [
  { value: "/", label: "Home" },
  { value: "/pricing", label: "Pricing" },
  { value: "/programs", label: "Training programs" },
  { value: "/coaches", label: "Coach directory" },
  { value: "/affiliate-program", label: "Affiliate program page" },
];
function LinksTab({ shareUrl, code, linkClicks }: { shareUrl: string; code: string; linkClicks?: { path: string; clicks: number }[] }) {
  const [path, setPath] = useState("/");
  const [sid, setSid] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const sidValid = sid === "" || /^[A-Za-z0-9_-]{1,40}$/.test(sid);
  const base = shareUrl.replace(/\/$/, "");
  const buildLink = (p: string, s?: string) => {
    const url = new URL(base);
    if (s) url.searchParams.set("sid", s);
    if (p && p !== "/") url.searchParams.set("to", p);
    return url.toString();
  };
  const link = useMemo(() => buildLink(path, sid && sidValid ? sid : undefined), [base, path, sid, sidValid]);

  const clickByPath = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of (linkClicks ?? [])) m.set(r.path || "/", (m.get(r.path || "/") ?? 0) + r.clicks);
    return m;
  }, [linkClicks]);

  const campaigns = useQuery<{ rows: CampaignRow[] }>({ queryKey: ["/api/affiliate/campaigns"], retry: false });
  const rows = campaigns.data?.rows || [];

  const copyOne = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied(c => (c === key ? null : c)), 1500);
  };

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
              onClick={() => copyOne("builder", link)}
            >
              {copied === "builder" ? "Copied" : "Copy"}
            </button>
          </div>
          <div style={{ gridColumn: "1 / -1", color: C.t4, fontSize: 11, lineHeight: 1.4 }}>
            Sub-IDs are alphanumeric (plus <code style={{ background: C.ink3, padding: "1px 4px", borderRadius: 3 }}>-</code> /
            {" "}<code style={{ background: C.ink3, padding: "1px 4px", borderRadius: 3 }}>_</code>) up to 40 chars. Use them
            to tag campaigns ("spring2026", "ig-bio", "newsletter") and watch them roll up below.
          </div>
        </div>
      </div>

      <div style={card} data-testid="card-deeplink-list">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <Label>YOUR LINKS</Label>
          <span style={{ color: C.t4, fontSize: 11 }}>Clicks · trailing 30d</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {DEEP_LINK_PATHS.map(p => {
            const pretty = buildLink(p.value);
            const clicks = clickByPath.get(p.value) ?? 0;
            const key = `path:${p.value}`;
            return (
              <div
                key={p.value}
                data-testid={`row-deeplink-${p.value.replace(/[^a-z0-9]+/gi, "-") || "home"}`}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 8, background: C.ink3, border: `1px solid ${C.seam}` }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ color: C.t1, fontSize: 12, fontWeight: 600, fontFamily: "'Rajdhani',sans-serif", letterSpacing: "0.04em" }}>{p.label}</div>
                  <div style={{ color: C.t4, fontSize: 11, fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pretty}</div>
                </div>
                <div style={{ textAlign: "right", minWidth: 56 }}>
                  <div style={{ color: clicks > 0 ? C.volt : C.t3, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 16 }}>{clicks}</div>
                  <div style={{ color: C.t4, fontSize: 9, letterSpacing: "0.08em", textTransform: "uppercase" }}>clicks</div>
                </div>
                <button
                  data-testid={`button-copy-${p.value.replace(/[^a-z0-9]+/gi, "-") || "home"}`}
                  style={{ ...ghostBtn, padding: "6px 10px", fontSize: 11 }}
                  onClick={() => copyOne(key, pretty)}
                >
                  {copied === key ? "Copied" : "Copy"}
                </button>
              </div>
            );
          })}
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
function activityKey(e: ActivityEntry): string {
  if (e.type === "click") return `click|${e.ts}|${e.subId ?? ""}|${e.landingPath ?? ""}|${e.referer ?? ""}`;
  if (e.type === "signup") return `signup|${e.ts}|${e.sourceCode}|${e.subId ?? ""}`;
  if (e.type === "first_paid") return `first_paid|${e.ts}|${e.subId ?? ""}`;
  // commission / payout / clawback share an id-bearing payload
  const anyE = e as unknown as { id?: number | string };
  return `${e.type}|${e.ts}|${anyE.id ?? ""}`;
}
function ActivityTab({ onCommissionClick }: { onCommissionClick?: (id: number) => void }) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const cursorRef = useRef<string | null>(null);
  const inFlightRef = useRef<AbortController | null>(null);
  const [lastTickAt, setLastTickAt] = useState<number | null>(null);
  const [isFetching, setIsFetching] = useState(false);

  const { toast } = useToast();
  const loadIncremental = useCallback(async () => {
    if (inFlightRef.current) return; // skip overlap
    const ac = new AbortController();
    inFlightRef.current = ac;
    setIsFetching(true);
    try {
      const qs = new URLSearchParams();
      const cur = cursorRef.current;
      if (cur) qs.set("since", cur);
      const res = await fetch(`/api/affiliate/activity?${qs.toString()}`, { credentials: "include", signal: ac.signal });
      if (!res.ok) throw new Error(`${res.status}`);
      const json = await res.json() as { entries: ActivityEntry[]; cursor?: string | null; more?: boolean };
      const incoming = json.entries || [];
      if (cur === null) {
        setEntries(incoming);
      } else if (incoming.length > 0) {
        setEntries(prev => {
          const seen = new Set(prev.map(activityKey));
          const fresh = incoming.filter(e => !seen.has(activityKey(e)));
          // Real-time toast: surface fresh commissions that arrived during
          // polling so the affiliate gets the satisfaction hit even when
          // they're staring at a different tab. Only fires on incremental
          // updates (cur !== null), so the initial page load doesn't spam
          // a toast for every historical commission.
          for (const e of fresh) {
            if (e.type === "commission" && e.status !== "clawed_back") {
              toast({
                title: `New commission · ${fmt(e.amountCents)}`,
                description: `${kindLabel(e.kind)}${e.note ? ` — ${e.note}` : ""}`,
              });
            }
          }
          return [...fresh, ...prev].slice(0, 200);
        });
      }
      const nextCursor = json.cursor ?? (incoming.length > 0 ? incoming[0].ts : cur);
      cursorRef.current = nextCursor ?? null;
      setLastTickAt(Date.now());
      // If server says there's more (capped result), drain immediately.
      if (json.more) setTimeout(() => { loadIncrementalRef.current?.(); }, 50);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
    } finally {
      if (inFlightRef.current === ac) inFlightRef.current = null;
      setIsFetching(false);
    }
  }, [toast]);
  const loadIncrementalRef = useRef(loadIncremental);
  useEffect(() => { loadIncrementalRef.current = loadIncremental; }, [loadIncremental]);

  useEffect(() => {
    loadIncremental();
    const id = setInterval(() => { loadIncremental(); }, 30_000);
    return () => {
      clearInterval(id);
      inFlightRef.current?.abort();
      inFlightRef.current = null;
    };
  }, [loadIncremental]);

  const updatedLabel = lastTickAt ? `Updated ${timeAgo(new Date(lastTickAt).toISOString())}` : "";
  const isLoading = lastTickAt === null && isFetching;
  if (isLoading) return <div style={{ color: C.t3, padding: 16 }}>Loading activity…</div>;
  if (entries.length === 0) {
    return (
      <div style={{ ...card, color: C.t3, fontSize: 13 }} data-testid="state-no-activity">
        No activity yet. Once you share your link the live feed of clicks, signups, and commissions will appear here.
      </div>
    );
  }
  return (
    <div style={card} data-testid="tab-content-activity">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Label>RECENT ACTIVITY</Label>
        <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.t4, fontSize: 11 }}>
          <span
            data-testid="indicator-activity-live"
            style={{ width: 6, height: 6, borderRadius: 999, background: isFetching ? C.amber : C.emerald }}
          />
          <span data-testid="text-activity-updated">{isFetching ? "Refreshing…" : updatedLabel}</span>
        </div>
      </div>
      <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
        {entries.map((e, i) => (
          <ActivityRow
            key={`${e.type}-${e.ts}-${i}`}
            e={e}
            last={i === entries.length - 1}
            onCommissionClick={onCommissionClick}
          />
        ))}
      </div>
    </div>
  );
}

function ActivityRow({ e, last, onCommissionClick }: { e: ActivityEntry; last: boolean; onCommissionClick?: (id: number) => void }) {
  const meta = activityMeta(e);
  // Commission rows are interactive: clicking opens the Commissions tab where
  // the user can see the full payable date / rate / status detail panel.
  const isClickable = e.type === "commission" && !!onCommissionClick;
  const handleClick = isClickable ? () => onCommissionClick!((e as { id: number }).id) : undefined;
  const handleKey = isClickable ? (ev: React.KeyboardEvent) => {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); handleClick?.(); }
  } : undefined;
  return (
    <div
      data-testid={`row-activity-${e.type}-${e.ts}`}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onClick={handleClick}
      onKeyDown={handleKey}
      title={isClickable ? "Open in Commissions" : undefined}
      style={{
        display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 0",
        borderBottom: last ? "none" : `1px solid ${C.seam}`,
        cursor: isClickable ? "pointer" : "default",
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
function CommissionsTab({
  focusId,
  onConsumeFocus,
}: {
  focusId?: number | null;
  onConsumeFocus?: () => void;
} = {}) {
  const [status, setStatus] = useState<string>("");
  const [kind, setKind] = useState<string>("");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  const [selected, setSelected] = useState<CommissionEvent | null>(null);
  // When the user lands here from an Activity-feed click we want the
  // matching ledger row to be pre-selected (side panel open) AND
  // scrolled into view. We can only do that once the rows have loaded,
  // so we keep the focus id in a ref-style effect that fires on data
  // arrival, then call onConsumeFocus to clear the parent state so a
  // subsequent unrelated tab visit doesn't re-trigger.
  const [highlightFlash, setHighlightFlash] = useState<number | null>(null);
  const q = useQuery<{ rows: CommissionEvent[]; total: number }>({
    queryKey: ["/api/affiliate/commissions", { status, kind, from, to }],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (status) qs.set("status", status);
      if (kind) qs.set("kind", kind);
      if (from) qs.set("from", new Date(from).toISOString());
      if (to) qs.set("to", new Date(to + "T23:59:59").toISOString());
      qs.set("limit", "100");
      const res = await fetch(`/api/affiliate/commissions?${qs.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
    retry: false,
  });
  const rows = q.data?.rows || [];
  const total = q.data?.total || 0;

  // Auto-focus a specific row when arriving from the Activity feed.
  useEffect(() => {
    if (!focusId || rows.length === 0) return;
    const hit = rows.find(r => r.id === focusId);
    if (!hit) return;
    setSelected(hit);
    setHighlightFlash(focusId);
    // Defer scrollIntoView one frame so the row exists in the DOM.
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-testid="row-commission-${focusId}"]`);
      if (el && "scrollIntoView" in el) (el as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
    });
    onConsumeFocus?.();
    const t = window.setTimeout(() => setHighlightFlash(null), 1800);
    return () => window.clearTimeout(t);
  }, [focusId, rows, onConsumeFocus]);

  const csvUrl = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("format", "csv");
    if (status) qs.set("status", status);
    if (kind) qs.set("kind", kind);
    if (from) qs.set("from", new Date(from).toISOString());
    if (to) qs.set("to", new Date(to + "T23:59:59").toISOString());
    qs.set("limit", "500");
    return `/api/affiliate/commissions?${qs.toString()}`;
  }, [status, kind, from, to]);

  return (
    <div style={card} data-testid="tab-content-commissions">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
        <Label>COMMISSIONS</Label>
        <a data-testid="link-csv-export" href={csvUrl} style={{ ...ghostBtn, textDecoration: "none", display: "inline-block" }}>
          Export CSV
        </a>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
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
        <span style={{ color: C.t4, fontSize: 11 }}>From</span>
        <input data-testid="input-commission-from" type="date" style={{ ...fieldStyle, width: "auto", minWidth: 130 }} value={from} onChange={e => setFrom(e.target.value)} />
        <span style={{ color: C.t4, fontSize: 11 }}>To</span>
        <input data-testid="input-commission-to" type="date" style={{ ...fieldStyle, width: "auto", minWidth: 130 }} value={to} onChange={e => setTo(e.target.value)} />
        {(from || to || status || kind) && (
          <button data-testid="button-clear-filters" style={ghostBtn} onClick={() => { setStatus(""); setKind(""); setFrom(""); setTo(""); }}>
            Clear
          </button>
        )}
        <span style={{ color: C.t4, fontSize: 12, marginLeft: "auto" }}>{rows.length} of {total} shown</span>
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
                <th style={{ padding: "8px 4px" }}>Customer</th>
                <th style={{ padding: "8px 4px", textAlign: "right" }}>Basis</th>
                <th style={{ padding: "8px 4px", textAlign: "right" }}>Rate</th>
                <th style={{ padding: "8px 4px", textAlign: "right" }}>Amount</th>
                <th style={{ padding: "8px 4px" }}>Status</th>
                <th style={{ padding: "8px 4px" }}>Payable</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(ev => {
                const payableDate = new Date(ev.payableAt);
                const payableLabel = ev.status === "paid"
                  ? "Paid out"
                  : ev.status === "clawed_back"
                    ? "Voided"
                    : payableDate.getTime() <= Date.now()
                      ? "Ready"
                      : fmtDate(ev.payableAt);
                return (
                  <tr
                    key={ev.id}
                    data-testid={`row-commission-${ev.id}`}
                    style={{
                      borderTop: `1px solid ${C.seam}`,
                      cursor: "pointer",
                      // Brief volt-tinted flash when arriving via Activity click
                      // so the user can see exactly which row matched.
                      background: highlightFlash === ev.id ? tint(C.volt, 12) : "transparent",
                      transition: "background 600ms ease",
                    }}
                    onClick={() => setSelected(ev)}
                  >
                    <td style={{ padding: "9px 4px", color: C.t3 }}>{new Date(ev.createdAt).toLocaleDateString()}</td>
                    <td style={{ padding: "9px 4px", color: C.t1 }}>{kindLabel(ev.kind)}{ev.monthIndex ? ` · m${ev.monthIndex}` : ""}</td>
                    <td style={{ padding: "9px 4px", color: C.t3, fontFamily: "monospace", fontSize: 11 }} data-testid={`text-customer-${ev.id}`}>{ev.referredCustomer ?? "—"}</td>
                    <td style={{ padding: "9px 4px", textAlign: "right", color: C.t3 }}>{ev.basisCents > 0 ? fmt(ev.basisCents) : "—"}</td>
                    <td style={{ padding: "9px 4px", textAlign: "right", color: C.t3 }}>{ev.ratePct > 0 ? `${ev.ratePct}%` : "—"}</td>
                    <td style={{ padding: "9px 4px", textAlign: "right", color: C.t1, fontWeight: 600 }}>{fmt(ev.amountCents)}</td>
                    <td style={{ padding: "9px 4px", color: statusColor(ev.status), textTransform: "uppercase", fontSize: 10, letterSpacing: "0.08em" }}>{ev.status}</td>
                    <td style={{ padding: "9px 4px", color: C.t3, whiteSpace: "nowrap" }}>{payableLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selected && <CommissionDetailPanel ev={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

// Slide-in commission detail panel. role=dialog + Escape + body-scroll lock.
function CommissionDetailPanel({ ev, onClose }: { ev: CommissionEvent; onClose: () => void }) {
  const payableDate = new Date(ev.payableAt);
  const payableMs = payableDate.getTime() - Date.now();
  const isPayable = payableMs <= 0;
  // Status-first: trust the server's authoritative `paid`/`clawed_back`
  // before falling back to the local clock comparison so we don't flicker
  // "Ready" for a row the backend already paid out a few seconds ago.
  const payableLabel = ev.status === "paid"
    ? `Paid out · ${fmtDate(ev.payableAt)}`
    : ev.status === "clawed_back"
      ? `Voided — refund or chargeback inside the 30-day window cancelled this commission.`
      : isPayable
        ? `Cleared — included in the next monthly payout run.`
        : `Pays out on or after ${fmtDate(ev.payableAt)} (${countdownTo(payableDate).label} from now).`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <>
      <div
        data-testid="overlay-commission-detail"
        onClick={onClose}
        style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 49 }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="commission-detail-heading"
        data-testid="panel-commission-detail"
        style={{
          position: "fixed", top: 0, right: 0, height: "100vh", width: "min(420px, 100vw)",
          background: C.ink2, borderLeft: `1px solid ${C.seam}`, zIndex: 50,
          padding: 20, overflowY: "auto", boxShadow: "-12px 0 32px rgba(0,0,0,0.4)",
          fontFamily: "'DM Sans',sans-serif", color: C.t1,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 id="commission-detail-heading" style={{ margin: 0, fontFamily: "'DM Sans',sans-serif", fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: C.t4, fontWeight: 600 }}>
            COMMISSION DETAIL
          </h2>
          <button
            data-testid="button-close-commission-detail"
            onClick={onClose}
            aria-label="Close commission detail"
            style={ghostBtn}
          >
            Close
          </button>
        </div>
        <div style={{ ...cardSubtle, marginBottom: 12 }}>
          <div style={{ color: C.t4, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase" }}>Amount</div>
          <div style={{ color: C.volt, fontSize: 24, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif" }}>{fmt(ev.amountCents)}</div>
          <div style={{ color: C.t3, fontSize: 12, marginTop: 4 }}>
            {ev.basisCents > 0 ? `${ev.ratePct}% of ${fmt(ev.basisCents)}` : "Flat amount"}
            {ev.monthIndex ? ` · referral month ${ev.monthIndex}` : ""}
          </div>
        </div>
        <DetailRow label="Kind" value={kindLabel(ev.kind)} testId="text-detail-kind" />
        <DetailRow label="Status" value={ev.status.toUpperCase()} valueColor={statusColor(ev.status)} testId="text-detail-status" />
        <DetailRow label="Earned" value={fmtDate(ev.createdAt)} testId="text-detail-earned" />
        <DetailRow label="Payable on" value={fmtDate(ev.payableAt)} testId="text-detail-payable" />
        <div style={{ ...cardSubtle, marginTop: 12, color: C.t2, fontSize: 12, lineHeight: 1.55 }}>
          {payableLabel}
        </div>
        {ev.note && (
          <div style={{ ...cardSubtle, marginTop: 10 }}>
            <div style={{ color: C.t4, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>Note</div>
            <div style={{ color: C.t2, fontSize: 12 }}>{ev.note}</div>
          </div>
        )}
        <div style={{ marginTop: 14, color: C.t4, fontSize: 11, lineHeight: 1.5 }}>
          Pending commissions hold for a 30-day clawback window so refunds and chargebacks don't get paid out.
          Once cleared, they're swept into the next monthly run on the 1st (≥ $25 minimum).
        </div>
      </div>
    </>
  );
}
function DetailRow({ label, value, testId, valueColor }: { label: string; value: string; testId: string; valueColor?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 4px", borderBottom: `1px solid ${C.seam}` }}>
      <span style={{ color: C.t4, fontSize: 12 }}>{label}</span>
      <span data-testid={testId} style={{ color: valueColor || C.t1, fontSize: 12, fontWeight: 600 }}>{value}</span>
    </div>
  );
}

// ── Payouts tab (Stripe Connect + tax + history) ──────────────────────────────
const PAYOUT_MIN_CENTS = 2500;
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
    onError: (e) => toast({ title: "Connect failed", description: (e as Error).message, variant: "destructive" }),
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
    onError: (e) => toast({ title: "Sync failed", description: (e as Error).message, variant: "destructive" }),
  });

  const next = nextPayoutDate();
  const cd = countdownTo(next);
  const pending = a.pendingCents;
  const thresholdRatio = Math.min(1, pending / PAYOUT_MIN_CENTS);
  const meetsThreshold = pending >= PAYOUT_MIN_CENTS;
  const blockers: string[] = [];
  if (!a.payoutsEnabled) blockers.push("Connect Stripe");
  if (!data.tax?.cleared) blockers.push("File tax form");
  if (!meetsThreshold) blockers.push(`Earn ${fmt(PAYOUT_MIN_CENTS - pending)} more`);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="tab-content-payouts">
      <div style={card} data-testid="card-next-payout">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
          <div>
            <Label>NEXT PAYOUT</Label>
            <div data-testid="text-next-payout-date" style={{ marginTop: 6, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, fontWeight: 700, color: C.t1 }}>
              {fmtDate(next.toISOString())}
            </div>
            <div data-testid="text-next-payout-countdown" style={{ color: C.t3, fontSize: 12, marginTop: 2 }}>
              in {cd.label} · 1st of every month
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ color: C.t4, fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase" }}>Pending</div>
            <div style={{ color: meetsThreshold ? C.volt : C.t1, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, fontWeight: 700 }} data-testid="text-pending-amount">
              {fmt(pending)}
            </div>
            <div style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>min {fmt(PAYOUT_MIN_CENTS)}</div>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <ThinBar pct={thresholdRatio} color={meetsThreshold ? C.emerald : C.volt} />
        </div>
        {blockers.length > 0 ? (
          <div data-testid="text-payout-blockers" style={{ marginTop: 10, color: C.amber, fontSize: 12, lineHeight: 1.5 }}>
            <Ic n="bell" sz={12} col={C.amber} sx={{ display: "inline-block", verticalAlign: "-2px", marginRight: 4 }} />
            To get paid on the next run: {blockers.join(" · ")}.
          </div>
        ) : (
          <div data-testid="text-payout-eligible" style={{ marginTop: 10, color: C.emerald, fontSize: 12, lineHeight: 1.5 }}>
            <Ic n="check" sz={12} col={C.emerald} sx={{ display: "inline-block", verticalAlign: "-2px", marginRight: 4 }} />
            You're set — pending balance will transfer on the next monthly run.
          </div>
        )}
      </div>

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

      <div style={card} data-testid="card-payable-now">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
          <Label>READY FOR NEXT PAYOUT</Label>
          <span style={{ color: C.t4, fontSize: 11 }}>
            <span data-testid="text-payable-total" style={{ color: C.t1, fontWeight: 700 }}>{fmt(data.payable?.totalCents ?? 0)}</span> across {data.payable?.rows.length ?? 0} commissions
          </span>
        </div>
        {(data.payable?.rows.length ?? 0) === 0 ? (
          <div style={{ color: C.t4, fontSize: 12, padding: "10px 0" }} data-testid="state-no-payable">
            Nothing locked in yet. Pending commissions move here once their hold-back window passes.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ color: C.t4, textAlign: "left", fontFamily: "'Rajdhani',sans-serif", fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                  <th style={{ padding: "6px 4px" }}>Date</th>
                  <th style={{ padding: "6px 4px" }}>Kind</th>
                  <th style={{ padding: "6px 4px" }}>Customer</th>
                  <th style={{ padding: "6px 4px", textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {(data.payable?.rows ?? []).slice(0, 25).map(ev => (
                  <tr key={ev.id} data-testid={`row-payable-${ev.id}`} style={{ borderTop: `1px solid ${C.seam}` }}>
                    <td style={{ padding: "8px 4px", color: C.t3 }}>{new Date(ev.createdAt).toLocaleDateString()}</td>
                    <td style={{ padding: "8px 4px", color: C.t1 }}>{kindLabel(ev.kind)}{ev.monthIndex ? ` · m${ev.monthIndex}` : ""}</td>
                    <td style={{ padding: "8px 4px", color: C.t3, fontFamily: "monospace", fontSize: 11 }}>{ev.referredCustomer ?? "—"}</td>
                    <td style={{ padding: "8px 4px", textAlign: "right", color: C.volt, fontWeight: 600 }}>{fmt(ev.amountCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(data.payable?.rows.length ?? 0) > 25 && (
              <div style={{ color: C.t4, fontSize: 11, marginTop: 8, textAlign: "right" }}>
                +{(data.payable!.rows.length - 25)} more — see Commissions tab
              </div>
            )}
          </div>
        )}
      </div>

      <div style={card}>
        <Label>PAYOUT HISTORY</Label>
        {data.payouts.length === 0 ? (
          <div style={{ color: C.t4, fontSize: 13, marginTop: 10 }}>No payouts yet — first eligible balance triggers a transfer on the 1st of next month.</div>
        ) : (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
            {data.payouts.map((p, idx) => {
              const transferId = (p as unknown as { stripeTransferId?: string | null }).stripeTransferId ?? null;
              // Stripe transfer IDs (`tr_...`) are stable receipts. We link
              // direct to the dashboard so a payee can audit the underlying
              // bank movement without us shipping their access tokens.
              const transferUrl = transferId ? `https://dashboard.stripe.com/transfers/${transferId}` : null;
              return (
                <div key={p.id} data-testid={`row-payout-${p.id}`} style={{
                  padding: "10px 0",
                  borderBottom: idx === data.payouts.length - 1 ? "none" : `1px solid ${C.seam}`,
                }}>
                  <div style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    gap: 10, flexWrap: "wrap",
                  }}>
                    <span style={{ color: C.t2, fontSize: 12 }}>
                      {new Date(p.periodStart).toLocaleDateString()} – {new Date(p.periodEnd).toLocaleDateString()}
                    </span>
                    <span style={{ color: C.t1, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 16 }}>{fmt(p.amountCents)}</span>
                    <span style={{ color: statusColor(p.status), textTransform: "uppercase", fontSize: 10, letterSpacing: "0.1em", fontWeight: 700, fontFamily: "'Rajdhani',sans-serif" }}>{p.status}</span>
                  </div>
                  {(transferUrl || p.failureReason) && (
                    <div style={{ marginTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      {transferUrl ? (
                        <a
                          href={transferUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid={`link-stripe-transfer-${p.id}`}
                          style={{ color: C.t4, fontSize: 11, fontFamily: "monospace", textDecoration: "underline", textUnderlineOffset: 3 }}
                          title="Open in Stripe Dashboard"
                        >
                          {transferId}
                        </a>
                      ) : <span />}
                      {p.failureReason && (
                        <span
                          data-testid={`text-payout-failure-${p.id}`}
                          style={{ color: C.amber, fontSize: 11, lineHeight: 1.4, maxWidth: "70%", textAlign: "right" }}
                          title={p.failureReason}
                        >
                          <Ic n="bell" sz={11} col={C.amber} sx={{ display: "inline-block", verticalAlign: "-1px", marginRight: 4 }} />
                          {p.failureReason}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Sub-affiliates tab ────────────────────────────────────────────────────────
function SubAffiliatesTab({
  subs,
  stats,
  shareUrl,
}: {
  subs: Affiliate[];
  stats: { id: number; mrrGeneratedCents: number; overrideEarnedCents: number }[];
  shareUrl: string | null;
}) {
  const { toast } = useToast();
  // Recruitment-flavored variant of the share link. Same destination,
  // but `?sid=sub_invite` so any clicks/conversions show up under their
  // own bucket on the Campaigns table — making it easy to see whether
  // your "join the program" pitch is actually working.
  const inviteUrl = useMemo(() => {
    if (!shareUrl) return null;
    const sep = shareUrl.includes("?") ? "&" : "?";
    return `${shareUrl}${sep}sid=sub_invite`;
  }, [shareUrl]);
  const statById = useMemo(() => {
    const m = new Map<number, { mrrGeneratedCents: number; overrideEarnedCents: number }>();
    for (const s of stats) m.set(s.id, { mrrGeneratedCents: s.mrrGeneratedCents, overrideEarnedCents: s.overrideEarnedCents });
    return m;
  }, [stats]);
  const totalOverrideEarned = stats.reduce((acc, s) => acc + s.overrideEarnedCents, 0);
  const totalMrr30d = stats.reduce((acc, s) => acc + s.mrrGeneratedCents, 0);
  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast({ title: "Invite link copied", description: "Tagged as sub_invite — track recruitment in Campaigns." });
    } catch {
      toast({ title: "Copy failed", description: "Long-press the link to copy.", variant: "destructive" });
    }
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="tab-content-subs">
      <div style={card}>
        <Label>SUB-AFFILIATES (5% OVERRIDE)</Label>
        <div style={{ marginTop: 8, color: C.t3, fontSize: 12, lineHeight: 1.5 }}>
          Anyone you refer who themselves becomes an affiliate earns you a <strong style={{ color: C.volt }}>5%</strong> override on their commissions for life. Build a network, multiply your income.
        </div>
        {/* Headline rollup so the number jumps out before you scroll the table. */}
        <div style={{
          display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12,
        }}>
          <div style={{ padding: 10, background: C.ink3, borderRadius: 8 }}>
            <div style={{ color: C.t4, fontSize: 10, letterSpacing: 1 }}>OVERRIDE EARNED</div>
            <div data-testid="text-sub-override-total" style={{ color: C.volt, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, marginTop: 2 }}>{fmt(totalOverrideEarned)}</div>
          </div>
          <div style={{ padding: 10, background: C.ink3, borderRadius: 8 }}>
            <div style={{ color: C.t4, fontSize: 10, letterSpacing: 1 }}>SUBS' MRR (30d)</div>
            <div data-testid="text-sub-mrr-total" style={{ color: C.t1, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 22, marginTop: 2 }}>{fmt(totalMrr30d)}</div>
          </div>
        </div>
      </div>

      {/* Recruitment invite link — the actual mechanism by which someone
          ends up on this list. Pre-tagged so the parent can attribute
          recruit-funnel performance independently from product sales. */}
      {inviteUrl && (
        <div style={card}>
          <Label>RECRUIT NEW SUB-AFFILIATES</Label>
          <div style={{ marginTop: 8, color: C.t3, fontSize: 12, lineHeight: 1.5 }}>
            Share this tagged link with coaches and creators. Anyone who clicks and joins the program gets bucketed under your "sub_invite" campaign.
          </div>
          <div style={{
            marginTop: 10, padding: 10, background: C.ink3, borderRadius: 8,
            display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
          }}>
            <code data-testid="text-sub-invite-url" style={{ color: C.t1, fontSize: 12, fontFamily: "monospace", wordBreak: "break-all", flex: 1, minWidth: 0 }}>{inviteUrl}</code>
            <button
              type="button"
              onClick={copyInvite}
              data-testid="button-copy-sub-invite"
              style={{
                padding: "6px 12px", background: C.volt, color: C.ink,
                border: "none", borderRadius: 6, fontSize: 12, fontWeight: 700,
                fontFamily: "'Rajdhani',sans-serif", letterSpacing: 1, cursor: "pointer",
              }}
            >COPY</button>
          </div>
        </div>
      )}

      <div style={card}>
        <Label>YOUR NETWORK</Label>
        {subs.length === 0 ? (
          <div style={{ color: C.t4, fontSize: 13, marginTop: 14, padding: 12, background: C.ink3, borderRadius: 8 }}>
            No sub-affiliates yet. Refer a coach or athlete who joins the program and they'll appear here automatically.
          </div>
        ) : (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column" }}>
            {subs.map((s, idx) => {
              const subTm = tierMeta(s.tier);
              const st = statById.get(s.id) ?? { mrrGeneratedCents: 0, overrideEarnedCents: 0 };
              return (
                <div key={s.id} data-testid={`row-subaffiliate-${s.id}`} style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "10px 0", gap: 10, flexWrap: "wrap",
                  borderBottom: idx === subs.length - 1 ? "none" : `1px solid ${C.seam}`,
                }}>
                  <div style={{ minWidth: 0, flex: "1 1 auto" }}>
                    <div style={{ color: C.t1, fontWeight: 600, fontFamily: "monospace", fontSize: 13 }}>{s.code}</div>
                    <div style={{ color: C.t4, fontSize: 11, marginTop: 2 }}>{subTm.label} · {s.activeReferralCount} active · {fmt(st.mrrGeneratedCents)} MRR (30d)</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div data-testid={`text-sub-override-${s.id}`} style={{ color: C.volt, fontWeight: 700, fontFamily: "'Rajdhani',sans-serif", fontSize: 16 }}>{fmt(st.overrideEarnedCents)}</div>
                    <div style={{ color: C.t4, fontSize: 10, marginTop: 1 }}>your override</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Resources tab ─────────────────────────────────────────────────────────────
function ResourcesTab() {
  // Pull the Platinum minimum straight from the shared tier config so the
  // FAQ never drifts from what the unlock logic actually checks.
  const platinumMin = AFFILIATE_TIERS.find(t => t.id === "platinum")?.minReferrals ?? 75;
  const items = [
    { q: "How does attribution work?", a: "When someone clicks your link, a 60-day first-party cookie is set. Any signup or paid conversion within that window is attributed to you — even if they bounce and come back later." },
    { q: "When do I get paid?", a: "Payouts run automatically on the 1st of each month for balances ≥ $25. You'll need a connected Stripe account and a tax form on file (W-9 or W-8BEN)." },
    { q: "What's a sub-ID?", a: "An optional campaign tag appended to your link (e.g. ?sid=spring2026). It lets you measure which campaigns convert best — see the Campaigns table on the Links tab." },
    { q: "How do I get to Platinum?", a: `Either subscribe to any paid Aithos.Fit plan (instant Platinum floor — no minimum referrals) or refer ${platinumMin} active paying users, whichever happens first.` },
    { q: "What if a referral cancels?", a: "Recurring commissions stop on the next billing cycle. Refunded invoices generate a clawback line on your ledger that nets against your pending balance." },
    { q: "Are sub-affiliate overrides limited?", a: "No cap on how many sub-affiliates you can have, but the override is one level deep — you only earn 5% on your direct referrals' direct commissions, not on their sub-affiliates." },
    { q: "How long is the cookie window?", a: "60 days, first-party. We use first-touch attribution — the first affiliate link a user clicks gets credit for any signup or paid conversion within that window, even if they click someone else's link later." },
    { q: "Do I earn on the discount my referral gets?", a: "Yes — your commission is calculated on the actual amount the customer pays. The 20% off-3-months coupon is auto-applied at checkout to boost conversion." },
    { q: "What's the hold-back period?", a: "Net-30 — pending commissions become payable 30 days after they're earned, which protects against refunds and chargebacks. You can see the exact unlock date on each line in the Commissions tab." },
    { q: "Why is my customer column hashed?", a: "We anonymize referred customers as 'Member #ABC123' (a stable hash) for privacy and to comply with GDPR/CCPA. You can still tell repeat purchases apart but can't identify individuals." },
    { q: "Can I promote on paid ads?", a: "Yes, with two rules: don't bid on 'volt' or 'volt fitness' branded keywords, and don't run trademarked-domain or look-alike landing pages. Anything else is fair game — content, social, email, organic search, podcasts." },
    { q: "Are there caps or claw-back triggers?", a: "No earnings caps. Clawbacks happen on three things: refunds, chargebacks, and provable self-referral or fraud. We notify you in the Activity feed before any clawback posts." },
    { q: "What countries can join?", a: "Anywhere Stripe Connect supports payouts (45+ countries). U.S. partners file a W-9; everyone else files a W-8BEN. Both forms live in the Payouts tab." },
    { q: "How are taxes handled?", a: "We don't withhold; you're paid gross. We issue a 1099-NEC to U.S. partners who earn $600+ in a calendar year. Non-U.S. partners get an annual earnings statement on request." },
    { q: "Can I run a contest or giveaway?", a: "Yes — just don't promise prizes contingent on signing up via your link (regulators frown on it). Email partners@volt.fit if you want a co-branded landing page or bonus payout for a launch." },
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
