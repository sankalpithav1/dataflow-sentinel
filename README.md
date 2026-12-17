# DataFlow Sentinel

**An enterprise-style data engineering platform for ETL processing, data quality assessment, pipeline monitoring, and BigQuery SQL generation.**

DataFlow Sentinel demonstrates an end-to-end data pipeline workflow: ingesting datasets, profiling data, validating quality, applying transformations, removing duplicates, and preparing curated outputs for analytics.

> **Project scope:** BigQuery integration is currently in Demo Mode. The application prepares BigQuery-ready output and SQL, but does not write to a live BigQuery environment.

## Key Features

- **Data Ingestion:** Work with sample datasets, including customers, orders, events, and event orders.
- **Data Profiling:** Examine dataset structure, data types, null values, and duplicate patterns.
- **Data Quality:** Identify validation failures such as missing values, duplicate identifiers, invalid dates, and invalid numeric values.
- **ETL Processing:** Execute extraction, validation, transformation, deduplication, curation, and load-preparation stages.
- **Pipeline Monitoring:** Track execution status, record counts, quality scores, throughput, and duration.
- **Execution Reports:** Review pipeline results, rejected records, and quality issues.
- **BigQuery SQL Generation:** Prepare SQL and optimization suggestions for analytical workloads.

## Architecture

```mermaid
flowchart TD
    A[User] --> B[React Frontend]
    B --> C[FastAPI Backend]
    C --> D[Data Ingestion]
    D --> E[Data Profiling]
    E --> F[Data Quality Validation]
    F --> G[Transformations]
    G --> H[Deduplication]
    H --> I[Curated Output]
    C --> J[MongoDB]
    I --> K[BigQuery-Ready Output]
    K --> L[BigQuery SQL Demo Mode]
```

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, JavaScript, CRACO |
| Backend | Python, FastAPI |
| Data Processing | Pandas, NumPy |
| Database | MongoDB Atlas, Motor |
| API Communication | REST APIs, Axios |
| Analytics Preparation | BigQuery SQL generation (Demo Mode) |

## ETL Workflow

1. **Extract:** Load records from the selected dataset.
2. **Validate:** Apply data quality and validation rules.
3. **Transform:** Standardize fields and normalize values.
4. **Deduplicate:** Identify and remove duplicate event identifiers.
5. **Curate:** Prepare validated records for analytical consumption.
6. **Load Preparation:** Produce BigQuery-ready output in Demo Mode.

## Sample Execution Results

The following results are from a sample execution using the `event_orders` dataset.

| Metric | Result |
|---|---:|
| Input records | 10,000 |
| Valid records after validation | 9,870 |
| Output records | 9,731 |
| Rejected records | 269 |
| Duplicates removed | 139 |
| Quality score | 96.94% |
| Execution duration | 351 ms |
| Pipeline status | SUCCESS |

The pipeline applies five transformations, including trimming and lowercasing selected text fields and rounding monetary values to two decimal places.

These figures represent a demonstration run on the supplied sample dataset, not a production workload benchmark.

## Repository Structure

```text
dataflow-sentinel/
├── backend/          # FastAPI backend and data processing
├── frontend/         # React application
├── tests/            # Test assets
├── test_reports/     # Test reports
├── memory/           # Project support files
├── README.md
└── .gitignore
```

## Running the Project

### Prerequisites

- Python
- Node.js and Yarn
- MongoDB Atlas account or a compatible MongoDB deployment

### Backend

```bash
cd backend
pip install -r requirements.txt
```

Create a `backend/.env` file:

```env
MONGO_URL="your_mongodb_connection_string"
DB_NAME="dataflow_sentinel"
```

Start the API:

```bash
python -m uvicorn server:app --host 0.0.0.0 --port 8000
```

### Frontend

Create `frontend/.env`:

```env
REACT_APP_BACKEND_URL=http://localhost:8000
```

Install dependencies and start the application:

```bash
cd frontend
yarn install
yarn start
```

The frontend runs on port `3000` by default, and the backend API runs on port `8000`.

## Important Notes

- Configure your own MongoDB connection string.
- Never commit `.env` files, passwords, or API credentials.
- BigQuery functionality is currently demonstrated through SQL generation and load preparation; live BigQuery deployment is not included.
- Sample pipeline metrics are illustrative results from the included demonstration dataset.

## Project Objective

DataFlow Sentinel is a portfolio project demonstrating practical data engineering concepts: ETL orchestration, data validation, transformation, deduplication, monitoring, reporting, and analytical data preparation.
