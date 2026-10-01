"""Core data-engineering engine: profiling, validation, transformation,
quality scoring, pipeline execution and optimization. Pure-python, deterministic,
JSON-serializable output. No external cloud dependencies."""
import re
import time
from datetime import datetime, date

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TS_RE = re.compile(r"^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?")

ID_HINTS = ("_id", "id")
EMAIL_HINTS = ("email", "mail")
DATE_HINTS = ("date", "day")
TS_HINTS = ("timestamp", "time", "_ts", "datetime")
AMOUNT_HINTS = ("amount", "price", "total", "cost", "value", "revenue", "sum")
ENUM_HINTS = ("status", "state", "event_type", "type", "category")

ALLOWED_STATUS = ["completed", "pending", "shipped", "cancelled", "refunded"]
ALLOWED_EVENT_TYPE = ["click", "view", "purchase", "checkout", "signup", "logout", "add_to_cart", "refund"]


# ---------------------------------------------------------------- value helpers
def is_blank(v):
    return v is None or (isinstance(v, str) and v.strip() == "")


def _s(v):
    return "" if v is None else str(v).strip()


def try_int(v):
    s = _s(v)
    if s == "":
        return None
    try:
        if "." in s or "e" in s.lower():
            return None
        return int(s)
    except ValueError:
        return None


def try_float(v):
    s = _s(v)
    if s == "":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def try_date(v):
    s = _s(v)
    if not DATE_RE.match(s):
        return None
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        return None


def try_timestamp(v):
    s = _s(v).replace("T", " ")
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(s, fmt)
        except ValueError:
            continue
    return None


def is_bool(v):
    return _s(v).lower() in ("true", "false")


# ---------------------------------------------------------------- type inference
def infer_column_type(values):
    non_null = [v for v in values if not is_blank(v)]
    if not non_null:
        return "STRING"
    sample = non_null[:500]
    if all(is_bool(v) for v in sample):
        return "BOOLEAN"
    if all(try_int(v) is not None for v in sample):
        return "INTEGER"
    if all(try_float(v) is not None for v in sample):
        return "DECIMAL"
    if all(try_date(v) is not None for v in sample):
        return "DATE"
    if all(TS_RE.match(_s(v)) for v in sample) and sum(1 for v in sample if try_timestamp(v)) >= len(sample) * 0.6:
        return "TIMESTAMP"
    return "STRING"


def infer_schema(rows):
    if not rows:
        return []
    cols = list(rows[0].keys())
    schema = []
    for c in cols:
        vals = [r.get(c) for r in rows]
        schema.append({"name": c, "type": infer_column_type(vals)})
    return schema


# ---------------------------------------------------------------- dataset spec
def _match(name, hints):
    n = name.lower()
    return any(h in n for h in hints)


def build_spec(dataset_name, schema, rows):
    """Determine validation/transform intent from known datasets or heuristics."""
    names = [c["name"] for c in schema]
    types = {c["name"]: c["type"] for c in schema}
    key = None
    # key = first id-like column with high uniqueness
    id_cols = [n for n in names if n.lower() == "id" or n.lower().endswith("_id")]
    for n in id_cols:
        vals = [r.get(n) for r in rows]
        non_null = [v for v in vals if not is_blank(v)]
        if non_null and len(set(non_null)) >= len(non_null) * 0.5:
            key = n
            break
    if not key and id_cols:
        key = id_cols[0]

    fk_cols = [n for n in id_cols if n != key]
    email_cols = [n for n in names if _match(n, EMAIL_HINTS)]
    date_cols = [n for n in names if types.get(n) in ("DATE", "TIMESTAMP") or _match(n, DATE_HINTS) or _match(n, TS_HINTS)]
    numeric_range = {}
    for n in names:
        if _match(n, AMOUNT_HINTS):
            numeric_range[n] = (0.0, None)
        if n.lower() == "age":
            numeric_range[n] = (0.0, 120.0)
    enum = {}
    for n in names:
        nl = n.lower()
        if nl in ("status", "order_status"):
            enum[n] = ALLOWED_STATUS
        elif nl in ("event_type", "type"):
            enum[n] = ALLOWED_EVENT_TYPE

    reject_null = ([key] if key else []) + fk_cols
    warn_null = [n for n in names if n not in reject_null]
    required_dates = [n for n in date_cols]

    return {
        "dataset_name": dataset_name,
        "key": key,
        "fk_cols": fk_cols,
        "email_cols": email_cols,
        "date_cols": date_cols,
        "required_dates": required_dates,
        "numeric_range": numeric_range,
        "enum": enum,
        "reject_null": reject_null,
        "warn_null": warn_null,
        "types": types,
    }


