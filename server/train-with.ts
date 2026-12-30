/**
 * server/train-with.ts
 *
 * Battle buddies (two-way accountability) and Train With creator channels:
 * a creator's logged sessions become "drops" their fans can do the same day,
 * scaled to each fan's own strength and readiness, plus the creator's meals
 * sized to the fan's targets and channel challenges. Rules live in
 * shared/train-with.ts; billing helpers in server/stripe-service.ts.
 */
import type { Express, Request } from "express";
import crypto from "crypto";
import { z } from "zod";
import { db } from "./db";
import { storage } from "./storage";
import { canAssignProgram } from "@shared/program-access";
import { sql, and, or, eq, desc, inArray, gte, isNull } from "drizzle-orm";
import {
  buddyPairs, buddyNudges, creators, creatorFollows, creatorDrops, creatorDropCompletions,
  creatorMealPlans, creatorChallenges, creatorChallengeMembers, friendships, friendInvites,
  creatorLiveSessions, creatorLiveParticipants,
  workoutLogs, setLogs, exercises, programs, programWorkouts, programExercises, userPrograms, userProfiles,
  type Creator, type PlanDay,
} from "@shared/schema";
import { users } from "@shared/models/auth";
import { publishLive, subscribeLive } from "./live-bus";
import { HttpError, sendRouteError } from "./http-errors";
import {
  MAX_BUDDIES, planCompletion, headToHeadScore, buddyStreakWeeks, weekKey, estimate1rm, scaleLoad,
  readinessAdjustSets, portionFactor, nutritionAllowed, normalizeSlug, isValidSlug, channelReadiness,
  followIsLive, clampAddonPrice, PLATFORM_FEE_PERCENT, addonSplit, liveIsActive, LIVE_MAX_HOURS,
} from "@shared/train-with";

type GetUserId = (req: Request) => string;

const rows = (r: any): any[] => (Array.isArray(r) ? r : (r?.rows ?? []));

export interface DropSet { reps: number; weight: number; rpe: number | null }
export interface DropExercise { exerciseId: number; name: string; muscleGroup: string | null; sets: DropSet[] }

// ── People ───────────────────────────────────────────────────────────────────

async function personCard(userId: string): Promise<{ id: string; name: string; username: string | null; avatar: string | null }> {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const p = rows(await db.execute(sql`SELECT social_username, name FROM user_profiles WHERE user_id = ${userId} LIMIT 1`))[0];
  const name = p?.name || [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim() || p?.social_username || "Athlete";
  return { id: userId, name, username: p?.social_username ?? null, avatar: u?.profileImageUrl ?? null };
}

async function isBlockedPair(a: string, b: string): Promise<boolean> {
  const r = await db.select({ id: friendships.id }).from(friendships).where(and(
    eq(friendships.status, "blocked"),
    or(
      and(eq(friendships.requesterUserId, a), eq(friendships.addresseeUserId, b)),
      and(eq(friendships.requesterUserId, b), eq(friendships.addresseeUserId, a)),
    ),
  )).limit(1);
  return r.length > 0;
}

async function ensureFriendship(a: string, b: string): Promise<void> {
  const r = await db.select().from(friendships).where(or(
    and(eq(friendships.requesterUserId, a), eq(friendships.addresseeUserId, b)),
    and(eq(friendships.requesterUserId, b), eq(friendships.addresseeUserId, a)),
  )).limit(1);
  if (r[0]) {
    if (r[0].status === "pending") await db.update(friendships).set({ status: "accepted", respondedAt: new Date() }).where(eq(friendships.id, r[0].id));
    return;
  }
  await db.insert(friendships).values({ requesterUserId: a, addresseeUserId: b, status: "accepted", respondedAt: new Date() } as any).onConflictDoNothing();
}

async function notify(userId: string, type: string, message: string, link: string, payload?: Record<string, unknown>): Promise<void> {
  try { await storage.createClientNotification({ userId, type, message, link, payload: payload ?? null } as any); } catch { /* best effort */ }
}

// ── Training stats used by buddies ───────────────────────────────────────────

async function weeklySessions(userId: string, weeks = 12): Promise<Record<string, number>> {
  const since = new Date(Date.now() - weeks * 7 * 86_400_000);
  const r = rows(await db.execute(sql`
    SELECT to_char(date_trunc('week', completed_at), 'YYYY-MM-DD') AS wk, COUNT(*)::int AS n
    FROM workout_logs WHERE user_id = ${userId} AND is_finished = true AND discarded_at IS NULL AND completed_at >= ${since}
    GROUP BY 1
  `));
  return Object.fromEntries(r.map((x: any) => [x.wk, Number(x.n)]));
}

async function plannedPerWeek(userId: string): Promise<number | null> {
  const up = await storage.getActiveUserProgram(userId);
  if (!up) return null;
  const p = await storage.getProgram(up.programId);
  return p?.daysPerWeek ?? null;
}

async function prsSince(userId: string, since: Date): Promise<number> {
  const r = rows(await db.execute(sql`
    SELECT COUNT(*)::int AS n FROM feed_events WHERE user_id = ${userId} AND type = 'personal_record' AND created_at >= ${since}
  `))[0];
  return Number(r?.n ?? 0);
}

async function recentSessions(userId: string, limit: number, withLifts: boolean) {
  const logs = await db.select().from(workoutLogs)
    .where(and(eq(workoutLogs.userId, userId), eq(workoutLogs.isFinished, true), isNull(workoutLogs.discardedAt)))
    .orderBy(desc(workoutLogs.completedAt)).limit(limit);
  return Promise.all(logs.map(async (l) => {
    let title = "Workout";
    if (l.programWorkoutId) {
      const [pw] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, l.programWorkoutId)).limit(1);
      if (pw?.dayLabel) title = pw.dayLabel;
    }
    const sets = await db.select().from(setLogs).where(and(eq(setLogs.workoutLogId, l.id), eq(setLogs.completed, true)));
    const volume = Math.round(sets.reduce((a, s) => a + (s.weight || 0) * (s.reps || 0), 0));
    const top = sets.reduce<{ weight: number; reps: number; exerciseId: number | null } | null>(
      (b, s) => ((s.weight || 0) > (b?.weight ?? -1) ? { weight: s.weight || 0, reps: s.reps || 0, exerciseId: s.exerciseId ?? null } : b), null);
    let topName: string | null = null;
    if (withLifts && top?.exerciseId) {
      const [ex] = await db.select({ name: exercises.name }).from(exercises).where(eq(exercises.id, top.exerciseId)).limit(1);
      topName = ex?.name ?? null;
    }
    return {
      id: l.id, title, at: l.completedAt, durationMin: l.duration ?? null, sets: sets.length,
      endedEarly: !!l.endedEarly,
      volume: withLifts ? volume : null,
      topSet: withLifts && top && top.weight > 0 ? { exercise: topName, weight: top.weight, reps: top.reps } : null,
    };
  }));
}

function sameUtcDay(a: Date | string | null | undefined, b = new Date()): boolean {
  if (!a) return false;
  return new Date(a).toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
}

// ── Creator helpers ──────────────────────────────────────────────────────────

async function creatorBySlug(slug: string): Promise<Creator | undefined> {
  const [c] = await db.select().from(creators).where(eq(creators.slug, slug.toLowerCase())).limit(1);
  return c;
}
async function creatorByUser(userId: string): Promise<Creator | undefined> {
  const [c] = await db.select().from(creators).where(eq(creators.userId, userId)).limit(1);
  return c;
}

async function followOf(creatorId: number, userId: string) {
  const [f] = await db.select().from(creatorFollows)
    .where(and(eq(creatorFollows.creatorId, creatorId), eq(creatorFollows.followerUserId, userId))).limit(1);
  return f;
}

async function canSeeChannel(c: Creator, userId: string): Promise<boolean> {
  if (c.userId === userId) return true;
  const f = await followOf(c.id, userId);
  return !!f && followIsLive(f.status);
}

/**
 * She can see a channel whose base program this is: she follows it (live
 * follow, live channel) or it is her own. Lets a follower adopt a creator's
 * own private base program (Codex #75) without opening it to anyone else.
 */
export async function channelGrantsProgram(programId: number, userId: string): Promise<boolean> {
  const list = await db.select().from(creators).where(eq(creators.programId, programId));
  for (const c of list) {
    if (c.status !== "live" && c.userId !== userId) continue;
    if (await canSeeChannel(c, userId)) return true;
  }
  return false;
}

async function followerCount(creatorId: number): Promise<number> {
  const r = rows(await db.execute(sql`
    SELECT COUNT(*)::int AS n FROM creator_follows
    WHERE creator_id = ${creatorId} AND status IN ('active','trialing','past_due','comp')
  `))[0];
  return Number(r?.n ?? 0);
}

/** Best estimated 1RM per exercise over the last 120 days. */
async function e1rmByExercise(userId: string, exerciseIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (exerciseIds.length === 0) return out;
  const since = new Date(Date.now() - 120 * 86_400_000);
  const r = await db.select({ exerciseId: setLogs.exerciseId, weight: setLogs.weight, reps: setLogs.reps })
    .from(setLogs).innerJoin(workoutLogs, eq(workoutLogs.id, setLogs.workoutLogId))
    .where(and(eq(workoutLogs.userId, userId), eq(setLogs.completed, true), isNull(workoutLogs.discardedAt), gte(workoutLogs.completedAt, since), inArray(setLogs.exerciseId, exerciseIds)));
  for (const s of r) {
    if (s.exerciseId == null) continue;
    const e = estimate1rm(s.weight || 0, s.reps || 0);
    if (e > (out.get(s.exerciseId) ?? 0)) out.set(s.exerciseId, e);
  }
  return out;
}

