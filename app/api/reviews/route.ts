import { eq } from "drizzle-orm";
import { ulid } from "ulid";
import { ensureDbReady } from "@/lib/db/client";
import { documents, reviews, rules, ruleSets } from "@/lib/db/schema";
import { apiError, CreateReviewBodySchema } from "@/lib/validate/schemas";
import { config } from "@/lib/config";

export async function POST(request: Request) {
  try {
    const db = await ensureDbReady();
    const json = await request.json().catch(() => null);
    const parsed = CreateReviewBodySchema.safeParse(json);
    if (!parsed.success) {
      return apiError(
        "invalid_request",
        parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        400
      );
    }

    const { documentId, ruleSetId, deleteAfterReview } = parsed.data;

    const [[doc], [ruleSet], setRules] = await Promise.all([
      db
        .select({ id: documents.id })
        .from(documents)
        .where(eq(documents.id, documentId)),
      db.select().from(ruleSets).where(eq(ruleSets.id, ruleSetId)),
      db
        .select({ id: rules.id })
        .from(rules)
        .where(eq(rules.ruleSetId, ruleSetId)),
    ]);

    if (!doc) {
      return apiError("not_found", "Document not found.", 404);
    }
    if (!ruleSet) {
      return apiError("not_found", "Rule set not found.", 404);
    }

    const reviewId = ulid();
    await db.insert(reviews).values({
      id: reviewId,
      documentId,
      ruleSetId,
      status: "queued",
      progress: 0,
      totalRules: setRules.length,
      model: process.env.GEMINI_MODEL || config.geminiModel,
      deleteAfterReview: deleteAfterReview ? 1 : 0,
      createdAt: Date.now(),
    });

    return Response.json(
      {
        reviewId,
        status: "queued",
        totalRules: setRules.length,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(
      "review_create_error",
      err instanceof Error ? err.message : "Failed to create review",
      500
    );
  }
}
