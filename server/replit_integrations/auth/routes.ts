import type { Express } from "express";
import { authStorage } from "./storage";
import { isAuthenticated, DEV_USER } from "./replitAuth";

// Register auth-specific routes
export function registerAuthRoutes(app: Express): void {
  app.get("/api/auth/user", isAuthenticated, async (req: any, res) => {
    try {
      if (process.env.NODE_ENV === "development") {
        return res.json(DEV_USER);
      }
      const userId = req.user.claims.sub;
      const user = await authStorage.getUser(userId);
      res.json(user);
    } catch (error) {
      console.error("Error fetching user:", error);
      res.status(500).json({ message: "Failed to fetch user" });
    }
  });
}
