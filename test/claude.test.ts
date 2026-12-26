import test from "node:test";
import assert from "node:assert/strict";
import { imageBlock, jsonSlice, requestBody, textOf } from "../server/claude";

test("a request leaves room to think, starts with the athlete and sends nothing the model rejects", () => {
  const b = requestBody({ max_tokens: 400, system: "s", messages: [
    { role: "assistant", content: "Debrief" }, { role: "user", content: "Heavier?" }, { role: "assistant", content: "Yes" }, { role: "user", content: "How much?" },
  ] }) as Record<string, any>;
  assert.equal(b.messages[0].role, "user");
  assert.equal(b.messages.length, 3);
  assert.ok(b.max_tokens >= 400 + 1024);
  assert.ok((requestBody({ max_tokens: 4500, messages: [{ role: "user", content: "x" }] }) as any).max_tokens <= 21_333); // larger needs streaming
  for (const k of ["temperature", "top_p", "top_k", "thinking", "tool_choice"]) assert.equal(k in b, false, k);
  assert.doesNotMatch(b.model, /4-5|gpt/);
});

test("replies are read whatever surrounds them", () => {
  assert.equal(textOf({ content: [{ type: "thinking" }, { type: "text", text: "Go " }, { type: "text", text: "lighter." }] }), "Go lighter.");
  assert.deepEqual(JSON.parse(jsonSlice('Here:\n```json\n{"a":{"b":1}}\n```')), { a: { b: 1 } });
});

test("photos go as data or https, never a local path", () => {
  assert.deepEqual((imageBlock("data:image/png;base64,AAAA").source as any), { type: "base64", media_type: "image/png", data: "AAAA" });
  assert.throws(() => imageBlock("/objects/uploads/x"));
});
