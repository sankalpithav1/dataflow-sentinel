import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { api } from "../lib/apiClient";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [activeDatasetId, setActiveId] = useState(() => localStorage.getItem("dfs_active_dataset") || null);
  const [activeDataset, setActiveDataset] = useState(null);
  const [bqStatus, setBqStatus] = useState({ mode: "demo", message: "BigQuery Connection: Demo Mode" });

  const setActiveDatasetId = useCallback((id) => {
    setActiveId(id);
    if (id) localStorage.setItem("dfs_active_dataset", id);
    else localStorage.removeItem("dfs_active_dataset");
  }, []);

  useEffect(() => {
    api.bigqueryStatus().then(setBqStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeDatasetId) { setActiveDataset(null); return; }
    api.dataset(activeDatasetId).then(setActiveDataset).catch(() => {
      setActiveDataset(null);
    });
  }, [activeDatasetId]);

  return (
    <AppContext.Provider value={{ activeDatasetId, setActiveDatasetId, activeDataset, setActiveDataset, bqStatus }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
