import React, { useEffect, useState } from "react";
import { PageHeader } from "../components/Layout";
import { DataTable } from "../components/DataTable";
import { StatusBadge } from "../components/badges";
import { RunDetailDialog } from "../components/RunDetailDialog";
import { Button } from "../components/ui/button";
import { api, triggerDownload } from "../lib/apiClient";
import { fmtNum, fmtDate, fmtDuration } from "../lib/format";
import { toast } from "sonner";
import { Loader2, Eye, FileText } from "lucide-react";

export default function PipelineRuns() {
  const [runs, setRuns] = useState(null);
  const [openRun, setOpenRun] = useState(null);

  useEffect(() => { api.runs().then(setRuns); }, []);

  const downloadReport = (id) => { triggerDownload(`/runs/${id}/report`); toast.success("Downloading pipeline run report"); };

  return (
    <div>
      <PageHeader title="Pipeline Runs" subtitle="Complete execution history with downloadable reports" />

      {!runs ? (
        <div className="py-20 flex justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <DataTable
            testid="runs-history-table"
            data={runs}
            searchKeys={["id", "pipeline_name", "dataset_name"]}
            searchPlaceholder="Search runs..."
            pageSize={12}
            initialSort={{ key: "started_at", dir: "desc" }}
            columns={[
              { key: "id", label: "Run ID", sortable: true, render: (r) => <span className="font-mono text-xs font-medium text-blue-700">{r.id}</span> },
              { key: "started_at", label: "Timestamp", sortable: true, render: (r) => fmtDate(r.started_at) },
              { key: "pipeline_name", label: "Pipeline", sortable: true, render: (r) => <span className="font-medium text-slate-900">{r.pipeline_name}</span> },
              { key: "dataset_name", label: "Dataset", sortable: true, render: (r) => <span className="font-mono text-xs text-slate-600">{r.dataset_name}</span> },
              { key: "input_records", label: "Input", sortable: true, render: (r) => fmtNum(r.input_records) },
              { key: "output_records", label: "Output", sortable: true, render: (r) => fmtNum(r.output_records) },
              { key: "rejected_records", label: "Rejected", sortable: true, render: (r) => fmtNum(r.rejected_records) },
              { key: "quality_score", label: "Quality", sortable: true, render: (r) => `${r.quality_score}%` },
              { key: "duration", label: "Duration", sortable: true, render: (r) => fmtDuration(r.duration) },
              { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge status={r.status} /> },
              { key: "actions", label: "", render: (r) => (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => setOpenRun(r.id)} data-testid={`view-run-${r.id}`}><Eye className="h-3.5 w-3.5" /><span className="ml-1">Details</span></Button>
                  <Button size="sm" variant="ghost" onClick={() => downloadReport(r.id)} data-testid={`report-run-${r.id}`}><FileText className="h-3.5 w-3.5" /><span className="ml-1">Report</span></Button>
                </div>) },
            ]}
          />
        </div>
      )}

      <RunDetailDialog runId={openRun} open={!!openRun} onClose={() => setOpenRun(null)} />
    </div>
  );
}
