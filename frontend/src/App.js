import "@/App.css";
import React from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AppProvider } from "@/context/AppContext";
import { Layout } from "@/components/Layout";
import { Toaster } from "@/components/ui/sonner";
import Overview from "@/pages/Overview";
import DataIngestion from "@/pages/DataIngestion";
import DataProfiling from "@/pages/DataProfiling";
import EtlPipeline from "@/pages/EtlPipeline";
import DataQuality from "@/pages/DataQuality";
import PipelineMonitor from "@/pages/PipelineMonitor";
import BigQuerySql from "@/pages/BigQuerySql";
import PipelineRuns from "@/pages/PipelineRuns";

function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/ingestion" element={<DataIngestion />} />
            <Route path="/profiling" element={<DataProfiling />} />
            <Route path="/etl" element={<EtlPipeline />} />
            <Route path="/quality" element={<DataQuality />} />
            <Route path="/monitor" element={<PipelineMonitor />} />
            <Route path="/bigquery" element={<BigQuerySql />} />
            <Route path="/runs" element={<PipelineRuns />} />
          </Routes>
        </Layout>
      </BrowserRouter>
      <Toaster position="top-right" richColors closeButton />
    </AppProvider>
  );
}

export default App;
