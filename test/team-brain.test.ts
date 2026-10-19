import { test } from "node:test";
import assert from "node:assert/strict";
import { routeSpecialist, teamPreamble, TEAM_ROLES } from "../shared/team";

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