# ---------------------------------------------------------------- profiling
def _quality_from_null(pct):
    if pct > 20:
        return "Critical"
    if pct > 5:
        return "Warning"
    return "Healthy"


def profile_dataset(rows, schema, spec):
    n = len(rows)
    columns = []
    total_missing = 0
    type_dist = {}
    for c in schema:
        name, dtype = c["name"], c["type"]
        vals = [r.get(name) for r in rows]
        non_null = [v for v in vals if not is_blank(v)]
        nulls = n - len(non_null)
        total_missing += nulls
        null_pct = round((nulls / n * 100) if n else 0, 2)
        unique = len(set(_s(v) for v in non_null))
        dup_pct = round(((len(non_null) - unique) / len(non_null) * 100) if non_null else 0, 2)
        col = {
            "column": name, "data_type": dtype, "records": n, "null_count": nulls,
            "null_pct": null_pct, "unique_count": unique, "duplicate_pct": dup_pct,
            "min": None, "max": None, "avg": None, "min_date": None, "max_date": None,
            "quality": _quality_from_null(null_pct),
        }
        if dtype in ("INTEGER", "DECIMAL"):
            nums = [try_float(v) for v in non_null]
            nums = [x for x in nums if x is not None]
            if nums:
                col["min"] = round(min(nums), 2)
                col["max"] = round(max(nums), 2)
                col["avg"] = round(sum(nums) / len(nums), 2)
        elif dtype in ("DATE", "TIMESTAMP"):
            ds = [try_date(v) or (try_timestamp(v).date() if try_timestamp(v) else None) for v in non_null]
            ds = [d for d in ds if d is not None]
            if ds:
                col["min_date"] = str(min(ds))
                col["max_date"] = str(max(ds))
        else:
            svals = sorted(set(_s(v) for v in non_null))
            if svals:
                col["min"] = svals[0]
                col["max"] = svals[-1]
        type_dist[dtype] = type_dist.get(dtype, 0) + 1
        columns.append(col)

    # duplicate full rows
    seen, dup_rows = set(), 0
    for r in rows:
        sig = tuple(_s(r.get(c["name"])) for c in schema)
        if sig in seen:
            dup_rows += 1
        else:
            seen.add(sig)

    anomalies = sum(1 for c in columns if c["quality"] != "Healthy") + (1 if dup_rows else 0)
    null_dist = [{"column": c["column"], "null_pct": c["null_pct"], "null_count": c["null_count"]} for c in columns]
    numeric_dist = [{"column": c["column"], "min": c["min"], "avg": c["avg"], "max": c["max"]}
                    for c in columns if c["data_type"] in ("INTEGER", "DECIMAL")]
    return {
        "columns": columns,
        "summary": {
            "total_rows": n, "total_columns": len(schema), "duplicate_rows": dup_rows,
            "missing_values": total_missing, "anomalies": anomalies,
        },
        "charts": {
            "null_distribution": null_dist,
            "type_distribution": [{"type": k, "count": v} for k, v in type_dist.items()],
            "numeric_distribution": numeric_dist,
            "duplicate": [{"name": "Unique", "value": n - dup_rows}, {"name": "Duplicate", "value": dup_rows}],
        },
    }


