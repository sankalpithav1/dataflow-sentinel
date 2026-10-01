import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { DataTable } from "../components/DataTable";
import { StatusBadge } from "../components/badges";
import { RunDetailDialog } from "../components/RunDetailDialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { api } from "../lib/apiClient";
import { fmtNum, fmtDate, fmtDuration } from "../lib/format";
import { Loader2 } from "lucide-react";

export default function PipelineMonitor() {
  const [runs, setRuns] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [openRun, setOpenRun] = useState(null);
  const [params, setParams] = useSearchParams();

  useEffect(() => { api.runs().then(setRuns); }, []);
  useEffect(() => {
    const r = params.get("run");
    if (r) setOpenRun(r);
  }, [params]);

  const closeRun = () => { setOpenRun(null); if (params.get("run")) { params.delete("run"); setParams(params, { replace: true }); } };

  const filtered = (runs || []).filter((r) => statusFilter === "all" || r.status === statusFilter);

  return (
    <div>
      <PageHeader title="Pipeline Monitor" subtitle="Monitor every pipeline execution with stage-level diagnostics and throughput" />

      {!runs ? (
        <div className="py-20 flex justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <DataTable
            testid="monitor-runs-table"
            data={filtered}
            searchKeys={["id", "pipeline_name", "dataset_name"]}
            searchPlaceholder="Search run ID, pipeline or dataset..."
            pageSize={12}
            initialSort={{ key: "started_at", dir: "desc" }}
            toolbar={
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px] bg-white" data-testid="status-filter"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="SUCCESS">Success</SelectItem>
                  <SelectItem value="WARNING">Warning</SelectItem>
                  <SelectItem value="FAILED">Failed</SelectItem>
                </SelectContent>
              </Select>
            }
            onRowClick={(r) => setOpenRun(r.id)}
            rowTestId={(r) => `monitor-run-${r.id}`}
            columns={[
              { key: "id", label: "Run ID", sortable: true, render: (r) => <span className="font-mono text-xs font-medium text-blue-700">{r.id}</span> },
              { key: "pipeline_name", label: "Pipeline", sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.pipeline_name}</span> },
              { key: "dataset_name", label: "Dataset", sortable: true, render: (r) => <span className="font-mono text-xs text-slate-600">{r.dataset_name}</span> },
              { key: "started_at", label: "Start", sortable: true, render: (r) => fmtDate(r.started_at) },
              { key: "duration", label: "Duration", sortable: true, render: (r) => fmtDuration(r.duration) },
              { key: "input_records", label: "Input", sortable: true, render: (r) => fmtNum(r.input_records) },
              { key: "output_records", label: "Output", sortable: true, render: (r) => fmtNum(r.output_records) },
              { key: "rejected_records", label: "Rejected", sortable: true, render: (r) => <span className={r.rejected_records ? "text-red-600" : "text-slate-500"}>{fmtNum(r.rejected_records)}</span> },
              { key: "quality_score", label: "Quality", sortable: true, render: (r) => `${r.quality_score}%` },
              { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge status={r.status} /> },
            ]}
          />
        </div>
      )}

      <RunDetailDialog runId={openRun} open={!!openRun} onClose={closeRun} />
    </div>
  );
}
