/** A value PostgreSQL refuses is a 400, not a 500 (server/http-errors.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clientDataError } from "../server/http-errors.ts";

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
