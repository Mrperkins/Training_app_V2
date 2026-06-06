// Tests for boot-time env validation (production hardening).
import { test } from "node:test";
import assert from "node:assert/strict";
import { integrationStatus } from "../server/env-check.ts";

test("integrationStatus reports each integration as configured per env", () => {
  const env = {
    DATABASE_URL: "postgres://x",
    ANTHROPIC_API_KEY: "sk-x",
    // Twilio needs BOTH vars — only one present -> degraded.
    TWILIO_ACCOUNT_SID: "AC",
  } as any;
  const status = integrationStatus(env);
  const by = Object.fromEntries(status.map((s) => [s.name, s.configured]));
  assert.equal(by["Database"], true);
  assert.equal(by["Anthropic (AI)"], true);
  assert.equal(by["Twilio (SMS)"], false);       // missing auth token
  assert.equal(by["Web Push (VAPID)"], false);    // not set
  assert.equal(by["Stripe (billing)"], false);
});

test("all-empty env reports everything degraded", () => {
  const status = integrationStatus({} as any);
  assert.ok(status.every((s) => !s.configured));
  assert.ok(status.length >= 6);
});
