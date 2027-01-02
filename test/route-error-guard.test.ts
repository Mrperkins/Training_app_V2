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
    `res.status(400).json({ message: e.message });`, // a 4xx catch-all: the third rule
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
 * string, outside a log line, a throw or a 4xx answer (the third rule, below,
 * reads 4xx answers).
 */
const ERR_TEXT = String.raw`(?:\b(?:e|err|error|ex|\w+Err)|\(\s*(?:e|err|error)\s+as\s+\w+\s*\))\)?\??\.message\b`;
// A template assigned (`=` or `:`) with the error in it; a log call's own
// continuation lines start with the backtick and are not assignments.
const INTERPOLATED = new RegExp(String.raw`[=:]\s*\`[^\`]*\$\{[^}]*` + ERR_TEXT);
const AS_PROPERTY = new RegExp(String.raw`\b(?:message|error|failureReason|reason|note|smsError|detail|lastError)\s*:\s*[^,}]*` + ERR_TEXT);
const NOT_A_RESULT = /console\.|\blog\(|logger\.|\bthrow\b|\.status\(4\d\d\)|^\s*(\/\/|\*)/;

export function carriesErrorText(line: string): boolean {
  return !NOT_A_RESULT.test(line) && (INTERPOLATED.test(line) || AS_PROPERTY.test(line));
}

/**
 * Known sites, each logged in DEVELOPMENT_STATE.md for a later slice. The test
 * below fails if one disappears, so the list can only shrink on purpose. It is
 * empty since 2027-01-02: commitment settlement notes store Stripe's type and
 * code (`stripeCode`), the AI batch helper's progress event a fixed line, and
 * a wearable connection's `lastError` a sentence (`syncFailure`).
 */
const KNOWN: string[] = [];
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

/*
 * 2026-12-30 (Session B's next-for-A 1). 35 catch blocks answered
 * `400 { message: e.message }` for anything they caught, and four more built
 * `{ message }` from the error a line above. A thrown validation message
 * reached her that way, but so did everything else: a lab report or program
 * document uploaded with no AI key answered 400 "No Claude API key is set
 * (ANTHROPIC_API_KEY)" and the upload toast printed it; a driver error, a
 * provider's reply or a library's parse error would have gone the same way.
 * Messages written for her are now `HttpError`s at the throw site and the
 * catch blocks call `sendRouteError`. This rule fails on a 4xx answer built
 * from a caught error's text: on the line itself, or through a `message`/`msg`
 * variable assigned from one in the three lines above. `parsed.error.message`
 * (a `safeParse` result, not a caught error) is not flagged.
 */
const CAUGHT_TEXT = new RegExp(ERR_TEXT + String.raw`|String\(\s*(?:e|err|error)\s*\)`);
const VIA_VARIABLE = /[{,]\s*(?:message|error)\s*[,}]|:\s*(?:msg|message|errMsg)\s*[,}]/;
const ASSIGNED_FROM_ERROR = new RegExp(String.raw`\b(?:const|let)\s+(?:msg|message|errMsg)\s*=.*(?:` + ERR_TEXT + String.raw`)`);

export function clientErrorFromCaught(lines: string[], i: number): boolean {
  const m = ANSWER.exec(lines[i]);
  if (!m || !/^4\d\d$/.test(m[1].trim())) return false;
  const body = m[2].replace(/\bparsed\.error\.message\b/g, "");
  if (CAUGHT_TEXT.test(body)) return true;
  if (!VIA_VARIABLE.test(body)) return false;
  return lines.slice(Math.max(0, i - 3), i).some((l) => ASSIGNED_FROM_ERROR.test(l));
}