async function readinessScore(userId: string): Promise<number | null> {
  try {
    const { computeReadinessForUser } = await import("./readiness-engine");
    const r = await computeReadinessForUser(userId);
    return r.verdict === "green" ? 80 : r.verdict === "caution" ? 55 : r.verdict === "stop" ? 30 : null;
  } catch { return null; }
}

/** Snapshot of a finished log, grouped by exercise in the order performed. */
async function snapshotLog(workoutLogId: number): Promise<DropExercise[]> {
  const sets = await db.select().from(setLogs)
    .where(and(eq(setLogs.workoutLogId, workoutLogId), eq(setLogs.completed, true)))
    .orderBy(setLogs.id);
  const order: number[] = [];
  const byEx = new Map<number, DropSet[]>();
  for (const s of sets) {
    if (s.exerciseId == null) continue;
    if (!byEx.has(s.exerciseId)) { byEx.set(s.exerciseId, []); order.push(s.exerciseId); }
    byEx.get(s.exerciseId)!.push({ reps: s.reps || 0, weight: s.weight || 0, rpe: (s as any).rpe != null ? Number((s as any).rpe) : null });
  }
  if (order.length === 0) return [];
  const exs = await db.select().from(exercises).where(inArray(exercises.id, order));
  const meta = new Map(exs.map((e) => [e.id, e]));
  return order.map((id) => ({ exerciseId: id, name: meta.get(id)?.name ?? "Exercise", muscleGroup: meta.get(id)?.muscleGroup ?? null, sets: byEx.get(id)! }));
}

function repsLabel(sets: DropSet[]): string {
  const reps = sets.map((s) => s.reps).filter((r) => r > 0);
  if (reps.length === 0) return "8";
  const lo = Math.min(...reps), hi = Math.max(...reps);
  return lo === hi ? String(lo) : `${lo}-${hi}`;
}

async function ensureDropsProgram(c: Creator): Promise<number> {
  if (c.dropsProgramId) return c.dropsProgramId;
  const p = await storage.createProgram({
    name: `${c.displayName} · Train With`, description: `Sessions published by ${c.displayName}.`,
    daysPerWeek: 7, totalWeeks: 52, type: "creator_drops",
    // Published sessions: readable like the library, never listed in it
    // (`getPrograms` skips creator_drops).
    visibility: "library",
  } as any);
  await db.update(creators).set({ dropsProgramId: p.id }).where(eq(creators.id, c.id));
  return p.id;
}

/** Publishes one of the creator's finished sessions to their channel. */
export async function publishDrop(c: Creator, workoutLogId: number, opts: { title?: string | null; note?: string | null } = {}) {
  const [existing] = await db.select().from(creatorDrops).where(eq(creatorDrops.workoutLogId, workoutLogId)).limit(1);
  if (existing) return existing;
  const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, workoutLogId)).limit(1);
  if (!log || log.userId !== c.userId || !log.isFinished) throw new HttpError(409, "That session isn't finished yet.");
  const snapshot = await snapshotLog(workoutLogId);
  if (snapshot.length === 0) throw new HttpError(409, "No completed sets to share in that session.");
  let title = opts.title?.trim() || "";
  if (!title && log.programWorkoutId) {
    const [pw] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, log.programWorkoutId)).limit(1);
    title = pw?.dayLabel ?? "";
  }
  if (!title) title = `${new Date(log.completedAt ?? Date.now()).toLocaleDateString("en-US", { weekday: "long" })} session`;

  const programId = await ensureDropsProgram(c);
  const count = rows(await db.execute(sql`SELECT COUNT(*)::int AS n FROM program_workouts WHERE program_id = ${programId}`))[0];
  const pw = await storage.createProgramWorkout({ programId, weekNumber: 1, dayNumber: Number(count?.n ?? 0) + 1, dayLabel: title } as any);
  for (let i = 0; i < snapshot.length; i++) {
    const ex = snapshot[i];
    const rpes = ex.sets.map((s) => s.rpe).filter((x): x is number => x != null && x > 0);
    await storage.createProgramExercise({
      programWorkoutId: pw.id, exerciseId: ex.exerciseId, orderIndex: i, sets: ex.sets.length, reps: repsLabel(ex.sets),
      rpe: rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 2) / 2 : null,
      restTime: null, notes: null,
    } as any);
  }
  let drop: typeof creatorDrops.$inferSelect;
  try {
    [drop] = await db.insert(creatorDrops).values({
      creatorId: c.id, workoutLogId, programWorkoutId: pw.id, title, note: opts.note?.trim() || null,
      durationMin: log.duration ?? null, exercises: snapshot,
    }).returning();
  } catch (e: any) {
    // Finish auto-publishes; a share by hand at the same moment loses the race
    // on `creator_drops_log_idx`. It answered 400 with the driver's text until
    // 2026-12-29 and would now be a 500 (2026-12-30): the session is shared
    // either way, so answer the drop that won and drop this attempt's day.
    if ((e?.code ?? e?.cause?.code) !== "23505") throw e;
    await db.delete(programExercises).where(eq(programExercises.programWorkoutId, pw.id));
    await db.delete(programWorkouts).where(eq(programWorkouts.id, pw.id));
    const [won] = await db.select().from(creatorDrops).where(eq(creatorDrops.workoutLogId, workoutLogId)).limit(1);
    if (!won) throw e;
    return won;
  }
  // Fans who trained along live get credit for this session.
  const [liveRow] = await db.select().from(creatorLiveSessions).where(eq(creatorLiveSessions.workoutLogId, workoutLogId)).limit(1);
  if (liveRow) {
    await db.update(creatorLiveSessions).set({ dropId: drop.id }).where(eq(creatorLiveSessions.id, liveRow.id));
    const done = await db.select().from(creatorLiveParticipants).where(and(eq(creatorLiveParticipants.liveId, liveRow.id), sql`${creatorLiveParticipants.completedAt} IS NOT NULL`));
    for (const p of done) {
      await db.insert(creatorDropCompletions).values({ dropId: drop.id, userId: p.userId, workoutLogId: p.workoutLogId, durationMin: p.durationMin }).onConflictDoNothing();
    }
  }

  // Tell followers who follow the workouts. Fire and forget.
  (async () => {
    const fans = await db.select({ u: creatorFollows.followerUserId, s: creatorFollows.status, w: creatorFollows.followWorkouts })
      .from(creatorFollows).where(eq(creatorFollows.creatorId, c.id));
    for (const f of fans) {
      if (!f.w || !followIsLive(f.s)) continue;
      await notify(f.u, "creator_drop", `${c.displayName} just trained: ${title}. Train with them today.`, `/with/${c.slug}`, { dropId: drop.id });
    }
  })().catch(() => {});
  return drop;
}

/** Called when any workout log is marked finished. */
export async function onWorkoutFinishedForTrainWith(userId: string, workoutLogId: number): Promise<void> {
  try {
    const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, workoutLogId)).limit(1);
    if (!log?.isFinished) return;
    if (log.programWorkoutId) {
      const [drop] = await db.select().from(creatorDrops).where(eq(creatorDrops.programWorkoutId, log.programWorkoutId)).limit(1);
      if (drop) {
        const [c] = await db.select().from(creators).where(eq(creators.id, drop.creatorId)).limit(1);
        if (c && c.userId !== userId) {
          await db.insert(creatorDropCompletions).values({ dropId: drop.id, userId, workoutLogId, durationMin: log.duration ?? null })
            .onConflictDoNothing();
        }
        return; // a fan doing a drop never republishes it
      }
    }
    // A fan finishing the workout they started from a creator's live session.
    if (log.userProgramId) {
      const liveRows = rows(await db.execute(sql`
        SELECT p.id AS pid, p.live_id, l.drop_id FROM creator_live_participants p
        JOIN creator_live_sessions l ON l.id = p.live_id
        WHERE p.user_id = ${userId} AND p.workout_log_id = ${workoutLogId} AND p.completed_at IS NULL LIMIT 1
      `));
      if (liveRows[0]) {
        await db.update(creatorLiveParticipants).set({ completedAt: new Date(), durationMin: log.duration ?? null }).where(eq(creatorLiveParticipants.id, Number(liveRows[0].pid)));
        if (liveRows[0].drop_id) {
          await db.insert(creatorDropCompletions).values({ dropId: Number(liveRows[0].drop_id), userId, workoutLogId, durationMin: log.duration ?? null }).onConflictDoNothing();
        }
        return;
      }
    }
    const c = await creatorByUser(userId);
    if (c) {
      const live = await activeLive(c.id);
      if (live && (live.workoutLogId === workoutLogId || !live.workoutLogId)) {
        await db.update(creatorLiveSessions).set({ endedAt: new Date(), workoutLogId }).where(eq(creatorLiveSessions.id, live.id));
        publishLive(c.id, "end").catch(() => {});
      }
    }
    if (c && c.status === "live" && c.autoPublish) await publishDrop(c, workoutLogId).catch(() => {});
  } catch (e) {
    console.error("[train-with] finish hook failed:", (e as Error).message);
  }
}

/**
 * Called when an unfinished workout is discarded (not finished). A creator's
 * live session that was broadcasting this workout ends, so followers aren't
 * left on a workout that no longer exists (and a later go-live isn't stuck
 * pointing at it). Unlike the finish hook: no drop is published and no
 * completion is recorded. A live session not tied to this workout is left alone.
 */
export async function onWorkoutDiscardedForTrainWith(userId: string, workoutLogId: number): Promise<void> {
  try {
    const c = await creatorByUser(userId);
    if (!c) return;
    // Every open session on this workout, not just the newest: the start
    // hook (fire-and-forget) and a manual go-live can both insert one.
    const ended = await db.update(creatorLiveSessions).set({ endedAt: new Date() })
      .where(and(eq(creatorLiveSessions.creatorId, c.id), eq(creatorLiveSessions.workoutLogId, workoutLogId), sql`${creatorLiveSessions.endedAt} IS NULL`))
      .returning({ id: creatorLiveSessions.id });
    if (ended.length) publishLive(c.id, "end").catch(() => {});
  } catch (e) {
    console.error("[train-with] discard hook failed:", (e as Error).message);
  }
}

