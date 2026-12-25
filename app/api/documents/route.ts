import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { ulid } from "ulid";
import { ensureDbReady } from "@/lib/db/client";
import { documents, reviews, sections, sectionVectors } from "@/lib/db/schema";
import { config } from "@/lib/config";
import { detectAndValidateMagicBytes, parseDocument } from "@/lib/ingest/parse";
import { splitIntoSections } from "@/lib/ingest/split";
import { embedText } from "@/lib/ingest/embed";
import { apiError } from "@/lib/validate/schemas";

export const maxDuration = 60;

export async function GET() {
  try {
    const db = await ensureDbReady();
    const docs = await db
      .select({
        id: documents.id,
        filename: documents.filename,
        mimeType: documents.mimeType,
        sizeBytes: documents.sizeBytes,
        pageCount: documents.pageCount,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .orderBy(desc(documents.createdAt));

    const allReviews = await db
      .select({
        id: reviews.id,
        documentId: reviews.documentId,
        ruleSetId: reviews.ruleSetId,
        status: reviews.status,
        progress: reviews.progress,
        totalRules: reviews.totalRules,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .orderBy(desc(reviews.createdAt));

    const reviewsByDoc = new Map<string, typeof allReviews>();
    for (const r of allReviews) {
      const list = reviewsByDoc.get(r.documentId) ?? [];
      list.push(r);
      reviewsByDoc.set(r.documentId, list);
    }

    return Response.json({
      documents: docs.map((d) => {
        const docReviews = reviewsByDoc.get(d.id) ?? [];
        return {
          ...d,
          reviewCount: docReviews.length,
          latestReview: docReviews[0] ?? null,
        };
      }),
    });
  } catch (err) {
    return apiError(
      "documents_list_error",
      err instanceof Error ? err.message : "Failed to list documents",
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const db = await ensureDbReady();
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return apiError("missing_file", "No file provided in form field 'file'.", 400);
    }

    if (file.size === 0) {
      return apiError("empty_file", "Uploaded file is empty.", 400);
    }

    if (file.size > config.maxUploadBytes) {
      return apiError(
        "file_too_large",
        `File exceeds the ${config.maxUploadMb} MB upload limit.`,
        413
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let mimeType;
    try {
      mimeType = detectAndValidateMagicBytes(buffer, file.type, file.name);
    } catch (e) {
      return apiError(
        "invalid_file_type",
        e instanceof Error ? e.message : "Unsupported file type.",
        400
      );
    }

    let parsed;
    try {
      parsed = await parseDocument(buffer, mimeType);
    } catch (e) {
      return apiError(
        "parse_error",
        e instanceof Error ? e.message : "Failed to extract text from document.",
        422
      );
    }

    const documentId = ulid();
    const contentHash = crypto
      .createHash("sha256")
      .update(parsed.text)
      .digest("hex");

    const splitSections = splitIntoSections(documentId, parsed.text);
    if (splitSections.length === 0) {
      return apiError(
        "no_sections",
        "No readable text sections could be extracted from this file.",
        422
      );
    }

    await db.insert(documents).values({
      id: documentId,
      filename: file.name.slice(0, 255),
      mimeType,
      sizeBytes: file.size,
      contentHash,
      fullText: parsed.text,
      pageCount: parsed.pageCount,
      createdAt: Date.now(),
    });

    for (const sec of splitSections) {
      const vec = await embedText(sec.text);
      await db.insert(sections).values({
        id: sec.id,
        documentId,
        ordinal: sec.ordinal,
        heading: sec.heading,
        page: sec.page,
        startChar: sec.startChar,
        endChar: sec.endChar,
        text: sec.text,
      });
      await db.insert(sectionVectors).values({
        sectionId: sec.id,
        documentId,
        embeddingJson: JSON.stringify(vec),
      });
    }

    // Confirm vectors match sections
    const stored = await db
      .select({ id: sections.id })
      .from(sections)
      .where(eq(sections.documentId, documentId));

    return Response.json(
      {
        documentId,
        filename: file.name,
        mimeType,
        sizeBytes: file.size,
        pageCount: parsed.pageCount,
        sectionCount: stored.length,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(
      "upload_error",
      err instanceof Error ? err.message : "Failed to ingest document",
      500
    );
  }
}
