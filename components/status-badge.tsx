import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ShieldAlert,
} from "lucide-react";

export function StatusBadge({
  status,
  verified,
}: {
  status: string;
  verified: boolean;
}) {
  if (!verified) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#E2E8F0] px-2.5 py-0.5 text-xs font-medium text-[#475569]">
        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        Unverified
      </span>
    );
  }

  if (status === "pass") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-medium text-[#15803D]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Pass
      </span>
    );
  }

  if (status === "flag") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-medium text-[#B45309]">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        Flag
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2.5 py-0.5 text-xs font-medium text-[#B91C1C]">
      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
      Missing
    </span>
  );
}

export function SeverityPill({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    critical: "bg-red-50 text-red-700 border-red-200",
    high: "bg-amber-50 text-amber-800 border-amber-200",
    medium: "bg-slate-100 text-slate-700 border-slate-200",
    low: "bg-slate-50 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
        styles[severity] ?? styles.medium
      }`}
    >
      {severity}
    </span>
  );
}
