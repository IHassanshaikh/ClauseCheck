import { ensureDbReady } from "@/lib/db/client";
import { config } from "@/lib/config";

export async function GET() {
  try {
    await ensureDbReady();
    return Response.json({
      ok: true,
      db: "connected",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY || config.geminiApiKey),
      geminiModel: process.env.GEMINI_MODEL || config.geminiModel,
      storageMode: config.databaseUrl.startsWith("file:") ? "local-sqlite" : "remote-libsql",
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: {
          code: "health_check_failed",
          message: err instanceof Error ? err.message : "Database unavailable",
        },
      },
      { status: 500 }
    );
  }
}