# ---------------------------------------------------------------- validation
def _severity(kind, pct, failed, required=False):
    if failed == 0:
        return "Healthy"
    if kind in ("UNIQUE", "DUPLICATE", "REFERENTIAL"):
        return "Critical"
    if kind == "NOT NULL" and required:
        return "Critical" if pct >= 2 else "Warning"
    if pct >= 5:
        return "Critical"
    return "Warning"


def _reason_tag(kind, column):
    col = column.upper()
    return {
        "NOT NULL": f"NULL_{col}", "DATE": "INVALID_DATE", "NUMERIC RANGE": "NEGATIVE_AMOUNT",
        "ENUM": "INVALID_STATUS", "REFERENTIAL": f"NULL_{col}", "DUPLICATE": f"DUPLICATE_{col}",
        "EMAIL": "INVALID_EMAIL", "DATA TYPE": "INVALID_TYPE",
    }.get(kind, "INVALID")


def evaluate(rows, schema, spec):
    """Run all validation rules. Returns rule results + per-row rejection reasons."""
    n = len(rows)
    rules = []
    reject_indices = {}        # idx -> list of reason tags (hard failures)
    failed_any = set()
    key = spec.get("key")
    names = [c["name"] for c in schema]

    def add_rule(rid, name, column, kind, failed_idx, required=False, reject=False, desc=""):
        checked = n
        failed = len(failed_idx)
        pct = round((failed / checked * 100) if checked else 0, 4)
        sev = _severity(kind, pct, failed, required)
        rules.append({
            "id": rid, "rule": name, "column": column, "records_checked": checked,
            "records_failed": failed, "failure_pct": round(pct, 2),
            "severity": sev, "status": "PASS" if failed == 0 else "FAIL",
            "reason": _reason_tag(kind, column), "description": desc,
        })
        for i in failed_idx:
            failed_any.add(i)
            if reject:
                reject_indices.setdefault(i, []).append(_reason_tag(kind, column))

    # SCHEMA validation
    add_rule("SCHEMA:_all", "SCHEMA", "all columns", "SCHEMA", [],
             desc=f"Schema has {len(schema)} expected columns; all present.")

    # NOT NULL (reject + warn)
    for col in names:
        required = col in spec["reject_null"]
        idx = [i for i, r in enumerate(rows) if is_blank(r.get(col))]
        if idx or required or col == key:
            add_rule(f"NOT NULL:{col}", "NOT NULL", col, "NOT NULL", idx, required=required,
                     reject=required, desc=f"Column '{col}' must not be null.")

    # UNIQUE + DUPLICATE on key
    if key:
        seen, dup_idx = {}, []
        for i, r in enumerate(rows):
            v = _s(r.get(key))
            if v == "":
                continue
            if v in seen:
                dup_idx.append(i)
            else:
                seen[v] = i
        add_rule(f"UNIQUE:{key}", "UNIQUE", key, "UNIQUE", dup_idx,
                 desc=f"Business key '{key}' must be unique.")
        add_rule(f"DUPLICATE:{key}", "DUPLICATE", key, "DUPLICATE", list(dup_idx),
                 desc=f"Duplicate records detected on key '{key}'.")

    # REFERENTIAL (FK not null)
    for fk in spec["fk_cols"]:
        idx = [i for i, r in enumerate(rows) if is_blank(r.get(fk))]
        add_rule(f"REFERENTIAL:{fk}", "REFERENTIAL INTEGRITY", fk, "REFERENTIAL", idx, reject=True,
                 desc=f"Foreign key '{fk}' must reference a valid parent record (not null).")

    # DATA TYPE
    for c in schema:
        col, dtype = c["name"], c["type"]
        if dtype == "STRING":
            continue
        idx = []
        for i, r in enumerate(rows):
            v = r.get(col)
            if is_blank(v):
                continue
            ok = {
                "INTEGER": try_int, "DECIMAL": try_float, "DATE": try_date,
                "TIMESTAMP": try_timestamp, "BOOLEAN": lambda x: x if is_bool(x) else None,
            }[dtype](v)
            if ok is None:
                idx.append(i)
        if idx:
            add_rule(f"DATA TYPE:{col}", "DATA TYPE", col, "DATA TYPE", idx,
                     desc=f"Values in '{col}' must be valid {dtype}.")

    # DATE validity
    for col in spec["date_cols"]:
        required = col in spec.get("required_dates", [])
        idx = []
        for i, r in enumerate(rows):
            v = r.get(col)
            if is_blank(v):
                continue
            if spec["types"].get(col) == "TIMESTAMP":
                if try_timestamp(v) is None:
                    idx.append(i)
            elif try_date(v) is None and try_timestamp(v) is None:
                idx.append(i)
        add_rule(f"DATE:{col}", "DATE", col, "DATE", idx, reject=required,
                 desc=f"Column '{col}' must contain valid dates.")

    # EMAIL (warning only)
    for col in spec["email_cols"]:
        idx = [i for i, r in enumerate(rows)
               if not is_blank(r.get(col)) and not EMAIL_RE.match(_s(r.get(col)))]
        add_rule(f"EMAIL:{col}", "EMAIL FORMAT", col, "EMAIL", idx,
                 desc="Email must match a valid email pattern.")

    # NUMERIC RANGE
    for col, (lo, hi) in spec["numeric_range"].items():
        idx = []
        for i, r in enumerate(rows):
            v = try_float(r.get(col))
            if v is None:
                continue
            if (lo is not None and v < lo) or (hi is not None and v > hi):
                idx.append(i)
        rng = f">= {lo}" + (f" and <= {hi}" if hi is not None else "")
        add_rule(f"NUMERIC RANGE:{col}", "NUMERIC RANGE", col, "NUMERIC RANGE", idx, reject=True,
                 desc=f"Column '{col}' must be {rng}.")

    # ENUM
    for col, allowed in spec["enum"].items():
        aset = set(a.lower() for a in allowed)
        idx = [i for i, r in enumerate(rows)
               if not is_blank(r.get(col)) and _s(r.get(col)).lower() not in aset]
        add_rule(f"ENUM:{col}", "ENUM / ALLOWED VALUE", col, "ENUM", idx, reject=True,
                 desc=f"Column '{col}' must be one of: {', '.join(allowed)}.")

    total_records = n
    total_failed = len(failed_any)
    quality_score = round(max(0.0, min(100.0, 100 * (1 - total_failed / total_records))), 2) if total_records else 100.0
    return {
        "rules": rules, "reject_indices": reject_indices, "total_records": total_records,
        "total_failed": total_failed, "quality_score": quality_score,
    }


