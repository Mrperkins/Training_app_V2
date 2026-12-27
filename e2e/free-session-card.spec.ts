/**
 * Session B 2026-12-27, on #91: a coach's $0 single session became bookable,
 * and the session is stored with `rateCents: 0`. Her "My Sessions" card used
 * `{session.rateCents && …}` and `needsPayment = session.rateCents && …`, so
 * React printed a bare "0" twice on the card of every free session (once after
 * the duration, once where the Pay button would be). It now reads "Free" and
 * offers nothing to pay. A paid session still shows its price and Pay.
 */
import { test, expect, type Page } from "@playwright/test";
import { athleteWithProgram, evidence, json, register, uniqueEmail } from "./support";

async function coachWithRate(page: Page, name: string, priceCents: number) {
  await register(page, { email: uniqueEmail("cardcoach"), firstName: name, intent: "coach" });
  const slug = `${name.toLowerCase()}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const prof = await page.request.patch("/api/coach/profile", { data: { businessName: `${name} Card Co ${slug.slice(-6)}`, slug, isPubliclyListed: true } });
  expect(prof.ok(), await prof.text()).toBeTruthy();
  const rate = await page.request.post("/api/coach/rates", { data: { kind: "single", cadence: "per_session", title: "Session", priceCents } });
  expect(rate.ok(), await rate.text()).toBeTruthy();
  return (await json<{ id: string }>(page.request, "/api/auth/user")).id;
}

for (const width of [390, 320]) {
  test(`a free session's card reads Free, with no stray 0 and nothing to pay (${width} px)`, async ({ browser, page }) => {
    const freeCtx = await browser.newContext();
    const freeCoach = await coachWithRate(await freeCtx.newPage(), "Fia", 0);
    const paidCtx = await browser.newContext();
    const paidCoach = await coachWithRate(await paidCtx.newPage(), "Pax", 8000);

    await athleteWithProgram(page);
    const free = await page.request.post("/api/sessions", { data: { coachUserId: freeCoach, type: "online" } });
    expect(free.ok(), await free.text()).toBeTruthy();
    const freeSession = await free.json() as { id: number; rateCents: number | null };
    expect(freeSession.rateCents).toBe(0);
    const paid = await page.request.post("/api/sessions", { data: { coachUserId: paidCoach, type: "online" } });
    expect(paid.ok(), await paid.text()).toBeTruthy();
    const paidSession = await paid.json() as { id: number; rateCents: number | null };
    expect(paidSession.rateCents).toBe(8000);

    await page.setViewportSize({ width, height: 844 });
    await page.goto("/sessions");
    const card = page.getByTestId(`card-session-${freeSession.id}`);
    await expect(card).toBeVisible({ timeout: 20_000 });

    // No text node in the card is a bare "0".
    const bareZeros = await card.evaluate((el) => {
      const out: string[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if ((n.textContent ?? "").trim() === "0") out.push(n.parentElement?.outerHTML.slice(0, 80) ?? "");
      return out;
    });
    expect(bareZeros, `bare "0" in the free session's card: ${bareZeros.join(" | ")}`).toEqual([]);
    await expect(card.getByTestId(`text-price-${freeSession.id}`)).toHaveText("· Free");
    await expect(card.getByTestId(`button-pay-session-${freeSession.id}`)).toHaveCount(0);

    // A paid session is unchanged: its price and a Pay button.
    const paidCard = page.getByTestId(`card-session-${paidSession.id}`);
    await expect(paidCard.getByTestId(`text-price-${paidSession.id}`)).toHaveText("· $80");
    await expect(paidCard.getByTestId(`button-pay-session-${paidSession.id}`)).toBeVisible();

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await card.scrollIntoViewIfNeeded();
    await evidence(page, `free-session-card-${width}`);

    await freeCtx.close();
    await paidCtx.close();
  });
}
