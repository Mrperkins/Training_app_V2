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

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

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

      // Store intent so post-login can assign role
      (req.session as any).loginIntent = intent ?? "athlete";

      // Log the new user in
      req.login({ claims: { sub: user.id }, authMethod: "local" }, async (err: any) => {
        if (err) {
          console.error("Login after register failed:", err);
          return res.status(500).json({ message: "Registration succeeded but login failed" });
        }
        res.json(toPublicUser(user));
      });
    } catch (error) {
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

    passport.authenticate("local", (err: any, user: any, info: any) => {
      if (err) return next(err);
      if (!user) {
        return res.status(401).json({ message: info?.message ?? "Invalid email or password" });
      }
      req.login(user, (loginErr: any) => {
        if (loginErr) return next(loginErr);
        res.json({ ok: true });
      });
    })(req, res, next);
  });

  // Universal logout — works for both local and OIDC sessions
  app.post("/api/auth/logout", (req, res) => {
    req.logout(() => {
      res.json({ ok: true });
    });
  });
}
