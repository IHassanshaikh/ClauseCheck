import { eq, asc } from "drizzle-orm";
import { ulid } from "ulid";
import { ensureDbReady } from "@/lib/db/client";
import {
  citations,
  documents,
  findings,
  llmCalls,
  reviews,
  rules,
  ruleSets,
  sections,
} from "@/lib/db/schema";
import { retrieveTopSections } from "./retrieve";
import { checkRuleWithGemini } from "./checker";
import { verifyVerdict, type VerificationResult } from "./verifier";
import { buildSummary, type ReportFinding, type ReviewReportData } from "./report";
import { config } from "@/lib/config";

export async function loadFullReview(reviewId: string): Promise<
  | (ReviewReportData & {
      progress: number;
      totalRules: number;
      errorMessage: string | null;
      sections: Array<{
        id: string;
        ordinal: number;
        heading: string | null;
        page: number | null;
        startChar: number;
        endChar: number;
        text: string;
      }>;
    })
  | null
> {
  const db = await ensureDbReady();
  const [review] = await db.select().from(reviews).where(eq(reviews.id, reviewId));
  if (!review) return null;

  const [[doc], [ruleSet], docSections, reviewFindings, setRules] = await Promise.all([
    db.select().from(documents).where(eq(documents.id, review.documentId)),
    db.select().from(ruleSets).where(eq(ruleSets.id, review.ruleSetId)),
    db
      .select()
      .from(sections)
      .where(eq(sections.documentId, review.documentId))
      .orderBy(asc(sections.ordinal)),
    db.select().from(findings).where(eq(findings.reviewId, reviewId)),
    db
      .select()
      .from(rules)
      .where(eq(rules.ruleSetId, review.ruleSetId))
      .orderBy(asc(rules.ordinal)),
  ]);

  if (!doc || !ruleSet) return null;

  const ruleMap = new Map(setRules.map((r) => [r.id, r]));
  const findingIds = reviewFindings.map((f) => f.id);
  const allCitations = (
    await Promise.all(
      findingIds.map((fid) =>
        db.select().from(citations).where(eq(citations.findingId, fid))
      )
    )
  ).flat();

  const citationsByFinding = new Map<string, typeof allCitations>();
  for (const c of allCitations) {
    const arr = citationsByFinding.get(c.findingId) ?? [];
    arr.push(c);
    citationsByFinding.set(c.findingId, arr);
  }

  const reportFindings: ReportFinding[] = reviewFindings
    .map((f) => {
      const r = ruleMap.get(f.ruleId);
      return {
        id: f.id,
        ruleId: f.ruleId,
        ruleTitle: r?.title ?? f.ruleId,
        ruleDescription: r?.description ?? "",
        severity: r?.severity ?? "medium",
        status: f.status,
        verified: f.verified === 1,
        confidence: f.confidence,
        rationale: f.rationale,
        unverifiedReason: f.unverifiedReason,
        citations: (citationsByFinding.get(f.id) ?? []).map((c) => ({
          id: c.id,
          sectionId: c.sectionId,
          quote: c.quote,
          matchStart: c.matchStart,
          matchEnd: c.matchEnd,
          accepted: c.accepted === 1,
          rejectReason: c.rejectReason,
        })),
      };
    })
    .sort((a, b) => {
      const ordA = ruleMap.get(a.ruleId)?.ordinal ?? 999;
      const ordB = ruleMap.get(b.ruleId)?.ordinal ?? 999;
      return ordA - ordB;
    });

  return {
    reviewId: review.id,
    document: {
      id: doc.id,
      filename: doc.filename,
      mimeType: doc.mimeType,
      pageCount: doc.pageCount,
    },
    ruleSet: {
      id: ruleSet.id,
      name: ruleSet.name,
      version: ruleSet.version,
    },
    status: review.status,
    progress: review.progress,
    totalRules: review.totalRules || setRules.length,
    model: review.model,
    errorMessage: review.errorMessage,
    createdAt: review.createdAt,
    completedAt: review.completedAt,
    summary: buildSummary(reportFindings),
    findings: reportFindings,
    sections: docSections.map((s) => ({
      id: s.id,
      ordinal: s.ordinal,
      heading: s.heading,
      page: s.page,
      startChar: s.startChar,
      endChar: s.endChar,
      text: s.text,
    })),
    disclaimer: config.disclaimer,
  };
}

/**
 * Executes exactly ONE pending rule for a review.
 * Designed so Vercel serverless functions never time out on long multi-rule reviews.
 */
