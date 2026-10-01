import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Button } from "./ui/button";
import { StatusBadge, SeverityBadge, QualityBadge } from "./badges";
import { api, triggerDownload } from "../lib/apiClient";
import { fmtNum, fmtDate, fmtDuration } from "../lib/format";
import { fmtPct } from "../lib/format";
import {
  CheckCircle2, Download, FileText, Gauge, AlertOctagon, Lightbulb, ArrowDown, Loader2,
} from "lucide-react";

function Stat({ label, value, accent }) {
  return (
    <div className="bg-slate-50 rounded-lg border border-slate-200 p-3">
      <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">{label}</div>
      <div className={`text-lg font-bold mt-0.5 ${accent || "text-slate-900"}`}>{value}</div>
    </div>
  );
}

export function RunDetailDialog({ runId, open, onClose }) {
  const [run, setRun] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && runId) {
      setLoading(true);
      api.run(runId).then(setRun).finally(() => setLoading(false));
    } else {
      setRun(null);
    }
  }, [open, runId]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-white" data-testid="run-detail-dialog">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-3">
            {run ? <>Pipeline Run {run.id}<StatusBadge status={run.status} /></> : "Pipeline Run"}
          </DialogTitle>
          <DialogDescription className="sr-only">Detailed stage-level execution, validation failures and optimization suggestions for this pipeline run.</DialogDescription>
        </DialogHeader>

        {loading || !run ? (
          <div className="py-16 flex justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600">
              <span><strong className="text-slate-900">{run.pipeline_name}</strong></span>
              <span>Dataset: <span className="font-mono">{run.dataset_name}</span></span>
              <span>{fmtDate(run.started_at)}</span>
              <QualityBadge level={run.quality_level} score={run.quality_score} />
            </div>

            {run.diagnostic && (
              <div className={`rounded-lg border p-3 flex items-start gap-2.5 text-sm ${run.status === "FAILED" ? "bg-red-50 border-red-200 text-red-800" : "bg-amber-50 border-amber-200 text-amber-800"}`}>
                <AlertOctagon className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{run.diagnostic}</span>
              </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Input" value={fmtNum(run.input_records)} />
              <Stat label="Output" value={fmtNum(run.output_records)} accent="text-emerald-600" />
              <Stat label="Rejected" value={fmtNum(run.rejected_records)} accent="text-red-600" />
              <Stat label="Duplicates" value={fmtNum(run.duplicate_records)} accent="text-amber-600" />
              <Stat label="Duration" value={fmtDuration(run.duration)} />
              <Stat label="Throughput" value={`${fmtNum(run.throughput)} rec/s`} />
              <Stat label="Transforms" value={fmtNum(run.transformation_count)} />
              <Stat label="Quality" value={`${run.quality_score}%`} accent="text-blue-600" />
            </div>

            {/* Stages */}
            <div>
              <h4 className="font-display font-semibold text-slate-900 mb-3 flex items-center gap-2"><Gauge className="h-4 w-4 text-blue-600" />Pipeline Stages</h4>
              <div className="space-y-2">
                {run.stages.map((s, i) => (
                  <div key={i} className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5" data-testid={`stage-${s.stage.toLowerCase()}`}>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span className="font-medium text-slate-900 w-32">{s.stage}</span>
                    <span className="text-xs text-slate-500 flex-1">{s.message}</span>
                    <div className="flex items-center gap-4 text-xs text-slate-600 font-mono">
                      <span>in {fmtNum(s.records_in)}</span>
                      <ArrowDown className="h-3 w-3 text-slate-300" />
                      <span>out {fmtNum(s.records_out)}</span>
                      {s.records_rejected > 0 && <span className="text-red-600">−{fmtNum(s.records_rejected)}</span>}
                      <span className="text-slate-400">{s.duration_ms} ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Rejection reasons */}
            {run.rejection_reason_counts?.length > 0 && (
              <div>
                <h4 className="font-display font-semibold text-slate-900 mb-3">Rejection Reasons</h4>
                <div className="flex flex-wrap gap-2">
                  {run.rejection_reason_counts.map((r) => (
                    <span key={r.reason} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs font-mono">
                      {r.reason}<span className="font-bold">{fmtNum(r.count)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Validation failures */}
            {run.quality_issues?.length > 0 && (
              <div>
                <h4 className="font-display font-semibold text-slate-900 mb-3">Validation Failures</h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-slate-50 text-slate-600">
                      <th className="text-left px-4 py-2 font-semibold">Rule</th>
                      <th className="text-left px-4 py-2 font-semibold">Column</th>
                      <th className="text-right px-4 py-2 font-semibold">Failed</th>
                      <th className="text-right px-4 py-2 font-semibold">Rate</th>
                      <th className="text-left px-4 py-2 font-semibold">Severity</th>
                    </tr></thead>
                    <tbody>
                      {run.quality_issues.filter((q) => q.records_failed > 0).map((q) => (
                        <tr key={q.id} className="border-t border-slate-100">
                          <td className="px-4 py-2 font-medium text-slate-800">{q.rule}</td>
                          <td className="px-4 py-2 font-mono text-slate-600">{q.column}</td>
                          <td className="px-4 py-2 text-right">{fmtNum(q.records_failed)}</td>
                          <td className="px-4 py-2 text-right">{fmtPct(q.failure_pct)}</td>
                          <td className="px-4 py-2"><SeverityBadge severity={q.severity} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Optimization */}
            {run.optimization_suggestions?.length > 0 && (
              <div>
                <h4 className="font-display font-semibold text-slate-900 mb-3 flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-500" />Optimization Suggestions</h4>
                <div className="space-y-2">
                  {run.optimization_suggestions.map((o, i) => (
                    <div key={i} className="bg-amber-50/50 border border-amber-200 rounded-lg p-3" data-testid={`optimization-${i}`}>
                      <div className="font-semibold text-slate-900 text-sm">{o.issue}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{o.why}</div>
                      <div className="text-xs text-amber-700 mt-1 font-medium">→ {o.action}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
              <Button variant="outline" onClick={() => triggerDownload(`/runs/${run.id}/export/clean`)} data-testid="export-clean-btn">
                <Download className="h-4 w-4" /><span className="ml-1.5">Clean Data</span>
              </Button>
              <Button variant="outline" onClick={() => triggerDownload(`/runs/${run.id}/export/rejected`)} data-testid="export-rejected-btn">
                <Download className="h-4 w-4" /><span className="ml-1.5">Rejected Data</span>
              </Button>
              <Button variant="outline" onClick={() => triggerDownload(`/runs/${run.id}/report`)} data-testid="download-report-btn">
                <FileText className="h-4 w-4" /><span className="ml-1.5">Run Report</span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
