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
  app.use(["/api/auth/login", "/api/auth/register", "/api/auth/magic-link", "/api/auth/forgot-password"], authLimiter);

  // Everything else under /api: generous ceiling that only catches abuse.
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    limit: num(process.env.RATE_LIMIT_API_PER_MIN, 600),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => userIdOf(req) ?? ipKeyGenerator(req.ip ?? ""),
    skip: (req) => req.path === "/stripe/webhook" || req.originalUrl.startsWith("/api/stripe/webhook"),
    handler: json429("You're going a little fast. Please slow down and retry in a moment."),
  });
  app.use("/api", apiLimiter);
}

const aiCounts = new Map<string, { day: string; n: number }>();

/**
 * Per-user daily cap on AI endpoints. Must be mounted AFTER setupAuth so
 * req.user is populated. Falls back to IP for unauthenticated callers.
 */
export function applyAiQuota(app: Express) {
  const cap = num(process.env.AI_DAILY_LIMIT_PER_USER, 60);
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!AI_ROUTES.some((r) => r.test(`${req.method} ${req.path}`))) return next();
    const who = userIdOf(req) ?? `ip:${ipKeyGenerator(req.ip ?? "")}`;
    const day = new Date().toISOString().slice(0, 10);
    const cur = aiCounts.get(who);
    const n = cur && cur.day === day ? cur.n + 1 : 1;
    if (n > cap) {
      res.setHeader("Retry-After", "3600");
      return res.status(429).json({
        message: `You've reached today's AI usage limit (${cap} requests). It resets tomorrow.`,
        code: "ai_daily_limit",
      });
    }
    aiCounts.set(who, { day, n });
    if (aiCounts.size > 50_000) {
      for (const [k, v] of aiCounts) if (v.day !== day) aiCounts.delete(k);
    }
    next();
  });
}
