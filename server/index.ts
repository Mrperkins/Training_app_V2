/**
 * server/index.ts
 *
 * HTTP server entrypoint. Wires Express, registers all route modules, runs idempotent migrations, seeds the dev user, and starts background schedulers (readiness, wearables, alerts, billing dunning, etc).
 */

import { WEARABLES_ENABLED } from "@shared/features";
import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import compression from "compression";
import { reportError } from "./error-report";
import { applyHardening } from "./hardening";
import { serveStatic } from "./static";
import { createServer } from "http";
import { pool } from "./db";
// Task #299 + #300 — Static import so all seven pathway graphs are
// registered at module evaluation, BEFORE any route or scheduler can
// invoke evaluateUser(). With an async import inside the listen
// callback, very early requests (or the boot-time scheduler kick-off)
// could briefly hit getPathwayGraph() before the registry was
// populated, falling back to the default graph behavior. Importing for
// side effect only — registration happens at top-level in each pathway
// file under server/state-machine/pathways/*.
import "./state-machine/pathways";

const app = express();
const httpServer = createServer(app);

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

// Text responses go out compressed (the app's code is about a quarter of the
// size). Live streams are left alone: compression would hold their events back.
app.use(compression({
  filter: (req, res) => !String(res.getHeader("Content-Type") ?? "").includes("event-stream") && compression.filter(req, res),
}));

app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));
export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      // Response bodies carry athletes' health data (biometrics, food logs,
      // pain reports, chat). Never write them to production logs — only the
      // error message on failures. Full bodies stay available in development.
      if (capturedJsonResponse) {
        if (process.env.NODE_ENV !== "production") {
          logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
        } else if (res.statusCode >= 400 && typeof capturedJsonResponse.message === "string") {
          logLine += ` :: ${capturedJsonResponse.message.slice(0, 200)}`;
        }
      }

      log(logLine);
      // 503 is the app saying "not set up" or "starting", not a fault.
      if (res.statusCode >= 500 && res.statusCode !== 503) {
        const route = typeof req.route?.path === "string" ? req.route.path : path;
        const said = typeof capturedJsonResponse?.message === "string" ? capturedJsonResponse.message : `HTTP ${res.statusCode}`;
        reportError(new Error(said), { service: "server", at: `${req.method} ${route}` });
      }
    }
  });

  next();
});

process.on("unhandledRejection", (e) => { reportError(e, { service: "server", at: "unhandled rejection" }); });
process.on("uncaughtException", (e) => {
  reportError(e, { service: "server", at: "uncaught exception" });
  // State is unknown after this: exit, and Cloud Run starts a clean copy.
  setTimeout(() => process.exit(1), 200);
});

