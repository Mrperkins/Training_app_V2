import test from "node:test";
import assert from "node:assert/strict";
import { friendlyError } from "../client/src/lib/errors";
import { coachRosterBlock, coachStanding, coachTrialEnds } from "../shared/coach-plan";
import { muscleGainSurplusKcal } from "../server/algorithms";
import { heuristicMap } from "../server/import-service";

test("an API error reads as its sentence, never as code", () => {
  assert.equal(friendlyError(new Error('402: {"message":"This is on the Pro plan."}')), "This is on the Pro plan.");
  assert.equal(friendlyError('400: {"message":"[{\\"code\\":\\"too_small\\",\\"path\\":[\\"bodyFat\\"],\\"message\\":\\"Must be above 0\\"}]"}'), "Check body fat: must be above 0");
  assert.equal(friendlyError('400: [{"message":"Required","path":["firstName"]}]'), "Please fill in first name.");
  // The server's schema answer (2026-12-29) reads the same way (2026-12-30).
  assert.equal(friendlyError('400: {"message":"Invalid request (logDate: Required)"}'), "Please fill in log date.");
  assert.equal(friendlyError('400: {"message":"Invalid request (items.0.weightKg: Expected number, received string; mood: Required)"}'), "Check weight kg: expected number, received string");
  assert.equal(friendlyError('400: {"message":"Invalid request"}'), "Invalid request");
  assert.match(friendlyError("500: <html><h1>Bad Gateway</h1></html>"), /our side/);
  assert.match(friendlyError('500: {"message":"null value in column \\"x\\" violates"}'), /our side/);
  assert.match(friendlyError(new TypeError("Failed to fetch")), /connection/);
  assert.match(friendlyError('401: {"message":"Unauthorized"}'), /Sign in again/);
  assert.equal(friendlyError("You already have a coach"), "You already have a coach");
  assert.doesNotMatch(friendlyError("400: {broken"), /[{}]/);
});

test("a coach's roster follows the plan she has", () => {
  const created = new Date("2027-02-01T00:00:00Z");
  const day = (n: number) => new Date(created.getTime() + n * 86_400_000);
  const roster = { total: 2, active: 2, activeCap: 5, planName: "Solo" };
  const fresh = { billingStatus: "inactive", createdAt: created };
  assert.equal(coachStanding(fresh, day(13)), "trial");
  assert.equal(coachStanding(fresh, day(15)), "ended");
  assert.equal(coachRosterBlock(fresh, roster, day(1)), null);
  assert.match(coachRosterBlock(fresh, { ...roster, total: 5 }, day(1))!, /covers 5 clients/);
  assert.match(coachRosterBlock(fresh, roster, day(15))!, /trial has ended/);
  const paid = { billingStatus: "active", createdAt: created };
  assert.equal(coachRosterBlock(paid, roster, day(400)), null);
  assert.match(coachRosterBlock(paid, { ...roster, active: 5 }, day(400))!, /5 active clients/);
  // Accounts from before the rule aren't ended the day it ships.
  assert.ok(coachTrialEnds({ createdAt: new Date("2026-01-01") }) > new Date("2027-01-09"));
});

test("the muscle-gain surplus follows aggressiveness and defaults to the middle", () => {
  assert.deepEqual([null, 1, 5, 9].map(muscleGainSurplusKcal), [300, 100, 500, 500]);
});

test("obvious spreadsheet columns are matched without her help", () => {
  const m = heuristicMap(["First", "Last Name", "Phone Number", "E-mail"]);
  assert.deepEqual([m.firstName, m.lastName, m.phone, m.email].map(x => x?.sourceColumn), ["First", "Last Name", "Phone Number", "E-mail"]);
});

test("a failed import text stores a sentence for the coach, never Twilio's text (2026-12-30)", async () => {
  const { smsFailure } = await import("../server/import-service");
  const twilio = (code: number, message: string) => Object.assign(new Error(message), { code, status: 400, moreInfo: `https://www.twilio.com/docs/errors/${code}` });
  const err = console.error; console.error = () => {};
  try {
    assert.equal(smsFailure(twilio(21211, "The 'To' number +15550100 is not a valid phone number.")), "That number isn't a valid phone number.");
    assert.equal(smsFailure(twilio(21610, "Attempt to send to unsubscribed recipient")), "This number has opted out of texts (it replied STOP).");
    const other = smsFailure(twilio(20003, "Authenticate: account AC0123456789 credentials invalid"));
    assert.equal(other, "The text couldn't be sent. Try again later.");
    assert.equal(smsFailure(new Error("connect ECONNREFUSED 54.0.0.1:443")), "The text couldn't be sent. Try again later.");
    for (const s of [other]) assert.doesNotMatch(s, /AC0|\+1555|ECONN/);
  } finally { console.error = err; }
});
