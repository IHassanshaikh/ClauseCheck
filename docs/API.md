# docs/API.md

**Project:** ClauseCheck
**Status:** Draft v1.0
**Last updated:** December 25, 2026
**Related docs:** ARCHITECTURE.md (API boundary), DATA_MODEL.md, AGENTS.md

## 1. Conventions

- Base path: `/api`. All responses are `application/json` except export downloads.
- Times are Unix epoch milliseconds.
- IDs are ULIDs, 26 characters, except rule set and rule IDs, which are readable strings (`gdpr-v1`, `GDPR-04`).
- Every request body and query parameter is validated with Zod before it reaches a service.
- No authentication. The app is a single-tenant demo (PRD 4.2).

### 1.1 Error envelope

All errors use one shape:

```json
{
  "error": {
    "code": "string_code",
    "message": "Human-readable explanation",
    "details": {}
  }
}
```

`details` is optional and never contains document text or prompts.

### 1.2 Error codes

| HTTP | Code | When |
|---|---|---|
| 400 | `invalid_request` | Body or query fails Zod validation |
| 400 | `invalid_file_type` | Magic bytes or MIME type not accepted |
| 400 | `no_extractable_text` | Under 200 characters per page after parsing |
| 400 | `file_parse_failed` | Parser error or timeout |
| 404 | `not_found` | Document, review, or rule set does not exist |
| 409 | `review_in_progress` | Delete requested while a review is running |
| 413 | `file_too_large` | Over 10 MB |
| 422 | `rule_set_mismatch` | Rule set ID does not exist |
| 429 | `quota_exceeded` | Gemini free-tier quota reached (also used on reviews) |
| 500 | `internal_error` | Unexpected failure; logged with request ID |
| 503 | `embedding_model_unavailable` | Local embedding model not yet downloaded |

