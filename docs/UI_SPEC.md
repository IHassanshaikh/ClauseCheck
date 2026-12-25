# docs/UI_SPEC.md

**Project:** ClauseCheck
**Status:** Draft v1.0
**Last updated:** December 25, 2026
**Related docs:** PRD.md (visual principles), API.md, ARCHITECTURE.md (frontend)

## 1. Principles

1. **Document first.** The text the user is reviewing is the focus. Chrome stays quiet.
2. **Every color has a meaning, and never carries it alone.** Each status has an icon and a text label.
3. **Light theme only.**
4. **Keyboard usable.** Every action is reachable without a mouse.

## 2. Design Tokens

Defined once in `tailwind.config.ts` under `theme.extend.colors`, with CSS variables for shadcn compatibility.

| Token | Hex | Use |
|---|---|---|
| `bg-app` | `#F8FAFC` | Page background |
| `bg-surface` | `#FFFFFF` | Cards, document pane |
| `border-default` | `#E2E8F0` | Dividers, card borders |
| `text-primary` | `#0F172A` | Headings, body |
| `text-secondary` | `#475569` | Helper text, metadata |
| `accent` | `#4F46E5` | Primary buttons, focus ring, links |
| `accent-text` | `#FFFFFF` | Text on accent buttons |
| `pass-fg` / `pass-bg` | `#15803D` / `#DCFCE7` | Pass |
| `flag-fg` / `flag-bg` | `#B45309` / `#FEF3C7` | Flag |
| `missing-fg` / `missing-bg` | `#B91C1C` / `#FEE2E2` | Missing |
| `unverified-fg` / `unverified-bg` | `#475569` / `#E2E8F0` | Unverified |
| `highlight` | `#FDE68A` | Citation highlight in document pane |
| `error` | `#B91C1C` | Form errors |

**Contrast:** Every foreground and background pair meets WCAG AA for normal text (4.5:1). The highlight color is used only as a background behind `text-primary`, which meets the ratio.

**Icons (Lucide):** pass `CheckCircle2`, flag `AlertTriangle`, missing `XCircle`, unverified `HelpCircle`.

## 3. Typography

| Role | Font | Size | Weight | Line height |
|---|---|---|---|---|
| UI body | Inter | 16px | 400 | 1.5 |
| UI small | Inter | 14px | 400 | 1.5 |
| Headings | Inter | 20 / 24 / 32px | 600 | 1.25 |
| Document text | Source Serif 4 | 16px | 400 | 1.6 |

Fonts load from Google Fonts. The CSP in DEPLOY.md allows `fonts.googleapis.com` and `fonts.gstatic.com`. Fallback stacks: `Inter, system-ui, sans-serif` and `"Source Serif 4", Georgia, serif`.

## 4. Layout and Spacing

- Spacing scale: 4, 8, 12, 16, 24, 32, 48px.
- Max content width: 1200px, centered.
- Card radius: 12px. Button and input radius: 8px.
- Card shadow: `0 1px 2px rgba(15, 23, 42, 0.06)`.

## 5. Screen 1: Home (`/`)

### 5.1 Purpose
Upload a document, choose a rule set, start a review.

### 5.2 Wireframe

```
┌────────────────────────────────────────────────────────────┐
│  ClauseCheck                                 Documents     │
├────────────────────────────────────────────────────────────┤
│                                                            │
│   Check a document against a compliance checklist          │
│   Every finding quotes the exact passage it relies on.     │
│                                                            │
│   ┌──────────────────────────────────────────────────────┐ │
│   │   Drop a PDF, DOCX, or TXT file here                 │ │
│   │   or  [ Choose file ]          Max 10 MB             │ │
│   └──────────────────────────────────────────────────────┘ │
│   ☐ Delete document after review                           │
│                                                            │
│   Choose a checklist                                       │
│   ( ) GDPR Data Processing Checklist        10 rules       │
│   ( ) Vendor Contract Checklist              8 rules       │
│                                                            │
│   [ Start review ]   (disabled until file and checklist)   │
│                                                            │
│   ⚠ Privacy: free-tier AI processing may let Google use    │
│     submitted text to improve its products. Do not upload  │
│     confidential or personal data. Use sample documents.   │
│                                                            │
│   This tool assists review and does not provide legal      │
│   advice.                                                  │
└────────────────────────────────────────────────────────────┘
```

