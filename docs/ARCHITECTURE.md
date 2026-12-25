# docs/ARCHITECTURE.md

**Project:** ClauseCheck
**Status:** Draft v1.0 for approval
**Last updated:** December 25, 2026
**Related docs:** PRD.md, AGENTS.md, DATA_MODEL.md, API.md, DEPLOY.md

---

## 1. Purpose

This document describes how ClauseCheck is built: its components, how a document moves through the system, where the LLM sits relative to the deterministic checks, and the reasons behind the major technical choices. Judges read this document to understand the system, and developers use it to decide where new code belongs. If code and this document disagree, fix the document first.

---

## 2. Design Principles

1. **The model proposes; deterministic code disposes.** No LLM output reaches the user as verified without passing code that a human can read and test.
2. **One file, no server dependencies.** All state lives in one SQLite file. A judge can run the project with `npm install` and `npm run dev`.
3. **Stable identifiers everywhere.** Section IDs, character offsets, and rule IDs don't change between runs on the same input, so every citation can be checked and reproduced.
4. **Fail visibly.** A failed check becomes an `unverified` finding with a reason. It is never dropped silently.
5. **Swap-friendly boundaries.** The LLM is behind one module (`checker.ts`). Changing the model or provider touches one file and one environment variable.

---

## 3. System Context

```
          ┌──────────────────────────────┐
          │   User (browser, light UI)   │
          └──────────────┬───────────────┘
                         │ HTTPS
                         ▼
┌────────────────────────────────────────────────────────────┐
│                 Next.js 15 app (Render/Railway)            │
│                                                            │
│  App Router pages        Route Handlers (/api/*)           │
│  (React, Tailwind,  ───► validate (Zod) ──► services       │
│   shadcn/ui)                                               │
│                                                            │
│  Services                                                  │
│   ├─ ingest:   parse → canonicalize → split → embed        │
│   ├─ review:   orchestrator → retrieve → check → verify    │
│   │                                  │                     │
│   │                                  └──► Gemini API       │
│   │                                       (external, HTTPS)│
│   └─ report:   group → export (MD, JSON)                   │
│                                                            │
│  Local embedding model (transformers.js, in-process)       │
│                                                            │
│  SQLite file  data/clausecheck.db                          │
│   (tables + sqlite-vec vec_sections)                       │
└────────────────────────────────────────────────────────────┘
```

**External dependencies:** One only, the Gemini API, used for the rule checker. Everything else runs in the app process. The app needs outbound HTTPS to Google's API and nothing else at runtime, which simplifies deployment and privacy review.

**Persistent storage:** The SQLite file sits on a mounted disk at `/app/data`. Without this, a redeploy erases all documents and findings.

---

## 4. Components

| Component | Location | Responsibility | Depends on |
|---|---|---|---|
| UI pages | `app/` | Upload, review screen, document history | API routes only |
| API routes | `app/api/` | HTTP boundary, input validation, error envelope | services |
| Ingestion service | `lib/ingest/` | Parse, canonicalize, split, embed | parsers, embedding model, DB |
| Rule library | `rules/`, `lib/rules/` | Load and seed rule sets | DB |
| Retrieval | `lib/review/retrieve.ts` | ANN search for candidate sections | DB, embedding model |
| Orchestrator | `lib/review/orchestrator.ts` | Runs rules in sequence, tracks progress | retrieval, checker, verifier, DB |
| Checker | `lib/review/checker.ts` | Builds prompt, calls Gemini, validates output | Gemini SDK, Zod |
| Verifier | `lib/review/verifier.ts` | Accepts or rejects citations. No LLM calls. | DB (read-only sections) |
| Report builder | `lib/review/report.ts` | Groups findings, renders MD and JSON | DB |
| Data layer | `lib/db/` | Connection, schema, migrations, sqlite-vec loading | better-sqlite3, Drizzle |

Dependency direction: UI → API → services → data layer. Services never import from `app/`. Only `checker.ts` imports the Gemini SDK, and only `embed.ts` imports transformers.js.

---

## 5. Ingestion Pipeline

Ingestion runs synchronously inside `POST /api/documents`. Typical time for a 30-page document is a few seconds, dominated by embedding.

### 5.1 Steps

```
upload bytes
  → validate (size, magic bytes, MIME)
  → parse to raw text (per-page where available)
  → canonicalize (Section 6)
  → split into sections (Section 5.2)
  → embed each section (local model)
  → transaction: insert documents, sections, vec_sections
  → return documentId and sectionCount
```

### 5.2 Splitting

Splitting is deterministic. The same file always produces the same sections in the same order.

