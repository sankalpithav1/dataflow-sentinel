"""BigQuery Standard SQL generation (Demo Mode — generates valid SQL, never deploys)."""

BQ_TYPE = {
    "STRING": "STRING", "INTEGER": "INT64", "DECIMAL": "NUMERIC",
    "BOOLEAN": "BOOL", "DATE": "DATE", "TIMESTAMP": "TIMESTAMP",
}


def map_type(t):
    return BQ_TYPE.get(t, "STRING")


def eff_type(col, schema, spec):
    """Effective BigQuery type of a column in the curated table (post-ETL)."""
    name = col.lower()
    raw = next((c["type"] for c in schema if c["name"] == col), "STRING")
    if col in spec.get("date_cols", []):
        if raw == "TIMESTAMP" or "timestamp" in name or "_ts" in name or "datetime" in name:
            return "TIMESTAMP"
        return "DATE"
    if name == "age":
        return "INT64"
    if col in spec.get("numeric_range", {}):
        return "NUMERIC"
    return map_type(raw)


def recommend(schema, spec):
    partition = None
    # prefer a semantic date column (even if raw values are dirty strings)
    for col in spec.get("date_cols", []):
        if eff_type(col, schema, spec) == "DATE":
            partition = col
            break
    if not partition:
        for col in spec.get("date_cols", []):
            partition = col
            break
    cluster = []
    if spec.get("key"):
        cluster.append(spec["key"])
    for col in spec.get("enum", {}).keys():
        if col not in cluster:
            cluster.append(col)
    for fk in spec.get("fk_cols", []):
        if fk not in cluster and len(cluster) < 4:
            cluster.append(fk)
    cluster = cluster[:4]
    return {
        "partition_column": partition,
        "cluster_columns": cluster,
        "suggested_types": [{"column": c["name"], "bigquery_type": eff_type(c["name"], schema, spec)} for c in schema],
        "partition_rationale": (f"Partitioning by {partition} reduces the amount of data scanned for date-filtered queries."
                                if partition else "No date/timestamp column detected for partitioning."),
        "cluster_rationale": (f"Clustering by {', '.join(cluster)} improves performance for queries filtering on these frequently used columns."
                              if cluster else "No clustering columns recommended."),
    }


