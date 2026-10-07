import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { DatasetPicker } from "../components/DatasetPicker";
import { EmptyState } from "../components/EmptyState";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { StatusBadge, QualityBadge } from "../components/badges";
import { api, apiError } from "../lib/apiClient";
import { fmtNum, fmtDuration } from "../lib/format";
import { useApp } from "../context/AppContext";
import { toast } from "sonner";
import {
  Play, Plus, X, Database, SearchCheck, Wand2, Copy, Boxes, CloudUpload,
  CheckCircle2, Loader2, ArrowRight, CircleDot,
} from "lucide-react";

const TRANSFORM_TYPES = [
  { v: "trim", l: "Trim whitespace" },
  { v: "lowercase", l: "Lowercase" },
  { v: "uppercase", l: "Uppercase" },
  { v: "round", l: "Round (decimals)" },
  { v: "abs", l: "Absolute value" },
  { v: "replace_null", l: "Replace null values" },
  { v: "parse_date", l: "Parse date → YYYY-MM-DD" },
  { v: "convert_type", l: "Convert data type" },
];

const STAGES = [
  { key: "Extract", icon: Database }, { key: "Validate", icon: SearchCheck },
  { key: "Transform", icon: Wand2 }, { key: "Deduplicate", icon: Copy },
  { key: "Curate", icon: Boxes }, { key: "Load", icon: CloudUpload },
];

let _tid = 0;
const newTransform = (t) => ({ _id: `t${_tid++}`, config: {}, ...t });

function defaultTransforms(schema) {
  const t = [];
  schema.forEach((c) => {
    const n = c.name.toLowerCase();
    if (n.includes("email") || n.includes("mail")) { t.push(newTransform({ type: "lowercase", column: c.name })); t.push(newTransform({ type: "trim", column: c.name })); }
    else if (["amount", "price", "total", "cost", "value", "revenue"].some((h) => n.includes(h))) t.push(newTransform({ type: "round", column: c.name, config: { decimals: 2 } }));
    else if (c.type === "DATE" || (n.includes("date") && !n.includes("update"))) t.push(newTransform({ type: "parse_date", column: c.name }));
    else if (["status", "event_type", "type", "state"].includes(n)) { t.push(newTransform({ type: "lowercase", column: c.name })); t.push(newTransform({ type: "trim", column: c.name })); }
  });
  return t;
}

