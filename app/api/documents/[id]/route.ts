import { asc, eq } from "drizzle-orm";
import { ensureDbReady } from "@/lib/db/client";
import { documents, sections, sectionVectors } from "@/lib/db/schema";
import { apiError } from "@/lib/validate/schemas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await ensureDbReady();
    const [doc] = await db.select().from(documents).where(eq(documents.id, id));
    if (!doc) {
      return apiError("not_found", "Document not found.", 404);
    }

    const docSections = await db
      .select()
      .from(sections)
      .where(eq(sections.documentId, id))
      .orderBy(asc(sections.ordinal));

    return Response.json({
      id: doc.id,
      filename: doc.filename,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      pageCount: doc.pageCount,
      createdAt: doc.createdAt,
      sections: docSections,
    });
  } catch (err) {
    return apiError(
      "document_get_error",
      err instanceof Error ? err.message : "Failed to fetch document",
      500
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await ensureDbReady();
    const [doc] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.id, id));
    if (!doc) {
      return apiError("not_found", "Document not found.", 404);
    }

    await db.delete(sectionVectors).where(eq(sectionVectors.documentId, id));
    await db.delete(documents).where(eq(documents.id, id));

    return Response.json({ deleted: true, id });
  } catch (err) {
    return apiError(
      "document_delete_error",
      err instanceof Error ? err.message : "Failed to delete document",
      500
    );
  }
}
