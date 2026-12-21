/**
 * A local stand-in for the language-model providers, and a second app server
 * that talks to it (Session A, 2026-12-21).
 *
 * The E2E server runs with no AI keys, so every AI surface there is in its
 * "unavailable" state, and what the app actually sends a model (the prompt)
 * was checked only by type-checking. This file starts:
 *
 *  - a stand-in on 127.0.0.1 that answers the OpenAI chat-completions API
 *    (streamed and not) and the Anthropic messages API, records every request
 *    body, and can be told to fail; and
 *  - `node dist/index.cjs` on its own port, on the same throwaway database,
 *    with both providers' base URLs pointed at the stand-in.
 *
 * No real model is called and no key is used: the providers' keys are
 * removed from the child's environment. The stand-in is a test double, so
 * this verifies the app's side of each call (prompt, parsing, failure
 * handling), never a live provider.
 *
 * Needs the production build (`npm run build`) and DATABASE_URL (the same
 * throwaway database the E2E server uses).
 */
import http from "node:http";
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";

export type ModelRequest = { provider: "openai" | "anthropic"; path: string; body: any; at: number };
/** What the stand-in replies with for a request: text, or `fail` for a 503. */
export type Responder = (req: ModelRequest) => string | { fail: true };

/** Every text the app put in a request (system prompts and messages), joined. */
export function promptText(r: ModelRequest): string {
  const parts: string[] = [];
  const push = (c: unknown) => {
    if (typeof c === "string") parts.push(c);
    else if (Array.isArray(c)) for (const b of c) push((b as { text?: unknown })?.text ?? b);
  };
  push(r.body?.system);
  for (const m of r.body?.messages ?? []) push(m?.content);
  return parts.join("\n");
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

export class ModelStandIn {
  requests: ModelRequest[] = [];
  responder: Responder = () => "Stand-in reply.";
  port = 0;
  private server?: http.Server;

  async start(): Promise<number> {
    this.port = await freePort();
    this.server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", c => { raw += c; });
      req.on("end", () => this.handle(req, res, raw));
    });
    await new Promise<void>(r => this.server!.listen(this.port, "127.0.0.1", () => r()));
    return this.port;
  }

  async stop() {
    await new Promise<void>(r => (this.server ? this.server.close(() => r()) : r()));
  }

  /** Requests whose prompt contains `marker` (an athlete's unique name, say). */
  find(marker: string): ModelRequest[] {
    return this.requests.filter(r => promptText(r).includes(marker));
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse, raw: string) {
    const url = req.url ?? "";
    let body: any = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { /* not JSON */ }
    const provider = url.endsWith("/chat/completions") ? "openai" : url.endsWith("/messages") ? "anthropic" : null;
    if (req.method !== "POST" || !provider) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: `stand-in: no route ${req.method} ${url}` } }));
      return;
    }
    const rec: ModelRequest = { provider, path: url, body, at: Date.now() };
    this.requests.push(rec);
    const out = this.responder(rec);
    if (typeof out !== "string") {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify(provider === "openai"
        ? { error: { message: "stand-in: provider unavailable", type: "server_error" } }
        : { type: "error", error: { type: "overloaded_error", message: "stand-in: provider unavailable" } }));
      return;
    }
    const model = String(body.model ?? "stand-in");
    if (provider === "openai") return this.openai(res, body, model, out);
    return this.anthropic(res, body, model, out);
  }

  private openai(res: http.ServerResponse, body: any, model: string, text: string) {
    const created = Math.floor(Date.now() / 1000);
    if (body.stream) {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      // Small chunks, so the app's streaming path (and its marker stripping) is exercised.
      for (const piece of text.match(/.{1,12}/gs) ?? []) {
        res.write(`data: ${JSON.stringify({ id: "chatcmpl-standin", object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: { content: piece }, finish_reason: null }] })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ id: "chatcmpl-standin", object: "chat.completion.chunk", created, model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
      res.end("data: [DONE]\n\n");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "chatcmpl-standin", object: "chat.completion", created, model,
      choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }));
  }

  private anthropic(res: http.ServerResponse, body: any, model: string, text: string) {
    const message = { id: "msg_standin", type: "message", role: "assistant", model, stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    if (body.stream) {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const ev = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev("message_start", { message: { ...message, content: [], stop_reason: null } });
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
      for (const piece of text.match(/.{1,12}/gs) ?? []) ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: piece } });
      ev("content_block_stop", { index: 0 });
      ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } });
      ev("message_stop", {});
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ...message, content: [{ type: "text", text }] }));
  }
}

/** Environment variables that could reach a real provider or service; never passed to the child. */
const SECRET_ENV = /KEY|SECRET|TOKEN|PASSWORD|DSN|WEBHOOK|STRIPE|TWILIO|SENDGRID|RESEND|SENTRY/i;

/**
 * Starts the app (production build) on a free port with its model providers
 * pointed at `standIn`. Returns its base URL and a stop function.
 */
export async function startAppWithStandIn(standIn: ModelStandIn): Promise<{ baseURL: string; stop: () => Promise<void>; log: () => string }> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("model stand-in specs need DATABASE_URL (the same throwaway database the E2E server uses)");
  if (/aithos\.fit/.test(dbUrl)) throw new Error("model stand-in specs must not use a production database");
  // Specs run from the repository root (npm run test:e2e).
  const entry = path.resolve(process.cwd(), "dist", "index.cjs");
  if (!fs.existsSync(entry)) throw new Error(`model stand-in specs need the production build (${entry}); run npm run build`);
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!SECRET_ENV.test(k)) env[k] = v;
  Object.assign(env, {
    DATABASE_URL: dbUrl,
    NODE_ENV: "production",
    PORT: String(port),
    SESSION_SECRET: `model-standin-session-${port}-${Date.now()}`,
    RATE_LIMIT_AUTH_PER_15MIN: "500",
    AFFILIATE_PROGRAM_ENABLED: "true",
    AI_INTEGRATIONS_OPENAI_BASE_URL: `http://127.0.0.1:${standIn.port}/v1`,
    AI_INTEGRATIONS_OPENAI_API_KEY: "stand-in-not-a-key",
    AI_INTEGRATIONS_ANTHROPIC_BASE_URL: `http://127.0.0.1:${standIn.port}`,
    AI_INTEGRATIONS_ANTHROPIC_API_KEY: "stand-in-not-a-key",
    NO_PROXY: "127.0.0.1,localhost",
    no_proxy: "127.0.0.1,localhost",
  });
  let out = "";
  const child: ChildProcess = spawn(process.execPath, [entry], { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout?.on("data", d => { out = (out + d).slice(-20_000); });
  child.stderr?.on("data", d => { out = (out + d).slice(-20_000); });
  // localhost, not 127.0.0.1: the session cookie is `secure`, and only
  // localhost counts as a secure origin over plain http.
  const baseURL = `http://localhost:${port}`;
  const deadline = Date.now() + 90_000;
  for (;;) {
    if (child.exitCode != null) throw new Error(`stand-in app exited (${child.exitCode}):\n${out}`);
    try {
      const r = await fetch(`${baseURL}/readyz`);
      if (r.ok) break;
    } catch { /* not listening yet */ }
    if (Date.now() > deadline) { child.kill("SIGTERM"); throw new Error(`stand-in app not ready in 90 s:\n${out}`); }
    await new Promise(r => setTimeout(r, 500));
  }
  return {
    baseURL,
    log: () => out,
    stop: () => new Promise<void>(resolve => {
      if (child.exitCode != null) return resolve();
      child.once("exit", () => resolve());
      child.kill("SIGTERM");
      setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 5_000).unref();
    }),
  };
}
