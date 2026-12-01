import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AddressInfo } from "node:net";
import { applyHardening, applyAiQuota, applyApiRateLimit } from "../server/hardening";

async function boot(env: Record<string, string>) {
  Object.assign(process.env, env);
  const app = express();
  applyHardening(app);
  app.use((req, _res, next) => { (req as any).user = { claims: { sub: "u1" } }; next(); });
  applyAiQuota(app);
  app.post("/api/ai-program/generate", (_q, r) => r.json({ ok: true }));
  app.post("/api/auth/login", (_q, r) => r.status(401).json({}));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => { server.close(); (server as any).closeAllConnections?.(); } };
}

test("sets security headers", async () => {
  const s = await boot({});
  const r = await fetch(`${s.base}/api/auth/login`, { method: "POST" });
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(r.headers.get("strict-transport-security"));
  s.close();
});

test("AI endpoints stop at the per-user burst cap", async () => {
  const s = await boot({ AI_BURST_LIMIT: "3" });
  const codes: number[] = [];
  for (let i = 0; i < 5; i++) codes.push((await fetch(`${s.base}/api/ai-program/generate`, { method: "POST" })).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  s.close();
});

test("login attempts are throttled", async () => {
  const s = await boot({ RATE_LIMIT_AUTH_PER_15MIN: "4" });
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await fetch(`${s.base}/api/auth/login`, { method: "POST" })).status);
  assert.deepEqual(codes, [401, 401, 401, 401, 429, 429]);
  s.close();
});

test("general API limit is per signed-in user, not per shared IP", async () => {
  process.env.RATE_LIMIT_API_PER_MIN = "3";
  const app = express();
  applyHardening(app);
  // Auth runs before the API limiter, as in registerRoutes.
  app.use((req, _res, next) => { (req as any).user = { claims: { sub: String(req.headers["x-user"]) } }; next(); });
  applyApiRateLimit(app);
  app.get("/api/ping", (_q, r) => r.json({ ok: true }));
  const server = app.listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const hit = (u: string) => fetch(`${base}/api/ping`, { headers: { "x-user": u } }).then(r => r.status);
  const a = [await hit("a"), await hit("a"), await hit("a"), await hit("a")];
  const b = await hit("b"); // same IP, different athlete: own budget
  assert.deepEqual(a, [200, 200, 200, 429]);
  assert.equal(b, 200);
  server.close(); (server as any).closeAllConnections?.();
  delete process.env.RATE_LIMIT_API_PER_MIN;
});
