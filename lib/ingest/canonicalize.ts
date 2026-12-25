/**
 * Canonicalization rules (ARCHITECTURE.md Section 6.1).
 * Applied identically to both source section text and model quotes during verification,
 * while also returning a map from normalized index back to original character offsets.
 */

export interface NormalizedResult {
  normalized: string;
  /** originalIndex[i] is the index in the original string corresponding to normalized[i] */
  indexMap: number[];
}

const CHAR_MAP: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u201B": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u201F": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2212": "-",
  "\u00A0": " ",
  "\u200B": "",
  "\u200C": "",
  "\u200D": "",
  "\uFEFF": "",
};

function mapChar(ch: string): string {
  if (ch in CHAR_MAP) return CHAR_MAP[ch];
  return ch.normalize("NFKC");
}

export function normalizeWithMap(input: string): NormalizedResult {
  let normalized = "";
  const indexMap: number[] = [];
  let pendingSpace = false;
  let pendingSpaceOrigIdx = 0;

  for (let i = 0; i < input.length; i++) {
    const raw = input[i];
    const mapped = mapChar(raw);
    if (!mapped) continue;

    for (let j = 0; j < mapped.length; j++) {
      const c = mapped[j];
      if (/\s/.test(c)) {
        if (normalized.length > 0 && !pendingSpace) {
          pendingSpace = true;
          pendingSpaceOrigIdx = i;
        }
      } else {
        if (pendingSpace) {
          normalized += " ";
          indexMap.push(pendingSpaceOrigIdx);
          pendingSpace = false;
        }
        normalized += c;
        indexMap.push(i);
      }
    }
  }

  return { normalized, indexMap };
}

export function normalizeText(input: string): string {
  return normalizeWithMap(input).normalized;
}

/**
 * Finds quote inside source using canonicalized comparison.
 * Returns [startOffset, endOffset] in the ORIGINAL source string, or null if not found.
 */
export function findQuoteOffsets(
  source: string,
  quote: string
): { start: number; end: number } | null {
  const normQuote = normalizeText(quote).trim();
  if (!normQuote) return null;

  const { normalized: normSource, indexMap } = normalizeWithMap(source);

  let idx = normSource.indexOf(normQuote);
  if (idx === -1) {
    // Fallback: case-insensitive match for minor casing differences in headers
    idx = normSource.toLowerCase().indexOf(normQuote.toLowerCase());
    if (idx === -1) return null;
  }

  const startOrig = indexMap[idx];
  const lastNormCharIdx = idx + normQuote.length - 1;
  const endOrig = (indexMap[lastNormCharIdx] ?? startOrig) + 1;

  return {
    start: Math.max(0, startOrig),
    end: Math.min(source.length, Math.max(startOrig + 1, endOrig)),
  };
}
