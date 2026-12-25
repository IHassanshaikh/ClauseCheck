"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Trash2, ArrowRight, Loader2 } from "lucide-react";
import { formatBytes, formatDate } from "@/lib/utils";

interface DocumentRow {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  createdAt: number;
  reviewCount: number;
  latestReview: {
    id: string;
    ruleSetId: string;
    status: string;
    progress: number;
    totalRules: number;
  } | null;
}

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/documents", { cache: "no-store" });
      const json = await res.json();
      setDocs(Array.isArray(json.documents) ? json.documents : []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDelete(doc: DocumentRow) {
    if (!window.confirm(`Delete "${doc.filename}" and all its reviews?`)) return;
    await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A]">Documents</h1>
          <p className="mt-1 text-sm text-[#475569]">
            Uploaded documents stored in your database. Deleting a document removes
            its sections, vectors, and review findings.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-medium text-white hover:bg-[#4338CA]"
        >
          New Review
        </Link>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center py-14 text-sm text-[#475569]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#4F46E5]" />
            Loading documents...
          </div>
        ) : docs.length === 0 ? (
          <div className="py-14 text-center text-sm text-[#475569]">
            No documents yet.{" "}
            <Link href="/" className="font-medium text-[#4F46E5] hover:underline">
              Upload your first document
            </Link>
            .
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase tracking-wider text-[#475569]">
                <tr>
                  <th className="px-5 py-3">Document</th>
                  <th className="px-5 py-3">Size</th>
                  <th className="px-5 py-3">Uploaded</th>
                  <th className="px-5 py-3">Reviews</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3.5 font-medium text-[#0F172A]">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-[#4F46E5]" />
                        <span className="truncate max-w-xs">{doc.filename}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-[#475569]">
                      {formatBytes(doc.sizeBytes)}
                    </td>
                    <td className="px-5 py-3.5 text-[#475569]">
                      {formatDate(doc.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-[#475569]">
                      {doc.reviewCount}
                      {doc.latestReview && (
                        <span className="ml-2 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                          {doc.latestReview.status}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {doc.latestReview && (
                          <Link
                            href={`/reviews/${doc.latestReview.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#4F46E5] hover:bg-[#EEF2FF]"
                          >
                            Open
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="rounded-md p-1.5 text-[#475569] hover:bg-red-50 hover:text-[#B91C1C]"
                          title="Delete document"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
