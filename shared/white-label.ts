// White-label coach apps — the pure rules (no I/O), shared by server and client.
//
// A coach on Pro or Agency can publish their own branded version of the
// athlete app: their name, logo, colour and look, on their own subdomain or
// domain, with the features they choose, sold to their audience at prices
// they set (Stripe Connect; Aithōs takes a platform fee per athlete).
//
// The public TenantConfig below is everything a client needs to render a
// branded app, so a future native shell can be built from the same payload.

import type { AiFeature } from "./ai-metering";

// ── Plans ───────────────────────────────────────────────────────────────────

/** Coach plans that include the white-label app. */
export const WHITE_LABEL_TIERS = ["pro", "agency"] as const;
/** Coach plans that may remove the "Powered by Aithōs" credit. */
export const REMOVE_CREDIT_TIERS = ["agency"] as const;

export function canWhiteLabel(tier: string | null | undefined, status: string | null | undefined): boolean {
  return (WHITE_LABEL_TIERS as readonly string[]).includes(tier ?? "") && (status === "active" || status === "trialing");
}
export function canRemoveCredit(tier: string | null | undefined): boolean {
  return (REMOVE_CREDIT_TIERS as readonly string[]).includes(tier ?? "");
}

// ── Features a coach can switch on/off ──────────────────────────────────────
// Today, training, progress, messaging and scheduling with the coach are the
// core of every app and can't be switched off.

export type WlFeature =
  | "ai_team" | "video_coach" | "nutrition" | "recovery" | "ai_programs"
  | "cardio" | "health_labs" | "community" | "specialty";

export interface WlFeatureDef {
  label: string;
  description: string;
  /** Route prefixes this feature owns in the athlete app. */
  routes: string[];
  /** Metered AI features that belong to it (blocked server-side when off). */
  ai: AiFeature[];
  /** Bottom-tab id it owns, if any. */
  tab?: "recovery" | "nutrition";
  defaultOn: boolean;
}

export const WL_FEATURES: Record<WlFeature, WlFeatureDef> = {
  ai_team: {
    label: "AI coaching team",
    description: "Chat and voice with the AI team that works alongside you between check-ins.",
    routes: ["/aithos-coach", "/coach-hub", "/team", "/proposed-updates"],
    ai: ["team_chat", "voice_transcribe", "voice_live"],
    defaultOn: true,
  },
  video_coach: {
    label: "Video form analysis",
    description: "Live camera rep counting and form checks, plus video uploads you can review.",
    routes: ["/video-coach", "/form-audit", "/ai-spotter", "/assessments"],
    ai: ["form_audit"],
    defaultOn: true,
  },
  nutrition: {
    label: "Nutrition",
    description: "Macros, meal plans, photo logging, supplements and the nutritionist.",
    routes: ["/nutrition", "/supplements", "/creatine", "/recomp"],
    ai: ["nutritionist_chat", "meal_plan", "meal_photo", "supplement_check"],
    tab: "nutrition",
    defaultOn: true,
  },
  recovery: {
    label: "Recovery",
    description: "Readiness, sleep, recovery routines, pain tracking and rehab paths.",
    routes: ["/recovery-hub", "/recovery", "/recovery-coach", "/sleep", "/pain-report", "/rehab-intake"],
    ai: ["recovery_chat", "rehab_build"],
    tab: "recovery",
    defaultOn: true,
  },
  ai_programs: {
    label: "Self-serve AI programs",
    description: "Athletes can generate or import their own programs. Turn off if you write every program yourself.",
    routes: ["/ai-program", "/import-program", "/micro", "/micro-session"],
    ai: ["program_build", "program_import", "micro_session"],
    defaultOn: false,
  },
  cardio: {
    label: "Cardio plans",
    description: "Zone-based cardio planning and conditioning.",
    routes: ["/cardio"],
    ai: ["cardio_plan"],
    defaultOn: true,
  },
  health_labs: {
    label: "Labs & healthspan",
    description: "Lab report reading and longevity markers.",
    routes: ["/lab-uploads", "/healthspan"],
    ai: ["lab_read"],
    defaultOn: false,
  },
  community: {
    label: "Challenges & sharing",
    description: "Challenges, battle buddies, achievements, activity feed and progress sharing.",
    routes: ["/challenges", "/activity", "/achievements", "/progress-share", "/buddies"],
    ai: [],
    defaultOn: true,
  },
  specialty: {
    label: "Specialty tools",
    description: "Mental performance, competition peaking, power profile, clean sport and pelvic floor.",
    routes: ["/mental-performance", "/competition-peak", "/power-profile", "/clean-sport", "/pelvic-floor"],
    ai: [],
    defaultOn: false,
  },
};

