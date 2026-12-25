import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/lib/db/client";
import { sections, sectionVectors } from "@/lib/db/schema";
import { cosineSimilarity, embedText } from "@/lib/ingest/embed";
import { config } from "@/lib/config";

export interface RetrievedSection {
  id: string;
  ordinal: number;
  heading: string | null;
  text: string;
  startChar: number;
  endChar: number;
  score: number;
}

/**
 * Partitioned KNN search strictly scoped to a single documentId.
 */
export async function retrieveTopSections(
  documentId: string,
  query: string,
  topK = config.topK
): Promise<RetrievedSection[]> {
  const db = await ensureDbReady();
  const queryVec = await embedText(query);

  const [docSections, docVectors] = await Promise.all([
    db.select().from(sections).where(eq(sections.documentId, documentId)),
    db
      .select()
      .from(sectionVectors)
      .where(eq(sectionVectors.documentId, documentId)),
  ]);

  const vecMap = new Map<string, number[]>();
  for (const row of docVectors) {
    try {
      vecMap.set(row.sectionId, JSON.parse(row.embeddingJson) as number[]);
    } catch {
      // skip malformed vectors
    }
  }

  const scored: RetrievedSection[] = docSections.map((sec) => {
    const vec = vecMap.get(sec.id);
    const score = vec ? cosineSimilarity(queryVec, vec) : 0;
    return {
      id: sec.id,
      ordinal: sec.ordinal,
      heading: sec.heading,
      text: sec.text,
      startChar: sec.startChar,
      endChar: sec.endChar,
      score,
    };
  });

  scored.sort((a, b) => b.score - a.score || a.ordinal - b.ordinal);
  return scored.slice(0, topK);
}
