import test from "node:test";
import assert from "node:assert/strict";
import { extractPdfText, PDF_MAX_PAGES, PdfIngestionError } from "../src/knowledge/pdf.js";

function createPdf(pageTexts) {
  const pageCount = pageTexts.length;
  const fontId = 3 + pageCount;
  const objects = new Array(4 + pageCount * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const pageIds = pageTexts.map((_, index) => 3 + index);
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`;
  objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  for (let index = 0; index < pageCount; index += 1) {
    const pageId = pageIds[index];
    const streamId = fontId + 1 + index;
    const safeText = String(pageTexts[index]).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
    const stream = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`;
  }

  let output = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(output, "latin1");
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, "latin1");
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(output, "latin1"));
}

test("extracts selectable text from a real one-page PDF", async () => {
  const result = await extractPdfText(createPdf(["Hello PDF"]));
  assert.equal(result.totalPages, 1);
  assert.match(result.text, /Hello PDF/);
});

test("rejects files without a PDF signature", async () => {
  await assert.rejects(
    extractPdfText(new TextEncoder().encode("not a PDF")),
    (error) => error instanceof PdfIngestionError && error.code === "invalid_pdf" && error.status === 400
  );
});

test("rejects PDFs that exceed the page limit", async () => {
  const pdf = createPdf(Array.from({ length: PDF_MAX_PAGES + 1 }, (_, index) => `Page ${index + 1}`));
  await assert.rejects(
    extractPdfText(pdf),
    (error) => error instanceof PdfIngestionError && error.code === "pdf_page_limit_exceeded" && error.status === 413
  );
});

test("reports scanned or textless PDFs without pretending OCR was performed", async () => {
  const result = createPdf(["   "]);
  await assert.rejects(
    extractPdfText(result),
    (error) => error instanceof PdfIngestionError && error.code === "pdf_no_extractable_text" && error.status === 422
  );
});
