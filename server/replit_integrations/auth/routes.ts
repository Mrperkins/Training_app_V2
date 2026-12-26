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

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  intent: z.enum(["athlete", "coach"]).optional().default("athlete"),
});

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
        (req.session as any).restoreUser = user;
        return req.session.save(() => res.status(403).json({
          code: "ACCOUNT_DELETED",
          purgeAt,
          message: "This account was deleted.",
        }));
      }
      req.login(user, (loginErr: any) => {
        if (loginErr) return next(loginErr);
        res.json({ ok: true });
      });
    })(req, res, next);
  });

  // Undo a deletion inside its 30 days, straight after signing in.
  app.post("/api/auth/restore", async (req: any, res) => {
    const user = (req.session as any)?.restoreUser;
    if (!user?.claims?.sub) return res.status(401).json({ message: "Sign in again to restore your account." });
    try {
      const { restoreAccount } = await import("../../account-deletion");
      if (!(await authStorage.getUser(user.claims.sub))) return res.status(410).json({ message: "This account has already been erased." });
      await restoreAccount(user.claims.sub);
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
          if (!purgeAt) return res.redirect("/api/post-login");
          req.logout((err: any) => {
            if (err) return next(err);
            (req.session as any).restoreUser = user;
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
