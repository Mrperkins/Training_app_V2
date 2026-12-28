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
