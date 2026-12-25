import { describe, expect, it } from "vitest";
import { findQuoteOffsets, normalizeText } from "@/lib/ingest/canonicalize";
import { verifyVerdict } from "@/lib/review/verifier";
import { splitIntoSections } from "@/lib/ingest/split";
import { VerdictSchema } from "@/lib/validate/schemas";

describe("canonicalize", () => {
  it("normalizes curly quotes, dashes, and whitespace", () => {
    const raw = "The\u00A0“Processor”   shall—within\n72 hours—notify.";
    expect(normalizeText(raw)).toBe('The "Processor" shall-within 72 hours-notify.');
  });

  it("finds quote offsets in original text across line breaks", () => {
    const source = "Section 4.\nThe processor shall delete\nall personal data within 30 days.";
    const match = findQuoteOffsets(source, "delete all personal data within 30 days");
    expect(match).not.toBeNull();
    expect(source.slice(match!.start, match!.end)).toBe(
      "delete\nall personal data within 30 days"
    );
  });
});

describe("verifier", () => {
  const candidates = [
    {
      id: "sec_doc1_1",
      startChar: 100,
      text: "The Processor shall notify the Controller without undue delay and within 48 hours of becoming aware of a personal data breach.",
    },
  ];

  it("accepts a verbatim quote and computes full-document offsets", () => {
    const result = verifyVerdict(
      {
        status: "pass",
        confidence: 0.95,
        rationale: "48-hour breach notice is explicitly required.",
        citations: [
          {
            section_id: "sec_doc1_1",
            quote: "notify the Controller without undue delay and within 48 hours",
          },
        ],
      },
      candidates
    );

    expect(result.verified).toBe(true);
    expect(result.citations[0].accepted).toBe(true);
    expect(result.citations[0].matchStart).toBeGreaterThanOrEqual(100);
    expect(result.citations[0].matchEnd).toBeGreaterThan(
      result.citations[0].matchStart!
    );
  });

  it("rejects a fabricated quote and marks finding unverified", () => {
    const result = verifyVerdict(
      {
        status: "pass",
        confidence: 0.88,
        rationale: "Claims 24-hour notice.",
        citations: [
          {
            section_id: "sec_doc1_1",
            quote: "notify the Controller within 24 hours via encrypted email",
          },
        ],
      },
      candidates
    );

    expect(result.verified).toBe(false);
    expect(result.citations[0].accepted).toBe(false);
    expect(result.unverifiedReason).toContain("not found");
  });

  it("rejects a section_id not provided to the checker", () => {
    const result = verifyVerdict(
      {
        status: "pass",
        confidence: 0.9,
        rationale: "Wrong section.",
        citations: [
          {
            section_id: "sec_other_99",
            quote: "within 48 hours",
          },
        ],
      },
      candidates
    );

    expect(result.verified).toBe(false);
    expect(result.citations[0].rejectReason).toContain("section_not_provided");
  });

  it("accepts a missing verdict when sections were searched", () => {
    const result = verifyVerdict(
      {
        status: "missing",
        confidence: 0.85,
        rationale: "No clause covers international transfers.",
        citations: [],
        searched_section_ids: ["sec_doc1_1"],
      },
      candidates
    );

    expect(result.verified).toBe(true);
  });
});

describe("splitter", () => {
  it("produces stable IDs and accurate character offsets", () => {
    const text = [
      "1. Scope and Purpose",
      "The processor processes personal data solely to provide the cloud service.",
      "",
      "2. Data Retention",
      "Personal data is retained for 90 days after account closure and then deleted.",
    ].join("\n");

    const run1 = splitIntoSections("docABC", text);
    const run2 = splitIntoSections("docABC", text);

    expect(run1).toEqual(run2);
    expect(run1.length).toBe(2);
    expect(run1[0].id).toBe("sec_docABC_1");
    expect(text.slice(run1[1].startChar, run1[1].endChar)).toBe(run1[1].text);
  });
});

describe("VerdictSchema", () => {
  it("rejects invalid status and out-of-range confidence", () => {
    const bad = VerdictSchema.safeParse({
      status: "maybe",
      confidence: 1.5,
      rationale: "Invalid",
      citations: [],
    });
    expect(bad.success).toBe(false);
  });
});
