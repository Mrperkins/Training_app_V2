/**
 * PDF uploads are read (2026-12-30). pdf-parse 2.x exports a `PDFParse` class;
 * both extractors called the module as a 1.x function, so every lab report
 * PDF read as empty and every program PDF failed ("uG is not a function").
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { textPdf } from "./fixtures/pdf";
import { pdfText } from "../server/pdf-text";
import { extractTextFromBuffer } from "../server/program-document-extractor";

test("a PDF's text is read with pdf-parse 2.x", async () => {
  const text = await pdfText(textPdf(["DEXA Body Composition Report", "Total body fat: 24.1 %", "Lean mass: 102.3 lb"]));
  assert.match(text, /DEXA Body Composition Report/);
  assert.match(text, /Total body fat: 24\.1 %/);
  assert.match(text, /Lean mass: 102\.3 lb/);
  assert.doesNotMatch(text, /-- 1 of 1 --/);
  // A PDF with no text layer reads as empty, so the lab extractor can say so.
  assert.equal((await pdfText(textPdf([]))).trim(), "");
});

test("a program PDF reaches the extractor as text; a broken one is a 400 she can act on", async () => {
  const text = await extractTextFromBuffer(textPdf(["Day 1: Upper", "Bench Press 4x6 RPE 8"]), "application/pdf", "block.pdf");
  assert.match(text, /Bench Press 4x6 RPE 8/);
  const warn = console.warn; console.warn = () => {};
  try {
    await assert.rejects(
      extractTextFromBuffer(Buffer.from("%PDF-1.4\nthis is not really a pdf"), "application/pdf", "broken.pdf"),
      (e: any) => e.name === "HttpError" && e.status === 400 && /couldn't be read/.test(e.message),
    );
  } finally { console.warn = warn; }
});
