/**
 * server/replit_integrations/auth/routes.ts
 *
 * Replit AI Integrations: OAuth callback routes (Replit OIDC + Google).
 */

import type { Express } from "express";
import passport from "passport";
import { authStorage, toPublicUser } from "./storage";
import { isAuthenticated } from "./replitAuth";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { users } from "@shared/models/auth";
import { MIN_AGE, TERMS_VERSION } from "@shared/signup";
import { passwordProblem } from "@shared/password";
import { confirmEmail, emailConfigured, resetPassword, sendPasswordReset, sendVerification } from "../../account-email";

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string(),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  intent: z.enum(["athlete", "coach"]).optional().default("athlete"),
  acceptedTerms: z.literal(true, { errorMap: () => ({ message: `Confirm you're at least ${MIN_AGE} and agree to the terms to create an account.` }) }),
});

/** Records that this person agreed to the current terms and confirmed her age. */
export async function acceptTerms(userId: string): Promise<void> {
  await db.update(users).set({ termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION }).where(eq(users.id, userId));
}

/** Postgres unique violation on users.email (raw, or wrapped by the driver/ORM as `cause`). */
export function isEmailTaken(error: unknown): boolean {
  for (let e: any = error, depth = 0; e && depth < 3; e = e.cause, depth++) {
    if (e.code === "23505" && e.constraint === "users_email_unique") return true;
  }
  return false;
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * A deleted account may be restored for 30 days by whoever can still sign in
 * to it. The sign-in proves that; the session then remembers whose account
 * /api/auth/restore may bring back.
 */
async function pendingDeletion(userId: string): Promise<Date | null> {
  const { deletedAtFor, purgeDate } = await import("../../account-deletion");
  const at = await deletedAtFor(userId);
  return at ? purgeDate(at) : null;
}

// Register auth-specific routes
export function registerAuthRoutes(app: Express): void {
  app.get("/api/auth/user", isAuthenticated, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const user = await authStorage.getUser(userId);
      if (!user) return res.status(404).json({ message: "User not found" });
      res.json(toPublicUser(user));
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });

  // Email/password registration
  app.post("/api/auth/register", async (req: any, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.errors[0]?.message ?? "Invalid input" });
    }

    const { email, password, firstName, lastName, intent } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();
    const weak = passwordProblem(password, normalizedEmail);
    if (weak) return res.status(400).json({ message: weak });

    try {
      const bcrypt = await import("bcryptjs");

      const existing = await authStorage.getUserByEmail(normalizedEmail);
      if (existing) {
        return res.status(409).json({ message: "An account with this email already exists" });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const user = await authStorage.upsertUser({
        email: normalizedEmail,
        firstName: firstName ?? null,
        lastName: lastName ?? null,
        passwordHash,
        termsAcceptedAt: new Date(),
        termsVersion: TERMS_VERSION,
      });

      // Log the new user in
      req.login({ claims: { sub: user.id }, authMethod: "local" }, async (err: any) => {
        if (err) {
          console.error("Login after register failed:", err);
          return res.status(500).json({ message: "Registration succeeded but login failed" });
        }
        // Store intent so post-login can assign the role. Set AFTER login:
        // passport regenerates the session on login, which dropped it and
        // sent every new email sign-up to the role picker.
        (req.session as any).loginIntent = intent ?? "athlete";
        // Respond only once the intent is persisted. express-session writes
        // the body before its own end-of-request save finishes, and the
        // client navigates to /api/post-login as soon as the response
        // arrives, so post-login could read the session without the intent
        // and send a new athlete to the role picker.
        req.session.save((saveErr: any) => {
          if (saveErr) {
            console.error("Session save after register failed:", saveErr);
            return res.status(500).json({ message: "Registration succeeded but login failed" });
          }
          res.json(toPublicUser(user));
          void sendVerification(req, user.id).catch((e) => console.error("Verification email failed:", e));
        });
      });
    } catch (error) {
      // Two sign-ups with one email at once both pass the check above; the
      // unique index lets one through. The other gets the same 409.
      if (isEmailTaken(error)) {
        return res.status(409).json({ message: "An account with this email already exists" });
      }
      console.error("Registration error:", error);
      res.status(500).json({ message: "Registration failed" });
    }
  });

  // Email/password login
  app.post("/api/auth/login", (req: any, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: "Invalid email or password" });
    }

    // Normalise email before passport sees it
    req.body.email = parsed.data.email.toLowerCase().trim();

    passport.authenticate("local", async (err: any, user: any, info: any) => {
      if (err) return next(err);
      if (!user) {
        return res.status(401).json({ message: info?.message ?? "Invalid email or password" });
      }
      const purgeAt = await pendingDeletion(user.claims.sub).catch(() => undefined);
      if (purgeAt === undefined) return res.status(500).json({ message: "Couldn't sign you in. Try again." });
      if (purgeAt) {
        const { canRestore } = await import("../../account-deletion");
        // Past its 30 days the account can't come back, so the session isn't
        // given an account to restore.
        if (canRestore(purgeAt)) (req.session as any).restoreUser = user;
        else delete (req.session as any).restoreUser;
        return req.session.save(() => res.status(403).json({
          code: "ACCOUNT_DELETED",
          purgeAt,
          restorable: canRestore(purgeAt),
          message: canRestore(purgeAt) ? "This account was deleted." : "This account was deleted more than 30 days ago and can't be restored.",
        }));
      }
      req.login(user, (loginErr: any) => {
        if (loginErr) return next(loginErr);
        res.json({ ok: true });
      });
    })(req, res, next);
  });

  // The answer never says whether the account exists. The work happens after
  // it, so how long it takes says nothing either.
  app.post("/api/auth/forgot-password", (req, res) => {
    const parsed = z.object({ email: z.string().email() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Enter the email you signed up with." });
    if (!emailConfigured()) {
      return res.status(503).json({ message: "We can't send reset emails right now. Write to support@aithos.fit and we'll help." });
    }
    res.json({ ok: true });
    void sendPasswordReset(req, parsed.data.email.toLowerCase().trim()).catch((e) => console.error("Reset email failed:", e));
  });

  app.post("/api/auth/reset-password", async (req, res) => {
    const parsed = z.object({ token: z.string().min(20).max(200), password: z.string() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "This link isn't complete. Open it again from the email." });
    const weak = passwordProblem(parsed.data.password);
    if (weak) return res.status(400).json({ message: weak });
    try {
      if (!(await resetPassword(parsed.data.token, parsed.data.password))) {
        return res.status(410).json({ code: "LINK_USED", message: "This link has expired or was already used. Ask for a new one." });
      }
      res.json({ ok: true });
    } catch (e) {
      console.error("Password reset failed:", e);
      res.status(500).json({ message: "Couldn't change your password. Try again." });
    }
  });

  app.post("/api/auth/confirm-email", async (req, res) => {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    try {
      if (!(await confirmEmail(token))) return res.status(410).json({ message: "This link has expired or was already used." });
      res.json({ ok: true });
    } catch (e) {
      console.error("Email confirmation failed:", e);
      res.status(500).json({ message: "Couldn't confirm your email. Try the link again." });
    }
  });

  app.post("/api/auth/send-confirmation", isAuthenticated, async (req: any, res) => {
    try {
      const r = await sendVerification(req, req.user.claims.sub);
      const reply = { sent: "Sent. Check your inbox.", already: "Your email is already confirmed.", wait: "We've sent a few already. Check your spam folder, or try again in an hour.", unavailable: "We can't send email right now. Try again later." }[r];
      res.status(r === "sent" || r === "already" ? 200 : r === "wait" ? 429 : 503).json({ message: reply });
    } catch (e) {
      console.error("Confirmation email failed:", e);
      res.status(500).json({ message: "Couldn't send the email. Try again." });
    }
  });

  // Undo a deletion inside its 30 days, straight after signing in.
  app.post("/api/auth/restore", async (req: any, res) => {
    const user = (req.session as any)?.restoreUser;
    if (!user?.claims?.sub) return res.status(401).json({ message: "Sign in again to restore your account." });
    try {
      const { restoreAccount, canRestore } = await import("../../account-deletion");
      if (!(await authStorage.getUser(user.claims.sub))) return res.status(410).json({ message: "This account has already been erased." });
      // Checked again now, not when she signed in: the 30 days may have run
      // out since, and the purge job may not have run yet.
      const purgeAt = await pendingDeletion(user.claims.sub);
      if (purgeAt && !canRestore(purgeAt)) {
        delete (req.session as any).restoreUser;
        return req.session.save(() => res.status(410).json({ message: "The 30 days to restore this account have passed. It can't be restored." }));
      }
      if (purgeAt) await restoreAccount(user.claims.sub);
      req.login(user, (err: any) => {
        if (err) return res.status(500).json({ message: "Your account is restored. Sign in to open it." });
        delete (req.session as any).restoreUser;
        req.session.save(() => res.json({ ok: true }));
      });
    } catch (e) {
      console.error("Restore error:", e);
      res.status(500).json({ message: "Couldn't restore your account. Try again." });
    }
  });

  // Universal logout — works for both local and OIDC sessions
  app.post("/api/auth/logout", (req, res) => {
    req.logout(() => {
      res.json({ ok: true });
    });
  });

  // Which sign-in methods this server offers, so the login screen never
  // shows a button that leads to an error page.
  app.get("/api/auth/providers", (_req, res) => {
    res.json({
      email: true,
      emailDelivery: emailConfigured(),
      google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    });
  });

  // Google OAuth — only register routes if credentials are configured
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    // Initiate Google OAuth flow
    app.get("/api/auth/google", (req, res, next) => {
      // Clear stale loginIntent from any previous interrupted session
      delete (req.session as any).loginIntent;
      const intent = req.query.intent;
      if (intent === "coach" || intent === "athlete") {
        (req.session as any).loginIntent = intent;
      }
      // Only the sign-up form sends this, under the ticked terms box.
      (req.session as any).agreedAtGoogle = req.query.terms === "1";
      passport.authenticate("google", { scope: ["profile", "email"], state: true } as any)(req, res, next);
    });

    // Google OAuth callback
    app.get(
      "/api/auth/google/callback",
      passport.authenticate("google", { failureRedirect: "/login-choice" }),
      async (req: any, res, next) => {
        try {
          const user = req.user;
          const purgeAt = await pendingDeletion(user.claims.sub);
          if (!purgeAt) {
            if ((req.session as any).agreedAtGoogle) await acceptTerms(user.claims.sub);
            return res.redirect("/api/post-login");
          }
          const { canRestore } = await import("../../account-deletion");
          req.logout((err: any) => {
            if (err) return next(err);
            if (canRestore(purgeAt)) (req.session as any).restoreUser = user;
            req.session.save(() => res.redirect(`/login-choice?deleted=${encodeURIComponent(purgeAt.toISOString())}`));
          });
        } catch (e) { next(e); }
      }
    );
  } else {
    // Credentials not configured — return a clear error
    app.get("/api/auth/google", (_req, res) => {
      res.status(503).json({ message: "Google sign-in is not configured on this server." });
    });
  }
}
