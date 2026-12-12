"""Endpoint tests for the CAMPAIGNIQ read-only FastAPI API."""

from __future__ import annotations

import os
import sys
from fastapi.testclient import TestClient

CODE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, CODE_DIR)

import api  # noqa: E402

client = TestClient(api.app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_dashboard_summary():
    r = client.get("/api/dashboard/summary")
    assert r.status_code == 200
    body = r.json()
    for key in [
        "total_client_campaigns", "total_scored_requests",
        "total_proposed_allocations", "total_unallocated_budget_usd",
        "decisions_insufficient_evidence", "decisions_requiring_further_testing",
    ]:
        assert key in body, key
    assert body["total_scored_requests"] == 500


def test_list_campaigns_pagination():
    r = client.get("/api/campaigns?page=1&page_size=5")
    assert r.status_code == 200
    body = r.json()
    assert "items" in body and "total" in body and "page" in body
    assert len(body["items"]) <= 5
    assert body["total"] > 0


def test_list_campaigns_search():
    r = client.get("/api/campaigns?search=starbucks")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] >= 1


def test_campaign_detail():
    r = client.get("/api/campaigns?page=1&page_size=1")
    cid = r.json()["items"][0]["campaign_id"]
    r2 = client.get(f"/api/campaigns/{cid}")
    assert r2.status_code == 200
    b = r2.json()
    assert b["campaign_id"] == cid
    assert "ads" in b and "media" in b


def test_campaign_detail_not_found():
    r = client.get("/api/campaigns/campaign_9999")
    assert r.status_code == 404


def test_list_cases():
    r = client.get("/api/cases?page=1&page_size=3")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 500
    assert len(body["items"]) == 3


def test_case_detail():
    r = client.get("/api/cases/case_36")
    assert r.status_code == 200
    b = r.json()
    assert b["case_id"] == "case_36"
    assert "allocations" in b
    assert "decision_metrics" in b
    assert "evidence_refs" in b
    assert "comparisons" in b
    assert "rationale" in b


def test_case_detail_not_found():
    r = client.get("/api/cases/case_0000")
    assert r.status_code == 404


def test_performance():
    r = client.get("/api/performance?case_id=case_36")
    assert r.status_code == 200
    b = r.json()
    assert "count" in b and "items" in b


def test_creatives():
    r = client.get("/api/creatives?ad_id=ad_12")
    assert r.status_code == 200
    b = r.json()
    assert b["count"] >= 1
    assert b["items"][0]["ad_id"] == "ad_12"


def test_comparisons():
    r = client.get("/api/comparisons")
    assert r.status_code == 200
    b = r.json()
    assert b["count"] >= 1


def test_budget_allocations():
    r = client.get("/api/budget/allocations?case_id=case_36")
    assert r.status_code == 200
    b = r.json()
    assert b["count"] >= 0


def test_evidence():
    r = client.get("/api/evidence/case_36")
    assert r.status_code == 200
    b = r.json()
    assert b["case_id"] == "case_36"
    assert "evidence_refs" in b


def test_evaluation_case():
    r = client.get("/api/evaluation/case_36")
    assert r.status_code == 200
    b = r.json()
    assert b["case_id"] == "case_36"
    assert "verdict" in b
