/**
 * Session B 2026-12-26, on #84: a coach's $0 single session was skipped when
 * pricing her sessions, so the marketplace showed (and booking stored) the
 * price of another package: a free session was checked out at $400. The
 * cheapest package also stood in for a session price when she had no single
 * session, so a 10-session pack was the price of one.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

type Coach = { coachUserId: string; sessionRateCents: number | null };

async function coachWithRates(page: Page, name: string, rates: Array<{ kind: string; cadence: string; title: string; priceCents: number }>) {
  await register(page, { email: uniqueEmail("pricecoach"), firstName: name, intent: "coach" });
  const slug = `${name.toLowerCase()}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const businessName = `${name} Price Co ${slug.slice(-6)}`;
  const prof = await page.request.patch("/api/coach/profile", { data: { businessName, slug, isPubliclyListed: true } });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  for (const r of rates) {
    const res = await page.request.post("/api/coach/rates", { data: r });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  const me = await json<{ id: string }>(page.request, "/api/auth/user");
  return { coachUserId: me.id, slug, businessName };
}

test("a coach's free single session is free everywhere, and booking it charges nothing", async ({ browser, page }) => {
  const coachPage = await (await browser.newContext()).newPage();
  const free = await coachWithRates(coachPage, "Fern", [
    { kind: "pack", cadence: "per_pack", title: "10-session pack", priceCents: 40000 },
    { kind: "single", cadence: "per_session", title: "Intro session", priceCents: 0 },
  ]);
  // The settings page's session rate is cleared, so it never shows an old price.
  expect((await json<{ sessionRateCents: number | null }>(coachPage.request, "/api/coach/profile")).sessionRateCents).toBeNull();

  const packOnlyPage = await (await browser.newContext()).newPage();
  const packOnly = await coachWithRates(packOnlyPage, "Paco", [
    { kind: "pack", cadence: "per_pack", title: "5-session pack", priceCents: 25000 },
  ]);

  await athleteWithProgram(page);
  // Her public page and the marketplace agree: free, and no price for a pack-only coach.
  expect((await json<{ sessionRateCents: number | null }>(page.request, `/api/c/${free.slug}`)).sessionRateCents).toBe(0);
  expect((await json<{ sessionRateCents: number | null }>(page.request, `/api/c/${packOnly.slug}`)).sessionRateCents).toBeNull();
  const listed = await json<Coach[]>(page.request, `/api/coaches?q=${encodeURIComponent(free.businessName)}`);
  expect(listed.find((c) => c.coachUserId === free.coachUserId)?.sessionRateCents).toBe(0);
  const listedPack = await json<Coach[]>(page.request, `/api/coaches?q=${encodeURIComponent(packOnly.businessName)}`);
  expect(listedPack.find((c) => c.coachUserId === packOnly.coachUserId)?.sessionRateCents).toBeNull();

  // Saving her keeps the same price on the saved list.
  expect((await page.request.post(`/api/coaches/${free.coachUserId}/save`)).ok()).toBeTruthy();
  const saved = await json<Coach[]>(page.request, "/api/coaches/saved");
  expect(saved.find((c) => c.coachUserId === free.coachUserId)?.sessionRateCents).toBe(0);

  // The marketplace card says so (it rendered a bare "0" for a $0 rate).
  await page.goto("/coaches");
  const badge = page.getByTestId(`badge-rate-${free.coachUserId}`);
  await expect(badge).toHaveText("Free session", { timeout: 20_000 });
  // The grid fits a phone: it ran off the side, and Book was under the next card.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByTestId(`button-book-coach-${free.coachUserId}`)).toBeVisible();
  await expect(page.getByTestId(`badge-rate-${packOnly.coachUserId}`)).toHaveCount(0);
  await expect(page.getByTestId(`button-book-coach-${packOnly.coachUserId}`)).toHaveCount(0);
  await badge.scrollIntoViewIfNeeded();
  await evidence(page, "coach-session-price-01-marketplace");

  await page.getByTestId(`button-book-coach-${free.coachUserId}`).click();
  await expect(page.getByTestId("text-modal-rate")).toHaveText("Free session");
  await expect(page.getByText("Request Session", { exact: true })).toBeVisible();
  await expect(page.getByText(/Pay \$/)).toHaveCount(0);
  await evidence(page, "coach-session-price-02-book-free");

  // Booking stores $0, and there is nothing to check out.
  const booked = await page.request.post("/api/sessions", { data: { coachUserId: free.coachUserId, type: "online" } });
  expect(booked.ok(), await booked.text()).toBeTruthy();
  const session = await booked.json() as { id: number; rateCents: number | null };
  expect(session.rateCents).toBe(0);
  const checkout = await page.request.post(`/api/sessions/${session.id}/checkout`, { data: {} });
  expect(checkout.status()).toBe(400);
  expect((await checkout.json()).message).toBe("This session has no charge");

  // A coach who sells only packs can't be booked for one session through the
  // API either: it would be booked with no charge (Codex on #91).
  const packBooking = await page.request.post("/api/sessions", { data: { coachUserId: packOnly.coachUserId, type: "online" } });
  expect(packBooking.status(), await packBooking.text()).toBe(409);
  // Shown to the athlete as the booking error: it named every coach "her".
  expect((await packBooking.json()).message).toBe("This coach sells packages, not single sessions. Message the coach to book one.");

  await coachPage.context().close();
  await packOnlyPage.context().close();
});
