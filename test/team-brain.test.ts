import { test } from "node:test";
import assert from "node:assert/strict";
import { routeSpecialist, teamPreamble, TEAM_ROLES, normalizeTurns } from "../shared/team";

test("explicit focus decides who leads", () => {
  assert.equal(routeSpecialist("anything", "nutrition"), "nutrition");
  assert.equal(routeSpecialist("anything", "trainer"), "head");
  assert.equal(routeSpecialist("anything", "form"), "form");
});

test("topic routing picks the right specialist", () => {
  assert.equal(routeSpecialist("my left knee hurts on squats"), "pt");
  assert.equal(routeSpecialist("how much protein should I eat today?"), "nutrition");
  assert.equal(routeSpecialist("I slept 4 hours, should I still train?"), "recovery");
  assert.equal(routeSpecialist("are my knees caving on squats? form check"), "form");
  assert.equal(routeSpecialist("what does my ApoB result mean"), "longevity");
  assert.equal(routeSpecialist("build me a 4 day split"), "head");
});

test("pain outranks nutrition when both appear", () => {
  assert.equal(routeSpecialist("my shoulder hurts, should I take creatine?"), "pt");
});

test("every specialist shares the same team rules", () => {
  for (const role of Object.keys(TEAM_ROLES) as (keyof typeof TEAM_ROLES)[]) {
    const p = teamPreamble(role);
    assert.match(p, new RegExp(TEAM_ROLES[role].title));
    assert.match(p, /TODAY'S TEAM PLAN/);
    assert.match(p, /RECENT CONVERSATIONS/);
    assert.match(p, /not a licensed clinician/i);
    assert.match(p, /Never invent/);
  }
});

test("merged team thread becomes valid alternating model turns", () => {
  const out = normalizeTurns([
    { role: "assistant", content: "Session debrief: nice work." }, // team-posted first
    { role: "user", content: "knee is sore" },
    { role: "user", content: "also slept badly" },                 // mirrored from another chat
    { role: "assistant", content: "Noted." },
    { role: "assistant", content: "" },
    { role: "user", content: "what should I eat?" },
  ]);
  assert.deepEqual(out.map(t => t.role), ["user", "assistant", "user"]);
  assert.equal(out[0].content, "knee is sore\n\nalso slept badly");
});

test("image blocks survive merging", () => {
  const img = [{ type: "text", text: "look" }, { type: "image", source: { type: "base64", media_type: "image/png", data: "x" } }];
  const out = normalizeTurns([{ role: "user", content: "hi" }, { role: "user", content: img }]);
  assert.equal(out.length, 1);
  assert.ok(Array.isArray(out[0].content) && (out[0].content as any[]).length === 3);
});

test("on a coach's white-label app the AI team carries the coach's brand and defers to the coach", async () => {
  const { teamPreamble: tp } = await import("../shared/team");
  const p = tp("head", { appName: "Mike Strength Lab", coachName: "Mike Torres" });
  assert.match(p, /Mike Strength Lab coaching team/);
  assert.match(p, /human coach is Mike Torres/);
  assert.doesNotMatch(p, /Aithōs/);
  assert.match(tp("head"), /Aithōs coaching team/);
});
