import { test } from "node:test";
import assert from "node:assert/strict";
import { entryMatchesLb, entryTextToLb, lbToEntryText, spokenWeight } from "../shared/weight-entry";

test("weight entry: a kg athlete's typed 60 is saved as 60 kg in pounds and shown as 60 again", () => {
  const lb = entryTextToLb("60", "kg");
  assert.equal(lb, "132.277");
  assert.equal(lbToEntryText(lb, "kg"), "60");
  assert.equal(lbToEntryText("100", "kg"), "45.4", "an autofilled 100 lb shows as the same 45.4 kg as the suggestion");
  assert.equal(lbToEntryText("", "kg"), "");
  assert.equal(entryTextToLb("", "kg"), "");
  assert.equal(entryTextToLb("  ", "kg"), "");
});

test("weight entry: pounds pass through untouched", () => {
  assert.equal(entryTextToLb("135", "lb"), "135");
  assert.equal(entryTextToLb("102.5", "lb"), "102.5");
  assert.equal(lbToEntryText("135", "lb"), "135");
  assert.equal(lbToEntryText(135, "lb"), "135");
});

test("weight entry: half-typed text is kept while it means the same weight", () => {
  assert.equal(entryMatchesLb("60.", entryTextToLb("60.", "kg"), "kg"), true);
  assert.equal(entryMatchesLb("62.5", entryTextToLb("62.5", "kg"), "kg"), true);
  assert.equal(entryMatchesLb("60", "100", "kg"), false, "an outside change (autofill) replaces the text");
  assert.equal(entryMatchesLb("", "", "kg"), true);
  assert.equal(entryMatchesLb("", "100", "kg"), false);
  // An outside 100 lb shows as 45.4; re-showing it gives the same text, so the field is stable.
  assert.equal(lbToEntryText("100", "kg"), "45.4");
});

test("weight entry: two-decimal kilograms are kept while typing and shown as typed", () => {
  for (const kg of ["61.25", "60.75", "62.55", "1.25"]) {
    assert.equal(entryMatchesLb(kg, entryTextToLb(kg, "kg"), "kg"), true, kg);
  }
  assert.equal(lbToEntryText(entryTextToLb("61.25", "kg"), "kg"), "61.25");
  assert.equal(lbToEntryText(entryTextToLb("63.75", "kg"), "kg"), "63.75");
});

test("weight entry: every kg value to one decimal survives the round trip", () => {
  for (let tenths = 0; tenths <= 3000; tenths++) {
    const kg = String(tenths / 10);
    assert.equal(lbToEntryText(entryTextToLb(kg, "kg"), "kg"), String(Number(kg)), kg);
  }
  for (let quarters = 0; quarters <= 1200; quarters++) {
    const kg = String(quarters / 4);
    assert.equal(lbToEntryText(entryTextToLb(kg, "kg"), "kg"), kg, kg);
  }
});

test("weight entry: the voice coach says her unit", () => {
  assert.equal(spokenWeight(132.277, "kg"), "60 kilograms");
  assert.equal(spokenWeight(135, "lb"), "135 pounds");
});
