"""DataFlow Sentinel - end-to-end backend API tests."""
import os
import io
import json
import pytest
import requests

BASE = os.environ.get("REACT_APP_BACKEND_URL") or ""
# Testing public URL (frontend .env has REACT_APP_BACKEND_URL)
if not BASE:
    # Fallback to reading frontend env
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE = line.split("=", 1)[1].strip()
BASE = BASE.rstrip("/")
API = f"{BASE}/api"


# ---------- Overview
class TestOverview:
    def test_overview_kpis_structure(self):
        r = requests.get(f"{API}/overview", timeout=30)
        assert r.status_code == 200
        d = r.json()
        for k in ["pipelines", "successful_runs", "failed_runs",
                  "records_processed", "data_quality_score", "records_rejected"]:
            assert k in d["kpis"], f"missing kpi {k}"
        assert isinstance(d["pipeline_health"], list)
        assert len(d["pipeline_health"]) <= 7
        assert isinstance(d["quality_trend"], list)
        assert isinstance(d["recent_runs"], list)
        assert isinstance(d["quality_issues"], list)
        assert d["kpis"]["pipelines"] > 0


# ---------- Samples / Dataset load
class TestSamples:
    def test_list_samples(self):
        r = requests.get(f"{API}/samples", timeout=15)
        assert r.status_code == 200
        d = r.json()
        keys = {s["key"] for s in d}
        assert {"customers", "orders", "events", "event_orders"}.issubset(keys)

    @pytest.mark.parametrize("name", ["customers", "orders", "events", "event_orders"])
    def test_load_sample(self, name):
        r = requests.post(f"{API}/datasets/sample/{name}", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["row_count"] > 0
        assert isinstance(d["schema"], list) and len(d["schema"]) > 0
        assert "preview" in d and len(d["preview"]) <= 20

    def test_unknown_sample(self):
        r = requests.post(f"{API}/datasets/sample/does_not_exist", timeout=10)
        assert r.status_code == 404


# ---------- Upload
class TestUpload:
    def test_upload_csv(self):
        csv_data = b"id,name,age\n1,Alice,30\n2,Bob,25\n"
        r = requests.post(f"{API}/datasets/upload",
                          files={"file": ("TEST_up.csv", csv_data, "text/csv")}, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["row_count"] == 2
        assert d["file_type"] == "csv"

    def test_upload_json(self):
        data = json.dumps([{"id": 1, "x": "a"}, {"id": 2, "x": "b"}]).encode()
        r = requests.post(f"{API}/datasets/upload",
                          files={"file": ("TEST_up.json", data, "application/json")}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json()["row_count"] == 2

    def test_upload_bad_type(self):
        r = requests.post(f"{API}/datasets/upload",
                          files={"file": ("TEST.txt", b"hello", "text/plain")}, timeout=10)
        assert r.status_code == 400
        assert "stack" not in r.text.lower() or "traceback" not in r.text.lower()

    def test_upload_empty(self):
        r = requests.post(f"{API}/datasets/upload",
                          files={"file": ("TEST.csv", b"", "text/csv")}, timeout=10)
        assert r.status_code == 400

    def test_upload_malformed_json(self):
        r = requests.post(f"{API}/datasets/upload",
                          files={"file": ("TEST.json", b"{not json", "application/json")}, timeout=10)
        assert r.status_code == 400
        assert "Malformed" in r.json().get("detail", "") or "parse" in r.json().get("detail", "").lower()


# ---------- Profile / Quality / Recommendations
@pytest.fixture(scope="module")
def customers_dataset():
    r = requests.post(f"{API}/datasets/sample/customers", timeout=30)
    return r.json()


class TestProfileQuality:
    def test_profile(self, customers_dataset):
        did = customers_dataset["id"]
        r = requests.get(f"{API}/datasets/{did}/profile", timeout=30)
        assert r.status_code == 200
        d = r.json()
        for k in ["total_rows", "total_columns", "duplicate_rows", "missing_values", "anomalies"]:
            assert k in d["summary"]
        assert len(d["columns"]) > 0
        for c in d["columns"]:
            for k in ["data_type", "null_pct", "unique_count", "quality"]:
                assert k in c
        assert "charts" in d

    def test_quality(self, customers_dataset):
        did = customers_dataset["id"]
        r = requests.get(f"{API}/datasets/{did}/quality", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert 0 <= d["quality_score"] <= 100
        rules_set = {r_["rule"] for r_ in d["rules"]}
        # Must include a representative set
        expected = {"NOT NULL", "UNIQUE", "DUPLICATE", "EMAIL FORMAT", "SCHEMA"}
        assert expected.issubset(rules_set), f"missing rules: {expected - rules_set}"
        for r_ in d["rules"]:
            for k in ["records_checked", "records_failed", "failure_pct", "severity", "status", "id"]:
                assert k in r_
        assert set(d["severity_counts"].keys()) >= {"Critical", "Warning", "Healthy"}

    def test_failed_records_and_export(self, customers_dataset):
        did = customers_dataset["id"]
        q = requests.get(f"{API}/datasets/{did}/quality", timeout=30).json()
        failing = next((r_ for r_ in q["rules"] if r_["records_failed"] > 0), None)
        assert failing is not None, "expected at least one failing rule"
        rid = failing["id"]
        r = requests.get(f"{API}/datasets/{did}/quality/{rid}/failed", timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["total"] >= 1
        assert len(d["records"]) >= 1
        # Export CSV
        r2 = requests.get(f"{API}/datasets/{did}/quality/{rid}/export", timeout=20)
        assert r2.status_code == 200
        assert "text/csv" in r2.headers.get("content-type", "")
        assert len(r2.text.splitlines()) >= 2  # header + data

    def test_recommendations(self, customers_dataset):
        did = customers_dataset["id"]
        r = requests.get(f"{API}/datasets/{did}/recommendations", timeout=20)
        assert r.status_code == 200
        d = r.json()
        for k in ["partition_column", "cluster_columns", "suggested_types"]:
            assert k in d


# ---------- Pipeline run
class TestPipelineRun:
    def test_run_default_pipeline(self, customers_dataset):
        did = customers_dataset["id"]
        r = requests.post(f"{API}/pipelines/run", json={"dataset_id": did}, timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ["input_records", "valid_records", "output_records", "rejected_records",
                  "duplicate_records", "quality_score", "duration", "throughput",
                  "stages", "quality_issues", "optimization_suggestions",
                  "rejection_reason_counts", "status"]:
            assert k in d, f"missing {k}"
        assert d["status"] in ("SUCCESS", "WARNING", "FAILED")
        assert len(d["stages"]) == 6
        # output = input - rejected
        assert d["output_records"] == d["input_records"] - d["rejected_records"]
        assert 0 <= d["quality_score"] <= 100

    def test_run_with_config(self, customers_dataset):
        did = customers_dataset["id"]
        cfg = {"transformations": [{"type": "lowercase", "column": "email", "config": {}}],
               "dedup_key": "customer_id"}
        r = requests.post(f"{API}/pipelines/run",
                          json={"dataset_id": did, "config": cfg}, timeout=60)
        assert r.status_code == 200


# ---------- Demo endpoints
class TestDemo:
    def test_demo_run(self):
        r = requests.post(f"{API}/demo/run", timeout=60)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "run" in d and "dataset" in d
        assert d["run"]["dataset_name"].startswith("customers")

    def test_demo_interview(self):
        r = requests.post(f"{API}/demo/interview", timeout=120)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["run"]["input_records"] >= 9000
        # quality should be around 96%
        assert 90 <= d["run"]["quality_score"] <= 100


# ---------- Runs listing + exports
class TestRuns:
    def test_list_runs(self):
        r = requests.get(f"{API}/runs", timeout=30)
        assert r.status_code == 200
        runs = r.json()
        assert isinstance(runs, list) and len(runs) > 0

    def test_run_detail_and_exports(self):
        runs = requests.get(f"{API}/runs", timeout=30).json()
        # Pick a run with output_records > 0 to export clean
        rid = next((r["id"] for r in runs if r.get("output_records", 0) > 0), runs[0]["id"])
        r = requests.get(f"{API}/runs/{rid}", timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "stages" in d and "optimization_suggestions" in d

        for suffix in ["export/clean", "export/rejected", "report"]:
            rr = requests.get(f"{API}/runs/{rid}/{suffix}", timeout=60)
            assert rr.status_code == 200, f"{suffix} -> {rr.status_code} {rr.text[:200]}"
            assert "text/csv" in rr.headers.get("content-type", ""), suffix


# ---------- SQL generation
class TestSqlGen:
    def test_sql_generate(self, customers_dataset):
        did = customers_dataset["id"]
        payload = {"dataset_id": did, "dataset": "analytics",
                   "table": "customers_curated", "business_key": "customer_id",
                   "partition_column": None, "cluster_columns": None}
        r = requests.post(f"{API}/sql/generate", json=payload, timeout=20)
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ["create_table", "dq_sql", "dedup_sql", "merge_sql", "curated_sql", "recommendation"]:
            assert k in d
        # Required BigQuery patterns
        assert "ROW_NUMBER() OVER" in d["dedup_sql"]
        assert "PARTITION BY" in d["dedup_sql"]
        assert "MERGE" in d["merge_sql"]
        assert "WHEN MATCHED" in d["merge_sql"]
        assert "WHEN NOT MATCHED" in d["merge_sql"]
        # Valid types
        text = d["create_table"]
        # at least one BigQuery native type used
        assert any(t in text for t in ["INT64", "NUMERIC", "DATE", "TIMESTAMP", "STRING", "BOOL"])

    def test_bigquery_status(self):
        r = requests.get(f"{API}/bigquery/status", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["mode"] == "demo"
        assert d["connected"] is False
