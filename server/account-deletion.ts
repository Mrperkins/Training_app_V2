/**
 * Account deletion: 30 days to change your mind, then the data is erased.
 *
 * Settings promises that a deleted account is "deactivated immediately" and
 * "permanently removed" after 30 days. Until 2026-12 neither happened: the
 * date was stamped and never read, so the account could sign straight back in
 * and nothing was ever erased.
 *
 *   requestAccountDeletion  stops billing, stamps the date, ends every session
 *   restoreAccount          clears the stamp (offered at sign-in during the 30 days)
 *   purgeDeletedAccounts    daily job that erases accounts past the 30 days
 *
 * account-deletion-map.ts says what happens to every column that names a person.
 */
import type { PoolClient } from "pg";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool } from "./db";
import { USER_COLUMNS, LAST } from "./account-deletion-map";
import { userProfiles, coachProfiles, coachAppSubscriptions, creators, creatorFollows } from "@shared/schema";

// Not ./index's log(): importing that file starts the server.
const log = (m: string) => console.log(`[account-purge] ${m}`);

export const DELETION_GRACE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When this account's data is erased. */
export function purgeDate(deletedAt: Date | string): Date {
  return new Date(new Date(deletedAt).getTime() + DELETION_GRACE_DAYS * DAY_MS);
}

/**
 * A deleted account can be restored only before its purge date. The purge job
 * runs once a day inside the server (and not at all while it sleeps), so an
 * account past its 30 days may still be in the database: it stays deleted.
 */
export function canRestore(purgeAt: Date | null, now: Date = new Date()): boolean {
  return !!purgeAt && now.getTime() < purgeAt.getTime();
}

const endSessions = (q: Pick<PoolClient, "query">, userId: string) =>
  q.query(`DELETE FROM sessions WHERE sess->'passport'->'user'->'claims'->>'sub' = $1`, [userId]);

export type DeletionResult = { ok: true; purgeAt: Date } | { ok: false; status: number; message: string };

export async function requestAccountDeletion(userId: string): Promise<DeletionResult> {
  const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId));
  const [coach] = await db.select().from(coachProfiles).where(eq(coachProfiles.coachUserId, userId));

  // People paying this person would go on paying for nothing.
  const live = ["active", "trialing", "past_due"];
  const appSubs = await db.select().from(coachAppSubscriptions)
    .where(and(eq(coachAppSubscriptions.coachUserId, userId), inArray(coachAppSubscriptions.status, live)));
  const fans = (await db.select({ sub: creatorFollows.stripeSubscriptionId, status: creatorFollows.status }).from(creatorFollows)
    .innerJoin(creators, eq(creators.id, creatorFollows.creatorId)).where(eq(creators.userId, userId)))
    .filter((f) => f.sub && live.includes(f.status));
  const paying = appSubs.length + fans.length;
  if (paying > 0) {
    return { ok: false, status: 409, message: `${paying} ${paying === 1 ? "person still pays" : "people still pay"} you through Aithos. End those subscriptions first, then delete your account.` };
  }

  // Their own subscriptions stop renewing. Access runs to the end of what's
  // paid, so restoring the account inside the 30 days loses nothing.
  const own = [profile?.stripeSubscriptionId, coach?.stripeSubscriptionId];
  for (const f of await db.select().from(creatorFollows).where(eq(creatorFollows.followerUserId, userId))) own.push(f.stripeSubscriptionId);
  for (const s of await db.select().from(coachAppSubscriptions).where(and(eq(coachAppSubscriptions.athleteUserId, userId), inArray(coachAppSubscriptions.status, live)))) own.push(s.stripeSubscriptionId);
  const { stopSubscriptionRenewal } = await import("./stripe-service");
  for (const id of new Set(own.filter((x): x is string => !!x))) {
    if (!(await stopSubscriptionRenewal(id))) {
      return { ok: false, status: 502, message: "We couldn't stop your subscription, so nothing was deleted. Try again in a minute, or cancel it under Plans first." };
    }
  }

  const deletedAt = new Date();
  await db.insert(userProfiles).values({ userId, accountDeletedAt: deletedAt })
    .onConflictDoUpdate({ target: userProfiles.userId, set: { accountDeletedAt: deletedAt } });
  if (coach) await db.update(coachProfiles).set({ isPubliclyListed: false }).where(eq(coachProfiles.coachUserId, userId));
  await db.update(creators).set({ status: "paused" }).where(and(eq(creators.userId, userId), eq(creators.status, "live")));
  await pool.query(`DELETE FROM push_subscriptions WHERE user_id = $1`, [userId]);
  await endSessions(pool, userId);
  return { ok: true, purgeAt: purgeDate(deletedAt) };
}

/** The date this account was deleted, or null when it's open. */
export async function deletedAtFor(userId: string): Promise<Date | null> {
  const [p] = await db.select({ at: userProfiles.accountDeletedAt }).from(userProfiles).where(eq(userProfiles.userId, userId));
  return p?.at ?? null;
}

export async function restoreAccount(userId: string): Promise<void> {
  await db.update(userProfiles).set({ accountDeletedAt: null }).where(eq(userProfiles.userId, userId));
}

/** Runs one statement; a row that others still use stays, and the purge goes on. */
async function tryDelete(c: PoolClient, statements: [string, unknown[]][]): Promise<boolean> {
  await c.query("SAVEPOINT item");
  try {
    for (const [sql, args] of statements) await c.query(sql, args);
    await c.query("RELEASE SAVEPOINT item");
    return true;
  } catch (e: any) {
    await c.query("ROLLBACK TO SAVEPOINT item");
    if (e?.code === "23503") return false; // still referenced
    throw e;
  }
}

