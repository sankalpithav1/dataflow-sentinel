# DataFlow Sentinel — PRD

## Original Problem Statement
Build DataFlow Sentinel — a BigQuery ETL & Data Quality Control Center: a production-style Data Engineer
productivity & monitoring tool demonstrating the end-to-end workflow:
RAW DATA → PROFILING → VALIDATION → TRANSFORMATION → DATA QUALITY → CURATED → BIGQUERY-READY → MONITORING.
Works immediately with built-in sample datasets; supports CSV/JSON upload. No external keys.
BigQuery is Demo Mode only (generates valid BigQuery Standard SQL, never deploys).

## User Choices
- Persistence: MongoDB (datasets, pipeline_runs persisted; survives restart).
- BigQuery: Demo Mode only (no GCP credentials).
- Scope: Full build of all 8 pages.
- Theme: Enterprise light + navy sidebar.
- Priority: Real working end-to-end logic over decoration; every button performs a real action.

## Architecture
- **Backend** (FastAPI, `/app/backend`): modular services
  - `services/engine.py` — type inference, profiling, 10 validation rules, transformation engine, pipeline
    execution (Extract→Validate→Transform→Deduplicate→Curate→Load), quality scoring, optimization suggestions.
  - `services/sqlgen.py` — BigQuery Standard SQL (CREATE TABLE w/ PARTITION/CLUSTER, DQ checks, dedup via
    ROW_NUMBER(), MERGE upsert, staging→curated), partition/cluster/type recommendations.
  - `services/sample_data.py` — 4 deterministic sample datasets with intentional quality problems
    (customers, orders, events, event_orders=10k interview demo).
  - `server.py` — all `/api` routes + startup seeding of ~13 historical runs.
- **Frontend** (React + Tailwind + shadcn + recharts, `/app/frontend/src`): 8 pages + shared Layout,
  DataTable (search/sort/paginate), RunDetailDialog, SqlBlock (copy/download), DatasetPicker, badges.
- **DB**: MongoDB collections `datasets` (with rows), `runs`.

## User Personas
- Data Engineer demonstrating ETL/DQ/BigQuery skills in a technical interview.
- Hiring manager reviewing a candidate's data-engineering control center.

## Core Requirements (static)
- Real profiling, validation, transformation, dedup, quality scoring, SQL generation.
- CSV/JSON upload with secure parsing + friendly errors (15MB limit).
- Demo Mode BigQuery; SQL labelled "BigQuery-ready", never fabricate deployment.
- Persistence across sessions.

## Implemented (2026-10-01)
- All 8 pages: Overview, Data Ingestion, Data Profiling, ETL Pipeline, Data Quality, Pipeline Monitor,
  BigQuery SQL, Pipeline Runs.
- Overview: 6 KPIs, Pipeline Health chart, Data Quality Trend, architecture diagram, recent runs, DQ issues.
- Run Demo Pipeline, Interview Demo (10k), Upload Dataset header actions.
- Profiling (column stats + charts), Data Quality engine (10 rules, failed-record drawer + CSV export).
- ETL builder with transformations + dedup key + animated stage execution + real results.
- Pipeline Monitor + Pipeline Runs with full run detail (stages, throughput, diagnostics, optimization,
  rejection reasons) and exports (clean / rejected / report CSV).
- BigQuery SQL generator (5 statement types, copy + .sql download) + design recommendations.
- Tested: 24/24 backend pytest passing; all frontend flows verified by testing agent.

## Backlog / Remaining
- P2: Collapsible sidebar / full mobile layout (currently desktop-first).
- P2: Cross-dataset referential integrity (orders.customer_id ∈ customers).
- P2: Optional real BigQuery connector when GCP env vars provided.
- P2: Idempotent seeding via sentinel document.

## Next Tasks
- Optional enhancements per user feedback.
