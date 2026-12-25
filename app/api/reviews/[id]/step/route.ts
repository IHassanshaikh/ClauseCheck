import { runNextReviewStep } from "@/lib/review/orchestrator";
import { apiError } from "@/lib/validate/schemas";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await runNextReviewStep(id);
    return Response.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Step execution failed";
    if (msg === "Review not found") {
      return apiError("not_found", msg, 404);
    }
    return apiError("review_step_error", msg, 500);
  }
}
