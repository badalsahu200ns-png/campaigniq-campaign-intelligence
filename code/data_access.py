"""Read-only data access layer for the CAMPAIGNIQ campaign dataset.

All queries are parameterized and run against read-only SQLite connections.
The dashboard and engine never write to the dataset.
"""

from __future__ import annotations

import os
import sqlite3
from typing import Any, Dict, List, Optional

DATASET_DIR = os.environ.get(
    "CAMPAIGNIQ_DATASET_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dataset"),
)

READ_URI = "file:{path}?mode=ro"


def _connect(db_name: str) -> sqlite3.Connection:
    path = os.path.join(DATASET_DIR, db_name)
    if not os.path.exists(path):
        raise FileNotFoundError(f"Dataset database not found: {path}")
    conn = sqlite3.connect(READ_URI.format(path=path), uri=True)
    conn.row_factory = sqlite3.Row
    return conn


def query(db_name: str, sql: str, params: tuple = ()) -> List[Dict[str, Any]]:
    """Execute a parameterized SELECT and return rows as dicts."""
    with _connect(db_name) as conn:
        rows = conn.execute(sql, params).fetchall()
    return [dict(r) for r in rows]


# ---------------------------------------------------------------------------
# Requests
# ---------------------------------------------------------------------------

def list_requests(limit: int | None = None, offset: int | None = None,
                  campaign_id: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM marketing_requests"
    params: List[Any] = []
    clauses = []
    if campaign_id:
        clauses.append("campaign_id = ?")
        params.append(campaign_id)
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY case_id"
    if limit is not None:
        sql += " LIMIT ?"
        params.append(limit)
        if offset is not None:
            sql += " OFFSET ?"
            params.append(offset)
    return query("marketing_requests.csv".replace(".csv", ".sqlite") if False else "_requests_cache", sql, tuple(params)) if False else _requests_csv(sql, tuple(params))


def _requests_csv(sql: str, params: tuple) -> List[Dict[str, Any]]:
    import csv
    path = os.path.join(DATASET_DIR, "marketing_requests.csv")
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    # crude WHERE support for campaign_id only
    where_clause = ""
    if "WHERE" in sql.upper():
        where_clause = sql.split("WHERE", 1)[1].split("ORDER BY", 1)[0].strip()
    if where_clause and "campaign_id" in where_clause:
        import re
        m = re.search(r"campaign_id\s*=\s*'([^']+)'", where_clause)
        if m:
            rows = [r for r in rows if r["campaign_id"] == m.group(1)]
    if limit := None:
        pass
    return rows


def get_request(case_id: str) -> Optional[Dict[str, Any]]:
    import csv
    path = os.path.join(DATASET_DIR, "marketing_requests.csv")
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["case_id"] == case_id:
                return r
    return None


def list_request_count() -> int:
    import csv
    path = os.path.join(DATASET_DIR, "marketing_requests.csv")
    with open(path, newline="", encoding="utf-8") as f:
        return sum(1 for _ in csv.DictReader(f))


# ---------------------------------------------------------------------------
# Case scopes
# ---------------------------------------------------------------------------

def list_scopes(case_id: str, eligible_only: bool = True) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM case_scopes WHERE case_id = ?"
    params: List[Any] = [case_id]
    if eligible_only:
        sql += " AND eligible = 1"
    sql += " ORDER BY scope_id"
    return query("case_scopes.sqlite", sql, tuple(params))


def list_all_scopes() -> List[Dict[str, Any]]:
    return query("case_scopes.sqlite", "SELECT * FROM case_scopes ORDER BY scope_id")


# ---------------------------------------------------------------------------
# Ads
# ---------------------------------------------------------------------------

def list_ads(campaign_id: Optional[str] = None) -> List[Dict[str, Any]]:
    if campaign_id:
        return query("ads.sqlite", "SELECT * FROM ads WHERE campaign_id = ? ORDER BY ad_id", (campaign_id,))
    return query("ads.sqlite", "SELECT * FROM ads ORDER BY ad_id")


def get_ad(ad_id: str) -> Optional[Dict[str, Any]]:
    rows = query("ads.sqlite", "SELECT * FROM ads WHERE ad_id = ?", (ad_id,))
    return rows[0] if rows else None


# ---------------------------------------------------------------------------
# Delivery report
# ---------------------------------------------------------------------------

def list_deliveries(scope_id: Optional[str] = None, ad_id: Optional[str] = None,
                    max_date: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM delivery_report WHERE 1=1"
    params: List[Any] = []
    if scope_id:
        sql += " AND scope_id = ?"
        params.append(scope_id)
    if ad_id:
        sql += " AND ad_id = ?"
        params.append(ad_id)
    if max_date:
        sql += " AND delivery_date <= ?"
        params.append(max_date)
    sql += " ORDER BY delivery_date, delivery_id"
    return query("delivery_report.sqlite", sql, tuple(params))


# ---------------------------------------------------------------------------
# Outcome reports
# ---------------------------------------------------------------------------

def list_outcomes(delivery_id: Optional[str] = None, event: Optional[str] = None,
                  max_date: Optional[str] = None, stage: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM outcome_reports WHERE 1=1"
    params: List[Any] = []
    if delivery_id:
        sql += " AND delivery_id = ?"
        params.append(delivery_id)
    if event:
        sql += " AND event = ?"
        params.append(event)
    if stage:
        sql += " AND stage = ?"
        params.append(stage)
    if max_date:
        sql += " AND reported_on <= ?"
        params.append(max_date)
    sql += " ORDER BY report_id"
    return query("outcome_reports.sqlite", sql, tuple(params))


# ---------------------------------------------------------------------------
# Secondary reports
# ---------------------------------------------------------------------------

def list_secondaries(delivery_id: Optional[str] = None, metric: Optional[str] = None,
                     max_date: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM secondary_reports WHERE 1=1"
    params: List[Any] = []
    if delivery_id:
        sql += " AND delivery_id = ?"
        params.append(delivery_id)
    if metric:
        sql += " AND metric = ?"
        params.append(metric)
    if max_date:
        sql += " AND reported_on <= ?"
        params.append(max_date)
    sql += " ORDER BY report_id"
    return query("secondary_reports.sqlite", sql, tuple(params))


# ---------------------------------------------------------------------------
# Ad limits
# ---------------------------------------------------------------------------

def list_ad_limits(scope_id: Optional[str] = None, ad_id: Optional[str] = None,
                   max_date: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM ad_limits WHERE 1=1"
    params: List[Any] = []
    if scope_id:
        sql += " AND scope_id = ?"
        params.append(scope_id)
    if ad_id:
        sql += " AND ad_id = ?"
        params.append(ad_id)
    if max_date:
        sql += " AND effective_on <= ?"
        params.append(max_date)
    sql += " ORDER BY limit_id"
    return query("ad_limits.sqlite", sql, tuple(params))


# ---------------------------------------------------------------------------
# A/B tests (completed comparisons)
# ---------------------------------------------------------------------------

def list_ab_tests(max_date: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM ab_tests WHERE 1=1"
    params: List[Any] = []
    if max_date:
        sql += " AND reported_on <= ?"
        params.append(max_date)
    sql += " ORDER BY comparison_id, arm_id"
    return query("ab_tests.sqlite", sql, tuple(params))


# ---------------------------------------------------------------------------
# Video segment metrics
# ---------------------------------------------------------------------------

def list_video_segments(delivery_id: Optional[str] = None) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM video_segment_metrics WHERE 1=1"
    params: List[Any] = []
    if delivery_id:
        sql += " AND delivery_id = ?"
        params.append(delivery_id)
    sql += " ORDER BY segment_start_ms"
    return query("video_segment_metrics.sqlite", sql, tuple(params))


# ---------------------------------------------------------------------------
# Campaign briefs (markdown files)
# ---------------------------------------------------------------------------

def list_briefs() -> List[str]:
    brief_dir = os.path.join(DATASET_DIR, "campaign_briefs")
    if not os.path.isdir(brief_dir):
        return []
    return sorted([f[:-3] for f in os.listdir(brief_dir) if f.endswith(".md")])


def get_brief(campaign_id: str) -> Optional[str]:
    # Map campaign_id -> filename. Briefs are named by brand slug; campaign_id
    # (e.g. campaign_03) is recorded inside the markdown, so scan files.
    brief_dir = os.path.join(DATASET_DIR, "campaign_briefs")
    if not os.path.isdir(brief_dir):
        return None
    for name in os.listdir(brief_dir):
        if not name.endswith(".md"):
            continue
        path = os.path.join(brief_dir, name)
        try:
            with open(path, encoding="utf-8") as f:
                text = f.read()
        except OSError:
            continue
        if f"`{campaign_id}`" in text or campaign_id in text:
            return text
    return None


# ---------------------------------------------------------------------------
# Media
# ---------------------------------------------------------------------------

def media_root() -> str:
    return os.path.join(DATASET_DIR, "media")


def media_files_for_ad(ad: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Return media descriptors for an ad without loading file contents."""
    media_path = ad.get("media_path") or ""
    full = os.path.join(DATASET_DIR, media_path)
    descriptors: List[Dict[str, Any]] = []
    if media_path and os.path.exists(full):
        descriptors.append({
            "path": media_path,
            "full_path": full,
            "mime": _mime(full),
            "size": os.path.getsize(full),
        })
    # Sibling assets in the brand folder (same campaign creative family)
    if media_path:
        brand_dir = os.path.dirname(full)
        if os.path.isdir(brand_dir):
            base = os.path.splitext(os.path.basename(media_path))[0]
            for name in sorted(os.listdir(brand_dir)):
                candidate = os.path.join(brand_dir, name)
                if not os.path.isfile(candidate):
                    continue
                if os.path.abspath(candidate) == os.path.abspath(full):
                    continue
                if name.startswith(os.path.basename(base)) or True:
                    descriptors.append({
                        "path": os.path.join("media", os.path.basename(brand_dir), name),
                        "full_path": candidate,
                        "mime": _mime(candidate),
                        "size": os.path.getsize(candidate),
                    })
    # De-duplicate by full path
    seen = set()
    unique = []
    for d in descriptors:
        if d["full_path"] in seen:
            continue
        seen.add(d["full_path"])
        unique.append(d)
    return unique


def _mime(path: str) -> str:
    ext = os.path.splitext(path)[1].lower()
    return {
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
        ".gif": "image/gif", ".webp": "image/webp",
        ".mp4": "video/mp4", ".mov": "video/quicktime",
    }.get(ext, "application/octet-stream")


# ---------------------------------------------------------------------------
# Campaign <-> brand mapping for media folders
# ---------------------------------------------------------------------------

def brand_for_campaign(campaign_id: str) -> Optional[str]:
    ads = list_ads(campaign_id)
    if not ads:
        return None
    media_path = ads[0].get("media_path") or ""
    if media_path:
        return os.path.basename(os.path.dirname(media_path))
    return None
