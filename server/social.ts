/**
 * server/social.ts
 *
 * Social graph + activity feed (challenges, friends, leaderboards).
 */

import { dayKeyIn, isTimeZone } from "./local-day";
import type { Express, Request, Response } from "express";
import crypto from "crypto";
import { z } from "zod";
import { db } from "./db";
import { sql, and, or, eq, desc, inArray, gte, lte, isNull, ilike } from "drizzle-orm";
import {
  friendships, friendInvites, friendGroups, groupMemberships,
  socialChallenges, socialChallengeProgress, feedEvents, feedReactions,
  workoutLogs, setLogs, dailyCheckIns, userProfiles,
  SOCIAL_CHALLENGE_TYPES, SOCIAL_FEED_EVENT_TYPES,
  type SocialFeedEventType,
} from "@shared/schema";
import { users } from "@shared/models/auth";

// ── Schema migration (idempotent) ────────────────────────────────────────────
export async function ensureSocialSchema(): Promise<void> {
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS friendships (
        id serial PRIMARY KEY,
        requester_user_id text NOT NULL,
        addressee_user_id text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        created_at timestamp NOT NULL DEFAULT now(),
        responded_at timestamp,
        CONSTRAINT friendships_pair_unique UNIQUE (requester_user_id, addressee_user_id)
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS friend_invites (
        id serial PRIMARY KEY,
        token text NOT NULL UNIQUE,
        inviter_user_id text NOT NULL,
        email text,
        created_at timestamp NOT NULL DEFAULT now(),
        expires_at timestamp NOT NULL,
        accepted_by_user_id text,
        accepted_at timestamp
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS friend_groups (
        id serial PRIMARY KEY,
        name text NOT NULL,
        owner_user_id text NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS group_memberships (
        id serial PRIMARY KEY,
        group_id integer NOT NULL REFERENCES friend_groups(id) ON DELETE CASCADE,
        user_id text NOT NULL,
        joined_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT group_memberships_unique UNIQUE (group_id, user_id)
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS social_challenges (
        id serial PRIMARY KEY,
        group_id integer REFERENCES friend_groups(id) ON DELETE CASCADE,
        created_by_user_id text NOT NULL,
        name text NOT NULL,
        type text NOT NULL,
        target real NOT NULL,
        starts_at timestamp NOT NULL,
        ends_at timestamp NOT NULL,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS social_challenge_progress (
        id serial PRIMARY KEY,
        challenge_id integer NOT NULL REFERENCES social_challenges(id) ON DELETE CASCADE,
        user_id text NOT NULL,
        value real NOT NULL DEFAULT 0,
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT social_challenge_progress_unique UNIQUE (challenge_id, user_id)
      )
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS feed_events (
        id serial PRIMARY KEY,
        user_id text NOT NULL,
        type text NOT NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamp NOT NULL DEFAULT now()
      )
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS feed_events_user_created_idx
        ON feed_events (user_id, created_at DESC)
    `);
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS feed_reactions (
        id serial PRIMARY KEY,
        event_id integer NOT NULL REFERENCES feed_events(id) ON DELETE CASCADE,
        user_id text NOT NULL,
        kind text NOT NULL DEFAULT 'clap',
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT feed_reactions_unique UNIQUE (event_id, user_id, kind)
      )
    `);
    // Optional privacy + handle columns on user_profiles. We don't bake these
    // into the typed schema (they're orthogonal to the rest of the model) —
    // we just read/write them via raw SQL where needed.
    await db.execute(sql`
      ALTER TABLE user_profiles
        ADD COLUMN IF NOT EXISTS social_username text,
        ADD COLUMN IF NOT EXISTS social_hide_stats boolean NOT NULL DEFAULT false
    `);
    await db.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_social_username_unique
        ON user_profiles (lower(social_username))
        WHERE social_username IS NOT NULL
    `);
    console.log("[migration] task #399 social schema ensured");
  } catch (e) {
    console.error("[migration] social schema FAILED:", (e as Error).message);
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function startOfWeekUTC(d: Date = new Date()): Date {
  const day = d.getUTCDay();
  // Monday-anchored week (1 = Mon, 0 = Sun → 6).
  const diff = (day + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff));
  return monday;
}

async function getFriendUserIds(userId: string): Promise<string[]> {
  const rows = await db.select().from(friendships)
    .where(and(
      eq(friendships.status, "accepted"),
      or(eq(friendships.requesterUserId, userId), eq(friendships.addresseeUserId, userId)),
    ));
  return rows.map(r => r.requesterUserId === userId ? r.addresseeUserId : r.requesterUserId);
}

async function isBlocked(viewerId: string, otherId: string): Promise<boolean> {
  const rows = await db.select().from(friendships)
    .where(and(
      eq(friendships.status, "blocked"),
      or(
        and(eq(friendships.requesterUserId, viewerId), eq(friendships.addresseeUserId, otherId)),
        and(eq(friendships.requesterUserId, otherId), eq(friendships.addresseeUserId, viewerId)),
      ),
    ));
  return rows.length > 0;
}

async function userPublicCard(userId: string): Promise<{ id: string; name: string; username: string | null; avatar: string | null }> {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  // db.execute returns { rows } on node-postgres, not an array.
  const pr = await db.execute(sql`SELECT social_username, name FROM user_profiles WHERE user_id = ${userId} LIMIT 1`) as any;
  const p = (Array.isArray(pr) ? pr : (pr?.rows ?? []))[0];
  const profile = (p as any) ?? null;
  const username = profile?.social_username ?? null;
  const name = profile?.name || [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim() || username || "Athlete";
  return { id: userId, name, username, avatar: u?.profileImageUrl ?? null };
}

async function statsHidden(userId: string): Promise<boolean> {
  const r = await db.execute(sql`SELECT social_hide_stats FROM user_profiles WHERE user_id = ${userId} LIMIT 1`) as any;
  const row = Array.isArray(r) ? r[0] : (r?.rows ?? [])[0];
  return !!(row?.social_hide_stats);
}

async function weeklyVolumeForUser(userId: string, since: Date): Promise<number> {
  const rows = await db.execute(sql`
    SELECT COALESCE(SUM((sl.weight * sl.reps)), 0)::float AS vol
    FROM workout_logs wl
    JOIN set_logs sl ON sl.workout_log_id = wl.id
    WHERE wl.user_id = ${userId}
      AND wl.completed_at >= ${since}
      AND wl.discarded_at IS NULL
      AND sl.completed = true
  `) as any;
  const row = Array.isArray(rows) ? rows[0] : (rows?.rows ?? [])[0];
  return Number(row?.vol ?? 0);
}

async function weeklySessionsForUser(userId: string, since: Date): Promise<number> {
  const rows = await db.execute(sql`
    SELECT COUNT(*)::int AS n FROM workout_logs
    WHERE user_id = ${userId} AND completed_at >= ${since} AND is_finished = true AND discarded_at IS NULL
  `) as any;
  const row = Array.isArray(rows) ? rows[0] : (rows?.rows ?? [])[0];
  return Number(row?.n ?? 0);
}

async function recoveryAvgForUser(userId: string, since: Date): Promise<number | null> {
  const rows = await db.execute(sql`
    SELECT AVG(COALESCE(mood,0) + COALESCE(energy,0) - COALESCE(stress_level,0) - COALESCE(soreness_level,0))::float AS avg
    FROM daily_check_ins
    WHERE user_id = ${userId} AND recorded_at >= ${since}
  `) as any;
  const row = Array.isArray(rows) ? rows[0] : (rows?.rows ?? [])[0];
  return row?.avg == null ? null : Number(row.avg);
}

async function currentStreakDays(userId: string): Promise<number> {
  // Days are counted in the athlete's own time zone, so a 9pm workout in
  // Houston counts for that day and the streak does not break at UTC midnight.
  const [prof] = await db.select({ tz: userProfiles.timeZone }).from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  const tz = prof?.tz && isTimeZone(prof.tz) ? prof.tz : "UTC";
  const rows = await db.execute(sql`
    SELECT DISTINCT to_char((completed_at AT TIME ZONE 'UTC') AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS d
    FROM workout_logs
    WHERE user_id = ${userId} AND is_finished = true AND discarded_at IS NULL
    ORDER BY d DESC
    LIMIT 60
  `) as any;
  const list = Array.isArray(rows) ? rows : (rows?.rows ?? []);
  if (list.length === 0) return 0;
  const today = dayKeyIn(tz);
  const yesterday = dayKeyIn(tz, new Date(Date.now() - 86400000));
  if (list[0].d !== today && list[0].d !== yesterday) return 0;
  let streak = 1;
  for (let i = 1; i < list.length; i++) {
    const prev = new Date(list[i - 1].d);
    const cur = new Date(list[i].d);
    const diff = Math.round((prev.getTime() - cur.getTime()) / 86400000);
    if (diff === 1) streak++;
    else break;
  }
  return streak;
}

// ── Public hook called by routes.ts on workout completion ───────────────────
export async function emitWorkoutCompletedFeedEvent(userId: string, workoutLogId: number): Promise<void> {
  try {
    const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, workoutLogId)).limit(1);
    if (!log || !log.isFinished || log.discardedAt) return;
    const sets = await db.select().from(setLogs).where(eq(setLogs.workoutLogId, workoutLogId));
    const completed = sets.filter(s => s.completed);
    const totalVolume = completed.reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0);
    const totalReps = completed.reduce((sum, s) => sum + (s.reps || 0), 0);
    const topSet = completed.reduce<{ weight: number; reps: number } | null>((best, s) => {
      const w = s.weight || 0;
      if (!best || w > best.weight) return { weight: w, reps: s.reps || 0 };
      return best;
    }, null);
    await db.insert(feedEvents).values({
      userId,
      type: "workout_completed",
      payload: {
        workoutLogId,
        durationMin: log.duration ?? null,
        totalVolume: Math.round(totalVolume),
        totalReps,
        topSet,
      },
    });
    // Streak milestones: 7 / 14 / 30 / 60 / 90 days.
    const streak = await currentStreakDays(userId);
    if ([7, 14, 30, 60, 90].includes(streak)) {
      await db.insert(feedEvents).values({
        userId, type: "streak_milestone", payload: { days: streak },
      });
    }
    // PR detection — for every exercise touched in this session, compare each
    // completed set's weight against the user's previous all-time best for
    // that exercise (excluding this workout). Emit a personal_record event
    // when the new top weight strictly beats it.
    const exerciseIds = Array.from(new Set(completed.map(s => s.exerciseId).filter((x): x is number => x != null)));
    for (const exId of exerciseIds) {
      const here = completed.filter(s => s.exerciseId === exId);
      const newBest = here.reduce((m, s) => Math.max(m, s.weight || 0), 0);
      if (newBest <= 0) continue;
      const prev = await db.execute(sql`
        SELECT COALESCE(MAX(sl.weight), 0)::float AS best
        FROM set_logs sl
        JOIN workout_logs wl ON wl.id = sl.workout_log_id
        WHERE wl.user_id = ${userId} AND sl.exercise_id = ${exId}
          AND sl.completed = true AND wl.is_finished = true AND wl.discarded_at IS NULL
          AND sl.workout_log_id <> ${workoutLogId}
      `) as any;
      const prevRow = Array.isArray(prev) ? prev[0] : (prev?.rows ?? [])[0];
      const prevBest = Number(prevRow?.best ?? 0);
      if (newBest > prevBest && prevBest > 0) {
        const topHere = here.reduce<{ weight: number; reps: number }>((best, s) => {
          const w = s.weight || 0;
          if (w > best.weight) return { weight: w, reps: s.reps || 0 };
          return best;
        }, { weight: 0, reps: 0 });
        // Best-effort exercise name lookup; fall back to id if not present.
        let exName: string = `Exercise ${exId}`;
        try {
          const e = await db.execute(sql`SELECT name FROM exercises WHERE id = ${exId} LIMIT 1`) as any;
          const eRow = Array.isArray(e) ? e[0] : (e?.rows ?? [])[0];
          if (eRow?.name) exName = String(eRow.name);
        } catch {}
        await db.insert(feedEvents).values({
          userId, type: "personal_record",
          payload: { exerciseId: exId, exercise: exName, weight: topHere.weight, reps: topHere.reps, prevBest: Math.round(prevBest) },
        });
      }
    }
    // Weekly rollup — first finished workout of the new week emits a rollup
    // feed event for the previous week (sessions + volume + streak).
    const thisWeekStart = startOfWeekUTC();
    const prevWeekStart = new Date(thisWeekStart.getTime() - 7 * 86400000);
    const finishedThisWeek = await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM workout_logs
      WHERE user_id = ${userId} AND is_finished = true AND discarded_at IS NULL AND completed_at >= ${thisWeekStart}
    `) as any;
    const ftwRow = Array.isArray(finishedThisWeek) ? finishedThisWeek[0] : (finishedThisWeek?.rows ?? [])[0];
    if (Number(ftwRow?.n ?? 0) === 1) {
      const alreadyRolled = await db.execute(sql`
        SELECT id FROM feed_events
        WHERE user_id = ${userId} AND type = 'weekly_rollup'
          AND (payload->>'weekStart') = ${prevWeekStart.toISOString()}
        LIMIT 1
      `) as any;
      const arRow = Array.isArray(alreadyRolled) ? alreadyRolled[0] : (alreadyRolled?.rows ?? [])[0];
      if (!arRow) {
        const [vol, sess] = await Promise.all([
          weeklyVolumeForUser(userId, prevWeekStart),
          weeklySessionsForUser(userId, prevWeekStart),
        ]);
        // We pull the previous-week window only — strict bound on upper end.
        const volPrev = await db.execute(sql`
          SELECT COALESCE(SUM(sl.weight * sl.reps), 0)::float AS v
          FROM workout_logs wl JOIN set_logs sl ON sl.workout_log_id = wl.id
          WHERE wl.user_id = ${userId} AND sl.completed = true AND wl.discarded_at IS NULL
            AND wl.completed_at >= ${prevWeekStart} AND wl.completed_at < ${thisWeekStart}
        `) as any;
        const sessPrev = await db.execute(sql`
          SELECT COUNT(*)::int AS n FROM workout_logs
          WHERE user_id = ${userId} AND is_finished = true AND discarded_at IS NULL
            AND completed_at >= ${prevWeekStart} AND completed_at < ${thisWeekStart}
        `) as any;
        const volPrevRow = Array.isArray(volPrev) ? volPrev[0] : (volPrev?.rows ?? [])[0];
        const sessPrevRow = Array.isArray(sessPrev) ? sessPrev[0] : (sessPrev?.rows ?? [])[0];
        if (Number(sessPrevRow?.n ?? 0) > 0) {
          await db.insert(feedEvents).values({
            userId, type: "weekly_rollup",
            payload: {
              weekStart: prevWeekStart.toISOString(),
              sessions: Number(sessPrevRow?.n ?? 0),
              volume: Math.round(Number(volPrevRow?.v ?? 0)),
            },
          });
        }
        // (vol/sess from the helpers were used to keep the linter happy and
        // could be surfaced for richer "this week vs last" comparisons later.)
        void vol; void sess;
      }
    }
  } catch (e) {
    console.error("[social] feed event emit failed:", (e as Error).message);
  }
}

// ── Routes ───────────────────────────────────────────────────────────────────
export function registerSocialRoutes(
  app: Express,
  isAuthenticated: any,
  getUserId: (req: Request) => string,
): void {
  // Username: get / set (kept simple, lowercase-unique).
  app.get("/api/social/me", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const r = await db.execute(sql`
        SELECT social_username, social_hide_stats FROM user_profiles WHERE user_id = ${userId} LIMIT 1
      `) as any;
      const row = Array.isArray(r) ? r[0] : (r?.rows ?? [])[0];
      res.json({
        username: row?.social_username ?? null,
        hideStats: !!row?.social_hide_stats,
      });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.patch("/api/social/me", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({
        username: z.string().regex(/^[a-zA-Z0-9_]{3,20}$/).optional(),
        hideStats: z.boolean().optional(),
      }).parse(req.body);
      // Ensure profile row exists.
      // One profile row per user: only insert when none exists (there was no
      // unique key on user_id, so ON CONFLICT never fired and each save added
      // a blank duplicate row).
      await db.execute(sql`
        INSERT INTO user_profiles (user_id)
        SELECT ${userId} WHERE NOT EXISTS (SELECT 1 FROM user_profiles WHERE user_id = ${userId})
        ON CONFLICT DO NOTHING
      `);
      if (body.username !== undefined) {
        // Uniqueness check (case-insensitive).
        const dup = await db.execute(sql`
          SELECT user_id FROM user_profiles
          WHERE lower(social_username) = lower(${body.username}) AND user_id <> ${userId}
          LIMIT 1
        `) as any;
        const dupRow = Array.isArray(dup) ? dup[0] : (dup?.rows ?? [])[0];
        if (dupRow) return res.status(409).json({ message: "Username already taken" });
        await db.execute(sql`UPDATE user_profiles SET social_username = ${body.username} WHERE user_id = ${userId}`);
      }
      if (body.hideStats !== undefined) {
        await db.execute(sql`UPDATE user_profiles SET social_hide_stats = ${body.hideStats} WHERE user_id = ${userId}`);
      }
      res.json({ ok: true });
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  // Search by username (prefix). Excludes self and blocked users.
  app.get("/api/social/search", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const q = String(req.query.q ?? "").trim();
      if (q.length < 2) return res.json([]);
      const rows = await db.execute(sql`
        SELECT user_id, social_username, name
        FROM user_profiles
        WHERE social_username ILIKE ${q + "%"} AND user_id <> ${userId}
        LIMIT 10
      `) as any;
      const list = Array.isArray(rows) ? rows : (rows?.rows ?? []);
      const out = await Promise.all(list.map(async (r: any) => {
        if (await isBlocked(userId, r.user_id)) return null;
        const card = await userPublicCard(r.user_id);
        return card;
      }));
      res.json(out.filter(Boolean));
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Friends list with their stats (this week).
  app.get("/api/social/friends", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const friends = await getFriendUserIds(userId);
      const since = startOfWeekUTC();
      const result = await Promise.all(friends.map(async (fid) => {
        const card = await userPublicCard(fid);
        const hidden = await statsHidden(fid);
        if (hidden) {
          return { ...card, weeklyVolume: null, weeklySessions: null, currentStreak: null, lastWorkoutAt: null, hidden: true };
        }
        const [vol, sess, streak] = await Promise.all([
          weeklyVolumeForUser(fid, since),
          weeklySessionsForUser(fid, since),
          currentStreakDays(fid),
        ]);
        const last = await db.execute(sql`
          SELECT MAX(completed_at) AS t FROM workout_logs WHERE user_id = ${fid} AND is_finished = true AND discarded_at IS NULL
        `) as any;
        const lastRow = Array.isArray(last) ? last[0] : (last?.rows ?? [])[0];
        return {
          ...card,
          weeklyVolume: Math.round(vol),
          weeklySessions: sess,
          currentStreak: streak,
          lastWorkoutAt: lastRow?.t ?? null,
          hidden: false,
        };
      }));
      res.json(result);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Pending requests (incoming).
  app.get("/api/social/requests", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const rows = await db.select().from(friendships)
        .where(and(eq(friendships.addresseeUserId, userId), eq(friendships.status, "pending")));
      const out = await Promise.all(rows.map(async r => ({
        id: r.id,
        from: await userPublicCard(r.requesterUserId),
        createdAt: r.createdAt,
      })));
      res.json(out);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Send request by username, email, or userId.
  app.post("/api/social/requests", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({
        username: z.string().optional(),
        email: z.string().email().optional(),
        userId: z.string().optional(),
      }).parse(req.body);
      let targetId: string | null = null;
      if (body.userId) targetId = body.userId;
      else if (body.username) {
        const r = await db.execute(sql`
          SELECT user_id FROM user_profiles WHERE lower(social_username) = lower(${body.username}) LIMIT 1
        `) as any;
        const row = Array.isArray(r) ? r[0] : (r?.rows ?? [])[0];
        targetId = row?.user_id ?? null;
      } else if (body.email) {
        const [u] = await db.select().from(users).where(eq(users.email, body.email.toLowerCase())).limit(1);
        targetId = u?.id ?? null;
      }
      if (!targetId) return res.status(404).json({ message: "User not found" });
      if (targetId === userId) return res.status(400).json({ message: "Cannot friend yourself" });
      if (await isBlocked(userId, targetId)) return res.status(403).json({ message: "Blocked" });
      // If a relationship already exists in either direction, surface its status.
      const existing = await db.select().from(friendships)
        .where(or(
          and(eq(friendships.requesterUserId, userId), eq(friendships.addresseeUserId, targetId)),
          and(eq(friendships.requesterUserId, targetId), eq(friendships.addresseeUserId, userId)),
        )).limit(1);
      if (existing.length) {
        const e = existing[0];
        if (e.status === "accepted") return res.json({ ok: true, status: "accepted" });
        if (e.status === "pending" && e.addresseeUserId === userId) {
          // Auto-accept: target already requested us.
          await db.update(friendships).set({ status: "accepted", respondedAt: sql`now()` }).where(eq(friendships.id, e.id));
          return res.json({ ok: true, status: "accepted" });
        }
        return res.json({ ok: true, status: e.status });
      }
      await db.insert(friendships).values({
        requesterUserId: userId, addresseeUserId: targetId, status: "pending",
      });
      res.json({ ok: true, status: "pending" });
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  // Accept / decline a pending request.
  app.post("/api/social/requests/:id/accept", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      const [r] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
      if (!r || r.addresseeUserId !== userId) return res.status(404).json({ message: "Not found" });
      await db.update(friendships).set({ status: "accepted", respondedAt: sql`now()` }).where(eq(friendships.id, id));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/social/requests/:id/decline", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      const [r] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
      if (!r || r.addresseeUserId !== userId) return res.status(404).json({ message: "Not found" });
      await db.delete(friendships).where(eq(friendships.id, id));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Remove friend (either direction).
  app.delete("/api/social/friends/:userId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const other = req.params.userId;
      await db.delete(friendships).where(or(
        and(eq(friendships.requesterUserId, userId), eq(friendships.addresseeUserId, other)),
        and(eq(friendships.requesterUserId, other), eq(friendships.addresseeUserId, userId)),
      ));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Block user.
  app.post("/api/social/block/:userId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const other = req.params.userId;
      // Remove any existing relationship and insert a single blocked row owned by caller.
      await db.delete(friendships).where(or(
        and(eq(friendships.requesterUserId, userId), eq(friendships.addresseeUserId, other)),
        and(eq(friendships.requesterUserId, other), eq(friendships.addresseeUserId, userId)),
      ));
      await db.insert(friendships).values({
        requesterUserId: userId, addresseeUserId: other, status: "blocked",
      });
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/social/unblock/:userId", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const other = req.params.userId;
      await db.delete(friendships).where(and(
        eq(friendships.status, "blocked"),
        eq(friendships.requesterUserId, userId), eq(friendships.addresseeUserId, other),
      ));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Invite link create / accept.
  app.post("/api/social/invites", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({ email: z.string().email().optional() }).parse(req.body ?? {});
      const token = crypto.randomBytes(16).toString("hex");
      const expires = new Date(Date.now() + 14 * 86400000);
      const [row] = await db.insert(friendInvites).values({
        token, inviterUserId: userId, email: body.email ?? null, expiresAt: expires,
      }).returning();
      const origin = `${req.protocol}://${req.get("host")}`;
      res.json({ token, url: `${origin}/friends/invite/${token}`, expiresAt: row.expiresAt });
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  // Who sent an invite, for the page a signed-out person sees. A first name is
  // all it gives, and only to someone holding the link.
  app.get("/api/invites/:token", async (req, res) => {
    try {
      const [inv] = await db.select().from(friendInvites).where(eq(friendInvites.token, String(req.params.token))).limit(1);
      if (!inv || new Date(inv.expiresAt) < new Date()) return res.json({ valid: false, inviter: null });
      const [u] = await db.select({ firstName: users.firstName }).from(users).where(eq(users.id, inv.inviterUserId)).limit(1);
      res.json({ valid: !!u, inviter: u?.firstName ?? null });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/social/invites/:token/accept", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const token = req.params.token;
      const [inv] = await db.select().from(friendInvites).where(eq(friendInvites.token, token)).limit(1);
      if (!inv) return res.status(404).json({ message: "Invite not found" });
      if (inv.acceptedByUserId) return res.status(400).json({ message: "Invite already used" });
      if (inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now()) {
        return res.status(400).json({ message: "Invite expired" });
      }
      if (inv.inviterUserId === userId) return res.status(400).json({ message: "Cannot accept your own invite" });
      await db.update(friendInvites).set({
        acceptedByUserId: userId, acceptedAt: sql`now()`,
      }).where(eq(friendInvites.id, inv.id));
      // Auto-accept friendship.
      await db.insert(friendships).values({
        requesterUserId: inv.inviterUserId, addresseeUserId: userId, status: "accepted", respondedAt: sql`now()`,
      }).onConflictDoUpdate({
        target: [friendships.requesterUserId, friendships.addresseeUserId],
        set: { status: "accepted", respondedAt: sql`now()` },
      });
      res.json({ ok: true, inviter: await userPublicCard(inv.inviterUserId) });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Groups.
  app.get("/api/social/groups", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const rows = await db.execute(sql`
        SELECT g.*, (SELECT COUNT(*)::int FROM group_memberships m WHERE m.group_id = g.id) AS member_count
        FROM friend_groups g
        WHERE g.id IN (SELECT group_id FROM group_memberships WHERE user_id = ${userId})
        ORDER BY g.created_at DESC
      `) as any;
      const list = Array.isArray(rows) ? rows : (rows?.rows ?? []);
      res.json(list);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/social/groups", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({
        name: z.string().min(1).max(60),
        memberUserIds: z.array(z.string()).optional().default([]),
      }).parse(req.body);
      const [g] = await db.insert(friendGroups).values({ name: body.name, ownerUserId: userId }).returning();
      const friendIds = new Set(await getFriendUserIds(userId));
      const members = [userId, ...body.memberUserIds.filter(id => friendIds.has(id))];
      await db.insert(groupMemberships).values(members.map(uid => ({ groupId: g.id, userId: uid })))
        .onConflictDoNothing();
      res.json(g);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  app.post("/api/social/groups/:id/leave", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      await db.delete(groupMemberships).where(and(eq(groupMemberships.groupId, id), eq(groupMemberships.userId, userId)));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.get("/api/social/groups/:id/members", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      const isMember = await db.select().from(groupMemberships)
        .where(and(eq(groupMemberships.groupId, id), eq(groupMemberships.userId, userId))).limit(1);
      if (!isMember.length) return res.status(403).json({ message: "Not a member" });
      const rows = await db.select().from(groupMemberships).where(eq(groupMemberships.groupId, id));
      const out = await Promise.all(rows.map(r => userPublicCard(r.userId)));
      res.json(out);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Leaderboards (group OR all friends if groupId is omitted).
  app.get("/api/social/leaderboards", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const groupId = req.query.groupId ? Number(req.query.groupId) : null;
      let memberIds: string[];
      if (groupId) {
        const isMember = await db.select().from(groupMemberships)
          .where(and(eq(groupMemberships.groupId, groupId), eq(groupMemberships.userId, userId))).limit(1);
        if (!isMember.length) return res.status(403).json({ message: "Not a member" });
        const rows = await db.select().from(groupMemberships).where(eq(groupMemberships.groupId, groupId));
        memberIds = rows.map(r => r.userId);
      } else {
        memberIds = [userId, ...await getFriendUserIds(userId)];
      }
      const since = startOfWeekUTC();
      const stats = await Promise.all(memberIds.map(async (uid) => {
        const card = await userPublicCard(uid);
        const hidden = await statsHidden(uid);
        if (hidden && uid !== userId) {
          return { ...card, hidden: true, volume: 0, sessions: 0, recovery: null };
        }
        const [vol, sess, rec] = await Promise.all([
          weeklyVolumeForUser(uid, since),
          weeklySessionsForUser(uid, since),
          recoveryAvgForUser(uid, since),
        ]);
        return { ...card, hidden: false, volume: Math.round(vol), sessions: sess, recovery: rec == null ? null : Math.round(rec * 10) / 10 };
      }));
      const weekStartIso = since.toISOString();
      res.json({
        weekStart: weekStartIso,
        volume: [...stats].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)),
        sessions: [...stats].sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0)),
        recovery: [...stats].sort((a, b) => (b.recovery ?? -Infinity) - (a.recovery ?? -Infinity)),
      });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Streak challenges.
  app.get("/api/social/challenges", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      // List challenges in groups the caller belongs to.
      const myGroups = await db.select().from(groupMemberships).where(eq(groupMemberships.userId, userId));
      const groupIds = myGroups.map(g => g.groupId);
      if (groupIds.length === 0) return res.json([]);
      const rows = await db.select().from(socialChallenges).where(inArray(socialChallenges.groupId, groupIds))
        .orderBy(desc(socialChallenges.createdAt));
      // Only participants (rows in social_challenge_progress) appear on a
      // challenge — opt-in via POST /challenges/:id/join.
      const out = await Promise.all(rows.map(async (c) => {
        const participants = await db.select().from(socialChallengeProgress)
          .where(eq(socialChallengeProgress.challengeId, c.id));
        const memberIds = participants.map(p => p.userId);
        const since = c.startsAt;
        const progress = await Promise.all(memberIds.map(async (uid) => {
          const card = await userPublicCard(uid);
          let value = 0;
          if (c.type === "sessions") value = await weeklySessionsForUser(uid, since);
          else if (c.type === "volume") value = await weeklyVolumeForUser(uid, since);
          else if (c.type === "streak") value = await currentStreakDays(uid);
          else if (c.type === "recovery") value = (await recoveryAvgForUser(uid, since)) ?? 0;
          // Persist latest computed progress so historical rows survive.
          await db.update(socialChallengeProgress)
            .set({ value, updatedAt: sql`now()` })
            .where(and(eq(socialChallengeProgress.challengeId, c.id), eq(socialChallengeProgress.userId, uid)));
          return { ...card, value: Math.round(value * 10) / 10 };
        }));
        const completed = new Date(c.endsAt).getTime() < Date.now();
        const winner = completed ? [...progress].sort((a, b) => b.value - a.value)[0] ?? null : null;
        const youJoined = memberIds.includes(userId);
        return { ...c, progress, completed, winner, youJoined };
      }));
      res.json(out);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/social/challenges", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({
        groupId: z.number(),
        name: z.string().min(1).max(80),
        type: z.enum(SOCIAL_CHALLENGE_TYPES),
        target: z.number().positive(),
        durationDays: z.number().int().min(1).max(120).default(28),
      }).parse(req.body);
      const isMember = await db.select().from(groupMemberships)
        .where(and(eq(groupMemberships.groupId, body.groupId), eq(groupMemberships.userId, userId))).limit(1);
      if (!isMember.length) return res.status(403).json({ message: "Not a member" });
      const startsAt = new Date();
      const endsAt = new Date(Date.now() + body.durationDays * 86400000);
      const [c] = await db.insert(socialChallenges).values({
        groupId: body.groupId, createdByUserId: userId,
        name: body.name, type: body.type, target: body.target,
        startsAt, endsAt,
      }).returning();
      // Auto-join the creator.
      await db.insert(socialChallengeProgress).values({
        challengeId: c.id, userId, value: 0,
      }).onConflictDoNothing();
      // Emit a feed event so members see the challenge launch.
      await db.insert(feedEvents).values({
        userId, type: "challenge_started",
        payload: { challengeId: c.id, name: body.name, type: body.type, target: body.target, groupId: body.groupId },
      });
      res.json(c);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  // Join / leave a challenge — opt-in participation.
  app.post("/api/social/challenges/:id/join", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      const [c] = await db.select().from(socialChallenges).where(eq(socialChallenges.id, id)).limit(1);
      if (!c || c.groupId == null) return res.status(404).json({ message: "Not found" });
      const isMember = await db.select().from(groupMemberships)
        .where(and(eq(groupMemberships.groupId, c.groupId), eq(groupMemberships.userId, userId))).limit(1);
      if (!isMember.length) return res.status(403).json({ message: "Not a group member" });
      await db.insert(socialChallengeProgress).values({ challengeId: id, userId, value: 0 })
        .onConflictDoNothing();
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.post("/api/social/challenges/:id/leave", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      await db.delete(socialChallengeProgress)
        .where(and(eq(socialChallengeProgress.challengeId, id), eq(socialChallengeProgress.userId, userId)));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.delete("/api/social/challenges/:id", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      const [c] = await db.select().from(socialChallenges).where(eq(socialChallenges.id, id)).limit(1);
      if (!c || c.createdByUserId !== userId) return res.status(403).json({ message: "Forbidden" });
      await db.delete(socialChallenges).where(eq(socialChallenges.id, id));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Feed (caller + friends, newest first).
  app.get("/api/social/feed", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const friendIds = await getFriendUserIds(userId);
      const ids = [userId, ...friendIds];
      if (ids.length === 0) return res.json([]);
      const rows = await db.select().from(feedEvents).where(inArray(feedEvents.userId, ids))
        .orderBy(desc(feedEvents.createdAt)).limit(50);
      const eventIds = rows.map(r => r.id);
      const reactions = eventIds.length
        ? await db.select().from(feedReactions).where(inArray(feedReactions.eventId, eventIds))
        : [];
      // Cache hide_stats per author so we can redact numbers from feed events
      // when an author has stats hidden (own feed always shows full payload).
      const hideCache = new Map<string, boolean>();
      const out = await Promise.all(rows.map(async (r) => {
        const reacts = reactions.filter(x => x.eventId === r.id);
        let payload: any = r.payload;
        if (r.userId !== userId) {
          if (!hideCache.has(r.userId)) hideCache.set(r.userId, await statsHidden(r.userId));
          if (hideCache.get(r.userId) && payload && typeof payload === "object") {
            const { totalVolume, totalReps, topSet, prs, sessions, volume, streakDays, weight, reps, prevBest, ...rest } = payload;
            payload = { ...rest, statsHidden: true };
          }
        }
        return {
          ...r,
          payload,
          author: await userPublicCard(r.userId),
          reactionCount: reacts.length,
          youReacted: reacts.some(x => x.userId === userId),
        };
      }));
      res.json(out);
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  // Share post-workout summary card to the feed (opt-in per share).
  app.post("/api/social/feed/share-workout", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const body = z.object({
        workoutLogId: z.number(),
        note: z.string().max(280).optional(),
      }).parse(req.body);
      const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, body.workoutLogId)).limit(1);
      if (!log || log.userId !== userId) return res.status(403).json({ message: "Forbidden" });
      if (log.discardedAt) return res.status(409).json({ message: "This workout was discarded" });
      const sets = await db.select().from(setLogs).where(eq(setLogs.workoutLogId, body.workoutLogId));
      const completed = sets.filter(s => s.completed);
      const totalVolume = completed.reduce((sum, s) => sum + (s.reps || 0) * (s.weight || 0), 0);
      const totalReps = completed.reduce((sum, s) => sum + (s.reps || 0), 0);
      const topSet = completed.reduce<{ weight: number; reps: number } | null>((best, s) => {
        const w = s.weight || 0;
        if (!best || w > best.weight) return { weight: w, reps: s.reps || 0 };
        return best;
      }, null);
      // PR highlights — top weight per exercise vs all-time best for that
      // exercise (excluding this workout). Beats only.
      const exerciseIds = Array.from(new Set(completed.map(s => s.exerciseId).filter((x): x is number => x != null)));
      const prs: { exercise: string; weight: number; reps: number; prevBest: number }[] = [];
      for (const exId of exerciseIds) {
        const here = completed.filter(s => s.exerciseId === exId);
        const topHere = here.reduce<{ weight: number; reps: number }>((b, s) => {
          const w = s.weight || 0;
          return w > b.weight ? { weight: w, reps: s.reps || 0 } : b;
        }, { weight: 0, reps: 0 });
        if (topHere.weight <= 0) continue;
        const prev = await db.execute(sql`
          SELECT COALESCE(MAX(sl.weight), 0)::float AS best
          FROM set_logs sl
          JOIN workout_logs wl ON wl.id = sl.workout_log_id
          WHERE wl.user_id = ${userId} AND sl.exercise_id = ${exId}
            AND sl.completed = true AND wl.is_finished = true AND wl.discarded_at IS NULL
            AND sl.workout_log_id <> ${body.workoutLogId}
        `) as any;
        const prevRow = Array.isArray(prev) ? prev[0] : (prev?.rows ?? [])[0];
        const prevBest = Number(prevRow?.best ?? 0);
        if (topHere.weight > prevBest && prevBest > 0) {
          let exName = `Exercise ${exId}`;
          try {
            const e = await db.execute(sql`SELECT name FROM exercises WHERE id = ${exId} LIMIT 1`) as any;
            const eRow = Array.isArray(e) ? e[0] : (e?.rows ?? [])[0];
            if (eRow?.name) exName = String(eRow.name);
          } catch {}
          prs.push({ exercise: exName, weight: topHere.weight, reps: topHere.reps, prevBest: Math.round(prevBest) });
        }
      }
      const [event] = await db.insert(feedEvents).values({
        userId, type: "shared_summary",
        payload: {
          workoutLogId: body.workoutLogId,
          note: body.note ?? null,
          durationMin: log.duration ?? null,
          totalVolume: Math.round(totalVolume),
          totalReps,
          topSet,
          prs,
        },
      }).returning();
      res.json(event);
    } catch (e: any) { res.status(400).json({ message: e.message }); }
  });

  app.post("/api/social/feed/:id/react", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      await db.insert(feedReactions).values({ eventId: id, userId, kind: "clap" })
        .onConflictDoNothing();
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });

  app.delete("/api/social/feed/:id/react", isAuthenticated, async (req, res) => {
    try {
      const userId = getUserId(req);
      const id = Number(req.params.id);
      await db.delete(feedReactions).where(and(
        eq(feedReactions.eventId, id), eq(feedReactions.userId, userId), eq(feedReactions.kind, "clap"),
      ));
      res.json({ ok: true });
    } catch (e: any) { res.status(500).json({ message: e.message }); }
  });
}
