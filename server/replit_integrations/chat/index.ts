/**
 * server/replit_integrations/chat/index.ts
 *
 * Replit AI Integrations: chat REPL entrypoint (opt-in, NOT wired into main router).
 */

export { registerChatRoutes } from "./routes";
export { chatStorage, type IChatStorage } from "./storage";

