import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import {
  Workflow, CheckCircle2, XCircle, Database, ShieldCheck, Ban, ArrowRight,
  FileStack, Layers, SearchCheck, Wand2, Copy, Boxes, BarChartBig, Loader2,
} from "lucide-react";
import { PageHeader } from "../components/Layout";
import { StatusBadge, SeverityBadge } from "../components/badges";
import { DataTable } from "../components/DataTable";
import { api } from "../lib/apiClient";
import { fmtNum, fmtPct, fmtDate, fmtDuration } from "../lib/format";
import { useApp } from "../context/AppContext";

const KPI = [
  { key: "pipelines", label: "Pipelines", icon: Workflow, color: "text-blue-600", bg: "bg-blue-50" },
  { key: "successful_runs", label: "Successful Runs", icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
  { key: "failed_runs", label: "Failed Runs", icon: XCircle, color: "text-red-600", bg: "bg-red-50" },
  { key: "records_processed", label: "Records Processed", icon: Database, color: "text-indigo-600", bg: "bg-indigo-50" },
  { key: "data_quality_score", label: "Data Quality Score", icon: ShieldCheck, color: "text-cyan-600", bg: "bg-cyan-50", pct: true },
  { key: "records_rejected", label: "Records Rejected", icon: Ban, color: "text-amber-600", bg: "bg-amber-50" },
];

const ARCH = [
  { label: "Source Files", sub: "CSV / JSON", icon: FileStack, svc: "GCS" },
  { label: "Raw / Landing", sub: "Staging", icon: Layers, svc: "GCS" },
  { label: "Validation", sub: "Quality rules", icon: SearchCheck, svc: "Dataflow / ETL" },
  { label: "Transformation", sub: "Cleanse", icon: Wand2, svc: "Dataflow / ETL" },
  { label: "Deduplication", sub: "Key dedup", icon: Copy, svc: "Dataflow / ETL" },
  { label: "Curated", sub: "Conformed", icon: Boxes, svc: "BigQuery" },
  { label: "BigQuery", sub: "Warehouse", icon: Database, svc: "BigQuery" },
  { label: "Reporting", sub: "Analytics", icon: BarChartBig, svc: "Looker" },
];

export default function Overview() {
  const [data, setData] = useState(null);
  const navigate = useNavigate();
  const { setActiveDatasetId } = useApp();

  const load = () => api.overview().then(setData).catch(() => {});
  useEffect(() => { load(); }, []);

  if (!data) return <div className="py-20 flex justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const k = data.kpis;

  return (
    <div>
      <PageHeader title="Overview" subtitle="BigQuery ETL & Data Quality Control Center — platform health at a glance" />

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
        {KPI.map((kpi) => {
          const Icon = kpi.icon;
          const val = k[kpi.key];
          return (
            <div key={kpi.key} className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm hover:shadow-md transition-shadow" data-testid={`kpi-${kpi.key}`}>
              <div className={`h-9 w-9 rounded-lg ${kpi.bg} flex items-center justify-center mb-3`}>
                <Icon className={`h-5 w-5 ${kpi.color}`} />
              </div>
              <div className="text-2xl font-bold font-display text-slate-900">{kpi.pct ? fmtPct(val) : fmtNum(val)}</div>
              <div className="text-xs text-slate-500 mt-0.5">{kpi.label}</div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <h3 className="font-display font-semibold text-slate-900 mb-1">Pipeline Health</h3>
          <p className="text-xs text-slate-500 mb-4">Execution outcome over the last {data.pipeline_health.length} runs</p>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.pipeline_health} barGap={2}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#94a3b8" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} />
              <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="success" name="Success" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
              <Bar dataKey="warning" name="Warning" stackId="a" fill="#f59e0b" />
              <Bar dataKey="failed" name="Failed" stackId="a" fill="#ef4444" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <h3 className="font-display font-semibold text-slate-900 mb-1">Data Quality Trend</h3>
          <p className="text-xs text-slate-500 mb-4">Quality score over recent executions</p>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={data.quality_trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <YAxis domain={[80, 100]} tick={{ fontSize: 11, fill: "#94a3b8" }} unit="%" />
              <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
              <Line type="monotone" dataKey="score" name="Quality Score" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3, fill: "#2563eb" }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Architecture */}
      <div className="bg-[#0B192C] rounded-xl border border-slate-800 p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display font-semibold text-white">Data Architecture</h3>
          <span className="text-[11px] font-mono text-emerald-400 px-2 py-1 rounded border border-slate-700 bg-slate-800/50">Conceptual · Demo Mode</span>
        </div>
        <div className="flex items-stretch gap-1 overflow-x-auto pb-2">
          {ARCH.map((a, i) => {
            const Icon = a.icon;
            return (
              <React.Fragment key={a.label}>
                <div className="flex flex-col items-center text-center min-w-[96px] shrink-0">
                  <div className="h-11 w-11 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center mb-2">
                    <Icon className="h-5 w-5 text-blue-400" />
                  </div>
                  <div className="text-xs font-medium text-white leading-tight">{a.label}</div>
                  <div className="text-[10px] text-slate-400">{a.sub}</div>
                  <div className="text-[9px] font-mono text-emerald-400/80 mt-1">{a.svc}</div>
                </div>
                {i < ARCH.length - 1 && <div className="flex items-center shrink-0"><ArrowRight className="h-4 w-4 text-slate-600" /></div>}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Recent runs + Quality issues */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <h3 className="font-display font-semibold text-slate-900 mb-4">Recent Pipeline Runs</h3>
          <DataTable
            testid="recent-runs-table"
            data={data.recent_runs}
            pageSize={6}
            columns={[
              { key: "pipeline", label: "Pipeline", render: (r) => <span className="font-medium text-slate-900">{r.pipeline}</span> },
              { key: "dataset", label: "Dataset", render: (r) => <span className="font-mono text-xs text-slate-600">{r.dataset}</span> },
              { key: "started", label: "Started", render: (r) => fmtDate(r.started) },
              { key: "duration", label: "Duration", render: (r) => fmtDuration(r.duration) },
              { key: "records", label: "Records", render: (r) => fmtNum(r.records) },
              { key: "quality_score", label: "Quality", render: (r) => `${r.quality_score}%` },
              { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
            ]}
            onRowClick={(r) => navigate(`/monitor?run=${r.id}`)}
          />
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
          <h3 className="font-display font-semibold text-slate-900 mb-4">Data Quality Issues</h3>
          <div className="space-y-2.5" data-testid="quality-issues-list">
            {data.quality_issues.length === 0 && <p className="text-sm text-slate-400">No issues detected.</p>}
            {data.quality_issues.map((q, i) => (
              <div key={i} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate">{q.issue_type}</div>
                  <div className="text-xs text-slate-500 font-mono truncate">{q.column} · {fmtNum(q.affected_records)} records</div>
                </div>
                <SeverityBadge severity={q.severity} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