export default function EtlPipeline() {
  const { activeDatasetId, activeDataset } = useApp();
  const [schema, setSchema] = useState([]);
  const [transforms, setTransforms] = useState([]);
  const [dedupKey, setDedupKey] = useState("");
  const [running, setRunning] = useState(false);
  const [stageStatus, setStageStatus] = useState({});
  const [result, setResult] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!activeDatasetId) { setSchema([]); return; }
    api.dataset(activeDatasetId).then((d) => {
      setSchema(d.schema);
      setTransforms(defaultTransforms(d.schema));
      const idCol = d.schema.find((c) => c.name.toLowerCase() === "id" || c.name.toLowerCase().endsWith("_id"));
      setDedupKey(idCol ? idCol.name : (d.schema[0]?.name || ""));
      setResult(null);
      setStageStatus({});
    });
  }, [activeDatasetId]);

  const columns = useMemo(() => schema.map((c) => c.name), [schema]);

  const updateTransform = (i, patch) => setTransforms((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const removeTransform = (i) => setTransforms((ts) => ts.filter((_, j) => j !== i));
  const addTransform = () => setTransforms((ts) => [...ts, newTransform({ type: "trim", column: columns[0] || "" })]);

  const runEtl = async () => {
    setRunning(true); setResult(null);
    const init = {}; STAGES.forEach((s) => (init[s.key] = "pending")); setStageStatus(init);
    let idx = 0;
    const timer = setInterval(() => {
      setStageStatus((prev) => {
        const next = { ...prev };
        if (idx < STAGES.length) next[STAGES[idx].key] = "complete";
        idx += 1;
        return next;
      });
    }, 280);
    try {
      const run = await api.runPipeline({
        dataset_id: activeDatasetId,
        pipeline_name: `${(activeDataset?.name || "dataset").split(".")[0]} ETL`,
        config: { transformations: transforms, dedup_key: dedupKey, filters: [] },
      });
      await new Promise((r) => setTimeout(r, 280 * STAGES.length + 100));
      clearInterval(timer);
      const done = {}; STAGES.forEach((s) => (done[s.key] = "complete")); setStageStatus(done);
      setResult(run);
      toast.success("Pipeline completed successfully.", {
        description: `${fmtNum(run.output_records)} curated · ${fmtNum(run.rejected_records)} records rejected`,
      });
    } catch (e) {
      clearInterval(timer);
      toast.error("Pipeline failed", { description: apiError(e) });
    } finally { setRunning(false); }
  };

  return (
    <div>
      <PageHeader title="ETL Pipeline" subtitle="Configure transformations and run the simulated ETL pipeline on real data">
        <DatasetPicker />
      </PageHeader>

      {!activeDatasetId ? (
        <EmptyState message="Select or load a dataset to configure and run an ETL pipeline." />
      ) : (
        <>
          {/* Stage flow */}
          <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm mb-6">
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {STAGES.map((s, i) => {
                const Icon = s.icon;
                const st = stageStatus[s.key];
                return (
                  <React.Fragment key={s.key}>
                    <div className="flex flex-col items-center min-w-[92px] shrink-0" data-testid={`flow-stage-${s.key.toLowerCase()}`}>
                      <div className={`h-12 w-12 rounded-xl flex items-center justify-center border transition-colors ${
                        st === "complete" ? "bg-emerald-50 border-emerald-200" : st === "pending" ? "bg-blue-50 border-blue-200 animate-pulse" : "bg-slate-50 border-slate-200"}`}>
                        {st === "complete" ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> :
                          st === "pending" ? <Loader2 className="h-5 w-5 text-blue-500 animate-spin" /> :
                          <Icon className="h-5 w-5 text-slate-400" />}
                      </div>
                      <span className="text-xs font-medium text-slate-700 mt-2">{s.key}</span>
                      <span className="text-[10px] text-slate-400">{st === "complete" ? "Complete" : st === "pending" ? "Running" : "Idle"}</span>
                    </div>
                    {i < STAGES.length - 1 && <ArrowRight className="h-4 w-4 text-slate-300 shrink-0" />}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Config */}
            <div className="xl:col-span-2 bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display font-semibold text-slate-900">Transformations</h3>
                <Button size="sm" variant="outline" onClick={addTransform} data-testid="add-transform-btn"><Plus className="h-4 w-4" /><span className="ml-1">Add</span></Button>
              </div>

              <div className="space-y-2">
                {transforms.length === 0 && <p className="text-sm text-slate-400 py-4 text-center">No transformations configured. Records will be validated & deduplicated only.</p>}
                {transforms.map((t, i) => (
                  <div key={t._id} className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5" data-testid={`transform-row-${i}`}>
                    <Select value={t.type} onValueChange={(v) => updateTransform(i, { type: v })}>
                      <SelectTrigger className="w-[190px] bg-white h-9"><SelectValue /></SelectTrigger>
                      <SelectContent className="bg-white">{TRANSFORM_TYPES.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={t.column} onValueChange={(v) => updateTransform(i, { column: v })}>
                      <SelectTrigger className="w-[160px] bg-white h-9"><SelectValue placeholder="Column" /></SelectTrigger>
                      <SelectContent className="bg-white">{columns.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                    </Select>
                    {t.type === "round" && (
                      <Input type="number" className="w-24 bg-white h-9" value={t.config?.decimals ?? 2} onChange={(e) => updateTransform(i, { config: { decimals: Number(e.target.value) } })} placeholder="decimals" />
                    )}
                    {t.type === "replace_null" && (
                      <Input className="w-32 bg-white h-9" value={t.config?.value ?? ""} onChange={(e) => updateTransform(i, { config: { value: e.target.value } })} placeholder="replacement" />
                    )}
                    {t.type === "convert_type" && (
                      <Select value={t.config?.to || "STRING"} onValueChange={(v) => updateTransform(i, { config: { to: v } })}>
                        <SelectTrigger className="w-[130px] bg-white h-9"><SelectValue /></SelectTrigger>
                        <SelectContent className="bg-white"><SelectItem value="INTEGER">INTEGER</SelectItem><SelectItem value="DECIMAL">DECIMAL</SelectItem><SelectItem value="STRING">STRING</SelectItem></SelectContent>
                      </Select>
                    )}
                    <button className="ml-auto text-slate-400 hover:text-red-500 transition-colors" onClick={() => removeTransform(i)} data-testid={`remove-transform-${i}`}><X className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <Copy className="h-4 w-4 text-slate-400" />
                  <span className="text-sm text-slate-600">Deduplicate on key:</span>
                  <Select value={dedupKey} onValueChange={setDedupKey}>
                    <SelectTrigger className="w-[180px] bg-white h-9" data-testid="dedup-key-select"><SelectValue placeholder="None" /></SelectTrigger>
                    <SelectContent className="bg-white">{columns.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Button className="ml-auto bg-blue-600 hover:bg-blue-700" onClick={runEtl} disabled={running} data-testid="run-etl-btn">
                  {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}<span className="ml-1.5">Run ETL Pipeline</span>
                </Button>
              </div>
            </div>

            {/* Results */}
            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-semibold text-slate-900 mb-4">Execution Result</h3>
              {!result ? (
                <div className="text-center py-10 text-slate-400">
                  <CircleDot className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm">Run the pipeline to see results.</p>
                </div>
              ) : (
                <div className="space-y-4" data-testid="etl-result">
                  <div className="flex items-center justify-between">
                    <StatusBadge status={result.status} />
                    <QualityBadge level={result.quality_level} score={result.quality_score} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      ["Input", fmtNum(result.input_records), "text-slate-900"],
                      ["Output", fmtNum(result.output_records), "text-emerald-600"],
                      ["Rejected", fmtNum(result.rejected_records), "text-red-600"],
                      ["Duplicates", fmtNum(result.duplicate_records), "text-amber-600"],
                      ["Duration", fmtDuration(result.duration), "text-slate-900"],
                      ["Throughput", `${fmtNum(result.throughput)}/s`, "text-blue-600"],
                    ].map(([l, v, c]) => (
                      <div key={l} className="bg-slate-50 rounded-lg border border-slate-200 p-3">
                        <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">{l}</div>
                        <div className={`text-lg font-bold ${c}`}>{v}</div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" className="w-full" onClick={() => navigate(`/monitor?run=${result.id}`)} data-testid="view-run-detail-btn">
                    View Full Execution Detail
                  </Button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
