"""Comprehensive endpoint, security, and data-consistency tests for CAMPAIGNIQ API."""

from __future__ import annotations

import hashlib
import os
import sys

from fastapi.testclient import TestClient

CODE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO_ROOT = os.path.dirname(CODE_DIR)
if CODE_DIR not in sys.path:
    sys.path.insert(0, CODE_DIR)

import api  # noqa: E402

client = TestClient(api.app)


def test_dashboard_summary_enriched():
    r = client.get("/api/dashboard/summary")
    assert r.status_code == 200
    body = r.json()
    assert body["total_client_campaigns"] == 30
    assert body["total_scored_requests"] == 500
    assert body["cases_with_allocations"] + body["cases_without_allocations"] == 500
    assert len(body["objective_breakdown"]) == 3
    assert len(body["recent_activity"]) == 10
    assert body["evaluator_summary"]["passed"] == 500


def test_campaigns_sorting_and_filtering():
    r = client.get("/api/campaigns?sort_by=allocated&sort_dir=desc&page=1&page_size=30")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 30
    items = body["items"]
    assert all(items[i]["total_allocated_usd"] >= items[i + 1]["total_allocated_usd"] for i in range(len(items) - 1))
    assert all("primary_kpi" in i and "latest_reporting_date" in i for i in items)


def test_campaign_detail_enriched():
    r = client.get("/api/campaigns/campaign_03")
    assert r.status_code == 200
    b = r.json()
    assert b["campaign_id"] == "campaign_03"
    assert b["brand"] == "Starbucks"
    assert b["brief_parsed"]["campaign_id"] == "campaign_03"
    assert len(b["cases"]) == b["associated_requests"]
    assert isinstance(b["comparisons"], list)


def test_cases_filters_and_case_detail_candidates():
    r = client.get("/api/cases?status=unallocated&page_size=50")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] >= 1
    assert all(i["allocation_count"] == 0 for i in body["items"])

    r2 = client.get("/api/cases/case_37")
    assert r2.status_code == 200
    d = r2.json()
    assert d["case_id"] == "case_37"
    assert "candidate_evaluations" in d and len(d["candidate_evaluations"]) >= 1
    assert abs((d["allocated_usd"] + d["unallocated_budget_usd"]) - d["budget_usd"]) < 1e-4
    assert d["evaluator_verdict"]["verdict"] == "pass"


def test_performance_windows_and_breakdowns():
    r = client.get("/api/performance?page=1&page_size=20")
    assert r.status_code == 200
    b = r.json()
    assert b["count"] > 0
    assert len(b["items"]) == 20
    assert len(b["window_groups"]) >= 1
    # Each window group must have a distinct (metric, window_days) pair
    keys = [(w["metric"], w["window_days"]) for w in b["window_groups"]]
    assert len(keys) == len(set(keys))
    assert len(b["market_breakdown"]) >= 1
    assert len(b["placement_breakdown"]) >= 1
    assert len(b["filters"]["countries"]) >= 1

    r_search = client.get("/api/performance?search=Starbucks&page=1&page_size=10")
    assert r_search.status_code == 200
    assert r_search.json()["count"] >= 1


def test_creatives_and_media_streaming():
    r = client.get("/api/creatives?media_type=video")
    assert r.status_code == 200
    b = r.json()
    assert b["count"] >= 1
    with_segs = [i for i in b["items"] if i["video_segments"]]
    assert len(with_segs) >= 1

    # Stream an existing image/video asset
    existing = next(i for i in b["items"] if i["media_exists"] and i["media_url"])
    mr = client.get(existing["media_url"])
    assert mr.status_code == 200
    assert len(mr.content) > 0


def test_media_path_traversal_blocked():
    r = client.get("/api/media/../../output.csv")
    assert r.status_code in (403, 404)
    r_encoded = client.get("/api/media/%2e%2e/%2e%2e/output.csv")
    assert r_encoded.status_code in (403, 404)


def test_invalid_ids_return_400():
    assert client.get("/api/cases/case_36;DROP").status_code == 400
    assert client.get("/api/campaigns/bad$id").status_code == 400


def test_comparisons_completed_and_proposed():
    r = client.get("/api/comparisons?page=1&page_size=10")
    assert r.status_code == 200
    b = r.json()
    assert b["count"] == 98
    assert b["proposed_count"] >= 1
    assert len(b["items"][0]["arm_details"]) >= 2


def test_budget_allocations_and_readonly_simulation():
    output_csv = os.path.join(REPO_ROOT, "output.csv")
    with open(output_csv, "rb") as f:
        before_hash = hashlib.sha256(f.read()).hexdigest()

    r = client.get("/api/budget/allocations?page=1&page_size=50")
    assert r.status_code == 200
    b = r.json()
    assert b["summary"]["all_eligible"] is True
    assert b["summary"]["all_within_caps"] is True

    sim = client.get("/api/budget/simulate?case_id=case_37&budget_usd=500")
    assert sim.status_code == 200
    sb = sim.json()
    assert sb["is_simulation"] is True
    assert sb["simulated_budget_usd"] == 500.0

    with open(output_csv, "rb") as f:
        after_hash = hashlib.sha256(f.read()).hexdigest()
    assert before_hash == after_hash


def test_evaluation_overview_and_system_info():
    r = client.get("/api/evaluation?verdict=pass&page=1&page_size=10")
    assert r.status_code == 200
    b = r.json()
    assert b["summary"]["total"] == 500
    assert b["summary"]["passed"] == 500
    assert len(b["items"]) == 10

    sys_r = client.get("/api/system/info")
    assert sys_r.status_code == 200
    sb = sys_r.json()
    assert sb["creator"]["name"] == "Badal Kumar Sahu"
    assert sb["creator"]["linkedin"] == "https://www.linkedin.com/in/badalsahu200ns"
    assert sb["output_protection"]["output_csv_rows"] == 500
