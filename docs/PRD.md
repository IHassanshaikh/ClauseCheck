# docs/PRD.md

**Project:** ClauseCheck
**Status:** Approved plan, documentation v1.0
**Last updated:** December 25, 2026

## 1. Problem

Legal and compliance teams spend hours checking contracts and policies against checklists such as GDPR requirements or vendor-contract terms. General LLM tools produce fluent summaries that cannot be verified, and a wrong claim about a clause can be costly.

## 2. Goal

A user uploads a document, selects a rule set, and receives a findings report in which every finding quotes the exact passage it relies on. A finding is shown as verified only when its quotes pass a deterministic check against the source text.

## 3. Users

- Small legal or operations teams reviewing vendor contracts
- Privacy or compliance staff doing a first-pass GDPR review
- Hackathon judges who need to test the tool quickly without an account

## 4. Scope

### 4.1 In scope (MVP)

- Upload PDF, DOCX, or TXT, up to 10 MB
- Two built-in rule sets: GDPR Data Processing Checklist (10 rules) and Vendor Contract Checklist (8 rules)
- Section-level semantic retrieval using a local vector index
- Per-rule verdicts: `pass`, `flag`, `missing`
- Deterministic citation verification
- Two-pane review interface with click-to-highlight citations
- Export as Markdown or JSON
- Light theme only

### 4.2 Out of scope

- User accounts and login
- Multi-jurisdiction legal advice or certification
- OCR for scanned PDFs
- A custom rule editor (rules are JSON files seeded into the database)
- Collaboration, comments, or e-signature
- Dark theme

## 5. Functional Requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-1 | Upload a document and extract its text | Must |
| FR-2 | Split text into stable, numbered sections | Must |
| FR-3 | Embed sections and store them in a local vector index | Must |
| FR-4 | Select a rule set and start a review | Must |
| FR-5 | For each rule, retrieve the top 5 candidate sections | Must |
| FR-6 | Gemini returns a structured verdict with cited section IDs and quotes | Must |
| FR-7 | Verifier accepts or rejects each citation deterministically | Must |
| FR-8 | Show review progress while it runs | Should |
| FR-9 | Show verified and unverified findings separately, with reasons | Must |
| FR-10 | Export the report as Markdown and JSON | Should |
| FR-11 | Delete a document and all related data | Should |
| FR-12 | Optional "delete after review" for each upload | Should |

## 6. Non-Functional Requirements

- **Traceability:** Every verified finding maps to a section ID, character offsets, and a verbatim quote.
- **Reliability:** A failed model call is retried once. A failed verification marks the finding unverified and never drops it.
- **Security:** Document text is treated as data, not instructions. Files are validated by magic bytes, not extension alone.
- **Performance:** A 30-page document reviewed against 10 rules completes in under 3 minutes on the free tier, excluding quota waits.
- **Privacy:** Documents are stored only in the local SQLite file until deleted or until "delete after review" runs. The upload page warns that free-tier Gemini use may allow Google to use prompts to improve its products.
- **Accessibility:** WCAG AA contrast, keyboard operation, status conveyed by icon and text.

## 7. Success Metrics

| Metric | Target |
|---|---|
| Verified findings with a valid citation | 100% (hard gate) |
| Expected status match on the eval set | At least 80% |
| Retrieval recall on the test set (expected clause in top 5) | At least 90% |
| Live deployment works in a private browser window with no login | Yes |
| Planted fabricated citation is rejected and shown as unverified | Yes |

## 8. Constraints

- Hackathon deadline: December 31, 2026, 8:15pm GMT+5.
- Free-tier Gemini quotas limit reviews per day.
- Team size: one to four people, all listed on Devpost.
- Original build: core code is written during the submission window. Libraries and models are credited.

## 9. Responsible Use

ClauseCheck assists review. It does not provide legal advice and does not certify compliance. This statement appears on the home page, in every report, and in the README. The demo uses public templates or synthetic documents only.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Model returns fabricated quotes | Deterministic verifier as a hard gate |
| Free-tier quota exhausted during demo | Pre-run the demo review; cache results; clear quota message |
| PDF text breaks quotes at line ends | Canonicalization (ARCHITECTURE.md 6) |
| Persistent disk not configured, data resets | Deployment checklist (DEPLOY.md) |
| Judges read the tool as legal advice | Disclaimer in UI, report, and README |
| Time runs short | Cut order: export, then document history, then second rule set |

## 11. Document Map

Architecture: `ARCHITECTURE.md`. Schema: `DATA_MODEL.md`. Model and prompts: `AGENTS.md`. HTTP contract: `API.md`. Screens: `UI_SPEC.md`. Testing: `TEST_PLAN.md`. Hosting: `DEPLOY.md`.
