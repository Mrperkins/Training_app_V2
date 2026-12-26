/**
 * shared/models/auth.ts
 *
 * Shared auth types (session shape, role enum) used on both client and server.
 */

import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, serial, timestamp, varchar } from "drizzle-orm/pg-core";

// Session storage table.
// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)]
);

// User storage table.
// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").unique(),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  passwordHash: varchar("password_hash"),
  // When she opened the link we emailed her (or signed in with Google).
  emailVerifiedAt: timestamp("email_verified_at"),
  // When she agreed to the terms and confirmed her age, and which wording (shared/signup.ts).
  termsAcceptedAt: timestamp("terms_accepted_at"),
  termsVersion: varchar("terms_version"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
/** Password-reset and confirm-email links (server/account-email.ts). Only a hash of the token is kept. */
export const accountTokens = pgTable("account_tokens", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  purpose: varchar("purpose").notNull(), // reset | verify
  email: varchar("email").notNull(),
  tokenHash: varchar("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("account_tokens_user_idx").on(t.userId, t.purpose)]);

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;
export type PublicUser = Omit<User, "passwordHash">;