/** A drop as a given viewer sees it: scaled loads, readiness-trimmed sets. */
async function personalizeDrop(c: Creator, drop: typeof creatorDrops.$inferSelect, viewerId: string, readiness: number | null) {
  const exs = (drop.exercises as DropExercise[]) ?? [];
  const ids = exs.map((e) => e.exerciseId);
  const isCreator = viewerId === c.userId;
  const [creatorMax, mine] = await Promise.all([e1rmByExercise(c.userId, ids), isCreator ? Promise.resolve(new Map()) : e1rmByExercise(viewerId, ids)]);
  const adj = isCreator ? { note: null } : readinessAdjustSets(1, readiness);
  return {
    id: drop.id, title: drop.title, note: drop.note, publishedAt: drop.publishedAt, durationMin: drop.durationMin,
    programWorkoutId: drop.programWorkoutId, readinessNote: adj.note,
    exercises: exs.map((e) => {
      const topSet = e.sets.reduce((b, s) => (s.weight > b.weight ? s : b), e.sets[0]);
      const sets = isCreator ? e.sets.length : readinessAdjustSets(e.sets.length, readiness).sets;
      const scaled = isCreator ? null : scaleLoad({ creatorWeight: topSet?.weight ?? 0, creatorE1rm: creatorMax.get(e.exerciseId) ?? null, followerE1rm: mine.get(e.exerciseId) ?? null, step: 5 });
      const rpes = e.sets.map((s) => s.rpe).filter((x): x is number => x != null && x > 0);
      return {
        exerciseId: e.exerciseId, name: e.name, muscleGroup: e.muscleGroup,
        creatorSets: e.sets.length, sets, reps: repsLabel(e.sets),
        rpe: rpes.length ? Math.round(Math.max(...rpes) * 2) / 2 : null,
        // The creator's own numbers only when they chose to show them.
        creatorTopSet: isCreator || c.showWeights ? (topSet ? { weight: topSet.weight, reps: topSet.reps } : null) : null,
        yourLoad: scaled?.weight ?? null,
        intensity: scaled?.percent ?? null,
      };
    }),
  };
}

function publicCreator(c: Creator) {
  return {
    id: c.id, slug: c.slug, displayName: c.displayName, fanClubName: c.fanClubName, tagline: c.tagline, bio: c.bio,
    avatarUrl: c.avatarUrl, heroUrl: c.heroUrl, accentHex: c.accentHex, status: c.status, priceCents: c.priceCents,
    showWeights: c.showWeights,
  };
}


// ── Live sessions ────────────────────────────────────────────────────────────

async function activeLive(creatorId: number) {
  const since = new Date(Date.now() - LIVE_MAX_HOURS * 3_600_000);
  const [l] = await db.select().from(creatorLiveSessions)
    .where(and(eq(creatorLiveSessions.creatorId, creatorId), sql`${creatorLiveSessions.endedAt} IS NULL`, gte(creatorLiveSessions.startedAt, since)))
    .orderBy(desc(creatorLiveSessions.startedAt)).limit(1);
  return liveIsActive(l) ? l : undefined;
}

async function liveTitleFor(log: { programWorkoutId: number | null } | null): Promise<string | null> {
  if (!log?.programWorkoutId) return null;
  const [pw] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, log.programWorkoutId)).limit(1);
  return pw?.dayLabel ?? null;
}

/** Starts (or attaches a workout to) the creator's live session and tells fans once. */
export async function startLive(c: Creator, opts: { workoutLogId?: number | null; source: "auto" | "manual" }) {
  const current = await activeLive(c.id);
  let log: typeof workoutLogs.$inferSelect | undefined;
  if (opts.workoutLogId) [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, opts.workoutLogId)).limit(1);
  if (!log) {
    // Manual go-live while a workout is already open: attach it.
    [log] = await db.select().from(workoutLogs)
      .where(and(eq(workoutLogs.userId, c.userId), eq(workoutLogs.isFinished, false)))
      .orderBy(desc(workoutLogs.startedAt)).limit(1);
  }
  const pwId = log?.programWorkoutId ?? null;
  let programId: number | null = null;
  if (pwId) {
    const [pw] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, pwId)).limit(1);
    programId = pw?.programId ?? null;
  }
  const title = (await liveTitleFor(log ?? null)) ?? "Training now";
  if (current) {
    if (log && !current.workoutLogId) {
      // Fans may already be following a mirror workout; keep it.
      const keep = current.mirror ? {} : { programWorkoutId: pwId, programId };
      await db.update(creatorLiveSessions).set({ workoutLogId: log.id, title, ...keep }).where(eq(creatorLiveSessions.id, current.id));
      publishLive(c.id, "update").catch(() => {});
    }
    return { ...current, workoutLogId: current.workoutLogId ?? log?.id ?? null };
  }
  const [live] = await db.insert(creatorLiveSessions).values({
    creatorId: c.id, workoutLogId: log?.id ?? null, programWorkoutId: pwId, programId, source: opts.source, title,
  }).returning();
  publishLive(c.id, "start").catch(() => {});
  (async () => {
    const fans = await db.select({ u: creatorFollows.followerUserId, s: creatorFollows.status, w: creatorFollows.followWorkouts })
      .from(creatorFollows).where(eq(creatorFollows.creatorId, c.id));
    for (const f of fans) {
      if (!f.w || !followIsLive(f.s)) continue;
      await notify(f.u, "creator_live", `${c.displayName} is training live: ${title}. Train along now.`, `/with/${c.slug}`, { liveId: live.id });
    }
  })().catch(() => {});
  return live;
}

export async function endLive(c: Creator) {
  const current = await activeLive(c.id);
  if (current) {
    await db.update(creatorLiveSessions).set({ endedAt: new Date() }).where(eq(creatorLiveSessions.id, current.id));
    publishLive(c.id, "end").catch(() => {});
  }
  return current;
}

/** Called when any workout log is created. Creators with auto-live go live. */
export async function onWorkoutStartedForTrainWith(userId: string, workoutLogId: number): Promise<void> {
  try {
    const c = await creatorByUser(userId);
    if (!c || c.status !== "live") return;
    const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, workoutLogId)).limit(1);
    if (!log) return;
    // Fans doing one of this creator's drops aren't the creator going live.
    if (c.dropsProgramId && log.userProgramId) {
      const [up] = await db.select({ p: userPrograms.programId }).from(userPrograms).where(eq(userPrograms.id, log.userProgramId)).limit(1);
      if (up?.p === c.dropsProgramId) return;
    }
    const current = await activeLive(c.id);
    if (c.autoLive || (current && !current.workoutLogId)) await startLive(c, { workoutLogId, source: current?.source as any ?? "auto" });
  } catch (e) {
    console.error("[train-with] start hook failed:", (e as Error).message);
  }
}

/**
 * Freeform live sessions have no planned workout to share, so fans follow a
 * mirror workout (in the creator's hidden drops program) that gains each
 * exercise, and each extra set, as the creator logs it.
 */
async function ensureMirror(c: Creator, live: typeof creatorLiveSessions.$inferSelect) {
  if (live.programWorkoutId) return live;
  const programId = await ensureDropsProgram(c);
  const count = rows(await db.execute(sql`SELECT COUNT(*)::int AS n FROM program_workouts WHERE program_id = ${programId}`))[0];
  const pw = await storage.createProgramWorkout({ programId, weekNumber: 1, dayNumber: Number(count?.n ?? 0) + 1, dayLabel: live.title && live.title !== "Training now" ? live.title : "Freeform session" } as any);
  const [updated] = await db.update(creatorLiveSessions).set({ programWorkoutId: pw.id, programId, mirror: true }).where(eq(creatorLiveSessions.id, live.id)).returning();
  await syncMirror(updated);
  return updated;
}

async function syncMirror(live: typeof creatorLiveSessions.$inferSelect): Promise<boolean> {
  if (!live.mirror || !live.programWorkoutId || !live.workoutLogId) return false;
  const snap = await snapshotLog(live.workoutLogId);
  const existing = await storage.getProgramExercises(live.programWorkoutId);
  const byEx = new Map(existing.map((pe) => [pe.exerciseId, pe]));
  let changed = false;
  for (let i = 0; i < snap.length; i++) {
    const e = snap[i];
    const pe = byEx.get(e.exerciseId);
    if (!pe) {
      await storage.createProgramExercise({ programWorkoutId: live.programWorkoutId, exerciseId: e.exerciseId, orderIndex: i, sets: Math.max(e.sets.length, 1), reps: repsLabel(e.sets), rpe: null, restTime: null, notes: null } as any);
      changed = true;
    } else if (e.sets.length > pe.sets) {
      await db.update(programExercises).set({ sets: e.sets.length, reps: repsLabel(e.sets) }).where(eq(programExercises.id, pe.id));
      changed = true;
    }
  }
  return changed;
}

/**
 * A set for an exercise that isn't in the log's planned workout. Adds it to
 * the planned workout, or for a creator's freeform live session to the live
 * mirror (which also links the log to it). Returns the program exercise id.
 */
