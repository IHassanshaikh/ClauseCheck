# docs/DATA_MODEL.md

**Project:** ClauseCheck
**Status:** Draft v1.0 for approval
**Last updated:** December 25, 2026
**Related docs:** AGENTS.md, ARCHITECTURE.md, API.md

---

## 1. Purpose

This document defines the SQLite schema for ClauseCheck: tables, columns, constraints, indexes, the vector table, and the migration policy. `lib/db/schema.ts` (Drizzle) must match this file exactly. If the two disagree, update this file first, then the code.

**Database file:** `data/clausecheck.db` (path set by `DATABASE_PATH`)
**Engine:** SQLite 3.45 or later, via `better-sqlite3`
**Extensions:** `sqlite-vec` for the `vec_sections` virtual table
**Migrations:** Drizzle Kit, committed under `lib/db/migrations/`

---

## 2. Connection Settings

Applied on every connection in `lib/db/client.ts`:

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
```

- `foreign_keys` is off by default in SQLite. Without this pragma, the `ON DELETE CASCADE` rules below do nothing.
- WAL allows the review worker to write findings while the UI polls review status.
- `busy_timeout` makes concurrent writes wait rather than fail immediately.

---

## 3. Entity Relationship Overview

```
rule_sets 1 ──< rules
documents 1 ──< sections 1 ──1 vec_sections (same id)
documents 1 ──< reviews >── 1 rule_sets
reviews 1 ──< findings >── 1 rules
findings 1 ──< citations >── 1 sections
reviews 1 ──< llm_calls
```

Deleting a document cascades to its sections, reviews, findings, citations, and LLM call logs. Its vectors are removed by the application layer (see Section 7), since virtual tables don't support foreign keys.

---

## 4. Tables

### 4.1 `documents`

Stores one uploaded file and its extracted text.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. ULID, 26 characters. |
| `filename` | TEXT | No | | Original filename, sanitized for display. Max 255 chars. |
| `mime_type` | TEXT | No | | One of `application/pdf`, the DOCX MIME type, `text/plain`. |
| `size_bytes` | INTEGER | No | | Original file size. Must be ≤ 10,485,760. |
| `content_hash` | TEXT | No | | SHA-256 of `full_text`, hex. Used to detect duplicate uploads. |
| `full_text` | TEXT | No | | Normalized extracted text (see ARCHITECTURE.md, ingestion). |
| `page_count` | INTEGER | Yes | | Null for plain text. |
| `delete_after_review` | INTEGER | No | 0 | 0 or 1. If 1, the document is deleted when its review completes or fails. |
| `created_at` | INTEGER | No | | Unix epoch milliseconds. |

**Constraints**
- `CHECK (size_bytes > 0 AND size_bytes <= 10485760)`
- `CHECK (delete_after_review IN (0, 1))`

**Indexes**
- `idx_documents_created` on `(created_at)`, for the document history page

**Notes**
- `full_text` is stored in full so that verifier offsets can be recomputed and the UI can render the document pane without re-parsing.
- Duplicate uploads are allowed. `content_hash` is informational and does not block insert.

---

### 4.2 `sections`

One row per section produced by the splitter. Section IDs are stable across re-ingestion of the same file.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. Format `sec_{documentId}_{ordinal}`, ordinal zero-padded to 4 digits. |
| `document_id` | TEXT | No | | FK to `documents.id`, `ON DELETE CASCADE`. |
| `ordinal` | INTEGER | No | | 0-based position in document order. |
| `heading` | TEXT | Yes | | Detected heading or clause number, such as `Article 5` or `2.1`. Null if none. |
| `page` | INTEGER | Yes | | 1-based page number, null for plain text. |
| `start_char` | INTEGER | No | | Inclusive start offset into `documents.full_text`. |
| `end_char` | INTEGER | No | | Exclusive end offset into `documents.full_text`. |
| `text` | TEXT | No | | Section text, exactly `full_text.slice(start_char, end_char)`. |
| `token_estimate` | INTEGER | No | | Approximate token count, used for splitting decisions and reporting. |

**Constraints**
- `UNIQUE (document_id, ordinal)`
- `CHECK (start_char >= 0 AND end_char > start_char)`
- `CHECK (ordinal >= 0)`

**Indexes**
- `idx_sections_document_ordinal` on `(document_id, ordinal)`. Covered by the unique constraint, listed here for clarity.

**Invariant**
- `text` equals `documents.full_text` between `start_char` and `end_char`. An integration test checks this for every section after ingestion. This invariant is what makes citation offsets meaningful.

---

### 4.3 `vec_sections` (virtual table)

sqlite-vec KNN index over section embeddings.

```sql
CREATE VIRTUAL TABLE vec_sections USING vec0(
  section_id TEXT PRIMARY KEY,
  document_id TEXT PARTITION KEY,
  embedding FLOAT[384]
);
```

| Column | Type | Notes |
|---|---|---|
| `section_id` | TEXT | Equals `sections.id`. Application layer keeps the two in sync. |
| `document_id` | TEXT | Partition key. Equals `sections.document_id`. Restricts KNN to one document. |
| `embedding` | FLOAT[384] | Output of `Xenova/all-MiniLM-L6-v2`, L2-normalized. |

**Sync rules**
- Insert: the ingestion transaction writes `sections` rows and `vec_sections` rows together. If either fails, both roll back.
- Delete: removing a document deletes its `vec_sections` rows by `document_id` first, then the `documents` row, in one transaction.

---

### 4.4 `rule_sets`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. Example: `gdpr-v1`. |
| `name` | TEXT | No | | Display name. Max 120 chars. |
| `version` | TEXT | No | | Semantic version string from the rule file. |
| `source_hash` | TEXT | No | | SHA-256 of the rule file contents at seed time. |
| `seeded_at` | INTEGER | No | | Unix epoch milliseconds. |

**Constraints**
- `UNIQUE (name, version)`

**Seeding rule:** On startup, if the rule file's hash differs from `source_hash`, the rule set and its rules are replaced in one transaction. Reviews keep a reference to the rule set `id`, so a replaced rule set must not delete rows that existing findings depend on. See Section 5.2.

---

### 4.5 `rules`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key within the rule set. Example: `GDPR-04`. |
| `rule_set_id` | TEXT | No | | FK to `rule_sets.id`, `ON DELETE RESTRICT`. |
| `title` | TEXT | No | | Max 100 chars. |
| `description` | TEXT | No | | Max 400 chars. The requirement text sent to the model. |
| `retrieval_query` | TEXT | No | | Used for ANN search only. |
| `severity` | TEXT | No | | One of `critical`, `high`, `medium`, `low`. |
| `sort_order` | INTEGER | No | | Display and execution order within the set. |

**Constraints**
- `CHECK (severity IN ('critical', 'high', 'medium', 'low'))`
- `UNIQUE (rule_set_id, sort_order)`

**Primary key note:** Because the primary key is `id` alone, rule IDs must be unique across all rule sets. The rule file format (AGENTS.md Section 6.2) enforces the `GDPR-` and `VEND-` prefixes, so collisions can't happen in the launch set. A future rule set must use a new prefix.

---

### 4.6 `reviews`

One review is one run of one rule set against one document.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. ULID. |
| `document_id` | TEXT | No | | FK to `documents.id`, `ON DELETE CASCADE`. |
| `rule_set_id` | TEXT | No | | FK to `rule_sets.id`, `ON DELETE RESTRICT`. |
| `status` | TEXT | No | `'queued'` | `queued`, `running`, `done`, `failed`. |
| `progress` | INTEGER | No | 0 | Rules completed, 0 to rule count. |
| `total_rules` | INTEGER | No | | Rule count snapshot at review start. |
| `failure_reason` | TEXT | Yes | | Set when `status = 'failed'`. Example: `quota_exceeded`, `internal_error`. |
| `created_at` | INTEGER | No | | Unix epoch milliseconds. |
| `started_at` | INTEGER | Yes | | |
| `completed_at` | INTEGER | Yes | | |

**Constraints**
- `CHECK (status IN ('queued', 'running', 'done', 'failed'))`
- `CHECK (progress >= 0 AND progress <= total_rules)`
- `CHECK (failure_reason IS NULL OR status = 'failed')`

**Indexes**
- `idx_reviews_document` on `(document_id)`
- `idx_reviews_status` on `(status)`, for recovering stuck reviews at startup

**Stuck-review recovery:** On server startup, any review still `running` is set to `failed` with reason `interrupted`. The document is not deleted.

---

### 4.7 `findings`

One finding is one rule's verdict within one review.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. ULID. |
| `review_id` | TEXT | No | | FK to `reviews.id`, `ON DELETE CASCADE`. |
| `rule_id` | TEXT | No | | FK to `rules.id`, `ON DELETE RESTRICT`. |
| `status` | TEXT | Yes | | `pass`, `flag`, `missing`. Null when the finding is unverified and the model verdict is unusable. |
| `verified` | INTEGER | No | 0 | 0 or 1. Set by the verifier only. |
| `confidence` | REAL | Yes | | 0 to 1, from the model. |
| `rationale` | TEXT | Yes | | Max 300 chars. |
| `searched_section_ids` | TEXT | Yes | | JSON array of section IDs, for `missing` findings. |
| `unverified_reason` | TEXT | Yes | | Set when `verified = 0`. See the reason list below. |
| `created_at` | INTEGER | No | | Unix epoch milliseconds. |

**Constraints**
- `UNIQUE (review_id, rule_id)`: one finding per rule per review
- `CHECK (verified IN (0, 1))`
- `CHECK (status IS NULL OR status IN ('pass', 'flag', 'missing'))`
- `CHECK (verified = 0 OR unverified_reason IS NULL)`
- `CHECK (verified = 1 OR unverified_reason IS NOT NULL)`
- `CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))`

**Indexes**
- `idx_findings_review` on `(review_id)`

**`unverified_reason` values**

| Value | Meaning |
|---|---|
| `no_sections` | Document has no sections to check |
| `llm_unavailable` | Gemini failed after retry |
| `quota_exceeded` | Free-tier quota reached |
| `schema_invalid` | Response failed Zod validation after retry |
| `citations_rejected` | All citations rejected after retry |
| `missing_not_confirmed` | `missing` verdict did not list every searched section |

---

### 4.8 `citations`

One citation is one quote proposed by the model for one finding, with the verifier's decision.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. ULID. |
| `finding_id` | TEXT | No | | FK to `findings.id`, `ON DELETE CASCADE`. |
| `section_id` | TEXT | No | | FK to `sections.id`, `ON DELETE CASCADE`. |
| `quote` | TEXT | No | | Quote exactly as the model returned it. |
| `match_start` | INTEGER | Yes | | Offset into `sections.text`, set when accepted. |
| `match_end` | INTEGER | Yes | | Exclusive end offset into `sections.text`, set when accepted. |
| `accepted` | INTEGER | No | | 0 or 1. |
| `rejection_reason` | TEXT | Yes | | `unknown_section` or `quote_not_found`. Set when `accepted = 0`. |
| `attempt` | INTEGER | No | 1 | 1 or 2. Which checker attempt produced this citation. |

**Constraints**
- `CHECK (accepted IN (0, 1))`
- `CHECK (attempt IN (1, 2))`
- `CHECK ((accepted = 1 AND match_start IS NOT NULL AND match_end IS NOT NULL AND match_end > match_start AND rejection_reason IS NULL) OR (accepted = 0 AND rejection_reason IS NOT NULL))`

**Indexes**
- `idx_citations_finding` on `(finding_id)`

**Offset invariant:** For accepted citations, `sections.text` between `match_start` and `match_end` equals the normalized match, and the original text at those offsets matches the quote after normalization. The UI uses these offsets to highlight the span. Integration tests check the invariant for every accepted citation.

**Why `attempt` is stored:** Rejected first-attempt citations are kept for the audit trail. The report can show "2 citations rejected on first attempt, both corrected on retry" without guessing.

---

### 4.9 `llm_calls`

Operational log of each Gemini call. Prompts and responses are not stored (AGENTS.md Section 10).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | TEXT | No | | Primary key. ULID. |
| `review_id` | TEXT | No | | FK to `reviews.id`, `ON DELETE CASCADE`. |
| `rule_id` | TEXT | No | | Rule being checked. Not a foreign key, so the log survives a rule set change. |
| `attempt` | INTEGER | No | | 1 or 2. |
| `model` | TEXT | No | | Model string used, such as `gemini-3.6-flash`. |
| `latency_ms` | INTEGER | Yes | | Wall-clock time of the request. |
| `http_status` | INTEGER | Yes | | Null if the request never completed. |
| `outcome` | TEXT | No | | `ok`, `schema_error`, `verifier_rejected`, `llm_error`. |
| `created_at` | INTEGER | No | | Unix epoch milliseconds. |

**Constraints**
- `CHECK (attempt IN (1, 2))`
- `CHECK (outcome IN ('ok', 'schema_error', 'verifier_rejected', 'llm_error'))`

**Indexes**
- `idx_llm_calls_review` on `(review_id)`

---

## 5. Lifecycle and Integrity Rules

### 5.1 Document deletion

Triggered by `DELETE /api/documents/[id]` or by `delete_after_review` when a review ends.

1. Begin transaction.
2. Delete rows from `vec_sections` where `section_id` belongs to the document's sections.
3. Delete the `documents` row. Cascades remove `sections`, `reviews`, `findings`, `citations`, and `llm_calls`.
4. Commit.

If the delete is requested while a review is `running`, the API returns `409 Conflict` with code `review_in_progress`. The UI must wait for the review to finish or fail first.

### 5.2 Rule set replacement

When a rule file changes:

- If no reviews reference the old `rule_sets.id`, the rules are replaced in place.
- If reviews reference it, the new rule file must use a new `id` (for example `gdpr-v2`). The old rule set and its rules are kept so historical findings still resolve.

This is enforced by `ON DELETE RESTRICT` on `reviews.rule_set_id` and `rules.rule_set_id`.

### 5.3 Stuck review recovery

On startup, `UPDATE reviews SET status = 'failed', failure_reason = 'interrupted', completed_at = now WHERE status = 'running'`.

### 5.4 Verified finding integrity

The following must hold for every finding with `verified = 1`:

- `status` is not null
- At least one citation with `accepted = 1`, or `status = 'missing'` with `searched_section_ids` covering all candidates for the rule

Violations are a bug. A daily-style integrity check runs in tests after every eval.

---

## 6. Migration Policy

- Every schema change is a Drizzle migration in `lib/db/migrations/`, numbered and committed.
- `vec_sections` is created by a custom migration step, because Drizzle does not model virtual tables. The step runs after the sqlite-vec extension is loaded.
- Migrations run in the build command (`npm run db:migrate`) and on server startup. Startup migration is idempotent.
- Destructive migrations (dropping a column or table) require a note in this file's changelog and a backup copy of the database made first.
- Schema changes that alter an existing column's meaning require updating AGENTS.md or API.md in the same change.

---

## 7. Seed Data

- `rule_sets` and `rules` are seeded from `rules/gdpr.json` and `rules/vendor.json` on startup, using the hash rule in Section 4.4.
- No demo documents are seeded. Demo files live in `tests/eval/` and are uploaded through the normal API.

---

## 8. Backup and Operations

- **Backup:** Copy `data/clausecheck.db` with the server stopped, or use `sqlite3 .backup` while running. WAL mode means the `-wal` and `-shm` files must be copied with the main file or the backup must use `.backup`.
- **Size expectation:** A 30-page document produces roughly 100 to 300 sections. Embeddings add about 1.5 KB per section. A database holding 50 reviewed documents should stay under 100 MB.
- **Deployment:** The database lives on the persistent disk mounted at `/app/data` (DEPLOY.md). Confirm it survives a redeploy before submission.

---

## 9. Acceptance Criteria

- [ ] Schema in `lib/db/schema.ts` matches Sections 4.1 to 4.9 column for column
- [ ] All CHECK constraints are present and tested with one invalid insert each
- [ ] `ON DELETE CASCADE` verified: deleting a document removes all dependent rows, including `vec_sections`
- [ ] Section text invariant (Section 4.2) passes for every section of the three eval documents
- [ ] Offset invariant (Section 4.8) passes for every accepted citation in the eval run
- [ ] Stuck-review recovery tested by killing the process during a review
- [ ] Migration applies cleanly to an empty database and to a database with data

---

**Next:** Write `docs/ARCHITECTURE.md`, which covers the system diagram, ingestion pipeline, normalization rules, the ANN filtering decision, and the trust model.