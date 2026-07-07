/**
 * server/replit_integrations/chat/storage.ts
 *
 * Replit AI Integrations: chat-conversation persistence stub. The underlying tables are not part of the active Aithos.Fit schema; see header note in the file.
 */

import { db } from "../../db";
// NOTE: `conversations` / `messages` tables are not part of the active
// app schema (this Replit AI Integrations stub predates the Aithos.Fit schema
// merge). We import as `any` so the file type-checks; the chat REPL
// route is opt-in and not wired into the main router.
const conversations = {} as any;
const messages = {} as any;
import { eq, desc } from "drizzle-orm";
export interface IChatStorage {
  getConversation(id: number): Promise<typeof conversations.$inferSelect | undefined>;
  getAllConversations(): Promise<(typeof conversations.$inferSelect)[]>;
  createConversation(title: string): Promise<typeof conversations.$inferSelect>;
  deleteConversation(id: number): Promise<void>;
  getMessagesByConversation(conversationId: number): Promise<(typeof messages.$inferSelect)[]>;
  createMessage(conversationId: number, role: string, content: string): Promise<typeof messages.$inferSelect>;
}
export const chatStorage: IChatStorage = {
  async getConversation(id: number) {
    const [conversation] = await db.select().from(conversations).where(eq(conversations.id, id));
    return conversation;
  },

  async getAllConversations() {
    return db.select().from(conversations).orderBy(desc(conversations.createdAt));
  },

  async createConversation(title: string) {
    // Stub table — see header note. Cast through `any` so the iterable
    // destructure type-checks against the placeholder return type.
    const [conversation] = (await db.insert(conversations).values({ title }).returning()) as any[];
    return conversation;
  },

  async deleteConversation(id: number) {
    await db.delete(messages).where(eq(messages.conversationId, id));
    await db.delete(conversations).where(eq(conversations.id, id));
  },

  async getMessagesByConversation(conversationId: number) {
    return db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(messages.createdAt);
  },

  async createMessage(conversationId: number, role: string, content: string) {
    const [message] = (await db.insert(messages).values({ conversationId, role, content }).returning()) as any[];
    return message;
  },
};

