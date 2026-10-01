import React from "react";
import { CheckCircle2, AlertTriangle, XCircle, Loader2, ShieldCheck } from "lucide-react";

const STATUS = {
  SUCCESS: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", icon: CheckCircle2, label: "Success" },
  WARNING: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", icon: AlertTriangle, label: "Warning" },
  FAILED: { bg: "bg-red-50", text: "text-red-700", border: "border-red-200", icon: XCircle, label: "Failed" },
  RUNNING: { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200", icon: Loader2, label: "Running" },
};

const SEVERITY = {
  Critical: { bg: "bg-red-50", text: "text-red-700", border: "border-red-200", icon: XCircle },
  Warning: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", icon: AlertTriangle },
  Healthy: { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", icon: CheckCircle2 },
};

export function StatusBadge({ status, testid }) {
  const s = STATUS[status] || STATUS.RUNNING;
  const Icon = s.icon;
  return (
    <span data-testid={testid} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold uppercase tracking-wider border ${s.bg} ${s.text} ${s.border}`}>
      <Icon className={`h-3.5 w-3.5 ${status === "RUNNING" ? "animate-spin" : ""}`} />
      {s.label}
    </span>
  );
}

export function SeverityBadge({ severity, testid }) {
  const s = SEVERITY[severity] || SEVERITY.Healthy;
  const Icon = s.icon;
  return (
    <span data-testid={testid} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${s.bg} ${s.text} ${s.border}`}>
      <Icon className="h-3.5 w-3.5" />
      {severity}
    </span>
  );
}

export function QualityBadge({ level, score }) {
  const map = {
    Excellent: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Warning: "bg-amber-50 text-amber-700 border-amber-200",
    Critical: "bg-red-50 text-red-700 border-red-200",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${map[level] || map.Warning}`}>
      <ShieldCheck className="h-3.5 w-3.5" />
      {level}{score !== undefined ? ` · ${score}%` : ""}
    </span>
  );
}

export function StatusPill({ status }) {
  const s = STATUS[status] || STATUS.RUNNING;
  return <span className={`inline-block h-2 w-2 rounded-full ${s.text.replace("text", "bg")}`} />;
}
