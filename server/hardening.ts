/**
 * server/hardening.ts
 *
 * Launch hardening: security headers, request rate limits, and a per-user
 * daily quota on the endpoints that call paid AI providers.
 *
 * Limits are per Cloud Run instance (in-memory). That bounds abuse and
 * runaway cost per instance, which is the goal here; a shared store
 * (Redis/Postgres) is the upgrade path if the fleet scales out.
 */
import type { Express, Request, Response, NextFunction } from "express";
import helmet from "helmet";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

// Endpoints that spend AI-provider money. Matched against `${method} ${path}`.
const AI_ROUTES: RegExp[] = [
  /^POST \/api\/workout\/chat$/,
  /^POST \/api\/cardio\/generate-plan$/,
  /^POST \/api\/progress-photos\/[^/]+\/analyze$/,
  /^POST \/api\/ai-program\/generate$/,
  /^POST \/api\/rehab-program\/generate$/,
  /^POST \/api\/nutrition\/photo-analyze$/,
  /^POST \/api\/video-coach\/analyze$/,
  /^POST \/api\/form-audits$/,
  /^POST \/api\/me\/daily-read$/,
  /^POST \/api\/recovery\/chat$/,
  /^POST \/api\/coach-agent\/(message|realtime\/session|transcribe)$/,
  /^POST \/api\/programs\/import(-document)?$/,
  /^POST \/api\/coach\/clients\/[^/]+\/ai-report$/,
  /^POST \/api\/coach\/briefing\/regenerate$/,
];

const userIdOf = (req: Request): string | null => (req as any).user?.claims?.sub ?? null;

/** Security headers + IP rate limits. Call before registerRoutes. */
export function applyHardening(app: Express) {
  app.use(
    helmet({
      // The SPA relies on inline styles, Google Fonts and third-party embeds;
      // a CSP needs its own tuned rollout, so it stays off here.
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );

  const json429 = (message: string) => (_req: Request, res: Response) =>
    res.status(429).json({ message });

  // Credential endpoints: slow brute force / credential stuffing / signup spam.
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: num(process.env.RATE_LIMIT_AUTH_PER_15MIN, 30),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(req.ip ?? ""),
    handler: json429("Too many attempts. Please wait a few minutes and try again."),
  });
  app.use(
    [
      "/api/auth/login", "/api/auth/register", "/api/auth/magic-link",
      "/api/auth/forgot-password", "/api/auth/reset-password",
      "/api/auth/confirm-email", "/api/auth/send-confirmation", "/api/auth/restore",
      "/api/auth/google", "/api/login", "/api/callback",
    ],
    authLimiter,
  );

  // Coarse per-IP ceiling that runs BEFORE session lookup and auth, so an
  // unauthenticated flood (junk cookies, OIDC callbacks, public endpoints)
  // can't hammer the session store or the pre-auth routes. Deliberately
  // generous — a gym or carrier NAT shares one IP — the real per-athlete
  // budget is applyApiRateLimit, mounted after auth.
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: num(process.env.RATE_LIMIT_IP_PER_MIN, 2400),
      standardHeaders: "draft-7",
      legacyHeaders: false,
      keyGenerator: (req) => `ip:${ipKeyGenerator(req.ip ?? "")}`,
      skip: (req) => req.originalUrl.startsWith("/api/stripe/webhook"),
      handler: json429("Too many requests from this network. Please retry in a minute."),
    }),
  );
}

/**
 * Everything else under /api: a generous ceiling that only catches abuse,
 * keyed per signed-in user. Mount AFTER setupAuth — it used to run before
 * auth, so `req.user` was never set and every athlete behind one IP (gym
 * Wi-Fi, carrier NAT) shared a single 600 req/min budget.
 */
export function applyApiRateLimit(app: Express) {
  const json429 = (message: string) => (_req: Request, res: Response) =>
    res.status(429).json({ message });
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: num(process.env.RATE_LIMIT_API_PER_MIN, 600),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => {
      const uid = userIdOf(req);
      return uid ? `u:${uid}` : `ip:${ipKeyGenerator(req.ip ?? "")}`;
    },
    skip: (req) => req.path === "/stripe/webhook" || req.originalUrl.startsWith("/api/stripe/webhook"),
    handler: json429("You're going a little fast. Please slow down and retry in a moment."),
  });
  app.use("/api", apiLimiter);
}

const aiBursts = new Map<string, number[]>();

/**
 * Burst guard on AI endpoints: at most AI_BURST_LIMIT requests per
 * AI_BURST_WINDOW_SEC per user (per instance). This only stops scripts and
 * runaway loops; the real budget is the credit meter in ai-meter.ts (daily +
 * weekly allowances and purchased credits). Mount AFTER setupAuth.
 */
export function applyAiQuota(app: Express) {
  const cap = num(process.env.AI_BURST_LIMIT, 20);
  const windowMs = num(process.env.AI_BURST_WINDOW_SEC, 300) * 1000;
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!AI_ROUTES.some((r) => r.test(`${req.method} ${req.path}`))) return next();
    const who = userIdOf(req) ?? `ip:${ipKeyGenerator(req.ip ?? "")}`;
    const now = Date.now();
    const recent = (aiBursts.get(who) ?? []).filter((t) => t > now - windowMs);
    if (recent.length >= cap) {
      res.setHeader("Retry-After", String(Math.ceil((recent[0] + windowMs - now) / 1000)));
      return res.status(429).json({
        message: "That's a lot of AI requests in a few minutes. Give it a moment and try again.",
        code: "ai_burst_limit",
      });
    }
    recent.push(now);
    aiBursts.set(who, recent);
    if (aiBursts.size > 50_000) {
      for (const [k, v] of aiBursts) if (!v.some((t) => t > now - windowMs)) aiBursts.delete(k);
    }
    next();
  });
}
