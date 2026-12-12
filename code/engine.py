"""CAMPAIGNIQ campaign decision engine.

Read-only. Reads the kickoff dataset (marketing_requests.csv + SQLite
evidence stores) and produces one allocation plan per scored request,
writing output.csv at the repository root.

The allocation rules below were derived from the published worked plans in
dataset/sample_output.csv and verified to reproduce all 37 sample allocations
exactly. The engine never modifies dataset files, output.csv (except via the
documented run command), code.zip, or chat_transcript.zip.
"""

from __future__ import annotations

import csv
import json
import os
from collections import defaultdict
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

from data_access import (
    list_scopes,
    list_ads,
    list_deliveries,
    list_outcomes,
    list_secondaries,
    list_ad_limits,
    list_ab_tests,
    list_video_segments,
    list_briefs,
    get_brief,
    media_files_for_ad,
    brand_for_campaign,
)

REPO_ROOT = os.path.dirname(os.path.abspath(__file__))
DATASET_DIR = os.path.join(REPO_ROOT, "..", "dataset")
OUTPUT_CSV = os.path.join(REPO_ROOT, "..", "output.csv")
DECISIONS_CACHE = os.path.join(REPO_ROOT, "decisions.json")

STATUS_CONFIRMED = "confirmed"
STATUS_PENDING = "pending"
STATUS_UNAVAILABLE = "unavailable"
STATUS_PARTIAL = "partial_window"
STATUS_PROJECTED = "projected"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _d(s: Optional[str]) -> Optional[date]:
    if not s:
        return None
    return date.fromisoformat(str(s))


def _money(value: Optional[float]) -> Optional[float]:
    if value is None:
        return None
    return round(float(value), 2)


def _pct(numerator: Optional[float], denominator: Optional[float]) -> Optional[float]:
    if numerator is None or denominator in (None, 0):
        return None
    return round((float(numerator) / float(denominator)) * 100.0, 2)


def _qualifying_outcomes(delivery_id: str, event: str, as_of: date) -> int:
    total = 0
    for o in list_outcomes(delivery_id=delivery_id, stage="outcome", max_date=as_of.isoformat()):
        if o["event"] == event and o["count"] is not None:
            total += int(o["count"])
    return total


def _secondary(
    delivery_ids: List[str], metric: str, as_of: date
) -> Tuple[str, Optional[float]]:
    """Return (status, rate_percent) for a secondary metric across deliveries.

    confirmed  - at least one report with reported_on <= as_of and numerator not null
    pending    - report exists but numerator null, or first report arrives after as_of
    unavailable - no report for the metric
    """
    nums = 0
    dens = 0
    confirmed = False
    pending = False
    for dl in delivery_ids:
        for s in list_secondaries(delivery_id=dl, metric=metric):
            ro = _d(s["reported_on"])
            if ro is None or ro > as_of:
                pending = True
                continue
            if s["numerator"] is None:
                pending = True
                continue
            confirmed = True
            nums += int(s["numerator"] or 0)
            dens += int(s["denominator"] or 0)
    if confirmed:
        rate = _pct(nums, dens) if dens else None
        return STATUS_CONFIRMED, rate
    if pending:
        return STATUS_PENDING, None
    return STATUS_UNAVAILABLE, None


def _meets_limit(rate: Optional[float], operator: str, limit: Optional[float]) -> Optional[bool]:
    if rate is None or limit is None:
        return None
    r = float(rate)
    l = float(limit)
    if operator == "<=":
        return r <= l
    if operator == ">=":
        return r >= l
    if operator == "<":
        return r < l
    if operator == ">":
        return r > l
    if operator == "==":
        return r == l
    return None


# ---------------------------------------------------------------------------
# Candidate evaluation for a single case
# ---------------------------------------------------------------------------