1. **Structural pass.** Start a new section at each line that matches a heading or clause pattern: `Article \d+`, `Section \d+`, `\d+(\.\d+)*\.?\s+[A-Z]`, or an all-caps line under 80 characters.
2. **Size pass.** If a structural section exceeds 600 estimated tokens, split it at the nearest sentence boundary before the limit, with an overlap of one sentence to keep context for clauses that span the split.
3. **Minimum size.** A section under 40 characters is merged into the previous section, so headers alone don't become sections.
4. **Page assignment.** A section takes the page number where its first character sits, if the parser reports page boundaries.
5. **IDs.** `sec_{documentId}_{ordinal:04d}`. Ordinals follow document order.

**Overlap and offsets:** Overlapping text appears in two sections. Each section's `start_char` and `end_char` still point at its own span in `full_text`, so the offset invariant (DATA_MODEL.md 4.2) holds.

**Stability test:** Ingesting the same file twice must produce identical section IDs, offsets, and text. This is a unit test.

### 5.3 Parsers

| Format | Library | Notes |
|---|---|---|
| PDF | `unpdf` | Returns text per page. Scanned PDFs yield little or no text; the app detects this and reports "no extractable text" instead of reviewing empty content. |
| DOCX | `mammoth` | Converts to plain text. Tables are flattened row by row. Headers and footers are not included. |
| TXT | Node `fs` with UTF-8 decode | Rejects files that fail UTF-8 decoding. |

**Scanned-document limit:** OCR is out of scope (PRD 1.5). Files with fewer than 200 extractable characters per page are rejected with `no_extractable_text`.

---

## 6. Canonicalization and Normalization

Canonicalization runs once, on the raw parsed text, before splitting. The output is stored as `documents.full_text`. Every later step, including citation matching, works on this canonical text. This is the key design choice that makes offsets simple: the quote is canonicalized with the same function, and matching is a plain substring search on canonical text.

### 6.1 Rules, applied in order

| Step | Rule | Reason |
|---|---|---|
| 1 | Unicode NFKC normalization | Joins compatibility forms (for example full-width digits) |
| 2 | Remove soft hyphens (U+00AD) and zero-width characters (U+200B, U+200C, U+200D, U+FEFF) | Invisible characters break matches |
| 3 | Replace curly quotes and apostrophes with ASCII equivalents (`“”` → `"`, `‘’` → `'`) | Models often return straight quotes |
| 4 | Replace en dash, em dash, and minus sign with `-` | Same reason as step 3 |
| 5 | Join words split by a hard line break with a hyphen at line end (`contract-\nual` → `contractual`) | PDF text often breaks words at line ends |
| 6 | Replace any run of spaces, tabs, or non-breaking spaces with a single space | Layout whitespace varies by parser |
| 7 | Replace any line break run with a single `\n`, keeping paragraph breaks as two `\n` | Preserves paragraph structure for splitting |
| 8 | Trim leading and trailing whitespace | |

**Applied identically to quotes:** The verifier runs the same function on the model's quote. Steps 1 to 4 and 6 are the ones that matter for quotes. Step 5 is applied to the quote too, so a quote copied from a line-broken source still matches.

**What normalization does not do:** It does not change case, remove punctuation, fix spelling, or alter numbers. If a quote differs from the source in any of those ways, it is rejected. This is intentional. A quote that changes a number is a misquote, and a judge should see it rejected.

### 6.2 Known limitation

Parsers sometimes reorder text in multi-column PDFs. A quote that reads correctly to a human may not appear as a contiguous string in the extracted text. These citations are rejected and shown as unverified, which is the safe failure. The README names multi-column layouts as a limitation, and the eval set includes one single-column document per type.

---

## 7. Retrieval (ANN)

### 7.1 Decision: sqlite-vec with a partition key

The retrieval question is how to restrict KNN search to one document's sections. The choice is:

- **Option A:** Run global KNN over all sections, then filter to the document in SQL. Simple, but wasteful as the database grows, and it needs an oversized `k` to guarantee enough hits from one document.
- **Option B (chosen):** Declare `document_id` as a partition key on `vec_sections`. sqlite-vec then searches only that partition, so the query returns the true top-k for the document.

**Change required in DATA_MODEL.md 4.3:** add a partition column to the virtual table:

```sql
CREATE VIRTUAL TABLE vec_sections USING vec0(
  section_id TEXT PRIMARY KEY,
  document_id TEXT PARTITION KEY,
  embedding FLOAT[384]
);
```

The retrieval query then filters on `document_id = ?` and `embedding MATCH ?` with `k = 5`. The integration test confirms that results never include sections from another document, even when the other document has closer matches.

### 7.2 Why exact search is acceptable

