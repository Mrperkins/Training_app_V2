import { and, getTableColumns, eq, or, type SQL } from "drizzle-orm";
import type { PgTable, PgColumn } from "drizzle-orm/pg-core";
import { db } from "./db";
import * as s from "@shared/schema";

/**
 * The rest of what a person has written into the app, for their own download.
 * Each entry is a table and the column(s) that name her. Sections the main
 * export already holds (body, check-ins, food, workouts) aren't repeated.
 */
const OWN: Record<string, { table: PgTable; by: PgColumn[] }> = {
  painReports: { table: s.painReports, by: [s.painReports.userId] },
  sleepLogs: { table: s.sleepLogs, by: [s.sleepLogs.userId] },
  menstrualCycleLogs: { table: s.menstrualCycleLogs, by: [s.menstrualCycleLogs.userId] },
  clinicalAssessments: { table: s.clinicalAssessments, by: [s.clinicalAssessments.userId] },
  pelvicFloorLogs: { table: s.pelvicFloorLogs, by: [s.pelvicFloorLogs.userId] },
  mentalPerformanceLogs: { table: s.mentalPerformanceLogs, by: [s.mentalPerformanceLogs.userId] },
  labReports: { table: s.labReports, by: [s.labReports.userId] },
  cardioPlans: { table: s.cardioPlans, by: [s.cardioPlans.userId] },
  competitionGoals: { table: s.competitionGoals, by: [s.competitionGoals.userId] },
  goals: { table: s.goals, by: [s.goals.userId] },
  creatineLogs: { table: s.creatineLogs, by: [s.creatineLogs.userId] },
  supplementLogs: { table: s.supplementLogs, by: [s.supplementLogs.userId] },
};

export async function exportOwnRecords(userId: string): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const [name, { table, by }] of Object.entries(OWN)) {
    const where = or(...by.map((c) => eq(c, userId))) as SQL;
    out[name] = await db.select(getTableColumns(table)).from(table as any).where(where);
  }
  // Coach messages: every sent message in a thread she is part of (drafts aren't messages).
  out.messages = await db
    .select(getTableColumns(s.clientMessages))
    .from(s.clientMessages)
    .innerJoin(s.messageThreads, eq(s.messageThreads.id, s.clientMessages.threadId))
    .where(and(
      or(eq(s.messageThreads.clientUserId, userId), eq(s.messageThreads.coachUserId, userId)),
      eq(s.clientMessages.isAiDraft, false),
    ));
  return out;
}