export async function resolveFreeformExercise(userId: string, workoutLogId: number, exerciseId: number): Promise<number | null> {
  if (!Number.isFinite(workoutLogId) || !Number.isFinite(exerciseId)) return null;
  const log = rows(await db.execute(sql`SELECT id, user_id, program_workout_id FROM workout_logs WHERE id = ${workoutLogId}`))[0];
  if (!log || log.user_id !== userId) return null;
  let pwId: number | null = log.program_workout_id ?? null;
  if (!pwId) {
    const c = await creatorByUser(userId);
    if (!c) return null;
    let live = await activeLive(c.id);
    if (!live) return null;
    if (!live.workoutLogId) { await db.update(creatorLiveSessions).set({ workoutLogId }).where(eq(creatorLiveSessions.id, live.id)); live = { ...live, workoutLogId }; }
    if (live.workoutLogId !== workoutLogId) return null;
    live = await ensureMirror(c, live);
    pwId = live.programWorkoutId!;
    await db.execute(sql`UPDATE workout_logs SET program_workout_id = ${pwId} WHERE id = ${workoutLogId} AND program_workout_id IS NULL`);
  } else {
    // Only a plan that is hers grows: her own program, or her channel's live
    // mirror. Never the shared catalog (every athlete on it would be served
    // the move), a coach's program, or another athlete's (Session B, 2026-12-23).
    const [pw] = await db.select().from(programWorkouts).where(eq(programWorkouts.id, pwId)).limit(1);
    const program = pw ? await storage.getProgram(pw.programId) : undefined;
    if (!program) return null;
    const hers = program.type === "creator_drops"
      ? (await creatorByUser(userId))?.dropsProgramId === program.id
      : program.visibility === "private" && program.ownerUserId === userId;
    if (!hers) return null;
  }
  const existing = await storage.getProgramExercises(pwId);
  const hit = existing.find((pe) => pe.exerciseId === exerciseId);
  if (hit) return hit.id;
  const pe = await storage.createProgramExercise({ programWorkoutId: pwId, exerciseId, orderIndex: existing.length, sets: 1, reps: "—", rpe: null, restTime: null, notes: null } as any);
  return pe.id;
}

/** Called when any set is logged or updated. */
export async function onSetLoggedForTrainWith(userId: string, workoutLogId: number): Promise<void> {
  try {
    const c = await creatorByUser(userId);
    if (!c) return;
    let live = await activeLive(c.id);
    if (!live) return;
    if (!live.workoutLogId) {
      await startLive(c, { workoutLogId, source: live.source as any });
      live = await activeLive(c.id);
      if (!live) return;
    }
    if (live.workoutLogId !== workoutLogId) return;
    await syncMirror(live);
    publishLive(c.id, "set").catch(() => {});
  } catch (e) {
    console.error("[train-with] set hook failed:", (e as Error).message);
  }
}

