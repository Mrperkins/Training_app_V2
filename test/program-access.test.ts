/**
 * An athlete's own program is not in the shared library (P1 privacy,
 * Session A 2026-12-23). On `main` every program sat in one library that
 * `GET /api/programs` served without sign-in (Session B, 2026-12-22).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { canAssignProgram, canReadProgram, canStartProgram, isLibraryProgram, ownProgramFields } from "../shared/program-access";
import { CATALOG_PROGRAMS } from "../shared/catalog/programs";
import { programs } from "../shared/schema";

const library = { visibility: "library", ownerUserId: null };
const hers = { visibility: "private", ownerUserId: "ana" };
const orphan = { visibility: "private", ownerUserId: null };
const none = { viewerId: null, onProgram: false, coachesOwnerOrAthlete: false };

test("the library is readable by anyone, signed in or not", () => {
  assert.equal(canReadProgram(library, none), true);
  assert.equal(canReadProgram(library, { ...none, viewerId: "bea" }), true);
});

test("her own program: she reads it; anonymous and other athletes don't", () => {
  assert.equal(canReadProgram(hers, { ...none, viewerId: "ana" }), true);
  assert.equal(canReadProgram(hers, none), false);
  assert.equal(canReadProgram(hers, { ...none, viewerId: "bea" }), false);
});

test("an athlete on the program, or her coach, reads it", () => {
  assert.equal(canReadProgram(hers, { viewerId: "bea", onProgram: true, coachesOwnerOrAthlete: false }), true);
  assert.equal(canReadProgram(hers, { viewerId: "coach", onProgram: false, coachesOwnerOrAthlete: true }), true);
  // Being on it or coaching only counts for a signed-in viewer.
  assert.equal(canReadProgram(hers, { viewerId: null, onProgram: true, coachesOwnerOrAthlete: true }), false);
});

test("a legacy private row with no known owner is readable only by those on it", () => {
  assert.equal(canReadProgram(orphan, { ...none, viewerId: "ana" }), false);
  assert.equal(canReadProgram(orphan, { ...none, viewerId: "ana", onProgram: true }), true);
});

test("starting: library, her own, or one she's on; a coach can't start a client's program on her account", () => {
  assert.equal(canStartProgram(library, "bea", false), true);
  assert.equal(canStartProgram(hers, "ana", false), true);
  assert.equal(canStartProgram(hers, "bea", false), false);
  assert.equal(canStartProgram(hers, "bea", true), true);
  assert.equal(canStartProgram(orphan, "ana", false), false);
});

test("a Train With follower may start the channel's base program (Codex #75)", () => {
  assert.equal(canStartProgram(hers, "bea", false, true), true);
  assert.equal(canStartProgram(hers, "bea", false, false), false);
});

test("assigning: library, the coach's own, or the client's own; never another athlete's", () => {
  assert.equal(canAssignProgram(library, "coach", "bea"), true);
  assert.equal(canAssignProgram({ visibility: "private", ownerUserId: "coach" }, "coach", "bea"), true);
  assert.equal(canAssignProgram({ visibility: "private", ownerUserId: "bea" }, "coach", "bea"), true);
  assert.equal(canAssignProgram(hers, "coach", "bea"), false);
  assert.equal(canAssignProgram(orphan, "coach", "bea"), false);
});

test("programs an athlete or coach writes are private and carry her id", () => {
  assert.deepEqual(ownProgramFields("ana"), { visibility: "private", ownerUserId: "ana" });
});

test("a new program row defaults to private, so a writer that forgets never publishes it", () => {
  assert.equal((programs.visibility as unknown as { default: unknown }).default, "private");
});

test("migration 0018 keeps exactly the catalog (name, type) pairs in the library", () => {
  const sql = fs.readFileSync(path.join(import.meta.dirname, "..", "migrations", "0018_program_visibility.sql"), "utf8");
  const pairs = Array.from(sql.matchAll(/\('([^']+)', '([^']+)'\)/g), m => `${m[1]}|${m[2]}`).sort();
  const catalog = CATALOG_PROGRAMS.map(p => `${p.name.toLowerCase()}|${p.type}`).sort();
  assert.deepEqual(pairs, catalog);
});

// Session B, 2026-12-23: a Train With channel's published sessions are kept
// in a "creator_drops" program stored as `library`. On `main` `0cb3cea`
// they were readable by anyone (anonymous included) through the generic
// program routes, and anyone could start them, though the channel shows
// non-followers only its look and a paid channel charges for the sessions.
const channelSessions = { visibility: "library", ownerUserId: null, type: "creator_drops" };

test("a channel's sessions: the creator and live followers read them; nobody else", () => {
  assert.equal(canReadProgram(channelSessions, none), false);
  assert.equal(canReadProgram(channelSessions, { ...none, viewerId: "oli" }), false);
  // Having trained one once (a lapsed follower) or coaching a follower isn't access.
  assert.equal(canReadProgram(channelSessions, { viewerId: "oli", onProgram: true, coachesOwnerOrAthlete: true }), false);
  assert.equal(canReadProgram(channelSessions, { ...none, viewerId: "fay", seesChannel: true }), true);
  assert.equal(canReadProgram(channelSessions, { ...none, viewerId: null, seesChannel: true }), false);
});

test("a channel's sessions are never started or assigned as a plan, and are not the library", () => {
  assert.equal(isLibraryProgram(channelSessions), false);
  assert.equal(canStartProgram(channelSessions, "oli", false), false);
  assert.equal(canStartProgram(channelSessions, "fay", true, true), false);
  assert.equal(canAssignProgram(channelSessions, "coach", "fay"), false);
  // The catalog is unchanged.
  assert.equal(isLibraryProgram({ ...library, type: "ppl" }), true);
  assert.equal(canStartProgram({ ...library, type: "ppl" }, "oli", false), true);
});
