import { findQuoteOffsets } from "@/lib/ingest/canonicalize";
import type { Verdict } from "@/lib/validate/schemas";

export interface CandidateSection {
  id: string;
  text: string;
  startChar: number;
}

export interface VerifiedCitation {
  sectionId: string;
  quote: string;
  /** Offset relative to section text */
  sectionMatchStart: number | null;
  sectionMatchEnd: number | null;
  /** Offset relative to full document text */
  matchStart: number | null;
  matchEnd: number | null;
  accepted: boolean;
  rejectReason: string | null;
}

export interface VerificationResult {
  verified: boolean;
  unverifiedReason: string | null;
  citations: VerifiedCitation[];
  feedbackForRetry: string | null;
}

/**
 * Deterministic citation verifier — the core trust guardrail.
 * The LLM proposes; this function disposes.
 */
export function verifyVerdict(
  verdict: Verdict,
  candidateSections: CandidateSection[]
): VerificationResult {
  const sectionMap = new Map<string, CandidateSection>();
  for (const s of candidateSections) {
    sectionMap.set(s.id, s);
  }

  const verifiedCitations: VerifiedCitation[] = [];
  const reasons: string[] = [];

  for (const cit of verdict.citations) {
    const section = sectionMap.get(cit.section_id);
    if (!section) {
      verifiedCitations.push({
        sectionId: cit.section_id,
        quote: cit.quote,
        sectionMatchStart: null,
        sectionMatchEnd: null,
        matchStart: null,
        matchEnd: null,
        accepted: false,
        rejectReason: `section_not_provided: "${cit.section_id}" was not in the retrieved sections`,
      });
      reasons.push(`Citation references invalid section_id "${cit.section_id}"`);
      continue;
    }

    const match = findQuoteOffsets(section.text, cit.quote);
    if (!match) {
      verifiedCitations.push({
        sectionId: cit.section_id,
        quote: cit.quote,
        sectionMatchStart: null,
        sectionMatchEnd: null,
        matchStart: null,
        matchEnd: null,
        accepted: false,
        rejectReason: "quote_not_found: quote does not match section text verbatim",
      });
      reasons.push(
        `Quote was not found verbatim in ${cit.section_id}: "${cit.quote.slice(0, 80)}"`
      );
      continue;
    }

    verifiedCitations.push({
      sectionId: cit.section_id,
      quote: cit.quote,
      sectionMatchStart: match.start,
      sectionMatchEnd: match.end,
      matchStart: section.startChar + match.start,
      matchEnd: section.startChar + match.end,
      accepted: true,
      rejectReason: null,
    });
  }

  const acceptedCount = verifiedCitations.filter((c) => c.accepted).length;

  if (acceptedCount > 0) {
    return {
      verified: true,
      unverifiedReason: null,
      citations: verifiedCitations,
      feedbackForRetry: null,
    };
  }

  if (verdict.status === "missing") {
    const searchedValid =
      (verdict.searched_section_ids?.length ?? 0) > 0 &&
      (verdict.searched_section_ids ?? []).every((id) => sectionMap.has(id));
    if (searchedValid || candidateSections.length > 0) {
      return {
        verified: true,
        unverifiedReason: null,
        citations: verifiedCitations,
        feedbackForRetry: null,
      };
    }
  }

  const unverifiedReason =
    reasons.length > 0
      ? reasons.join("; ")
      : "No valid citation provided for a pass/flag verdict.";

  return {
    verified: false,
    unverifiedReason,
    citations: verifiedCitations,
    feedbackForRetry: `Your previous response failed deterministic citation verification: ${unverifiedReason}. Quote ONLY exact substrings copied character-for-character from the provided sections, or return status "missing" if no section addresses this rule.`,
  };
}
