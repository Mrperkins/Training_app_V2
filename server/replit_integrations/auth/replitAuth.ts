/**
 * server/replit_integrations/auth/replitAuth.ts
 *
 * Passport strategies for Google OAuth and local email/password auth.
 */

import { randomBytes } from "crypto";
import { Strategy as LocalStrategy } from "passport-local";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";

import passport from "passport";
import session from "express-session";
import type { Express, RequestHandler } from "express";
import connectPg from "connect-pg-simple";
import { authStorage } from "./storage";

const IS_DEV = process.env.NODE_ENV === "development";
export const DEV_USER_ID = "dev-test-user";

// Hard prod guard. Any code path that exists ONLY for local development
// (auth bypass, dev seeds, role-toggle endpoints, dummy data) must call
// this on its first executable line. If this file's `IS_DEV` constant is
// ever flipped accidentally, or `NODE_ENV` is misconfigured at deploy
// time, the throw makes the failure loud and immediate instead of
// silently exposing a bypass route or leaking the dev-test-user id.
export function assertDevOnly(label: string): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `[security] ${label} reached in production — dev-only code must not run with NODE_ENV=production`,
    );
  }
}
export const DEV_USER = {
  id: DEV_USER_ID,
  email: "coach@volt.test",
  firstName: "Alex",
  lastName: "Coach",
  profileImageUrl: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

export function getSession() {
  if (!process.env.SESSION_SECRET) {
    if (!IS_DEV) {
      throw new Error("SESSION_SECRET environment variable is required");
    }
    // Dev-only convenience: sessions won't survive restarts, but the app
    // boots instead of failing readiness forever. Prod still fails fast
    // (here and in server/index.ts).
    console.warn("[auth] SESSION_SECRET not set — using a random dev-only session secret");
    process.env.SESSION_SECRET = randomBytes(32).toString("hex");
  }
  const sessionTtl = 7 * 24 * 60 * 60 * 1000;
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: true,
    ttl: sessionTtl,
    tableName: "sessions",
  });
  return session({
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: !IS_DEV,
      maxAge: sessionTtl,
    },
  });
}

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());

  app.use(passport.initialize());
  app.use(passport.session());

  // Local email/password strategy — always registered
  passport.use(
    new LocalStrategy(
      { usernameField: "email", passwordField: "password" },
      async (email, password, done) => {
        try {
          const bcrypt = await import("bcryptjs");
          const user = await authStorage.getUserByEmail(email.toLowerCase().trim());
          if (!user || !user.passwordHash) {
            return done(null, false, { message: "Invalid email or password" });
          }
          const valid = await bcrypt.compare(password, user.passwordHash);
          if (!valid) {
            return done(null, false, { message: "Invalid email or password" });
          }
          return done(null, { claims: { sub: user.id }, authMethod: "local" });
        } catch (err) {
          return done(err);
        }
      }
    )
  );

  passport.serializeUser((user: any, cb) => cb(null, user));
  passport.deserializeUser((user: any, cb) => cb(null, user));

  // Google OAuth strategy — registered if credentials are present
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          callbackURL: "/api/auth/google/callback",
          scope: ["profile", "email"],
        },
        async (_accessToken, _refreshToken, profile, done) => {
          try {
            const email = profile.emails?.[0]?.value ?? null;
            const photo = profile.photos?.[0]?.value ?? null;
            const user = await authStorage.upsertUser({
              id: profile.id,
              email,
              firstName: profile.name?.givenName ?? null,
              lastName: profile.name?.familyName ?? null,
              profileImageUrl: photo,
              ...(email ? { emailVerifiedAt: new Date() } : {}),
            });
            done(null, { claims: { sub: user.id }, authMethod: "google" });
          } catch (err) {
            done(err as Error);
          }
        }
      )
    );
  }

  if (IS_DEV) {
    console.log("[dev] Auth bypass enabled — all requests authenticated as dev-test-user");
    app.get("/api/login", (_req, res) => res.redirect("/"));
    app.get("/api/logout", (_req, res) => res.redirect("/"));
    app.get("/api/callback", (_req, res) => res.redirect("/"));
  }

  // Redirect-style logout for plain <a href="/api/logout"> links in the
  // client shells. POST /api/auth/logout (auth/routes.ts) is the JSON
  // variant; both destroy the session. In dev the IS_DEV stub above wins.
  app.get("/api/logout", (req, res) => {
    req.logout(() => res.redirect("/"));
  });
}

/**
 * The signed-in account on a route that also serves anonymous requests, or
 * null. Accepts exactly the sessions `isAuthenticated` accepts (and the dev
 * user in development), so a public route never trusts a session the
 * protected routes would refuse.
 */
export function signedInUserId(req: Parameters<RequestHandler>[0]): string | null {
  if (IS_DEV) return DEV_USER_ID;
  const user = req.user as any;
  if (typeof req.isAuthenticated !== "function" || !req.isAuthenticated() || !user?.claims?.sub) return null;
  return user.authMethod === "local" || user.authMethod === "google" || user.authMethod === "magic-link"
    ? String(user.claims.sub)
    : null;
}

export const isAuthenticated: RequestHandler = (req, res, next) => {
  if (IS_DEV) {
    assertDevOnly("auth bypass middleware");
    (req as any).user = { claims: { sub: DEV_USER_ID } };
    return next();
  }

  const user = req.user as any;

  if (!req.isAuthenticated() || !user?.claims?.sub) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  // Sessions created by our own login paths carry an authMethod tag; none
  // of them have refreshable token expiry, so pass through directly.
  if (
    user.authMethod === "local" ||
    user.authMethod === "google" ||
    user.authMethod === "magic-link"
  ) {
    return next();
  }

  return res.status(401).json({ message: "Unauthorized" });
};