sqlite-vec performs exact (brute-force) KNN. At the expected size, a 30-page document yields 100 to 300 sections, so exact search over one partition takes milliseconds. Exact search also makes retrieval deterministic, which helps the eval and the README claims. Upgrade path for large corpora: HNSW through `hnswlib-node`, documented in the README's "Future work" section, not built in this version.

### 7.3 Retrieval contract

Defined in AGENTS.md Section 7. The architecture-level points:

- Retrieval is local. The rule's `retrieval_query` is embedded with the same model used for sections, so distances are comparable.
- Retrieval never sends document text to Gemini. Only the top-5 sections for a rule are sent, and only during the check step.
- Candidate sets are stored with each finding's `searched_section_ids` for missing-verdict verification.

---

## 8. Review Orchestration

### 8.1 State machine

Each review moves through these states:

```
queued ──► running ──► done
                  └──► failed
```

Within `running`, each rule passes through:

```
retrieve ──► check ──► verify ──► (retry check ──► verify)? ──► persist
```

`persist` writes the finding, its citations, and one `llm_calls` row per attempt, and increments `reviews.progress`. Each rule's persist is its own transaction, so a crash mid-review leaves completed rules intact and the rest recoverable.

### 8.2 Execution model

- `POST /api/reviews` creates the review row (`queued`), starts a detached async task, and returns immediately with `reviewId`.
- The task runs in the server process. Next.js route handlers don't hold long jobs reliably, so the task is not tied to the HTTP request's lifetime.
- Rules run sequentially, with `REVIEW_CALL_DELAY_MS` (4 seconds by default) between Gemini calls. This keeps a 10-rule review within free-tier per-minute limits.
- The UI polls `GET /api/reviews/[id]` every 2 seconds. Progress comes from the database, so a page reload resumes the display.

### 8.3 Recovery

On startup, any review left in `running` is marked `failed` with reason `interrupted` (DATA_MODEL.md 5.3). The user can start a new review on the same document, which is cheap because ingestion is not repeated.

### 8.4 Why a plain state machine and not a framework

LangGraph was considered and rejected for this version. The flow is linear with one retry loop per rule. A plain TypeScript state machine has fewer dependencies, is easier to test with mocked Gemini calls, and is easier to explain in the walkthrough video. The state transitions above are the same ones a framework would encode.

---

## 9. Trust Model

This is the central architectural claim, so it is stated precisely.

### 9.1 Trust boundaries

| Input or component | Trust level | Handling |
|---|---|---|
| Uploaded document content | Untrusted | Treated as data. Never placed in instructions. Delimited in prompts. |
| Gemini output | Untrusted | Schema-validated (Zod), then citation-verified. Never shown as verified without both. |
| Rule files | Trusted | Authored by the project, reviewed in pull requests. |
| Deterministic verifier | Trusted (testable) | Unit tests cover every rejection path. |
| Database contents | Trusted only for the owning instance | No cross-user access (single-tenant demo). |

### 9.2 The verification guarantee

For every finding shown as verified, the following holds, and an integration test checks it after every eval run:

1. Each accepted citation's `section_id` exists in the document.
2. Each accepted citation's quote, after canonicalization, appears at `[match_start, match_end)` in the section's canonical text.
3. A `missing` verdict is verified only when the model listed every candidate section it searched.

**What the guarantee does not cover:** It proves that a quote exists in the document. It does not prove that the model's interpretation of the quote is correct. A clause can exist verbatim and still be misread. The UI therefore shows the rule's requirement text next to every citation, so the human reviewer can judge the interpretation. The report and the README both state this limit.

### 9.3 Prompt injection

The architecture contains the injection risk in three places:

1. Document text never enters the system instruction.
2. Injected instructions can only change the model's output, and the output must still pass schema and quote checks.
3. The checker has no tools. A compromised response cannot read files, call APIs, or write to the database. It can only return JSON, which the verifier either accepts or rejects.

Full details are in AGENTS.md Section 9.

---

## 10. API Boundary

- All routes are under `/api`, return JSON, and use the error envelope from API.md.
- Every request body and query parameter is validated with Zod before it reaches a service.
- The upload route enforces the 10 MB limit in both the framework body parser and in code, and checks magic bytes before parsing.
- No authentication in this version (PRD 1.5). Because the app holds user documents, the README states that the deployed instance is a demo and should not be used for confidential material.
- CORS is not enabled. The UI and API share an origin.

---

## 11. Frontend Architecture

- **Rendering:** Server components for pages that load data (review screen initial state). Client components for the upload form, the polling progress bar, and the two-pane highlighting.
- **Data fetching:** Route handlers called from client components. No separate state library; React state and the polling hook are enough.
- **Highlighting:** Each citation carries `section_id`, `match_start`, and `match_end`. The document pane renders sections in order and wraps the matched span in a `<mark>` element with the `highlight` color token. Clicking a finding scrolls the document pane to the first accepted citation and sets the active highlight.
- **Theme:** Light only. Colors come from the tokens in PRD 7.2, defined once in the Tailwind config.
- **Accessibility:** Status is always conveyed by icon and text, not color alone. A live region announces progress and completion.

