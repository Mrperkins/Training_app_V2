/**
 * server/replit_integrations/auth/index.ts
 *
 * Replit AI Integrations: auth module entrypoint.
 */

export { setupAuth, isAuthenticated, getSession, DEV_USER_ID, DEV_USER, assertDevOnly } from "./replitAuth";
export { authStorage, type IAuthStorage } from "./storage";
export { registerAuthRoutes } from "./routes";
