import React, { useEffect, useState } from "react";
import { PageHeader } from "../components/Layout";
import { DatasetPicker } from "../components/DatasetPicker";
import { EmptyState } from "../components/EmptyState";
import { SqlBlock } from "../components/SqlBlock";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../components/ui/tabs";
import { api, apiError } from "../lib/apiClient";
import { useApp } from "../context/AppContext";
import { toast } from "sonner";
import { Loader2, Database, Lightbulb, Sparkles, Cloud } from "lucide-react";

export default function BigQuerySql() {
  const { activeDatasetId, activeDataset, bqStatus } = useApp();
  const [schema, setSchema] = useState([]);
  const [form, setForm] = useState({ dataset: "analytics", table: "", business_key: "", partition_column: "", cluster_columns: [] });
  const [rec, setRec] = useState(null);
  const [sql, setSql] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeDatasetId) { setSchema([]); setSql(null); return; }
    api.dataset(activeDatasetId).then((d) => {
      setSchema(d.schema);
      const table = d.name.split(".")[0];
      const idCol = d.schema.find((c) => c.name.toLowerCase() === "id" || c.name.toLowerCase().endsWith("_id"));
      setForm((f) => ({ ...f, table, business_key: idCol?.name || d.schema[0]?.name || "" }));
    });
    api.recommendations(activeDatasetId).then((r) => {
      setRec(r);
      setForm((f) => ({ ...f, partition_column: r.partition_column || "", cluster_columns: r.cluster_columns || [] }));
    });
    setSql(null);
  }, [activeDatasetId]);

  const toggleCluster = (col) => setForm((f) => ({
    ...f,
    cluster_columns: f.cluster_columns.includes(col) ? f.cluster_columns.filter((c) => c !== col) : [...f.cluster_columns, col],
  }));

  const generate = async () => {
    setLoading(true);
    try {
      const res = await api.generateSql({ dataset_id: activeDatasetId, ...form, partition_column: form.partition_column || null });
      setSql(res);
      toast.success("BigQuery SQL generated.");
    } catch (e) { toast.error("SQL generation failed", { description: apiError(e) }); }
    finally { setLoading(false); }
  };

  return (
    <div>
      <PageHeader title="BigQuery SQL" subtitle="Generate valid BigQuery Standard SQL — CREATE TABLE, quality checks, dedup, MERGE and curated transforms">
        <DatasetPicker />
      </PageHeader>

      {!activeDatasetId ? (
        <EmptyState message="Select or load a dataset to generate BigQuery-ready SQL." />
      ) : (
        <>
          <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg bg-slate-100 border border-slate-200 w-fit">
            <Cloud className={`h-4 w-4 ${bqStatus.mode === "connected" ? "text-emerald-600" : "text-slate-500"}`} />
            <span className="text-xs font-mono text-slate-600">{bqStatus.message} — generated SQL is <strong>BigQuery-ready</strong>, not deployed.</span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-6">
            {/* Config */}
            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-semibold text-slate-900 mb-4 flex items-center gap-2"><Database className="h-4 w-4 text-blue-600" />Table Configuration</h3>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs text-slate-500">Dataset</Label>
                  <Input value={form.dataset} onChange={(e) => setForm({ ...form, dataset: e.target.value })} className="mt-1 bg-white" data-testid="sql-dataset-input" />
                </div>
                <div>
                  <Label className="text-xs text-slate-500">Table</Label>
                  <Input value={form.table} onChange={(e) => setForm({ ...form, table: e.target.value })} className="mt-1 bg-white" data-testid="sql-table-input" />
                </div>
                <div>
                  <Label className="text-xs text-slate-500">Business / Primary Key</Label>
                  <Select value={form.business_key} onValueChange={(v) => setForm({ ...form, business_key: v })}>
                    <SelectTrigger className="mt-1 bg-white" data-testid="sql-key-select"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-white">{schema.map((c) => <SelectItem key={c.name} value={c.name}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-slate-500">Partition Column</Label>
                  <Select value={form.partition_column || "none"} onValueChange={(v) => setForm({ ...form, partition_column: v === "none" ? "" : v })}>
                    <SelectTrigger className="mt-1 bg-white" data-testid="sql-partition-select"><SelectValue placeholder="None" /></SelectTrigger>
                    <SelectContent className="bg-white"><SelectItem value="none">None</SelectItem>{schema.map((c) => <SelectItem key={c.name} value={c.name}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs text-slate-500">Cluster Columns</Label>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {schema.map((c) => (
                      <button key={c.name} onClick={() => toggleCluster(c.name)} data-testid={`cluster-toggle-${c.name}`}
                        className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors ${form.cluster_columns.includes(c.name) ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:border-blue-300"}`}>
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
                <Button className="w-full bg-blue-600 hover:bg-blue-700 mt-2" onClick={generate} disabled={loading} data-testid="generate-sql-btn">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}<span className="ml-1.5">Generate SQL</span>
                </Button>
              </div>
            </div>

            {/* Recommendations */}
            <div className="xl:col-span-2 bg-white rounded-lg border border-slate-200 p-5 shadow-sm">
              <h3 className="font-display font-semibold text-slate-900 mb-4 flex items-center gap-2"><Lightbulb className="h-4 w-4 text-amber-500" />BigQuery Table Design Recommendations</h3>
              {!rec ? <div className="py-8 flex justify-center text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div> : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                      <div className="text-xs uppercase tracking-wider text-blue-600 font-semibold mb-1">Recommended Partition</div>
                      <div className="font-mono font-semibold text-slate-900">{rec.partition_column || "—"}</div>
                      <p className="text-xs text-slate-600 mt-1">{rec.partition_rationale}</p>
                    </div>
                    <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3">
                      <div className="text-xs uppercase tracking-wider text-indigo-600 font-semibold mb-1">Recommended Clustering</div>
                      <div className="font-mono font-semibold text-slate-900">{rec.cluster_columns.join(", ") || "—"}</div>
                      <p className="text-xs text-slate-600 mt-1">{rec.cluster_rationale}</p>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wider text-slate-500 font-semibold mb-2">Suggested BigQuery Data Types</div>
                    <div className="flex flex-wrap gap-2">
                      {rec.suggested_types.map((t) => (
                        <span key={t.column} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs">
                          <span className="font-mono text-slate-700">{t.column}</span><span className="font-mono text-blue-600">{t.bigquery_type}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {sql && (
            <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm" data-testid="sql-output">
              <Tabs defaultValue="create">
                <TabsList className="bg-slate-100 flex-wrap h-auto">
                  <TabsTrigger value="create" data-testid="sql-tab-create">CREATE TABLE</TabsTrigger>
                  <TabsTrigger value="dq" data-testid="sql-tab-dq">Data Quality</TabsTrigger>
                  <TabsTrigger value="dedup" data-testid="sql-tab-dedup">Deduplication</TabsTrigger>
                  <TabsTrigger value="merge" data-testid="sql-tab-merge">MERGE</TabsTrigger>
                  <TabsTrigger value="curated" data-testid="sql-tab-curated">Curated</TabsTrigger>
                </TabsList>
                <TabsContent value="create" className="mt-4"><SqlBlock testid="sql-create" title="CREATE TABLE — partitioned & clustered" filename="create_table.sql" sql={sql.create_table} /></TabsContent>
                <TabsContent value="dq" className="mt-4"><SqlBlock testid="sql-dq" title="Data Quality checks" filename="data_quality.sql" sql={sql.dq_sql} /></TabsContent>
                <TabsContent value="dedup" className="mt-4"><SqlBlock testid="sql-dedup" title="Deduplication — ROW_NUMBER()" filename="deduplication.sql" sql={sql.dedup_sql} /></TabsContent>
                <TabsContent value="merge" className="mt-4"><SqlBlock testid="sql-merge" title="Incremental upsert — MERGE" filename="merge.sql" sql={sql.merge_sql} /></TabsContent>
                <TabsContent value="curated" className="mt-4"><SqlBlock testid="sql-curated" title="Staging → Curated transform" filename="curated.sql" sql={sql.curated_sql} /></TabsContent>
              </Tabs>
            </div>
          )}
        </>
      )}
    </div>
  );
}
