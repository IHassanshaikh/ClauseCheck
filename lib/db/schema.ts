import { sqliteTable, text, integer, real, index } from "drizzle-orm/sqlite-core";

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull().default(0),
  contentHash: text("content_hash").notNull(),
  fullText: text("full_text").notNull(),
  pageCount: integer("page_count"),
  createdAt: integer("created_at").notNull(),
});

export const sections = sqliteTable(
  "sections",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    heading: text("heading"),
    page: integer("page"),
    startChar: integer("start_char").notNull(),
    endChar: integer("end_char").notNull(),
    text: text("text").notNull(),
  },
  (t) => [index("idx_sections_doc_ord").on(t.documentId, t.ordinal)]
);

export const sectionVectors = sqliteTable(
  "section_vectors",
  {
    sectionId: text("section_id")
      .primaryKey()
      .references(() => sections.id, { onDelete: "cascade" }),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    embeddingJson: text("embedding_json").notNull(),
  },
  (t) => [index("idx_section_vectors_doc").on(t.documentId)]
);

export const ruleSets = sqliteTable("rule_sets", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  description: text("description"),
});

export const rules = sqliteTable(
  "rules",
  {
    id: text("id").primaryKey(),
    ruleSetId: text("rule_set_id")
      .notNull()
      .references(() => ruleSets.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull().default(0),
    title: text("title").notNull(),
    description: text("description").notNull(),
    retrievalQuery: text("retrieval_query").notNull(),
    severity: text("severity").notNull(),
  },
  (t) => [index("idx_rules_set").on(t.ruleSetId, t.ordinal)]
);

export const reviews = sqliteTable("reviews", {
  id: text("id").primaryKey(),
  documentId: text("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  ruleSetId: text("rule_set_id")
    .notNull()
    .references(() => ruleSets.id),
  status: text("status").notNull(),
  progress: integer("progress").notNull().default(0),
  totalRules: integer("total_rules").notNull().default(0),
  model: text("model"),
  errorMessage: text("error_message"),
  deleteAfterReview: integer("delete_after_review").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  completedAt: integer("completed_at"),
});

export const findings = sqliteTable(
  "findings",
  {
    id: text("id").primaryKey(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    ruleId: text("rule_id")
      .notNull()
      .references(() => rules.id),
    status: text("status").notNull(),
    verified: integer("verified").notNull().default(0),
    confidence: real("confidence"),
    rationale: text("rationale"),
    unverifiedReason: text("unverified_reason"),
    searchedSectionIdsJson: text("searched_section_ids_json"),
  },
  (t) => [index("idx_findings_review").on(t.reviewId)]
);

export const citations = sqliteTable(
  "citations",
  {
    id: text("id").primaryKey(),
    findingId: text("finding_id")
      .notNull()
      .references(() => findings.id, { onDelete: "cascade" }),
    sectionId: text("section_id")
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    quote: text("quote").notNull(),
    matchStart: integer("match_start"),
    matchEnd: integer("match_end"),
    accepted: integer("accepted").notNull().default(0),
    rejectReason: text("reject_reason"),
  },
  (t) => [index("idx_citations_finding").on(t.findingId)]
);

export const llmCalls = sqliteTable(
  "llm_calls",
  {
    id: text("id").primaryKey(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").notNull(),
    attempt: integer("attempt").notNull(),
    model: text("model").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    httpStatus: integer("http_status"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    outcome: text("outcome").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("idx_llm_calls_review").on(t.reviewId)]
);
