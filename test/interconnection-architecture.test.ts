// Architecture guard for the Aithos 1.0 interconnection contract.
// Daily synthesis must consume the canonical unified UserContext instead of
// independently recomputing readiness/cycle/sleep state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "../server/daily-synthesis-service.ts"), "utf8");

test("daily synthesis is wired through unified UserContext", () => {
  assert.match(source, /import\s+\{\s*buildUserContext\s*\}\s+from\s+["']\.\/user-context["']/);
  assert.match(source, /buildUserContext\(userId,\s*\{\s*asOf:\s*today\s*\}\)/);
  assert.match(source, /ctx\.readiness/);
  assert.match(source, /ctx\.cyclePhase/);
  assert.match(source, /ctx\.latestSleepLog/);
  assert.match(source, /ctx\.latestCheckIn/);
  assert.match(source, /ctx\.inForcedDeload/);
  assert.doesNotMatch(source, /computeReadinessForUser\(/);
});
