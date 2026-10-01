import React, { useEffect, useState } from "react";
import { PageHeader } from "../components/Layout";
import { DatasetPicker } from "../components/DatasetPicker";
import { EmptyState } from "../components/EmptyState";
import { SeverityBadge, QualityBadge } from "../components/badges";
import { DataTable } from "../components/DataTable";
import { Button } from "../components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../components/ui/dialog";
import { api, triggerDownload } from "../lib/apiClient";
import { fmtNum, fmtPct } from "../lib/format";
import { useApp } from "../context/AppContext";
import { toast } from "sonner";
import { Loader2, Eye, Download, ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";

export default function DataQuality() {
  const { activeDatasetId } = useApp();
  const [q, setQ] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sevFilter, setSevFilter] = useState("all");
  const [issue, setIssue] = useState(null);
  const [failed, setFailed] = useState(null);
  const [failedLoading, setFailedLoading] = useState(false);

  useEffect(() => {
    if (!activeDatasetId) { setQ(null); return; }
    setLoading(true);
    api.quality(activeDatasetId).then(setQ).finally(() => setLoading(false));
  }, [activeDatasetId]);

  const openIssue = async (rule) => {
    setIssue(rule); setFailed(null); setFailedLoading(true);
    try {
      const res = await api.failedRecords(activeDatasetId, rule.id);
      setFailed(res);
    } finally { setFailedLoading(false); }
  };

  const exportFailed = (ruleId) => {
    triggerDownload(`/datasets/${activeDatasetId}/quality/${encodeURIComponent(ruleId)}/export`);
    toast.success("Downloading rejected records");
  };

  const rules = (q?.rules || []).filter((r) => sevFilter === "all" || r.severity === sevFilter);

  return (
    <div>
      <PageHeader title="Data Quality" subtitle="Automated validation rules, quality scoring and failed-record inspection">
        <DatasetPicker />
      </PageHeader>

      {!activeDatasetId ? (
        <EmptyState message="Select or load a dataset to run the data-quality engine." />
      ) : loading || !q ? (
        <div className="py-20 flex justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-[#0B192C] rounded-lg p-5 shadow-sm md:col-span-1 flex flex-col justify-center" data-testid="quality-score-card">
              <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold mb-1">Data Quality Score</div>
              <div className="text-4xl font-bold font-display text-white">{q.quality_score}%</div>
              <div className="mt-2"><QualityBadge level={q.quality_level} /></div>
              <div className="text-[11px] text-slate-400 mt-2 font-mono">{fmtNum(q.total_failed)} / {fmtNum(q.total_records)} records flagged</div>
            </div>
            {[
              ["Critical", q.severity_counts.Critical, ShieldX, "text-red-600 bg-red-50"],
              ["Warning", q.severity_counts.Warning, ShieldAlert, "text-amber-600 bg-amber-50"],
              ["Passing", q.severity_counts.Healthy, ShieldCheck, "text-emerald-600 bg-emerald-50"],
            ].map(([l, v, Icon, cls]) => (
              <div key={l} className="bg-white p-5 rounded-lg border border-slate-200 shadow-sm">
                <div className={`h-9 w-9 rounded-lg flex items-center justify-center mb-3 ${cls}`}><Icon className="h-5 w-5" /></div>
                <div className="text-3xl font-bold font-display text-slate-900">{v}</div>
                <div className="text-xs text-slate-500">{l} rules</div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
            <h3 className="font-display font-semibold text-slate-900 mb-4">Validation Rules</h3>
            <DataTable
              testid="quality-rules-table"
              data={rules}
              searchKeys={["rule", "column"]}
              searchPlaceholder="Search rules or columns..."
              pageSize={12}
              toolbar={
                <Select value={sevFilter} onValueChange={setSevFilter}>
                  <SelectTrigger className="w-[160px] bg-white" data-testid="severity-filter"><SelectValue /></SelectTrigger>
                  <SelectContent className="bg-white">
                    <SelectItem value="all">All severities</SelectItem>
                    <SelectItem value="Critical">Critical</SelectItem>
                    <SelectItem value="Warning">Warning</SelectItem>
                    <SelectItem value="Healthy">Healthy</SelectItem>
                  </SelectContent>
                </Select>
              }
              columns={[
                { key: "rule", label: "Rule", sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.rule}</span> },
                { key: "column", label: "Column", sortable: true, render: (r) => <span className="font-mono text-xs text-slate-600">{r.column}</span> },
                { key: "records_checked", label: "Checked", sortable: true, render: (r) => fmtNum(r.records_checked) },
                { key: "records_failed", label: "Failed", sortable: true, render: (r) => <span className={r.records_failed ? "text-red-600 font-semibold" : "text-slate-500"}>{fmtNum(r.records_failed)}</span> },
                { key: "failure_pct", label: "Failure %", sortable: true, render: (r) => fmtPct(r.failure_pct, 2) },
                { key: "severity", label: "Severity", sortable: true, render: (r) => <SeverityBadge severity={r.severity} /> },
                { key: "status", label: "Status", render: (r) => <span className={`text-xs font-semibold ${r.status === "PASS" ? "text-emerald-600" : "text-red-600"}`}>{r.status}</span> },
                { key: "actions", label: "", render: (r) => r.records_failed > 0 ? (
                  <Button size="sm" variant="outline" onClick={() => openIssue(r)} data-testid={`view-failed-${r.id}`}><Eye className="h-3.5 w-3.5" /><span className="ml-1">View</span></Button>
                ) : null },
              ]}
            />
          </div>
        </>
      )}

      {/* Issue detail dialog */}
      <Dialog open={!!issue} onOpenChange={(o) => !o && setIssue(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-white" data-testid="issue-detail-dialog">
          {issue && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display flex items-center gap-3">{issue.rule}<SeverityBadge severity={issue.severity} /></DialogTitle>
                <DialogDescription className="sr-only">Affected records and rule details for the {issue.rule} validation on column {issue.column}.</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                {[
                  ["Column", issue.column], ["Severity", issue.severity],
                  ["Failed Records", fmtNum(issue.records_failed)], ["Failure Rate", fmtPct(issue.failure_pct, 2)],
                ].map(([l, v]) => (
                  <div key={l} className="bg-slate-50 rounded-lg border border-slate-200 p-3">
                    <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">{l}</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">{v}</div>
                  </div>
                ))}
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-sm text-slate-700">
                <span className="font-semibold text-slate-900">Rule: </span>{issue.description}
                {issue.reason && <div className="mt-1 font-mono text-xs text-blue-700">Rejection reason: {issue.reason}</div>}
              </div>

              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-semibold text-slate-700">Affected Records {failed && `(showing ${failed.records.length} of ${fmtNum(failed.total)})`}</h4>
                <Button size="sm" variant="outline" onClick={() => exportFailed(issue.id)} data-testid="download-rejected-btn"><Download className="h-3.5 w-3.5" /><span className="ml-1.5">Download Rejected Records</span></Button>
              </div>

              {failedLoading ? (
                <div className="py-10 flex justify-center text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
              ) : failed && failed.records.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-80">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0"><tr className="bg-slate-50">
                      {Object.keys(failed.records[0]).filter((k) => k !== "_row_index").map((k) => (
                        <th key={k} className="text-left px-3 py-2 font-semibold text-slate-600 whitespace-nowrap border-b border-slate-200">{k}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {failed.records.map((r, i) => (
                        <tr key={i} className="border-b border-slate-100 last:border-0">
                          {Object.keys(failed.records[0]).filter((k) => k !== "_row_index").map((k) => (
                            <td key={k} className={`px-3 py-1.5 font-mono whitespace-nowrap ${(r[k] === "" || r[k] == null) ? "text-red-400 italic" : k === issue.column ? "text-red-600 font-semibold" : "text-slate-600"}`}>
                              {(r[k] === "" || r[k] == null) ? "null" : String(r[k])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-slate-400 py-6 text-center">No records to display.</p>}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