/** Erases one account's data in a single transaction. */
export async function purgeAccount(userId: string): Promise<void> {
  const c = await pool.connect();
  let files: string[] = [];
  try {
    await c.query("BEGIN");
    files = (await c.query(`SELECT file_data_url AS url FROM lab_reports WHERE user_id = $1 AND file_data_url LIKE ANY(ARRAY['gs://%','/uploads/%'])`, [userId])).rows.map((r) => r.url);

    // Children that carry no user id of their own.
    await c.query(`DELETE FROM set_logs WHERE workout_log_id IN (SELECT id FROM workout_logs WHERE user_id = $1)`, [userId]);
    await c.query(`DELETE FROM coach_checkin_responses WHERE checkin_id IN (SELECT id FROM coach_checkins WHERE coach_user_id = $1 OR athlete_user_id = $1)`, [userId]);
    await c.query(`DELETE FROM client_import_rows WHERE import_id IN (SELECT id FROM client_imports WHERE coach_user_id = $1)`, [userId]);
    await c.query(`DELETE FROM video_review_comments WHERE audit_id IN (SELECT id FROM video_audits WHERE athlete_user_id = $1)`, [userId]);
    await c.query(`DELETE FROM leads WHERE lower(email) = (SELECT lower(email) FROM users WHERE id = $1)`, [userId]);

    // Records that stay for the books lose what was written in them.
    await c.query(`UPDATE coach_sessions SET note = NULL, coach_notes = NULL, athlete_recap = NULL, proposed_note = NULL, meeting_url = NULL, location = NULL WHERE coach_user_id = $1 OR athlete_user_id = $1`, [userId]);
    await c.query(`UPDATE coach_payments SET note = NULL WHERE client_user_id = $1`, [userId]);
    // US payers keep the tax form of anyone they paid; otherwise it goes too.
    await c.query(`UPDATE affiliates SET tax_legal_name = NULL, tax_address = NULL, tax_id_encrypted = NULL, tax_form_type = NULL, tax_country = NULL, tax_classification = NULL WHERE user_id = $1 AND paid_cents = 0`, [userId]);

    // A friend group goes on without its owner.
    await c.query(`UPDATE friend_groups g SET owner_user_id = m.user_id FROM (
        SELECT DISTINCT ON (group_id) group_id, user_id FROM group_memberships WHERE user_id <> $1 ORDER BY group_id, joined_at
      ) m WHERE m.group_id = g.id AND g.owner_user_id = $1`, [userId]);

    const tables = Object.keys(USER_COLUMNS).sort((a, b) => LAST.indexOf(a) - LAST.indexOf(b));
    for (const table of tables) {
      for (const [column, rule] of Object.entries(USER_COLUMNS[table])) {
        if (rule === "delete") await c.query(`DELETE FROM ${table} WHERE ${column} = $1`, [userId]);
        if (rule === "clear") await c.query(`UPDATE ${table} SET ${column} = NULL WHERE ${column} = $1`, [userId]);
      }
    }

    // Programs and moves they made, unless somebody else trains on them.
    const programs = (await c.query(`SELECT id FROM programs p WHERE owner_user_id = $1 AND NOT EXISTS (SELECT 1 FROM coach_assignments a WHERE a.program_id = p.id)`, [userId])).rows;
    for (const { id } of programs) {
      await tryDelete(c, [
        [`DELETE FROM program_exercises WHERE program_workout_id IN (SELECT id FROM program_workouts WHERE program_id = $1)`, [id]],
        [`DELETE FROM program_workouts WHERE program_id = $1`, [id]],
        [`DELETE FROM programs WHERE id = $1`, [id]],
      ]);
    }
    for (const { id } of (await c.query(`SELECT id FROM exercises WHERE owner_user_id = $1`, [userId])).rows) {
      await tryDelete(c, [[`DELETE FROM exercises WHERE id = $1`, [id]]]);
    }

    await endSessions(c, userId);
    await c.query(`DELETE FROM users WHERE id = $1`, [userId]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }

  const { deleteObject } = await import("./object-storage");
  for (const url of files) {
    const gcs = url.startsWith("gs://");
    const key = gcs ? url.slice(5).split("/").slice(1).join("/") : url.slice("/uploads/".length);
    await deleteObject(gcs ? "gcs" : "local", key).catch((e) => log(`file left behind (${key}): ${e.message}`));
  }
}

/** Erases every account deleted more than 30 days ago. One failure doesn't stop the rest. */
export async function purgeDeletedAccounts(now = new Date()): Promise<{ purged: number; failed: number }> {
  const cutoff = new Date(now.getTime() - DELETION_GRACE_DAYS * DAY_MS);
  // A commitment with money on it settles first: it's judged on their training log.
  const { rows } = await pool.query(
    `SELECT user_id FROM user_profiles p WHERE account_deleted_at IS NOT NULL AND account_deleted_at <= $1
       AND NOT EXISTS (SELECT 1 FROM commitment_contracts k WHERE k.user_id = p.user_id AND k.status = 'active')`,
    [cutoff],
  );
  let purged = 0, failed = 0;
  for (const { user_id } of rows) {
    try { await purgeAccount(user_id); purged++; }
    catch (e: any) { failed++; console.error(`[account-purge] failed for ${user_id}:`, e); }
  }
  if (rows.length) log(`erased ${purged}, failed ${failed}`);
  return { purged, failed };
}

let timer: NodeJS.Timeout | null = null;
export function startAccountPurgeScheduler(): void {
  if (timer) return;
  const run = () => purgeDeletedAccounts().catch((e) => console.error("[account-purge] sweep failed:", e));
  void run();
  timer = setInterval(run, DAY_MS);
  timer.unref();
}
