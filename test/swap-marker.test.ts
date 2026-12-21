/**
 * Workout chat swap marker (2026-12-21). The server streamed all but the last
 * 14 characters, so a marker longer than that was split: "[[SWAP:Front
 * Squat]]" reached her as text and no swap chip appeared.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { swapMarkerFilter } from "../shared/swap-marker";

/** Streams `text` in pieces of `size` and returns what she saw and the marker. */
function run(text: string, size: number) {
  const f = swapMarkerFilter();
  let shown = "";
  for (let i = 0; i < text.length; i += size) shown += f.push(text.slice(i, i + size));
  const end = f.end();
  return { shown: shown + end.text, marker: end.marker };
}

test("a marker longer than 14 characters is never shown, at any chunk size, and is returned", () => {
  const reply = "Hold 60 kg and keep the bar path tight. [[SWAP:Bulgarian Split Squat]]";
  for (const size of [1, 2, 3, 5, 12, 40, reply.length]) {
    const r = run(reply, size);
    assert.equal(r.shown, "Hold 60 kg and keep the bar path tight. ", `chunk ${size}`);
    assert.equal(r.marker, "Bulgarian Split Squat", `chunk ${size}`);
  }
});

test("text before a marker streams as it arrives; only a possible marker is held back", () => {
  const f = swapMarkerFilter();
  assert.equal(f.push("Try the "), "Try the ");
  assert.equal(f.push("goblet squat [[SW"), "goblet squat ");
  assert.equal(f.push("AP:Goblet Squat]"), "");
  assert.equal(f.push("] instead."), " instead.");
  assert.deepEqual(f.end(), { text: "", marker: "Goblet Squat" });
});

test("brackets that are not a marker are shown as written", () => {
  for (const size of [1, 4, 100]) {
    const r = run("Sets [[3x5]] at RPE [7], then [[back-off]]. Array [", size);
    assert.equal(r.shown, "Sets [[3x5]] at RPE [7], then [[back-off]]. Array [", `chunk ${size}`);
    assert.equal(r.marker, null);
  }
});

test("a marker cut off at the end of the stream is dropped, not shown", () => {
  const r = run("Swap it. [[SWAP:Front Sq", 3);
  assert.equal(r.shown, "Swap it. ");
  assert.equal(r.marker, null);
});

test("a marker in lower case still matches; only the first marker counts and none are shown", () => {
  const r = run("Use [[swap:Leg Press]] or [[SWAP:Hack Squat]].", 2);
  assert.equal(r.shown, "Use  or .");
  assert.equal(r.marker, "Leg Press");
});
