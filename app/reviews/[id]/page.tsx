"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  FileText,
  AlertCircle,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { StatusBadge, SeverityPill } from "@/components/status-badge";
import { cn, formatPercent } from "@/lib/utils";

interface Citation {
  id: string;
  sectionId: string;
  quote: string;
  matchStart: number | null;
  matchEnd: number | null;
  accepted: boolean;
  rejectReason: string | null;
}

interface Finding {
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
  citations: Citation[];
}

interface DocSection {
  id: string;
  ordinal: number;
  heading: string | null;
  page: number | null;
  startChar: number;
  endChar: number;
  text: string;
}

interface ReviewPayload {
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
  progress: number;
  totalRules: number;
  model: string | null;
  errorMessage: string | null;
  summary: {
    total: number;
    pass: number;
    flag: number;
    missing: number;
    unverified: number;
    rejectedCitations: number;
  };
  findings: Finding[];
  sections: DocSection[];
}

const SEVERITY_ORDER = ["critical", "high", "medium", "low"];

export default function ReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeCitation, setActiveCitation] = useState<{
    sectionId: string;
    matchStart: number | null;
    matchEnd: number | null;
  } | null>(null);
  const [unverifiedOpen, setUnverifiedOpen] = useState(true);
  const [mobileTab, setMobileTab] = useState<"findings" | "document">("findings");
  const [deleting, setDeleting] = useState(false);

  const runningStepRef = useRef(false);

  const fetchReview = useCallback(async () => {
    const res = await fetch(`/api/reviews/${id}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) {
      setLoadError(json?.error?.message ?? "Failed to load review.");
      return null;
    }
    setData(json);
    return json as ReviewPayload;
  }, [id]);

  // Initial load + step driver for serverless-safe sequential rule processing
  useEffect(() => {
    let cancelled = false;

    async function runLoop() {
      const current = await fetchReview();
      if (!current || cancelled) return;

      if (
        (current.status === "queued" || current.status === "running") &&
        !runningStepRef.current
      ) {
        runningStepRef.current = true;
        try {
          let done = false;
          while (!done && !cancelled) {
            const stepRes = await fetch(`/api/reviews/${id}/step`, {
              method: "POST",
            });
            if (!stepRes.ok) {
              await fetchReview();
              break;
            }
            const stepJson = await stepRes.json();
            await fetchReview();
            done = Boolean(stepJson.done);
          }
        } finally {
          runningStepRef.current = false;
        }
      }
    }

    runLoop();
    return () => {
      cancelled = true;
    };
  }, [id, fetchReview]);

  function handleCitationClick(c: Citation) {
    setActiveCitation({
      sectionId: c.sectionId,
      matchStart: c.matchStart,
      matchEnd: c.matchEnd,
    });
    setMobileTab("document");
    requestAnimationFrame(() => {
      const el = document.getElementById(`sec-node-${c.sectionId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }

  async function handleDeleteDoc() {
    if (!data || deleting) return;
    if (!window.confirm(`Delete "${data.document.filename}" and all associated findings?`)) {
      return;
    }
    setDeleting(true);
    const res = await fetch(`/api/documents/${data.document.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push("/");
    } else {
      setDeleting(false);
    }
  }

  const verifiedFindings = useMemo(
    () => (data?.findings ?? []).filter((f) => f.verified),
    [data]
  );
  const unverifiedFindings = useMemo(
    () => (data?.findings ?? []).filter((f) => !f.verified),
    [data]
  );

  const groupedVerified = useMemo(() => {
    return SEVERITY_ORDER.map((sev) => ({
      severity: sev,
      items: verifiedFindings.filter((f) => f.severity === sev),
    })).filter((g) => g.items.length > 0);
  }, [verifiedFindings]);

  if (loadError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto mb-3 h-10 w-10 text-[#B91C1C]" />
        <h1 className="text-xl font-semibold text-[#0F172A]">Review unavailable</h1>
        <p className="mt-2 text-sm text-[#475569]">{loadError}</p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-medium text-white hover:bg-[#4338CA]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Upload
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin text-[#4F46E5]" />
          Loading review...
        </div>
      </div>
    );
  }

  const pct =
    data.totalRules > 0
      ? Math.round((data.progress / data.totalRules) * 100)
      : 0;
  const isRunning = data.status === "queued" || data.status === "running";

  return (
    <div className="flex flex-col">
      {/* Top bar */}
      <div className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex items-center gap-3">
            <Link
              href="/"
              className="rounded-md p-1.5 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              title="Back to upload"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-[#4F46E5]" />
                <h1 className="truncate text-sm font-semibold text-[#0F172A] sm:text-base">
                  {data.document.filename}
                </h1>
              </div>
              <p className="text-xs text-[#475569]">
                {data.ruleSet.name} · {data.progress}/{data.totalRules} rules checked
                {data.model ? ` · ${data.model}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`/api/reviews/${data.reviewId}/export?format=md`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Download className="h-3.5 w-3.5" />
              Markdown
            </a>
            <a
              href={`/api/reviews/${data.reviewId}/export?format=json`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </a>
            <button
              type="button"
              onClick={handleDeleteDoc}
              disabled={deleting}
              title="Delete document and review"
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#475569] hover:border-red-200 hover:bg-red-50 hover:text-[#B91C1C]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Progress bar */}
        {isRunning && (
          <div
            className="border-t border-[#E2E8F0] bg-[#EEF2FF]/60 px-4 py-2 sm:px-6"
            aria-live="polite"
          >
            <div className="mx-auto flex max-w-7xl items-center gap-3">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#4F46E5]" />
              <div className="flex-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                  <div
                    className="h-full rounded-full bg-[#4F46E5] transition-all duration-300"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
              <span className="text-xs font-medium text-[#4F46E5]">
                {data.progress}/{data.totalRules} ({pct}%)
              </span>
            </div>
          </div>
        )}

        {data.status === "failed" && data.errorMessage && (
          <div className="border-t border-red-200 bg-[#FEE2E2]/60 px-4 py-2 text-xs text-[#B91C1C] sm:px-6">
            <div className="mx-auto flex max-w-7xl items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Review stopped: {data.errorMessage}</span>
            </div>
          </div>
        )}

        {/* Summary strip */}
        <div className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2 text-xs sm:px-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 font-medium text-[#15803D]">
              Pass: {data.summary.pass}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-medium text-[#B45309]">
              Flag: {data.summary.flag}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-2.5 py-0.5 font-medium text-[#B91C1C]">
              Missing: {data.summary.missing}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E2E8F0] px-2.5 py-0.5 font-medium text-[#475569]">
              Unverified: {data.summary.unverified}
            </span>
            <span className="ml-auto text-[#475569]">
              Rejected citations caught: <strong>{data.summary.rejectedCitations}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Mobile tabs */}
      <div className="flex border-b border-[#E2E8F0] bg-white lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("findings")}
          className={cn(
            "flex-1 py-2.5 text-sm font-medium",
            mobileTab === "findings"
              ? "border-b-2 border-[#4F46E5] text-[#4F46E5]"
              : "text-[#475569]"
          )}
        >
          Findings ({data.findings.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("document")}
          className={cn(
            "flex-1 py-2.5 text-sm font-medium",
            mobileTab === "document"
              ? "border-b-2 border-[#4F46E5] text-[#4F46E5]"
              : "text-[#475569]"
          )}
        >
          Document ({data.sections.length} sections)
        </button>
      </div>

      {/* Main two-pane workspace */}
      <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left: Document pane (60% -> 7 cols) */}
        <section
          aria-label="Source document"
          className={cn(
            "lg:col-span-7",
            mobileTab === "findings" ? "hidden lg:block" : "block"
          )}
        >
          <div className="rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
            <div className="border-b border-[#E2E8F0] px-5 py-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Source Document
              </h2>
              <span className="text-xs text-[#475569]">
                {data.sections.length} sections
              </span>
            </div>
            <div className="max-h-[75vh] overflow-y-auto px-6 py-5 space-y-6">
              {data.sections.map((sec) => {
                const isTarget = activeCitation?.sectionId === sec.id;
                let renderedText: React.ReactNode = sec.text;

                if (
                  isTarget &&
                  activeCitation.matchStart != null &&
                  activeCitation.matchEnd != null
                ) {
                  const relStart = Math.max(
                    0,
                    activeCitation.matchStart - sec.startChar
                  );
                  const relEnd = Math.min(
                    sec.text.length,
                    activeCitation.matchEnd - sec.startChar
                  );
                  if (relEnd > relStart) {
                    renderedText = (
                      <>
                        {sec.text.slice(0, relStart)}
                        <mark className="citation-highlight">
                          {sec.text.slice(relStart, relEnd)}
                        </mark>
                        {sec.text.slice(relEnd)}
                      </>
                    );
                  }
                }

                return (
                  <article
                    key={sec.id}
                    id={`sec-node-${sec.id}`}
                    className={cn(
                      "rounded-lg border p-4 transition-colors",
                      isTarget
                        ? "border-[#F59E0B] bg-[#FFFBEB]/50"
                        : "border-transparent hover:border-[#E2E8F0]"
                    )}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[#475569]">
                      <span className="font-mono text-[11px] bg-[#F1F5F9] px-1.5 py-0.5 rounded">
                        §{sec.ordinal} · {sec.id.slice(-8)}
                      </span>
                      {sec.heading && (
                        <span className="truncate font-medium text-[#334155]">
                          {sec.heading}
                        </span>
                      )}
                    </div>
                    <p
                      className="whitespace-pre-wrap text-[15px] leading-[1.65] text-[#0F172A]"
                      style={{ fontFamily: "var(--font-serif)" }}
                    >
                      {renderedText}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right: Findings pane (40% -> 5 cols) */}
        <section
          aria-label="Compliance findings"
          className={cn(
            "lg:col-span-5",
            mobileTab === "document" ? "hidden lg:block" : "block"
          )}
        >
          <div className="space-y-4 lg:max-h-[75vh] lg:overflow-y-auto lg:pr-1">
            {groupedVerified.length === 0 && isRunning && (
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 text-center text-sm text-[#475569]">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-[#4F46E5]" />
                Evaluating rules and verifying citations verbatim...
              </div>
            )}

            {groupedVerified.map((group) => (
              <div key={group.severity} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
                  {group.severity} ({group.items.length})
                </h3>
                {group.items.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-medium text-[#475569]">
                            {f.ruleId}
                          </span>
                          <SeverityPill severity={f.severity} />
                        </div>
                        <h4 className="mt-1 text-sm font-semibold text-[#0F172A]">
                          {f.ruleTitle}
                        </h4>
                      </div>
                      <StatusBadge status={f.status} verified={f.verified} />
                    </div>

                    {f.rationale && (
                      <p className="mt-2 text-xs leading-relaxed text-[#334155]">
                        {f.rationale}
                      </p>
                    )}

                    <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#475569]">
                      <span>Confidence: {formatPercent(f.confidence)}</span>
                    </div>

                    {f.citations.filter((c) => c.accepted).length > 0 && (
                      <div className="mt-3 space-y-2">
                        {f.citations
                          .filter((c) => c.accepted)
                          .map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleCitationClick(c)}
                              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-left text-xs transition-colors hover:border-[#4F46E5] hover:bg-[#EEF2FF]/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
                            >
                              <p
                                className="italic text-[#0F172A] leading-relaxed"
                                style={{ fontFamily: "var(--font-serif)" }}
                              >
                                “{c.quote}”
                              </p>
                              <p className="mt-1 font-mono text-[10px] text-[#4F46E5]">
                                Jump to {c.sectionId} (chars {c.matchStart}–{c.matchEnd})
                              </p>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}

            {/* Unverified section */}
            {unverifiedFindings.length > 0 && (
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F1F5F9]/70">
                <button
                  type="button"
                  onClick={() => setUnverifiedOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#334155]"
                >
                  <span>
                    Unverified Findings ({unverifiedFindings.length}) — blocked by
                    verifier
                  </span>
                  {unverifiedOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
                {unverifiedOpen && (
                  <div className="space-y-2.5 border-t border-[#CBD5E1] p-3">
                    {unverifiedFindings.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg border border-[#E2E8F0] bg-white p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-[11px] text-[#475569]">
                              {f.ruleId}
                            </span>
                            <h4 className="text-sm font-medium text-[#0F172A]">
                              {f.ruleTitle}
                            </h4>
                          </div>
                          <StatusBadge status={f.status} verified={false} />
                        </div>
                        <p className="mt-1.5 rounded bg-[#F8FAFC] px-2 py-1.5 text-[11px] text-[#475569]">
                          <strong>Reason:</strong>{" "}
                          {f.unverifiedReason ?? "Citation failed verbatim check."}
                        </p>
                        {f.rationale && (
                          <p className="mt-1.5 text-xs text-[#64748B]">
                            {f.rationale}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