test("the third rule recognises a 4xx answer built from a caught error", () => {
  const one = (line: string) => clientErrorFromCaught([line], 0);
  for (const bad of [
    `res.status(400).json({ message: e.message });`,
    `} catch (e: any) { res.status(400).json({ message: e.message }); }`,
    `res.status(400).json({ message: e?.message || "Failed to extract lab report." });`,
    `res.status(400).json({ message: e?.message ?? "Failed" });`,
    `return res.status(409).json({ message: txErr?.message || "Bulk update failed" });`,
    `res.status(422).json({ error: (err as Error).message });`,
    `res.status(400).json({ message: String(e) });`,
  ]) assert.equal(one(bad), true, bad);
  assert.equal(clientErrorFromCaught([
    `} catch (err: unknown) {`,
    `  const message = err instanceof Error ? err.message : "Failed to resolve proposal";`,
    `  res.status(400).json({ message });`,
  ], 2), true);
  assert.equal(clientErrorFromCaught([
    `  const msg = e instanceof Error ? e.message : "Preview failed";`,
    `  res.status(400).json({ message: msg });`,
  ], 1), true);
  for (const ok of [
    `if (!parsed.success) return res.status(400).json({ message: parsed.error.message });`,
    `sendRouteError(req, res, e, "Couldn't save the log.");`,
    `res.status(429).json({ message });`,
    `if (err) return res.status(400).json({ message: err });`,
    `res.status(500).json({ message: e.message });`, // the first rule's
    `if (!result.ok) return res.status(result.status).json({ message: result.message });`,
  ]) assert.equal(one(ok), false, ok);
});

test("no server source answers a 4xx with a caught error's text", () => {
  const found: string[] = [];
  for (const file of sources(ROOT)) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (clientErrorFromCaught(lines, i)) found.push(`${path.relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], `4xx answers built from a caught error (throw an HttpError and call sendRouteError):\n${found.join("\n")}`);
});

/*
 * 2027-01-02. The second rule reads one line, so a caught error's text that
 * went through a variable first was missed: a wearable sync stored
 * `const err = (e as Error).message;` and then `lastError: err` three lines
 * on, and Settings showed her "Sync failing — " and the provider's reply. This
 * rule follows a variable assigned from a caught error's text to a property
 * within the next twelve lines, outside log lines.
 */
const ASSIGNED = new RegExp(String.raw`\b(?:const|let)\s+(\w+)\s*=\s*(?:` + ERR_TEXT + String.raw`|\(\s*\w+\s+as\s+\w+\s*\)\??\.message\b)`);

export function storedThroughVariable(lines: string[], i: number): boolean {
  if (NOT_A_RESULT.test(lines[i])) return false;
  const m = ASSIGNED.exec(lines[i]);
  if (!m) return false;
  const name = m[1];
  const used = new RegExp(String.raw`(?:\b\w+\s*:\s*${name}\b\s*[,}\n]|[{,]\s*${name}\s*[,}])`);
  return lines.slice(i + 1, i + 13).some((l) => !NOT_A_RESULT.test(l) && used.test(l + "\n"));
}

test("the fourth rule follows a caught error's text through a variable", () => {
  assert.equal(storedThroughVariable([
    `const err = (e as Error).message;`,
    "log(`wearables: live fetch failed (${provider}): ${err}`, \"wearables\");",
    `await storage.upsertWearableConnection({ ...active, lastSyncAt: new Date(), lastError: err });`,
  ], 0), true);
  assert.equal(storedThroughVariable([
    `const err = (retryErr as Error).message;`,
    `await storage.upsertWearableConnection({ ...active, lastError: err });`,
  ], 0), true);
  assert.equal(storedThroughVariable([
    `const reason = e?.message;`,
    `return { ok: false, reason };`,
  ], 0), true);
  assert.equal(storedThroughVariable([
    `const err = (e as Error).message;`,
    "log(`wearables: backfill failed: ${err}`, \"wearables\");",
    `return 0;`,
  ], 0), false);
  assert.equal(storedThroughVariable([
    `const msg = e.message;`,
    `console.error("[x]", { msg });`,
  ], 0), false);
});

test("no server source stores a caught error's text through a variable", () => {
  const found: string[] = [];
  for (const file of sources(ROOT)) {
    const rel = path.relative(ROOT, file);
    if (rel === DEFINES_HTTP_ERROR) continue;
    const lines = fs.readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (storedThroughVariable(lines, i)) found.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], `error text stored through a variable (use a fixed line or a helper):\n${found.join("\n")}`);
});

/*
 * 2027-01-02. About 70 routes answered a `safeParse` failure with
 * `parsed.error.message`: zod's JSON dump of every issue (codes, the schema's
 * enum options, the value sent). They answer `invalidRequest(parsed.error)`,
 * the one line a thrown `.parse()` already gets.
 */
test("no route answers zod's JSON dump", () => {
  const found: string[] = [];
  for (const file of sources(ROOT)) {
    fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (/\.error\.message\b/.test(line) && ANSWER.test(line)) found.push(`${path.relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], `a safeParse failure answered with zod's dump (use invalidRequest):\n${found.join("\n")}`);
});