export const WL_FEATURE_KEYS = Object.keys(WL_FEATURES) as WlFeature[];
export type FeatureSet = Record<WlFeature, boolean>;

export function defaultFeatures(): FeatureSet {
  return Object.fromEntries(WL_FEATURE_KEYS.map((k) => [k, WL_FEATURES[k].defaultOn])) as FeatureSet;
}

/** Fill gaps from defaults and drop unknown keys (stored JSON may be old). */
export function normalizeFeatures(x: unknown): FeatureSet {
  const base = defaultFeatures();
  if (x && typeof x === "object") {
    for (const k of WL_FEATURE_KEYS) {
      const v = (x as Record<string, unknown>)[k];
      if (typeof v === "boolean") base[k] = v;
    }
  }
  return base;
}

/** The feature that owns a path, or null for core paths that are always on. */
export function featureForPath(path: string): WlFeature | null {
  const p = path.split("?")[0];
  let best: { k: WlFeature; len: number } | null = null;
  for (const k of WL_FEATURE_KEYS) {
    for (const r of WL_FEATURES[k].routes) {
      if ((p === r || p.startsWith(`${r}/`)) && (!best || r.length > best.len)) best = { k, len: r.length };
    }
  }
  return best?.k ?? null;
}

export function isPathEnabled(path: string, features: FeatureSet | null | undefined): boolean {
  if (!features) return true;
  const f = featureForPath(path);
  return f == null || features[f];
}

/** The white-label feature a metered AI feature belongs to. */
export function featureForAi(ai: AiFeature): WlFeature | null {
  return WL_FEATURE_KEYS.find((k) => WL_FEATURES[k].ai.includes(ai)) ?? null;
}

// ── Pricing & platform fee ──────────────────────────────────────────────────
// Coaches set their own prices. Aithōs keeps a percentage, with a per-athlete
// monthly minimum that covers AI and hosting costs. The minimum is folded
// into the fee percentage when a plan is created, because Stripe subscription
// fees are a percentage.

export type PlanInterval = "month" | "year";
/** Which athlete tier (AI allowances, premium features) a coach plan grants. */
export type AccessLevel = "starter" | "pro" | "elite";
export const ACCESS_LEVELS: Array<{ id: AccessLevel; label: string; description: string }> = [
  { id: "starter", label: "Essentials", description: "Training, tracking and a light AI allowance." },
  { id: "pro", label: "Full", description: "Everything you've switched on, with a full AI allowance." },
  { id: "elite", label: "Premium", description: "Everything you've switched on, with the largest AI allowance." },
];

export const WL_FEES: Record<(typeof WHITE_LABEL_TIERS)[number], { pct: number; minMonthlyCents: number }> = {
  pro: { pct: 10, minMonthlyCents: 300 },
  agency: { pct: 7, minMonthlyCents: 250 },
};
export const MIN_PLAN_PRICE_CENTS: Record<PlanInterval, number> = { month: 999, year: 9900 };
export const MAX_PLAN_PRICE_CENTS = 100_000;

