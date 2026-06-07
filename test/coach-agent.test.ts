// Tests for the Conversational Coach pure core (action validation + prompt).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateProposedAction, buildCoachSystemPrompt, PROPOSE_ACTION_TOOL,
  buildAnthropicMessages, buildToneModifier, hasPersona,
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

test("navigate action validates the target against the allowed screens", () => {
  const ok = validateProposedAction({ kind: "navigate", summary: "Opening your recovery", target: "recovery" });
  assert.ok(ok && ok.kind === "navigate" && ok.params.target === "recovery");
  assert.equal(validateProposedAction({ kind: "navigate", summary: "x", target: "settings_secret" }), null);
  assert.equal(validateProposedAction({ kind: "navigate", summary: "x" }), null); // no target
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

test("buildToneModifier: maps the supportive↔drill-sergeant spectrum", () => {
  const supportive = buildToneModifier("gentle", "motivational");
  assert.match(supportive, /warm|patient|reassuring/i);
  const drill = buildToneModifier("tough", "direct");
  assert.match(drill, /blunt|demanding|drill-sergeant/i);
  assert.match(drill, /safe|evidence-based/i); // intensity stays safe
  // Substance-stays-equal guardrail is always present.
  assert.match(supportive, /substance of your advice identical/i);
});

test("buildToneModifier: empty when unset; hasPersona reflects it", () => {
  assert.equal(buildToneModifier(null, null), "");
  assert.equal(buildToneModifier("", ""), "");
  assert.equal(hasPersona(null, null), false);
  assert.equal(hasPersona("tough", null), true);
  assert.equal(hasPersona(null, "direct"), true);
});

test("tone modifier is appended into the coach system prompt", () => {
  const tone = buildToneModifier("tough", "direct");
  const withTone = buildCoachSystemPrompt("ctx", tone);
  assert.match(withTone, /drill-sergeant/i);
  const without = buildCoachSystemPrompt("ctx");
  assert.ok(!/drill-sergeant/i.test(without));
});

test("buildAnthropicMessages: text-only turns stay plain strings", () => {
  const out = buildAnthropicMessages([
    { role: "user", content: "hi" },
    { role: "assistant", content: "hey" },
  ]);
  assert.equal(out[0].content, "hi");
  assert.equal(out[1].role, "assistant");
  assert.equal(typeof out[1].content, "string");
});

test("buildAnthropicMessages: only the NEWEST image turn is inflated to blocks", () => {
  const out = buildAnthropicMessages([
    { role: "user", content: "old photo", imageBase64: "AAA", imageMediaType: "image/png" },
    { role: "assistant", content: "noted" },
    { role: "user", content: "new photo", imageBase64: "BBB", imageMediaType: "image/jpeg" },
  ]);
  // Older image turn collapsed to text (token bound), newest stays multimodal.
  assert.equal(typeof out[0].content, "string");
  assert.ok(Array.isArray(out[2].content));
  const blocks = out[2].content as any[];
  assert.equal(blocks[0].type, "text");
  assert.equal(blocks[1].type, "image");
  assert.equal(blocks[1].source.media_type, "image/jpeg");
  assert.equal(blocks[1].source.data, "BBB");
});

test("buildAnthropicMessages: empty-text image turn gets a placeholder text block", () => {
  const out = buildAnthropicMessages([{ role: "user", content: "", imageBase64: "BBB" }]);
  const blocks = out[0].content as any[];
  assert.equal(blocks[0].type, "text");
  assert.ok(blocks[0].text.length > 0);
  assert.equal(blocks[1].source.media_type, "image/jpeg"); // default mime
});

test("tool schema is well-formed for the Anthropic API", () => {
  assert.equal(PROPOSE_ACTION_TOOL.name, "propose_action");
  assert.equal(PROPOSE_ACTION_TOOL.input_schema.type, "object");
  assert.ok(PROPOSE_ACTION_TOOL.input_schema.required.includes("kind"));
  assert.ok(Array.isArray((PROPOSE_ACTION_TOOL.input_schema.properties as any).kind.enum));
});