export async function runNextReviewStep(reviewId: string) {
  const db = await ensureDbReady();
  const [review] = await db.select().from(reviews).where(eq(reviews.id, reviewId));
  if (!review) throw new Error("Review not found");

  if (review.status === "done" || review.status === "failed") {
    return { done: true, status: review.status };
  }

  if (review.status === "queued") {
    await db
      .update(reviews)
      .set({ status: "running" })
      .where(eq(reviews.id, reviewId));
  }

  const [setRules, existingFindings] = await Promise.all([
    db
      .select()
      .from(rules)
      .where(eq(rules.ruleSetId, review.ruleSetId))
      .orderBy(asc(rules.ordinal)),
    db.select().from(findings).where(eq(findings.reviewId, reviewId)),
  ]);

  const completedRuleIds = new Set(existingFindings.map((f) => f.ruleId));
  const nextRule = setRules.find((r) => !completedRuleIds.has(r.id));

  if (!nextRule) {
    await db
      .update(reviews)
      .set({
        status: "done",
        progress: setRules.length,
        totalRules: setRules.length,
        completedAt: Date.now(),
      })
      .where(eq(reviews.id, reviewId));
    return { done: true, status: "done" };
  }

  // 1. Retrieve top-k sections for this rule
  const retrieved = await retrieveTopSections(
    review.documentId,
    `${nextRule.title} ${nextRule.retrievalQuery}`,
    config.topK
  );

  let finalVerdict = null;
  let finalVerification: VerificationResult | null = null;
  let usedModel = review.model ?? config.geminiModel;
  let feedback: string | null = null;
  let quotaHit = false;
  let lastError: string | null = null;

  // 2. Check with Gemini + 3. Deterministic verify (max 2 attempts)
  for (let attempt = 1; attempt <= 2; attempt++) {
    const callResult = await checkRuleWithGemini(
      nextRule,
      retrieved,
      feedback,
      usedModel
    );
    usedModel = callResult.model;

    let logOutcome: string = callResult.outcome;

    if (callResult.outcome === "quota_exceeded") {
      quotaHit = true;
      lastError = callResult.errorMessage;
      await db.insert(llmCalls).values({
        id: ulid(),
        reviewId,
        ruleId: nextRule.id,
        attempt,
        model: callResult.model,
        latencyMs: callResult.latencyMs,
        httpStatus: callResult.httpStatus,
        inputTokens: callResult.inputTokens,
        outputTokens: callResult.outputTokens,
        outcome: "quota_exceeded",
        createdAt: Date.now(),
      });
      break;
    }

    if (callResult.verdict) {
      const verification = verifyVerdict(
        callResult.verdict,
        retrieved.map((s) => ({
          id: s.id,
          text: s.text,
          startChar: s.startChar,
        }))
      );

      finalVerdict = callResult.verdict;
      finalVerification = verification;
      if (!verification.verified) {
        logOutcome = "verifier_rejected";
        feedback = verification.feedbackForRetry;
      }

      await db.insert(llmCalls).values({
        id: ulid(),
        reviewId,
        ruleId: nextRule.id,
        attempt,
        model: callResult.model,
        latencyMs: callResult.latencyMs,
        httpStatus: callResult.httpStatus,
        inputTokens: callResult.inputTokens,
        outputTokens: callResult.outputTokens,
        outcome: logOutcome,
        createdAt: Date.now(),
      });

      if (verification.verified) break;
    } else {
      lastError = callResult.errorMessage;
      feedback =
        callResult.outcome === "schema_error"
          ? `Previous response failed schema validation: ${callResult.errorMessage}. Return valid JSON strictly matching the schema.`
          : null;

      await db.insert(llmCalls).values({
        id: ulid(),
        reviewId,
        ruleId: nextRule.id,
        attempt,
        model: callResult.model,
        latencyMs: callResult.latencyMs,
        httpStatus: callResult.httpStatus,
        inputTokens: callResult.inputTokens,
        outputTokens: callResult.outputTokens,
        outcome: logOutcome,
        createdAt: Date.now(),
      });
    }
  }

  if (quotaHit) {
    await db
      .update(reviews)
      .set({
        status: "failed",
        model: usedModel,
        errorMessage: lastError ?? "Gemini quota exceeded.",
        completedAt: Date.now(),
      })
      .where(eq(reviews.id, reviewId));
    return { done: true, status: "failed" };
  }

  // 4. Persist finding & citations (never silently drop!)
  const findingId = ulid();
  if (finalVerdict && finalVerification) {
    await db.insert(findings).values({
      id: findingId,
      reviewId,
      ruleId: nextRule.id,
      status: finalVerdict.status,
      verified: finalVerification.verified ? 1 : 0,
      confidence: finalVerdict.confidence,
      rationale: finalVerdict.rationale,
      unverifiedReason: finalVerification.unverifiedReason,
      searchedSectionIdsJson: JSON.stringify(retrieved.map((s) => s.id)),
    });

    for (const c of finalVerification.citations) {
      await db.insert(citations).values({
        id: ulid(),
        findingId,
        sectionId: c.sectionId,
        quote: c.quote,
        matchStart: c.matchStart,
        matchEnd: c.matchEnd,
        accepted: c.accepted ? 1 : 0,
        rejectReason: c.rejectReason,
      });
    }
  } else {
    await db.insert(findings).values({
      id: findingId,
      reviewId,
      ruleId: nextRule.id,
      status: "missing",
      verified: 0,
      confidence: null,
      rationale: null,
      unverifiedReason: `llm_unavailable: ${lastError ?? "Model did not return a valid verdict"}`,
      searchedSectionIdsJson: JSON.stringify(retrieved.map((s) => s.id)),
    });
  }

  const newProgress = completedRuleIds.size + 1;
  const isDone = newProgress >= setRules.length;

  await db
    .update(reviews)
    .set({
      status: isDone ? "done" : "running",
      progress: newProgress,
      totalRules: setRules.length,
      model: usedModel,
      completedAt: isDone ? Date.now() : null,
    })
    .where(eq(reviews.id, reviewId));

  return {
    done: isDone,
    status: isDone ? "done" : "running",
    progress: newProgress,
    totalRules: setRules.length,
    processedRuleId: nextRule.id,
  };
}
