import test from "node:test";
import assert from "node:assert/strict";
import { mask, reportError } from "../server/error-report";

test("error reports carry no personal data and don't repeat", () => {
  assert.equal(mask("user jo@x.com 2f1b7c1e-1111-4222-8333-444455556666 /api/logs/123/sets"), "user [email] [id] /api/logs/#/sets");
  const lines: string[] = [], orig = console.error;
  console.error = (l: string) => { lines.push(l); };
  try {
    assert.equal(reportError(new Error("bad jo@x.com"), { service: "server", at: "GET /api/logs/9" }), true);
    assert.equal(reportError(new Error("bad jo@x.com"), { service: "server", at: "GET /api/logs/9" }), false);
  } finally { console.error = orig; }
  assert.equal(lines.length, 1);
  const j = JSON.parse(lines[0]);
  assert.match(j.message, /^Error: bad \[email\] \(GET \/api\/logs\/#\)\n\s+at /);
  assert.equal(j.severity, "ERROR");
});
