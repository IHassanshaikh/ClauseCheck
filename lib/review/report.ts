import { config } from "@/lib/config";

export interface ReportFinding {
  id: string;
  ruleId: string;
  ruleTitle: string;
  ruleDescription: string;
  severity: string;
  status: string;
  verified: boolean;
  confidence: number | null;
  rationale: string | null;
  unverifiedReason: string | null;
  citations: Array<{
    id: string;
    sectionId: string;
    quote: string;
    matchStart: number | null;
    matchEnd: number | null;
    accepted: boolean;
    rejectReason: string | null;
  }>;
}

export interface ReviewReportData {
  reviewId: string;
  document: {
    id: string;
    filename: string;
    mimeType: string;
    pageCount: number | null;
  };
  ruleSet: {
    id: string;
    name: string;
    version: string;
  };
  status: string;
  model: string | null;
  createdAt: number;
  completedAt: number | null;
  summary: {
    total: number;
    pass: number;
    flag: number;
    missing: number;
    unverified: number;
    rejectedCitations: number;
  };
  findings: ReportFinding[];
  disclaimer: string;
}

export function buildSummary(findings: ReportFinding[]) {
  let pass = 0;
  let flag = 0;
  let missing = 0;
  let unverified = 0;
  let rejectedCitations = 0;

  for (const f of findings) {
    if (!f.verified) {
      unverified++;
    } else if (f.status === "pass") {
      pass++;
    } else if (f.status === "flag") {
      flag++;
    } else if (f.status === "missing") {
      missing++;
    }
    rejectedCitations += f.citations.filter((c) => !c.accepted).length;
  }

  return {
    total: findings.length,
    pass,
    flag,
    missing,
    unverified,
    rejectedCitations,
  };
}

export function renderMarkdownReport(report: ReviewReportData): string {
  const lines: string[] = [];
  lines.push(`# ClauseCheck Compliance Report`);
  lines.push(``);
  lines.push(`- **Document:** ${report.document.filename}`);
  lines.push(`- **Rule Set:** ${report.ruleSet.name} (${report.ruleSet.version})`);
  lines.push(`- **Review ID:** \`${report.reviewId}\``);
  lines.push(`- **Model:** \`${report.model ?? config.geminiModel}\``);
  lines.push(`- **Status:** ${report.status}`);
  lines.push(``);
  lines.push(`## Summary`);
  lines.push(``);
  lines.push(`| Metric | Count |`);
  lines.push(`|---|---|`);
  lines.push(`| Pass (Verified) | ${report.summary.pass} |`);
  lines.push(`| Flag (Verified) | ${report.summary.flag} |`);
  lines.push(`| Missing (Verified) | ${report.summary.missing} |`);
  lines.push(`| Unverified | ${report.summary.unverified} |`);
  lines.push(`| Rejected Citations | ${report.summary.rejectedCitations} |`);
  lines.push(``);

  const verifiedFindings = report.findings.filter((f) => f.verified);
  const unverifiedFindings = report.findings.filter((f) => !f.verified);

  lines.push(`## Verified Findings (${verifiedFindings.length})`);
  lines.push(``);
  for (const f of verifiedFindings) {
    lines.push(`### [${f.status.toUpperCase()}] ${f.ruleId}: ${f.ruleTitle}`);
    lines.push(`- **Severity:** ${f.severity} | **Confidence:** ${f.confidence != null ? Math.round(f.confidence * 100) + "%" : "—"}`);
    if (f.rationale) lines.push(`- **Rationale:** ${f.rationale}`);
    for (const c of f.citations.filter((x) => x.accepted)) {
      lines.push(`  > "${c.quote}"  `);
      lines.push(`  > — \`${c.sectionId}\` (chars ${c.matchStart ?? "?"}–${c.matchEnd ?? "?"})`);
    }
    lines.push(``);
  }

  if (unverifiedFindings.length > 0) {
    lines.push(`## Unverified Findings (${unverifiedFindings.length})`);
    lines.push(``);
    for (const f of unverifiedFindings) {
      lines.push(`### [UNVERIFIED] ${f.ruleId}: ${f.ruleTitle}`);
      lines.push(`- **Reason:** ${f.unverifiedReason ?? "Failed verification"}`);
      if (f.rationale) lines.push(`- **Model rationale:** ${f.rationale}`);
      lines.push(``);
    }
  }

  lines.push(`---`);
  lines.push(`> **Disclaimer:** ${report.disclaimer}`);
  return lines.join("\n");
}
