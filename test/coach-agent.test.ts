// Tests for the Conversational Coach pure core (action validation + prompt).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateProposedAction, buildCoachSystemPrompt, PROPOSE_ACTION_TOOL,
} from "../shared/coach-agent.ts";

test("validates set_goal with a real pathway, rejects bogus", () => {
  const ok = validateProposedAction({ kind: "set_goal", summary: "Switch to fat loss", pathway: "fatLoss" });
  assert.ok(ok && ok.kind === "set_goal" && ok.params.pathway === "fatLoss");
  assert.equal(validateProposedAction({ kind: "set_goal", summary: "x", pathway: "nonsense" }), null);
  assert.equal(validateProposedAction({ kind: "set_goal", pathway: "fatLoss" }), null); // no summary
});

test("validates start_recovery_path region", () => {
  assert.ok(validateProposedAction({ kind: "start_recovery_path", summary: "Knee path", region: "knee" }));
  assert.equal(validateProposedAction({ kind: "start_recovery_path", summary: "x", region: "spleen" }), null);
});

test("validates set_training_days: exactly 7 booleans, at least one true", () => {
  const ok = validateProposedAction({ kind: "set_training_days", summary: "MWF", trainingDayPattern: [true, false, true, false, true, false, false] });
  assert.ok(ok && (ok.params.trainingDayPattern as boolean[]).length === 7);
  assert.equal(validateProposedAction({ kind: "set_training_days", summary: "x", trainingDayPattern: [true, false] }), null); // wrong length
  assert.equal(validateProposedAction({ kind: "set_training_days", summary: "x", trainingDayPattern: [false, false, false, false, false, false, false] }), null); // no day
});

test("navigation actions carry an optional note", () => {
  const a = validateProposedAction({ kind: "open_program_builder", summary: "Build a hypertrophy block", note: "upper/lower" });
  assert.ok(a && a.params.note === "upper/lower");
  assert.ok(validateProposedAction({ kind: "open_nutrition", summary: "Set up a meal plan" }));
});

test("rejects unknown action kinds", () => {
  assert.equal(validateProposedAction({ kind: "delete_account", summary: "uh oh" }), null);
  assert.equal(validateProposedAction(null), null);
  assert.equal(validateProposedAction("hi"), null);
});

test("system prompt embeds athlete context + safety rails", () => {
  const p = buildCoachSystemPrompt("- primary_goal: hypertrophy\n- injury_summary: none");
  assert.match(p, /hypertrophy/);
  assert.match(p, /licensed/i);       // safety language present
  assert.match(p, /propose_action/);  // instructs tool use
  const empty = buildCoachSystemPrompt("");
  assert.match(empty, /No profile context/i);
});

test("tool schema is well-formed for the Anthropic API", () => {
  assert.equal(PROPOSE_ACTION_TOOL.name, "propose_action");
  assert.equal(PROPOSE_ACTION_TOOL.input_schema.type, "object");
  assert.ok(PROPOSE_ACTION_TOOL.input_schema.required.includes("kind"));
  assert.ok(Array.isArray((PROPOSE_ACTION_TOOL.input_schema.properties as any).kind.enum));
});