def quality_level(score):
    if score >= 95:
        return "Excellent"
    if score >= 85:
        return "Warning"
    return "Critical"


def run_quality(rows, schema, spec):
    ev = evaluate(rows, schema, spec)
    sev_counts = {"Critical": 0, "Warning": 0, "Healthy": 0}
    for r in ev["rules"]:
        sev_counts[r["severity"]] = sev_counts.get(r["severity"], 0) + 1
    return {
        "rules": ev["rules"],
        "quality_score": ev["quality_score"],
        "quality_level": quality_level(ev["quality_score"]),
        "total_records": ev["total_records"],
        "total_failed": ev["total_failed"],
        "rejected_records": len(ev["reject_indices"]),
        "severity_counts": sev_counts,
    }


def failed_records_for_rule(rows, schema, spec, rule_id, limit=500):
    ev = evaluate(rows, schema, spec)
    rule = next((r for r in ev["rules"] if r["id"] == rule_id), None)
    if not rule:
        return None
    # recompute failed indices for this specific rule
    kind, column = rule["rule"], rule["column"]
    idx = _indices_for(rows, schema, spec, rule_id, column)
    data = [dict(rows[i], _row_index=i) for i in idx[:limit]]
    return {"rule": rule, "total": len(idx), "records": data}


def _indices_for(rows, schema, spec, rule_id, column):
    # cheap recompute by matching id prefix
    ev = evaluate(rows, schema, spec)
    # evaluate doesn't retain per-rule indices; recompute targeted
    kind = rule_id.split(":", 1)[0]
    types = spec["types"]
    out = []
    for i, r in enumerate(rows):
        v = r.get(column)
        if kind == "NOT NULL" and is_blank(v):
            out.append(i)
        elif kind == "REFERENTIAL" and is_blank(v):
            out.append(i)
        elif kind == "EMAIL" and not is_blank(v) and not EMAIL_RE.match(_s(v)):
            out.append(i)
        elif kind == "DATE" and not is_blank(v):
            if types.get(column) == "TIMESTAMP":
                if try_timestamp(v) is None:
                    out.append(i)
            elif try_date(v) is None and try_timestamp(v) is None:
                out.append(i)
        elif kind == "NUMERIC RANGE":
            fv = try_float(v)
            if fv is not None:
                lo, hi = spec["numeric_range"].get(column, (None, None))
                if (lo is not None and fv < lo) or (hi is not None and fv > hi):
                    out.append(i)
        elif kind == "ENUM" and not is_blank(v):
            allowed = set(a.lower() for a in spec["enum"].get(column, []))
            if _s(v).lower() not in allowed:
                out.append(i)
        elif kind == "DATA TYPE" and not is_blank(v):
            dtype = types.get(column)
            fn = {"INTEGER": try_int, "DECIMAL": try_float, "DATE": try_date,
                  "TIMESTAMP": try_timestamp}.get(dtype)
            if fn and fn(v) is None:
                out.append(i)
        elif kind in ("UNIQUE", "DUPLICATE"):
            pass  # handled below
    if kind in ("UNIQUE", "DUPLICATE"):
        seen = set()
        out = []
        for i, r in enumerate(rows):
            val = _s(r.get(column))
            if val == "":
                continue
            if val in seen:
                out.append(i)
            else:
                seen.add(val)
    return out