---

## 12. Deployment Architecture

| Item | Choice |
|---|---|
| Host | Render or Railway, one web service |
| Runtime | Node 20 LTS |
| Persistent disk | Mounted at `/app/data`, holds `clausecheck.db` |
| Secrets | `GEMINI_API_KEY` as a host environment variable |
| Build | `npm ci && npm run build && npm run db:migrate && npm run db:seed` |
| Start | `npm start` |
| Embedding model | Downloaded at first start into a cache under `/app/data/models`, so it survives redeploys without being committed to git |

**Why not Vercel:** Vercel functions have ephemeral filesystems, so the SQLite file would reset between requests. This is the main reason for the host choice, and it is recorded here so the decision is not revisited without cause.

**Single instance:** SQLite with WAL supports one writer process. The deployment runs one instance. Horizontal scaling would need a move to Postgres, which is listed as future work.

---

## 13. Observability

- **Logs:** Structured JSON to stdout: request ID, route, status, duration. Review events: review ID, rule ID, attempt, outcome. No document text or prompts (AGENTS.md 10).
- **Metrics in the database:** `llm_calls` and `citations` give per-review counts of calls, rejections, and retries. The report shows these counts.
- **Health check:** `GET /api/health` returns database connectivity and the sqlite-vec version. Render's health check uses this route.

---

## 14. Security Summary

| Threat | Mitigation | Where specified |
|---|---|---|
| Malicious upload (zip bomb, fake extension) | Size limit, magic-byte check, parser timeouts | 5.1, API.md |
| Prompt injection via document | Delimiters, untrusted labeling, verifier gate, no tools | 9.3, AGENTS.md 9 |
| Fabricated citations | Deterministic verifier | 9.2, AGENTS.md 5 |
| API key exposure | Environment variable only, `.env` git-ignored | DEPLOY.md |
| Data retention | Delete endpoint, delete-after-review option | DATA_MODEL.md 5.1 |
| Cross-document leakage in retrieval | Partition key filter | 7.1 |
| Log leakage of contract text | Prompts not logged by default | AGENTS.md 10 |

---

## 15. Architecture Decision Records

| ID | Decision | Alternatives considered | Reason |
|---|---|---|---|
| ADR-01 | Next.js 15 single app | Separate Express API and React SPA | One deployable, one language, simpler for a hackathon |
| ADR-02 | SQLite file with WAL | Postgres with pgvector | Zero setup for judges; one-file data story; single-writer is enough |
| ADR-03 | sqlite-vec exact KNN with partition | HNSW via hnswlib, pgvector | Deterministic, in-database, adequate at document scale |
| ADR-04 | Local embeddings (transformers.js) | Gemini embeddings API | No embedding quota consumed; works offline; retrieval stays local |
| ADR-05 | Plain state machine | LangGraph | Fewer dependencies, easier to test, linear flow |
| ADR-06 | Canonicalize once, match on canonical text | Match on raw text with offset mapping | Simpler offsets; fewer bugs in the highest-risk code |
| ADR-07 | Gemini Flash via JSON response schema | Claude tool use (original plan) | Free key for the team; schema validation still enforced in Zod |
| ADR-08 | Deploy on Render or Railway | Vercel | Persistent disk needed for SQLite |

---

## 16. Known Limitations

- Scanned PDFs are not supported (no OCR).
- Multi-column PDFs may produce quotes that don't match the extracted text. These are rejected, not guessed.
- Interpretation of a verbatim clause is the model's judgment and is not verified.
- Single instance only. No user accounts.
- Free-tier Gemini quotas limit how many documents can be reviewed per day.
- Rule sets are two built-in checklists, not legal standards. The tool is a review aid, not legal advice.

---

## 17. Acceptance Criteria

- [ ] DATA_MODEL.md 4.3 updated with the `document_id` partition key before implementation
- [ ] Canonicalization unit tests cover each rule in Section 6.1
- [ ] Ingestion stability test passes (same input, same IDs and offsets)
- [ ] Retrieval test confirms no cross-document results
- [ ] Trust-guarantee integration test (Section 9.2) passes for the eval set
- [ ] Startup recovery of stuck reviews tested
- [ ] Health check route returns database and sqlite-vec status
- [ ] Diagram in Section 3 matches the deployed components

---

**Next:** Write `docs/API.md`, with request and response examples for every route in PRD Section 5, using the partition-key retrieval and the error envelope defined here.