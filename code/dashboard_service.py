"""Read-only analytics, brief parsing, and audit service for CAMPAIGNIQ.

Provides enriched, parameterized read-only views over the dataset SQLite stores,
campaign briefs, output.csv, decisions.json, and evaluation reports without ever
modifying the reasoning engine or submission artifacts.
"""

from __future__ import annotations

import csv
import hashlib
import json
import os
import re
from collections import defaultdict
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

import data_access
import engine

CODE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(CODE_DIR, ".."))
DATASET_DIR = data_access.DATASET_DIR
OUTPUT_CSV = os.path.join(REPO_ROOT, "output.csv")
DECISIONS_CACHE = os.path.join(CODE_DIR, "decisions.json")
EVAL_DIR = os.path.join(CODE_DIR, "evaluation")

ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def validate_id(value: Optional[str], field_name: str = "id") -> Optional[str]:
    """Validate identifier format to prevent injection or malformed lookups."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if not ID_PATTERN.match(cleaned):
        raise ValueError(f"Invalid {field_name} format")
    return cleaned


def _parse_date(s: Optional[str]) -> Optional[date]:
    if not s:
        return None
    try:
        return date.fromisoformat(str(s).strip())
    except ValueError:
        return None


def _safe_float(v: Any) -> Optional[float]:
    if v in (None, "", "null"):
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _media_type_from_path(path: Optional[str]) -> str:
    if not path:
        return "text"
    ext = os.path.splitext(path)[1].lower()
    if ext in (".mp4", ".mov", ".webm"):
        return "video"
    if ext in (".jpg", ".jpeg", ".png", ".gif", ".webp"):
        return "image"
    return "file"


def _media_url(media_path: Optional[str]) -> Optional[str]:
    if not media_path:
        return None
    norm = media_path.replace("\\", "/").lstrip("/")
    if norm.startswith("media/"):
        norm = norm[len("media/"):]
    return f"/api/media/{norm}"


def _media_exists(media_path: Optional[str]) -> bool:
    if not media_path:
        return False
    full = os.path.join(DATASET_DIR, media_path)
    return os.path.isfile(full)


def _format_ms(ms: Optional[int]) -> str:
    if ms is None:
        return "00:00"
    sec = max(0, int(round(ms / 1000.0)))
    return f"{sec // 60:02d}:{sec % 60:02d}"


def _parse_brief_file(filename: str, raw_text: str) -> Dict[str, Any]:
    lines = raw_text.splitlines()
    title = filename[:-3]
    brand = title
    subtitle = ""
    for line in lines:
        s = line.strip()
        if s.startswith("# "):
            heading = s[2:].strip()
            title = heading
            if "·" in heading:
                parts = heading.split("·", 1)
                brand = parts[0].strip()
                subtitle = parts[1].strip()
            else:
                brand = heading
            break

    cid_match = re.search(r"\*\*Campaign ID\*\*\s+`([^`]+)`", raw_text)
    campaign_id = cid_match.group(1).strip() if cid_match else None

    about = ""
    about_match = re.search(
        r"##\s+What the campaign is about\s+(.*?)(?=\n##\s+|\Z)",
        raw_text,
        re.S | re.I,
    )
    if about_match:
        about = " ".join(about_match.group(1).strip().split())

    def _bullet(label: str) -> str:
        m = re.search(rf"-\s+\*\*{re.escape(label)}\*\*\s+([^\n]+)", raw_text, re.I)
        return m.group(1).strip() if m else ""

    budget_text = _bullet("Total budget")
    budget_usd = None
    bm = re.search(r"USD\s+([\d,]+(?:\.\d+)?)", budget_text, re.I)
    if bm:
        budget_usd = float(bm.group(1).replace(",", ""))

    return {
        "slug": filename[:-3],
        "campaign_id": campaign_id,
        "brand": brand,
        "title": title,
        "subtitle": subtitle,
        "about": about,
        "primary_metric_desc": _bullet("Primary metric"),
        "qualifying_outcome_desc": _bullet("Qualifying outcome"),
        "total_budget_text": budget_text,
        "total_budget_usd": budget_usd,
        "testing_allowance_text": _bullet("Testing allowance"),
        "decision_deadline_text": _bullet("Decision deadline"),
        "raw_markdown": raw_text,
    }


def _load_all_briefs() -> Dict[str, Dict[str, Any]]:
    brief_dir = os.path.join(DATASET_DIR, "campaign_briefs")
    out: Dict[str, Dict[str, Any]] = {}
    if not os.path.isdir(brief_dir):
        return out
    for name in sorted(os.listdir(brief_dir)):
        if not name.endswith(".md"):
            continue
        path = os.path.join(brief_dir, name)
        with open(path, encoding="utf-8") as f:
            raw = f.read()
        parsed = _parse_brief_file(name, raw)
        if parsed["campaign_id"]:
            out[parsed["campaign_id"]] = parsed
    return out


class ReadOnlyStore:
    """In-memory indexed read-only snapshot loaded from SQLite & CSV artifacts."""

    def __init__(self) -> None:
        self.loaded = False
        self.requests: List[Dict[str, str]] = []
        self.requests_by_case: Dict[str, Dict[str, str]] = {}
        self.decisions: Dict[str, Dict[str, Any]] = {}
        self.submitted: Dict[str, Dict[str, str]] = {}
        self.briefs: Dict[str, Dict[str, Any]] = {}
        self.ads: List[Dict[str, Any]] = []
        self.ads_by_id: Dict[str, Dict[str, Any]] = {}
        self.ads_by_campaign: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.scopes: List[Dict[str, Any]] = []
        self.scopes_by_id: Dict[str, Dict[str, Any]] = {}
        self.scopes_by_case: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.deliveries: List[Dict[str, Any]] = []
        self.deliveries_by_id: Dict[str, Dict[str, Any]] = {}
        self.deliveries_by_scope: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.deliveries_by_ad: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.outcomes_by_delivery: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.secondaries_by_delivery: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.ad_limits: List[Dict[str, Any]] = []
        self.ad_limits_by_pair: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
        self.ab_tests: List[Dict[str, Any]] = []
        self.ab_tests_by_comp: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.video_segments_by_delivery: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        self.eval_summary: Dict[str, Any] = {}
        self.eval_verdicts: Dict[str, Dict[str, str]] = {}
        self.usage_report: Dict[str, Any] = {}
        self.output_csv_sha256: Optional[str] = None
        self.output_csv_bytes: int = 0

    def ensure_loaded(self) -> None:
        if self.loaded:
            return
        self.reload()

    def reload(self) -> None:
        req_path = os.path.join(DATASET_DIR, "marketing_requests.csv")
        if os.path.exists(req_path):
            with open(req_path, newline="", encoding="utf-8") as f:
                self.requests = list(csv.DictReader(f))
        else:
            self.requests = []
        self.requests_by_case = {r["case_id"]: r for r in self.requests}

        if os.path.exists(DECISIONS_CACHE):
            with open(DECISIONS_CACHE, encoding="utf-8") as f:
                plans = json.load(f)
            self.decisions = {p["case_id"]: p for p in plans}
        else:
            self.decisions = {}

        if os.path.exists(OUTPUT_CSV):
            with open(OUTPUT_CSV, "rb") as bf:
                raw_bytes = bf.read()
            self.output_csv_sha256 = hashlib.sha256(raw_bytes).hexdigest()
            self.output_csv_bytes = len(raw_bytes)
            with open(OUTPUT_CSV, newline="", encoding="utf-8") as f:
                self.submitted = {r["case_id"]: r for r in csv.DictReader(f)}
        else:
            self.submitted = {}

        self.briefs = _load_all_briefs()

        self.ads = data_access.query("ads.sqlite", "SELECT * FROM ads ORDER BY ad_id")
        self.ads_by_id = {a["ad_id"]: a for a in self.ads}
        self.ads_by_campaign = defaultdict(list)
        for a in self.ads:
            self.ads_by_campaign[a["campaign_id"]].append(a)

        self.scopes = data_access.query("case_scopes.sqlite", "SELECT * FROM case_scopes ORDER BY scope_id")
        self.scopes_by_id = {s["scope_id"]: s for s in self.scopes}
        self.scopes_by_case = defaultdict(list)
        for s in self.scopes:
            self.scopes_by_case[s["case_id"]].append(s)

        self.deliveries = data_access.query(
            "delivery_report.sqlite",
            "SELECT * FROM delivery_report ORDER BY delivery_date, delivery_id",
        )
        self.deliveries_by_id = {d["delivery_id"]: d for d in self.deliveries}
        self.deliveries_by_scope = defaultdict(list)
        self.deliveries_by_ad = defaultdict(list)
        for d in self.deliveries:
            self.deliveries_by_scope[d["scope_id"]].append(d)
            self.deliveries_by_ad[d["ad_id"]].append(d)

        outcomes = data_access.query("outcome_reports.sqlite", "SELECT * FROM outcome_reports ORDER BY report_id")
        self.outcomes_by_delivery = defaultdict(list)
        for o in outcomes:
            self.outcomes_by_delivery[o["delivery_id"]].append(o)

        secondaries = data_access.query("secondary_reports.sqlite", "SELECT * FROM secondary_reports ORDER BY report_id")
        self.secondaries_by_delivery = defaultdict(list)
        for s in secondaries:
            self.secondaries_by_delivery[s["delivery_id"]].append(s)

        self.ad_limits = data_access.query("ad_limits.sqlite", "SELECT * FROM ad_limits ORDER BY limit_id")
        self.ad_limits_by_pair = defaultdict(list)
        for lim in self.ad_limits:
            self.ad_limits_by_pair[(lim["scope_id"], lim["ad_id"])].append(lim)

        self.ab_tests = data_access.query("ab_tests.sqlite", "SELECT * FROM ab_tests ORDER BY comparison_id, arm_id")
        self.ab_tests_by_comp = defaultdict(list)
        for t in self.ab_tests:
            self.ab_tests_by_comp[t["comparison_id"]].append(t)

        vids = data_access.query(
            "video_segment_metrics.sqlite",
            "SELECT * FROM video_segment_metrics ORDER BY delivery_id, segment_start_ms",
        )
        self.video_segments_by_delivery = defaultdict(list)
        for v in vids:
            self.video_segments_by_delivery[v["delivery_id"]].append(v)

        self._load_evaluation_reports()
        self.loaded = True

    def _load_evaluation_reports(self) -> None:
        eval_path = os.path.join(EVAL_DIR, "evaluation.md")
        verdicts: Dict[str, Dict[str, str]] = {}
        summary = {
            "total": 0,
            "passed": 0,
            "failed": 0,
            "header_ok": False,
            "row_count_ok": False,
            "cutoff_discipline": "",
            "method_notes": [],
        }
        if os.path.exists(eval_path):
            with open(eval_path, encoding="utf-8") as f:
                lines = f.read().splitlines()
            in_method = False
            for line in lines:
                if line.startswith("Scored cases:"):
                    m = re.search(r"Scored cases:\s*(\d+)\s*\|\s*Passed:\s*(\d+)\s*\|\s*Failed:\s*(\d+)", line)
                    if m:
                        summary["total"] = int(m.group(1))
                        summary["passed"] = int(m.group(2))
                        summary["failed"] = int(m.group(3))
                elif line.startswith("Output header valid:"):
                    summary["header_ok"] = "True" in line
                elif line.startswith("Row count correct"):
                    summary["row_count_ok"] = "True" in line
                elif line.startswith("Cutoff discipline:"):
                    summary["cutoff_discipline"] = line.split(":", 1)[1].strip()
                elif line.startswith("## Method"):
                    in_method = True
                elif in_method and line.strip():
                    summary["method_notes"].append(line.strip())
                elif line.startswith("| case_"):
                    parts = [p.strip() for p in line.strip().strip("|").split("|")]
                    if len(parts) >= 3 and parts[0] != "case_id":
                        verdicts[parts[0]] = {
                            "case_id": parts[0],
                            "verdict": parts[1],
                            "reason": parts[2],
                        }
        self.eval_summary = summary
        self.eval_verdicts = verdicts

        usage_path = os.path.join(EVAL_DIR, "usage_report.md")
        usage: Dict[str, Any] = {
            "pipeline": "deterministic, rule-based campaign decision engine",
            "total_requests": summary["total"] or len(self.requests),
            "total_tokens": 0,
            "avg_tokens_per_request": 0,
            "est_total_cost": "$0.00",
            "est_cost_per_request": "$0.00",
            "models": [],
        }
        if os.path.exists(usage_path):
            with open(usage_path, encoding="utf-8") as f:
                text = f.read()
            usage["raw_markdown"] = text
            for line in text.splitlines():
                if line.startswith("Pipeline:"):
                    usage["pipeline"] = line.split(":", 1)[1].strip()
        self.usage_report = usage


STORE = ReadOnlyStore()


def _submitted_or_plan(case_id: str) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    sub = STORE.submitted.get(case_id, {})
    plan = STORE.decisions.get(case_id, {})
    return sub, plan


def _parse_json_field(sub: Dict[str, Any], plan: Dict[str, Any], key: str) -> List[Any]:
    raw = sub.get(key) if key in sub else plan.get(key, "[]")
    if isinstance(raw, list):
        return raw
    try:
        val = json.loads(raw or "[]")
        return val if isinstance(val, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def _unallocated_value(sub: Dict[str, Any], plan: Dict[str, Any], case: Dict[str, str]) -> float:
    raw = sub.get("unallocated_budget_usd") if "unallocated_budget_usd" in sub else plan.get("unallocated_budget_usd")
    val = _safe_float(raw)
    if val is not None:
        return round(val, 2)
    return round(float(case.get("budget_usd") or 0), 2)


def _question_mentions_test(question: str) -> bool:
    q = (question or "").lower()
    return any(
        kw in q
        for kw in (
            "a/b",
            "follow-up test",
            "propose a",
            "propose one",
            "what to test",
            "test next",
            "price the test",
            "run a test",
            "test cost",
        )
    )


def _extract_proposed_test(case: Dict[str, str], unallocated: float) -> Optional[Dict[str, Any]]:
    """Derive a structured read-only proposed experiment view when a request calls for one."""
    q = case.get("question") or ""
    if not _question_mentions_test(q):
        return None

    # Extract explicit test price/cost if present in the question text
    est_cost = None
    cost_match = re.search(r"\$([\d,]+(?:\.\d+)?)\s*(?:per arm|test|reservation|quote)", q, re.I)
    if cost_match:
        est_cost = float(cost_match.group(1).replace(",", ""))

    as_of = _parse_date(case.get("as_of"))
    deadline = _parse_date(case.get("decision_deadline"))
    days_to_deadline = (deadline - as_of).days if (as_of and deadline) else None

    budget_feasibility = "cost_not_specified"
    if est_cost is not None:
        budget_feasibility = "feasible" if est_cost <= unallocated + 1e-6 else "insufficient_budget"

    # Estimate minimum window from secondary reports in this campaign/case if available
    sec_windows: List[int] = []
    for sc in STORE.scopes_by_case.get(case["case_id"], []):
        for d in STORE.deliveries_by_scope.get(sc["scope_id"], []):
            for sr in STORE.secondaries_by_delivery.get(d["delivery_id"], []):
                if sr.get("window_days") is not None:
                    sec_windows.append(int(sr["window_days"]))
    min_window = max(sec_windows) if sec_windows else None

    deadline_feasibility = "not_applicable"
    if days_to_deadline is not None:
        if min_window is not None:
            deadline_feasibility = "feasible" if days_to_deadline >= min_window else "insufficient_time"
        else:
            deadline_feasibility = "tight_window" if days_to_deadline <= 3 else "feasible"

    brief = STORE.briefs.get(case["campaign_id"], {})
    varied = "single creative or placement element isolated per brief"
    if "opening" in q.lower() or "timestamp" in q.lower() or "video" in q.lower():
        varied = "video opening / creative sequence"
    elif "copy" in q.lower() or "headline" in q.lower():
        varied = "headline / ad copy framing"
    elif "cta" in q.lower():
        varied = "call-to-action label"

    return {
        "status": "proposed",
        "source": "derived_from_request",
        "case_id": case["case_id"],
        "campaign_id": case["campaign_id"],
        "brand": brief.get("brand") or case["campaign_id"],
        "campaign_name": brief.get("title") or case["campaign_id"],
        "as_of": case.get("as_of"),
        "decision_deadline": case.get("decision_deadline"),
        "hypothesis": f"Testing a controlled {varied} variant may improve {case['objective']} while keeping {case['secondary_metric']} {case['secondary_operator']} {case['secondary_limit_pct']}%.",
        "arms": ["current approved creative (control)", "proposed single-element edit (variant)"],
        "varied": [varied],
        "held_fixed": ["audience", "placement", "offer", "CTA", "destination", "spend per arm"],
        "primary_success_metric": f"{case['objective']} ({case['success_event']})",
        "secondary_protection_metric": f"{case['secondary_metric']} {case['secondary_operator']} {case['secondary_limit_pct']}%",
        "decision_rule": f"Adopt variant only if {case['objective']} improves on {case['success_event']} and {case['secondary_metric']} remains {case['secondary_operator']} {case['secondary_limit_pct']}% after reporting settles.",
        "estimated_cost_usd": est_cost,
        "available_for_test_usd": unallocated,
        "budget_feasibility": budget_feasibility,
        "days_until_deadline": days_to_deadline,
        "required_window_days": min_window,
        "deadline_feasibility": deadline_feasibility,
    }


def _compute_ab_comparison(comp_id: str) -> Dict[str, Any]:
    rows = STORE.ab_tests_by_comp.get(comp_id, [])
    arms_out: List[Dict[str, Any]] = []
    case_ids = set()
    campaign_ids = set()
    reported_on = rows[0].get("reported_on") if rows else None

    for r in rows:
        dl = STORE.deliveries_by_id.get(r["delivery_id"])
        sc = STORE.scopes_by_id.get(dl["scope_id"]) if dl else None
        ad = STORE.ads_by_id.get(dl["ad_id"]) if dl else None
        if sc:
            case_ids.add(sc["case_id"])
        if ad:
            campaign_ids.add(ad["campaign_id"])

        case = STORE.requests_by_case.get(sc["case_id"]) if sc else None
        success_event = case["success_event"] if case else None
        sec_metric = case["secondary_metric"] if case else None
        sec_op = case["secondary_operator"] if case else "<="
        sec_lim = _safe_float(case["secondary_limit_pct"]) if case else None
        as_of = _parse_date(case["as_of"]) if case else None

        outs = STORE.outcomes_by_delivery.get(r["delivery_id"], [])
        secs = STORE.secondaries_by_delivery.get(r["delivery_id"], [])

        qualifying_outcomes = 0
        outcome_status = "unavailable"
        for o in outs:
            if o["stage"] == "outcome" and (success_event is None or o["event"] == success_event):
                ro = _parse_date(o.get("reported_on"))
                if as_of and ro and ro > as_of:
                    if outcome_status == "unavailable":
                        outcome_status = "pending"
                    continue
                if o["count"] is None:
                    if outcome_status == "unavailable":
                        outcome_status = "pending"
                    continue
                qualifying_outcomes += int(o["count"])
                outcome_status = "confirmed"

        spend = float(dl["spend_usd"] or 0) if dl else 0.0
        cpo = round(spend / qualifying_outcomes, 2) if qualifying_outcomes > 0 else None

        sec_num = 0
        sec_den = 0
        sec_window = None
        sec_status = "unavailable"
        for s in secs:
            if sec_metric and s["metric"] != sec_metric:
                continue
            sec_window = s.get("window_days")
            ro = _parse_date(s.get("reported_on"))
            if as_of and ro and ro > as_of:
                if sec_status == "unavailable":
                    sec_status = "pending"
                continue
            if s["numerator"] is None:
                if sec_status == "unavailable":
                    sec_status = "pending"
                continue
            sec_status = "confirmed"
            sec_num += int(s["numerator"] or 0)
            sec_den += int(s["denominator"] or 0)

        sec_rate = round(sec_num / sec_den * 100.0, 2) if (sec_status == "confirmed" and sec_den > 0) else None
        meets_limit = None
        if sec_rate is not None and sec_lim is not None:
            if sec_op == "<=":
                meets_limit = sec_rate <= sec_lim
            elif sec_op == ">=":
                meets_limit = sec_rate >= sec_lim

        media_path = ad.get("media_path") if ad else None
        arms_out.append({
            "arm_id": r["arm_id"],
            "delivery_id": r["delivery_id"],
            "assignment_method": r.get("assignment_method"),
            "ad_id": dl["ad_id"] if dl else None,
            "ad_copy": ad.get("ad_copy") if ad else None,
            "cta": ad.get("cta") if ad else None,
            "media_path": media_path,
            "media_type": _media_type_from_path(media_path),
            "media_url": _media_url(media_path) if _media_exists(media_path) else None,
            "scope_id": sc["scope_id"] if sc else None,
            "country": sc.get("country") if sc else None,
            "region": sc.get("region") if sc else None,
            "platform": sc.get("platform") if sc else None,
            "channel": sc.get("channel") if sc else None,
            "impressions": dl.get("impressions") if dl else None,
            "clicks": dl.get("clicks") if dl else None,
            "spend_usd": round(spend, 2),
            "qualifying_outcomes": qualifying_outcomes if outcome_status == "confirmed" else None,
            "outcome_status": outcome_status,
            "cost_per_outcome": cpo,
            "secondary_metric": sec_metric or (secs[0]["metric"] if secs else None),
            "secondary_numerator": sec_num if sec_status == "confirmed" else None,
            "secondary_denominator": sec_den if sec_status == "confirmed" else None,
            "secondary_rate_pct": sec_rate,
            "secondary_window_days": sec_window,
            "secondary_status": sec_status,
            "secondary_operator": sec_op,
            "secondary_limit_pct": sec_lim,
            "meets_limit": meets_limit,
        })

    cid = sorted(campaign_ids)[0] if campaign_ids else None
    case_id = sorted(case_ids)[0] if case_ids else None
    brief = STORE.briefs.get(cid or "", {})

    # Check if the scored case funded any arm
    funded_ads = set()
    if case_id and case_id in STORE.submitted:
        try:
            allocs = json.loads(STORE.submitted[case_id].get("allocations_json") or "[]")
            funded_ads = {a["ad_variant_id"] for a in allocs}
        except json.JSONDecodeError:
            pass

    for arm in arms_out:
        arm["funded_in_case"] = arm["ad_id"] in funded_ads if arm["ad_id"] else False

    compliant = [a for a in arms_out if a["meets_limit"] is True and a["cost_per_outcome"] is not None]
    compliant.sort(key=lambda a: a["cost_per_outcome"])
    winner = compliant[0]["arm_id"] if compliant else None

    return {
        "status": "analyzed",
        "comparison_id": comp_id,
        "case_id": case_id,
        "campaign_id": cid,
        "brand": brief.get("brand") or cid,
        "campaign_name": brief.get("title") or cid,
        "changed_element": rows[0].get("changed_element") if rows else None,
        "held_fixed": rows[0].get("held_fixed") if rows else None,
        "reported_on": reported_on,
        "arms": [a["arm_id"] for a in arms_out],
        "arm_details": arms_out,
        "delivery_ids": [a["delivery_id"] for a in arms_out],
        "compliant_winner_arm": winner,
        "decision_impact": (
            f"Funded {', '.join(sorted(funded_ads))} in {case_id}."
            if funded_ads
            else (f"No funded allocation in {case_id}; test informs next creative/scope decision." if case_id else "Reference comparison.")
        ),
    }


def get_dashboard_summary() -> Dict[str, Any]:
    STORE.ensure_loaded()
    total_scored = len(STORE.submitted)
    total_allocations = 0
    total_allocated_usd = 0.0
    total_request_budget_usd = 0.0
    total_unallocated_usd = 0.0
    cases_with_allocations = 0
    cases_insufficient_evidence = 0
    cases_further_testing = 0
    dm_insufficient_count = 0
    dm_pending_count = 0

    objective_stats: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"objective": "", "cases": 0, "budget_usd": 0.0, "allocated_usd": 0.0, "unallocated_usd": 0.0, "funded_cases": 0}
    )
    sec_status_counts: Dict[str, int] = defaultdict(int)
    cpo_values: List[float] = []
    campaign_totals: Dict[str, Dict[str, Any]] = {}

    for req in STORE.requests:
        cid = req["case_id"]
        camp_id = req["campaign_id"]
        obj = req["objective"]
        budget = float(req["budget_usd"] or 0)
        sub, plan = _submitted_or_plan(cid)
        alloc = _parse_json_field(sub, plan, "allocations_json")
        dm = _parse_json_field(sub, plan, "decision_metrics_json")
        unalloc = _unallocated_value(sub, plan, req)
        alloc_usd = round(sum(float(a.get("allocation_usd") or 0) for a in alloc), 2)

        total_allocations += len(alloc)
        total_allocated_usd += alloc_usd
        total_request_budget_usd += budget
        total_unallocated_usd += unalloc
        if alloc:
            cases_with_allocations += 1

        has_pending_or_unavail = False
        has_pending = False
        for m in dm:
            sec = m.get("secondary", {})
            st = sec.get("status", "unavailable")
            sec_status_counts[st] += 1
            if st in ("unavailable", "pending"):
                dm_insufficient_count += 1
                has_pending_or_unavail = True
            if st == "pending":
                dm_pending_count += 1
                has_pending = True
            prim = m.get("primary", {})
            if prim.get("name") == "cost_per_outcome" and prim.get("value") is not None:
                cpo_values.append(float(prim["value"]))

        if not alloc or has_pending_or_unavail:
            cases_insufficient_evidence += 1
        if has_pending or _question_mentions_test(req.get("question", "")):
            cases_further_testing += 1

        os_row = objective_stats[obj]
        os_row["objective"] = obj
        os_row["cases"] += 1
        os_row["budget_usd"] = round(os_row["budget_usd"] + budget, 2)
        os_row["allocated_usd"] = round(os_row["allocated_usd"] + alloc_usd, 2)
        os_row["unallocated_usd"] = round(os_row["unallocated_usd"] + unalloc, 2)
        if alloc:
            os_row["funded_cases"] += 1

        brief = STORE.briefs.get(camp_id, {})
        if camp_id not in campaign_totals:
            campaign_totals[camp_id] = {
                "campaign_id": camp_id,
                "brand": brief.get("brand") or camp_id,
                "name": brief.get("title") or camp_id,
                "requests": 0,
                "budget_usd": 0.0,
                "allocated_usd": 0.0,
                "unallocated_usd": 0.0,
            }
        ct = campaign_totals[camp_id]
        ct["requests"] += 1
        ct["budget_usd"] = round(ct["budget_usd"] + budget, 2)
        ct["allocated_usd"] = round(ct["allocated_usd"] + alloc_usd, 2)
        ct["unallocated_usd"] = round(ct["unallocated_usd"] + unalloc, 2)

    # CPO distribution buckets
    buckets = [
        {"label": "$0–$5", "min": 0, "max": 5, "count": 0},
        {"label": "$5–$15", "min": 5, "max": 15, "count": 0},
        {"label": "$15–$30", "min": 15, "max": 30, "count": 0},
        {"label": "$30–$60", "min": 30, "max": 60, "count": 0},
        {"label": "$60+", "min": 60, "max": 1e12, "count": 0},
    ]
    for v in cpo_values:
        for b in buckets:
            if b["min"] <= v < b["max"]:
                b["count"] += 1
                break

    # Recent decision activity (latest by as_of descending)
    sorted_reqs = sorted(STORE.requests, key=lambda r: (r["as_of"], r["case_id"]), reverse=True)
    recent_activity = []
    for req in sorted_reqs[:10]:
        cid = req["case_id"]
        sub, plan = _submitted_or_plan(cid)
        alloc = _parse_json_field(sub, plan, "allocations_json")
        unalloc = _unallocated_value(sub, plan, req)
        brief = STORE.briefs.get(req["campaign_id"], {})
        recent_activity.append({
            "case_id": cid,
            "campaign_id": req["campaign_id"],
            "brand": brief.get("brand") or req["campaign_id"],
            "as_of": req["as_of"],
            "objective": req["objective"],
            "budget_usd": float(req["budget_usd"] or 0),
            "allocated_usd": round(sum(float(a.get("allocation_usd") or 0) for a in alloc), 2),
            "unallocated_budget_usd": unalloc,
            "allocation_count": len(alloc),
            "verdict": STORE.eval_verdicts.get(cid, {}).get("verdict", "unknown"),
            "rationale": sub.get("rationale") or plan.get("rationale") or "",
        })

    as_ofs = [r["as_of"] for r in STORE.requests if r.get("as_of")]
    return {
        "total_client_campaigns": len(STORE.briefs),
        "total_scored_requests": total_scored,
        "total_proposed_allocations": total_allocations,
        "total_request_budget_usd": round(total_request_budget_usd, 2),
        "total_allocated_budget_usd": round(total_allocated_usd, 2),
        "total_unallocated_budget_usd": round(total_unallocated_usd, 2),
        "cases_with_allocations": cases_with_allocations,
        "cases_without_allocations": len(STORE.requests) - cases_with_allocations,
        "decisions_insufficient_evidence": dm_insufficient_count,
        "decisions_requiring_further_testing": dm_pending_count,
        "cases_insufficient_evidence": cases_insufficient_evidence,
        "cases_requiring_further_testing": cases_further_testing,
        "data_cutoff": max(as_ofs) if as_ofs else None,
        "earliest_cutoff": min(as_ofs) if as_ofs else None,
        "objective_breakdown": list(objective_stats.values()),
        "secondary_status_breakdown": dict(sec_status_counts),
        "cpo_distribution": [{"label": b["label"], "count": b["count"]} for b in buckets],
        "campaign_allocations": sorted(campaign_totals.values(), key=lambda x: x["allocated_usd"], reverse=True),
        "recent_activity": recent_activity,
        "evaluator_summary": STORE.eval_summary,
    }


def list_campaigns_enriched(
    search: Optional[str] = None,
    objective: Optional[str] = None,
    sort_by: str = "campaign_id",
    sort_dir: str = "asc",
) -> List[Dict[str, Any]]:
    STORE.ensure_loaded()
    reqs_by_camp: Dict[str, List[Dict[str, str]]] = defaultdict(list)
    for r in STORE.requests:
        reqs_by_camp[r["campaign_id"]].append(r)

    all_cids = sorted(set(STORE.briefs.keys()) | set(STORE.ads_by_campaign.keys()) | set(reqs_by_camp.keys()))
    items: List[Dict[str, Any]] = []
    for cid in all_cids:
        brief = STORE.briefs.get(cid, {})
        ads = STORE.ads_by_campaign.get(cid, [])
        reqs = reqs_by_camp.get(cid, [])
        if not reqs and not brief:
            continue

        objectives = sorted({r["objective"] for r in reqs})
        primary_obj = objectives[0] if objectives else "cost_per_outcome"
        sec_metrics = sorted({r["secondary_metric"] for r in reqs if r.get("secondary_metric")})
        sec_limits = sorted({
            f"{r['secondary_operator']} {r['secondary_limit_pct']}%"
            for r in reqs
            if r.get("secondary_limit_pct") not in (None, "")
        })
        as_ofs = sorted([r["as_of"] for r in reqs if r.get("as_of")])
        deadlines = sorted([r["decision_deadline"] for r in reqs if r.get("decision_deadline")])

        total_req_budget = 0.0
        total_alloc = 0.0
        total_unalloc = 0.0
        for r in reqs:
            sub, plan = _submitted_or_plan(r["case_id"])
            alloc = _parse_json_field(sub, plan, "allocations_json")
            total_req_budget += float(r["budget_usd"] or 0)
            total_alloc += sum(float(a.get("allocation_usd") or 0) for a in alloc)
            total_unalloc += _unallocated_value(sub, plan, r)

        if objective and objective not in objectives:
            continue

        brand = brief.get("brand") or (ads[0].get("brand") if ads else cid)
        name = brief.get("title") or cid
        item = {
            "campaign_id": cid,
            "brand": brand,
            "name": name,
            "subtitle": brief.get("subtitle") or "",
            "about": brief.get("about") or "",
            "business_objective": primary_obj,
            "objectives": objectives,
            "primary_kpi": brief.get("primary_metric_desc") or primary_obj,
            "secondary_kpi": sec_metrics[0] if sec_metrics else None,
            "secondary_limit": sec_limits[0] if sec_limits else None,
            "campaign_budget_usd": brief.get("total_budget_usd"),
            "campaign_budget_text": brief.get("total_budget_text") or "",
            "deadline": brief.get("decision_deadline_text") or (deadlines[-1] if deadlines else None),
            "associated_requests": len(reqs),
            "latest_reporting_date": as_ofs[-1] if as_ofs else None,
            "ad_count": len([a for a in ads if a.get("ad_source") == "campaign"]),
            "peer_ad_count": len([a for a in ads if a.get("ad_source") == "peer"]),
            "total_request_budget_usd": round(total_req_budget, 2),
            "total_allocated_usd": round(total_alloc, 2),
            "total_unallocated_usd": round(total_unalloc, 2),
        }
        items.append(item)

    if search:
        s = search.lower().strip()
        items = [
            i for i in items
            if s in i["campaign_id"].lower()
            or s in (i["name"] or "").lower()
            or s in (i["brand"] or "").lower()
            or s in (i["primary_kpi"] or "").lower()
            or s in (i["secondary_kpi"] or "").lower()
        ]

    reverse = sort_dir.lower() == "desc"
    sort_keys = {
        "campaign_id": lambda x: x["campaign_id"],
        "name": lambda x: (x["name"] or "").lower(),
        "brand": lambda x: (x["brand"] or "").lower(),
        "budget": lambda x: x["campaign_budget_usd"] or 0.0,
        "requests": lambda x: x["associated_requests"],
        "latest_date": lambda x: x["latest_reporting_date"] or "",
        "allocated": lambda x: x["total_allocated_usd"],
    }
    key_fn = sort_keys.get(sort_by, sort_keys["campaign_id"])
    items.sort(key=key_fn, reverse=reverse)
    return items


def get_campaign_detail_enriched(campaign_id: str) -> Optional[Dict[str, Any]]:
    STORE.ensure_loaded()
    validate_id(campaign_id, "campaign_id")
    ads = STORE.ads_by_campaign.get(campaign_id, [])
    brief = STORE.briefs.get(campaign_id)
    reqs = [r for r in STORE.requests if r["campaign_id"] == campaign_id]
    if not ads and not brief and not reqs:
        return None

    media: List[Dict[str, Any]] = []
    seen_paths = set()
    ads_enriched = []
    for a in ads:
        mp = a.get("media_path")
        m_exists = _media_exists(mp)
        m_url = _media_url(mp) if m_exists else None
        m_type = _media_type_from_path(mp)
        ads_enriched.append({
            **a,
            "media_exists": m_exists,
            "media_url": m_url,
            "media_type": m_type,
        })
        for mf in data_access.media_files_for_ad(a):
            if mf["full_path"] not in seen_paths:
                seen_paths.add(mf["full_path"])
                media.append({
                    **mf,
                    "media_url": _media_url(mf["path"]),
                    "media_type": _media_type_from_path(mf["path"]),
                })

    cases_summary = []
    for r in sorted(reqs, key=lambda x: (x["as_of"], x["case_id"]), reverse=True):
        sub, plan = _submitted_or_plan(r["case_id"])
        alloc = _parse_json_field(sub, plan, "allocations_json")
        unalloc = _unallocated_value(sub, plan, r)
        cases_summary.append({
            "case_id": r["case_id"],
            "as_of": r["as_of"],
            "decision_deadline": r["decision_deadline"],
            "objective": r["objective"],
            "budget_usd": float(r["budget_usd"] or 0),
            "allocated_usd": round(sum(float(a.get("allocation_usd") or 0) for a in alloc), 2),
            "unallocated_budget_usd": unalloc,
            "allocation_count": len(alloc),
            "secondary_metric": r["secondary_metric"],
            "secondary_operator": r["secondary_operator"],
            "secondary_limit_pct": _safe_float(r["secondary_limit_pct"]),
            "verdict": STORE.eval_verdicts.get(r["case_id"], {}).get("verdict", "unknown"),
            "rationale": sub.get("rationale") or plan.get("rationale") or "",
        })

    # A/B tests linked to this campaign
    comp_ids = set()
    for a in ads:
        for dl in STORE.deliveries_by_ad.get(a["ad_id"], []):
            for t in STORE.ab_tests:
                if t["delivery_id"] == dl["delivery_id"]:
                    comp_ids.add(t["comparison_id"])
    comparisons = [_compute_ab_comparison(cid) for cid in sorted(comp_ids)]

    return {
        "campaign_id": campaign_id,
        "brand": (brief or {}).get("brand") or data_access.brand_for_campaign(campaign_id) or campaign_id,
        "name": (brief or {}).get("title") or campaign_id,
        "brief_parsed": brief,
        "brief": (brief or {}).get("raw_markdown"),
        "ads": ads_enriched,
        "media": media[:50],
        "associated_requests": len(reqs),
        "request_case_ids": [r["case_id"] for r in reqs],
        "cases": cases_summary,
        "comparisons": comparisons,
    }


def list_cases_enriched(
    search: Optional[str] = None,
    campaign_id: Optional[str] = None,
    objective: Optional[str] = None,
    status: Optional[str] = None,
    sort_by: str = "case_id",
    sort_dir: str = "asc",
) -> List[Dict[str, Any]]:
    STORE.ensure_loaded()
    if campaign_id:
        validate_id(campaign_id, "campaign_id")

    # Map case_ids that have AB tests
    ab_cases = set()
    for t in STORE.ab_tests:
        dl = STORE.deliveries_by_id.get(t["delivery_id"])
        sc = STORE.scopes_by_id.get(dl["scope_id"]) if dl else None
        if sc:
            ab_cases.add(sc["case_id"])

    items: List[Dict[str, Any]] = []
    for r in STORE.requests:
        if campaign_id and r["campaign_id"] != campaign_id:
            continue
        if objective and r["objective"] != objective:
            continue
        cid = r["case_id"]
        sub, plan = _submitted_or_plan(cid)
        alloc = _parse_json_field(sub, plan, "allocations_json")
        dm = _parse_json_field(sub, plan, "decision_metrics_json")
        unalloc = _unallocated_value(sub, plan, r)
        budget = float(r["budget_usd"] or 0)
        alloc_usd = round(sum(float(a.get("allocation_usd") or 0) for a in alloc), 2)
        sec_statuses = {m.get("secondary", {}).get("status") for m in dm}
        has_pending = "pending" in sec_statuses
        has_comp = cid in ab_cases
        test_proposed = _question_mentions_test(r.get("question", ""))

        if status == "funded" and not alloc:
            continue
        if status == "unallocated" and alloc:
            continue
        if status == "pending_evidence" and not has_pending:
            continue
        if status == "has_comparison" and not has_comp:
            continue
        if status == "test_proposed" and not test_proposed:
            continue

        brief = STORE.briefs.get(r["campaign_id"], {})
        rationale = sub.get("rationale") or plan.get("rationale") or ""
        items.append({
            "case_id": cid,
            "campaign_id": r["campaign_id"],
            "brand": brief.get("brand") or r["campaign_id"],
            "campaign_name": brief.get("title") or r["campaign_id"],
            "objective": r["objective"],
            "success_event": r["success_event"],
            "secondary_metric": r["secondary_metric"],
            "secondary_operator": r["secondary_operator"],
            "secondary_limit_pct": _safe_float(r["secondary_limit_pct"]),
            "budget_usd": budget,
            "allocated_usd": alloc_usd,
            "unallocated_budget_usd": unalloc,
            "as_of": r["as_of"],
            "decision_deadline": r["decision_deadline"],
            "allocation_count": len(alloc),
            "has_pending_secondary": has_pending,
            "has_comparison": has_comp,
            "test_proposed": test_proposed,
            "verdict": STORE.eval_verdicts.get(cid, {}).get("verdict", "unknown"),
            "rationale": rationale,
        })

    if search:
        s = search.lower().strip()
        items = [
            i for i in items
            if s in i["case_id"].lower()
            or s in i["campaign_id"].lower()
            or s in (i["brand"] or "").lower()
            or s in (i["rationale"] or "").lower()
            or s in (i["success_event"] or "").lower()
        ]

    reverse = sort_dir.lower() == "desc"
    sort_keys = {
        "case_id": lambda x: (int(x["case_id"].split("_")[1]) if "_" in x["case_id"] and x["case_id"].split("_")[1].isdigit() else 0, x["case_id"]),
        "as_of": lambda x: x["as_of"] or "",
        "budget": lambda x: x["budget_usd"],
        "allocated": lambda x: x["allocated_usd"],
        "unallocated": lambda x: x["unallocated_budget_usd"],
    }
    items.sort(key=sort_keys.get(sort_by, sort_keys["case_id"]), reverse=reverse)
    return items


def get_case_detail_enriched(case_id: str) -> Optional[Dict[str, Any]]:
    STORE.ensure_loaded()
    validate_id(case_id, "case_id")
    case = STORE.requests_by_case.get(case_id)
    if not case:
        return None

    sub, plan = _submitted_or_plan(case_id)
    alloc = _parse_json_field(sub, plan, "allocations_json")
    dm = _parse_json_field(sub, plan, "decision_metrics_json")
    evidence = _parse_json_field(sub, plan, "evidence_refs_json")
    comparisons_submitted = _parse_json_field(sub, plan, "comparisons_json")
    creative_submitted = _parse_json_field(sub, plan, "creative_recommendations_json")
    unallocated = _unallocated_value(sub, plan, case)

    scopes = STORE.scopes_by_case.get(case_id, [])
    scopes_by_id = {s["scope_id"]: s for s in scopes}
    campaign_id = case["campaign_id"]
    ads = STORE.ads_by_campaign.get(campaign_id, [])
    as_of = _parse_date(case["as_of"])
    event = case["success_event"]
    sec_metric = case["secondary_metric"]
    sec_op = case["secondary_operator"]
    sec_lim = _safe_float(case["secondary_limit_pct"])
    unit = _safe_float(case.get("outcome_value_usd"))
    objective = case["objective"]

    funded_map = {(a["ad_variant_id"], a["scope"]["scope_id"]): a["allocation_usd"] for a in alloc}

    # Build full candidate explanation matrix across ALL scopes (eligible & ineligible) and campaign ads
    candidate_evaluations: List[Dict[str, Any]] = []
    for sc in scopes:
        sid = sc["scope_id"]
        eligible = sc.get("eligible") == 1
        scope_cap = _safe_float(sc.get("max_spend_usd"))
        for ad in ads:
            aid = ad["ad_id"]
            if ad.get("ad_source") == "peer":
                continue
            all_dels = [d for d in STORE.deliveries_by_scope.get(sid, []) if d["ad_id"] == aid]
            dels = [d for d in all_dels if as_of and (_parse_date(d["delivery_date"]) or date.max) <= as_of]
            spend = round(sum(float(d["spend_usd"] or 0) for d in dels), 2)
            impressions = sum(int(d["impressions"] or 0) for d in dels)
            clicks = sum(int(d["clicks"] or 0) for d in dels)

            q = 0
            out_status = "unavailable"
            out_defs = set()
            for dl in dels:
                for o in STORE.outcomes_by_delivery.get(dl["delivery_id"], []):
                    if o["stage"] == "outcome" and o["event"] == event:
                        if o.get("measurement_definition"):
                            out_defs.add(o["measurement_definition"])
                        ro = _parse_date(o.get("reported_on"))
                        if as_of and ro and ro > as_of:
                            if out_status == "unavailable":
                                out_status = "pending"
                            continue
                        if o["count"] is None:
                            if out_status == "unavailable":
                                out_status = "pending"
                            continue
                        q += int(o["count"])
                        out_status = "confirmed"

            cpo = round(spend / q, 4) if q > 0 else None
            net = round(q * unit - spend, 2) if (unit is not None and dels) else None
            npd = round(net / spend, 4) if (net is not None and spend > 0) else None

            nums = 0
            dens = 0
            sec_conf = False
            sec_pend = False
            sec_windows = set()
            for dl in dels:
                for sr in STORE.secondaries_by_delivery.get(dl["delivery_id"], []):
                    if sr["metric"] != sec_metric:
                        continue
                    if sr.get("window_days") is not None:
                        sec_windows.add(int(sr["window_days"]))
                    ro = _parse_date(sr.get("reported_on"))
                    if ro is None or (as_of and ro > as_of):
                        sec_pend = True
                        continue
                    if sr["numerator"] is None:
                        sec_pend = True
                        continue
                    sec_conf = True
                    nums += int(sr["numerator"] or 0)
                    dens += int(sr["denominator"] or 0)
            sec_status = "confirmed" if sec_conf else ("pending" if sec_pend else "unavailable")
            sec_rate = round(nums / dens * 100.0, 4) if (sec_conf and dens > 0) else None
            meets = engine._meets_limit(sec_rate, sec_op, sec_lim)

            lims = [
                l for l in STORE.ad_limits_by_pair.get((sid, aid), [])
                if not as_of or ((_parse_date(l.get("effective_on")) or date.min) <= as_of)
            ]
            ad_limit = min((float(l["max_spend_usd"]) for l in lims if l["max_spend_usd"] is not None), default=None)

            funded_usd = funded_map.get((aid, sid), 0.0)
            if funded_usd > 0:
                decision_status = "funded"
                decision_reason = f"Funded ${funded_usd} (passed primary objective and secondary limit {sec_metric} {sec_op} {sec_lim}%)."
            elif not eligible:
                decision_status = "rejected_ineligible_scope"
                decision_reason = f"Scope {sid} ({sc.get('region')}, {sc.get('channel')}) is marked ineligible (eligible=0)."
            elif not dels:
                decision_status = "rejected_no_delivery"
                decision_reason = f"No deliveries recorded for {aid} in {sid} on or before cutoff {case['as_of']}."
            elif objective == "cost_per_outcome" and cpo is None:
                decision_status = "rejected_no_outcomes"
                decision_reason = f"No confirmed qualifying '{event}' outcomes by {case['as_of']} (cannot compute cost per outcome)."
            elif objective == "net_value" and npd is None:
                decision_status = "rejected_missing_unit_value"
                decision_reason = (
                    "outcome_value_usd is not populated in request schema for net value calculation."
                    if unit is None
                    else f"Spend is zero or outcomes unavailable for net value calculation."
                )
            elif objective == "max_confirmed_outcomes" and q <= 0:
                decision_status = "rejected_no_outcomes"
                decision_reason = f"Zero confirmed qualifying '{event}' outcomes by {case['as_of']}."
            elif sec_status != "confirmed":
                decision_status = f"rejected_secondary_{sec_status}"
                decision_reason = f"Secondary metric {sec_metric} is {sec_status} at cutoff {case['as_of']}; cannot verify {sec_op} {sec_lim}% limit."
            elif meets is not True:
                decision_status = "rejected_secondary_limit_failed"
                decision_reason = f"Secondary metric {sec_metric} = {round(sec_rate, 2) if sec_rate is not None else 'N/A'}% fails limit {sec_op} {sec_lim}%."
            else:
                decision_status = "not_funded_budget_or_cap"
                decision_reason = "Passed constraints, but remaining budget or scope/ad spend cap was exhausted by higher-ranked placements."

            mp = ad.get("media_path")
            m_exists = _media_exists(mp)
            candidate_evaluations.append({
                "ad_id": aid,
                "ad_copy": ad.get("ad_copy"),
                "cta": ad.get("cta"),
                "media_path": mp,
                "media_type": _media_type_from_path(mp),
                "media_exists": m_exists,
                "media_url": _media_url(mp) if m_exists else None,
                "scope_id": sid,
                "eligible": eligible,
                "country": sc.get("country"),
                "region": sc.get("region"),
                "audience": sc.get("audience"),
                "platform": sc.get("platform"),
                "channel": sc.get("channel"),
                "device": sc.get("device"),
                "os": sc.get("os"),
                "language": sc.get("language"),
                "age_band": sc.get("age_band"),
                "scope_cap_usd": scope_cap,
                "ad_limit_usd": ad_limit,
                "ad_limit_reasons": [l.get("reason") for l in lims if l.get("reason")],
                "deliveries": [d["delivery_id"] for d in dels],
                "impressions": impressions,
                "clicks": clicks,
                "spend_usd": spend,
                "qualifying_outcomes": q,
                "outcome_status": out_status,
                "measurement_definitions": sorted(out_defs),
                "cpo": cpo,
                "net_value_usd": net,
                "net_per_dollar": npd,
                "sec_status": sec_status,
                "sec_numerator": nums if sec_conf else None,
                "sec_denominator": dens if sec_conf else None,
                "sec_rate": round(sec_rate, 2) if sec_rate is not None else None,
                "sec_window_days": sorted(sec_windows),
                "meets_limit": meets,
                "funded_usd": funded_usd,
                "decision_status": decision_status,
                "decision_reason": decision_reason,
            })

    # Enrich funded allocations
    allocations_enriched = []
    for a in alloc:
        sid = a["scope"]["scope_id"]
        aid = a["ad_variant_id"]
        cand = next((c for c in candidate_evaluations if c["ad_id"] == aid and c["scope_id"] == sid), None)
        sc = scopes_by_id.get(sid, {})
        ad = STORE.ads_by_id.get(aid, {})
        mp = ad.get("media_path")
        allocations_enriched.append({
            **a,
            "country": sc.get("country"),
            "region": sc.get("region"),
            "platform": sc.get("platform"),
            "channel": sc.get("channel"),
            "audience": sc.get("audience"),
            "cta": ad.get("cta"),
            "ad_copy": ad.get("ad_copy"),
            "media_type": _media_type_from_path(mp),
            "media_url": _media_url(mp) if _media_exists(mp) else None,
            "spend_usd": cand["spend_usd"] if cand else None,
            "qualifying_outcomes": cand["qualifying_outcomes"] if cand else None,
            "cpo": cand["cpo"] if cand else None,
            "sec_rate": cand["sec_rate"] if cand else None,
            "scope_cap_usd": cand["scope_cap_usd"] if cand else _safe_float(sc.get("max_spend_usd")),
            "ad_limit_usd": cand["ad_limit_usd"] if cand else None,
        })

    # Linked A/B tests for this case (and campaign)
    linked_comp_ids = set()
    scope_id_set = {s["scope_id"] for s in scopes}
    for t in STORE.ab_tests:
        dl = STORE.deliveries_by_id.get(t["delivery_id"])
        if dl and dl["scope_id"] in scope_id_set:
            ro = _parse_date(t.get("reported_on"))
            if not as_of or not ro or ro <= as_of:
                linked_comp_ids.add(t["comparison_id"])
    linked_ab_tests = [_compute_ab_comparison(cid) for cid in sorted(linked_comp_ids)]

    # Video segment metrics for deliveries in this case
    video_insights = []
    for sc in scopes:
        for dl in STORE.deliveries_by_scope.get(sc["scope_id"], []):
            segs = STORE.video_segments_by_delivery.get(dl["delivery_id"], [])
            if not segs:
                continue
            video_insights.append({
                "delivery_id": dl["delivery_id"],
                "ad_id": dl["ad_id"],
                "scope_id": dl["scope_id"],
                "segments": [
                    {
                        "segment_report_id": s["segment_report_id"],
                        "window": f"{_format_ms(s['segment_start_ms'])}–{_format_ms(s['segment_end_ms'])}",
                        "segment_start_ms": s["segment_start_ms"],
                        "segment_end_ms": s["segment_end_ms"],
                        "playbacks_at_start": s["playbacks_at_start"],
                        "playbacks_at_end": s["playbacks_at_end"],
                        "retention_pct": round(s["playbacks_at_end"] / s["playbacks_at_start"] * 100.0, 1) if s.get("playbacks_at_start") else None,
                        "cta_clicks": s["cta_clicks"],
                        "reported_on": s["reported_on"],
                    }
                    for s in segs
                ],
            })

    proposed_test = _extract_proposed_test(case, unallocated)
    brief = STORE.briefs.get(campaign_id)
    eval_verdict = STORE.eval_verdicts.get(case_id, {"case_id": case_id, "verdict": "unknown", "reason": ""})

    return {
        "case_id": case_id,
        "campaign_id": campaign_id,
        "brand": (brief or {}).get("brand") or campaign_id,
        "campaign_name": (brief or {}).get("title") or campaign_id,
        "brief_parsed": brief,
        "question": case["question"],
        "as_of": case["as_of"],
        "decision_deadline": case["decision_deadline"],
        "budget_usd": float(case["budget_usd"] or 0),
        "allocated_usd": round(sum(float(a.get("allocation_usd") or 0) for a in alloc), 2),
        "unallocated_budget_usd": unallocated,
        "objective": objective,
        "success_event": event,
        "outcome_value_usd": unit,
        "incentive_cost_usd": _safe_float(case.get("incentive_cost_usd")),
        "secondary_metric": sec_metric,
        "secondary_operator": sec_op,
        "secondary_limit_pct": sec_lim,
        "allocations": allocations_enriched,
        "decision_metrics": dm,
        "evidence_refs": evidence,
        "comparisons": comparisons_submitted,
        "linked_ab_tests": linked_ab_tests,
        "proposed_test": proposed_test,
        "creative_recommendations": creative_submitted,
        "video_insights": video_insights,
        "rationale": sub.get("rationale") or plan.get("rationale") or "",
        "scopes": scopes,
        "candidate_evaluations": candidate_evaluations,
        "passers": plan.get("_passers", []),
        "evaluator_verdict": eval_verdict,
    }


def get_performance_analysis(
    case_id: Optional[str] = None,
    campaign_id: Optional[str] = None,
    scope_id: Optional[str] = None,
    ad_id: Optional[str] = None,
    country: Optional[str] = None,
    platform: Optional[str] = None,
    window_days: Optional[int] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> Dict[str, Any]:
    STORE.ensure_loaded()
    for val, name in [(case_id, "case_id"), (campaign_id, "campaign_id"), (scope_id, "scope_id"), (ad_id, "ad_id")]:
        if val:
            validate_id(val, name)

    case_scope_ids = {s["scope_id"] for s in STORE.scopes_by_case.get(case_id, [])} if case_id else None
    ref_case = STORE.requests_by_case.get(case_id) if case_id else None
    ref_as_of = _parse_date(ref_case["as_of"]) if ref_case else None

    rows: List[Dict[str, Any]] = []
    window_groups: Dict[Tuple[str, Optional[int]], Dict[str, Any]] = {}
    market_groups: Dict[Tuple[str, str], Dict[str, Any]] = {}
    placement_groups: Dict[Tuple[str, str], Dict[str, Any]] = {}
    creative_groups: Dict[str, Dict[str, Any]] = {}

    for d in STORE.deliveries:
        if scope_id and d["scope_id"] != scope_id:
            continue
        if ad_id and d["ad_id"] != ad_id:
            continue
        if case_scope_ids is not None and d["scope_id"] not in case_scope_ids:
            continue
        sc = STORE.scopes_by_id.get(d["scope_id"], {})
        ad = STORE.ads_by_id.get(d["ad_id"], {})
        if campaign_id and ad.get("campaign_id") != campaign_id:
            continue
        if country and sc.get("country") != country:
            continue
        if platform and sc.get("platform") != platform:
            continue

        sc_case = STORE.requests_by_case.get(sc.get("case_id", ""))
        cutoff = ref_as_of or (_parse_date(sc_case["as_of"]) if sc_case else None)
        success_event = (ref_case or sc_case or {}).get("success_event")
        target_sec_metric = (ref_case or sc_case or {}).get("secondary_metric")

        outs = STORE.outcomes_by_delivery.get(d["delivery_id"], [])
        secs = STORE.secondaries_by_delivery.get(d["delivery_id"], [])

        funnel_count = 0
        funnel_events = []
        outcome_count = 0
        outcome_status = "unavailable"
        outcome_reported_on = None
        outcome_settles_on = None
        measurement_def = None

        for o in outs:
            if o["stage"] == "funnel":
                if o["count"] is not None:
                    funnel_count += int(o["count"])
                funnel_events.append({"event": o["event"], "count": o["count"], "reported_on": o["reported_on"]})
            elif o["stage"] == "outcome" and (not success_event or o["event"] == success_event):
                if o.get("measurement_definition"):
                    measurement_def = o["measurement_definition"]
                outcome_reported_on = o.get("reported_on")
                outcome_settles_on = o.get("settles_on")
                ro = _parse_date(o.get("reported_on"))
                so = _parse_date(o.get("settles_on"))
                if cutoff and ro and ro > cutoff:
                    if outcome_status == "unavailable":
                        outcome_status = "pending"
                    continue
                if o["count"] is None:
                    if outcome_status == "unavailable":
                        outcome_status = "pending"
                    continue
                if cutoff and so and so > cutoff:
                    outcome_status = "partial_window"
                else:
                    outcome_status = "confirmed"
                outcome_count += int(o["count"])

        sec_num = 0
        sec_den = 0
        sec_status = "unavailable"
        sec_window = None
        sec_metric_name = target_sec_metric
        sec_reported_on = None
        sec_settles_on = None
        for s in secs:
            if target_sec_metric and s["metric"] != target_sec_metric:
                continue
            sec_metric_name = s["metric"]
            sec_window = s.get("window_days")
            sec_reported_on = s.get("reported_on")
            sec_settles_on = s.get("settles_on")
            ro = _parse_date(s.get("reported_on"))
            if cutoff and ro and ro > cutoff:
                if sec_status == "unavailable":
                    sec_status = "pending"
                continue
            if s["numerator"] is None:
                if sec_status == "unavailable":
                    sec_status = "pending"
                continue
            sec_status = "confirmed"
            sec_num += int(s["numerator"] or 0)
            sec_den += int(s["denominator"] or 0)

        if window_days is not None and sec_window != window_days:
            continue
        if status and outcome_status != status and sec_status != status:
            continue
        if search:
            sq = search.lower().strip()
            hay = " ".join([
                d["delivery_id"], d["scope_id"], d["ad_id"],
                sc.get("case_id") or "", ad.get("campaign_id") or "",
                ad.get("brand") or "", sc.get("country") or "",
                sc.get("region") or "", sc.get("channel") or "",
            ]).lower()
            if sq not in hay:
                continue

        impr = d.get("impressions")
        clicks = d.get("clicks")
        spend = float(d.get("spend_usd") or 0)
        ctr = round((clicks / impr) * 100.0, 2) if (impr and clicks is not None) else None
        q_out = outcome_count if outcome_status in ("confirmed", "partial_window") else None
        cpo = round(spend / q_out, 2) if (q_out and q_out > 0) else None
        sec_rate = round(sec_num / sec_den * 100.0, 2) if (sec_status == "confirmed" and sec_den > 0) else None
        funnel_conv = round(q_out / funnel_count * 100.0, 2) if (q_out is not None and funnel_count > 0) else None

        row = {
            "delivery_id": d["delivery_id"],
            "scope_id": d["scope_id"],
            "case_id": sc.get("case_id"),
            "campaign_id": ad.get("campaign_id"),
            "brand": ad.get("brand"),
            "ad_id": d["ad_id"],
            "cta": ad.get("cta"),
            "ad_source": ad.get("ad_source"),
            "country": sc.get("country"),
            "region": sc.get("region"),
            "platform": sc.get("platform"),
            "channel": sc.get("channel"),
            "delivery_date": d["delivery_date"],
            "impressions": impr,
            "clicks": clicks,
            "ctr": ctr,
            "interactions": d.get("interactions"),
            "video_starts": d.get("video_starts"),
            "spend_usd": round(spend, 2),
            "funnel_count": funnel_count,
            "funnel_events": funnel_events,
            "funnel_conversion_pct": funnel_conv,
            "qualifying_outcomes": q_out,
            "outcome_status": outcome_status,
            "measurement_definition": measurement_def,
            "outcome_reported_on": outcome_reported_on,
            "outcome_settles_on": outcome_settles_on,
            "cost_per_outcome": cpo,
            "secondary_metric": sec_metric_name,
            "secondary_numerator": sec_num if sec_status == "confirmed" else None,
            "secondary_denominator": sec_den if sec_status == "confirmed" else None,
            "secondary_rate_pct": sec_rate,
            "secondary_window_days": sec_window,
            "secondary_status": sec_status,
            "secondary_reported_on": sec_reported_on,
            "secondary_settles_on": sec_settles_on,
            "outcomes": outs,
            "secondary_metrics": secs,
        }
        rows.append(row)

        # Group strictly by (metric, window_days) so incomparable windows are never mixed
        if sec_metric_name:
            wk = (sec_metric_name, sec_window)
            wg = window_groups.setdefault(wk, {
                "metric": sec_metric_name,
                "window_days": sec_window,
                "deliveries": 0,
                "confirmed_deliveries": 0,
                "pending_deliveries": 0,
                "unavailable_deliveries": 0,
                "numerator": 0,
                "denominator": 0,
                "rate_pct": None,
            })
            wg["deliveries"] += 1
            if sec_status == "confirmed":
                wg["confirmed_deliveries"] += 1
                wg["numerator"] += sec_num
                wg["denominator"] += sec_den
            elif sec_status == "pending":
                wg["pending_deliveries"] += 1
            else:
                wg["unavailable_deliveries"] += 1

        # Market breakdown
        mk = (sc.get("country") or "Unknown", sc.get("region") or "Unknown")
        mg = market_groups.setdefault(mk, {
            "country": mk[0], "region": mk[1], "deliveries": 0,
            "impressions": 0, "clicks": 0, "spend_usd": 0.0,
            "confirmed_outcomes": 0, "pending_or_unavail": 0,
        })
        mg["deliveries"] += 1
        mg["impressions"] += int(impr or 0)
        mg["clicks"] += int(clicks or 0)
        mg["spend_usd"] = round(mg["spend_usd"] + spend, 2)
        if q_out is not None:
            mg["confirmed_outcomes"] += q_out
        else:
            mg["pending_or_unavail"] += 1

        # Placement breakdown
        pk = (sc.get("platform") or "Unknown", sc.get("channel") or "Unknown")
        pg = placement_groups.setdefault(pk, {
            "platform": pk[0], "channel": pk[1], "deliveries": 0,
            "impressions": 0, "clicks": 0, "spend_usd": 0.0,
            "confirmed_outcomes": 0, "pending_or_unavail": 0,
        })
        pg["deliveries"] += 1
        pg["impressions"] += int(impr or 0)
        pg["clicks"] += int(clicks or 0)
        pg["spend_usd"] = round(pg["spend_usd"] + spend, 2)
        if q_out is not None:
            pg["confirmed_outcomes"] += q_out
        else:
            pg["pending_or_unavail"] += 1

        # Creative breakdown
        cg = creative_groups.setdefault(d["ad_id"], {
            "ad_id": d["ad_id"], "brand": ad.get("brand"), "cta": ad.get("cta"),
            "ad_source": ad.get("ad_source"), "deliveries": 0,
            "impressions": 0, "clicks": 0, "spend_usd": 0.0,
            "confirmed_outcomes": 0, "pending_or_unavail": 0,
        })
        cg["deliveries"] += 1
        cg["impressions"] += int(impr or 0)
        cg["clicks"] += int(clicks or 0)
        cg["spend_usd"] = round(cg["spend_usd"] + spend, 2)
        if q_out is not None:
            cg["confirmed_outcomes"] += q_out
        else:
            cg["pending_or_unavail"] += 1

    for wg in window_groups.values():
        if wg["denominator"] > 0:
            wg["rate_pct"] = round(wg["numerator"] / wg["denominator"] * 100.0, 2)

    for grp in list(market_groups.values()) + list(placement_groups.values()) + list(creative_groups.values()):
        grp["ctr_pct"] = round(grp["clicks"] / grp["impressions"] * 100.0, 2) if grp["impressions"] > 0 else None
        grp["cpo_usd"] = round(grp["spend_usd"] / grp["confirmed_outcomes"], 2) if grp["confirmed_outcomes"] > 0 else None

    total = len(rows)
    total_pages = max(1, (total + page_size - 1) // page_size) if page_size else 1
    page = max(1, min(page, total_pages))
    start = (page - 1) * page_size
    end = start + page_size

    totals = {
        "deliveries": total,
        "impressions": sum(int(r["impressions"] or 0) for r in rows),
        "clicks": sum(int(r["clicks"] or 0) for r in rows),
        "spend_usd": round(sum(float(r["spend_usd"] or 0) for r in rows), 2),
        "confirmed_outcomes": sum(int(r["qualifying_outcomes"] or 0) for r in rows if r["outcome_status"] == "confirmed"),
        "confirmed_count": sum(1 for r in rows if r["outcome_status"] == "confirmed"),
        "partial_window_count": sum(1 for r in rows if r["outcome_status"] == "partial_window"),
        "pending_count": sum(1 for r in rows if r["outcome_status"] == "pending"),
        "unavailable_count": sum(1 for r in rows if r["outcome_status"] == "unavailable"),
    }
    totals["ctr_pct"] = round(totals["clicks"] / totals["impressions"] * 100.0, 2) if totals["impressions"] > 0 else None
    totals["avg_cpo_usd"] = round(totals["spend_usd"] / totals["confirmed_outcomes"], 2) if totals["confirmed_outcomes"] > 0 else None

    return {
        "count": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "totals": totals,
        "items": rows[start:end],
        "window_groups": sorted(window_groups.values(), key=lambda x: (x["metric"], x["window_days"] or 0)),
        "market_breakdown": sorted(market_groups.values(), key=lambda x: x["spend_usd"], reverse=True),
        "placement_breakdown": sorted(placement_groups.values(), key=lambda x: x["spend_usd"], reverse=True),
        "creative_breakdown": sorted(creative_groups.values(), key=lambda x: x["spend_usd"], reverse=True),
        "filters": {
            "countries": sorted({s.get("country") for s in STORE.scopes if s.get("country")}),
            "platforms": sorted({s.get("platform") for s in STORE.scopes if s.get("platform")}),
            "window_days": sorted({w["window_days"] for w in window_groups.values() if w["window_days"] is not None}),
        },
    }


def list_creatives_enriched(
    campaign_id: Optional[str] = None,
    ad_id: Optional[str] = None,
    ad_source: Optional[str] = None,
    media_type: Optional[str] = None,
    search: Optional[str] = None,
) -> List[Dict[str, Any]]:
    STORE.ensure_loaded()
    if campaign_id:
        validate_id(campaign_id, "campaign_id")
    if ad_id:
        validate_id(ad_id, "ad_id")

    # Map ad_id -> creative recommendations from output.csv
    recs_by_ad: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for cid, sub in STORE.submitted.items():
        try:
            recs = json.loads(sub.get("creative_recommendations_json") or "[]")
        except json.JSONDecodeError:
            recs = []
        for rec in recs:
            aid = rec.get("ad_variant_id")
            if aid:
                recs_by_ad[aid].append({"case_id": cid, **rec})

    items: List[Dict[str, Any]] = []
    for a in STORE.ads:
        if campaign_id and a["campaign_id"] != campaign_id:
            continue
        if ad_id and a["ad_id"] != ad_id:
            continue
        if ad_source and a.get("ad_source") != ad_source:
            continue

        mp = a.get("media_path")
        mtype = _media_type_from_path(mp)
        if media_type and mtype != media_type:
            continue

        m_exists = _media_exists(mp)
        m_url = _media_url(mp) if m_exists else None
        m_size = os.path.getsize(os.path.join(DATASET_DIR, mp)) if m_exists else None

        dels = STORE.deliveries_by_ad.get(a["ad_id"], [])
        impr = sum(int(d["impressions"] or 0) for d in dels)
        clicks = sum(int(d["clicks"] or 0) for d in dels)
        vstarts = sum(int(d["video_starts"] or 0) for d in dels)
        spend = round(sum(float(d["spend_usd"] or 0) for d in dels), 2)
        outcomes = 0
        for d in dels:
            for o in STORE.outcomes_by_delivery.get(d["delivery_id"], []):
                if o["stage"] == "outcome" and o["count"] is not None:
                    outcomes += int(o["count"])

        # Video segments across deliveries
        video_segments: List[Dict[str, Any]] = []
        for d in dels:
            segs = STORE.video_segments_by_delivery.get(d["delivery_id"], [])
            if segs:
                video_segments.append({
                    "delivery_id": d["delivery_id"],
                    "scope_id": d["scope_id"],
                    "delivery_date": d["delivery_date"],
                    "segments": [
                        {
                            "segment_report_id": s["segment_report_id"],
                            "window": f"{_format_ms(s['segment_start_ms'])}–{_format_ms(s['segment_end_ms'])}",
                            "segment_start_ms": s["segment_start_ms"],
                            "segment_end_ms": s["segment_end_ms"],
                            "playbacks_at_start": s["playbacks_at_start"],
                            "playbacks_at_end": s["playbacks_at_end"],
                            "retention_pct": round(s["playbacks_at_end"] / s["playbacks_at_start"] * 100.0, 1) if s.get("playbacks_at_start") else None,
                            "cta_clicks": s["cta_clicks"],
                            "reported_on": s["reported_on"],
                        }
                        for s in segs
                    ],
                })

        brief = STORE.briefs.get(a["campaign_id"], {})
        if search:
            s = search.lower().strip()
            hay = " ".join([
                a["ad_id"],
                a["campaign_id"],
                a.get("brand") or "",
                a.get("ad_copy") or "",
                a.get("cta") or "",
                brief.get("title") or "",
            ]).lower()
            if s not in hay:
                continue

        # Media descriptors (compatible with existing /api/creatives contract)
        media = data_access.media_files_for_ad(a)
        items.append({
            "ad_id": a["ad_id"],
            "campaign_id": a["campaign_id"],
            "campaign_name": brief.get("title") or a["campaign_id"],
            "brand": a.get("brand"),
            "ad_copy": a.get("ad_copy"),
            "cta": a.get("cta"),
            "ad_source": a.get("ad_source"),
            "media_path": mp,
            "media_type": mtype,
            "media_exists": m_exists,
            "media_url": m_url,
            "media_size": m_size,
            "media": media,
            "delivery_summary": {
                "delivery_count": len(dels),
                "impressions": impr,
                "clicks": clicks,
                "ctr_pct": round(clicks / impr * 100.0, 2) if impr > 0 else None,
                "video_starts": vstarts,
                "spend_usd": spend,
                "qualifying_outcomes": outcomes if dels else None,
                "cpo_usd": round(spend / outcomes, 2) if outcomes > 0 else None,
            },
            "video_segments": video_segments,
            "creative_recommendations": recs_by_ad.get(a["ad_id"], []),
        })
    return items


def list_comparisons_enriched(
    campaign_id: Optional[str] = None,
    case_id: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
) -> Dict[str, Any]:
    STORE.ensure_loaded()
    if campaign_id:
        validate_id(campaign_id, "campaign_id")
    if case_id:
        validate_id(case_id, "case_id")

    completed = [_compute_ab_comparison(cid) for cid in sorted(STORE.ab_tests_by_comp.keys())]
    proposed: List[Dict[str, Any]] = []
    for r in STORE.requests:
        sub, plan = _submitted_or_plan(r["case_id"])
        unalloc = _unallocated_value(sub, plan, r)
        pt = _extract_proposed_test(r, unalloc)
        if pt:
            proposed.append(pt)

    if campaign_id:
        completed = [c for c in completed if c["campaign_id"] == campaign_id]
        proposed = [p for p in proposed if p["campaign_id"] == campaign_id]
    if case_id:
        completed = [c for c in completed if c["case_id"] == case_id]
        proposed = [p for p in proposed if p["case_id"] == case_id]
    if search:
        s = search.lower().strip()
        completed = [
            c for c in completed
            if s in c["comparison_id"].lower()
            or s in (c["case_id"] or "").lower()
            or s in (c["brand"] or "").lower()
            or s in (c["changed_element"] or "").lower()
        ]
        proposed = [
            p for p in proposed
            if s in p["case_id"].lower()
            or s in (p["brand"] or "").lower()
            or s in p["hypothesis"].lower()
        ]

    if status == "analyzed":
        proposed_filtered = []
        completed_filtered = completed
    elif status == "proposed":
        completed_filtered = []
        proposed_filtered = proposed
    else:
        completed_filtered = completed
        proposed_filtered = proposed

    return {
        "count": len(completed_filtered),
        "items": completed_filtered,
        "proposed_count": len(proposed_filtered),
        "proposed_items": proposed_filtered,
    }


def get_budget_allocations_enriched(
    case_id: Optional[str] = None,
    campaign_id: Optional[str] = None,
) -> Dict[str, Any]:
    STORE.ensure_loaded()
    if case_id:
        validate_id(case_id, "case_id")
    if campaign_id:
        validate_id(campaign_id, "campaign_id")

    items: List[Dict[str, Any]] = []
    by_ad: Dict[str, Dict[str, Any]] = {}
    by_market: Dict[str, Dict[str, Any]] = {}
    by_placement: Dict[str, Dict[str, Any]] = {}
    total_budget = 0.0
    total_allocated = 0.0
    total_unallocated = 0.0

    for r in STORE.requests:
        cid = r["case_id"]
        if case_id and cid != case_id:
            continue
        if campaign_id and r["campaign_id"] != campaign_id:
            continue
        sub, plan = _submitted_or_plan(cid)
        alloc = _parse_json_field(sub, plan, "allocations_json")
        budget = float(r["budget_usd"] or 0)
        unalloc = _unallocated_value(sub, plan, r)
        total_budget += budget
        total_unallocated += unalloc
        case_alloc_sum = sum(float(a.get("allocation_usd") or 0) for a in alloc)
        total_allocated += case_alloc_sum

        scopes_map = {s["scope_id"]: s for s in STORE.scopes_by_case.get(cid, [])}
        brief = STORE.briefs.get(r["campaign_id"], {})
        as_of = _parse_date(r["as_of"])

        for a in alloc:
            aid = a["ad_variant_id"]
            sid = a["scope"]["scope_id"]
            amt = float(a["allocation_usd"] or 0)
            sc = scopes_map.get(sid, {})
            ad = STORE.ads_by_id.get(aid, {})
            scope_cap = _safe_float(sc.get("max_spend_usd"))
            lims = [
                l for l in STORE.ad_limits_by_pair.get((sid, aid), [])
                if not as_of or ((_parse_date(l.get("effective_on")) or date.min) <= as_of)
            ]
            ad_limit = min((float(l["max_spend_usd"]) for l in lims if l["max_spend_usd"] is not None), default=None)

            items.append({
                "case_id": cid,
                "campaign_id": r["campaign_id"],
                "brand": brief.get("brand") or r["campaign_id"],
                "objective": r["objective"],
                "budget_usd": budget,
                "unallocated_budget_usd": unalloc,
                "ad_variant_id": aid,
                "scope_id": sid,
                "allocation_usd": amt,
                "country": sc.get("country"),
                "region": sc.get("region"),
                "platform": sc.get("platform"),
                "channel": sc.get("channel"),
                "eligible": sc.get("eligible") == 1,
                "scope_cap_usd": scope_cap,
                "ad_limit_usd": ad_limit,
                "within_scope_cap": True if scope_cap is None else amt <= scope_cap + 1e-6,
                "within_ad_limit": True if ad_limit is None else amt <= ad_limit + 1e-6,
                "within_case_budget": case_alloc_sum <= budget + 1e-6,
            })

            ad_entry = by_ad.setdefault(aid, {
                "ad_id": aid, "brand": ad.get("brand"), "cta": ad.get("cta"),
                "allocations": 0, "total_usd": 0.0,
            })
            ad_entry["allocations"] += 1
            ad_entry["total_usd"] = round(ad_entry["total_usd"] + amt, 2)

            mkt = f"{sc.get('country', 'Unknown')} · {sc.get('region', 'Unknown')}"
            m_entry = by_market.setdefault(mkt, {
                "market": mkt, "country": sc.get("country"), "region": sc.get("region"),
                "allocations": 0, "total_usd": 0.0,
            })
            m_entry["allocations"] += 1
            m_entry["total_usd"] = round(m_entry["total_usd"] + amt, 2)

            plc = f"{sc.get('platform', 'Unknown')} / {sc.get('channel', 'Unknown')}"
            p_entry = by_placement.setdefault(plc, {
                "placement": plc, "platform": sc.get("platform"), "channel": sc.get("channel"),
                "allocations": 0, "total_usd": 0.0,
            })
            p_entry["allocations"] += 1
            p_entry["total_usd"] = round(p_entry["total_usd"] + amt, 2)

    return {
        "count": len(items),
        "items": items,
        "summary": {
            "total_budget_usd": round(total_budget, 2),
            "total_allocated_usd": round(total_allocated, 2),
            "total_unallocated_usd": round(total_unallocated, 2),
            "utilization_pct": round(total_allocated / total_budget * 100.0, 2) if total_budget > 0 else 0.0,
            "all_eligible": all(i["eligible"] for i in items),
            "all_within_caps": all(i["within_scope_cap"] and i["within_ad_limit"] and i["within_case_budget"] for i in items),
        },
        "by_ad": sorted(by_ad.values(), key=lambda x: x["total_usd"], reverse=True)[:30],
        "by_market": sorted(by_market.values(), key=lambda x: x["total_usd"], reverse=True),
        "by_placement": sorted(by_placement.values(), key=lambda x: x["total_usd"], reverse=True),
    }


def simulate_budget(case_id: str, budget_usd: float) -> Optional[Dict[str, Any]]:
    """Read-only what-if simulation using engine._allocate without writing any files."""
    STORE.ensure_loaded()
    validate_id(case_id, "case_id")
    case = STORE.requests_by_case.get(case_id)
    if not case:
        return None
    as_of = _parse_date(case["as_of"])
    if not as_of:
        return None
    cands = engine._candidates(case, as_of)
    passers = engine._passers(cands, case)
    scopes = data_access.list_scopes(case_id, eligible_only=False)
    sim_alloc, sim_unalloc = engine._allocate(passers, budget_usd, scopes)
    return {
        "is_simulation": True,
        "note": "Read-only simulation. Does not modify submitted output.csv.",
        "case_id": case_id,
        "simulated_budget_usd": round(budget_usd, 2),
        "simulated_allocated_usd": round(budget_usd - sim_unalloc, 2),
        "simulated_unallocated_usd": sim_unalloc,
        "allocations": sim_alloc,
    }


def get_evaluation_overview(
    verdict: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> Dict[str, Any]:
    STORE.ensure_loaded()
    rows = []
    reason_counts: Dict[str, int] = defaultdict(int)
    for cid, v in STORE.eval_verdicts.items():
        reason_counts[v["reason"]] += 1
        req = STORE.requests_by_case.get(cid, {})
        sub, plan = _submitted_or_plan(cid)
        alloc = _parse_json_field(sub, plan, "allocations_json")
        brief = STORE.briefs.get(req.get("campaign_id", ""), {})
        rows.append({
            "case_id": cid,
            "verdict": v["verdict"],
            "reason": v["reason"],
            "campaign_id": req.get("campaign_id"),
            "brand": brief.get("brand") or req.get("campaign_id"),
            "objective": req.get("objective"),
            "as_of": req.get("as_of"),
            "budget_usd": _safe_float(req.get("budget_usd")),
            "unallocated_budget_usd": _unallocated_value(sub, plan, req) if req else None,
            "allocation_count": len(alloc),
        })

    rows.sort(key=lambda x: (int(x["case_id"].split("_")[1]) if "_" in x["case_id"] and x["case_id"].split("_")[1].isdigit() else 0, x["case_id"]))
    if verdict:
        rows = [r for r in rows if r["verdict"] == verdict]
    if search:
        s = search.lower().strip()
        rows = [
            r for r in rows
            if s in r["case_id"].lower()
            or s in (r["brand"] or "").lower()
            or s in (r["reason"] or "").lower()
            or s in (r["campaign_id"] or "").lower()
        ]

    total = len(rows)
    total_pages = max(1, (total + page_size - 1) // page_size) if page_size else 1
    page = max(1, min(page, total_pages))
    start = (page - 1) * page_size
    end = start + page_size

    return {
        "summary": STORE.eval_summary,
        "usage_report": STORE.usage_report,
        "reason_breakdown": [{"reason": k, "count": v} for k, v in sorted(reason_counts.items(), key=lambda kv: -kv[1])],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "items": rows[start:end],
    }


def get_system_info() -> Dict[str, Any]:
    STORE.ensure_loaded()
    return {
        "product_name": "CAMPAIGNIQ",
        "subtitle": "Enterprise Marketing Control Room",
        "creator": {
            "name": "Badal Kumar Sahu",
            "linkedin": "https://www.linkedin.com/in/badalsahu200ns",
        },
        "read_only_mode": True,
        "output_protection": {
            "output_csv_present": os.path.exists(OUTPUT_CSV),
            "output_csv_rows": len(STORE.submitted),
            "output_csv_bytes": STORE.output_csv_bytes,
            "output_csv_sha256": STORE.output_csv_sha256,
            "code_zip_protected": True,
            "chat_transcript_zip_protected": True,
        },
        "dataset_counts": {
            "campaigns": len(STORE.briefs),
            "marketing_requests": len(STORE.requests),
            "ads": len(STORE.ads),
            "scopes": len(STORE.scopes),
            "deliveries": len(STORE.deliveries),
            "ab_comparisons": len(STORE.ab_tests_by_comp),
            "ad_limits": len(STORE.ad_limits),
        },
        "status_definitions": [
            {"status": "confirmed", "description": "Result settled and reported on or before the request's as_of cutoff."},
            {"status": "pending", "description": "Report numerator is null or expected reported_on date falls after the as_of cutoff."},
            {"status": "unavailable", "description": "No usable report or zero denominator exists for the delivery/metric at cutoff."},
            {"status": "partial_window", "description": "Reported value covers only a partial settlement window (settles_on > as_of)."},
            {"status": "projected", "description": "Forecast value derived from historical rate or reservation projection."},
        ],
    }