export function feeFor(coachTier: string, priceCents: number, interval: PlanInterval): {
  feePercent: number; feeCents: number; coachCents: number;
} {
  const f = WL_FEES[coachTier as keyof typeof WL_FEES] ?? WL_FEES.pro;
  const months = interval === "year" ? 12 : 1;
  const minCents = f.minMonthlyCents * months;
  const raw = Math.max(f.pct, priceCents > 0 ? (minCents / priceCents) * 100 : f.pct);
  const feePercent = Math.min(100, Math.ceil(raw * 100) / 100); // Stripe allows 2 decimals
  const feeCents = Math.round((priceCents * feePercent) / 100);
  return { feePercent, feeCents, coachCents: priceCents - feeCents };
}

export function validatePlanPrice(priceCents: number, interval: PlanInterval): string | null {
  if (!Number.isInteger(priceCents)) return "Price must be a whole number of cents.";
  if (priceCents < MIN_PLAN_PRICE_CENTS[interval]) {
    return `Minimum price is $${(MIN_PLAN_PRICE_CENTS[interval] / 100).toFixed(2)} per ${interval}.`;
  }
  if (priceCents > MAX_PLAN_PRICE_CENTS) return "That price is above the maximum.";
  return null;
}

// ── Domains ─────────────────────────────────────────────────────────────────

const RESERVED_SUBDOMAINS = new Set([
  "www", "app", "api", "admin", "mail", "email", "smtp", "coach", "coaches", "aithos", "help", "support",
  "status", "docs", "blog", "static", "cdn", "assets", "dev", "staging", "test", "login", "auth", "billing",
  "pay", "payments", "stripe", "dashboard", "portal", "affiliate", "affiliates", "m", "go",
]);

export function normalizeHost(host: string | null | undefined): string {
  return (host ?? "").trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

export function validateSubdomain(sub: string): string | null {
  const s = sub.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(s)) {
    return "Use 3–30 lowercase letters, numbers or hyphens (not at the start or end).";
  }
  if (RESERVED_SUBDOMAINS.has(s)) return "That name is reserved.";
  return null;
}

/** "https://App.MyCoach.com/path" → "app.mycoach.com"; null when not a usable domain. */
export function normalizeCustomDomain(input: string, baseDomain: string): string | null {
  let d = input.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) return null;
  const base = normalizeHost(baseDomain);
  if (base && (d === base || d.endsWith(`.${base}`))) return null;
  return d;
}

export type HostLookup = { kind: "subdomain"; value: string } | { kind: "custom"; value: string } | null;

/**
 * Which tenant a request host points at. `platformHosts` are Aithōs's own
 * hosts (never a tenant). Subdomains of `baseDomain` are tenant subdomains;
 * any other host is treated as a coach's custom domain.
 */
export function lookupFromHost(host: string, baseDomain: string, platformHosts: string[] = []): HostLookup {
  const h = normalizeHost(host);
  const base = normalizeHost(baseDomain);
  if (!h) return null;
  const platform = new Set([base, `www.${base}`, "localhost", "127.0.0.1", ...platformHosts.map(normalizeHost)]);
  if (platform.has(h)) return null;
  if (base && h.endsWith(`.${base}`)) {
    const sub = h.slice(0, -(base.length + 1));
    if (!sub || sub.includes(".") || RESERVED_SUBDOMAINS.has(sub)) return null;
    return { kind: "subdomain", value: sub };
  }
  // IPs and internal hostnames (health checks, Cloud Run *.run.app) aren't tenants.
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || !h.includes(".") || h.endsWith(".run.app") || h.endsWith(".internal")) return null;
  return { kind: "custom", value: h };
}

/** DNS records a coach adds for a custom domain. */
export function domainRecords(domain: string, cnameTarget: string, token: string) {
  return [
    { type: "CNAME", host: domain, value: cnameTarget, purpose: "Points your domain at your app" },
    { type: "TXT", host: `_aithos-verify.${domain}`, value: token, purpose: "Proves you own the domain" },
  ];
}

// ── Colour ──────────────────────────────────────────────────────────────────

