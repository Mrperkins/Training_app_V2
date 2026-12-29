/**
 * No route answers a server error with the error's own text (2026-12-29).
 *
 * Until then about 420 catch blocks in server/*.ts answered
 * `res.status(500).json({ message: e.message })`, so a driver error (a table,
 * a constraint, a value), a provider's reply or a config message reached the
 * client. They now call `sendRouteError` (server/http-errors.ts). This test
 * reads every server source file and fails on a 5xx answer built from an
 * error, so a new route can't bring the pattern back.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "server");

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return sources(p);
    return /\.ts$/.test(d.name) && !/\.test\.ts$/.test(d.name) ? [p] : [];
  });
}

/** The status expression and the body of each `.status(<expr>).json(<body>` on one line. */
const ANSWER = /\.status\(([^()]*(?:\([^()]*\)[^()]*)*)\)\.json\((.*)$/;
// A body that carries an error's text: the `.message` of a caught error
// (`e`, `err`, `error`, `txErr`, `(e as Error)`), `String(err)`, or a bare
// `msg`/`message`/`err` variable. A service result's own `.message` (Stripe
// checkout's `r.message`, a fixed line or `stripeFailure`) is not an error.
const LEAK = /(?<!parsed\.)\b(e|err|error|ex|Error|\w+Err|\w+Error)\)?\??\.message\b|String\(\s*(e|err|error)\s*\)|[{,]\s*(message|error)\s*[,}]|:\s*(msg|e|err|error)\s*[,}]/;

export function leaks(line: string): boolean {
  const m = ANSWER.exec(line);
  if (!m) return false;
  const status = m[1].trim();
  // A computed status (`res.status(status)`) can be a 500: it counts too.
  const serverStatus = /^5\d\d$/.test(status) || !/^\d+$/.test(status);
  return serverStatus && LEAK.test(m[2]);
}

test("the guard recognises the old pattern and its variants", () => {
  for (const bad of [
    `res.status(500).json({ message: e.message });`,
    `} catch (e: any) { res.status(500).json({ message: e.message }); }`,
    `res.status(500).json({ message: e instanceof Error ? e.message : "Failed" });`,
    `res.status(500).json({ message: e?.message || "Failed to load" });`,
    `res.status(502).json({ error: err.message });`,
    `res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });`,
    `res.status(500).json({ message: msg });`,
    `res.status(502).json({ message });`,
    `res.status(e.message.includes("must be") ? 400 : 500).json({ message: e.message });`,
    `return res.status(503).json({ ok: false, error: (e as Error).message });`,
    `res.status(status).json({ message: e?.message || "Failed" });`,
  ]) assert.equal(leaks(bad), true, bad);
  for (const ok of [
    `sendRouteError(req, res, e, "Failed");`,
    `res.status(500).json({ message: "Failed to load timeline" });`,
    `res.status(400).json({ message: parsed.error.message });`,
    `res.status(400).json({ message: e.message });`, // a 4xx catch-all: tracked separately
    `res.status(503).json({ ok: false, error: "not ready" });`,
    `if (!result.ok) return res.status(result.status).json({ message: result.message });`,
    `if (!r.url) return res.status(502).json({ message: r.message || "Couldn't open checkout." });`,
  ]) assert.equal(leaks(ok), false, ok);
});

