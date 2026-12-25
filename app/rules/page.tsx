"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Trash2,
  ListChecks,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import { SeverityPill } from "@/components/status-badge";

interface RuleItem {
  id: string;
  title: string;
  description: string;
  severity: "critical" | "high" | "medium" | "low";
}

interface RuleSetItem {
  id: string;
  name: string;
  version: string;
  description: string | null;
  isCustom?: boolean;
  ruleCount: number;
  rules: RuleItem[];
}

interface DraftRule {
  title: string;
  description: string;
  retrieval_query: string;
  severity: "critical" | "high" | "medium" | "low";
}

const EMPTY_RULE: DraftRule = {
  title: "",
  description: "",
  retrieval_query: "",
  severity: "high",
};

export default function CustomRulesPage() {
  const [ruleSets, setRuleSets] = useState<RuleSetItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [draftRules, setDraftRules] = useState<DraftRule[]>([{ ...EMPTY_RULE }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadRuleSets() {
    setLoading(true);
    try {
      const res = await fetch("/api/rule-sets", { cache: "no-store" });
      const json = await res.json();
      setRuleSets(Array.isArray(json.ruleSets) ? json.ruleSets : []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRuleSets();
  }, []);

  function updateDraft(index: number, patch: Partial<DraftRule>) {
    setDraftRules((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r))
    );
  }

  function addDraftRule() {
    setDraftRules((prev) => [...prev, { ...EMPTY_RULE }]);
  }

  function removeDraftRule(index: number) {
    setDraftRules((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanedRules = draftRules.map((r) => ({
      title: r.title.trim(),
      description: r.description.trim(),
      retrieval_query: r.retrieval_query.trim() || undefined,
      severity: r.severity,
    }));

    if (!name.trim()) {
      setError("Please enter a checklist name.");
      return;
    }
    if (cleanedRules.some((r) => r.title.length < 2 || r.description.length < 5)) {
      setError("Each rule needs a title (min 2 chars) and description (min 5 chars).");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/rule-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          rules: cleanedRules,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Failed to save checklist.");
      }

      setSuccess(`Saved "${json.ruleSet.name}" with ${json.ruleSet.ruleCount} rule(s).`);
      setName("");
      setDescription("");
      setDraftRules([{ ...EMPTY_RULE }]);
      await loadRuleSets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save checklist.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(rs: RuleSetItem) {
    setError(null);
    setSuccess(null);
    if (!window.confirm(`Delete custom checklist "${rs.name}"?`)) return;

    const res = await fetch(`/api/rule-sets/${rs.id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      setError(json?.error?.message ?? "Failed to delete checklist.");
      return;
    }
    setSuccess(`Deleted "${rs.name}".`);
    await loadRuleSets();
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-md p-1 text-[#475569] hover:bg-[#E2E8F0]/60 hover:text-[#0F172A]"
              title="Back to upload"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <h1 className="text-2xl font-semibold text-[#0F172A]">
              Custom Compliance Rules
            </h1>
          </div>
          <p className="mt-1 text-sm text-[#475569]">
            Create your own checklists with custom severity and verification criteria.
            They appear immediately on the upload screen.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-medium text-white hover:bg-[#4338CA]"
        >
          Use on Upload Screen
        </Link>
      </div>

      {/* Create form */}
      <form
        onSubmit={handleSave}
        className="mb-8 rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-sm"
      >
        <div className="mb-4 flex items-center gap-2">
          <ListChecks className="h-5 w-5 text-[#4F46E5]" />
          <h2 className="text-base font-semibold text-[#0F172A]">
            New Custom Checklist
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">
              Checklist name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Invoice Approval Policy"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">
              Short description (optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Checks vendor invoices before finance sign-off"
              className="w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0F172A] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
            />
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold uppercase tracking-wide text-[#475569]">
              Rules ({draftRules.length})
            </label>
            <button
              type="button"
              onClick={addDraftRule}
              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add rule
            </button>
          </div>

          {draftRules.map((rule, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium text-[#475569]">
                  Rule #{idx + 1}
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={rule.severity}
                    onChange={(e) =>
                      updateDraft(idx, {
                        severity: e.target.value as DraftRule["severity"],
                      })
                    }
                    className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] focus:border-[#4F46E5] focus:outline-none"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  {draftRules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDraftRule(idx)}
                      className="rounded p-1 text-[#475569] hover:bg-red-50 hover:text-[#B91C1C]"
                      title="Remove rule"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={rule.title}
                  onChange={(e) => updateDraft(idx, { title: e.target.value })}
                  placeholder="Rule title (e.g., Tax ID or VAT number included)"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                />
                <textarea
                  rows={2}
                  value={rule.description}
                  onChange={(e) => updateDraft(idx, { description: e.target.value })}
                  placeholder="What must the document state to pass this rule?"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                />
                <input
                  type="text"
                  value={rule.retrieval_query}
                  onChange={(e) =>
                    updateDraft(idx, { retrieval_query: e.target.value })
                  }
                  placeholder="Search keywords (optional — auto-generated from title & description)"
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#334155] focus:border-[#4F46E5] focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/20"
                />
              </div>
            </div>
          ))}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-[#FEE2E2]/60 p-3 text-sm text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-green-200 bg-[#DCFCE7]/60 p-3 text-sm text-[#15803D]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:bg-[#94A3B8]"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Save Checklist
              </>
            )}
          </button>
        </div>
      </form>

      {/* Existing checklists */}
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#475569]">
        Available Checklists ({ruleSets.length})
      </h2>
      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin text-[#4F46E5]" />
          Loading checklists...
        </div>
      ) : (
        <div className="space-y-4">
          {ruleSets.map((rs) => {
            const isCustom = Boolean(rs.isCustom || rs.id.startsWith("custom-"));
            return (
              <div
                key={rs.id}
                className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#0F172A]">
                        {rs.name}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          isCustom
                            ? "bg-[#EEF2FF] text-[#4F46E5]"
                            : "bg-[#F1F5F9] text-[#475569]"
                        }`}
                      >
                        {isCustom ? "Custom" : "Built-in"}
                      </span>
                      <span className="text-xs text-[#475569]">
                        {rs.ruleCount} rules
                      </span>
                    </div>
                    {rs.description && (
                      <p className="mt-1 text-xs text-[#475569]">{rs.description}</p>
                    )}
                  </div>
                  {isCustom && (
                    <button
                      type="button"
                      onClick={() => handleDelete(rs)}
                      className="rounded-md border border-[#E2E8F0] p-1.5 text-[#475569] hover:border-red-200 hover:bg-red-50 hover:text-[#B91C1C]"
                      title="Delete custom checklist"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="mt-3 divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
                  {rs.rules.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono text-[11px] text-[#64748B] mr-2">
                          {r.id}
                        </span>
                        <span className="font-medium text-[#0F172A]">
                          {r.title}
                        </span>
                      </div>
                      <SeverityPill severity={r.severity} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
