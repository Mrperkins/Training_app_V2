/**
 * Sign-up integrity against the real backend: the role a new account chose
 * at sign-up must survive the immediate redirect to /api/post-login, even
 * when several people sign up at once.
 *
 * Uses fetch on purpose: like the browser sign-up form
 * (client/src/pages/login-choice.tsx), it moves on as soon as the register
 * response headers arrive, over warm keep-alive connections. That is the
 * timing that exposed the race in CI.
 */
import { test, expect } from "@playwright/test";
import { PASSWORD, uniqueEmail } from "./support";

test("sign-up: the chosen role reaches post-login every time (no session-save race)", async ({ baseURL }) => {
  const headers = { "Content-Type": "application/json", "X-Forwarded-Proto": "https" };
  const one = async (intent: "athlete" | "coach") => {
    const r = await fetch(`${baseURL}/api/auth/register`, {
      method: "POST", headers,
      body: JSON.stringify({ email: uniqueEmail("race"), password: PASSWORD, firstName: "Ren", intent }),
    });
    if (!r.ok) return `register ${r.status}`;
    const cookie = r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
    const p = await fetch(`${baseURL}/api/post-login`, { redirect: "manual", headers: { ...headers, cookie } });
    return `${intent}→${p.headers.get("location")}`;
  };
  const results: string[] = [];
  for (let round = 0; round < 10; round++) {
    results.push(...await Promise.all(Array.from({ length: 8 }, (_, i) => one(i % 4 === 3 ? "coach" : "athlete"))));
  }
  const wrong = results.filter(r => r !== "athlete→/" && r !== "coach→/coach");
  expect(wrong, `${wrong.length}/${results.length} sign-ups lost their role`).toEqual([]);
});