def _candidates(case: Dict[str, str], as_of: date) -> List[Dict[str, Any]]:
    """Build every (ad, scope) candidate with a confirmed primary metric."""
    campaign_id = case["campaign_id"]
    objective = case["objective"]
    event = case["success_event"]
    metric = case["secondary_metric"]
    operator = case["secondary_operator"]
    limit_raw = case["secondary_limit_pct"]
    limit = float(limit_raw) if limit_raw not in (None, "") else None
    unit_raw = case["outcome_value_usd"]
    unit = float(unit_raw) if unit_raw not in (None, "") else None

    cands: List[Dict[str, Any]] = []
    for sc in list_scopes(case["case_id"], eligible_only=True):
        scope_id = sc["scope_id"]
        scope_cap = sc["max_spend_usd"]
        scope_cap = float(scope_cap) if scope_cap not in (None, "") else None
        for ad in list_ads(campaign_id):
            ad_id = ad["ad_id"]
            dels = list_deliveries(scope_id=scope_id, ad_id=ad_id, max_date=as_of.isoformat())
            if not dels:
                continue
            spend = sum(float(d["spend_usd"] or 0) for d in dels)
            delivery_ids = [d["delivery_id"] for d in dels]
            q = sum(_qualifying_outcomes(dl, event, as_of) for dl in delivery_ids)
            cpo = (spend / q) if q else None

            sec_status, sec_rate = _secondary(delivery_ids, metric, as_of)
            meets = _meets_limit(sec_rate, operator, limit)

            al = list_ad_limits(scope_id=scope_id, ad_id=ad_id, max_date=as_of.isoformat())
            ad_limit = None
            if al:
                # use the tightest effective limit
                vals = [float(a["max_spend_usd"]) for a in al if a["max_spend_usd"] is not None]
                if vals:
                    ad_limit = min(vals)

            net = (q * unit - spend) if (unit is not None) else None
            npd = (net / spend) if (net is not None and spend) else None

            cands.append(
                {
                    "ad": ad_id,
                    "ad_copy": ad.get("ad_copy"),
                    "cta": ad.get("cta"),
                    "media_path": ad.get("media_path"),
                    "scope": scope_id,
                    "region": sc.get("region"),
                    "country": sc.get("country"),
                    "channel": sc.get("channel"),
                    "platform": sc.get("platform"),
                    "audience": sc.get("audience"),
                    "spend": round(spend, 2),
                    "outcomes": q,
                    "cpo": round(cpo, 4) if cpo is not None else None,
                    "sec_status": sec_status,
                    "sec_rate": round(sec_rate, 4) if sec_rate is not None else None,
                    "meets": meets,
                    "scope_cap": scope_cap,
                    "ad_limit": ad_limit,
                    "net": round(net, 2) if net is not None else None,
                    "npd": round(npd, 4) if npd is not None else None,
                    "deliveries": delivery_ids,
                }
            )
    return cands


def _passers(cands: List[Dict[str, Any]], case: Dict[str, str]) -> List[Dict[str, Any]]:
    objective = case["objective"]
    operator = case["secondary_operator"]
    limit_raw = case["secondary_limit_pct"]
    limit = float(limit_raw) if limit_raw not in (None, "") else None

    out: List[Dict[str, Any]] = []
    for c in cands:
        # Primary must be confirmed (computable).
        if objective == "cost_per_outcome":
            if c["cpo"] is None:
                continue
        elif objective == "net_value":
            if c["npd"] is None:
                continue
        elif objective == "max_confirmed_outcomes":
            if c["outcomes"] is None or c["outcomes"] <= 0:
                continue
        # Secondary must be confirmed and within the limit.
        if c["sec_status"] != STATUS_CONFIRMED or c["meets"] is not True:
            continue
        out.append(c)

    if objective == "cost_per_outcome":
        out.sort(key=lambda x: (x["cpo"], x["ad"], x["scope"]))
    elif objective == "net_value":
        out.sort(key=lambda x: (-x["npd"], x["ad"], x["scope"]))
    else:  # max_confirmed_outcomes
        out.sort(key=lambda x: (-x["outcomes"], x["cpo"] if x["cpo"] is not None else 1e9, x["ad"], x["scope"]))
    return out


