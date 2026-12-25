import { config } from "@/lib/config";

export interface SplitSection {
  id: string;
  ordinal: number;
  heading: string | null;
  page: number | null;
  startChar: number;
  endChar: number;
  text: string;
}

const HEADING_REGEX =
  /^(?:(?:ARTICLE|SECTION|CLAUSE|SCHEDULE|ANNEX|EXHIBIT)\s+[\dIVX]+[\.\:\-]?\s*.*|\d+(?:\.\d+){0,3}\.?\s+[A-Z][^\n]{2,90}|#{1,4}\s+.+|[A-Z][A-Z0-9\s,&\/\-]{4,70})$/;

function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 110) return false;
  if (trimmed.endsWith(".") && trimmed.length > 50) return false;
  return HEADING_REGEX.test(trimmed);
}

/**
 * Splits extracted document text into stable, numbered sections with exact character offsets.
 */
export function splitIntoSections(
  documentId: string,
  fullText: string,
  maxChars = config.maxSectionChars,
  overlapChars = config.sectionOverlapChars
): SplitSection[] {
  const text = fullText;
  if (!text.trim()) return [];

  // Identify raw heading boundaries with character offsets
  const boundaries: Array<{ start: number; heading: string | null }> = [];
  let cursor = 0;
  const lines = text.split("\n");

  for (const line of lines) {
    if (isHeadingLine(line)) {
      boundaries.push({ start: cursor, heading: line.trim().slice(0, 120) });
    }
    cursor += line.length + 1;
  }

  const rawChunks: Array<{ start: number; end: number; heading: string | null }> = [];

  if (boundaries.length === 0) {
    rawChunks.push({ start: 0, end: text.length, heading: null });
  } else {
    if (boundaries[0].start > 40) {
      rawChunks.push({
        start: 0,
        end: boundaries[0].start,
        heading: "Preamble",
      });
    }
    for (let i = 0; i < boundaries.length; i++) {
      const start = boundaries[i].start;
      const end = i + 1 < boundaries.length ? boundaries[i + 1].start : text.length;
      if (text.slice(start, end).trim().length > 0) {
        rawChunks.push({ start, end, heading: boundaries[i].heading });
      }
    }
  }

  // Sub-split oversized chunks with overlap so every section stays focused for retrieval
  const finalSections: SplitSection[] = [];
  let ordinal = 1;

  for (const chunk of rawChunks) {
    const length = chunk.end - chunk.start;
    if (length <= maxChars) {
      const sectionText = text.slice(chunk.start, chunk.end).trim();
      if (!sectionText) continue;
      const trimLeading = text.slice(chunk.start, chunk.end).indexOf(sectionText);
      const sStart = chunk.start + Math.max(0, trimLeading);
      const sEnd = sStart + sectionText.length;

      finalSections.push({
        id: `sec_${documentId}_${ordinal}`,
        ordinal,
        heading: chunk.heading,
        page: null,
        startChar: sStart,
        endChar: sEnd,
        text: sectionText,
      });
      ordinal++;
      continue;
    }

    let pos = chunk.start;
    let part = 1;
    while (pos < chunk.end) {
      let end = Math.min(pos + maxChars, chunk.end);
      if (end < chunk.end) {
        // Try to break at a paragraph or sentence boundary
        const slice = text.slice(pos, end);
        const paraBreak = slice.lastIndexOf("\n\n");
        const sentBreak = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf(".\n"));
        if (paraBreak > maxChars * 0.5) {
          end = pos + paraBreak;
        } else if (sentBreak > maxChars * 0.5) {
          end = pos + sentBreak + 1;
        }
      }

      const rawSlice = text.slice(pos, end);
      const sectionText = rawSlice.trim();
      if (sectionText) {
        const lead = rawSlice.indexOf(sectionText);
        const sStart = pos + Math.max(0, lead);
        const sEnd = sStart + sectionText.length;
        finalSections.push({
          id: `sec_${documentId}_${ordinal}`,
          ordinal,
          heading: chunk.heading ? `${chunk.heading} (Part ${part})` : `Section ${ordinal}`,
          page: null,
          startChar: sStart,
          endChar: sEnd,
          text: sectionText,
        });
        ordinal++;
        part++;
      }

      if (end >= chunk.end) break;
      pos = Math.max(pos + 1, end - overlapChars);
    }
  }

  return finalSections;
}
