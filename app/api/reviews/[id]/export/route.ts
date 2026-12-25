import { loadFullReview } from "@/lib/review/orchestrator";
import { renderMarkdownReport } from "@/lib/review/report";
import { apiError } from "@/lib/validate/schemas";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const format = url.searchParams.get("format") ?? "json";

    const data = await loadFullReview(id);
    if (!data) {
      return apiError("not_found", "Review not found.", 404);
    }

    const baseName = data.document.filename
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_");

    if (format === "md") {
      const md = renderMarkdownReport(data);
      return new Response(md, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="clausecheck-${baseName}.md"`,
        },
      });
    }

    const { sections: _omit, ...reportPayload } = data;
    return new Response(JSON.stringify(reportPayload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="clausecheck-${baseName}.json"`,
      },
    });
  } catch (err) {
    return apiError(
      "export_error",
      err instanceof Error ? err.message : "Failed to export report",
      500
    );
  }
}
