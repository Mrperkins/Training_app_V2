import { test } from "node:test";
import assert from "node:assert/strict";
import { passwordProblem } from "../shared/password.ts";

test("passwords people guess first are refused", () => {
  for (const p of ["password", "Password", "PASSWORD123", "12345678", "aaaaaaaa", "abababab", "short", "qwertyuiop"]) assert.ok(passwordProblem(p), p);
  assert.ok(passwordProblem("Kai.Rivers", "kai.rivers@example.com"));
});
test("a long ordinary password is fine, spaces and all", () => {
  for (const p of ["purple tractor lunch", "E2e-passw0rd-long", "correcthorsebatterystaple", "Tr0ub4dor&3"]) assert.equal(passwordProblem(p, "kai@example.com"), null, p);
});
