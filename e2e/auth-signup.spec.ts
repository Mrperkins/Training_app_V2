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
      body: JSON.stringify({ email: uniqueEmail("race"), password: PASSWORD, firstName: "Ren", intent, acceptedTerms: true }),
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

// Two sign-ups with one email at the same moment (two devices, or a retried
// tap) both passed the "email taken?" check, and the second insert hit the
// unique index: 500 "Registration failed". It must be the same 409 a later
// duplicate gets, and the account that won must be the one that signs in.
test("sign-up: two simultaneous sign-ups with one email give one account and a 409, never a 500", async ({ baseURL }) => {
  const headers = { "Content-Type": "application/json", "X-Forwarded-Proto": "https" };
  for (let round = 0; round < 5; round++) {
    const email = uniqueEmail("dup");
    const bodies = ["First", "Second"].map(firstName => JSON.stringify({ email, password: PASSWORD, firstName, intent: "athlete", acceptedTerms: true }));
    const rs = await Promise.all(bodies.map(body => fetch(`${baseURL}/api/auth/register`, { method: "POST", headers, body })));
    const statuses = rs.map(r => r.status).sort();
    expect(statuses, `round ${round}`).toEqual([200, 409]);
    const loser = rs.find(r => r.status === 409)!;
    expect((await loser.json()).message).toBe("An account with this email already exists");
    const login = await fetch(`${baseURL}/api/auth/login`, { method: "POST", headers, body: JSON.stringify({ email, password: PASSWORD }) });
    expect(login.status).toBe(200);
  }
});
