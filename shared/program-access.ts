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
  /** "creator_drops" = a Train With channel's published sessions. */
  type?: string | null;
}

/** What the server knows about the viewer and this program. */
export interface ProgramAccessFacts {
  /** Signed-in account, or null for an anonymous request. */
  viewerId: string | null;
  /** She has a `user_programs` row for it (started it, or was assigned it). */
  onProgram: boolean;
  /** The viewer coaches the owner or an athlete who is on the program. */
  coachesOwnerOrAthlete: boolean;
  /**
   * For a channel's published sessions: the viewer is the creator or has a
   * live follow (paid, trialing, past due or comp) of that channel.
   */
  seesChannel?: boolean;
}

/**
 * A Train With channel's published sessions (Session B, 2026-12-23). The
 * channel shows non-followers its look, never the sessions, and a paid
 * channel charges for them; the generic program routes served them to
 * anyone, anonymous included, and let anyone start them.
 */
export function isChannelSessions(p: ProgramAccessRow): boolean {
  return p.type === "creator_drops";
}

/** The shared catalog, open to everyone. A channel's sessions are not part of it. */
export function isLibraryProgram(p: ProgramAccessRow): boolean {
  return p.visibility === "library" && !isChannelSessions(p);
}

/**
 * A program is readable when it is in the library, or the viewer owns it, is
 * on it, or coaches its owner or someone on it. Anything else reads as "not
 * found" so a private program's existence isn't confirmed either.
 */
export function canReadProgram(p: ProgramAccessRow, facts: ProgramAccessFacts): boolean {
  // A channel's sessions: the creator and live followers only. Having once
  // trained one (a lapsed follower) or coaching someone who did doesn't count.
  if (isChannelSessions(p)) return !!facts.viewerId && !!facts.seesChannel;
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
  // Followers train a channel's sessions from the channel (drops/:id/start,
  // live/join), which checks the follow; never as a plan of their own.
  if (isChannelSessions(p)) return false;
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
