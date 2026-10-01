import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

const http = axios.create({ baseURL: API });

export function apiError(e) {
  const detail = e?.response?.data?.detail;
  return typeof detail === "string" ? detail : e?.message || "Unexpected error";
}

export const api = {
  overview: () => http.get("/overview").then((r) => r.data),
  bigqueryStatus: () => http.get("/bigquery/status").then((r) => r.data),

  samples: () => http.get("/samples").then((r) => r.data),
  loadSample: (name) => http.post(`/datasets/sample/${name}`).then((r) => r.data),
  upload: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return http.post("/datasets/upload", fd, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data);
  },
  datasets: () => http.get("/datasets").then((r) => r.data),
  dataset: (id) => http.get(`/datasets/${id}`).then((r) => r.data),
  deleteDataset: (id) => http.delete(`/datasets/${id}`).then((r) => r.data),
  profile: (id) => http.get(`/datasets/${id}/profile`).then((r) => r.data),
  quality: (id) => http.get(`/datasets/${id}/quality`).then((r) => r.data),
  failedRecords: (id, ruleId) => http.get(`/datasets/${id}/quality/${encodeURIComponent(ruleId)}/failed`).then((r) => r.data),
  recommendations: (id) => http.get(`/datasets/${id}/recommendations`).then((r) => r.data),

  runPipeline: (body) => http.post("/pipelines/run", body).then((r) => r.data),
  demoRun: () => http.post("/demo/run").then((r) => r.data),
  interviewDemo: () => http.post("/demo/interview").then((r) => r.data),

  runs: () => http.get("/runs").then((r) => r.data),
  run: (id) => http.get(`/runs/${id}`).then((r) => r.data),

  generateSql: (body) => http.post("/sql/generate", body).then((r) => r.data),
};

export function downloadUrl(path) {
  return `${API}${path}`;
}

export function triggerDownload(path) {
  const a = document.createElement("a");
  a.href = downloadUrl(path);
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
