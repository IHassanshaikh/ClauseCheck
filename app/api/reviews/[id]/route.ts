import { loadFullReview } from "@/lib/review/orchestrator";
import { apiError } from "@/lib/validate/schemas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const data = await loadFullReview(id);
    if (!data) {
      return apiError("not_found", "Review not found.", 404);
    }
    return Response.json(data);
  } catch (err) {
    return apiError(
      "review_get_error",
      err instanceof Error ? err.message : "Failed to load review",
      500
    );
  }
}
