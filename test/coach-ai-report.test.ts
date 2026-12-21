/**
 * The coach's AI client report is validated before it is stored or shown
 * (2026-12-21). The model's JSON was stored as parsed: `recommendations` as
 * one string, or a trend row with no muscle group, crashed the coach's client
 * page and its share link.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { aiReportHasContent, normalizeAiReport, parseAiReport } from "../shared/coach-ai-report";

test("lists given as one string, null or with non-strings become string lists", () => {
  const r = normalizeAiReport({
    progressSummary: "  Squat is up. ", potentialPlateaus: "Bench stalled", injuryRiskFlags: null,
    recommendations: ["Add a back-off set", 3, null, { x: 1 }, ""],
  }, "Nov 23 – Dec 21, 2026");
  assert.equal(r.progressSummary, "Squat is up.");
  assert.deepEqual(r.potentialPlateaus, ["Bench stalled"]);
  assert.deepEqual(r.injuryRiskFlags, []);
  assert.deepEqual(r.recommendations, ["Add a back-off set", "3"]);
  assert.equal(r.dataWindow, "Nov 23 – Dec 21, 2026");
});

test("a trend row needs a muscle group; its trend is one of three", () => {
  const r = normalizeAiReport({
    volumeTrends: [{ trend: "up" }, { muscleGroup: "quads", trend: "Increasing", detail: "More sets" }, { muscleGroup: "back", trend: "sideways" }, "chest", null],
  });
  assert.deepEqual(r.volumeTrends, [
    { muscleGroup: "quads", trend: "increasing", detail: "More sets" },
    { muscleGroup: "back", trend: "maintaining", detail: "" },
  ]);
  assert.deepEqual(normalizeAiReport({ volumeTrends: "quads up" }).volumeTrends, []);
});

test("a reply that is not a JSON object becomes the summary; an empty object is no report", () => {
  assert.equal(parseAiReport("The athlete is doing well.", "w").progressSummary, "The athlete is doing well.");
  assert.equal(parseAiReport("[1,2]", "w").progressSummary, "[1,2]");
  assert.equal(aiReportHasContent(parseAiReport("{}", "w")), false);
  assert.equal(aiReportHasContent(parseAiReport("", "w")), false);
  assert.equal(aiReportHasContent(parseAiReport('{"recommendations":"Rest"}', "w")), true);
});

test("the server's data window wins over the model's; long text is capped", () => {
  const r = parseAiReport(JSON.stringify({ dataWindow: "all time", progressSummary: "x".repeat(5000) }), "Nov 23 – Dec 21, 2026");
  assert.equal(r.dataWindow, "Nov 23 – Dec 21, 2026");
  assert.ok(r.progressSummary.length <= 1200);
  assert.ok(r.progressSummary.endsWith("…"));
  // A stored report read back keeps its own window.
  assert.equal(normalizeAiReport({ dataWindow: "Oct 1 – Oct 28, 2026" }).dataWindow, "Oct 1 – Oct 28, 2026");
});
