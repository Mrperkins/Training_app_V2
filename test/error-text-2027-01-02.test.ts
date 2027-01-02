/**
 * 2027-01-02 Session A: the last error-text sites on P1's list.
 *   - a `safeParse` failure answers one line, not zod's JSON dump;
 *   - a commitment settlement note keeps Stripe's type and code, not its text;
 *   - a wearable connection's `lastError` is a sentence she can act on;
 *   - the client's inline error lines read the server's sentence, never
 *     `400: {"message":…}`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { invalidRequest, stripeCode, syncFailure } from "../server/http-errors.ts";
import { friendlyError } from "../client/src/lib/errors";

test("a safeParse failure answers one line naming the field", () => {
  const r = z.object({ mood: z.enum(["good", "bad"]), minutes: z.number() }).safeParse({ mood: "meh" });
  assert.equal(r.success, false);
  if (r.success) return;
  // zod's own `.message` is a JSON dump over many lines, with the enum's options and her value.
  assert.match(r.error.message, /^\[\s*\{/);
  const line = invalidRequest(r.error);
  assert.equal(line.includes("\n"), false);
  assert.match(line, /^Invalid request \(mood: Invalid enum value/);
  assert.match(line, /minutes: Required\)$/);
  assert.equal(invalidRequest(null), "Invalid request");
  // It reads as a sentence on her screen.
  assert.equal(friendlyError(`400: ${JSON.stringify({ message: invalidRequest(r.error) })}`).startsWith("Check mood:"), true);
});

test("a settlement note keeps Stripe's type and code, never its message", () => {
  const e = Object.assign(new Error("No such charge: 'ch_3Pxyz'; a similar object exists in live mode, but a test mode key was used"), {
    type: "StripeInvalidRequestError", code: "resource_missing",
  });
  assert.equal(stripeCode(e), "StripeInvalidRequestError/resource_missing");
  assert.equal(stripeCode(new Error("socket hang up")), "unknown error");
  // A code that isn't a plain identifier is dropped, not copied.
  assert.equal(stripeCode({ type: "StripeAPIError", code: "acct_1Abc: <b>x</b>" }), "StripeAPIError");
});

test("a failed wearable sync stores a sentence she can act on", () => {
  const tokenReply = new Error('whoop token endpoint 400: {"error":"invalid_grant","error_description":"refresh token revoked for user 88213"}');
  const refresh = syncFailure("WHOOP", tokenReply, "refresh");
  assert.equal(refresh, "Couldn't renew WHOOP access. If this keeps happening, reconnect WHOOP.");
  const revoked = syncFailure("Oura", Object.assign(new Error("401 Unauthorized https://api.ouraring.com/v2/usercollection/sleep?start_date=…"), { status: 401 }), "fetch");
  assert.equal(revoked, "Oura access has expired or was removed. Reconnect Oura to resume syncing.");
  assert.match(syncFailure("Garmin", Object.assign(new Error("429 Too Many Requests"), { status: 429 }), "fetch"), /limiting requests/);
  assert.equal(syncFailure("Strava", new Error("ECONNRESET"), "fetch"), "Couldn't reach Strava. We'll try again at the next sync.");
  assert.match(syncFailure("Fitbit", new TypeError("Cannot read properties of undefined (reading 'map')"), "backfill"), /^Couldn't import your Fitbit history/);
  for (const s of [refresh, revoked]) assert.doesNotMatch(s, /invalid_grant|88213|https?:|\{/);
});

test("friendlyError's fallback replaces the generic line only when there is no text", () => {
  assert.equal(friendlyError(new Error(""), "Pose analysis failed. Try a different video."), "Pose analysis failed. Try a different video.");
  assert.equal(friendlyError('400: {"message":""}', "Failed to upload"), "Failed to upload");
  assert.equal(friendlyError('400: {"message":"That video is too long."}', "Failed to upload"), "That video is too long.");
  assert.equal(friendlyError(new Error("")), "Something went wrong. Please try again.");
});

/*
 * An inline error line (`setErrorMsg(e.message)`) printed the thrown text as
 * is, and `apiRequest` throws `400: {"message":"…"}`. Setup's error screen,
 * the barcode scanner, the form-audit upload, program import, the affiliate
 * sign-up and the friend-invite page did this. Toasts already pass through
 * `friendlyError` (use-toast.ts); these now do too.
 */
const CLIENT = path.resolve(import.meta.dirname, "..", "client", "src");
function clientSources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return clientSources(p);
    return /\.(ts|tsx)$/.test(d.name) ? [p] : [];
  });
}
const RAW_INLINE = /\bset\w*(?:Error|Err|Msg|Message)\(\s*(?:e|err|error)\??\.message\b/;

test("no client screen prints a thrown error's raw text in an inline error line", () => {
  assert.equal(RAW_INLINE.test(`setSaveError(err.message);`), true);
  assert.equal(RAW_INLINE.test(`setErrorMsg(e?.message || "Failed");`), true);
  assert.equal(RAW_INLINE.test(`setSaveError(friendlyError(err));`), false);
  const found: string[] = [];
  for (const file of clientSources(CLIENT)) {
    fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (RAW_INLINE.test(line)) found.push(`${path.relative(CLIENT, file)}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, [], `inline error lines printing raw error text (use friendlyError):\n${found.join("\n")}`);
});
