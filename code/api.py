"""CAMPAIGNIQ read-only FastAPI service.

Exposes the campaign dataset, scored decision plans, performance metrics,
creative assets, A/B comparisons, budget ledger, and evaluator verdicts through
parameterized, read-only endpoints. Never modifies the dataset or output.csv.
"""

from __future__ import annotations

import json
import math
import os
import sys
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

CODE_DIR = os.path.dirname(os.path.abspath(__file__))
if CODE_DIR not in sys.path:
    sys.path.insert(0, CODE_DIR)

import dashboard_service  # noqa: E402
import data_access  # noqa: E402

FRONTEND_DIST = os.path.join(CODE_DIR, "frontend", "dist")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    dashboard_service.STORE.ensure_loaded()
    yield


app = FastAPI(
    title="CAMPAIGNIQ API",
    version="1.0.0",
    docs_url="/api/docs",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)


def paginate(items: List[Any], page: int, page_size: int) -> Dict[str, Any]:
    total = len(items)
    total_pages = max(1, math.ceil(total / page_size)) if page_size else 1
    page = max(1, min(page, total_pages))
    start = (page - 1) * page_size
    end = start + page_size
    return {
        "items": items[start:end],
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": total_pages,
    }


def _validate_id_or_400(value: Optional[str], field_name: str) -> Optional[str]:
    try:
        return dashboard_service.validate_id(value, field_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------------------------------------------------------------------------
# Health & System
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health() -> Dict[str, str]:
    dashboard_service.STORE.ensure_loaded()
    return {"status": "ok"}


@app.get("/api/system/info")
def system_info() -> Dict[str, Any]:
    return dashboard_service.get_system_info()


# ---------------------------------------------------------------------------
# Dashboard summary
# ---------------------------------------------------------------------------

@app.get("/api/dashboard/summary")
def dashboard_summary() -> Dict[str, Any]:
    return dashboard_service.get_dashboard_summary()


# ---------------------------------------------------------------------------
# Client Portfolio / Campaigns
# ---------------------------------------------------------------------------

@app.get("/api/campaigns")
def list_campaigns(
    search: Optional[str] = Query(None),
    objective: Optional[str] = Query(None),
    sort_by: str = Query("campaign_id"),
    sort_dir: str = Query("asc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> Dict[str, Any]:
    items = dashboard_service.list_campaigns_enriched(
        search=search,
        objective=objective,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    return paginate(items, page, page_size)


@app.get("/api/campaigns/{campaign_id}")
def campaign_detail(campaign_id: str) -> Dict[str, Any]:
    _validate_id_or_400(campaign_id, "campaign_id")
    detail = dashboard_service.get_campaign_detail_enriched(campaign_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Campaign not found")
    return detail


# ---------------------------------------------------------------------------
# Scored Cases / Campaign Decision Explorer
# ---------------------------------------------------------------------------

@app.get("/api/cases")
def list_cases(
    search: Optional[str] = Query(None),
    campaign_id: Optional[str] = Query(None),
    objective: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    sort_by: str = Query("case_id"),
    sort_dir: str = Query("asc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> Dict[str, Any]:
    _validate_id_or_400(campaign_id, "campaign_id")
    items = dashboard_service.list_cases_enriched(
        search=search,
        campaign_id=campaign_id,
        objective=objective,
        status=status,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    return paginate(items, page, page_size)


@app.get("/api/cases/{case_id}")
def case_detail(case_id: str) -> Dict[str, Any]:
    _validate_id_or_400(case_id, "case_id")
    detail = dashboard_service.get_case_detail_enriched(case_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Case not found")
    return detail


# ---------------------------------------------------------------------------
# Performance Analysis
# ---------------------------------------------------------------------------

@app.get("/api/performance")
def performance(
    case_id: Optional[str] = Query(None),
    campaign_id: Optional[str] = Query(None),
    scope_id: Optional[str] = Query(None),
    ad_id: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    platform: Optional[str] = Query(None),
    window_days: Optional[int] = Query(None, ge=1, le=365),
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> Dict[str, Any]:
    _validate_id_or_400(case_id, "case_id")
    _validate_id_or_400(campaign_id, "campaign_id")
    _validate_id_or_400(scope_id, "scope_id")
    _validate_id_or_400(ad_id, "ad_id")
    return dashboard_service.get_performance_analysis(
        case_id=case_id,
        campaign_id=campaign_id,
        scope_id=scope_id,
        ad_id=ad_id,
        country=country,
        platform=platform,
        window_days=window_days,
        status=status,
        search=search,
        page=page,
        page_size=page_size,
    )


# ---------------------------------------------------------------------------
# Creative Studio & Media Streaming
# ---------------------------------------------------------------------------

@app.get("/api/creatives")
def creatives(
    campaign_id: Optional[str] = Query(None),
    ad_id: Optional[str] = Query(None),
    ad_source: Optional[str] = Query(None),
    media_type: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=1, le=250),
) -> Dict[str, Any]:
    _validate_id_or_400(campaign_id, "campaign_id")
    _validate_id_or_400(ad_id, "ad_id")
    items = dashboard_service.list_creatives_enriched(
        campaign_id=campaign_id,
        ad_id=ad_id,
        ad_source=ad_source,
        media_type=media_type,
        search=search,
    )
    paged = paginate(items, page, page_size)
    return {
        "count": len(items),
        "items": paged["items"],
        "page": paged["page"],
        "page_size": paged["page_size"],
        "total": paged["total"],
        "total_pages": paged["total_pages"],
    }


@app.get("/api/media/{media_path:path}")
def serve_media(media_path: str) -> FileResponse:
    media_root = os.path.realpath(data_access.media_root())
    target = os.path.realpath(os.path.join(media_root, media_path))
    if not (target == media_root or target.startswith(media_root + os.sep)):
        raise HTTPException(status_code=403, detail="Invalid media path")
    if not os.path.isfile(target):
        raise HTTPException(status_code=404, detail="Media asset not found")
    return FileResponse(target, media_type=data_access._mime(target))


# ---------------------------------------------------------------------------
# Experiments / Comparisons (Completed & Proposed)
# ---------------------------------------------------------------------------

@app.get("/api/comparisons")
def comparisons(
    campaign_id: Optional[str] = Query(None),
    case_id: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> Dict[str, Any]:
    _validate_id_or_400(campaign_id, "campaign_id")
    _validate_id_or_400(case_id, "case_id")
    res = dashboard_service.list_comparisons_enriched(
        campaign_id=campaign_id,
        case_id=case_id,
        status=status,
        search=search,
    )
    paged_completed = paginate(res["items"], page, page_size)
    paged_proposed = paginate(res["proposed_items"], page, page_size)
    return {
        "count": res["count"],
        "items": paged_completed["items"],
        "total_pages": paged_completed["total_pages"],
        "page": paged_completed["page"],
        "proposed_count": res["proposed_count"],
        "proposed_items": paged_proposed["items"],
        "proposed_total_pages": paged_proposed["total_pages"],
    }


# ---------------------------------------------------------------------------
# Budget Allocation & Read-Only What-If Simulator
# ---------------------------------------------------------------------------

@app.get("/api/budget/allocations")
def budget_allocations(
    case_id: Optional[str] = Query(None),
    campaign_id: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=1, le=500),
) -> Dict[str, Any]:
    _validate_id_or_400(case_id, "case_id")
    _validate_id_or_400(campaign_id, "campaign_id")
    res = dashboard_service.get_budget_allocations_enriched(case_id=case_id, campaign_id=campaign_id)
    paged = paginate(res["items"], page, page_size)
    return {
        "count": res["count"],
        "items": paged["items"],
        "page": paged["page"],
        "page_size": paged["page_size"],
        "total": paged["total"],
        "total_pages": paged["total_pages"],
        "summary": res["summary"],
        "by_ad": res["by_ad"],
        "by_market": res["by_market"],
        "by_placement": res["by_placement"],
    }


@app.get("/api/budget/simulate")
def budget_simulate(
    case_id: str = Query(...),
    budget_usd: float = Query(..., ge=0, le=1_000_000),
) -> Dict[str, Any]:
    _validate_id_or_400(case_id, "case_id")
    sim = dashboard_service.simulate_budget(case_id, budget_usd)
    if not sim:
        raise HTTPException(status_code=404, detail="Case not found")
    return sim


# ---------------------------------------------------------------------------
# Evidence & Evaluation
# ---------------------------------------------------------------------------

@app.get("/api/evidence/{case_id}")
def evidence(case_id: str) -> Dict[str, Any]:
    _validate_id_or_400(case_id, "case_id")
    dashboard_service.STORE.ensure_loaded()
    plan = dashboard_service.STORE.decisions.get(case_id)
    sub = dashboard_service.STORE.submitted.get(case_id)
    if not plan and not sub:
        raise HTTPException(status_code=404, detail="Case not found")
    detail = dashboard_service.get_case_detail_enriched(case_id)
    return {
        "case_id": case_id,
        "evidence_refs": json.loads((sub or plan).get("evidence_refs_json") or "[]"),
        "candidates": (plan or {}).get("_candidates", []),
        "passers": (plan or {}).get("_passers", []),
        "candidate_evaluations": detail["candidate_evaluations"] if detail else [],
        "evaluator_verdict": detail["evaluator_verdict"] if detail else None,
        "as_of": detail["as_of"] if detail else None,
    }


@app.get("/api/evaluation")
def evaluation_overview(
    verdict: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
) -> Dict[str, Any]:
    return dashboard_service.get_evaluation_overview(
        verdict=verdict,
        search=search,
        page=page,
        page_size=page_size,
    )


@app.get("/api/evaluation/{case_id}")
def evaluation_case(case_id: str) -> Dict[str, Any]:
    _validate_id_or_400(case_id, "case_id")
    dashboard_service.STORE.ensure_loaded()
    v = dashboard_service.STORE.eval_verdicts.get(case_id)
    if not v:
        case = dashboard_service.STORE.requests_by_case.get(case_id)
        if not case:
            raise HTTPException(status_code=404, detail="Case not found")
        v = {"case_id": case_id, "verdict": "unknown", "reason": ""}
    detail = dashboard_service.get_case_detail_enriched(case_id)
    return {
        "case_id": case_id,
        "verdict": v["verdict"],
        "reason": v["reason"],
        "audit": {
            "as_of": detail["as_of"] if detail else None,
            "evidence_ref_count": len(detail["evidence_refs"]) if detail else 0,
            "eligible_scopes_count": sum(1 for s in detail["scopes"] if s.get("eligible") == 1) if detail else 0,
            "total_scopes_count": len(detail["scopes"]) if detail else 0,
            "budget_usd": detail["budget_usd"] if detail else None,
            "allocated_usd": detail["allocated_usd"] if detail else None,
            "unallocated_budget_usd": detail["unallocated_budget_usd"] if detail else None,
            "budget_verified": (
                detail["allocated_usd"] + detail["unallocated_budget_usd"] <= detail["budget_usd"] + 1e-6
                if detail
                else None
            ),
            "comparisons_count": len(detail["linked_ab_tests"]) if detail else 0,
            "video_insights_count": len(detail["video_insights"]) if detail else 0,
            "secondary_metric": detail["secondary_metric"] if detail else None,
            "secondary_operator": detail["secondary_operator"] if detail else None,
            "secondary_limit_pct": detail["secondary_limit_pct"] if detail else None,
        },
    }


# ---------------------------------------------------------------------------
# Optional static frontend serving when built
# ---------------------------------------------------------------------------

if os.path.isdir(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = os.path.realpath(os.path.join(FRONTEND_DIST, full_path))
        dist_root = os.path.realpath(FRONTEND_DIST)
        if full_path and candidate.startswith(dist_root + os.sep) and os.path.isfile(candidate):
            return FileResponse(candidate)
        if full_path and "." in os.path.basename(full_path):
            raise HTTPException(status_code=404, detail="Not found")
        return FileResponse(os.path.join(FRONTEND_DIST, "index.html"))
