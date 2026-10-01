import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { DataTable } from "../components/DataTable";
import { Button } from "../components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";
import {
  UploadCloud, FileSpreadsheet, FileJson, Database, BarChart3, Trash2,
  AlertTriangle, ChevronDown, CheckCircle2, FileStack,
} from "lucide-react";
import { api, apiError } from "../lib/apiClient";
import { fmtNum, fmtDate } from "../lib/format";
import { useApp } from "../context/AppContext";
import { toast } from "sonner";

export default function DataIngestion() {
  const { activeDatasetId, setActiveDatasetId, activeDataset, setActiveDataset } = useApp();
  const [samples, setSamples] = useState([]);
  const [datasets, setDatasets] = useState([]);
  const [error, setError] = useState(null);
  const [showTech, setShowTech] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef();
  const navigate = useNavigate();

  const loadDatasets = () => api.datasets().then(setDatasets).catch(() => {});
  useEffect(() => {
    api.samples().then(setSamples).catch(() => {});
    loadDatasets();
  }, []);

  const applyDataset = async (id) => {
    setActiveDatasetId(id);
    const full = await api.dataset(id);
    setActiveDataset(full);
  };

  const loadSample = async (key, label) => {
    setBusy(true); setError(null);
    try {
      const ds = await api.loadSample(key);
      setActiveDatasetId(ds.id);
      setActiveDataset(ds);
      loadDatasets();
      toast.success(`Loaded sample: ${label}`, { description: `${fmtNum(ds.row_count)} rows · ${ds.column_count} columns` });
    } catch (e) { setError({ msg: apiError(e), tech: JSON.stringify(e?.response?.data || e.message) }); }
    finally { setBusy(false); }
  };

  const onUpload = async (file) => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const ds = await api.upload(file);
      setActiveDatasetId(ds.id);
      setActiveDataset(ds);
      loadDatasets();
      toast.success(`Uploaded ${ds.name}`, { description: `${fmtNum(ds.row_count)} rows · ${ds.column_count} columns` });
    } catch (e) { setError({ msg: apiError(e), tech: JSON.stringify(e?.response?.data || e.message) }); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const del = async (id) => {
    await api.deleteDataset(id);
    if (id === activeDatasetId) { setActiveDatasetId(null); setActiveDataset(null); }
    loadDatasets();
    toast.success("Dataset removed");
  };

  const sampleIcon = (key) => (key === "events" || key === "event_orders" ? FileJson : FileSpreadsheet);

  return (
    <div>
      <PageHeader title="Data Ingestion" subtitle="Upload CSV or JSON files, or load a built-in sample dataset" />

      {error && (
        <Alert className="mb-5 border-red-200 bg-red-50" data-testid="ingestion-error">
          <AlertTriangle className="h-4 w-4 text-red-600" />
          <AlertTitle className="text-red-800">Ingestion error</AlertTitle>
          <AlertDescription className="text-red-700">
            {error.msg}
            <button onClick={() => setShowTech((s) => !s)} className="ml-2 underline text-xs inline-flex items-center gap-1">
              Technical details <ChevronDown className={`h-3 w-3 transition-transform ${showTech ? "rotate-180" : ""}`} />
            </button>
            {showTech && <pre className="mt-2 text-[11px] bg-red-100 p-2 rounded font-mono overflow-x-auto">{error.tech}</pre>}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        {/* Upload */}
        <div className="lg:col-span-1">
          <div
            className="bg-white rounded-lg border-2 border-dashed border-slate-300 p-6 text-center hover:border-blue-400 transition-colors h-full flex flex-col items-center justify-center"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); onUpload(e.dataTransfer.files?.[0]); }}
            data-testid="upload-dropzone"
          >
            <div className="h-12 w-12 rounded-full bg-blue-50 flex items-center justify-center mb-3">
              <UploadCloud className="h-6 w-6 text-blue-600" />
            </div>
            <h3 className="font-display font-semibold text-slate-900">Upload Dataset</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">Drag & drop or browse · CSV / JSON · max 15 MB</p>
            <input ref={fileRef} type="file" accept=".csv,.json" className="hidden" onChange={(e) => onUpload(e.target.files?.[0])} data-testid="file-input" />
            <Button onClick={() => fileRef.current?.click()} disabled={busy} className="bg-blue-600 hover:bg-blue-700" data-testid="browse-file-btn">
              Browse Files
            </Button>
          </div>
        </div>

        {/* Samples */}
        <div className="lg:col-span-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-full">
            {samples.map((s) => {
              const Icon = sampleIcon(s.key);
              return (
                <div key={s.key} className="bg-white rounded-lg border border-slate-200 p-4 flex flex-col shadow-sm" data-testid={`sample-card-${s.key}`}>
                  <div className="flex items-center gap-2 mb-2">
                    <Icon className="h-5 w-5 text-blue-600" />
                    <span className="font-semibold text-slate-900 text-sm">{s.label}</span>
                  </div>
                  <p className="text-xs text-slate-500 flex-1">{s.description}</p>
                  <Button size="sm" variant="outline" className="mt-3 border-slate-300" disabled={busy} onClick={() => loadSample(s.key, s.label)} data-testid={`load-sample-${s.key}`}>
                    <Database className="h-3.5 w-3.5" /><span className="ml-1.5">Load Sample</span>
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Datasets list */}
      <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm mb-6">
        <h3 className="font-display font-semibold text-slate-900 mb-4 flex items-center gap-2"><FileStack className="h-4 w-4 text-slate-500" />Available Datasets</h3>
        <DataTable
          testid="datasets-table"
          data={datasets}
          searchKeys={["name"]}
          searchPlaceholder="Search datasets..."
          pageSize={6}
          columns={[
            { key: "name", label: "Name", sortable: true, render: (d) => (
              <span className="inline-flex items-center gap-2">
                {d.id === activeDatasetId && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                <span className="font-medium text-slate-900">{d.name}</span>
              </span>) },
            { key: "file_type", label: "Type", sortable: true, render: (d) => <span className="uppercase text-xs font-mono text-slate-500">{d.file_type}</span> },
            { key: "row_count", label: "Rows", sortable: true, render: (d) => fmtNum(d.row_count) },
            { key: "column_count", label: "Columns", sortable: true },
            { key: "source", label: "Source", render: (d) => <span className="text-xs capitalize text-slate-500">{d.source}</span> },
            { key: "created_at", label: "Created", sortable: true, render: (d) => fmtDate(d.created_at) },
            { key: "actions", label: "", render: (d) => (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => applyDataset(d.id)} data-testid={`use-dataset-${d.name}`}>Use</Button>
                <Button size="sm" variant="ghost" className="text-red-500 hover:text-red-600 hover:bg-red-50" onClick={() => del(d.id)} data-testid={`delete-dataset-${d.name}`}><Trash2 className="h-4 w-4" /></Button>
              </div>) },
          ]}
        />
      </div>

      {/* Active dataset preview */}
      {activeDataset && (
        <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm" data-testid="dataset-preview">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display font-semibold text-slate-900">{activeDataset.name}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{activeDataset.description}</p>
            </div>
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => navigate("/profiling")} data-testid="profile-dataset-btn">
              <BarChart3 className="h-4 w-4" /><span className="ml-1.5">Profile Dataset</span>
            </Button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
            {[
              ["File Name", activeDataset.name],
              ["File Type", activeDataset.file_type.toUpperCase()],
              ["Records", fmtNum(activeDataset.row_count)],
              ["Columns", activeDataset.column_count],
              ["Source", activeDataset.source],
            ].map(([l, v]) => (
              <div key={l} className="bg-slate-50 rounded-lg border border-slate-200 p-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">{l}</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5 truncate">{v}</div>
              </div>
            ))}
          </div>

          <h4 className="text-sm font-semibold text-slate-700 mb-2">Detected Schema</h4>
          <div className="flex flex-wrap gap-2 mb-5">
            {activeDataset.schema.map((c) => (
              <span key={c.name} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs">
                <span className="font-mono font-medium text-slate-700">{c.name}</span>
                <span className="font-mono text-blue-600">{c.type}</span>
              </span>
            ))}
          </div>

          <h4 className="text-sm font-semibold text-slate-700 mb-2">Preview — first 20 rows</h4>
          <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-96">
            <table className="w-full text-xs">
              <thead className="sticky top-0"><tr className="bg-slate-50">
                {activeDataset.schema.map((c) => <th key={c.name} className="text-left px-3 py-2 font-semibold text-slate-600 whitespace-nowrap border-b border-slate-200">{c.name}</th>)}
              </tr></thead>
              <tbody>
                {activeDataset.preview.map((row, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0">
                    {activeDataset.schema.map((c) => (
                      <td key={c.name} className={`px-3 py-1.5 font-mono whitespace-nowrap ${(row[c.name] === "" || row[c.name] === null || row[c.name] === undefined) ? "text-red-400 italic" : "text-slate-600"}`}>
                        {(row[c.name] === "" || row[c.name] === null || row[c.name] === undefined) ? "null" : String(row[c.name])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
