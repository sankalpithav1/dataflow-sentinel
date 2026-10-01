from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import io
import csv
import json
import uuid
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta

from services import engine, sqlgen
from services.sample_data import SAMPLE_GENERATORS, SAMPLE_META

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="DataFlow Sentinel API")
api = APIRouter(prefix="/api")

MAX_UPLOAD = 15 * 1024 * 1024  # 15 MB

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger("dataflow")


# ----------------------------------------------------------------- models
class SqlGenReq(BaseModel):
    dataset_id: str
    dataset: Optional[str] = None
    table: Optional[str] = None
    business_key: Optional[str] = None
    partition_column: Optional[str] = None
    cluster_columns: Optional[List[str]] = None


class RunReq(BaseModel):
    dataset_id: str
    pipeline_name: Optional[str] = None
    config: Optional[Dict[str, Any]] = None


# ----------------------------------------------------------------- helpers
def now_iso():
    return datetime.now(timezone.utc).isoformat()


def dataset_public(doc, with_preview=True):
    out = {
        "id": doc["id"], "name": doc["name"], "file_type": doc["file_type"],
        "row_count": doc["row_count"], "column_count": doc["column_count"],
        "created_at": doc["created_at"], "schema": doc["schema"], "source": doc.get("source", "upload"),
        "description": doc.get("description", ""),
    }
    if with_preview:
        out["preview"] = doc["rows"][:20]
    return out


async def store_dataset(name, file_type, rows, source="upload", description=""):
    schema = engine.infer_schema(rows)
    existing = await db.datasets.find_one({"name": name, "source": source}, {"_id": 0, "id": 1, "created_at": 1})
    doc = {
        "id": existing["id"] if existing else str(uuid.uuid4()),
        "name": name, "file_type": file_type,
        "row_count": len(rows), "column_count": len(schema),
        "created_at": existing["created_at"] if existing else now_iso(),
        "schema": schema, "rows": rows, "source": source, "description": description,
    }
    await db.datasets.replace_one({"name": name, "source": source}, doc, upsert=True)
    return doc


