import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, UploadCloud, BarChart3, Workflow, ShieldCheck,
  Activity, Database, History, Play, Upload, Sparkles, Loader2, Cloud,
} from "lucide-react";
import { Button } from "./ui/button";
import { useApp } from "../context/AppContext";
import { api, apiError } from "../lib/apiClient";
import { toast } from "sonner";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/ingestion", label: "Data Ingestion", icon: UploadCloud },
  { to: "/profiling", label: "Data Profiling", icon: BarChart3 },
  { to: "/etl", label: "ETL Pipeline", icon: Workflow },
  { to: "/quality", label: "Data Quality", icon: ShieldCheck },
  { to: "/monitor", label: "Pipeline Monitor", icon: Activity },
  { to: "/bigquery", label: "BigQuery SQL", icon: Database },
  { to: "/runs", label: "Pipeline Runs", icon: History },
];

export function Layout({ children }) {
  const { setActiveDatasetId, bqStatus } = useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);

  const runDemo = async () => {
    setBusy("demo");
    try {
      const res = await api.demoRun();
      setActiveDatasetId(res.dataset.id);
      const r = res.run;
      toast.success("Demo pipeline completed successfully.", {
        description: `${r.output_records.toLocaleString()} curated · ${r.rejected_records.toLocaleString()} rejected · quality ${r.quality_score}%`,
      });
      navigate(`/monitor?run=${r.id}`);
    } catch (e) {
      toast.error("Demo pipeline failed", { description: apiError(e) });
    } finally {
      setBusy(null);
    }
  };

  const interviewDemo = async () => {
    setBusy("interview");
    try {
      const res = await api.interviewDemo();
      setActiveDatasetId(res.dataset.id);
      const r = res.run;
      toast.success("Interview demo ready — Event Orders processed.", {
        description: `10,000 input · ${r.output_records.toLocaleString()} output · quality ${r.quality_score}%`,
      });
      navigate(`/monitor?run=${r.id}`);
    } catch (e) {
      toast.error("Interview demo failed", { description: apiError(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 bg-[#0B192C] text-slate-300 flex flex-col fixed inset-y-0 left-0 z-30">
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Workflow className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="font-display font-extrabold text-white text-base leading-tight">DataFlow Sentinel</h1>
              <p className="text-[11px] text-slate-400 leading-tight">BigQuery ETL & Data Quality</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors ${
                    isActive
                      ? "bg-[#1E3E62] text-white font-medium border-l-4 border-blue-500 pl-2"
                      : "hover:bg-slate-800/60 hover:text-white border-l-4 border-transparent pl-2"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <div className="bg-[#1E293B] border border-slate-700 rounded-md p-3">
            <div className="flex items-center gap-2 mb-1">
              <Cloud className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-[11px] font-mono text-emerald-400 font-semibold">Environment</span>
            </div>
            <p className="text-xs font-mono text-slate-300">Demo / BigQuery-ready</p>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 ml-64 flex flex-col min-w-0">
        <header className="h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between px-6 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${bqStatus.mode === "connected" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>
              <span className={`h-2 w-2 rounded-full ${bqStatus.mode === "connected" ? "bg-emerald-500" : "bg-slate-400"}`} />
              {bqStatus.message}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <Button onClick={runDemo} disabled={!!busy} data-testid="run-demo-pipeline-btn" className="bg-blue-600 hover:bg-blue-700 text-white">
              {busy === "demo" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              <span className="ml-1.5">Run Demo Pipeline</span>
            </Button>
            <Button variant="outline" onClick={() => navigate("/ingestion")} data-testid="upload-dataset-btn" className="border-slate-300">
              <Upload className="h-4 w-4" /><span className="ml-1.5">Upload Dataset</span>
            </Button>
            <Button onClick={interviewDemo} disabled={!!busy} data-testid="interview-demo-btn" className="bg-[#0B192C] hover:bg-[#1E3E62] text-white">
              {busy === "interview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span className="ml-1.5">Interview Demo</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1600px] w-full">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}
