/**
 * server/white-label.ts
 *
 * White-label coach apps (rules in shared/white-label.ts):
 *  - resolves which coach's app a request is for — by host (the coach's
 *    subdomain or verified custom domain) or, for a signed-in athlete, by
 *    their coach — and serves the public TenantConfig, a per-app web
 *    manifest and branded index.html;
 *  - blocks metered AI features a coach has switched off;
 *  - brands the AI team as the coach's;
 *  - coach APIs: brand, features, domains, publishing, Stripe Connect
 *    payouts and the plans they sell; athlete checkout and billing portal.
 */
import type { Express, Request, Response, NextFunction, RequestHandler } from "express";
import crypto from "node:crypto";
import dns from "node:dns/promises";
import { and, asc, eq, desc, inArray } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { authStorage } from "./replit_integrations/auth/storage";
import { coachApps, coachAppPlans, coachAppSubscriptions, type CoachApp, type CoachAppPlan } from "@shared/schema";
import * as WL from "@shared/white-label";
import type { TeamBrand } from "@shared/team";
import * as stripeSvc from "./stripe-service";
import { meteredFeatureFor } from "./ai-meter";

// ── Configuration ───────────────────────────────────────────────────────────

/** Domain coach subdomains live under, e.g. "aithos.app" → mike.aithos.app. */
export function wlBaseDomain(): string {
  return (process.env.WL_BASE_DOMAIN || (process.env.NODE_ENV === "production" ? "" : "localhost")).toLowerCase();
}
/** Host coaches point their custom domain's CNAME at. */
export function wlCnameTarget(): string {
  const base = wlBaseDomain();
  return process.env.WL_CNAME_TARGET || (base && base !== "localhost" ? `apps.${base}` : "");
}
function platformHosts(): string[] {
  const out: string[] = [];
  for (const u of [process.env.APP_URL, process.env.PUBLIC_APP_URL]) {
    try { if (u) out.push(new URL(u).hostname); } catch { /* ignore */ }
  }
  for (const h of (process.env.PLATFORM_HOSTS || "").split(",")) if (h.trim()) out.push(h.trim());
  return out;
}

const devUser = (req: Request): string | null =>
  (req as any).user?.claims?.sub ?? (process.env.NODE_ENV === "development" ? "dev-test-user" : null);

// ── Lookup (cached briefly; invalidated on every coach write) ──────────────

const TTL = 60_000;
const hostCache = new Map<string, { coachUserId: string | null; at: number }>();
const memberCache = new Map<string, { coachUserId: string | null; at: number }>();
export function invalidateTenantCache(): void { hostCache.clear(); memberCache.clear(); }

export async function appForCoach(coachUserId: string): Promise<CoachApp | null> {
  const [row] = await db.select().from(coachApps).where(eq(coachApps.coachUserId, coachUserId)).limit(1);
  return row ?? null;
}

async function appByHost(host: string): Promise<CoachApp | null> {
  const lk = WL.lookupFromHost(host, wlBaseDomain(), platformHosts());
  if (!lk) return null;
  const key = `${lk.kind}:${lk.value}`;
  const hit = hostCache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.coachUserId ? appForCoach(hit.coachUserId) : null;
  const [row] = await db.select().from(coachApps).where(and(
    eq(coachApps.published, true),
    lk.kind === "subdomain"
      ? eq(coachApps.subdomain, lk.value)
      : and(eq(coachApps.customDomain, lk.value), eq(coachApps.domainStatus, "verified")),
  )).limit(1);
  hostCache.set(key, { coachUserId: row?.coachUserId ?? null, at: Date.now() });
  return row ?? null;
}

/** The published branded app this account is in, or null for an ordinary Aithos user. */
export async function appForMember(userId: string): Promise<CoachApp | null> {
  const hit = memberCache.get(userId);
  if (hit && Date.now() - hit.at < TTL) {
    if (!hit.coachUserId) return null;
    const app = await appForCoach(hit.coachUserId);
    return app?.published ? app : null;
  }
  const rel = await storage.getClientCoach(userId).catch(() => undefined);
  // An Aithos user who found this coach herself isn't in the coach's app.
  const app = rel && rel.joinedVia !== "found_coach" ? await appForCoach(rel.coachUserId) : null;
  const published = app?.published ? app : null;
  memberCache.set(userId, { coachUserId: published?.coachUserId ?? null, at: Date.now() });
  return published;
}

