import { config } from "@/lib/config";

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "will", "shall", "may", "can", "not", "but", "have", "has", "had", "been",
  "being", "which", "who", "whom", "their", "there", "these", "those", "into",
  "upon", "under", "about", "such", "other", "than", "then", "also", "only",
  "any", "all", "each", "both", "its", "our", "your", "his", "her",
]);

function fnv1a(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s\-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

/**
 * Deterministic 384-dimensional L2-normalized local embedding using
 * hashed unigrams, bigrams, and character 4-grams (signed feature hashing).
 * Runs in milliseconds with zero network dependency or native binary requirement.
 */
export async function embedText(text: string): Promise<number[]> {
  const dims = config.embeddingDims;
  const vec = new Float32Array(dims);
  const tokens = tokenize(text);

  if (tokens.length === 0) {
    return Array.from(vec);
  }

  const addFeature = (feature: string, weight: number) => {
    const h = fnv1a(feature);
    const idx = h % dims;
    const sign = (fnv1a(feature, 0x811c9dc5 ^ 0x9e3779b9) & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    addFeature(`w:${tok}`, 2.0);
    // Light stem prefix for matching retain/retention, delete/deletion, indemnify/indemnification
    if (tok.length >= 5) {
      addFeature(`s:${tok.slice(0, 5)}`, 1.4);
    }
    if (i + 1 < tokens.length) {
      addFeature(`b:${tok}_${tokens[i + 1]}`, 1.2);
    }
    if (tok.length >= 4) {
      for (let j = 0; j <= Math.min(tok.length - 4, 6); j++) {
        addFeature(`c:${tok.slice(j, j + 4)}`, 0.25);
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < dims; i++) {
      vec[i] /= norm;
    }
  }

  return Array.from(vec);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
  }
  return dot;
}