(async () => {
  // Boot state machine: the port is bound BEFORE the heavy boot path
  // (migrations, seed, route registration) runs, so Cloud Run's startup
  // probe and the Cloud Build smoke test can reach the process while it
  // boots. /healthz = liveness (process up + DB reachable). /readyz =
  // readiness (boot complete + DB reachable) — stays 503 until the boot
  // path finishes, and permanently 503 if boot failed, so the deploy
  // pipeline never promotes a revision that can't actually serve.
  let bootState: "booting" | "ready" | "failed" = "booting";
  let bootErrorMessage: string | null = null;

  const dbHealthCheck = async (res: Response) => {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        pool.query("SELECT 1"),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("db ping timeout")), 1500);
        }),
      ]);
      if (timer) clearTimeout(timer);
      res.status(200).json({ ok: true });
    } catch (e) {
      if (timer) clearTimeout(timer);
      res.status(503).json({ ok: false, error: (e as Error).message });
    }
  };
  app.get("/healthz", (_req, res) => { void dbHealthCheck(res); });
  app.get("/readyz", (_req, res) => {
    if (bootState !== "ready") {
      res.status(503).json({ ok: false, state: bootState, ...(bootErrorMessage ? { error: bootErrorMessage } : {}) });
      return;
    }
    void dbHealthCheck(res);
  });

  // Boot gate: registered before every app route, so while the boot path
  // is still running (or has failed) all non-health traffic gets an
  // honest 503 instead of hanging or hitting half-registered routes.
  app.use((_req, res, next) => {
    if (bootState === "ready") return next();
    res.set("Retry-After", "2");
    res.status(503).json({
      message: bootState === "failed" ? "server boot failed — see logs" : "server is starting",
    });
  });

  // Bind the port FIRST. Everything heavy happens after the socket is
  // listening, so Cloud Run startup probes pass immediately and a slow
  // migration/seed can't make the smoke test see a dead port.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => log(`listening on port ${port} (boot continuing in background)`),
  );

  try {
    if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
      // Without it express-session 500s every session-backed request while
      // /healthz still looks fine — fail readiness loudly instead.
      throw new Error(
        "SESSION_SECRET is required in production. Create it in Secret Manager and wire it into the Cloud Run deploy via --update-secrets (see cloudbuild.yaml / FOUNDER_CHECKLIST.md).",
      );
    }

    // Surface which integrations are configured vs degraded at boot (warns in prod).
    const { logEnvStatus } = await import("./env-check");
    logEnvStatus();

    applyHardening(app);
    await registerRoutes(httpServer, app);

    // Unknown API paths must not fall through to the SPA's index.html (a
    // 200 HTML page that clients then fail to parse as JSON).
    app.use("/api", (_req: Request, res: Response) => {
      res.status(404).json({ message: "Not found" });
    });

    const { clientDataError } = await import("./http-errors");
    app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
      // A value the database refused is the request's fault: 400, not 500.
      const refused = !err.status && !err.statusCode ? clientDataError(err) : null;
      if (refused) {
        console.warn(`Refused value (${refused.message})`);
        if (res.headersSent) return next(err);
        return res.status(refused.status).json({ message: refused.message });
      }
      const status = err.status || err.statusCode || 500;
      const message = err.message || "Internal Server Error";

      console.error("Internal Server Error:", err);

      if (res.headersSent) {
        return next(err);
      }

      return res.status(status).json({ message });
    });

    // importantly only setup vite in development and after
    // setting up all the other routes so the catch-all route
    // doesn't interfere with the other routes
    if (process.env.NODE_ENV === "production") {
      serveStatic(app);
    } else {
      const { setupVite } = await import("./vite");
      await setupVite(httpServer, app);
    }

    bootState = "ready";
    log(`boot complete — serving on port ${port}`);

    // Schedulers are staggered to avoid competing for DB connections during
    // the cold-start window when Cloud SQL is accepting new connections.
    // Tier 0 (immediate): lightweight pollers that need to start right away.
    if (WEARABLES_ENABLED) import("./wearables-service").then(m => m.startWearablePoller()).catch(e => log(`wearables bootstrap failed: ${e.message}`));
    import("./supplement-correlation").then(m => m.startSupplementCorrelationScheduler(7 * 24 * 60 * 60 * 1000)).catch(e => log(`supplement-correlation bootstrap failed: ${e.message}`));
    import("./session-reminder-scheduler").then(m => m.startSessionReminderScheduler()).catch(e => log(`session-reminder bootstrap failed: ${e.message}`));
    // Boot-time backfill: promote affiliates whose user is currently
    // paid to vetted=true so they jump to the Platinum tier floor.
    // Runs once per process, bounded to 2k rows, fully idempotent.
    import("./affiliate-service").then(m => m.runPaidFloorBackfill()).catch(e => log(`affiliate paid-floor backfill failed: ${e.message}`));

    // Tier 1 (30s): billing and settlements — depend on DB but not on seed data.
    setTimeout(() => {
      // Erases accounts deleted more than 30 days ago.
      import("./account-deletion").then(m => m.startAccountPurgeScheduler()).catch(e => log(`account-purge bootstrap failed: ${e.message}`));
      import("./stripe-service").then(m => m.startDunningScheduler()).catch(e => log(`dunning bootstrap failed: ${e.message}`));
      import("./affiliate-service").then(m => m.startAffiliatePayoutScheduler()).catch(e => log(`affiliate bootstrap failed: ${e.message}`));
      // Task #419 — Commitment Contract daily settlement sweep.
      import("./commitment-contract-service").then(m => m.startCommitmentSettlementScheduler()).catch(e => log(`commitment-settlement bootstrap failed: ${e.message}`));
    }, 30_000);

    // Tier 2 (60s): AI inbox, state machine, daily synthesis — depend on seeded catalog.
    setTimeout(() => {
      // Task #396 — AI Notifications Inbox sweep
      import("./ai-notifications").then(m => m.startAiNotificationsScheduler()).catch(e => log(`ai-notifications bootstrap failed: ${e.message}`));
      // Task #299 — Dynamic-programming state machine scheduler. Pathway
      // graphs are registered via the top-level static import above.
      import("./state-machine/scheduler")
        .then(m => m.startScheduler())
        .catch(e => log(`state-machine bootstrap failed: ${e.message}`));
      // Unified Daily Synthesis — precompute the fused cross-domain plan for
      // every athlete daily so the dashboard + coach roster read a warm row.
      import("./daily-synthesis-service").then(m => m.startDailySynthesisScheduler()).catch(e => log(`daily-synthesis bootstrap failed: ${e.message}`));
    }, 60_000);

    // Tier 3 (90s): progression engine — reads programs + exercise catalog.
    setTimeout(() => {
      import("./progression-engine").then(m => m.startProgressionEngineScheduler()).catch(e => log(`progression-engine bootstrap failed: ${e.message}`));
    }, 90_000);

    // Tier 4 (120s): coach alert engine — reads entire roster; most expensive startup.
    setTimeout(() => {
      import("./coach-alert-engine").then(m => m.startAlertEngineScheduler()).catch(e => log(`alert-engine bootstrap failed: ${e.message}`));
    }, 120_000);

    // Tier 5 (150s): readiness auto-deload — last to start; reads 35d of workout logs.
    // Task #280 — Daily HRV × ACWR auto-deload scan. Skipped under NODE_ENV=test.
    setTimeout(() => {
      import("./readiness-engine").then(m => m.startReadinessAutoDeloadScheduler()).catch(e => log(`readiness-auto-deload bootstrap failed: ${e.message}`));
    }, 150_000);
  } catch (e) {
    // Keep the process alive: /healthz stays truthful about liveness, the
    // gate 503s traffic, /readyz reports the failure, and the deploy
    // pipeline's smoke test refuses to promote this revision.
    bootState = "failed";
    bootErrorMessage = (e as Error).message;
    console.error("FATAL: server boot failed — refusing readiness. Cause:", e);
  }

  // Graceful shutdown for Cloud Run (task #439). Cloud Run sends SIGTERM
  // before stopping a revision and gives the container ~10s to exit before
  // SIGKILL. We stop accepting new connections, drain the pg pool, and
  // exit so in-flight requests finish cleanly without leaking sockets to
  // Cloud SQL.
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(`received ${signal} — shutting down gracefully`);
    const forceExitTimer = setTimeout(() => {
      log("graceful shutdown timed out after 9s — forcing exit");
      process.exit(1);
    }, 9000);
    forceExitTimer.unref();
    httpServer.close(async () => {
      try {
        await pool.end();
      } catch (e) {
        log(`pool.end() failed during shutdown: ${(e as Error).message}`);
      }
      clearTimeout(forceExitTimer);
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
})();