export function appUrlFor(app: Pick<CoachApp, "customDomain" | "domainStatus" | "subdomain">): string | null {
  if (app.customDomain && app.domainStatus === "verified") return `https://${app.customDomain}`;
  const base = wlBaseDomain();
  if (app.subdomain && base) {
    return base === "localhost" ? `http://${app.subdomain}.localhost:${process.env.PORT || 5000}` : `https://${app.subdomain}.${base}`;
  }
  return null;
}

async function coachDisplayName(coachUserId: string): Promise<string | null> {
  const u = await authStorage.getUser(coachUserId).catch(() => undefined);
  const n = [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();
  return n || null;
}

export async function buildTenantConfig(app: CoachApp, source: WL.TenantConfig["source"]): Promise<WL.TenantConfig> {
  const [plans, profile] = await Promise.all([
    db.select().from(coachAppPlans)
      .where(and(eq(coachAppPlans.coachUserId, app.coachUserId), eq(coachAppPlans.active, true)))
      .orderBy(asc(coachAppPlans.sortOrder), asc(coachAppPlans.priceCents)),
    storage.getCoachProfile(app.coachUserId).catch(() => undefined),
  ]);
  const sellable = plans.filter((p) => !!p.stripePriceId);
  return {
    coachUserId: app.coachUserId,
    slug: profile?.slug ?? null,
    appName: app.appName,
    shortName: WL.deriveShortName(app.appName, app.shortName),
    tagline: app.tagline ?? profile?.tagline ?? null,
    logoUrl: app.logoUrl ?? profile?.logoUrl ?? null,
    iconUrl: app.iconUrl ?? null,
    brandColorHex: WL.isHexColor(app.brandColorHex) ? app.brandColorHex : null,
    skin: (["signature", "atlas", "ember", "clinic"] as const).find((s) => s === app.skin) ?? null,
    features: WL.normalizeFeatures(app.features),
    poweredBy: !(app.hidePoweredBy && WL.canRemoveCredit(profile?.billingTier)),
    supportEmail: app.supportEmail ?? null,
    appUrl: appUrlFor(app),
    published: app.published,
    sellsPlans: app.chargesEnabled && sellable.length > 0,
    plans: plans.map((p) => ({
      id: p.id, name: p.name, description: p.description, priceCents: p.priceCents,
      interval: p.interval as WL.PlanInterval, accessLevel: p.accessLevel as WL.AccessLevel,
    })),
    source,
  };
}

/** The app a request is for: the host's app first, else the signed-in athlete's coach's app. */
export async function tenantForRequest(req: Request): Promise<{ app: CoachApp; source: "host" | "membership" } | null> {
  const byHost = await appByHost(req.hostname || req.get("host") || "");
  if (byHost) return { app: byHost, source: "host" };
  const uid = devUser(req);
  if (!uid) return null;
  const byMember = await appForMember(uid);
  return byMember ? { app: byMember, source: "membership" } : null;
}

/** Brand for the AI team's system prompt (null = the Aithōs team). */
export async function teamBrandFor(userId: string): Promise<TeamBrand | null> {
  try {
    const app = await appForMember(userId);
    if (!app) return null;
    return { appName: app.appName, coachName: await coachDisplayName(app.coachUserId) };
  } catch {
    return null;
  }
}

export async function featuresForUser(userId: string): Promise<WL.FeatureSet | null> {
  const app = await appForMember(userId).catch(() => null);
  return app ? WL.normalizeFeatures(app.features) : null;
}

/**
 * Metered AI a coach has switched off for their app is refused server-side
 * too, so a hidden feature can't be reached by URL. Mount after auth.
 */
export function applyTenantFeatureGuard(app: Express): void {
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "POST" || !req.path.startsWith("/api/")) return next();
    const ai = meteredFeatureFor(req);
    const wl: WL.WlFeature | null = ai ? WL.featureForAi(ai) : req.path === "/api/video-coach/analyze" ? "video_coach" : null;
    if (!wl) return next();
    const uid = devUser(req);
    if (!uid) return next();
    try {
      const features = await featuresForUser(uid);
      if (features && !features[wl]) {
        return res.status(403).json({ code: "feature_off", feature: wl, message: `${WL.WL_FEATURES[wl].label} isn't part of this app.` });
      }
    } catch { /* fail open: never block on a lookup error */ }
    next();
  });
}

// ── Branded HTML and manifest ───────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function iconHref(cfg: WL.TenantConfig): string {
  const src = cfg.iconUrl || cfg.logoUrl;
  const c = encodeURIComponent(cfg.coachUserId);
  // Uploaded images are stored as data URLs; serve them from a real URL so
  // home screens and manifests can fetch them.
  if (src?.startsWith("data:")) return `/api/tenant/icon?c=${c}`;
  return src || `/api/tenant/icon.svg?c=${c}`;
}