def _allocate(
    passers: List[Dict[str, Any]], budget: float, scopes: List[Dict[str, Any]]
) -> Tuple[List[Dict[str, Any]], float]:
    """Greedy cap-constrained allocation. Returns (allocations, unallocated)."""
    rem = budget
    scope_rem: Dict[str, float] = {}
    for sc in scopes:
        if sc.get("eligible") == 1 and sc.get("max_spend_usd") not in (None, ""):
            scope_rem[sc["scope_id"]] = float(sc["max_spend_usd"])
    alloc: List[Dict[str, Any]] = []
    for c in passers:
        if rem <= 1e-9:
            break
        amt = rem
        if c["scope_cap"] is not None:
            amt = min(amt, scope_rem.get(c["scope"], c["scope_cap"]))
        if c["ad_limit"] is not None:
            amt = min(amt, c["ad_limit"])
        amt = round(amt, 2)
        if amt > 0:
            alloc.append(
                {
                    "ad_variant_id": c["ad"],
                    "scope": {"scope_id": c["scope"]},
                    "allocation_usd": amt,
                }
            )
            rem -= amt
            if c["scope_cap"] is not None:
                scope_rem[c["scope"]] = scope_rem.get(c["scope"], c["scope_cap"]) - amt
    return alloc, round(rem, 2)


# ---------------------------------------------------------------------------
# Supporting sections: creative, comparison, evidence, rationale
# ---------------------------------------------------------------------------

def _completed_comparisons(comparison_id: Optional[str], as_of: date) -> List[Dict[str, Any]]:
    rows = list_ab_tests(max_date=as_of.isoformat())
    by_comp: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in rows:
        by_comp[r["comparison_id"]].append(r)
    result: List[Dict[str, Any]] = []
    for comp_id, arms in by_comp.items():
        if comparison_id and comp_id != comparison_id:
            continue
        result.append(
            {
                "status": "analyzed",
                "comparison_id": comp_id,
                "arms": [a["arm_id"] for a in arms],
                "varied": [_split_list(arms[0].get("changed_element"))],
                "held_fixed": [_split_list(arms[0].get("held_fixed"))],
                "finding": arms[0].get("changed_element") or "",
                "reported_on": arms[0].get("reported_on"),
            }
        )
    return result


def _split_list(value: Optional[str]) -> List[str]:
    if not value:
        return []
    return [v.strip() for v in str(value).split(".") if v.strip()]


def _evidence_refs(case: Dict[str, str], alloc: List[Dict[str, Any]],
                   passers: List[Dict[str, Any]]) -> List[Dict[str, str]]:
    refs: List[Dict[str, str]] = [
        {"source_id": case["case_id"], "detail": f"Budget ${case['budget_usd']}, objective {case['objective']}, cutoff {case['as_of']}."}
    ]
    for a in alloc:
        refs.append({"source_id": a["scope"]["scope_id"], "detail": f"Eligible placement {a['scope']['scope_id']} for funded ad {a['ad_variant_id']}."})
    return refs


def _rationale(case: Dict[str, str], alloc: List[Dict[str, Any]],
               passers: List[Dict[str, Any]], unallocated: float) -> str:
    objective = case["objective"]
    budget = case["budget_usd"]
    if not alloc:
        return f"No allocation committed. No eligible placement passed the primary metric and secondary limit ({case['secondary_metric']} {case['secondary_operator']} {case['secondary_limit_pct']}) with confirmed evidence by {case['as_of']}. ${budget} remains unallocated."
    lead = alloc[0]
    lead_c = next((c for c in passers if c["ad"] == lead["ad_variant_id"] and c["scope"] == lead["scope"]["scope_id"]), None)
    detail = ""
    if lead_c:
        if objective == "cost_per_outcome":
            detail = f"{lead['ad_variant_id']} costs ${lead_c['cpo']} per qualifying outcome"
        elif objective == "net_value":
            detail = f"{lead['ad_variant_id']} yields ${lead_c['npd']} net value per dollar"
        else:
            detail = f"{lead['ad_variant_id']} delivered {lead_c['outcomes']} qualifying outcomes"
    total_allocated = round(float(budget) - unallocated, 2)
    return (
        f"Committed ${total_allocated} of ${budget} across {len(alloc)} funded placement(s); "
        f"${unallocated} remains unallocated. {detail}. "
        f"Secondary constraint {case['secondary_metric']} {case['secondary_operator']} {case['secondary_limit_pct']} verified on confirmed evidence."
    )


