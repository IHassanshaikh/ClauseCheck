export const config = {
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
  geminiFallbackModels: [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
    "gemini-3.6-flash",
  ],
  databaseUrl:
    process.env.TURSO_DATABASE_URL ??
    process.env.DATABASE_URL ??
    `file:${process.env.DATABASE_PATH ?? "./data/clausecheck.db"}`,
  databaseAuthToken: process.env.TURSO_AUTH_TOKEN,
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? "10"),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB ?? "10") * 1024 * 1024,
  reviewCallDelayMs: Number(process.env.REVIEW_CALL_DELAY_MS ?? "500"),
  topK: 5,
  maxSectionChars: 2400,
  sectionOverlapChars: 200,
  embeddingDims: 384,
  disclaimer:
    "This tool assists first-pass compliance review and does not provide legal advice.",
};

export const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
] as const;

export type AcceptedMimeType = (typeof ACCEPTED_MIME_TYPES)[number];
