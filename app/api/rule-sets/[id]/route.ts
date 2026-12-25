import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/lib/db/client";
import { reviews, ruleSets } from "@/lib/db/schema";
import { apiError } from "@/lib/validate/schemas";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id.startsWith("custom-")) {
      return apiError(
        "forbidden",
        "Built-in rule sets cannot be deleted.",
        403
      );
    }

    const db = await ensureDbReady();
    const [existing] = await db
      .select({ id: ruleSets.id })
      .from(ruleSets)
      .where(eq(ruleSets.id, id));
    if (!existing) {
      return apiError("not_found", "Rule set not found.", 404);
    }

    const linkedReviews = await db
      .select({ id: reviews.id })
      .from(reviews)
      .where(eq(reviews.ruleSetId, id));

    if (linkedReviews.length > 0) {
      return apiError(
        "rule_set_in_use",
        `This checklist is used by ${linkedReviews.length} existing review(s). Delete those documents first to remove it.`,
        409
      );
    }

    await db.delete(ruleSets).where(eq(ruleSets.id, id));
    return Response.json({ deleted: true, id });
  } catch (err) {
    return apiError(
      "rule_set_delete_error",
      err instanceof Error ? err.message : "Failed to delete rule set",
      500
    );
  }
}
