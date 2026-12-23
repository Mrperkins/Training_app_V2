/**
 * shared/program-access.ts
 *
 * Who may see a training program (2026-12-23).
 *
 * The `programs` table holds two kinds of row:
 *  - the library: the seeded catalog and creator channels' published
 *    sessions (`visibility = "library"`), readable by anyone;
 *  - her own programs: built with the AI builder or the custom builder,
 *    imported, or made by a coach (`visibility = "private"`, `ownerUserId`
 *    set where the author is known).
 *
 * Before this, every program sat in one shared library: `GET /api/programs`
 * needed no sign-in and returned another athlete's AI program, with its
 * description ("C-section … lower back pain") and pathway (Session B,
 * 2026-12-22).
 *
 * The rules are pure so the routes and the tests read the same ones.
 */

export const PROGRAM_VISIBILITY = ["library", "private"] as const;
export type ProgramVisibility = (typeof PROGRAM_VISIBILITY)[number];

export interface ProgramAccessRow {
  visibility: string;
  ownerUserId: string | null;
}

/** What the server knows about the viewer and this program. */
export interface ProgramAccessFacts {
  /** Signed-in account, or null for an anonymous request. */
  viewerId: string | null;
  /** She has a `user_programs` row for it (started it, or was assigned it). */
  onProgram: boolean;
  /** The viewer coaches the owner or an athlete who is on the program. */
  coachesOwnerOrAthlete: boolean;
}

export function isLibraryProgram(p: ProgramAccessRow): boolean {
  return p.visibility === "library";
}

/**
 * A program is readable when it is in the library, or the viewer owns it, is
 * on it, or coaches its owner or someone on it. Anything else reads as "not
 * found" so a private program's existence isn't confirmed either.
 */
export function canReadProgram(p: ProgramAccessRow, facts: ProgramAccessFacts): boolean {
  if (isLibraryProgram(p)) return true;
  if (!facts.viewerId) return false;
  if (p.ownerUserId && p.ownerUserId === facts.viewerId) return true;
  return facts.onProgram || facts.coachesOwnerOrAthlete;
}

/**
 * She may start a program from the library, one she owns, one she is already
 * on (a coach assignment she reopens), or the base program of a Train With
 * channel she follows ("Make it my training plan"; the creator published it
 * to followers). Coaching someone doesn't let a coach start that athlete's
 * program on the coach's own account.
 */
export function canStartProgram(p: ProgramAccessRow, viewerId: string, onProgram: boolean, followsItsChannel = false): boolean {
  if (isLibraryProgram(p)) return true;
  if (p.ownerUserId && p.ownerUserId === viewerId) return true;
  return onProgram || followsItsChannel;
}

/**
 * A coach may assign a library program, one of their own, or the client's
 * own program. Never another athlete's program: that would hand one client's
 * plan (and what it says about her) to another.
 */
export function canAssignProgram(p: ProgramAccessRow, coachId: string, clientId: string): boolean {
  if (isLibraryProgram(p)) return true;
  return !!p.ownerUserId && (p.ownerUserId === coachId || p.ownerUserId === clientId);
}

/** Fields every athlete- or coach-written program is stored with. */
export function ownProgramFields(userId: string): { visibility: ProgramVisibility; ownerUserId: string } {
  return { visibility: "private", ownerUserId: userId };
}