export function isHexColor(x: unknown): x is string {
  return typeof x === "string" && /^#[0-9a-fA-F]{6}$/.test(x);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
}
function rgbToHex([r, g, b]: number[]): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
function mixHex(a: string, b: string, t: number): string {
  const [ra, ga, ba] = hexToRgb(a), [rb, gb, bb] = hexToRgb(b);
  return rgbToHex([ra + (rb - ra) * t, ga + (gb - ga) * t, ba + (bb - ba) * t]);
}

/**
 * Nudge a brand colour toward black or white until it reads against the
 * background (WCAG 3:1 for UI accents), keeping its hue. A coach's pale
 * yellow still works on a light theme, and their navy on a dark one.
 */
export function ensureContrast(hex: string, bg: string, min = 3): string {
  if (!isHexColor(hex) || !isHexColor(bg)) return hex;
  if (contrastRatio(hex, bg) >= min) return hex.toUpperCase();
  const toward = luminance(bg) > 0.4 ? "#000000" : "#FFFFFF";
  for (let t = 0.05; t <= 1; t += 0.05) {
    const c = mixHex(hex, toward, t);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return toward;
}

/** Accent pair for a theme background: the readable brand colour and a softer second tone. */
export function brandAccents(hex: string, bg: string): { accent: string; accent2: string } {
  const accent = ensureContrast(hex, bg, 3);
  return { accent, accent2: mixHex(accent, bg, 0.35) };
}

// ── Public tenant payload ───────────────────────────────────────────────────

export type WlSkin = "signature" | "atlas" | "ember" | "clinic";

export interface PublicPlan {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  interval: PlanInterval;
  accessLevel: AccessLevel;
}

export interface TenantConfig {
  coachUserId: string;
  slug: string | null;
  appName: string;
  shortName: string;
  tagline: string | null;
  logoUrl: string | null;
  iconUrl: string | null;
  brandColorHex: string | null;
  skin: WlSkin | null;
  features: FeatureSet;
  /** Show the small "Powered by Aithōs" credit. */
  poweredBy: boolean;
  supportEmail: string | null;
  /** The address athletes use (custom domain if verified, else subdomain). */
  appUrl: string | null;
  published: boolean;
  /** Coach can take payments (Stripe Connect ready and at least one plan). */
  sellsPlans: boolean;
  plans: PublicPlan[];
  /** How this config was resolved: by the request host, or by the athlete's coach. */
  source: "host" | "membership" | "preview";
}

/** Short name for home-screen icons (12 chars is what iOS shows untruncated). */
export function deriveShortName(appName: string, shortName?: string | null): string {
  const s = (shortName ?? "").trim();
  if (s) return s.slice(0, 12);
  const n = appName.trim();
  return n.length <= 12 ? n : n.split(/\s+/)[0].slice(0, 12);
}

// ── Access from a coach plan ────────────────────────────────────────────────

const TIER_RANK: Record<string, number> = { free: 0, starter: 1, pro: 2, elite: 3, lifetime: 4 };
/** Subscription states that keep access (past_due = Stripe is still retrying). */
export const LIVE_SUB_STATUSES = ["active", "trialing", "past_due"];

/**
 * The athlete tier to set when a coach-plan subscription changes, or null to
 * leave it alone. Never downgrades an athlete who pays Aithōs directly (or
 * owns Lifetime); a coach plan only ever raises access while it's live.
 */
export function tierAfterCoachPlanChange(args: {
  currentTier: string | null | undefined;
  hasOwnAithosSubscription: boolean;
  planLevel: AccessLevel;
  status: string;
}): string | null {
  const cur = args.currentTier ?? "free";
  if (cur === "lifetime") return null;
  const live = LIVE_SUB_STATUSES.includes(args.status);
  if (live) {
    if (args.hasOwnAithosSubscription && (TIER_RANK[cur] ?? 0) >= (TIER_RANK[args.planLevel] ?? 0)) return null;
    return cur === args.planLevel ? null : args.planLevel;
  }
  if (args.hasOwnAithosSubscription) return null;
  return cur === "free" ? null : "free";
}
