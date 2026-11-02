import { extractText, getDocumentProxy } from "unpdf";

export const PDF_MAX_BYTES = 1_000_000;
export const PDF_MAX_PAGES = 10;
export const PDF_MAX_TEXT_CHARS = 100_000;
const PDF_HEADER_WINDOW = 1_024;

export class PdfIngestionError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = "PdfIngestionError";
    this.code = code;
    this.status = status;
  }
}

function hasPdfHeader(bytes) {
  const limit = Math.min(bytes.byteLength, PDF_HEADER_WINDOW);
  for (let offset = 0; offset <= limit - 5; offset += 1) {
    if (
      bytes[offset] === 0x25 &&
      bytes[offset + 1] === 0x50 &&
      bytes[offset + 2] === 0x44 &&
      bytes[offset + 3] === 0x46 &&
      bytes[offset + 4] === 0x2d
    ) return true;
  }
  return false;
}

export async function extractPdfText(input) {
  if (!(input instanceof Uint8Array) || input.byteLength === 0) {
    throw new PdfIngestionError("invalid_pdf", 400, "A non-empty PDF file is required.");
  }
  if (input.byteLength > PDF_MAX_BYTES) {
    throw new PdfIngestionError("pdf_too_large", 413, "PDF uploads are limited to 1,000,000 bytes.");
  }
  if (!hasPdfHeader(input)) {
    throw new PdfIngestionError("invalid_pdf", 400, "The uploaded file does not contain a PDF header.");
  }

  let document;
  try {
    document = await getDocumentProxy(input, {
      isEvalSupported: false,
      maxImageSize: 16_777_216,
      stopAtErrors: true
    });

    if (!Number.isInteger(document.numPages) || document.numPages < 1) {
      throw new PdfIngestionError("invalid_pdf", 400, "The PDF has no readable pages.");
    }
    if (document.numPages > PDF_MAX_PAGES) {
      throw new PdfIngestionError("pdf_page_limit_exceeded", 413, "PDF uploads are limited to 10 pages.");
    }

    const result = await extractText(document, { mergePages: true });
    const extracted = Array.isArray(result.text) ? result.text.join("\n\n") : result.text;
    const text = typeof extracted === "string" ? extracted.replace(/\r\n?/g, "\n").trim() : "";

    if (!text) {
      throw new PdfIngestionError(
        "pdf_no_extractable_text",
        422,
        "No selectable text was found. Scanned PDFs need OCR, which is not enabled."
      );
    }
    if (text.length > PDF_MAX_TEXT_CHARS) {
      throw new PdfIngestionError("pdf_text_too_large", 413, "Extracted PDF text exceeds the 100,000-character limit.");
    }

    return { text, totalPages: document.numPages };
  } catch (error) {
    if (error instanceof PdfIngestionError) throw error;
    throw new PdfIngestionError("invalid_pdf", 400, "The PDF is invalid, encrypted, or could not be parsed.");
  } finally {
    if (document && typeof document.destroy === "function") {
      try {
        await document.destroy();
      } catch {
        // Cleanup failure must not hide the extraction result.
      }
    }
  }
}
