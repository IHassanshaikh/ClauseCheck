import { z } from "zod";

export const FindingStatusSchema = z.enum(["pass", "flag", "missing"]);
export type FindingStatus = z.infer<typeof FindingStatusSchema>;

export const SeveritySchema = z.enum(["critical", "high", "medium", "low"]);
export type Severity = z.infer<typeof SeveritySchema>;

export const ReviewStatusSchema = z.enum(["queued", "running", "done", "failed"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const CitationInputSchema = z.object({
  section_id: z.string().min(1).max(120),
  quote: z.string().min(1).max(600),
});

export const VerdictSchema = z.object({
  status: FindingStatusSchema,
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1).max(400),
  citations: z.array(CitationInputSchema).max(6),
  searched_section_ids: z.array(z.string()).max(10).optional(),
});

export type Verdict = z.infer<typeof VerdictSchema>;

export const CreateReviewBodySchema = z.object({
  documentId: z.string().min(1),
  ruleSetId: z.string().min(1),
  deleteAfterReview: z.boolean().optional(),
});

export const CustomRuleInputSchema = z.object({
  title: z.string().trim().min(2, "Rule title is required").max(120),
  description: z.string().trim().min(5, "Rule description is required").max(600),
  retrieval_query: z.string().trim().max(300).optional(),
  severity: SeveritySchema.default("medium"),
});

export const CreateRuleSetBodySchema = z.object({
  name: z.string().trim().min(2, "Checklist name is required").max(100),
  description: z.string().trim().max(300).optional(),
  rules: z
    .array(CustomRuleInputSchema)
    .min(1, "Add at least one rule")
    .max(30, "Maximum 30 rules per checklist"),
});

export const RuleFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  description: z.string().optional(),
  rules: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      description: z.string().min(1),
      retrieval_query: z.string().min(1),
      severity: SeveritySchema,
    })
  ),
});

export type RuleFile = z.infer<typeof RuleFileSchema>;

export function apiError(code: string, message: string, status: number) {
  return Response.json({ error: { code, message } }, { status });
}