async def get_dataset(dataset_id):
    doc = await db.datasets.find_one({"id": dataset_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return doc


def build_run_doc(result, dataset, config, pipeline_name, started_at, status_override=None):
    run_id = "RUN-" + uuid.uuid4().hex[:8].upper()
    started = started_at or now_iso()
    completed = now_iso()
    status = status_override or result["status"]
    doc = {
        "id": run_id, "pipeline_name": pipeline_name,
        "dataset_id": dataset["id"], "dataset_name": dataset["name"],
        "config": config, "started_at": started, "completed_at": completed,
        "duration": result["duration"], "throughput": result["throughput"],
        "input_records": result["input_records"], "valid_records": result["valid_records"],
        "output_records": result["output_records"], "rejected_records": result["rejected_records"],
        "duplicate_records": result["duplicate_records"], "quality_score": result["quality_score"],
        "quality_level": result["quality_level"], "transformation_count": result["transformation_count"],
        "status": status, "diagnostic": result["diagnostic"], "stages": result["stages"],
        "quality_issues": result["quality_issues"], "optimization_suggestions": result["optimization_suggestions"],
        "rejection_reason_counts": result["rejection_reason_counts"], "schema": dataset["schema"],
    }
    return doc


def csv_response(rows, filename, columns=None):
    buf = io.StringIO()
    if rows:
        cols = columns or list(rows[0].keys())
        writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
        writer.writeheader()
        for r in rows:
            writer.writerow(r)
    data = buf.getvalue()
    return StreamingResponse(iter([data]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


# ----------------------------------------------------------------- datasets
@api.get("/")
async def root():
    return {"service": "DataFlow Sentinel", "status": "ok", "mode": "demo"}


@api.get("/samples")
async def list_samples():
    return [{"key": k, **v} for k, v in SAMPLE_META.items()]


@api.post("/datasets/sample/{name}")
async def load_sample(name: str):
    if name not in SAMPLE_GENERATORS:
        raise HTTPException(status_code=404, detail="Unknown sample dataset.")
    rows, fname, ftype = SAMPLE_GENERATORS[name]()
    doc = await store_dataset(fname, ftype, rows, source="sample", description=SAMPLE_META[name]["description"])
    return dataset_public(doc)


@api.post("/datasets/upload")
async def upload_dataset(file: UploadFile = File(...)):
    content = await file.read()
    if len(content) > MAX_UPLOAD:
        raise HTTPException(status_code=413, detail="File too large. Maximum upload size is 15 MB.")
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    fname = file.filename or "upload"
    lower = fname.lower()
    try:
        if lower.endswith(".csv"):
            text = content.decode("utf-8-sig", errors="replace")
            reader = csv.DictReader(io.StringIO(text))
            rows = [dict(r) for r in reader]
            ftype = "csv"
        elif lower.endswith(".json"):
            data = json.loads(content.decode("utf-8", errors="replace"))
            if isinstance(data, dict):
                data = data.get("data") or data.get("records") or [data]
            if not isinstance(data, list):
                raise ValueError("JSON must be an array of objects.")
            rows = [r for r in data if isinstance(r, dict)]
            ftype = "json"
        else:
            raise HTTPException(status_code=400, detail="Unsupported file type. Please upload a .csv or .json file.")
    except HTTPException:
        raise
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=400, detail=f"Malformed JSON: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not parse file: {str(e)}")
    if not rows:
        raise HTTPException(status_code=400, detail="No records found in the uploaded file.")
    cols = list(rows[0].keys())
    if not cols or all(c.strip() == "" for c in cols):
        raise HTTPException(status_code=400, detail="No valid columns detected. Check the file header.")
    doc = await store_dataset(fname, ftype, rows, source="upload",
                              description="User-uploaded dataset.")
    return dataset_public(doc)


@api.get("/datasets")
async def list_datasets():
    docs = await db.datasets.find({}, {"_id": 0, "rows": 0}).to_list(500)
    docs.sort(key=lambda d: d.get("created_at", ""), reverse=True)
    return docs


@api.get("/datasets/{dataset_id}")
async def get_dataset_ep(dataset_id: str):
    doc = await get_dataset(dataset_id)
    return dataset_public(doc)


@api.delete("/datasets/{dataset_id}")
async def delete_dataset(dataset_id: str):
    await db.datasets.delete_one({"id": dataset_id})
    return {"deleted": dataset_id}


@api.get("/datasets/{dataset_id}/profile")
async def profile_ep(dataset_id: str):
    doc = await get_dataset(dataset_id)
    spec = engine.build_spec(doc["name"], doc["schema"], doc["rows"])
    prof = engine.profile_dataset(doc["rows"], doc["schema"], spec)
    prof["dataset"] = dataset_public(doc, with_preview=False)
    return prof


@api.get("/datasets/{dataset_id}/quality")
async def quality_ep(dataset_id: str):
    doc = await get_dataset(dataset_id)
    spec = engine.build_spec(doc["name"], doc["schema"], doc["rows"])
    q = engine.run_quality(doc["rows"], doc["schema"], spec)
    q["dataset"] = dataset_public(doc, with_preview=False)
    return q


@api.get("/datasets/{dataset_id}/quality/{rule_id}/failed")
async def failed_records_ep(dataset_id: str, rule_id: str):
    doc = await get_dataset(dataset_id)
    spec = engine.build_spec(doc["name"], doc["schema"], doc["rows"])
    res = engine.failed_records_for_rule(doc["rows"], doc["schema"], spec, rule_id)
    if res is None:
        raise HTTPException(status_code=404, detail="Rule not found.")
    return res


@api.get("/datasets/{dataset_id}/quality/{rule_id}/export")
async def failed_records_export(dataset_id: str, rule_id: str):
    doc = await get_dataset(dataset_id)
    spec = engine.build_spec(doc["name"], doc["schema"], doc["rows"])
    res = engine.failed_records_for_rule(doc["rows"], doc["schema"], spec, rule_id, limit=1000000)
    if res is None:
        raise HTTPException(status_code=404, detail="Rule not found.")
    rows = [{k: v for k, v in r.items() if k != "_row_index"} for r in res["records"]]
    return csv_response(rows, f"failed_{rule_id.replace(':','_')}.csv")


@api.get("/datasets/{dataset_id}/recommendations")
async def recommendations_ep(dataset_id: str):
    doc = await get_dataset(dataset_id)
    spec = engine.build_spec(doc["name"], doc["schema"], doc["rows"])
    return sqlgen.recommend(doc["schema"], spec)


# ----------------------------------------------------------------- pipeline run
async def _run_pipeline(dataset, config, pipeline_name, started_at=None):
    spec = engine.build_spec(dataset["name"], dataset["schema"], dataset["rows"])
    if config is None:
        config = engine.default_config(spec)
    result = engine.execute_pipeline(dataset["rows"], dataset["schema"], spec, config,
                                      pipeline_name=pipeline_name, dataset_name=dataset["name"])
    doc = build_run_doc(result, dataset, config, pipeline_name, started_at)
    await db.runs.insert_one(dict(doc))
    doc.pop("_id", None)
    # attach live result extras for immediate display
    full = dict(doc)
    full["reason_counts"] = result["rejection_reason_counts"]
    return full, result


@api.post("/pipelines/run")
async def run_pipeline_ep(req: RunReq):
    doc = await get_dataset(req.dataset_id)
    name = req.pipeline_name or f"{doc['name'].split('.')[0].title()} ETL"
    run, _ = await _run_pipeline(doc, req.config, name)
    return run


@api.post("/demo/run")
async def demo_run():
    rows, fname, ftype = SAMPLE_GENERATORS["customers"]()
    doc = await store_dataset(fname, ftype, rows, source="sample", description=SAMPLE_META["customers"]["description"])
    run, _ = await _run_pipeline(doc, None, "Customers Demo Pipeline")
    return {"run": run, "dataset": dataset_public(doc)}


@api.post("/demo/interview")
async def interview_demo():
    rows, fname, ftype = SAMPLE_GENERATORS["event_orders"]()
    doc = await store_dataset(fname, ftype, rows, source="sample", description=SAMPLE_META["event_orders"]["description"])
    run, _ = await _run_pipeline(doc, None, "Event Orders Interview Pipeline")
    return {"run": run, "dataset": dataset_public(doc)}


# ----------------------------------------------------------------- runs
@api.get("/runs")
async def list_runs():
    docs = await db.runs.find({}, {"_id": 0, "stages": 0, "quality_issues": 0,
                                   "optimization_suggestions": 0, "schema": 0}).to_list(1000)
    docs.sort(key=lambda d: d.get("started_at", ""), reverse=True)
    return docs


@api.get("/runs/{run_id}")
async def get_run(run_id: str):
    doc = await db.runs.find_one({"id": run_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Run not found.")
    return doc


async def _recompute_run(run_id):
    run = await db.runs.find_one({"id": run_id}, {"_id": 0})
    if not run:
        raise HTTPException(status_code=404, detail="Run not found.")
    dataset = await db.datasets.find_one({"id": run["dataset_id"]}, {"_id": 0})
    if not dataset:
        raise HTTPException(status_code=404, detail="Source dataset no longer available for export.")
    spec = engine.build_spec(dataset["name"], dataset["schema"], dataset["rows"])
    config = run.get("config") or engine.default_config(spec)
    result = engine.execute_pipeline(dataset["rows"], dataset["schema"], spec, config)
    return run, result


@api.get("/runs/{run_id}/export/clean")
async def export_clean(run_id: str):
    run, result = await _recompute_run(run_id)
    return csv_response(result["curated_rows"], f"{run_id}_clean.csv")


@api.get("/runs/{run_id}/export/rejected")
async def export_rejected(run_id: str):
    run, result = await _recompute_run(run_id)
    rows = []
    for r in result["rejected_rows"]:
        rr = {k: v for k, v in r.items() if not k.startswith("_")}
        rr["rejection_reason"] = r.get("_rejection_reason", "")
        rr["rejection_detail"] = r.get("_rejection_detail", "")
        rr["rejected_at_stage"] = r.get("_stage", "")
        rows.append(rr)
    return csv_response(rows, f"{run_id}_rejected.csv")


@api.get("/runs/{run_id}/report")
async def export_report(run_id: str):
    run = await db.runs.find_one({"id": run_id}, {"_id": 0})
    if not run:
        raise HTTPException(status_code=404, detail="Run not found.")
    report_rows = [
        {"field": "Run ID", "value": run["id"]},
        {"field": "Pipeline", "value": run["pipeline_name"]},
        {"field": "Dataset", "value": run["dataset_name"]},
        {"field": "Execution Timestamp", "value": run["started_at"]},
        {"field": "Status", "value": run["status"]},
        {"field": "Input Records", "value": run["input_records"]},
        {"field": "Output Records", "value": run["output_records"]},
        {"field": "Rejected Records", "value": run["rejected_records"]},
        {"field": "Duplicate Records", "value": run["duplicate_records"]},
        {"field": "Quality Score", "value": run["quality_score"]},
        {"field": "Duration (s)", "value": run["duration"]},
        {"field": "Throughput (rec/s)", "value": run["throughput"]},
        {"field": "Transformations", "value": run["transformation_count"]},
        {"field": "Diagnostic", "value": run.get("diagnostic", "")},
    ]
    for iss in run.get("quality_issues", []):
        report_rows.append({"field": f"Validation: {iss['rule']} ({iss['column']})",
                            "value": f"{iss['records_failed']} failed ({iss['failure_pct']}%) - {iss['severity']}"})
    for opt in run.get("optimization_suggestions", []):
        report_rows.append({"field": f"Optimization: {opt['issue']}", "value": opt["action"]})
    return csv_response(report_rows, f"{run_id}_report.csv")


# ----------------------------------------------------------------- sql
@api.post("/sql/generate")
async def sql_generate(req: SqlGenReq):
    doc = await get_dataset(req.dataset_id)
    spec = engine.build_spec(doc["name"], doc["schema"], doc["rows"])
    params = {
        "dataset": req.dataset, "table": req.table, "business_key": req.business_key,
        "partition_column": req.partition_column, "cluster_columns": req.cluster_columns,
    }
    result = sqlgen.generate(doc["schema"], spec, params)
    result["mode"] = "demo"
    return result


# ----------------------------------------------------------------- overview
@api.get("/overview")
async def overview():
    runs = await db.runs.find({}, {"_id": 0}).to_list(1000)
    runs.sort(key=lambda d: d.get("started_at", ""))
    pipelines = len(set(r["pipeline_name"] for r in runs))
    successful = sum(1 for r in runs if r["status"] in ("SUCCESS", "WARNING"))
    failed = sum(1 for r in runs if r["status"] == "FAILED")
    records_processed = sum(r["input_records"] for r in runs)
    records_rejected = sum(r["rejected_records"] for r in runs)
    scored = [r["quality_score"] for r in runs if r["status"] != "FAILED"]
    quality_score = round(sum(scored) / len(scored), 1) if scored else 0.0

    last7 = runs[-7:]
    pipeline_health = []
    for r in last7:
        pipeline_health.append({
            "name": r["id"].replace("RUN-", ""),
            "success": 1 if r["status"] == "SUCCESS" else 0,
            "warning": 1 if r["status"] == "WARNING" else 0,
            "failed": 1 if r["status"] == "FAILED" else 0,
            "output": r["output_records"], "rejected": r["rejected_records"],
        })
    quality_trend = [{"label": r["started_at"][5:16].replace("T", " "), "score": r["quality_score"]}
                     for r in runs[-10:] if r["status"] != "FAILED"]
    recent = sorted(runs, key=lambda d: d.get("started_at", ""), reverse=True)[:8]
    recent_runs = [{
        "id": r["id"], "pipeline": r["pipeline_name"], "dataset": r["dataset_name"],
        "started": r["started_at"], "duration": r["duration"], "records": r["output_records"],
        "status": r["status"], "quality_score": r["quality_score"],
    } for r in recent]

    # quality issues aggregated from most recent successful/warning run
    issues_src = next((r for r in reversed(runs) if r.get("quality_issues")), None)
    quality_issues = []
    if issues_src:
        cat_map = {
            "DUPLICATE": "Duplicate records", "NOT NULL": "Null values", "DATE": "Invalid dates",
            "EMAIL FORMAT": "Invalid email formats", "SCHEMA": "Schema mismatches",
            "ENUM / ALLOWED VALUE": "Invalid values", "NUMERIC RANGE": "Out-of-range values",
            "REFERENTIAL INTEGRITY": "Referential integrity",
        }
        for iss in issues_src["quality_issues"]:
            if iss["records_failed"] == 0:
                continue
            quality_issues.append({
                "issue_type": cat_map.get(iss["rule"], iss["rule"]),
                "column": iss["column"], "affected_records": iss["records_failed"],
                "severity": iss["severity"],
            })
        quality_issues.sort(key=lambda x: -x["affected_records"])
        quality_issues = quality_issues[:8]

    return {
        "kpis": {
            "pipelines": pipelines, "successful_runs": successful, "failed_runs": failed,
            "records_processed": records_processed, "data_quality_score": quality_score,
            "records_rejected": records_rejected,
        },
        "pipeline_health": pipeline_health,
        "quality_trend": quality_trend,
        "recent_runs": recent_runs,
        "quality_issues": quality_issues,
        "bigquery_mode": "demo",
    }


@api.get("/bigquery/status")
async def bigquery_status():
    project = os.environ.get("GOOGLE_CLOUD_PROJECT")
    creds = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
    connected = bool(project and creds)
    return {
        "connected": connected,
        "mode": "connected" if connected else "demo",
        "message": "BigQuery Connection: Demo Mode" if not connected else f"Connected to {project}",
        "project": project or None,
    }


# ----------------------------------------------------------------- seeding
async def seed():
    count = await db.runs.count_documents({})
    if count > 0:
        return
    logger.info("Seeding historical pipeline runs...")
    plan = [
        ("event_orders", "Event Orders ETL", 0.35, False, 1),
        ("customers", "Customers ETL", 1.0, False, 1),
        ("event_orders", "Event Orders ETL", 0.45, False, 2),
        ("orders", "Orders ETL", 1.0, False, 2),
        ("event_orders", "Event Orders ETL", 0.3, False, 3),
        ("events", "Events ETL", 1.0, False, 3),
        ("orders", "Orders ETL", 0.85, False, 4),
        ("events", "Events ETL", 0.9, False, 5),
        ("customers", "Customers ETL", 0.9, False, 6),
        ("event_orders", "Event Orders ETL", 0.5, False, 6),
        ("events", "Events ETL", 0.8, False, 7),
        ("customers", "Customers ETL", 0.6, True, 5),
        ("orders", "Orders ETL", 0.5, True, 4),
    ]
    for key, pname, frac, corrupt, days_ago in plan:
        rows, fname, ftype = SAMPLE_GENERATORS[key]()
        doc = await store_dataset(fname, ftype, rows, source="sample", description=SAMPLE_META[key]["description"])
        subset = rows[:max(1, int(len(rows) * frac))]
        subset = [dict(r) for r in subset]
        status_override = None
        if corrupt:
            spec0 = engine.build_spec(doc["name"], doc["schema"], subset)
            fk = (spec0["fk_cols"] or [spec0["key"]])[0]
            for i in range(0, len(subset), 4):
                subset[i][fk] = ""
            status_override = "FAILED"
        spec = engine.build_spec(doc["name"], doc["schema"], subset)
        result = engine.execute_pipeline(subset, doc["schema"], spec, engine.default_config(spec),
                                         pipeline_name=pname, dataset_name=doc["name"])
        started = (datetime.now(timezone.utc) - timedelta(days=days_ago, hours=days_ago)).isoformat()
        rundoc = build_run_doc(result, doc, engine.default_config(spec), pname, started, status_override)
        await db.runs.insert_one(dict(rundoc))
    logger.info("Seeding complete.")


@app.on_event("startup")
async def on_startup():
    try:
        await db.datasets.create_index("id")
        await db.runs.create_index("id")
        await seed()
    except Exception as e:
        logger.error(f"Startup seeding error: {e}")


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
