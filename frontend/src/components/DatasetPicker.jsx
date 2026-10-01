import React, { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { useApp } from "../context/AppContext";
import { api } from "../lib/apiClient";
import { Database } from "lucide-react";

export function DatasetPicker({ testid = "dataset-picker" }) {
  const { activeDatasetId, setActiveDatasetId } = useApp();
  const [datasets, setDatasets] = useState([]);

  const load = () => api.datasets().then(setDatasets).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => { load(); }, [activeDatasetId]);

  return (
    <div className="flex items-center gap-2">
      <Database className="h-4 w-4 text-slate-400" />
      <Select value={activeDatasetId || ""} onValueChange={setActiveDatasetId}>
        <SelectTrigger className="w-[260px] bg-white border-slate-200" data-testid={testid}>
          <SelectValue placeholder="Select a dataset" />
        </SelectTrigger>
        <SelectContent className="bg-white">
          {datasets.length === 0 && <div className="px-3 py-2 text-sm text-slate-400">No datasets yet</div>}
          {datasets.map((d) => (
            <SelectItem key={d.id} value={d.id} data-testid={`${testid}-item-${d.name}`}>
              {d.name} · {d.row_count.toLocaleString()} rows
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
