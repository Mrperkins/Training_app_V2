/**
 * A new coach's first profile save must not race the profile row that
 * GET /api/coach/profile creates lazily. Both did check-then-insert on a
 * unique coach_user_id, so a PATCH arriving while the coach screen's first
 * GET was in flight returned 500 (duplicate key). That made the coach PR-alert
 * spec fail intermittently, and a real coach saving the setup wizard's
 * first step could hit it.
 */
import { test, expect } from "@playwright/test";
import { PASSWORD, uniqueEmail } from "./support";

test("coach profile: concurrent first load and first save never 500", async ({ baseURL }) => {
  const headers = { "Content-Type": "application/json", "X-Forwarded-Proto": "https" };
  const one = async (i: number) => {
    const r = await fetch(`${baseURL}/api/auth/register`, {
      method: "POST", headers,
      body: JSON.stringify({ email: uniqueEmail("cprace"), password: PASSWORD, firstName: "Cole", intent: "coach", acceptedTerms: true }),
    });
    if (!r.ok) return `register ${r.status}`;
    const cookie = r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
    await fetch(`${baseURL}/api/post-login`, { redirect: "manual", headers: { ...headers, cookie } });
    const [g, p] = await Promise.all([
      fetch(`${baseURL}/api/coach/profile`, { headers: { ...headers, cookie } }),
      fetch(`${baseURL}/api/coach/profile`, { method: "PATCH", headers: { ...headers, cookie }, body: JSON.stringify({ businessName: `Cole Co ${i}`, displayName: "Coach Cole" }) }),
    ]);
    if (g.status !== 200 || p.status !== 200) return `get ${g.status} patch ${p.status}`;
    // The save is what stands, whichever request won the insert.
    const after = await (await fetch(`${baseURL}/api/coach/profile`, { headers: { ...headers, cookie } })).json() as { businessName: string | null };
    return after.businessName === `Cole Co ${i}` ? "ok" : `lost save (${after.businessName})`;
  };
  const results: string[] = [];
  for (let round = 0; round < 6; round++) results.push(...await Promise.all(Array.from({ length: 6 }, (_, k) => one(round * 6 + k))));
  const bad = results.filter(r => r !== "ok");
  expect(bad, `${bad.length}/${results.length} first saves failed`).toEqual([]);
});
