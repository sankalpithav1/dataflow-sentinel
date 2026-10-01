"""Deterministic built-in sample datasets containing intentional data-quality
problems so the application can demonstrate validation, cleansing and dedup."""
import random

COUNTRIES = ["US", "UK", "DE", "FR", "IN", "CA", "AU", "BR", "JP", "SG", "NL", "ES"]
FIRST = ["James", "Mary", "Liam", "Olivia", "Noah", "Emma", "Ava", "Sophia", "Lucas",
         "Mia", "Ethan", "Isabella", "Raj", "Priya", "Chen", "Yuki", "Hans", "Marie"]
LAST = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis",
        "Patel", "Kumar", "Wang", "Tanaka", "Muller", "Dubois", "Silva", "Kim"]
STATUSES = ["completed", "pending", "shipped", "cancelled", "refunded"]
EVENT_TYPES = ["click", "view", "purchase", "checkout", "signup", "logout", "add_to_cart"]
SOURCES = ["web", "mobile", "api", "partner"]
BAD_DATES = ["2021-13-40", "01/15/2022", "2022/03/01", "not-a-date", "31-12-2021"]
BAD_TS = ["2024-13-01T99:99:99", "not-a-timestamp", "03/01/2024 12:00", "2024-02-30T10:00:00"]
BAD_STATUS = ["done", "UNKNOWN", "???", "processing"]
BAD_EVENTS = ["scroll_xyz", "unknown", "???", "hover"]


def _email(fn, ln, rng):
    sep = rng.choice([".", "_", ""])
    dom = rng.choice(["example.com", "mail.com", "corp.io", "test.org"])
    return f"{fn.lower()}{sep}{ln.lower()}@{dom}"


def _date(rng, y0=2021, y1=2024):
    y = rng.randint(y0, y1)
    m = rng.randint(1, 12)
    d = rng.randint(1, 28)
    return f"{y:04d}-{m:02d}-{d:02d}"


def _ts(rng):
    return f"{_date(rng, 2024, 2024)}T{rng.randint(0,23):02d}:{rng.randint(0,59):02d}:{rng.randint(0,59):02d}"


def gen_customers(n=1200, seed=11):
    rng = random.Random(seed)
    rows = []
    for i in range(1, n + 1):
        fn, ln = rng.choice(FIRST), rng.choice(LAST)
        rows.append({
            "customer_id": f"C{i:05d}",
            "customer_name": f"{fn} {ln}",
            "email": _email(fn, ln, rng),
            "country": rng.choice(COUNTRIES),
            "signup_date": _date(rng),
            "age": str(rng.randint(18, 72)),
        })
    _inject(rows, rng, {
        "dup_id": ("customer_id", 34),
        "null_col": [("email", 46), ("signup_date", 22)],
        "bad_email": 28,
        "bad_num": [("age", 24)],
    })
    return rows, "customers.csv", "csv"


def gen_orders(n=2000, seed=22):
    rng = random.Random(seed)
    rows = []
    for i in range(1, n + 1):
        rows.append({
            "order_id": f"O{i:06d}",
            "customer_id": f"C{rng.randint(1, 1200):05d}",
            "order_date": _date(rng, 2023, 2024),
            "amount": str(round(rng.uniform(5, 950), 2)),
            "status": rng.choice(STATUSES),
        })
    _inject(rows, rng, {
        "dup_id": ("order_id", 58),
        "null_col": [("customer_id", 41), ("order_date", 30)],
        "bad_date": [("order_date", 36)],
        "neg_num": [("amount", 44)],
        "bad_enum": [("status", BAD_STATUS, 38)],
    })
    return rows, "orders.csv", "csv"


def gen_events(n=1800, seed=33):
    rng = random.Random(seed)
    rows = []
    for i in range(1, n + 1):
        rows.append({
            "event_id": f"E{i:07d}",
            "user_id": f"U{rng.randint(1, 900):05d}",
            "event_type": rng.choice(EVENT_TYPES),
            "event_timestamp": _ts(rng),
            "source": rng.choice(SOURCES),
        })
    _inject(rows, rng, {
        "dup_id": ("event_id", 72),
        "null_col": [("user_id", 55)],
        "bad_ts": [("event_timestamp", 40)],
        "bad_enum": [("event_type", BAD_EVENTS, 33)],
    })
    return rows, "events.json", "json"


def gen_event_orders(n=10000, seed=99):
    """Interview-demo dataset: 10,000 blended order/event records."""
    rng = random.Random(seed)
    rows = []
    for i in range(1, n + 1):
        rows.append({
            "event_id": f"EO{i:07d}",
            "order_id": f"O{rng.randint(1, 9000):06d}",
            "customer_id": f"C{rng.randint(1, 5000):05d}",
            "event_type": rng.choice(["checkout", "purchase", "refund", "view", "click"]),
            "event_timestamp": _ts(rng),
            "amount": str(round(rng.uniform(10, 1200), 2)),
            "status": rng.choice(STATUSES),
            "country": rng.choice(COUNTRIES),
        })
    _inject(rows, rng, {
        "dup_id": ("event_id", 142),
        "null_col": [("customer_id", 52), ("status", 35)],
        "bad_ts": [("event_timestamp", 26)],
        "neg_num": [("amount", 28)],
        "bad_enum": [("status", BAD_STATUS, 24)],
    })
    return rows, "event_orders.json", "json"


def _inject(rows, rng, cfg):
    n = len(rows)

    def pick(k):
        return rng.sample(range(n), min(k, n))

    if "dup_id" in cfg:
        col, k = cfg["dup_id"]
        for i in pick(k):
            src = rng.randint(0, n - 1)
            rows[i][col] = rows[src][col]
    for col, k in cfg.get("null_col", []):
        for i in pick(k):
            rows[i][col] = ""
    for i in pick(cfg.get("bad_email", 0)):
        rows[i]["email"] = rng.choice(["not-an-email", "john@", "@bad.com", "a@b", "x y@z.com"])
    for col, k in cfg.get("bad_num", []):
        for i in pick(k):
            rows[i][col] = rng.choice(["-5", "999", "abc", "200"])
    for col, k in cfg.get("neg_num", []):
        for i in pick(k):
            rows[i][col] = str(round(-rng.uniform(1, 500), 2))
    for col, k in cfg.get("bad_date", []):
        for i in pick(k):
            rows[i][col] = rng.choice(BAD_DATES)
    for col, k in cfg.get("bad_ts", []):
        for i in pick(k):
            rows[i][col] = rng.choice(BAD_TS)
    for col, bad, k in cfg.get("bad_enum", []):
        for i in pick(k):
            rows[i][col] = rng.choice(bad)


SAMPLE_GENERATORS = {
    "customers": gen_customers,
    "orders": gen_orders,
    "events": gen_events,
    "event_orders": gen_event_orders,
}

SAMPLE_META = {
    "customers": {"label": "Customers", "description": "Customer master data with duplicate IDs, missing & malformed emails, invalid ages."},
    "orders": {"label": "Orders", "description": "Sales orders with duplicate IDs, missing customer IDs, invalid dates, negative amounts, invalid statuses."},
    "events": {"label": "Events", "description": "Clickstream events with duplicates, missing user IDs, malformed timestamps, unknown event types."},
    "event_orders": {"label": "Event Orders (Interview Demo)", "description": "10,000 blended order/event records engineered for the full interview demonstration."},
}