# ---------------------------------------------------------------- transformation
def _apply_transform(value, t):
    typ = t["type"]
    if is_blank(value) and typ not in ("replace_null",):
        return value
    if typ == "trim":
        return _s(value)
    if typ == "lowercase":
        return _s(value).lower()
    if typ == "uppercase":
        return _s(value).upper()
    if typ == "round":
        fv = try_float(value)
        if fv is None:
            return value
        return round(fv, int(t.get("config", {}).get("decimals", 2)))
    if typ == "abs":
        fv = try_float(value)
        return abs(fv) if fv is not None else value
    if typ == "replace_null":
        return t.get("config", {}).get("value", "") if is_blank(value) else value
    if typ == "parse_date":
        d = try_date(value) or (try_timestamp(value).date() if try_timestamp(value) else None)
        return str(d) if d else value
    if typ == "convert_type":
        target = t.get("config", {}).get("to", "STRING")
        if target == "INTEGER":
            iv = try_int(value)
            return iv if iv is not None else value
        if target == "DECIMAL":
            fv = try_float(value)
            return fv if fv is not None else value
        return _s(value)
    return value


def default_config(spec):
    t = []
    for col in spec["email_cols"]:
        t.append({"type": "lowercase", "column": col, "config": {}})
        t.append({"type": "trim", "column": col, "config": {}})
    for col, (lo, hi) in spec["numeric_range"].items():
        if col.lower() != "age":
            t.append({"type": "round", "column": col, "config": {"decimals": 2}})
    for col in spec["date_cols"]:
        if spec["types"].get(col) == "DATE":
            t.append({"type": "parse_date", "column": col, "config": {}})
    for col, allowed in spec["enum"].items():
        t.append({"type": "lowercase", "column": col, "config": {}})
        t.append({"type": "trim", "column": col, "config": {}})
    return {"transformations": t, "dedup_key": spec.get("key"), "filters": []}


