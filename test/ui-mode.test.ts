// Tests for UI density mode resolution (approachability).
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveUiMode } from "../shared/ui-mode.ts";

test("explicit user choice always wins", () => {
  assert.equal(resolveUiMode("simple", "advanced"), "simple");
  assert.equal(resolveUiMode("pro", "beginner"), "pro");
});

test("defaults from training experience when no explicit choice", () => {
  assert.equal(resolveUiMode(null, "beginner"), "simple");
  assert.equal(resolveUiMode(null, "intermediate"), "pro");
  assert.equal(resolveUiMode(null, "advanced"), "pro");
});

test("brand-new users default to a calm Simple experience", () => {
  assert.equal(resolveUiMode(null, null), "simple");
  assert.equal(resolveUiMode(undefined, undefined), "simple");
  assert.equal(resolveUiMode("", ""), "simple");
});

test("ignores garbage uiMode values, falls back to derivation", () => {
  assert.equal(resolveUiMode("banana", "advanced"), "pro");
  assert.equal(resolveUiMode("banana", "beginner"), "simple");
});
