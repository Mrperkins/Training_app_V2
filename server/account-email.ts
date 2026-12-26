/**
 * The two account emails that carry a secret link: password reset and
 * "confirm your email". The database keeps only a hash of each link's token,
 * a link works once, and a newer link replaces an older one.
 */
import { createHash, randomBytes } from "crypto";
import type { Request } from "express";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db, pool } from "./db";
import { accountTokens, users } from "@shared/schema";
import { appUrlFor, tenantForRequest } from "./white-label";

type Purpose = "reset" | "verify";
const TTL_MS: Record<Purpose, number> = { reset: 60 * 60_000, verify: 7 * 24 * 60 * 60_000 };
const MAX_PER_HOUR = 3;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export const emailConfigured = () => !!process.env.RESEND_API_KEY;

/**
 * Where links in an email point. Never taken from the request's Host header
 * in production: whoever sends the request chooses that, and the link carries
 * a token that opens the account.
 */
async function siteFor(req: Request): Promise<{ origin: string; name: string }> {
  const tenant = await tenantForRequest(req).catch(() => null);
  const own = tenant?.source === "host" ? appUrlFor(tenant.app) : null;
  if (tenant && own) return { origin: own.replace(/\/$/, ""), name: tenant.app.appName };
  const fixed = process.env.PUBLIC_APP_URL || process.env.APP_URL;
  if (fixed) return { origin: fixed.replace(/\/$/, ""), name: "Aithos" };
  return { origin: process.env.NODE_ENV === "production" ? "https://aithos.fit" : `${req.protocol}://${req.get("host")}`, name: "Aithos" };
}

async function send(to: string, subject: string, paragraphs: string[], link?: { url: string; label: string }): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const html = `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:520px">${
    paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}${
    link ? `<p><a href="${esc(link.url)}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${esc(link.label)}</a></p><p style="color:#555;font-size:13px">If the button doesn't work, open this link: ${esc(link.url)}</p>` : ""}</div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.RESEND_FROM || "Aithos <accounts@aithos.fit>", to: [to], subject, html, text: [...paragraphs, link?.url ?? ""].join("\n\n") }),
    });
    if (!r.ok) console.error(`[account-email] Resend answered ${r.status}`);
    return r.ok;
  } catch (e: any) {
    console.error("[account-email] send failed:", e.message);
    return false;
  }
}

/** A new link token, or null when this account has asked too often. */
async function issue(userId: string, email: string, purpose: Purpose): Promise<string | null> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(accountTokens)
    .where(and(eq(accountTokens.userId, userId), eq(accountTokens.purpose, purpose), gt(accountTokens.createdAt, new Date(Date.now() - 3_600_000))));
  if (n >= MAX_PER_HOUR) return null;
  await db.update(accountTokens).set({ usedAt: new Date() })
    .where(and(eq(accountTokens.userId, userId), eq(accountTokens.purpose, purpose), isNull(accountTokens.usedAt)));
  const token = randomBytes(32).toString("base64url");
  await db.insert(accountTokens).values({ userId, purpose, email, tokenHash: hash(token), expiresAt: new Date(Date.now() + TTL_MS[purpose]) });
  return token;
}

/** Uses a link up. Only one caller can win, and only while the account still has that email. */
async function redeem(token: string, purpose: Purpose): Promise<{ userId: string; email: string } | null> {
  const [row] = await db.update(accountTokens).set({ usedAt: new Date() })
    .where(and(eq(accountTokens.tokenHash, hash(token)), eq(accountTokens.purpose, purpose), isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, new Date())))
    .returning();
  if (!row) return null;
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, row.userId));
  return user?.email === row.email ? { userId: row.userId, email: row.email } : null;
}

export async function sendPasswordReset(req: Request, email: string): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user?.email) return;
  const site = await siteFor(req);
  const token = await issue(user.id, user.email, "reset");
  if (!token) return;
  // After the "#": browsers never send that part to a server or another site.
  await send(user.email, `Reset your ${site.name} password`, [
    `Someone asked to reset the password for your ${site.name} account. If it was you, choose a new one with the button below. The link works once, for an hour.`,
    "If it wasn't you, ignore this email. Your password stays as it is.",
  ], { url: `${site.origin}/reset-password#${token}`, label: "Choose a new password" });
}

/** Sets the new password and signs the account out everywhere. False when the link is used, old or unknown. */
export async function resetPassword(token: string, newPassword: string): Promise<boolean> {
  const who = await redeem(token, "reset");
  if (!who) return false;
  const bcrypt = await import("bcryptjs");
  const passwordHash = await bcrypt.hash(newPassword, 12);
  await db.update(users).set({ passwordHash, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`, updatedAt: new Date() }).where(eq(users.id, who.userId));
  await endOtherSessions(who.userId);
  void send(who.email, "Your password was changed", ["The password for your account was just changed and every device was signed out. If this wasn't you, reply to this email right away."]);
  return true;
}

export async function endOtherSessions(userId: string, keepSid?: string): Promise<void> {
  await pool.query(`DELETE FROM sessions WHERE sess->'passport'->'user'->'claims'->>'sub' = $1 AND sid <> $2`, [userId, keepSid ?? ""]);
}

export async function sendVerification(req: Request, userId: string): Promise<"sent" | "already" | "wait" | "unavailable"> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user?.email || !emailConfigured()) return "unavailable";
  if (user.emailVerifiedAt) return "already";
  const site = await siteFor(req);
  const token = await issue(user.id, user.email, "verify");
  if (!token) return "wait";
  const ok = await send(user.email, `Confirm your email for ${site.name}`, [
    `Confirm this is your email address so you can always get back into your ${site.name} account.`,
  ], { url: `${site.origin}/confirm-email#${token}`, label: "Confirm my email" });
  return ok ? "sent" : "unavailable";
}

export async function confirmEmail(token: string): Promise<boolean> {
  const who = await redeem(token, "verify");
  if (!who) return false;
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, who.userId));
  return true;
}