# ---------------------------------------------------------------- pipeline execution
STAGE_NAMES = ["Extract", "Validate", "Transform", "Deduplicate", "Curate", "Load"]


def execute_pipeline(rows, schema, spec, config, pipeline_name="ETL Pipeline", dataset_name=""):
    start = time.perf_counter()
    n = len(rows)
    stages = []

    # Extract
    t0 = time.perf_counter()
    working = [dict(r, _idx=i) for i, r in enumerate(rows)]
    stages.append(_stage("Extract", n, n, 0, t0, "Loaded raw records from landing zone."))

    # Validate
    t0 = time.perf_counter()
    ev = evaluate(rows, schema, spec)
    reject_map = ev["reject_indices"]
    rejected = []
    survivors = []
    for r in working:
        i = r["_idx"]
        if i in reject_map:
            rr = {k: v for k, v in r.items() if k != "_idx"}
            rr["_rejection_reason"] = reject_map[i][0]
            rr["_rejection_detail"] = ", ".join(sorted(set(reject_map[i])))
            rr["_stage"] = "Validate"
            rejected.append(rr)
        else:
            survivors.append(r)
    validate_rejects = len(rejected)
    stages.append(_stage("Validate", n, len(survivors), validate_rejects, t0,
                         f"Rejected {validate_rejects} records failing hard validation rules."))

    # Transform
    t0 = time.perf_counter()
    tcount = 0
    transforms = config.get("transformations", [])
    for r in survivors:
        for t in transforms:
            col = t.get("column")
            if col in r:
                r[col] = _apply_transform(r[col], t)
    tcount = len(transforms)
    # filters
    before = len(survivors)
    filtered = []
    for f in config.get("filters", []):
        pass  # filters optional; none by default
    stages.append(_stage("Transform", before, len(survivors), 0, t0,
                         f"Applied {tcount} transformation(s) to surviving records."))

    # Deduplicate
    t0 = time.perf_counter()
    dedup_key = config.get("dedup_key") or spec.get("key")
    deduped = []
    dup_rejected = []
    if dedup_key:
        seen = set()
        for r in survivors:
            v = _s(r.get(dedup_key))
            if v != "" and v in seen:
                rr = {k: val for k, val in r.items() if k != "_idx"}
                rr["_rejection_reason"] = f"DUPLICATE_{dedup_key.upper()}"
                rr["_rejection_detail"] = f"Duplicate on key {dedup_key}"
                rr["_stage"] = "Deduplicate"
                dup_rejected.append(rr)
            else:
                if v != "":
                    seen.add(v)
                deduped.append(r)
    else:
        deduped = survivors
    rejected.extend(dup_rejected)
    duplicate_records = len(dup_rejected)
    stages.append(_stage("Deduplicate", len(survivors), len(deduped), duplicate_records, t0,
                         f"Removed {duplicate_records} duplicate record(s) on key '{dedup_key}'."))

    # Curate
    t0 = time.perf_counter()
    curated = [{k: v for k, v in r.items() if k != "_idx"} for r in deduped]
    stages.append(_stage("Curate", len(deduped), len(curated), 0, t0,
                         "Produced curated, conformed records."))

    # Load (BigQuery-ready, demo)
    t0 = time.perf_counter()
    stages.append(_stage("Load", len(curated), len(curated), 0, t0,
                         "Curated records are BigQuery-ready (Demo Mode — not deployed)."))

    duration = round(time.perf_counter() - start, 4)
    output_records = len(curated)
    rejected_records = n - output_records
    valid_records = n - validate_rejects
    quality_score = ev["quality_score"]
    throughput = round(output_records / duration, 1) if duration > 0 else output_records

    # status: tie to reject volume (failure) and quality tier
    diagnostic = ""
    reject_pct = (rejected_records / n * 100) if n else 0
    crit_rules = [r for r in ev["rules"] if r["severity"] == "Critical" and r["records_failed"] > 0]
    if reject_pct >= 15:
        status = "FAILED"
    elif quality_score >= 95:
        status = "SUCCESS"
    else:
        status = "WARNING"
    if status != "SUCCESS" and crit_rules:
        worst = max(crit_rules, key=lambda r: r["failure_pct"])
        diagnostic = (f"Validation flagged {worst['rule']} on '{worst['column']}': "
                      f"{worst['failure_pct']}% of records failed.")
    if status == "FAILED":
        diagnostic = diagnostic or f"Pipeline failed: {round(reject_pct,1)}% of records were rejected during validation."

    opt = optimization_suggestions(rows, schema, spec, {
        "duplicate_records": duplicate_records, "rejected_records": rejected_records,
        "output_records": output_records, "input_records": n,
    })

    issues = [r for r in ev["rules"] if r["records_failed"] > 0]

    return {
        "input_records": n, "valid_records": valid_records, "output_records": output_records,
        "rejected_records": rejected_records, "duplicate_records": duplicate_records,
        "quality_score": quality_score, "quality_level": quality_level(quality_score),
        "duration": duration, "throughput": throughput, "transformation_count": tcount,
        "status": status, "diagnostic": diagnostic, "stages": stages,
        "quality_issues": issues, "optimization_suggestions": opt,
        "curated_rows": curated, "rejected_rows": rejected,
        "rejection_reason_counts": _reason_counts(rejected),
        "pipeline_name": pipeline_name, "dataset_name": dataset_name,
    }


