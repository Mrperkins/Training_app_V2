/**
 * server/replit_integrations/auth/replitAuth.ts
 *
 * Replit AI Integrations: passport strategy for `Login with Replit` OIDC.
 */

import * as client from "openid-client";
import { Strategy, type VerifyFunction } from "openid-client/passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";

import passport from "passport";
import session from "express-session";
import type { Express, RequestHandler } from "express";
import memoize from "memoizee";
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

const getOidcConfig = memoize(
  async () => {
    // REPL_ID is Replit-specific; it is not set in GCP Cloud Run production.
    // This path should only be called when running inside a Replit workspace.
    if (!process.env.REPL_ID) {
      throw new Error("REPL_ID is required for Replit OIDC authentication");
    }
    return await client.discovery(
      new URL(process.env.ISSUER_URL ?? "https://replit.com/oidc"),
      process.env.REPL_ID
    );
  },
  { maxAge: 3600 * 1000 }
);
export function getSession() {
  if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET environment variable is required");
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

function updateUserSession(
  user: any,
  tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers
) {
  user.claims = tokens.claims();
  user.access_token = tokens.access_token;
  user.refresh_token = tokens.refresh_token;
  user.expires_at = user.claims?.exp;
}

async function upsertUser(claims: any) {
  await authStorage.upsertUser({
    id: claims["sub"],
    email: claims["email"],
    firstName: claims["first_name"],
    lastName: claims["last_name"],
    profileImageUrl: claims["profile_image_url"],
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
    return;
  }

  // Replit OIDC is only registered when REPL_ID is present (Replit workspace).
  // GCP Cloud Run uses Google OAuth + local auth instead.
  if (!process.env.REPL_ID) {
    console.log("[auth] REPL_ID not set — Replit OIDC strategy skipped (using Google OAuth + local auth)");
    return;
  }

  const config = await getOidcConfig();

  const verify: VerifyFunction = async (
    tokens: client.TokenEndpointResponse & client.TokenEndpointResponseHelpers,
    verified: passport.AuthenticateCallback
  ) => {
    const user = {};
    updateUserSession(user, tokens);
    await upsertUser(tokens.claims());
    verified(null, user);
  };

  const registeredStrategies = new Set<string>();

  const ensureStrategy = (domain: string) => {
    const strategyName = `replitauth:${domain}`;
    if (!registeredStrategies.has(strategyName)) {
      const strategy = new Strategy(
        {
          name: strategyName,
          config,
          scope: "openid email profile offline_access",
          callbackURL: `https://${domain}/api/callback`,
        },
        verify
      );
      passport.use(strategy);
      registeredStrategies.add(strategyName);
    }
  };

  app.get("/api/login", (req, res, next) => {
    ensureStrategy(req.hostname);
    // Clear any stale loginIntent from a previous interrupted session
    delete (req.session as any).loginIntent;
    // Store login intent (athlete | coach) for post-login role assignment
    const intent = req.query.intent;
    if (intent === "coach" || intent === "athlete") {
      (req.session as any).loginIntent = intent;
    }
    // Honour explicit returnTo (e.g. invite flow: /api/login?returnTo=/join/:token)
    // Otherwise route through the post-login handler for role-aware redirect
    if (req.query.returnTo && typeof req.query.returnTo === "string") {
      (req.session as any).returnTo = req.query.returnTo;
    } else {
      (req.session as any).returnTo = "/api/post-login";
    }
    passport.authenticate(`replitauth:${req.hostname}`, {
      prompt: "login consent",
      scope: ["openid", "email", "profile", "offline_access"],
    })(req, res, next);
  });

  app.get("/api/callback", (req, res, next) => {
    ensureStrategy(req.hostname);
    passport.authenticate(`replitauth:${req.hostname}`, {
      successReturnToOrRedirect: "/api/post-login",
      failureRedirect: "/api/login",
    })(req, res, next);
  });

  app.get("/api/logout", (req, res) => {
    req.logout(() => {
      res.redirect(
        client.buildEndSessionUrl(config, {
          client_id: process.env.REPL_ID ?? "",
          post_logout_redirect_uri: `${req.protocol}://${req.hostname}`,
        }).href
      );
    });
  });
}
export const isAuthenticated: RequestHandler = async (req, res, next) => {
  if (IS_DEV) {
    assertDevOnly("auth bypass middleware");
    (req as any).user = { claims: { sub: DEV_USER_ID } };
    return next();
  }

  const user = req.user as any;

  if (!req.isAuthenticated() || !user?.claims?.sub) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  // Local and Google auth users have no token expiry — pass through directly
  if (user.authMethod === "local" || user.authMethod === "google") {
    return next();
  }

  // OIDC users: check token expiry and refresh if needed
  if (!user.expires_at) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const now = Math.floor(Date.now() / 1000);
  if (now <= user.expires_at) {
    return next();
  }

  const refreshToken = user.refresh_token;
  if (!refreshToken) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  try {
    const config = await getOidcConfig();
    const tokenResponse = await client.refreshTokenGrant(config, refreshToken);
    updateUserSession(user, tokenResponse);
    return next();
  } catch (error) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
};
