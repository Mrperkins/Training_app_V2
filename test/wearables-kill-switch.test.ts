/**
 * Wearables are off (shared/features.ts, founder 2026-12-25). Session B on #82:
 * the connect flow, manual sync and the poller were switched off, but a
 * provider's webhook still started a sync for a connection made earlier.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { WEARABLES_ENABLED } from "../shared/features.ts";

// The module imports the storage layer, which needs a URL (never connected here).
process.env.DATABASE_URL ??= "postgres://unit-test-never-connects/x";

test("a provider webhook starts no sync while wearables are off", async () => {
  assert.equal(WEARABLES_ENABLED, false, "this test covers the switched-off build");
  const { fireSync } = await import("../server/wearables-webhooks.ts");
  const calls: string[] = [];
  const sync = async (userId: string, provider: string) => { calls.push(`${provider}/${userId}`); return 1; };
  for (const provider of ["withings", "strava", "fitbit"] as const) {
    assert.equal(fireSync("u1", provider, { sync }), false, provider);
  }
  assert.deepEqual(calls, []);
});

test("with wearables on, the same webhook syncs that connection", async () => {
  const { fireSync } = await import("../server/wearables-webhooks.ts");
  const calls: string[] = [];
  const sync = async (userId: string, provider: string) => { calls.push(`${provider}/${userId}`); return 0; };
  assert.equal(fireSync("u1", "strava", { enabled: true, sync }), true);
  assert.deepEqual(calls, ["strava/u1"]);
});