### 5.3 Components

| Component | Behavior |
|---|---|
| Dropzone | Click or drag. Keyboard: focusable, Enter opens the file picker. Shows filename and size after selection. |
| Delete checkbox | Maps to `deleteAfterReview`. Default unchecked. |
| Rule set radio cards | One card per rule set from `GET /api/rule-sets`. Shows name, rule count, and version. |
| Start review button | Disabled until both file and rule set are chosen. Shows spinner while uploading or starting. |
| Privacy notice | Always visible above the button, not behind a tooltip. |

### 5.4 States

| State | Display |
|---|---|
| Idle | Empty dropzone, no selection |
| File selected | Filename, size, remove link |
| Uploading | Progress bar on the dropzone; button shows "Uploading…" |
| Upload error | Inline error below the dropzone with the API error message |
| Ready | Button enabled |
| Starting review | Button shows "Starting…"; on success, navigate to `/reviews/{id}` |

### 5.5 Validation messages

| Condition | Message |
|---|---|
| Wrong type | "Upload a PDF, DOCX, or TXT file." |
| Too large | "This file is over 10 MB. Try a smaller file." |
| No text | "No readable text was found. Scanned PDFs aren't supported yet." |

## 6. Screen 2: Review (`/reviews/[id]`)

### 6.1 Purpose
Read the document and the findings side by side. Verify each citation in context.

### 6.2 Wireframe (desktop, two panes)

```
┌──────────────────────────────────────────────────────────────────────┐
│ ← Back   vendor-agreement.pdf  ·  GDPR Checklist  [Done]   [Export ▾]│
├──────────────────────────────────────────────────────────────────────┤
│ ✓ 5 pass   ⚠ 2 flag   ✕ 1 missing   ? 2 unverified   Guardrail: 3 rejected│
├───────────────────────────────────────┬──────────────────────────────┤
│ DOCUMENT (60%)                        │ FINDINGS (40%)               │
│                                       │                              │
│  §1 Definitions                       │ ⚠ FLAG · high · 82%          │
│  The following terms apply…           │ Retention period is defined  │
│                                       │ The clause gives no duration │
│  §7.2 Data Retention                  │ or criteria.                 │
│  ┌───────────────────────────────┐    │ "Personal data will be       │
│  │ [Personal data will be        │    │  retained for as long as     │
│  │  retained for as long as      │◄───┼─ necessary." (p.4)           │
│  │  necessary.] ← highlighted    │    │                              │
│  └───────────────────────────────┘    │ ✕ MISSING · critical         │
│  …                                    │ Sub-processors listed        │
│                                       │                              │
│                                       │ ? UNVERIFIED (2)  ▸ expand   │
└───────────────────────────────────────┴──────────────────────────────┘
```

### 6.3 Top bar

- Back link to `/` or `/documents`.
- Filename (truncated with full name on hover and in `title`).
- Rule set name.
- Status badge: `Queued`, `Running`, `Done`, `Failed`.
- Export menu: "Markdown" and "JSON" items. Disabled until `done`.

### 6.4 Summary strip

Counts from `summary`: pass, flag, missing, unverified. A separate pill shows "Guardrail: N citations rejected" when `citationsRejected > 0`. This makes the verifier visible to judges. The pill links to the unverified section.

While running, the strip shows `Checking rule {progress} of {totalRules}`.

### 6.5 Document pane (left)

- Renders sections in `ordinal` order from `GET /api/documents/{id}?includeText=true`.
- Each section shows its heading (if any) and page number in `text-secondary`.
- Body text uses Source Serif 4 at 16px, line height 1.6, maximum line length about 70 characters.
- The active citation's span is wrapped in `<mark>` with the `highlight` background, offsets taken from `matchStart` and `matchEnd`.
- Only one citation is active at a time. The active one gets a slightly stronger outline.
- The pane scrolls independently. The findings pane also scrolls independently.

### 6.6 Findings pane (right)

Findings are grouped by severity in this order: critical, high, medium, low. Within a group, verified findings come before unverified ones.

**Finding card**