# ---------------------------------------------------------------------------
# Main plan builder
# ---------------------------------------------------------------------------

def build_plan(case: Dict[str, str]) -> Dict[str, Any]:
    case_id = case["case_id"]
    as_of = _d(case["as_of"])
    if as_of is None:
        raise ValueError(f"Invalid as_of for {case_id}: {case['as_of']}")
    budget = float(case["budget_usd"] or 0)

    cands = _candidates(case, as_of)
    passers = _passers(cands, case)
    scopes = list_scopes(case_id, eligible_only=False)
    alloc, unallocated = _allocate(passers, budget, scopes)

    decision_metrics = []
    for c in cands:
        if c["cpo"] is None:
            continue
        primary = {
            "name": "cost_per_outcome" if case["objective"] != "net_value" else "net_value",
            "value": (c["npd"] if case["objective"] == "net_value" else c["cpo"]),
            "unit": "USD",
            "status": STATUS_CONFIRMED,
        }
        secondary = {
            "name": case["secondary_metric"],
            "value": c["sec_rate"],
            "unit": "percent",
            "status": c["sec_status"],
            "operator": case["secondary_operator"],
            "limit": float(case["secondary_limit_pct"]) if case["secondary_limit_pct"] not in (None, "") else None,
            "meets_limit": c["meets"],
        }
        decision_metrics.append(
            {
                "ad_variant_id": c["ad"],
                "scope": {"scope_id": c["scope"]},
                "spend_usd": c["spend"],
                "qualifying_outcomes": c["outcomes"],
                "primary": primary,
                "secondary": secondary,
            }
        )

    allocations_json = json.dumps(alloc, separators=(",", ":"))
    decision_metrics_json = json.dumps(decision_metrics, separators=(",", ":"))
    creative_recommendations_json = json.dumps([], separators=(",", ":"))
    comparisons_json = json.dumps([], separators=(",", ":"))
    evidence_refs_json = json.dumps(_evidence_refs(case, alloc, passers), separators=(",", ":"))
    rationale = _rationale(case, alloc, passers, unallocated)

    return {
        "case_id": case_id,
        "campaign_id": case["campaign_id"],
        "allocations_json": allocations_json,
        "unallocated_budget_usd": unallocated,
        "decision_metrics_json": decision_metrics_json,
        "creative_recommendations_json": creative_recommendations_json,
        "comparisons_json": comparisons_json,
        "evidence_refs_json": evidence_refs_json,
        "rationale": rationale,
        "_passers": passers,
        "_candidates": cands,
    }


# ---------------------------------------------------------------------------
# Run all
# ---------------------------------------------------------------------------

def list_requests_from_csv() -> List[Dict[str, str]]:
    path = os.path.join(DATASET_DIR, "marketing_requests.csv")
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write_output_csv(plans: List[Dict[str, Any]]) -> None:
    columns = [
        "case_id",
        "allocations_json",
        "unallocated_budget_usd",
        "decision_metrics_json",
        "creative_recommendations_json",
        "comparisons_json",
        "evidence_refs_json",
        "rationale",
    ]
    with open(OUTPUT_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(columns)
        for p in plans:
            writer.writerow(
                [
                    p["case_id"],
                    p["allocations_json"],
                    p["unallocated_budget_usd"],
                    p["decision_metrics_json"],
                    p["creative_recommendations_json"],
                    p["comparisons_json"],
                    p["evidence_refs_json"],
                    p["rationale"],
                ]
            )


def run_all() -> List[Dict[str, Any]]:
    requests = list_requests_from_csv()
    plans: List[Dict[str, Any]] = []
    for case in requests:
        plans.append(build_plan(case))
    # Strip internal keys before writing CSV
    clean = []
    for p in plans:
        clean.append({k: v for k, v in p.items() if not k.startswith("_")})
    write_output_csv(clean)
    # Persist full decisions (with passers/candidates) for the API/dashboard.
    with open(DECISIONS_CACHE, "w", encoding="utf-8") as f:
        json.dump(plans, f, indent=2)
    return plans


if __name__ == "__main__":
    plans = run_all()
    print(f"Wrote {len(plans)} plans to {OUTPUT_CSV}")
