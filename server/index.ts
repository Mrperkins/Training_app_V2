/**
 * server/index.ts
 *
 * HTTP server entrypoint. Wires Express, registers all route modules, runs idempotent migrations, seeds the dev user, and starts background schedulers (readiness, wearables, alerts, billing dunning, etc).
 */

import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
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
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  // Cloud Run health checks (task #439). Mounted BEFORE registerRoutes so
  // they keep responding even while the heavy boot path (migrations,
  // seed, scheduler bootstrap) is still running. Both endpoints do a
  // bounded DB ping with a 1.5s deadline — fast enough that liveness
  // probes don't stall behind a slow query, but real enough to catch
  // a Cloud SQL outage. /readyz is a documented alias for /healthz so
  // existing infra (k8s-style probes, smoke tests) keeps working.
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
  app.get("/readyz", (_req, res) => { void dbHealthCheck(res); });

  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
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

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
      // Schedulers are staggered to avoid competing for DB connections during the
      // cold-start window when Cloud SQL is accepting new connections.
      // Tier 0 (immediate): lightweight pollers that need to start right away.
      import("./wearables-service").then(m => m.startWearablePoller()).catch(e => log(`wearables bootstrap failed: ${e.message}`));
      import("./supplement-correlation").then(m => m.startSupplementCorrelationScheduler(7 * 24 * 60 * 60 * 1000)).catch(e => log(`supplement-correlation bootstrap failed: ${e.message}`));
      import("./session-reminder-scheduler").then(m => m.startSessionReminderScheduler()).catch(e => log(`session-reminder bootstrap failed: ${e.message}`));
      // Boot-time backfill: promote affiliates whose user is currently
      // paid to vetted=true so they jump to the Platinum tier floor.
      // Runs once per process, bounded to 2k rows, fully idempotent.
      import("./affiliate-service").then(m => m.runPaidFloorBackfill()).catch(e => log(`affiliate paid-floor backfill failed: ${e.message}`));

      // Tier 1 (30s): billing and state machine — depend on DB but not on seed data.
      setTimeout(() => {
        import("./stripe-service").then(m => m.startDunningScheduler()).catch(e => log(`dunning bootstrap failed: ${e.message}`));
        import("./affiliate-service").then(m => m.startAffiliatePayoutScheduler()).catch(e => log(`affiliate bootstrap failed: ${e.message}`));
        import("./commitment-contract-service").then(m => m.startCommitmentSettlementScheduler()).catch(e => log(`commitment-settlement bootstrap failed: ${e.message}`));
      }, 30_000);

      // Tier 2 (60s): AI inbox and state machine — depend on seeded exercise catalog.
      setTimeout(() => {
        // Task #396 — AI Notifications Inbox sweep
        import("./ai-notifications").then(m => m.startAiNotificationsScheduler()).catch(e => log(`ai-notifications bootstrap failed: ${e.message}`));
        // Task #299 — Dynamic-programming state machine scheduler.
        import("./state-machine/scheduler")
          .then(m => m.startScheduler())
          .catch(e => log(`state-machine bootstrap failed: ${e.message}`));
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
    },
  );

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
