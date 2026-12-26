import { test, expect } from "@playwright/test";
import pg from "pg";

test("a visit is counted by source with nothing about the visitor; only admins read the totals", async ({ page, request }) => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const source = `t${Date.now()}`;
  try {
    // Headless browsers are left out of the numbers, so say what a real one says.
    const headers = { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15" };
    for (let i = 0; i < 2; i++) expect((await request.post("/api/track", { data: { event: "landing_view", source }, headers })).status()).toBe(204);
    await request.post("/api/track", { data: { event: "made_up", source }, headers });
    await request.post("/api/track", { data: { event: "landing_view", source: "<script>" }, headers });
    await expect.poll(async () => (await pool.query("SELECT event, count FROM site_stats WHERE source = $1", [source])).rows).toEqual([{ event: "landing_view", count: 2 }]);
    expect((await pool.query("SELECT 1 FROM site_stats WHERE source LIKE '%<%'")).rowCount).toBe(0);
  } finally { await pool.end(); }
  expect((await request.get("/api/admin/funnel")).status()).toBe(401);
  expect((await request.post("/api/client-errors", { data: { message: "x" } })).status()).toBe(204);
});
