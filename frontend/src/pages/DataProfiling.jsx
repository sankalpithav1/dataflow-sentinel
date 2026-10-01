import React, { useEffect, useState } from "react";
import {
  BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { PageHeader } from "../components/Layout";
import { DatasetPicker } from "../components/DatasetPicker";
import { EmptyState } from "../components/EmptyState";
import { SeverityBadge } from "../components/badges";
import { DataTable } from "../components/DataTable";
import { api } from "../lib/apiClient";
import { fmtNum, fmtPct } from "../lib/format";
import { useApp } from "../context/AppContext";
import { Loader2, Table2, Columns3, CopyX, AlertTriangle, FileWarning } from "lucide-react";

const PIE_COLORS = ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#06b6d4", "#ef4444"];

export default function DataProfiling() {
  const { activeDatasetId } = useApp();
  const [prof, setProf] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeDatasetId) { setProf(null); return; }
    setLoading(true);
    api.profile(activeDatasetId).then(setProf).finally(() => setLoading(false));
  }, [activeDatasetId]);

  return (
    <div>
      <PageHeader title="Data Profiling" subtitle="Automated column statistics, type inference and anomaly detection">
        <DatasetPicker />
      </PageHeader>

      {!activeDatasetId ? (
        <EmptyState message="Select or load a dataset from Data Ingestion to profile its columns and quality." />
      ) : loading || !prof ? (
        <div className="py-20 flex justify-center text-slate-400"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            {[
              ["Total Rows", fmtNum(prof.summary.total_rows), Table2, "text-blue-600 bg-blue-50"],
              ["Total Columns", prof.summary.total_columns, Columns3, "text-indigo-600 bg-indigo-50"],
              ["Duplicate Rows", fmtNum(prof.summary.duplicate_rows), CopyX, "text-amber-600 bg-amber-50"],
              ["Missing Values", fmtNum(prof.summary.missing_values), FileWarning, "text-red-600 bg-red-50"],
              ["Anomalies", fmtNum(prof.summary.anomalies), AlertTriangle, "text-orange-600 bg-orange-50"],
            ].map(([l, v, Icon, cls]) => (
              <div key={l} className="bg-white p-4 rounded-lg border border-slate-200 shadow-sm" data-testid={`profile-stat-${l.toLowerCase().replace(/\s+/g, "-")}`}>
                <div className={`h-9 w-9 rounded-lg flex items-center justify-center mb-2 ${cls}`}><Icon className="h-5 w-5" /></div>
                <div className="text-2xl font-bold font-display text-slate-900">{v}</div>
                <div className="text-xs text-slate-500">{l}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-semibold text-slate-900 mb-4">Null Distribution (%)</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={prof.charts.null_distribution} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#94a3b8" }} unit="%" />
                  <YAxis type="category" dataKey="column" width={90} tick={{ fontSize: 10, fill: "#64748b" }} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
                  <Bar dataKey="null_pct" name="Null %" fill="#f97316" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-semibold text-slate-900 mb-4">Data Type Distribution</h3>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={prof.charts.type_distribution} dataKey="count" nameKey="type" cx="50%" cy="50%" outerRadius={75} label={(e) => e.type}>
                    {prof.charts.type_distribution.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-semibold text-slate-900 mb-4">Duplicate Records</h3>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={prof.charts.duplicate} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={75} label={(e) => fmtNum(e.value)}>
                    <Cell fill="#10b981" /><Cell fill="#ef4444" />
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {prof.charts.numeric_distribution.length > 0 && (
            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm mb-6">
              <h3 className="font-display font-semibold text-slate-900 mb-4">Numeric Distribution (min / avg / max)</h3>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={prof.charts.numeric_distribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="column" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="min" name="Min" fill="#93c5fd" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="avg" name="Avg" fill="#2563eb" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="max" name="Max" fill="#1e3a8a" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
            <h3 className="font-display font-semibold text-slate-900 mb-4">Column Profile</h3>
            <DataTable
              testid="column-profile-table"
              data={prof.columns}
              searchKeys={["column"]}
              searchPlaceholder="Search columns..."
              pageSize={15}
              columns={[
                { key: "column", label: "Column", sortable: true, render: (c) => <span className="font-mono font-medium text-slate-900">{c.column}</span> },
                { key: "data_type", label: "Data Type", sortable: true, render: (c) => <span className="font-mono text-xs text-blue-600">{c.data_type}</span> },
                { key: "null_pct", label: "Null %", sortable: true, render: (c) => fmtPct(c.null_pct, 2) },
                { key: "unique_count", label: "Unique", sortable: true, render: (c) => fmtNum(c.unique_count) },
                { key: "min", label: "Min", render: (c) => c.min_date ?? (c.min ?? "—") },
                { key: "max", label: "Max", render: (c) => c.max_date ?? (c.max ?? "—") },
                { key: "avg", label: "Avg", render: (c) => c.avg ?? "—" },
                { key: "quality", label: "Quality", sortable: true, render: (c) => <SeverityBadge severity={c.quality} /> },
              ]}
            />
          </div>
        </>
      )}
    </div>
  );
}