## 2. Routes

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/documents` | Upload, parse, split, embed |
| GET | `/api/documents` | List documents for the history page |
| GET | `/api/documents/{id}` | Document metadata and sections |
| DELETE | `/api/documents/{id}` | Delete document and dependent data |
| GET | `/api/rule-sets` | List rule sets and their rules |
| POST | `/api/reviews` | Start a review |
| GET | `/api/reviews/{id}` | Status, progress, findings, citations |
| GET | `/api/reviews/{id}/export?format=md\|json` | Download report |
| GET | `/api/health` | Health check |

---

### 2.1 `POST /api/documents`

Multipart form upload.

**Form fields**

| Field | Type | Required | Notes |
|---|---|---|---|
| `file` | file | Yes | PDF, DOCX, or TXT, max 10 MB |
| `deleteAfterReview` | boolean string | No | Default `false` |

**Processing:** size check, magic-byte check (`%PDF`, `PK` for DOCX, valid UTF-8 for TXT), parse, canonicalize, split, embed, transactional insert.

**Response 201**

```json
{
  "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC",
  "filename": "vendor-agreement.pdf",
  "pageCount": 12,
  "sectionCount": 74,
  "createdAt": 1767225600000
}
```

**Example error 400**

```json
{
  "error": {
    "code": "invalid_file_type",
    "message": "File content is not a PDF, DOCX, or TXT file.",
    "details": { "acceptedTypes": ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"] }
  }
}
```

---

### 2.2 `GET /api/documents`

Lists documents for the history page, newest first.

**Query parameters:** `limit` (1 to 100, default 50), `cursor` (opaque string from a previous response).

**Response 200**

```json
{
  "items": [
    {
      "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC",
      "filename": "vendor-agreement.pdf",
      "sectionCount": 74,
      "reviewCount": 2,
      "createdAt": 1767225600000
    }
  ],
  "nextCursor": null
}
```

---

### 2.3 `GET /api/documents/{id}`

**Query parameters:** `includeText` (boolean, default `false`). When `true`, `text` is returned for each section.

**Response 200**

```json
{
  "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC",
  "filename": "vendor-agreement.pdf",
  "mimeType": "application/pdf",
  "pageCount": 12,
  "sectionCount": 74,
  "deleteAfterReview": false,
  "createdAt": 1767225600000,
  "sections": [
    {
      "sectionId": "sec_01JNX3K9T2Q7M4R8ZB6W5VYFHC_0000",
      "ordinal": 0,
      "heading": "1. Definitions",
      "page": 1,
      "startChar": 0,
      "endChar": 412,
      "text": "..."
    }
  ]
}
```

`text` is omitted when `includeText` is `false`. The document pane in the UI uses `includeText=true`.

---

### 2.4 `DELETE /api/documents/{id}`

Deletes the document and cascades to sections, reviews, findings, citations, LLM logs, and vectors (DATA_MODEL 5.1).

**Response 200**

```json
{ "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC", "deleted": true }
```

**Response 409** if any review for this document is `running`:

```json
{
  "error": {
    "code": "review_in_progress",
    "message": "Wait for the running review to finish before deleting this document."
  }
}
```

---

### 2.5 `GET /api/rule-sets`

**Response 200**

```json
{
  "ruleSets": [
    {
      "id": "gdpr-v1",
      "name": "GDPR Data Processing Checklist",
      "version": "1.0.0",
      "ruleCount": 10,
      "rules": [
        {
          "id": "GDPR-04",
          "title": "Retention period is defined",
          "description": "The agreement states how long personal data is kept, or the criteria used to decide how long it is kept.",
          "severity": "high"
        }
      ]
    },
    {
      "id": "vendor-v1",
      "name": "Vendor Contract Checklist",
      "version": "1.0.0",
      "ruleCount": 8,
      "rules": []
    }
  ]
}
```

`retrieval_query` is not returned. It is an internal detail.

---

### 2.6 `POST /api/reviews`

Creates a review and starts it in the background. Returns before the review finishes.

**Request body**

```json
{
  "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC",
  "ruleSetId": "gdpr-v1"
}
```

**Response 202**

```json
{
  "reviewId": "01JNX4A1B2C3D4E5F6G7H8J9K0",
  "status": "queued",
  "totalRules": 10
}
```

**Behavior**
- Returns `404` if the document or rule set does not exist.
- If another review for the same document and rule set is `queued` or `running`, returns that existing review with `200` instead of starting a second one.
- If a free-tier quota check fails before the review starts, returns `429 quota_exceeded`.

---

### 2.7 `GET /api/reviews/{id}`

The UI polls this route every 2 seconds while `status` is `queued` or `running`.

**Response 200 (running)**

```json
{
  "reviewId": "01JNX4A1B2C3D4E5F6G7H8J9K0",
  "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC",
  "ruleSetId": "gdpr-v1",
  "status": "running",
  "progress": 4,
  "totalRules": 10,
  "failureReason": null,
  "summary": null,
  "findings": []
}
```

**Response 200 (done)**

```json
{
  "reviewId": "01JNX4A1B2C3D4E5F6G7H8J9K0",
  "documentId": "01JNX3K9T2Q7M4R8ZB6W5VYFHC",
  "ruleSetId": "gdpr-v1",
  "status": "done",
  "progress": 10,
  "totalRules": 10,
  "failureReason": null,
  "summary": {
    "pass": 5,
    "flag": 2,
    "missing": 1,
    "unverified": 2,
    "citationsAccepted": 14,
    "citationsRejected": 3
  },
  "findings": [
    {
      "findingId": "01JNX4B7M8N9P0Q1R2S3T4U5V6",
      "ruleId": "GDPR-04",
      "ruleTitle": "Retention period is defined",
      "severity": "high",
      "status": "flag",
      "verified": true,
      "confidence": 0.82,
      "rationale": "The clause refers to retention but gives no duration or criteria.",
      "unverifiedReason": null,
      "searchedSectionIds": [],
      "citations": [
        {
          "citationId": "01JNX4C0D1E2F3G4H5J6K7L8M9",
          "sectionId": "sec_01JNX3K9T2Q7M4R8ZB6W5VYFHC_0012",
          "page": 4,
          "heading": "7.2 Data Retention",
          "quote": "Personal data will be retained for as long as necessary.",
          "matchStart": 118,
          "matchEnd": 174,
          "accepted": true,
          "rejectionReason": null,
          "attempt": 1
        }
      ]
    },
    {
      "findingId": "01JNX4D2E3F4G5H6J7K8L9M0N1",
      "ruleId": "VEND-02",
      "ruleTitle": "Liability cap",
      "severity": "critical",
      "status": null,
      "verified": false,
      "confidence": null,
      "rationale": null,
      "unverifiedReason": "citations_rejected",
      "searchedSectionIds": [],
      "citations": [
        {
          "citationId": "01JNX4E3F4G5H6J7K8L9M0N1P2",
          "sectionId": "sec_01JNX3K9T2Q7M4R8ZB6W5VYFHC_0031",
          "page": 9,
          "heading": "11. Liability",
          "quote": "Total liability shall not exceed fees paid in the prior year.",
          "matchStart": null,
          "matchEnd": null,
          "accepted": false,
          "rejectionReason": "quote_not_found",
          "attempt": 2
        }
      ]
    }
  ]
}
```

**Response 200 (failed)**

```json
{
  "reviewId": "01JNX4A1B2C3D4E5F6G7H8J9K0",
  "status": "failed",
  "progress": 6,
  "totalRules": 10,
  "failureReason": "quota_exceeded",
  "summary": null,
  "findings": []
}
```

**Field notes**
- `page` and `heading` come from the section, so the UI can label citations without a second request.
- `matchStart` and `matchEnd` are offsets into the section's text. They are `null` for rejected citations.
- `summary` is `null` until `status` is `done`.
- `citationsRejected` counts rejections across all attempts, so the report can show the guardrail working.
- Unverified findings still appear in `findings`, with `verified: false` and an `unverifiedReason`. They are never omitted.

**`unverifiedReason` values:** `no_sections`, `llm_unavailable`, `quota_exceeded`, `schema_invalid`, `citations_rejected`, `missing_not_confirmed` (defined in DATA_MODEL 4.7).

---

### 2.8 `GET /api/reviews/{id}/export?format=md|json`

Returns a downloadable report.

**Query parameters:** `format` (required, `md` or `json`).

**Response 200 (`format=json`)**

`Content-Type: application/json`, `Content-Disposition: attachment; filename="clausecheck-{reviewId}.json"`

The body has the same shape as `GET /api/reviews/{id}` plus:

```json
{
  "disclaimer": "This tool assists review and does not provide legal advice.",
  "generatedAt": 1767312000000,
  "document": { "filename": "vendor-agreement.pdf", "sha256": "..." },
  "ruleSet": { "id": "gdpr-v1", "version": "1.0.0" },
  "model": "gemini-3.6-flash"
}
```

**Response 200 (`format=md`)**

`Content-Type: text/markdown`. The Markdown report contains, in order: the disclaimer, document and rule set identifiers, the summary counts, verified findings grouped by severity (each with rule, status, confidence, rationale, and quoted citations with page numbers), and an "Unverified findings" section with reasons.

**Response 409** if the review is not `done`:

```json
{
  "error": {
    "code": "invalid_request",
    "message": "Reports can be exported only after the review is done.",
    "details": { "status": "running" }
  }
}
```

---

### 2.9 `GET /api/health`

Used by the hosting platform's health check.

**Response 200**

```json
{
  "status": "ok",
  "database": "ok",
  "sqliteVecVersion": "0.1.6",
  "embeddingModelLoaded": true,
  "geminiModel": "gemini-3.6-flash"
}
```

**Response 503** if the database cannot be opened or sqlite-vec fails to load. The body has the same shape with `status: "degraded"` and the failing component set to `"error"`.

---

## 3. Upload Validation Summary

| Check | Rule |
|---|---|
| Size | At most 10,485,760 bytes, enforced by the body parser and in code |
| Magic bytes | `%PDF` for PDF; `PK\x03\x04` for DOCX; valid UTF-8 for TXT |
| MIME | Must be one of the three accepted types. Mismatch with magic bytes is rejected. |
| Extraction | At least 200 characters per page on average |
| Parser time | 30-second timeout per file |

## 4. Versioning

The API is unversioned in this release. A breaking change before the deadline requires updating this file, the UI, and the test plan in the same change.
