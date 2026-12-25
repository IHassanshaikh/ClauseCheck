import { AcceptedMimeType } from "@/lib/config";

export interface ParsedDocument {
  text: string;
  pageCount: number | null;
}

export function detectAndValidateMagicBytes(
  buffer: Buffer,
  declaredMime: string,
  filename: string
): AcceptedMimeType {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const isPdfMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46; // F

  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 && // P
    buffer[1] === 0x4b && // K
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);

  if (isPdfMagic) {
    return "application/pdf";
  }

  if (isZipMagic && (ext === "docx" || declaredMime.includes("wordprocessingml"))) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  // Plain text validation: reject binary null bytes
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  const hasNull = sample.includes(0x00);
  if (
    !hasNull &&
    (ext === "txt" || ext === "md" || declaredMime === "text/plain")
  ) {
    return "text/plain";
  }

  throw new Error(
    "Unsupported or invalid file format. Upload a valid PDF, DOCX, or TXT file."
  );
}

export async function parseDocument(
  buffer: Buffer,
  mimeType: AcceptedMimeType
): Promise<ParsedDocument> {
  if (mimeType === "text/plain") {
    const text = buffer.toString("utf8").replace(/\r\n/g, "\n").trim();
    if (!text) {
      throw new Error("The uploaded text file is empty.");
    }
    return { text, pageCount: 1 };
  }

  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.replace(/\r\n/g, "\n").trim();
    if (!text) {
      throw new Error("No extractable text was found in the DOCX file.");
    }
    return { text, pageCount: null };
  }

  if (mimeType === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    const cleaned = (Array.isArray(text) ? text.join("\n\n") : text)
      .replace(/\r\n/g, "\n")
      .trim();
    if (!cleaned || cleaned.length < 20) {
      throw new Error(
        "No extractable text found in this PDF. Scanned/image-only PDFs (OCR) are not supported in the MVP."
      );
    }
    return { text: cleaned, pageCount: totalPages };
  }

  throw new Error("Unsupported document type.");
}