/** What fans see while the creator is live: exercises so far, set by set. */
async function liveFeed(c: Creator, live: typeof creatorLiveSessions.$inferSelect, viewerId: string) {
  let exercisesSoFar: Array<{ exerciseId: number; name: string; sets: Array<{ reps: number; weight: number | null }> }> = [];
  if (live.workoutLogId) {
    const snap = await snapshotLog(live.workoutLogId);
    exercisesSoFar = snap.map((e) => ({
      exerciseId: e.exerciseId, name: e.name,
      sets: e.sets.map((s) => ({ reps: s.reps, weight: c.showWeights || viewerId === c.userId ? s.weight : null })),
    }));
  }
  let planned: string[] = [];
  if (live.programWorkoutId) {
    const pes = await storage.getProgramExercises(live.programWorkoutId);
    const ids = pes.sort((a, b) => a.orderIndex - b.orderIndex).map((p) => p.exerciseId);
    if (ids.length) {
      const exs = await db.select({ id: exercises.id, name: exercises.name }).from(exercises).where(inArray(exercises.id, ids));
      const names = new Map(exs.map((e) => [e.id, e.name]));
      planned = ids.map((id) => names.get(id) ?? "Exercise");
    }
  }
  const parts = await db.select().from(creatorLiveParticipants).where(eq(creatorLiveParticipants.liveId, live.id));
  const me = parts.find((p) => p.userId === viewerId);
  return {
    id: live.id, title: live.title ?? "Training now", startedAt: live.startedAt, source: live.source,
    current: exercisesSoFar.length ? exercisesSoFar[exercisesSoFar.length - 1].name : planned[0] ?? null,
    exercisesSoFar, planned, trainingAlong: parts.length,
    canTrainAlong: viewerId !== c.userId,
    freeform: live.mirror || !live.programWorkoutId,
    joined: !!me, completed: !!me?.completedAt,
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────

export function registerTrainWithRoutes(app: Express, isAuthenticated: any, getUserId: GetUserId): void {
  // A thrown `HttpError` (a session that isn't finished) keeps its status and
  // message; anything else answers a fixed message (`sendRouteError`).
  const bad = (req: any, res: any, e: any) => sendRouteError(req, res, e instanceof z.ZodError ? new HttpError(400, "Check the details and try again.") : e);
  // Numeric route params: anything else is simply "not found".
  app.param("pairId", (req, res, next, v) => (/^\d+$/.test(String(v)) ? next() : res.status(404).json({ message: "Not found." })));
  app.param("id", (req, res, next, v) => (!req.path.startsWith("/api/creators/me") && !req.path.startsWith("/api/train-with/") ? next() : /^\d+$/.test(String(v)) ? next() : res.status(404).json({ message: "Not found." })));

  // ════════ Battle buddies ════════

  const pairFor = (a: string, b: string) => (a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a });
  const otherOf = (p: typeof buddyPairs.$inferSelect, me: string) => (p.userAId === me ? p.userBId : p.userAId);
  const theyShareLifts = (p: typeof buddyPairs.$inferSelect, me: string) => (p.userAId === me ? p.shareLiftsB : p.shareLiftsA);
  const iShareLifts = (p: typeof buddyPairs.$inferSelect, me: string) => (p.userAId === me ? p.shareLiftsA : p.shareLiftsB);

  async function myPairs(me: string) {
    return db.select().from(buddyPairs).where(or(eq(buddyPairs.userAId, me), eq(buddyPairs.userBId, me)));
  }

  app.get("/api/buddies", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const pairs = await myPairs(me);
      const thisWeek = weekKey(new Date());
      const weekStart = new Date(`${thisWeek}T00:00:00Z`);
      const [myWeeks, myPlanned, myPrs] = await Promise.all([weeklySessions(me), plannedPerWeek(me), prsSince(me, weekStart)]);
      const myCompletion = planCompletion(myWeeks[thisWeek] ?? 0, myPlanned);
      const myScore = headToHeadScore(myCompletion, myPrs);
      const since = new Date(Date.now() - 20 * 3_600_000);

      const active = await Promise.all(pairs.filter((p) => p.status === "active").map(async (p) => {
        const them = otherOf(p, me);
        const [card, weeks, planned, prs, sessions] = await Promise.all([
          personCard(them), weeklySessions(them), plannedPerWeek(them), prsSince(them, weekStart), recentSessions(them, 1, theyShareLifts(p, me)),
        ]);
        const completion = planCompletion(weeks[thisWeek] ?? 0, planned);
        const score = headToHeadScore(completion, prs);
        const nudged = await db.select({ id: buddyNudges.id }).from(buddyNudges)
          .where(and(eq(buddyNudges.fromUserId, me), eq(buddyNudges.toUserId, them), gte(buddyNudges.createdAt, since))).limit(1);
        return {
          pairId: p.id, ...card, sharesLifts: theyShareLifts(p, me),
          lastSession: sessions[0] ?? null, trainedToday: sameUtcDay(sessions[0]?.at),
          week: { sessions: weeks[thisWeek] ?? 0, planned: planned ?? 3, completion, prs, score },
          streakWeeks: buddyStreakWeeks({ a: myWeeks, aPlanned: myPlanned, b: weeks, bPlanned: planned }),
          canNudge: nudged.length === 0 && !sameUtcDay(sessions[0]?.at),
          leader: score === myScore ? "tie" : score > myScore ? "them" : "you",
        };
      }));
      const pending = await Promise.all(pairs.filter((p) => p.status === "pending").map(async (p) => ({
        pairId: p.id, incoming: p.requestedBy !== me, ...(await personCard(otherOf(p, me))),
      })));
      const shareLifts = pairs.length ? iShareLifts(pairs[0], me) : true;
      res.json({
        me: { shareLifts, week: { sessions: myWeeks[thisWeek] ?? 0, planned: myPlanned ?? 3, completion: myCompletion, prs: myPrs, score: myScore } },
        buddies: active, incoming: pending.filter((p) => p.incoming), outgoing: pending.filter((p) => !p.incoming),
        max: MAX_BUDDIES,
      });
    } catch (e) { bad(req, res, e); }
  });

  async function activeCount(userId: string): Promise<number> {
    const r = rows(await db.execute(sql`SELECT COUNT(*)::int AS n FROM buddy_pairs WHERE status = 'active' AND (user_a_id = ${userId} OR user_b_id = ${userId})`))[0];
    return Number(r?.n ?? 0);
  }

  app.post("/api/buddies/request", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({ userId: z.string().optional(), username: z.string().optional() }).parse(req.body);
      let target = body.userId ?? null;
      if (!target && body.username) {
        const r = rows(await db.execute(sql`SELECT user_id FROM user_profiles WHERE lower(social_username) = lower(${body.username.replace(/^@/, "")}) LIMIT 1`))[0];
        target = r?.user_id ?? null;
      }
      if (!target) return res.status(404).json({ message: "No one with that username." });
      if (target === me) return res.status(400).json({ message: "You can't buddy yourself." });
      if (await isBlockedPair(me, target)) return res.status(403).json({ message: "You can't add this person." });
      if ((await activeCount(me)) >= MAX_BUDDIES) return res.status(400).json({ message: `You already have ${MAX_BUDDIES} buddies. Remove one first.` });
      const key = pairFor(me, target);
      const [existing] = await db.select().from(buddyPairs).where(and(eq(buddyPairs.userAId, key.userAId), eq(buddyPairs.userBId, key.userBId))).limit(1);
      if (existing?.status === "active") return res.json({ ok: true, status: "active" });
      if (existing && existing.requestedBy !== me) {
        await db.update(buddyPairs).set({ status: "active", acceptedAt: new Date() }).where(eq(buddyPairs.id, existing.id));
        await ensureFriendship(me, target);
        return res.json({ ok: true, status: "active" });
      }
      if (!existing) await db.insert(buddyPairs).values({ ...key, requestedBy: me, status: "pending" });
      const meCard = await personCard(me);
      await notify(target, "buddy_request", `${meCard.name} wants you as a battle buddy.`, "/buddies");
      res.json({ ok: true, status: "pending" });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/buddies/:pairId/accept", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const [p] = await db.select().from(buddyPairs).where(eq(buddyPairs.id, Number(req.params.pairId))).limit(1);
      if (!p || (p.userAId !== me && p.userBId !== me) || p.requestedBy === me) return res.status(404).json({ message: "Request not found." });
      if ((await activeCount(me)) >= MAX_BUDDIES) return res.status(400).json({ message: `You already have ${MAX_BUDDIES} buddies.` });
      await db.update(buddyPairs).set({ status: "active", acceptedAt: new Date() }).where(eq(buddyPairs.id, p.id));
      await ensureFriendship(p.userAId, p.userBId);
      const meCard = await personCard(me);
      await notify(p.requestedBy, "buddy_accepted", `${meCard.name} is now your battle buddy.`, "/buddies");
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.delete("/api/buddies/:pairId", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      await db.delete(buddyPairs).where(and(eq(buddyPairs.id, Number(req.params.pairId)), or(eq(buddyPairs.userAId, me), eq(buddyPairs.userBId, me))));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.patch("/api/buddies/me", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const { shareLifts } = z.object({ shareLifts: z.boolean() }).parse(req.body);
      await db.update(buddyPairs).set({ shareLiftsA: shareLifts }).where(eq(buddyPairs.userAId, me));
      await db.update(buddyPairs).set({ shareLiftsB: shareLifts }).where(eq(buddyPairs.userBId, me));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/buddies/:pairId/nudge", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const [p] = await db.select().from(buddyPairs).where(eq(buddyPairs.id, Number(req.params.pairId))).limit(1);
      if (!p || p.status !== "active" || (p.userAId !== me && p.userBId !== me)) return res.status(404).json({ message: "Buddy not found." });
      const them = otherOf(p, me);
      const since = new Date(Date.now() - 20 * 3_600_000);
      const recent = await db.select({ id: buddyNudges.id }).from(buddyNudges)
        .where(and(eq(buddyNudges.fromUserId, me), eq(buddyNudges.toUserId, them), gte(buddyNudges.createdAt, since))).limit(1);
      if (recent.length) return res.status(429).json({ message: "You've already nudged them today." });
      await db.insert(buddyNudges).values({ fromUserId: me, toUserId: them });
      const meCard = await personCard(me);
      await notify(them, "buddy_nudge", `${meCard.name} nudged you: are you training today?`, "/workout");
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/buddies/:pairId/sessions", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const [p] = await db.select().from(buddyPairs).where(eq(buddyPairs.id, Number(req.params.pairId))).limit(1);
      if (!p || p.status !== "active" || (p.userAId !== me && p.userBId !== me)) return res.status(404).json({ message: "Buddy not found." });
      res.json(await recentSessions(otherOf(p, me), 10, theyShareLifts(p, me)));
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/buddies/invite", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const token = crypto.randomBytes(16).toString("hex");
      await db.insert(friendInvites).values({ token, inviterUserId: me, email: null, expiresAt: new Date(Date.now() + 14 * 86_400_000) } as any);
      const origin = `${req.protocol}://${req.get("host")}`;
      res.json({ url: `${origin}/buddies/join/${token}`, token });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/buddies/join/:token", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const [inv] = await db.select().from(friendInvites).where(eq(friendInvites.token, String(req.params.token))).limit(1);
      if (!inv || inv.expiresAt < new Date()) return res.status(404).json({ message: "This invite has expired. Ask for a new link." });
      if (inv.inviterUserId === me) return res.status(400).json({ message: "That's your own invite link." });
      if ((await activeCount(me)) >= MAX_BUDDIES || (await activeCount(inv.inviterUserId)) >= MAX_BUDDIES) {
        return res.status(400).json({ message: `One of you already has ${MAX_BUDDIES} buddies.` });
      }
      await ensureFriendship(inv.inviterUserId, me);
      const key = pairFor(me, inv.inviterUserId);
      await db.insert(buddyPairs).values({ ...key, requestedBy: inv.inviterUserId, status: "active", acceptedAt: new Date() })
        .onConflictDoUpdate({ target: [buddyPairs.userAId, buddyPairs.userBId], set: { status: "active", acceptedAt: new Date() } });
      if (!inv.acceptedByUserId) await db.update(friendInvites).set({ acceptedByUserId: me, acceptedAt: new Date() } as any).where(eq(friendInvites.id, inv.id));
      const meCard = await personCard(me);
      await notify(inv.inviterUserId, "buddy_accepted", `${meCard.name} joined as your battle buddy.`, "/buddies");
      res.json({ ok: true, inviter: await personCard(inv.inviterUserId) });
    } catch (e) { bad(req, res, e); }
  });

  // ════════ Creator studio (the creator's own channel) ════════

  app.get("/api/creators/me", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      const { isStripeConfigured } = await import("./stripe-service");
      if (!c) return res.json({ channel: null, billingConfigured: isStripeConfigured() });
      const [fans, paying, drops, meal, challenges] = await Promise.all([
        followerCount(c.id),
        db.select({ n: sql<number>`count(*)::int` }).from(creatorFollows).where(and(eq(creatorFollows.creatorId, c.id), inArray(creatorFollows.status, ["active", "trialing", "past_due"]))),
        db.select().from(creatorDrops).where(eq(creatorDrops.creatorId, c.id)).orderBy(desc(creatorDrops.publishedAt)).limit(10),
        db.select().from(creatorMealPlans).where(eq(creatorMealPlans.creatorId, c.id)).limit(1),
        db.select().from(creatorChallenges).where(eq(creatorChallenges.creatorId, c.id)).orderBy(desc(creatorChallenges.startsAt)),
      ]);
      const payingN = Number(paying[0]?.n ?? 0);
      const split = addonSplit(c.priceCents);
      const program = c.programId ? await storage.getProgram(c.programId) : null;
      const completions = drops.length
        ? rows(await db.execute(sql`SELECT drop_id, COUNT(*)::int AS n FROM creator_drop_completions WHERE drop_id IN (${sql.join(drops.map((d) => sql`${d.id}`), sql`, `)}) GROUP BY drop_id`))
        : [];
      const doneBy = new Map(completions.map((r: any) => [Number(r.drop_id), Number(r.n)]));
      res.json({
        live: (await activeLive(c.id)) ? await liveFeed(c, (await activeLive(c.id))!, me) : null,
        channel: { ...publicCreator(c), autoPublish: c.autoPublish, autoLive: c.autoLive, programId: c.programId, programName: program?.name ?? null, chargesEnabled: c.chargesEnabled, hasPayoutAccount: !!c.stripeAccountId },
        billingConfigured: isStripeConfigured(),
        missing: channelReadiness(c),
        stats: {
          followers: fans, paying: payingN, creatorCentsPerFan: split.creatorCents,
          estMonthlyCents: payingN * split.creatorCents, feePercent: PLATFORM_FEE_PERCENT,
        },
        drops: drops.map((d) => ({ id: d.id, title: d.title, note: d.note, publishedAt: d.publishedAt, exercises: (d.exercises as DropExercise[]).length, completions: doneBy.get(d.id) ?? 0 })),
        mealPlan: meal[0] ?? null,
        challenges,
      });
    } catch (e) { bad(req, res, e); }
  });

  app.put("/api/creators/me", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({
        displayName: z.string().trim().min(1).max(60).optional(),
        slug: z.string().trim().max(40).optional(),
        fanClubName: z.string().trim().max(40).nullable().optional(),
        tagline: z.string().trim().max(120).nullable().optional(),
        bio: z.string().trim().max(1000).nullable().optional(),
        avatarUrl: z.string().trim().max(500).nullable().optional(),
        heroUrl: z.string().trim().max(500).nullable().optional(),
        accentHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
        priceCents: z.number().int().optional(),
        showWeights: z.boolean().optional(),
        autoPublish: z.boolean().optional(),
        autoLive: z.boolean().optional(),
        programId: z.number().int().nullable().optional(),
      }).parse(req.body);
      let c = await creatorByUser(me);
      const patch: Record<string, unknown> = { ...body, updatedAt: new Date() };
      if (body.slug !== undefined) {
        const slug = normalizeSlug(body.slug);
        if (!isValidSlug(slug)) return res.status(400).json({ message: "Pick a link of 3–32 letters, numbers or dashes." });
        const [taken] = await db.select({ id: creators.id, userId: creators.userId }).from(creators).where(eq(creators.slug, slug)).limit(1);
        if (taken && taken.userId !== me) return res.status(409).json({ message: "That link is taken." });
        patch.slug = slug;
      }
      if (body.priceCents !== undefined) patch.priceCents = clampAddonPrice(body.priceCents);
      if (body.programId) {
        const p = await storage.getProgram(body.programId);
        // Her channel runs a library program or one she owns, never another
        // athlete's private program (followers would be started on it).
        if (!p || p.type === "creator_drops" || !canAssignProgram(p, me, me)) return res.status(400).json({ message: "Choose one of your programs." });
      }
      if (!c) {
        const card = await personCard(me);
        let slug = (patch.slug as string) || normalizeSlug(body.displayName || card.username || card.name);
        if (!isValidSlug(slug)) slug = `athlete-${me.slice(0, 6).toLowerCase()}`;
        const [dup] = await db.select({ id: creators.id }).from(creators).where(eq(creators.slug, slug)).limit(1);
        if (dup) slug = `${slug.slice(0, 24)}-${crypto.randomBytes(2).toString("hex")}`;
        const { slug: _s, updatedAt: _u, ...rest } = patch as any;
        [c] = await db.insert(creators).values({ ...rest, userId: me, slug, displayName: body.displayName || card.name } as any).returning();
        delete (patch as any).slug;
      }
      // A price change needs a new Stripe price (prices are immutable).
      const priceChanged = patch.priceCents !== undefined && patch.priceCents !== c.priceCents;
      const nameChanged = body.displayName !== undefined && body.displayName !== c.displayName;
      [c] = await db.update(creators).set(patch as any).where(eq(creators.id, c.id)).returning();
      const svc = await import("./stripe-service");
      if (svc.isStripeConfigured() && (priceChanged || nameChanged || !c.stripePriceId)) {
        const created = await svc.createCreatorPrice({ creatorId: c.id, channelName: c.displayName, priceCents: c.priceCents, productId: c.stripeProductId });
        if (created) {
          if (c.stripePriceId && c.stripePriceId !== created.priceId) await svc.archiveStripePrice(c.stripePriceId);
          [c] = await db.update(creators).set({ stripeProductId: created.productId, stripePriceId: created.priceId }).where(eq(creators.id, c.id)).returning();
        }
      }
      // Fans who arrive through the channel are attributed to the creator's referral code.
      import("./affiliate-service").then((a) => a.ensureAffiliate({ userId: me, displayName: c!.displayName })).catch(() => {});
      res.json({ channel: publicCreator(c), missing: channelReadiness(c) });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/creators/me/status", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const { status } = z.object({ status: z.enum(["live", "paused"]) }).parse(req.body);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Set up your channel first." });
      if (status === "live") {
        const missing = channelReadiness(c);
        if (missing.length) return res.status(400).json({ message: `Still needed: ${missing.join(", ")}.` });
        const { isStripeConfigured } = await import("./stripe-service");
        if (isStripeConfigured() && !c.chargesEnabled) return res.status(400).json({ message: "Finish payout setup so fans can pay you." });
      }
      await db.update(creators).set({ status, updatedAt: new Date() }).where(eq(creators.id, c.id));
      res.json({ ok: true, status });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/creators/me/payouts", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Set up your channel first." });
      const [u] = await db.select().from(users).where(eq(users.id, me)).limit(1);
      const origin = `${req.protocol}://${req.get("host")}`;
      const svc = await import("./stripe-service");
      const r = await svc.createCreatorConnectLink({ creatorUserId: me, email: u?.email ?? null, accountId: c.stripeAccountId, returnUrl: `${origin}/studio?payouts=done`, refreshUrl: `${origin}/studio` });
      if ("error" in r) return res.status(503).json({ message: r.error });
      if (r.accountId !== c.stripeAccountId) await db.update(creators).set({ stripeAccountId: r.accountId }).where(eq(creators.id, c.id));
      res.json({ url: r.url });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/creators/me/payouts/refresh", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c?.stripeAccountId) return res.json({ chargesEnabled: false });
      const svc = await import("./stripe-service");
      const st = await svc.retrieveConnectStatus(c.stripeAccountId);
      if (st) await db.update(creators).set({ chargesEnabled: st.chargesEnabled }).where(eq(creators.id, c.id));
      res.json({ chargesEnabled: !!st?.chargesEnabled });
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/creators/me/finished-logs", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      const sessions = await recentSessions(me, 10, true);
      const published = c ? new Set((await db.select({ w: creatorDrops.workoutLogId }).from(creatorDrops).where(eq(creatorDrops.creatorId, c.id))).map((r) => r.w)) : new Set();
      res.json(sessions.map((s) => ({ ...s, published: published.has(s.id) })));
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/creators/me/drops", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({ workoutLogId: z.number().int(), title: z.string().max(80).optional(), note: z.string().max(500).optional() }).parse(req.body);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Set up your channel first." });
      const drop = await publishDrop(c, body.workoutLogId, body);
      if (body.note && !drop.note) await db.update(creatorDrops).set({ note: body.note }).where(eq(creatorDrops.id, drop.id));
      res.json({ ok: true, id: drop.id });
    } catch (e: any) { sendRouteError(req, res, e, "Couldn't publish the drop."); }
  });

  app.patch("/api/creators/me/drops/:id", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({ title: z.string().trim().min(1).max(80).optional(), note: z.string().max(500).nullable().optional() }).parse(req.body);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Not found." });
      await db.update(creatorDrops).set(body).where(and(eq(creatorDrops.id, Number(req.params.id)), eq(creatorDrops.creatorId, c.id)));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.delete("/api/creators/me/drops/:id", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Not found." });
      await db.delete(creatorDrops).where(and(eq(creatorDrops.id, Number(req.params.id)), eq(creatorDrops.creatorId, c.id)));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  const planDaySchema = z.object({
    day: z.string().max(20),
    meals: z.array(z.object({ name: z.string().max(60), items: z.array(z.object({ name: z.string().max(80), qty: z.string().max(40).optional(), note: z.string().max(120).optional() })).max(15) })).max(8),
    macros: z.object({ p: z.number(), c: z.number(), f: z.number(), cal: z.number() }).optional(),
  });

  app.put("/api/creators/me/meal-plan", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({ dayCalories: z.number().int().min(800).max(8000), days: z.array(planDaySchema).min(1).max(7), note: z.string().max(500).nullable().optional() }).parse(req.body);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Set up your channel first." });
      await db.insert(creatorMealPlans).values({ creatorId: c.id, dayCalories: body.dayCalories, days: body.days, note: body.note ?? null })
        .onConflictDoUpdate({ target: creatorMealPlans.creatorId, set: { dayCalories: body.dayCalories, days: body.days, note: body.note ?? null, updatedAt: new Date() } });
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/creators/me/challenges", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({ name: z.string().trim().min(2).max(60), kind: z.enum(["drops", "sessions"]), target: z.number().int().min(1).max(100), days: z.number().int().min(3).max(90) }).parse(req.body);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Set up your channel first." });
      const startsAt = new Date();
      const [row] = await db.insert(creatorChallenges).values({ creatorId: c.id, name: body.name, kind: body.kind, target: body.target, startsAt, endsAt: new Date(startsAt.getTime() + body.days * 86_400_000) }).returning();
      res.json(row);
    } catch (e) { bad(req, res, e); }
  });

  app.delete("/api/creators/me/challenges/:id", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Not found." });
      await db.delete(creatorChallenges).where(and(eq(creatorChallenges.id, Number(req.params.id)), eq(creatorChallenges.creatorId, c.id)));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  // ════════ Fans: directory, channels, following ════════

  app.get("/api/train-with", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const live = await db.select().from(creators).where(eq(creators.status, "live")).orderBy(desc(creators.updatedAt)).limit(60);
      const mine = await db.select().from(creatorFollows).where(eq(creatorFollows.followerUserId, me));
      const followMap = new Map(mine.map((f) => [f.creatorId, f]));
      const out = await Promise.all(live.map(async (c) => ({
        ...publicCreator(c), followers: await followerCount(c.id), following: followIsLive(followMap.get(c.id)?.status),
        liveNow: !!(await activeLive(c.id)),
      })));
      res.json(out);
    } catch (e) { bad(req, res, e); }
  });

  /** Channels I follow, with today's session state (for the Today screen). */
  app.get("/api/train-with/following", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const mine = await db.select().from(creatorFollows).where(eq(creatorFollows.followerUserId, me));
      const live = mine.filter((f) => followIsLive(f.status));
      const out = await Promise.all(live.map(async (f) => {
        const [c] = await db.select().from(creators).where(eq(creators.id, f.creatorId)).limit(1);
        if (!c) return null;
        const [drop] = await db.select().from(creatorDrops).where(eq(creatorDrops.creatorId, c.id)).orderBy(desc(creatorDrops.publishedAt)).limit(1);
        const fresh = drop && Date.now() - new Date(drop.publishedAt).getTime() < 36 * 3_600_000;
        const done = fresh ? (await db.select({ id: creatorDropCompletions.id }).from(creatorDropCompletions).where(and(eq(creatorDropCompletions.dropId, drop!.id), eq(creatorDropCompletions.userId, me))).limit(1)).length > 0 : false;
        const live = await activeLive(c.id);
        return { slug: c.slug, displayName: c.displayName, fanClubName: c.fanClubName, accentHex: c.accentHex, avatarUrl: c.avatarUrl, liveNow: live ? { title: live.title ?? "Training now" } : null, todayDrop: fresh ? { id: drop!.id, title: drop!.title } : null, doneToday: done };
      }));
      res.json(out.filter(Boolean));
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/train-with/:slug", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || (c.status !== "live" && c.userId !== me)) return res.status(404).json({ message: "Channel not found." });
      const follow = await followOf(c.id, me);
      const access = await canSeeChannel(c, me);
      const drops = await db.select().from(creatorDrops).where(eq(creatorDrops.creatorId, c.id)).orderBy(desc(creatorDrops.publishedAt)).limit(14);
      const readiness = access && c.userId !== me ? await readinessScore(me) : null;
      const today = drops[0] && Date.now() - new Date(drops[0].publishedAt).getTime() < 36 * 3_600_000 ? drops[0] : null;
      const todayCount = today ? Number(rows(await db.execute(sql`SELECT COUNT(*)::int AS n FROM creator_drop_completions WHERE drop_id = ${today.id}`))[0]?.n ?? 0) : 0;
      const doneIds = access ? new Set((await db.select({ d: creatorDropCompletions.dropId }).from(creatorDropCompletions).where(eq(creatorDropCompletions.userId, me))).map((r) => r.d)) : new Set<number>();
      const program = c.programId ? await storage.getProgram(c.programId) : null;
      const meal = await db.select({ id: creatorMealPlans.id }).from(creatorMealPlans).where(eq(creatorMealPlans.creatorId, c.id)).limit(1);
      const [profile] = await db.select({ age: userProfiles.age }).from(userProfiles).where(eq(userProfiles.userId, me)).limit(1);
      const { isStripeConfigured } = await import("./stripe-service");
      res.json({
        channel: publicCreator(c),
        isOwner: c.userId === me,
        followers: await followerCount(c.id),
        liveNow: !!(await activeLive(c.id)),
        follow: follow ? { status: follow.status, live: followIsLive(follow.status), followWorkouts: follow.followWorkouts, followNutrition: follow.followNutrition, currentPeriodEnd: follow.currentPeriodEnd } : null,
        access,
        paid: isStripeConfigured() && c.priceCents > 0,
        program: program ? { id: program.id, name: program.name, daysPerWeek: program.daysPerWeek, totalWeeks: program.totalWeeks } : null,
        hasMealPlan: meal.length > 0,
        nutritionAllowed: nutritionAllowed(profile?.age ?? null),
        today: today ? (access ? { ...(await personalizeDrop(c, today, me, readiness)), trainedCount: todayCount, done: doneIds.has(today.id) } : { id: today.id, title: today.title, trainedCount: todayCount, locked: true }) : null,
        // Non-followers see what the channel looks like, not the sessions.
        drops: drops.map((d) => ({
          id: d.id, title: d.title, publishedAt: d.publishedAt, note: access ? d.note : null, durationMin: d.durationMin,
          exerciseNames: (d.exercises as DropExercise[]).map((e) => e.name).slice(0, access ? 20 : 3),
          exerciseCount: (d.exercises as DropExercise[]).length, done: doneIds.has(d.id),
        })),
      });
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/train-with/:slug/drops/:id", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Follow this channel to see its sessions." });
      const [drop] = await db.select().from(creatorDrops).where(and(eq(creatorDrops.id, Number(req.params.id)), eq(creatorDrops.creatorId, c.id))).limit(1);
      if (!drop) return res.status(404).json({ message: "Session not found." });
      res.json(await personalizeDrop(c, drop, me, c.userId === me ? null : await readinessScore(me)));
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/train-with/:slug/drops/:id/leaderboard", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Follow this channel to see the board." });
      const [drop] = await db.select().from(creatorDrops).where(and(eq(creatorDrops.id, Number(req.params.id)), eq(creatorDrops.creatorId, c.id))).limit(1);
      if (!drop) return res.status(404).json({ message: "Session not found." });
      const list = await db.select().from(creatorDropCompletions).where(eq(creatorDropCompletions.dropId, drop.id)).orderBy(creatorDropCompletions.completedAt).limit(100);
      const total = Number(rows(await db.execute(sql`SELECT COUNT(*)::int AS n FROM creator_drop_completions WHERE drop_id = ${drop.id}`))[0]?.n ?? 0);
      const people = await Promise.all(list.slice(0, 25).map(async (r, i) => ({
        rank: i + 1, ...(await personCard(r.userId)), durationMin: r.durationMin, completedAt: r.completedAt,
        beatCreator: drop.durationMin != null && r.durationMin != null && r.durationMin <= drop.durationMin, isMe: r.userId === me,
      })));
      res.json({ total, creatorDurationMin: drop.durationMin, people });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/train-with/:slug/follow", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || c.status !== "live") return res.status(404).json({ message: "Channel not found." });
      if (c.userId === me) return res.status(400).json({ message: "This is your channel." });
      const existing = await followOf(c.id, me);
      // Credit the creator for bringing this person in (first touch only).
      import("./affiliate-service").then(async (a) => {
        const aff = await a.ensureAffiliate({ userId: c.userId, displayName: c.displayName });
        await a.attributeUserToCode({ userId: me, code: aff.code, subId: `with-${c.slug}` });
      }).catch(() => {});
      if (existing && followIsLive(existing.status)) return res.json({ ok: true, status: existing.status });
      const svc = await import("./stripe-service");
      if (svc.isStripeConfigured() && c.priceCents > 0) {
        if (!c.chargesEnabled || !c.stripeAccountId || !c.stripePriceId) return res.status(503).json({ message: "This channel isn't taking new members yet." });
        const [u] = await db.select().from(users).where(eq(users.id, me)).limit(1);
        const origin = `${req.protocol}://${req.get("host")}`;
        const r = await svc.createCreatorCheckout({
          followerUserId: me, email: u?.email ?? null, creatorId: c.id, priceId: c.stripePriceId,
          destinationAccountId: c.stripeAccountId, feePercent: PLATFORM_FEE_PERCENT,
          successUrl: `${origin}/with/${c.slug}?joined=1`, cancelUrl: `${origin}/with/${c.slug}`,
        });
        if (!r.url) return res.status(502).json({ message: r.message || "Couldn't open checkout." });
        return res.json({ url: r.url });
      }
      // No payments on this deployment: follows are free.
      await db.insert(creatorFollows).values({ creatorId: c.id, followerUserId: me, status: "comp" })
        .onConflictDoUpdate({ target: [creatorFollows.creatorId, creatorFollows.followerUserId], set: { status: "comp", updatedAt: new Date() } });
      res.json({ ok: true, status: "comp" });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/train-with/:slug/unfollow", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c) return res.status(404).json({ message: "Channel not found." });
      const f = await followOf(c.id, me);
      if (!f) return res.json({ ok: true });
      if (f.stripeSubscriptionId) {
        const svc = await import("./stripe-service");
        const ok = await svc.cancelCreatorSubscription(f.stripeSubscriptionId);
        if (!ok) return res.status(502).json({ message: "Couldn't cancel right now. Try again." });
        return res.json({ ok: true, endsAt: f.currentPeriodEnd });
      }
      await db.update(creatorFollows).set({ status: "canceled", updatedAt: new Date() }).where(eq(creatorFollows.id, f.id));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  app.patch("/api/train-with/:slug/follow", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const body = z.object({ followWorkouts: z.boolean().optional(), followNutrition: z.boolean().optional() }).parse(req.body);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c) return res.status(404).json({ message: "Channel not found." });
      const f = await followOf(c.id, me);
      if (!f || !followIsLive(f.status)) return res.status(403).json({ message: "Follow this channel first." });
      if (body.followNutrition) {
        const [p] = await db.select({ age: userProfiles.age }).from(userProfiles).where(eq(userProfiles.userId, me)).limit(1);
        if (!nutritionAllowed(p?.age ?? null)) return res.status(403).json({ message: "Creator meal plans are for adults 18 and over." });
      }
      await db.update(creatorFollows).set({ ...body, updatedAt: new Date() }).where(eq(creatorFollows.id, f.id));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  /** Sets the fan up to do a drop in the regular workout screen. */
  app.post("/api/train-with/:slug/drops/:id/start", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Follow this channel to train with them." });
      const [drop] = await db.select().from(creatorDrops).where(and(eq(creatorDrops.id, Number(req.params.id)), eq(creatorDrops.creatorId, c.id))).limit(1);
      if (!drop?.programWorkoutId || !c.dropsProgramId) return res.status(404).json({ message: "Session not found." });
      // A separate, inactive enrolment: the fan's own plan stays their plan.
      let [up] = await db.select().from(userPrograms).where(and(eq(userPrograms.userId, me), eq(userPrograms.programId, c.dropsProgramId))).limit(1);
      if (!up) up = await storage.createUserProgram({ userId: me, programId: c.dropsProgramId, currentWeek: 1, currentDay: 1, isActive: false } as any);
      res.json({ userProgramId: up.id, programWorkoutId: drop.programWorkoutId });
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/train-with/:slug/nutrition", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Follow this channel to see the meal plan." });
      const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, me)).limit(1);
      if (c.userId !== me && !nutritionAllowed(profile?.age ?? null)) return res.status(403).json({ message: "Creator meal plans are for adults 18 and over." });
      const [plan] = await db.select().from(creatorMealPlans).where(eq(creatorMealPlans.creatorId, c.id)).limit(1);
      if (!plan) return res.json(null);
      const target = c.userId === me ? plan.dayCalories : (profile?.recommendedCalories ?? null);
      const factor = c.userId === me ? 1 : portionFactor(plan.dayCalories, target);
      res.json({
        note: plan.note, creatorDayCalories: plan.dayCalories, yourTargetCalories: target, factor,
        targets: profile ? { calories: profile.recommendedCalories, proteinG: profile.recommendedProteinG, carbsG: profile.recommendedCarbsG, fatG: profile.recommendedFatG } : null,
        days: (plan.days as PlanDay[]).map((d) => ({
          ...d,
          macros: d.macros ? { p: Math.round(d.macros.p * factor), c: Math.round(d.macros.c * factor), f: Math.round(d.macros.f * factor), cal: Math.round(d.macros.cal * factor) } : undefined,
        })),
      });
    } catch (e) { bad(req, res, e); }
  });

  async function challengeProgress(ch: typeof creatorChallenges.$inferSelect, userId: string): Promise<number> {
    if (ch.kind === "drops") {
      const r = rows(await db.execute(sql`
        SELECT COUNT(*)::int AS n FROM creator_drop_completions cdc JOIN creator_drops d ON d.id = cdc.drop_id
        WHERE d.creator_id = ${ch.creatorId} AND cdc.user_id = ${userId} AND cdc.completed_at >= ${ch.startsAt} AND cdc.completed_at < ${ch.endsAt}
      `))[0];
      return Number(r?.n ?? 0);
    }
    const r = rows(await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM workout_logs WHERE user_id = ${userId} AND is_finished = true AND discarded_at IS NULL AND completed_at >= ${ch.startsAt} AND completed_at < ${ch.endsAt}
    `))[0];
    return Number(r?.n ?? 0);
  }

  app.get("/api/train-with/:slug/challenges", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Follow this channel to join its challenges." });
      const list = await db.select().from(creatorChallenges).where(and(eq(creatorChallenges.creatorId, c.id), gte(creatorChallenges.endsAt, new Date(Date.now() - 7 * 86_400_000)))).orderBy(desc(creatorChallenges.startsAt));
      const out = await Promise.all(list.map(async (ch) => {
        const members = await db.select().from(creatorChallengeMembers).where(eq(creatorChallengeMembers.challengeId, ch.id));
        const scored = await Promise.all(members.slice(0, 200).map(async (m) => ({ userId: m.userId, value: await challengeProgress(ch, m.userId) })));
        scored.sort((a, b) => b.value - a.value);
        const top = await Promise.all(scored.slice(0, 10).map(async (s, i) => ({ rank: i + 1, ...(await personCard(s.userId)), value: s.value, isMe: s.userId === me })));
        const joined = members.some((m) => m.userId === me);
        return {
          id: ch.id, name: ch.name, kind: ch.kind, target: ch.target, startsAt: ch.startsAt, endsAt: ch.endsAt,
          ended: ch.endsAt < new Date(), members: members.length, joined,
          myProgress: joined ? await challengeProgress(ch, me) : null, top,
        };
      }));
      res.json(out);
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/train-with/:slug/challenges/:id/join", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Follow this channel to join." });
      const [ch] = await db.select().from(creatorChallenges).where(and(eq(creatorChallenges.id, Number(req.params.id)), eq(creatorChallenges.creatorId, c.id))).limit(1);
      if (!ch || ch.endsAt < new Date()) return res.status(404).json({ message: "This challenge has ended." });
      await db.insert(creatorChallengeMembers).values({ challengeId: ch.id, userId: me }).onConflictDoNothing();
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  // ════════ Live ════════

  app.post("/api/creators/me/live/start", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Set up your channel first." });
      if (c.status !== "live") return res.status(400).json({ message: "Your channel has to be live before you can go live." });
      const live = await startLive(c, { source: "manual" });
      res.json({ ok: true, live: await liveFeed(c, live as any, me) });
    } catch (e) { bad(req, res, e); }
  });

  app.post("/api/creators/me/live/end", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c) return res.status(404).json({ message: "Not found." });
      await endLive(c);
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  /** Small status for the creator's workout screen. */
  app.get("/api/creators/me/live", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorByUser(me);
      if (!c || c.status !== "live") return res.json({ creator: false });
      const live = await activeLive(c.id);
      const parts = live ? await db.select({ id: creatorLiveParticipants.id }).from(creatorLiveParticipants).where(eq(creatorLiveParticipants.liveId, live.id)) : [];
      res.json({ creator: true, slug: c.slug, autoLive: c.autoLive, live: live ? { id: live.id, startedAt: live.startedAt, trainingAlong: parts.length } : null });
    } catch (e) { bad(req, res, e); }
  });

  app.get("/api/train-with/:slug/live", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c) return res.status(404).json({ message: "Channel not found." });
      const live = await activeLive(c.id);
      if (!live) return res.json(null);
      if (!(await canSeeChannel(c, me))) {
        return res.json({ id: live.id, title: live.title ?? "Training now", startedAt: live.startedAt, locked: true });
      }
      res.json(await liveFeed(c, live, me));
    } catch (e) { bad(req, res, e); }
  });

  /** Starts the same planned workout the creator is doing, alongside them. */
  app.post("/api/train-with/:slug/live/join", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || !(await canSeeChannel(c, me))) return res.status(403).json({ message: "Join this channel to train along." });
      const live = await activeLive(c.id);
      if (!live) return res.status(404).json({ message: "They've finished. Their session will post shortly." });
      // Freeform session: build (or reuse) the mirror workout fans follow.
      const session = live.programWorkoutId && live.programId ? live : await ensureMirror(c, live);
      if (!session.programWorkoutId || !session.programId) return res.status(500).json({ message: "Couldn't set up the session. Try again." });
      let [up] = await db.select().from(userPrograms).where(and(eq(userPrograms.userId, me), eq(userPrograms.programId, session.programId))).limit(1);
      if (!up) up = await storage.createUserProgram({ userId: me, programId: session.programId, currentWeek: 1, currentDay: 1, isActive: false } as any);
      await db.insert(creatorLiveParticipants).values({ liveId: live.id, userId: me }).onConflictDoNothing();
      publishLive(c.id, "join").catch(() => {});
      res.json({ userProgramId: up.id, programWorkoutId: session.programWorkoutId, liveId: live.id, freeform: session.mirror });
    } catch (e) { bad(req, res, e); }
  });

  /** The workout screen reports the fan's log id once it exists. */
  app.post("/api/train-with/live/:id/attach", isAuthenticated, async (req, res) => {
    try {
      const me = getUserId(req);
      const { workoutLogId } = z.object({ workoutLogId: z.number().int() }).parse(req.body);
      const [log] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, workoutLogId)).limit(1);
      if (!log || log.userId !== me) return res.status(404).json({ message: "Not found." });
      await db.update(creatorLiveParticipants).set({ workoutLogId })
        .where(and(eq(creatorLiveParticipants.liveId, Number(req.params.id)), eq(creatorLiveParticipants.userId, me)));
      res.json({ ok: true });
    } catch (e) { bad(req, res, e); }
  });

  // ════════ Live stream (Server-Sent Events) ════════
  app.get("/api/train-with/:slug/live/stream", isAuthenticated, async (req, res) => {
    const me = getUserId(req);
    const c = await creatorBySlug(String(req.params.slug));
    if (!c) return res.status(404).json({ message: "Channel not found." });
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    (res as any).flushHeaders?.();
    const send = (data: unknown) => { try { res.write(`data: ${JSON.stringify(data)}\n\n`); (res as any).flush?.(); } catch { /* closed */ } };
    send({ kind: "hello", creatorId: c.id, viewer: me === c.userId ? "creator" : "fan" });
    const off = subscribeLive(c.id, (e) => send(e));
    const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch { /* closed */ } }, 20_000);
    req.on("close", () => { clearInterval(ping); off(); });
  });

  // ════════ Marketplace (public) ════════
  const optionalUser = (req: Request): string | null => { try { return getUserId(req) || null; } catch { return null; } };

  app.get("/api/discover", async (req, res) => {
    try {
      const me = optionalUser(req);
      const q = String(req.query.q ?? "").trim().toLowerCase();
      const live = await db.select().from(creators).where(eq(creators.status, "live")).orderBy(desc(creators.updatedAt)).limit(100);
      const mine = me ? await db.select().from(creatorFollows).where(eq(creatorFollows.followerUserId, me)) : [];
      const followMap = new Map(mine.map((f) => [f.creatorId, f]));
      const creatorCards = (await Promise.all(live.map(async (c) => {
        const l = await activeLive(c.id);
        const [last] = await db.select({ t: creatorDrops.title, at: creatorDrops.publishedAt }).from(creatorDrops).where(eq(creatorDrops.creatorId, c.id)).orderBy(desc(creatorDrops.publishedAt)).limit(1);
        return {
          kind: "creator" as const, ...publicCreator(c), followers: await followerCount(c.id),
          following: followIsLive(followMap.get(c.id)?.status),
          liveNow: l ? { title: l.title ?? "Training now", startedAt: l.startedAt } : null,
          lastSession: last ? { title: last.t, at: last.at } : null,
        };
      }))).filter((c) => !q || [c.displayName, c.tagline, c.fanClubName].some((x) => x?.toLowerCase().includes(q)));
      creatorCards.sort((a, b) => Number(!!b.liveNow) - Number(!!a.liveNow) || b.followers - a.followers);
      const coaches = (await storage.getPublicCoaches({ q: q || undefined })).map((co) => ({
        kind: "coach" as const, coachUserId: co.coachUserId, displayName: co.businessName || "Coach", slug: co.slug, logoUrl: co.logoUrl,
        tagline: co.tagline, specialties: co.specialties, coachingStyle: co.coachingStyle, sessionRateCents: co.sessionRateCents,
        location: co.location, yearsExperience: co.yearsExperience,
      }));
      res.json({ signedIn: !!me, creators: creatorCards, coaches });
    } catch (e) { bad(req, res, e); }
  });

  /** A channel as a signed-out visitor sees it (the link creators share). */
  app.get("/api/public/train-with/:slug", async (req, res) => {
    try {
      const c = await creatorBySlug(String(req.params.slug));
      if (!c || c.status !== "live") return res.status(404).json({ message: "Channel not found." });
      const l = await activeLive(c.id);
      const drops = await db.select({ id: creatorDrops.id, title: creatorDrops.title, at: creatorDrops.publishedAt, exercises: creatorDrops.exercises }).from(creatorDrops).where(eq(creatorDrops.creatorId, c.id)).orderBy(desc(creatorDrops.publishedAt)).limit(6);
      const program = c.programId ? await storage.getProgram(c.programId) : null;
      const meal = await db.select({ id: creatorMealPlans.id }).from(creatorMealPlans).where(eq(creatorMealPlans.creatorId, c.id)).limit(1);
      const { isStripeConfigured } = await import("./stripe-service");
      res.json({
        channel: publicCreator(c), followers: await followerCount(c.id), paid: isStripeConfigured() && c.priceCents > 0,
        liveNow: l ? { title: l.title ?? "Training now", startedAt: l.startedAt } : null,
        program: program ? { name: program.name, daysPerWeek: program.daysPerWeek } : null, hasMealPlan: meal.length > 0,
        drops: drops.map((d) => ({ id: d.id, title: d.title, publishedAt: d.at, exerciseNames: (d.exercises as DropExercise[]).map((e) => e.name).slice(0, 3), exerciseCount: (d.exercises as DropExercise[]).length })),
      });
    } catch (e) { bad(req, res, e); }
  });
}