```
┌──────────────────────────────────────────────┐
│ ⚠ FLAG   high   confidence 82%               │
│ GDPR-04 · Retention period is defined        │
│                                              │
│ The clause gives no duration or criteria.    │
│                                              │
│ Citations (1)                                │
│ ┌──────────────────────────────────────────┐ │
│ │ "Personal data will be retained for as   │ │
│ │  long as necessary."  § 7.2 · p. 4       │ │
│ │                          [Show in doc]   │ │
│ └──────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

- Status badge uses the status colors and icon.
- Confidence is shown as a percentage. Its label is "confidence", not "accuracy".
- Each citation shows its quote, section heading, and page. "Show in doc" scrolls the document pane and activates the highlight.
- Every verified card shows the rule's requirement text in a collapsed "What the rule requires" disclosure. This lets a reviewer judge whether the quote satisfies the requirement (ARCHITECTURE 9.2).

**Unverified card**

Same layout, with the unverified style, the reason as plain text (for example "No quote matched the source text after retry."), and any rejected citation shown with the reason beside it. Unverified cards are collapsed by default under an "Unverified (N)" heading.

### 6.7 Reason text for unverified findings

| Reason | Shown as |
|---|---|
| `citations_rejected` | "The model's quotes did not match the document text, even after one retry." |
| `schema_invalid` | "The model's response was malformed after one retry." |
| `llm_unavailable` | "The AI service failed after one retry." |
| `quota_exceeded` | "The free AI quota ran out before this rule was checked." |
| `missing_not_confirmed` | "The model reported missing content without listing the sections it searched." |
| `no_sections` | "The document has no sections to check." |

### 6.8 Progress and polling

- While `queued` or `running`, the page polls `GET /api/reviews/{id}` every 2 seconds.
- A progress bar fills by `progress / totalRules`.
- An `aria-live="polite"` region announces "Checked rule 4 of 10" at each change and "Review complete. 5 pass, 2 flag, 1 missing, 2 unverified." at the end.
- Polling stops at `done` or `failed`.
- A page reload resumes polling, since progress is stored in the database.

### 6.9 Failed review

The summary strip is replaced by an error panel:

> The review stopped: {reason text from 6.7 for the failure reason}. Findings already checked are shown below. You can start a new review of this document.

Completed findings remain visible. A "Start new review" button reuses the same document.

### 6.10 Responsive behavior

| Width | Layout |
|---|---|
| 1024px and up | Two panes, 60/40 |
| 768px to 1023px | Two panes, 50/50, document text 15px |
| Under 768px | Tabs: "Document" and "Findings". Citation "Show in doc" switches to the Document tab. |

## 7. Screen 3: Documents (`/documents`)

Table with columns: filename, uploaded date, sections, reviews, actions. Actions: "Open" (latest review, or "Start review" if none) and "Delete" (with confirmation dialog). Delete is disabled with a tooltip when a review is running.

Empty state: "No documents yet. Upload one to start a review." with a link to `/`.

## 8. Shared Components

| Component | Notes |
|---|---|
| `StatusBadge` | Icon plus label plus status colors. Props: `status` (pass, flag, missing, unverified, queued, running, done, failed). |
| `CitationCard` | Quote, section, page, "Show in doc" action. |
| `FindingCard` | Status, rule, rationale, citations, requirement disclosure. |
| `SummaryStrip` | Counts and guardrail pill. |
| `ConfirmDialog` | Used for delete. Focus trapped, Escape cancels. |
| `Toast` | Non-blocking messages for export started and errors. |
| `Disclaimer` | Single component reused in home, review, and export. |

## 9. Interaction Details

- **Keyboard:** Tab order follows the visual order. Findings list uses arrow keys between cards, Enter activates "Show in doc". Escape closes dialogs and menus.
- **Focus ring:** 2px `accent` outline with 2px offset.
- **Motion:** Progress bar animates. Reduced-motion users get no animation (`prefers-reduced-motion`).
- **Empty review:** If `findings` is empty and `status` is `done`, show "No rules were checked. The document may have no readable sections."
- **Copy:** Use "checked", "verified", "unverified", never "approved" or "compliant". The tool does not certify compliance.

## 10. Accessibility Checklist

- [ ] Every interactive control has an accessible name
- [ ] Status never depends on color alone
- [ ] Highlight contrast with text meets 4.5:1
- [ ] Live region announces progress and completion
- [ ] Dialogs trap focus and restore it on close
- [ ] Zoom to 200% keeps all content reachable without horizontal scroll on the document pane (it wraps)