def generate(schema, spec, params):
    dataset = params.get("dataset") or "analytics"
    table = params.get("table") or (spec.get("dataset_name") or "curated_table").replace(".csv", "").replace(".json", "")
    fq = f"`{dataset}.{table}`"
    stg = f"`{dataset}.{table}_staging`"
    key = params.get("business_key") or spec.get("key") or (schema[0]["name"] if schema else "id")
    partition = params.get("partition_column")
    clusters = params.get("cluster_columns")
    rec = recommend(schema, spec)
    if partition is None:
        partition = rec["partition_column"]
    if not clusters:
        clusters = rec["cluster_columns"]

    cols_sql = ",\n".join(f"  {c['name']} {eff_type(c['name'], schema, spec)}" for c in schema)
    create = f"CREATE TABLE IF NOT EXISTS {fq} (\n{cols_sql}\n)"
    if partition:
        create += f"\nPARTITION BY {'DATE(' + partition + ')' if eff_type(partition, schema, spec) == 'TIMESTAMP' else partition}"
    if clusters:
        create += f"\nCLUSTER BY {', '.join(clusters)}"
    create += ";"

    # Data quality SQL
    dq_parts = ["-- Data Quality checks (BigQuery Standard SQL)"]
    null_cols = spec.get("reject_null", []) or [key]
    for col in null_cols:
        dq_parts.append(f"SELECT '{col}' AS column_name, COUNTIF({col} IS NULL) AS null_count,\n"
                        f"  ROUND(SAFE_DIVIDE(COUNTIF({col} IS NULL), COUNT(*)) * 100, 2) AS null_pct\nFROM {fq};")
    dq_parts.append(f"-- Duplicate detection on business key\nSELECT {key}, COUNT(*) AS cnt\nFROM {fq}\nGROUP BY {key}\nHAVING COUNT(*) > 1;")
    for col in spec.get("date_cols", []):
        dq_parts.append(f"-- Invalid dates in {col}\nSELECT COUNT(*) AS invalid_dates\nFROM {fq}\nWHERE SAFE_CAST({col} AS DATE) IS NULL AND {col} IS NOT NULL;")
    for col in spec.get("email_cols", []):
        dq_parts.append(f"-- Invalid emails in {col}\nSELECT COUNT(*) AS invalid_emails\nFROM {fq}\n"
                        f"WHERE NOT REGEXP_CONTAINS({col}, r'^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{{2,}}$') AND {col} IS NOT NULL;")
    for col, (lo, hi) in spec.get("numeric_range", {}).items():
        cond = f"{col} < {lo}" + (f" OR {col} > {hi}" if hi is not None else "")
        dq_parts.append(f"-- Range check on {col}\nSELECT COUNT(*) AS out_of_range\nFROM {fq}\nWHERE {cond};")
    dq_sql = "\n\n".join(dq_parts)

    # Deduplication SQL
    order_col = next((c["name"] for c in schema if c["type"] in ("TIMESTAMP", "DATE")), None)
    order_expr = f"{order_col} DESC" if order_col else f"{key} DESC"
    dedup = (f"-- Deduplication: keep latest record per business key\n"
             f"CREATE OR REPLACE TABLE {fq} AS\n"
             f"SELECT * EXCEPT(row_num) FROM (\n"
             f"  SELECT *,\n"
             f"    ROW_NUMBER() OVER (\n"
             f"      PARTITION BY {key}\n"
             f"      ORDER BY {order_expr}\n"
             f"    ) AS row_num\n"
             f"  FROM {stg}\n"
             f")\nWHERE row_num = 1;")

    # MERGE SQL
    set_clause = ",\n    ".join(f"T.{c['name']} = S.{c['name']}" for c in schema if c["name"] != key)
    insert_cols = ", ".join(c["name"] for c in schema)
    insert_vals = ", ".join(f"S.{c['name']}" for c in schema)
    merge = (f"-- Incremental upsert (MERGE)\n"
             f"MERGE {fq} AS T\n"
             f"USING {stg} AS S\n"
             f"ON T.{key} = S.{key}\n"
             f"WHEN MATCHED THEN UPDATE SET\n    {set_clause}\n"
             f"WHEN NOT MATCHED THEN\n  INSERT ({insert_cols})\n  VALUES ({insert_vals});")

    # Curated SQL (staging -> curated transform)
    select_exprs = []
    for c in schema:
        name, t = c["name"], c["type"]
        if name in spec.get("email_cols", []):
            select_exprs.append(f"  LOWER(TRIM({name})) AS {name}")
        elif t == "DATE":
            select_exprs.append(f"  SAFE_CAST({name} AS DATE) AS {name}")
        elif t == "TIMESTAMP":
            select_exprs.append(f"  SAFE_CAST({name} AS TIMESTAMP) AS {name}")
        elif t in ("INTEGER",):
            select_exprs.append(f"  SAFE_CAST({name} AS INT64) AS {name}")
        elif t == "DECIMAL":
            select_exprs.append(f"  ROUND(SAFE_CAST({name} AS NUMERIC), 2) AS {name}")
        elif name in spec.get("enum", {}):
            select_exprs.append(f"  LOWER(TRIM({name})) AS {name}")
        else:
            select_exprs.append(f"  TRIM({name}) AS {name}")
    where_parts = [f"{c} IS NOT NULL" for c in (spec.get("reject_null", []) or [key])]
    for col, (lo, hi) in spec.get("numeric_range", {}).items():
        cond = f"SAFE_CAST({col} AS NUMERIC) >= {lo}"
        where_parts.append(cond)
    curated = (f"-- Staging -> Curated transformation\n"
               f"CREATE OR REPLACE TABLE {fq} AS\n"
               f"SELECT\n" + ",\n".join(select_exprs) + f"\nFROM {stg}\n"
               f"WHERE " + "\n  AND ".join(where_parts) + ";")

    return {
        "create_table": create, "dq_sql": dq_sql, "dedup_sql": dedup,
        "merge_sql": merge, "curated_sql": curated,
        "recommendation": rec,
        "params": {"dataset": dataset, "table": table, "business_key": key,
                   "partition_column": partition, "cluster_columns": clusters},
    }


def dtype(schema, name):
    for c in schema:
        if c["name"] == name:
            return c["type"]
    return "STRING"
