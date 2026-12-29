/** A value PostgreSQL refuses is a 400, not a 500 (server/http-errors.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiError, clientDataError } from "../server/http-errors.ts";

test("a number too large for its column is the request's error", () => {
  const pgErr = Object.assign(new Error('value "2147483648" is out of range for type integer'), { code: "22003" });
  assert.deepEqual(clientDataError(pgErr), { status: 400, message: "A number is out of range." });
  // Drizzle wraps the driver's error; the SQL and the value stay out of the message.
  const wrapped = Object.assign(new Error("Failed query: update \"workout_logs\" set ..."), { cause: pgErr });
  assert.deepEqual(clientDataError(wrapped), { status: 400, message: "A number is out of range." });
  assert.equal(clientDataError(Object.assign(new Error("x"), { code: "22P02" }))?.status, 400);
});

test("anything else is still the server's error", () => {
  assert.equal(clientDataError(new Error("boom")), null);
  assert.equal(clientDataError(Object.assign(new Error("dup"), { code: "23505" })), null); // unique violation
  assert.equal(clientDataError(Object.assign(new Error("conn"), { code: "ECONNREFUSED" })), null);
  assert.equal(clientDataError(null), null);
});

const req = { method: "PATCH", originalUrl: "/api/workout-logs/7?token=secret" };

test("a refused value logs the method, path and SQLSTATE, never the query string or SQL (Session B on #91)", () => {
  const pgErr = Object.assign(new Error('value "2147483648" is out of range for type integer'), { code: "22003" });
  const out = apiError(Object.assign(new Error('Failed query: update "workout_logs" set "duration" = $1'), { cause: pgErr }), req);
  assert.equal(out.status, 400);
  assert.equal(out.level, "warn");
  assert.equal(out.log, "Refused value: PATCH /api/workout-logs/7 SQLSTATE 22003 (A number is out of range.)");
  assert.doesNotMatch(out.log, /token|secret|2147483648|update/);
});

test("a server fault with no status answers a fixed message, not the driver's text (Session B on #92)", () => {
  const dup = Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), { code: "23505" });
  const out = apiError(dup, req);
  assert.equal(out.status, 500);
  assert.equal(out.message, "Internal Server Error");
  assert.equal(out.level, "error");
  assert.match(out.log, /^Internal Server Error: PATCH \/api\/workout-logs\/7 SQLSTATE 23505$/);
  assert.equal(apiError(new Error("Cannot read properties of undefined"), req).message, "Internal Server Error");
});

test("an error that set its own status keeps its status and message", () => {
  assert.deepEqual(
    (({ status, message }) => ({ status, message }))(apiError(Object.assign(new Error("request entity too large"), { status: 413 }), req)),
    { status: 413, message: "request entity too large" },
  );
  assert.equal(apiError(Object.assign(new Error("Not set up"), { statusCode: 503 }), req).message, "Not set up");
  // A 4xx with a status is not a refused value even if a SQLSTATE is attached.
  assert.equal(apiError(Object.assign(new Error("Bad"), { status: 422, code: "22003" }), req).status, 422);
});

// ── Route catch blocks (2026-12-29) ─────────────────────────────────────
import { HttpError, requestShapeError, routeError, sendRouteError } from "../server/http-errors.ts";
import { z } from "zod";

function fakeRes() {
  const r: { code?: number; body?: any; headersSent: boolean; status(c: number): any } = {
    headersSent: false,
    status(c: number) { r.code = c; return { json(b: unknown) { r.body = b; } }; },
  };
  return r;
}
const quiet = <T>(fn: () => T): T => {
  const [e, w] = [console.error, console.warn];
  console.error = () => {}; console.warn = () => {};
  try { return fn(); } finally { console.error = e; console.warn = w; }
};

test("a route's catch answers a fixed message, never the error's text", () => {
  const dup = Object.assign(new Error('duplicate key value violates unique constraint "coach_rates_pkey"'), { code: "23505" });
  const res = fakeRes();
  quiet(() => sendRouteError(req, res, dup, "Failed to save rate"));
  assert.deepEqual([res.code, res.body], [500, { message: "Failed to save rate" }]);
  const res2 = fakeRes();
  quiet(() => sendRouteError(req, res2, new Error("No Claude API key is set (ANTHROPIC_API_KEY)")));
  assert.deepEqual(res2.body, { message: "Internal Server Error" });
  const out = routeError(dup, req, "Failed to save rate");
  assert.equal(out.log, "Route error: PATCH /api/workout-logs/7 500 SQLSTATE 23505");
  assert.doesNotMatch(out.log, /coach_rates|token|secret/);
});

test("a provider's status is not passed on (a WHOOP 401 is not her 401)", () => {
  const upstream = Object.assign(new Error("401 Unauthorized"), { status: 401 });
  assert.deepEqual((({ status, message }) => ({ status, message }))(routeError(upstream, req)), { status: 500, message: "Internal Server Error" });
  assert.equal(routeError(upstream, req, "Vision analysis failed", 502).status, 502);
});

test("an HttpError keeps its status and message; a refused value and a zod failure are 400", () => {
  assert.deepEqual((({ status, message }) => ({ status, message }))(routeError(new HttpError(409, "That session isn't finished yet."), req)), { status: 409, message: "That session isn't finished yet." });
  const pg = Object.assign(new Error("Failed query"), { cause: Object.assign(new Error('value "9e9"'), { code: "22003" }) });
  assert.deepEqual((({ status, message }) => ({ status, message }))(routeError(pg, req)), { status: 400, message: "A number is out of range." });
  let zerr: unknown;
  try { z.object({ url: z.string().url() }).parse({ url: "nope" }); } catch (e) { zerr = e; }
  assert.deepEqual(requestShapeError(zerr), { status: 400, message: "Invalid request (url: Invalid url)" });
  assert.equal(routeError(zerr, req).status, 400);
  assert.equal(apiError(zerr, req).status, 400); // and through the global handler
  assert.equal(requestShapeError(new Error("x")), null);
});

test("the `{ error }` body shape and extra fields are kept; nothing is sent twice", () => {
  const res = fakeRes();
  quiet(() => sendRouteError(req, res, new Error("boom"), undefined, { key: "error", extra: { ok: false } }));
  assert.deepEqual(res.body, { ok: false, error: "Internal Server Error" });
  const sent = fakeRes(); sent.headersSent = true;
  quiet(() => sendRouteError(req, sent, new Error("boom")));
  assert.equal(sent.code, undefined);
});

test("Stripe's own text stays in the log unless it is a card error", async () => {
  const { stripeFailure } = await import("../server/http-errors.ts");
  const msg = quiet(() => stripeFailure({ type: "StripeAuthenticationError", message: "Invalid API Key provided: sk_test_****abcd" }));
  assert.equal(msg, "The payment provider couldn't complete that. Try again in a minute.");
  assert.equal(stripeFailure({ type: "StripeCardError", message: "Your card was declined." }), "Your card was declined.");
});
