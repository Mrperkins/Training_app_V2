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
