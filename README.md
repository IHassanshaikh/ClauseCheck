# ClauseCheck

**Verifiable Compliance Document Reviewer** — Upload a contract, invoice, or policy, pick a built-in or custom compliance checklist, and review findings where **every claim is gated by a deterministic citation verifier**.

Quotes that cannot be matched verbatim against the source section (after Unicode/whitespace/quote canonicalization) are automatically flagged **Unverified** with the exact rejection reason — never presented as verified claims.

---

## Screenshots

### Home & Document Upload
![ClauseCheck Home](docs/screenshots/01-home.png)

### Two-Pane Review with Click-to-Highlight Citations
![ClauseCheck Review](docs/screenshots/02-review.png)

### Custom Compliance Rules Builder
![ClauseCheck Custom Rules](docs/screenshots/03-custom-rules.png)

### Document History & Cascade Deletion
![ClauseCheck Documents](docs/screenshots/04-documents.png)

---

## Features
- **Multi-format upload:** PDF, DOCX, or TXT (max 10 MB, validated by magic bytes)
- **Built-in checklists:**
  - **GDPR Data Processing Checklist** (10 rules)
  - **Vendor Contract Checklist** (8 rules)
- **Custom Rules Builder (`/rules`):** Users can create, inspect, and delete their own compliance checklists with custom severity levels and search keywords
- **Deterministic Citation Verifier (`lib/review/verifier.ts`):** Checks `section_id` membership and verbatim substring match with exact character offsets for UI highlighting
- **Partitioned Document Retrieval:** Stable section IDs (`sec_{docId}_{ordinal}`) and 384-dim local embeddings scoped strictly per document
- **Structured AI Output:** Google Gemini (`@google/genai`) with JSON schema enforcement, Zod validation, model fallback, and automatic retry
- **Prompt-Injection Defense:** Document content is wrapped in `<untrusted_document_content>` delimiters and treated strictly as data
- **Exports & Cleanup:** One-click **Markdown** and **JSON** report export plus cascading document deletion
- **Vercel-Ready Architecture:** Stateless single-rule step orchestrator (`POST /api/reviews/[id]/step`) and LibSQL/Turso database support

---

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router) + TypeScript |
| Styling | Tailwind CSS v4 (light theme, Inter + Source Serif 4) |
| Database | SQLite / LibSQL via Drizzle ORM & `@libsql/client` (Turso-ready) |
| LLM | Google Gemini (`@google/genai`, structured JSON schema) |
| Validation | Zod |
| Parsing | `unpdf` (PDF), `mammoth` (DOCX), native UTF-8 (TXT) |
| Testing | Vitest |

---

## Architecture

```text
Browser (Next.js App Router, Light Theme)
  │  upload / create review / run rule steps / highlight citations
  ▼
Next.js Route Handlers
  ├─► Ingestion: magic bytes → parse → split sections → 384-dim embed → DB
  ├─► Custom Rules: /api/rule-sets (create / list / delete custom checklists)
  └─► Review Step Orchestrator:
        1. Retrieve top-5 sections for rule (scoped to documentId)
        2. Check rule with Gemini (structured JSON schema + Zod)
        3. Deterministic verifier (verbatim match + exact char offsets)
        4. Persist finding (verified / unverified) & llm_calls log
  ▼
SQLite (local ./data/clausecheck.db) or Turso (Vercel production)
```

---

## Quick Start (Local)

```bash
git clone https://github.com/IHassanshaikh/ClauseCheck.git
cd ClauseCheck
npm install
cp .env.example .env.local
# Add your GEMINI_API_KEY to .env.local
npm test
npm run dev
```

Open `http://localhost:3000`. The database and built-in rule sets are initialized and seeded automatically on first request.

Try uploading the included synthetic samples in `tests/eval/demo-docs/` (including a complete vendor agreement, missing-clause invoice, partial GDPR addendum, risky terms invoice, and a prompt-injection test).

---

## Deploy on Vercel

1. Create a free [Turso](https://turso.tech/) database and copy `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
2. Import this GitHub repository into Vercel.
3. Configure environment variables in Vercel Project Settings:
   - `GEMINI_API_KEY` (required)
   - `GEMINI_MODEL` (optional, default `gemini-2.5-flash`)
   - `TURSO_DATABASE_URL` (required for persistent storage on Vercel)
   - `TURSO_AUTH_TOKEN` (required for Turso)
4. Deploy!

---

## Documentation
Full engineering specs are available in `docs/`:
- [PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Data Model](docs/DATA_MODEL.md) · [API](docs/API.md)
- [Agents & Prompts](docs/AGENTS.md) · [UI Spec](docs/UI_SPEC.md) · [Test Plan](docs/TEST_PLAN.md) · [Deploy Guide](docs/DEPLOY.md)

## Disclaimer
This tool assists first-pass compliance review and does not provide legal advice. Always verify findings with qualified legal counsel.