export function manifestFor(cfg: WL.TenantConfig) {
  const icon = iconHref(cfg);
  const type = icon.endsWith(".svg") || icon.includes("icon.svg") ? "image/svg+xml" : undefined;
  return {
    name: cfg.appName,
    short_name: cfg.shortName,
    description: cfg.tagline || `${cfg.appName} — training, coaching and progress in one app.`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0A0E15",
    theme_color: cfg.brandColorHex || "#0A0E15",
    orientation: "portrait",
    categories: ["fitness", "health", "sports"],
    icons: type
      ? [{ src: icon, sizes: "any", type, purpose: "any" }]
      : [{ src: icon, sizes: "192x192", purpose: "any" }, { src: icon, sizes: "512x512", purpose: "any maskable" }],
  };
}

/** Rewrite index.html for a coach's host: title, icons, theme colour, preloaded config. */
export async function brandIndexHtml(html: string, req: Request): Promise<string> {
  try {
    const app = await appByHost(req.hostname || req.get("host") || "");
    if (!app) return html;
    const cfg = await buildTenantConfig(app, "host");
    const icon = esc(iconHref(cfg));
    const title = esc(cfg.tagline ? `${cfg.appName} — ${cfg.tagline}` : cfg.appName);
    const json = JSON.stringify(cfg).replace(/</g, "\\u003c");
    return html
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
      .replace(/<meta name="theme-color"[^>]*>/, `<meta name="theme-color" content="${esc(cfg.brandColorHex || "#0A0E15")}" />`)
      .replace(/<link rel="apple-touch-icon"[^>]*>/, `<link rel="apple-touch-icon" href="${icon}" />`)
      .replace(/<link rel="icon"[^>]*>/g, `<link rel="icon" href="${icon}" />`)
      .replace(/<meta (property|name)="(og:title|og:site_name|apple-mobile-web-app-title|application-name)"[^>]*>/g, "")
      .replace("</head>", `<meta property="og:title" content="${esc(cfg.appName)}" /><meta property="og:site_name" content="${esc(cfg.appName)}" /><meta name="apple-mobile-web-app-title" content="${esc(cfg.shortName)}" /><meta name="application-name" content="${esc(cfg.appName)}" /><script>window.__AITHOS_TENANT__=${json}</script></head>`);
  } catch {
    return html;
  }
}