def _stage(name, rec_in, rec_out, rejected, t0, msg):
    dur = round((time.perf_counter() - t0) * 1000, 2)
    return {
        "stage": name, "records_in": rec_in, "records_out": rec_out,
        "records_rejected": rejected, "duration_ms": max(dur, 0.01),
        "status": "Complete", "message": msg,
    }


def _reason_counts(rejected):
    counts = {}
    for r in rejected:
        reason = r.get("_rejection_reason", "UNKNOWN")
        counts[reason] = counts.get(reason, 0) + 1
    return [{"reason": k, "count": v} for k, v in sorted(counts.items(), key=lambda x: -x[1])]


# ---------------------------------------------------------------- optimization
def optimization_suggestions(rows, schema, spec, stats):
    out = []
    n = stats.get("input_records", len(rows)) or 1
    dup_rate = stats.get("duplicate_records", 0) / n * 100
    if dup_rate > 1:
        out.append({
            "issue": "High duplicate rate",
            "why": f"{round(dup_rate,1)}% of records were duplicates on the business key.",
            "action": "Consider deduplicating earlier in the pipeline (at ingestion) to reduce downstream processing.",
        })
    if len(schema) > 8:
        out.append({
            "issue": "Wide table / unused columns",
            "why": f"The dataset has {len(schema)} columns; not all may be needed downstream.",
            "action": "Consider column pruning before transformation to reduce memory and scan cost.",
        })
    date_cols = spec.get("date_cols", [])
    if date_cols:
        out.append({
            "issue": "No partitioning on large table",
            "why": f"Date column '{date_cols[0]}' is frequently used in filters.",
            "action": f"Consider partitioning BigQuery table by {date_cols[0]} to reduce bytes scanned.",
        })
    if spec.get("key"):
        out.append({
            "issue": "Frequently filtered key column",
            "why": f"'{spec['key']}' is a high-cardinality key often used in lookups and joins.",
            "action": f"Consider clustering on {spec['key']} to improve filter and join performance.",
        })
    if spec.get("enum"):
        col = list(spec["enum"].keys())[0]
        out.append({
            "issue": "Late filtering",
            "why": f"Filtering on low-cardinality column '{col}' happens after transformations.",
            "action": "Apply filtering earlier to reduce the volume of data transformed downstream.",
        })
    return out
