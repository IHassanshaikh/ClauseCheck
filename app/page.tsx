"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  ArrowRight,
  Info,
  Plus,
} from "lucide-react";
import { cn, formatBytes } from "@/lib/utils";

interface RuleSetSummary {
  id: string;
  name: string;
  version: string;
  description: string | null;
  ruleCount: number;
}

export default function HomePage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [ruleSets, setRuleSets] = useState<RuleSetSummary[]>([]);
  const [selectedRuleSetId, setSelectedRuleSetId] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [deleteAfterReview, setDeleteAfterReview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/rule-sets")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.ruleSets)) {
          setRuleSets(data.ruleSets);
          if (data.ruleSets.length > 0) {
            setSelectedRuleSetId(data.ruleSets[0].id);
          }
        }
      })
      .catch(() => {
        setError("Could not load rule sets. Please refresh the page.");
      });
  }, []);

  function acceptFile(candidate: File | null) {
    setError(null);
    if (!candidate) return;
    const ext = candidate.name.toLowerCase().split(".").pop() ?? "";
    if (!["pdf", "docx", "txt", "md"].includes(ext)) {
      setError("Please select a PDF, DOCX, or TXT file.");
      return;
    }
    if (candidate.size > 10 * 1024 * 1024) {
      setError("File exceeds the 10 MB upload limit.");
      return;
    }
    setFile(candidate);
  }

  async function handleStartReview(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !selectedRuleSetId || loading) return;

    setLoading(true);
    setError(null);
    try {
      setStage("Uploading and extracting sections...");
      const formData = new FormData();
      formData.append("file", file);

      const uploadRes = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok) {
        throw new Error(uploadJson?.error?.message ?? "Failed to upload document.");
      }

      setStage("Initializing compliance review...");
      const reviewRes = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: uploadJson.documentId,
          ruleSetId: selectedRuleSetId,
          deleteAfterReview,
        }),
      });
      const reviewJson = await reviewRes.json();
      if (!reviewRes.ok) {
        throw new Error(reviewJson?.error?.message ?? "Failed to start review.");
      }

      router.push(`/reviews/${reviewJson.reviewId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
      setStage(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <div className="mb-8 text-center">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-xs font-medium text-[#475569]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#4F46E5]" />
          Every finding is deterministically verified against the source text
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-[#0F172A] sm:text-4xl">
          Review contracts with proof
        </h1>
        <p className="mx-auto mt-2.5 max-w-xl text-base text-[#475569]">
          Upload a PDF, DOCX, or TXT document, pick a compliance checklist, and get
          verbatim click-to-highlight citations — never unverified claims.
        </p>
      </div>

      <form
        onSubmit={handleStartReview}
        className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8"
      >
        {/* Drop zone */}
        <div>
          <label className="mb-2 block text-sm font-medium text-[#0F172A]">
            1. Upload document
          </label>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              acceptFile(e.dataTransfer.files?.[0] ?? null);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-9 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]",
              dragActive
                ? "border-[#4F46E5] bg-[#EEF2FF]/60"
                : file
                  ? "border-[#15803D]/50 bg-[#DCFCE7]/25"
                  : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              className="hidden"
              onChange={(e) => acceptFile(e.target.files?.[0] ?? null)}
            />
            {file ? (
              <>
                <FileText className="mb-2 h-8 w-8 text-[#15803D]" />
                <p className="text-sm font-medium text-[#0F172A]">{file.name}</p>
                <p className="mt-0.5 text-xs text-[#475569]">
                  {formatBytes(file.size)} · Click to replace file
                </p>
              </>
            ) : (
              <>
                <UploadCloud className="mb-2 h-8 w-8 text-[#4F46E5]" />
                <p className="text-sm font-medium text-[#0F172A]">
                  Drag and drop your file here, or click to browse
                </p>
                <p className="mt-1 text-xs text-[#475569]">
                  PDF, DOCX, or TXT · Max 10 MB · Scanned image PDFs (OCR) not supported
                </p>
              </>
            )}
          </div>
        </div>

        {/* Rule set selector */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <label className="block text-sm font-medium text-[#0F172A]">
              2. Choose compliance checklist
            </label>
            <Link
              href="/rules"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#4F46E5] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Create custom rules
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {ruleSets.map((rs) => {
              const active = selectedRuleSetId === rs.id;
              return (
                <button
                  key={rs.id}
                  type="button"
                  onClick={() => setSelectedRuleSetId(rs.id)}
                  className={cn(
                    "relative flex flex-col rounded-lg border p-4 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]",
                    active
                      ? "border-[#4F46E5] bg-[#EEF2FF]/50 ring-1 ring-[#4F46E5]"
                      : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
                  )}
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      {rs.name}
                    </span>
                    {active && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4F46E5]" />
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                    {rs.description}
                  </p>
                  <span className="mt-2.5 inline-flex w-fit rounded bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                    {rs.ruleCount} rules · v{rs.version}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy option */}
        <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#475569]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#475569]" />
          <p>
            Free-tier Gemini processing may allow Google to use prompts to improve its
            products. Use public templates or synthetic contracts for testing — do not
            upload confidential or personal data.
          </p>
        </div>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
          <input
            type="checkbox"
            checked={deleteAfterReview}
            onChange={(e) => setDeleteAfterReview(e.target.checked)}
            className="h-4 w-4 rounded border-[#CBD5E1] text-[#4F46E5] focus:ring-[#4F46E5]"
          />
          Offer one-click deletion after review completes
        </label>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2]/60 p-3 text-sm text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={!file || !selectedRuleSetId || loading}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-[#4F46E5] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] disabled:cursor-not-allowed disabled:bg-[#94A3B8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {stage ?? "Starting review..."}
            </>
          ) : (
            <>
              Start Review
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