function initialsSvg(name: string, hex: string): string {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "A";
  const fg = WL.contrastRatio(hex, "#FFFFFF") >= 3 ? "#FFFFFF" : "#0B1320";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${hex}"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif" font-size="${initials.length > 1 ? 210 : 260}" font-weight="700" fill="${fg}">${esc(initials)}</text></svg>`;
}

// ── Routes ──────────────────────────────────────────────────────────────────

interface Deps {
  isAuthenticated: RequestHandler;
  getUserId: (req: any) => string;
  addToRoster: (coachUserId: string, clientUserId: string) => Promise<{ ok: boolean; message?: string }>;
}

const origin = (req: Request) => `${req.protocol}://${req.get("host")}`;

export function registerWhiteLabelRoutes(app: Express, deps: Deps): void {
  const { isAuthenticated, getUserId } = deps;

  // ── Public ────────────────────────────────────────────────────────────────
  app.get("/api/tenant", async (req, res) => {
    try {
      // A coach previewing their own (possibly unpublished) app.
      if (req.query.preview === "1") {
        const uid = devUser(req);
        const own = uid ? await appForCoach(uid) : null;
        if (own) return res.json(await buildTenantConfig(own, "preview"));
      }
      const t = await tenantForRequest(req);
      res.json(t ? await buildTenantConfig(t.app, t.source) : null);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/manifest.json", async (req, res, next) => {
    try {
      const a = await appByHost(req.hostname || "");
      if (!a) return next();
      res.type("application/manifest+json").json(manifestFor(await buildTenantConfig(a, "host")));
    } catch { next(); }
  });

  app.get("/api/tenant/icon", async (req, res) => {
    const a = await appForCoach(String(req.query.c || "")).catch(() => null);
    const src = a?.iconUrl || a?.logoUrl || "";
    const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(src);
    if (!m) {
      if (/^https:\/\//.test(src)) return res.redirect(302, src);
      return res.redirect(302, `/api/tenant/icon.svg?c=${encodeURIComponent(String(req.query.c || ""))}`);
    }
    res.set("Cache-Control", "public, max-age=3600").type(m[1]).send(Buffer.from(m[2], "base64"));
  });

  app.get("/api/tenant/icon.svg", async (req, res) => {
    const coachUserId = String(req.query.c || "");
    const a = coachUserId ? await appForCoach(coachUserId).catch(() => null) : null;
    res.set("Cache-Control", "public, max-age=3600").type("image/svg+xml")
      .send(initialsSvg(a?.appName || "Aithōs", WL.isHexColor(a?.brandColorHex) ? a!.brandColorHex! : "#3C6FA8"));
  });

  // ── Athlete ───────────────────────────────────────────────────────────────
  // Signing up on a coach's app puts you on their roster.
  app.post("/api/tenant/join", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const a = await appByHost(req.hostname || "");
      if (!a) return res.json({ joined: false });
      if (a.coachUserId === userId) return res.json({ joined: false });
      const rel = await storage.getClientCoach(userId);
      if (rel?.coachUserId === a.coachUserId) {
        if (rel.joinedVia === "found_coach") {
          await storage.moveClientIntoCoachApp(a.coachUserId, userId);
          memberCache.delete(userId);
        }
        return res.json({ joined: true, already: true });
      }
      if (rel) return res.json({ joined: false, otherCoach: true });
      const r = await deps.addToRoster(a.coachUserId, userId);
      memberCache.delete(userId);
      res.json({ joined: r.ok, message: r.message });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/tenant/subscription", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const t = await tenantForRequest(req);
      if (!t) return res.json(null);
      const [sub] = await db.select().from(coachAppSubscriptions).where(and(
        eq(coachAppSubscriptions.athleteUserId, userId), eq(coachAppSubscriptions.coachUserId, t.app.coachUserId),
      )).orderBy(desc(coachAppSubscriptions.updatedAt)).limit(1);
      if (!sub) return res.json(null);
      const [plan] = await db.select().from(coachAppPlans).where(eq(coachAppPlans.id, sub.planId)).limit(1);
      res.json({ status: sub.status, live: WL.LIVE_SUB_STATUSES.includes(sub.status), currentPeriodEnd: sub.currentPeriodEnd, plan: plan ? { id: plan.id, name: plan.name, priceCents: plan.priceCents, interval: plan.interval } : null });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/tenant/checkout", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const t = await tenantForRequest(req);
      if (!t) return res.status(404).json({ message: "No coach app found." });
      const a = t.app;
      const planId = Number(req.body?.planId);
      const [plan] = await db.select().from(coachAppPlans).where(and(
        eq(coachAppPlans.id, planId), eq(coachAppPlans.coachUserId, a.coachUserId), eq(coachAppPlans.active, true),
      )).limit(1);
      if (!plan) return res.status(404).json({ message: "That plan isn't available." });
      if (!a.stripeAccountId || !a.chargesEnabled || !plan.stripePriceId) {
        return res.status(409).json({ message: `${a.appName} isn't taking payments yet.` });
      }
      const live = await db.select().from(coachAppSubscriptions).where(and(
        eq(coachAppSubscriptions.athleteUserId, userId), eq(coachAppSubscriptions.coachUserId, a.coachUserId),
        inArray(coachAppSubscriptions.status, WL.LIVE_SUB_STATUSES),
      )).limit(1);
      if (live.length) return res.status(409).json({ message: "You already have a plan. Manage it from Settings." });
      const prev = await db.select().from(coachAppSubscriptions)
        .where(eq(coachAppSubscriptions.athleteUserId, userId)).orderBy(desc(coachAppSubscriptions.updatedAt)).limit(1);
      const user = await authStorage.getUser(userId).catch(() => undefined);
      const base = t.source === "host" ? origin(req) : (appUrlFor(a) ?? origin(req));
      const r = await stripeSvc.createCoachAppCheckout({
        athleteUserId: userId, email: user?.email ?? null, coachUserId: a.coachUserId, planId: plan.id,
        priceId: plan.stripePriceId, destinationAccountId: a.stripeAccountId, feePercent: plan.feeBps / 100,
        customerId: prev[0]?.stripeCustomerId ?? null,
        successUrl: `${base}/settings?plan=success`, cancelUrl: `${base}/pricing?plan=cancelled`,
      });
      if (!r.url) return res.status(r.configured ? 502 : 503).json({ message: r.message || "Couldn't start checkout." });
      res.json({ url: r.url });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/tenant/portal", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const [sub] = await db.select().from(coachAppSubscriptions)
        .where(eq(coachAppSubscriptions.athleteUserId, userId)).orderBy(desc(coachAppSubscriptions.updatedAt)).limit(1);
      if (!sub?.stripeCustomerId) return res.status(404).json({ message: "No plan to manage." });
      const url = await stripeSvc.createCoachAppPortal(sub.stripeCustomerId, `${origin(req)}/settings`);
      if (!url) return res.status(503).json({ message: "Billing management isn't available right now." });
      res.json({ url });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  // ── Coach ─────────────────────────────────────────────────────────────────
  async function coachCtx(req: Request, res: Response, requireEligible = true) {
    const userId = getUserId(req);
    let profile = await storage.getCoachProfile(userId);
    if (!profile && (await storage.getUserProfile(userId))?.role === "coach") {
      profile = await storage.upsertCoachProfile({ coachUserId: userId } as any);
    }
    if (!profile) { res.status(403).json({ message: "Coach account required." }); return null; }
    const eligible = WL.canWhiteLabel(profile.billingTier, profile.billingStatus);
    if (requireEligible && !eligible) {
      res.status(402).json({ code: "upgrade_required", message: "White-label apps are included with the Pro and Agency coach plans." });
      return null;
    }
    return { userId, profile, eligible, app: await appForCoach(userId) };
  }

  async function coachPayload(userId: string, profile: NonNullable<Awaited<ReturnType<typeof storage.getCoachProfile>>>) {
    const a = await appForCoach(userId);
    const plans = await db.select().from(coachAppPlans).where(eq(coachAppPlans.coachUserId, userId))
      .orderBy(asc(coachAppPlans.sortOrder), asc(coachAppPlans.priceCents));
    const subs = await db.select().from(coachAppSubscriptions).where(eq(coachAppSubscriptions.coachUserId, userId));
    const liveSubs = subs.filter((s) => WL.LIVE_SUB_STATUSES.includes(s.status));
    const planById = new Map(plans.map((p) => [p.id, p]));
    const mrrCents = liveSubs.reduce((sum, s) => {
      const p = planById.get(s.planId);
      if (!p) return sum;
      const monthly = p.interval === "year" ? p.priceCents / 12 : p.priceCents;
      return sum + Math.round(monthly * (1 - p.feeBps / 10000));
    }, 0);
    const base = wlBaseDomain();
    return {
      eligible: WL.canWhiteLabel(profile.billingTier, profile.billingStatus),
      tier: profile.billingTier,
      canRemoveCredit: WL.canRemoveCredit(profile.billingTier),
      paymentsConfigured: stripeSvc.isStripeConfigured(),
      baseDomain: base || null,
      cnameTarget: wlCnameTarget() || null,
      defaults: { appName: profile.businessName || "", logoUrl: profile.logoUrl, brandColorHex: profile.brandColorHex, tagline: profile.tagline },
      app: a ? {
        ...a,
        features: WL.normalizeFeatures(a.features),
        appUrl: appUrlFor(a),
        domainRecords: a.customDomain && a.domainVerifyToken && wlCnameTarget()
          ? WL.domainRecords(a.customDomain, wlCnameTarget(), a.domainVerifyToken) : [],
      } : null,
      plans: plans.map((p) => ({ ...p, ...WL.feeFor(profile.billingTier, p.priceCents, p.interval as WL.PlanInterval), feePercent: p.feeBps / 100 })),
      stats: { activeSubscribers: liveSubs.length, totalSubscribers: subs.length, monthlyTakeHomeCents: mrrCents },
    };
  }

  app.get("/api/coach/app", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res, false);
      if (!ctx) return;
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.put("/api/coach/app", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      const b = req.body ?? {};
      const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : undefined);
      const url = (v: unknown) => {
        if (v === null || v === "") return null;
        if (typeof v !== "string") return undefined;
        return /^(https:\/\/|\/(?!\/)|data:image\/(png|jpeg|webp);base64,)/.test(v) && v.length < 700_000 ? v : undefined;
      };
      const appName = str(b.appName, 40);
      if (b.appName !== undefined && !appName) return res.status(400).json({ message: "Your app needs a name." });
      if (b.brandColorHex !== undefined && b.brandColorHex !== null && !WL.isHexColor(b.brandColorHex)) {
        return res.status(400).json({ message: "Brand colour must be a hex colour like #E4572E." });
      }
      if (b.supportEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(b.supportEmail))) {
        return res.status(400).json({ message: "Support email doesn't look right." });
      }
      if (b.hidePoweredBy === true && !WL.canRemoveCredit(ctx.profile.billingTier)) {
        return res.status(402).json({ message: "Removing the Powered by Aithōs credit is included with the Agency plan." });
      }
      const patch: Partial<typeof coachApps.$inferInsert> = { updatedAt: new Date() };
      if (appName !== undefined) patch.appName = appName!;
      if (b.shortName !== undefined) patch.shortName = str(b.shortName, 12) ?? null;
      if (b.tagline !== undefined) patch.tagline = str(b.tagline, 80) ?? null;
      for (const k of ["logoUrl", "iconUrl"] as const) {
        if (b[k] !== undefined) {
          const v = url(b[k]);
          if (v === undefined) return res.status(400).json({ message: "Images must be an https link or an uploaded image." });
          patch[k] = v;
        }
      }
      if (b.brandColorHex !== undefined) patch.brandColorHex = b.brandColorHex ? String(b.brandColorHex).toUpperCase() : null;
      if (b.skin !== undefined) patch.skin = ["signature", "atlas", "ember", "clinic"].includes(b.skin) ? b.skin : null;
      if (b.features !== undefined) patch.features = WL.normalizeFeatures(b.features);
      if (b.supportEmail !== undefined) patch.supportEmail = str(b.supportEmail, 120) ?? null;
      if (b.hidePoweredBy !== undefined) patch.hidePoweredBy = !!b.hidePoweredBy;

      if (!ctx.app) {
        const name = patch.appName || ctx.profile.businessName;
        if (!name) return res.status(400).json({ message: "Your app needs a name." });
        await db.insert(coachApps).values({
          coachUserId: ctx.userId, appName: name,
          logoUrl: ctx.profile.logoUrl ?? null, brandColorHex: WL.isHexColor(ctx.profile.brandColorHex) ? ctx.profile.brandColorHex : null,
          tagline: ctx.profile.tagline ?? null, features: WL.defaultFeatures(),
          ...patch,
        });
      } else {
        await db.update(coachApps).set(patch).where(eq(coachApps.coachUserId, ctx.userId));
      }
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/subdomain", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      if (!ctx.app) return res.status(400).json({ message: "Save your brand first." });
      if (!wlBaseDomain()) return res.status(503).json({ message: "App addresses aren't set up on this server yet." });
      const sub = String(req.body?.subdomain ?? "").trim().toLowerCase();
      const err = WL.validateSubdomain(sub);
      if (err) return res.status(400).json({ message: err });
      const [taken] = await db.select({ c: coachApps.coachUserId }).from(coachApps).where(eq(coachApps.subdomain, sub)).limit(1);
      if (taken && taken.c !== ctx.userId) return res.status(409).json({ message: "That address is taken." });
      await db.update(coachApps).set({ subdomain: sub, updatedAt: new Date() }).where(eq(coachApps.coachUserId, ctx.userId));
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/domain", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      if (!ctx.app) return res.status(400).json({ message: "Save your brand first." });
      if (!wlCnameTarget()) return res.status(503).json({ message: "Custom domains aren't set up on this server yet." });
      const d = WL.normalizeCustomDomain(String(req.body?.domain ?? ""), wlBaseDomain());
      if (!d) return res.status(400).json({ message: "Enter a domain you own, like app.yourbrand.com." });
      const [taken] = await db.select({ c: coachApps.coachUserId }).from(coachApps).where(eq(coachApps.customDomain, d)).limit(1);
      if (taken && taken.c !== ctx.userId) return res.status(409).json({ message: "That domain is already connected to another app." });
      const token = ctx.app.customDomain === d && ctx.app.domainVerifyToken ? ctx.app.domainVerifyToken : `aithos-${crypto.randomBytes(12).toString("hex")}`;
      await db.update(coachApps).set({
        customDomain: d, domainVerifyToken: token, domainStatus: ctx.app.customDomain === d ? ctx.app.domainStatus : "pending", updatedAt: new Date(),
      }).where(eq(coachApps.coachUserId, ctx.userId));
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.delete("/api/coach/app/domain", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res, false);
      if (!ctx) return;
      await db.update(coachApps).set({ customDomain: null, domainVerifyToken: null, domainStatus: "none", updatedAt: new Date() })
        .where(eq(coachApps.coachUserId, ctx.userId));
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/domain/verify", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      const a = ctx.app;
      if (!a?.customDomain || !a.domainVerifyToken) return res.status(400).json({ message: "Add a domain first." });
      const problems: string[] = [];
      const txt = await dns.resolveTxt(`_aithos-verify.${a.customDomain}`).then((r) => r.map((x) => x.join(""))).catch(() => [] as string[]);
      if (!txt.includes(a.domainVerifyToken)) problems.push(`TXT record _aithos-verify.${a.customDomain} not found yet`);
      const target = wlCnameTarget();
      const cname = await dns.resolveCname(a.customDomain).catch(() => [] as string[]);
      if (!cname.some((c) => c.toLowerCase().replace(/\.$/, "") === target)) problems.push(`CNAME for ${a.customDomain} doesn't point to ${target} yet`);
      const verified = problems.length === 0;
      await db.update(coachApps).set({ domainStatus: verified ? "verified" : "pending", domainCheckedAt: new Date(), updatedAt: new Date() })
        .where(eq(coachApps.coachUserId, ctx.userId));
      invalidateTenantCache();
      res.json({ verified, problems, ...(await coachPayload(ctx.userId, ctx.profile)) });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/publish", isAuthenticated, async (req, res) => {
    try {
      const want = !!req.body?.published;
      const ctx = await coachCtx(req, res, want);
      if (!ctx) return;
      if (!ctx.app) return res.status(400).json({ message: "Save your brand first." });
      if (want && !appUrlFor(ctx.app)) return res.status(400).json({ message: "Choose an address for your app before publishing." });
      await db.update(coachApps).set({ published: want, updatedAt: new Date() }).where(eq(coachApps.coachUserId, ctx.userId));
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/connect", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      if (!ctx.app) return res.status(400).json({ message: "Save your brand first." });
      const user = await authStorage.getUser(ctx.userId).catch(() => undefined);
      const r = await stripeSvc.createCoachAppConnectLink({
        coachUserId: ctx.userId, email: user?.email ?? null, accountId: ctx.app.stripeAccountId,
        returnUrl: `${origin(req)}/coach/white-label?payouts=return`, refreshUrl: `${origin(req)}/coach/white-label?payouts=refresh`,
      });
      if ("error" in r) return res.status(503).json({ message: r.error });
      if (r.accountId !== ctx.app.stripeAccountId) {
        await db.update(coachApps).set({ stripeAccountId: r.accountId, updatedAt: new Date() }).where(eq(coachApps.coachUserId, ctx.userId));
      }
      res.json({ url: r.url });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/connect/refresh", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res, false);
      if (!ctx) return;
      if (ctx.app?.stripeAccountId) {
        const st = await stripeSvc.retrieveConnectStatus(ctx.app.stripeAccountId);
        if (st) {
          await db.update(coachApps).set({ chargesEnabled: st.chargesEnabled, detailsSubmitted: st.detailsSubmitted, updatedAt: new Date() })
            .where(eq(coachApps.coachUserId, ctx.userId));
          invalidateTenantCache();
        }
      }
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.post("/api/coach/app/connect/dashboard", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res, false);
      if (!ctx) return;
      const url = ctx.app?.stripeAccountId ? await stripeSvc.createConnectDashboardLink(ctx.app.stripeAccountId) : null;
      if (!url) return res.status(404).json({ message: "Finish payout setup first." });
      res.json({ url });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  function parsePlan(b: any, partial: boolean): { ok: true; v: Partial<CoachAppPlan> } | { ok: false; message: string } {
    const v: Partial<CoachAppPlan> = {};
    if (!partial || b.name !== undefined) {
      const name = typeof b.name === "string" ? b.name.trim().slice(0, 40) : "";
      if (!name) return { ok: false, message: "Give the plan a name." };
      v.name = name;
    }
    if (b.description !== undefined) v.description = typeof b.description === "string" ? b.description.trim().slice(0, 200) || null : null;
    if (!partial || b.interval !== undefined) {
      if (!["month", "year"].includes(b.interval)) return { ok: false, message: "Billing must be monthly or yearly." };
      v.interval = b.interval;
    }
    if (!partial || b.priceCents !== undefined) v.priceCents = Number(b.priceCents);
    if (!partial || b.accessLevel !== undefined) {
      if (!WL.ACCESS_LEVELS.some((l) => l.id === b.accessLevel)) return { ok: false, message: "Choose what the plan includes." };
      v.accessLevel = b.accessLevel;
    }
    if (b.active !== undefined) v.active = !!b.active;
    if (b.sortOrder !== undefined && Number.isInteger(b.sortOrder)) v.sortOrder = b.sortOrder;
    return { ok: true, v };
  }

  async function syncPrice(appName: string, coachUserId: string, plan: CoachAppPlan, tier: string): Promise<Partial<CoachAppPlan>> {
    const fee = WL.feeFor(tier, plan.priceCents, plan.interval as WL.PlanInterval);
    const out: Partial<CoachAppPlan> = { feeBps: Math.round(fee.feePercent * 100) };
    const p = await stripeSvc.createCoachAppPrice({
      coachUserId, appName, planName: plan.name, priceCents: plan.priceCents,
      interval: plan.interval as WL.PlanInterval, productId: plan.stripeProductId,
    }).catch(() => null);
    if (p) {
      await stripeSvc.archiveStripePrice(plan.stripePriceId);
      out.stripeProductId = p.productId;
      out.stripePriceId = p.priceId;
    }
    return out;
  }

  app.post("/api/coach/app/plans", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      if (!ctx.app) return res.status(400).json({ message: "Save your brand first." });
      const parsed = parsePlan(req.body ?? {}, false);
      if (!parsed.ok) return res.status(400).json({ message: parsed.message });
      const priceErr = WL.validatePlanPrice(parsed.v.priceCents!, parsed.v.interval as WL.PlanInterval);
      if (priceErr) return res.status(400).json({ message: priceErr });
      const fee = WL.feeFor(ctx.profile.billingTier, parsed.v.priceCents!, parsed.v.interval as WL.PlanInterval);
      const [row] = await db.insert(coachAppPlans).values({
        coachUserId: ctx.userId, name: parsed.v.name!, description: parsed.v.description ?? null,
        priceCents: parsed.v.priceCents!, interval: parsed.v.interval!, accessLevel: parsed.v.accessLevel!,
        feeBps: Math.round(fee.feePercent * 100),
      }).returning();
      const synced = await syncPrice(ctx.app.appName, ctx.userId, row, ctx.profile.billingTier);
      await db.update(coachAppPlans).set(synced).where(eq(coachAppPlans.id, row.id));
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.patch("/api/coach/app/plans/:id", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res);
      if (!ctx) return;
      const id = Number(req.params.id);
      const [plan] = await db.select().from(coachAppPlans).where(and(eq(coachAppPlans.id, id), eq(coachAppPlans.coachUserId, ctx.userId))).limit(1);
      if (!plan) return res.status(404).json({ message: "Plan not found." });
      const parsed = parsePlan(req.body ?? {}, true);
      if (!parsed.ok) return res.status(400).json({ message: parsed.message });
      const next = { ...plan, ...parsed.v } as CoachAppPlan;
      const priceChanged = next.priceCents !== plan.priceCents || next.interval !== plan.interval;
      if (priceChanged) {
        const priceErr = WL.validatePlanPrice(next.priceCents, next.interval as WL.PlanInterval);
        if (priceErr) return res.status(400).json({ message: priceErr });
      }
      let patch: Partial<CoachAppPlan> = parsed.v;
      // Existing subscribers keep the price they signed up at (Stripe prices are immutable).
      if (priceChanged || (!plan.stripePriceId && next.active)) {
        patch = { ...patch, ...(await syncPrice(ctx.app?.appName ?? "Coaching", ctx.userId, next, ctx.profile.billingTier)) };
      }
      await db.update(coachAppPlans).set(patch).where(eq(coachAppPlans.id, id));
      invalidateTenantCache();
      res.json(await coachPayload(ctx.userId, ctx.profile));
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.get("/api/coach/app/subscribers", isAuthenticated, async (req, res) => {
    try {
      const ctx = await coachCtx(req, res, false);
      if (!ctx) return;
      const subs = await db.select().from(coachAppSubscriptions)
        .where(eq(coachAppSubscriptions.coachUserId, ctx.userId)).orderBy(desc(coachAppSubscriptions.updatedAt)).limit(200);
      const plans = await db.select().from(coachAppPlans).where(eq(coachAppPlans.coachUserId, ctx.userId));
      const planById = new Map(plans.map((p) => [p.id, p]));
      const out = await Promise.all(subs.map(async (s) => {
        const u = await authStorage.getUser(s.athleteUserId).catch(() => undefined);
        return {
          athleteUserId: s.athleteUserId,
          name: [u?.firstName, u?.lastName].filter(Boolean).join(" ") || u?.email || "Athlete",
          plan: planById.get(s.planId)?.name ?? "—",
          status: s.status, currentPeriodEnd: s.currentPeriodEnd,
        };
      }));
      res.json(out);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });
}