test("no server source answers a 5xx with an error's text", () => {
  const found: string[] = [];
  for (const file of sources(ROOT)) {
    fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (leaks(line)) found.push(`${path.relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], `5xx answers built from an error (use sendRouteError):\n${found.join("\n")}`);
});

/*
 * Session B 2026-12-29, on #95. The rule above reads `.status(5xx).json(...)`
 * lines only. A caught error's text also reached clients another way: put in
 * a result object a route answers (`return { error: e.message }` from a Stripe
 * Connect link, answered 503), interpolated into a 429's message (the
 * overage-billing failure), or stored in a row a screen prints (a failed form
 * audit's `failureReason`: "No Claude API key is set (ANTHROPIC_API_KEY)" on
 * the coach's Form screen; an affiliate's failed payout). This rule flags a
 * caught error's `.message` used as an object property or interpolated into a
 * string, outside a log line, a throw or a 4xx answer (the 4xx catch-alls are
 * tracked separately in DEVELOPMENT_STATE.md).
 */
const ERR_TEXT = String.raw`(?:\b(?:e|err|error|ex|\w+Err)|\(\s*(?:e|err|error)\s+as\s+\w+\s*\))\)?\??\.message\b`;
// A template assigned (`=` or `:`) with the error in it; a log call's own
// continuation lines start with the backtick and are not assignments.
const INTERPOLATED = new RegExp(String.raw`[=:]\s*\`[^\`]*\$\{[^}]*` + ERR_TEXT);
const AS_PROPERTY = new RegExp(String.raw`\b(?:message|error|failureReason|reason|note|smsError|detail)\s*:\s*[^,}]*` + ERR_TEXT);
const NOT_A_RESULT = /console\.|\blog\(|logger\.|\bthrow\b|\.status\(4\d\d\)|^\s*(\/\/|\*)/;

export function carriesErrorText(line: string): boolean {
  return !NOT_A_RESULT.test(line) && (INTERPOLATED.test(line) || AS_PROPERTY.test(line));
}

/**
 * Known sites, each logged in DEVELOPMENT_STATE.md for a later slice. The test
 * below fails if one disappears, so the list can only shrink on purpose.
 *   - commitment settlements: ops audit notes and a sweep result (not answered
 *     by a route today; whether athletes see the note is unchecked);
 *   - the import SMS error: stored on the coach's import row (Twilio's text,
 *     which can name the number that failed);
 *   - the AI batch helper's progress event;
 *   - a wearable connection's `lastError` (the provider's token-endpoint text;
 *     wearables are off until launch).
 */
const KNOWN = [
  "commitment-contract-service.ts: note: `refund failed: ${e?.message",
  "commitment-contract-service.ts: reason: `refund error: ${e?.message}`",
  "commitment-contract-service.ts: threw: ${e.message?.slice(0, 200)}",
  "import-service.ts: error: e instanceof Error ? e.message : String(e)",
  "replit_integrations/batch/utils.ts: error: error instanceof Error ? error.message",
  "wearables-service.ts: const err = `token refresh failed: ${(e as Error).message}`",
];
// `HttpError` exists to carry its message to the client.
const DEFINES_HTTP_ERROR = "http-errors.ts";

test("the second rule recognises error text in a result, a stored row or a message", () => {
  for (const bad of [
    `return { url: null, configured: false, message: e.message };`,
    `return { error: e.message || "Couldn't start payout setup." };`,
    `failureReason: (err as Error).message?.slice(0, 200) ?? "analysis error",`,
    `failureReason: e.message?.slice(0, 500),`,
    "message: `Limit reached and overage billing failed: ${e.message}`,",
  ]) assert.equal(carriesErrorText(bad), true, bad);
  for (const ok of [
    `return { error: stripeFailure(e) };`,
    `failureReason: FORM_AUDIT_FAILED,`,
    "message: `Limit reached and overage billing failed: ${stripeFailure(e)}`,",
    "log(`affiliate: payout failed for ${a.id}: ${e.message}`, \"affiliate\");",
    `console.error("[x] failed", e.message);`,
    `res.status(400).json({ message: e.message });`,
    `if (!parsed.success) return res.status(400).json({ message: parsed.error.message });`,
  ]) assert.equal(carriesErrorText(ok), false, ok);
});

test("no server source puts a caught error's text in a result, a stored row or a message", () => {
  const found: string[] = [];
  const known = new Set<string>();
  for (const file of sources(ROOT)) {
    const rel = path.relative(ROOT, file);
    if (rel === DEFINES_HTTP_ERROR) continue;
    fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (!carriesErrorText(line)) return;
      const k = KNOWN.find((entry) => {
        const [f, snippet] = entry.split(/: (.*)/s);
        return f === rel && line.includes(snippet);
      });
      if (k) known.add(k);
      else found.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], `error text in a result or stored row (use a fixed line, stripeFailure or HttpError):\n${found.join("\n")}`);
  assert.deepEqual(KNOWN.filter((k) => !known.has(k)), [], "a KNOWN site is gone: remove it from the list");
});
