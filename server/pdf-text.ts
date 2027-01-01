/**
 * The text of a PDF (2026-12-30).
 *
 * pdf-parse 2.x (in package.json since #45, 2026-12-05) exports a `PDFParse`
 * class; 1.x exported a function. Both extractors still called the module as
 * a function, so every PDF failed: a lab report PDF answered "Could not read
 * any text from the PDF" (the lab extractor swallowed the TypeError) and a
 * program document PDF answered 400 "uG is not a function" on a production
 * build. Only images and DOCX/TXT documents could be imported.
 *
 * Lazy-loaded so the module is read only when a PDF arrives; esbuild leaves it
 * external, so the production bundle requires its CJS build.
 */
type PdfParser = { getText(params?: { pageJoiner?: string }): Promise<{ text?: string }>; destroy(): Promise<void> };
type PdfParseModule = { PDFParse: new (opts: { data: Uint8Array }) => PdfParser };

let mod: PdfParseModule | null = null;

export async function pdfText(buf: Buffer): Promise<string> {
  if (!mod) mod = (await import("pdf-parse")) as unknown as PdfParseModule;
  // pdf.js takes ownership of the bytes it is given; hand it a copy.
  const parser = new mod.PDFParse({ data: new Uint8Array(buf) });
  try {
    // 2.x joins pages with "-- 1 of 1 --" by default, so a PDF with no text
    // layer (a scan saved without OCR) would not read as empty.
    const out = await parser.getText({ pageJoiner: "\n" });
    return typeof out?.text === "string" ? out.text : "";
  } finally {
    await parser.destroy().catch(() => {});
  }
}
