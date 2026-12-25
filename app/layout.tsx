import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Source_Serif_4 } from "next/font/google";
import { ShieldCheck, FileStack, ListChecks } from "lucide-react";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ClauseCheck — Verifiable Compliance Document Reviewer",
  description:
    "Upload a contract or policy, choose a checklist, and review deterministically verified findings with click-to-highlight citations.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${inter.variable} ${sourceSerif.variable}`}>
      <body className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
        <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold text-[#0F172A] hover:opacity-90"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4F46E5] text-white">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <span className="text-base tracking-tight">ClauseCheck</span>
              <span className="hidden sm:inline rounded-full bg-[#EEF2FF] px-2 py-0.5 text-[11px] font-medium text-[#4F46E5]">
                Verified Citations
              </span>
            </Link>

            <nav className="flex items-center gap-4 text-sm font-medium text-[#475569]">
              <Link
                href="/"
                className="transition-colors hover:text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded px-1.5 py-1"
              >
                New Review
              </Link>
              <Link
                href="/rules"
                className="flex items-center gap-1.5 transition-colors hover:text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded px-1.5 py-1"
              >
                <ListChecks className="h-4 w-4" />
                Custom Rules
              </Link>
              <Link
                href="/documents"
                className="flex items-center gap-1.5 transition-colors hover:text-[#0F172A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] rounded px-1.5 py-1"
              >
                <FileStack className="h-4 w-4" />
                Documents
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="border-t border-[#E2E8F0] bg-white py-4 text-center text-xs text-[#475569]">
          <div className="mx-auto max-w-7xl px-4">
            This tool assists first-pass compliance review and does not provide legal advice.
            Always verify findings with qualified legal counsel.
          </div>
        </footer>
      </body>
    </html>
  );
}
