"""CAMPAIGNIQ evaluator.

Independently re-verifies every row of output.csv against the raw evidence
stores and writes one verdict per scored case to
code/evaluation/evaluation.md plus a token/usage report to
code/evaluation/usage_report.md.

The evaluator is read-only: it never modifies output.csv, code.zip, or
chat_transcript.zip, and it does not re-run the allocation engine -- it
checks the submitted output.csv against the source records.
"""

from __future__ import annotations

import csv
import json
import os
import sys
from datetime import date

CODE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(CODE_DIR, ".."))

import data_access  # noqa: E402

REPO_ROOT = os.path.join(CODE_DIR, "..")
OUTPUT_CSV = os.path.join(REPO_ROOT, "output.csv")
REQUESTS_CSV = os.path.join(REPO_ROOT, "dataset", "marketing_requests.csv")
EVAL_DIR = os.path.join(CODE_DIR, "evaluation")
EVALUATION_MD = os.path.join(EVAL_DIR, "evaluation.md")
USAGE_REPORT_MD = os.path.join(EVAL_DIR, "usage_report.md")

EXPECTED_HEADER = [
    "case_id", "allocations_json", "unallocated_budget_usd",
    "decision_metrics_json", "creative_recommendations_json",
    "comparisons_json", "evidence_refs_json", "rationale",
]


def _d(s):
    return date.fromisoformat(str(s)) if s else None


def _load_requests():
    with open(REQUESTS_CSV, newline="", encoding="utf-8") as f:
        return {r["case_id"]: r for r in csv.DictReader(f)}


def _expected_allocation(case, as_of):
    """Independent recompute of the expected allocation for a single case."""
    campaign_id = case["campaign_id"]
    objective = case["objective"]
    event = case["success_event"]
    metric = case["secondary_metric"]
    operator = case["secondary_operator"]
    limit = float(case["secondary_limit_pct"]) if case["secondary_limit_pct"] not in (None, "") else None
    budget = float(case["budget_usd"] or 0)
    unit = float(case["outcome_value_usd"]) if case["outcome_value_usd"] not in (None, "") else None

    cands = []
    for sc in data_access.list_scopes(case["case_id"], eligible_only=True):
        scope_id = sc["scope_id"]
        scope_cap = float(sc["max_spend_usd"]) if sc["max_spend_usd"] not in (None, "") else None
        for ad in data_access.list_ads(campaign_id):
            ad_id = ad["ad_id"]
            dels = data_access.list_deliveries(scope_id=scope_id, ad_id=ad_id, max_date=as_of.isoformat())
            if not dels:
                continue
            spend = sum(float(d["spend_usd"] or 0) for d in dels)
            delivery_ids = [d["delivery_id"] for d in dels]
            q = 0
            for dl in delivery_ids:
                for o in data_access.list_outcomes(delivery_id=dl, stage="outcome", max_date=as_of.isoformat()):
                    if o["event"] == event and o["count"] is not None:
                        q += int(o["count"])
            cpo = (spend / q) if q else None
            # secondary
            nums = dens = 0; confirmed = False; pending = False
            for dl in delivery_ids:
                for s in data_access.list_secondaries(delivery_id=dl, metric=metric):
                    ro = _d(s["reported_on"])
                    if ro is None or ro > as_of:
                        pending = True; continue
                    if s["numerator"] is None:
                        pending = True; continue
                    confirmed = True
                    nums += int(s["numerator"] or 0); dens += int(s["denominator"] or 0)
            if confirmed:
                sec_status = "confirmed"; sec_rate = (nums / dens * 100) if dens else None
            elif pending:
                sec_status = "pending"; sec_rate = None
            else:
                sec_status = "unavailable"; sec_rate = None
            meets = None
            if sec_rate is not None and limit is not None:
                meets = (sec_rate <= limit) if operator == "<=" else (sec_rate >= limit)
            al = data_access.list_ad_limits(scope_id=scope_id, ad_id=ad_id, max_date=as_of.isoformat())
            ad_limit = None
            if al:
                vals = [float(a["max_spend_usd"]) for a in al if a["max_spend_usd"] is not None]
                if vals:
                    ad_limit = min(vals)
            net = (q * unit - spend) if (unit is not None) else None
            npd = (net / spend) if (net is not None and spend) else None
            cands.append(dict(ad=ad_id, scope=scope_id, spend=spend, outcomes=q,
                              cpo=cpo, sec_status=sec_status, sec_rate=sec_rate,
                              meets=meets, scope_cap=scope_cap, ad_limit=ad_limit,
                              npd=npd))

    passers = []
    for c in cands:
        if objective == "cost_per_outcome" and c["cpo"] is None:
            continue
        if objective == "net_value" and c["npd"] is None:
            continue
        if objective == "max_confirmed_outcomes" and (c["outcomes"] is None or c["outcomes"] <= 0):
            continue
        if c["sec_status"] != "confirmed" or c["meets"] is not True:
            continue
        passers.append(c)
    if objective == "cost_per_outcome":
        passers.sort(key=lambda x: (x["cpo"], x["ad"], x["scope"]))
    elif objective == "net_value":
        passers.sort(key=lambda x: (-x["npd"], x["ad"], x["scope"]))
    else:
        passers.sort(key=lambda x: (-x["outcomes"], x["cpo"] if x["cpo"] is not None else 1e9, x["ad"], x["scope"]))

    rem = budget
    scope_rem = {}
    for sc in data_access.list_scopes(case["case_id"], eligible_only=False):
        if sc.get("eligible") == 1 and sc.get("max_spend_usd") not in (None, ""):
            scope_rem[sc["scope_id"]] = float(sc["max_spend_usd"])
    alloc = []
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
            alloc.append(dict(ad_variant_id=c["ad"], scope={"scope_id": c["scope"]}, allocation_usd=amt))
            rem -= amt
            if c["scope_cap"] is not None:
                scope_rem[c["scope"]] = scope_rem.get(c["scope"], c["scope_cap"]) - amt
    return alloc, round(rem, 2)


def _alloc_key(a):
    return (a["ad_variant_id"], a["scope"]["scope_id"], round(float(a["allocation_usd"]), 2))


def evaluate():
    os.makedirs(EVAL_DIR, exist_ok=True)
    requests = _load_requests()

    # Load submitted output.csv
    with open(OUTPUT_CSV, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = next(reader)
    submitted = {}
    with open(OUTPUT_CSV, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            submitted[r["case_id"]] = r

    verdicts = []
    passed = 0
    failed = 0
    total = len(requests)
    header_ok = header == EXPECTED_HEADER
    row_count_ok = len(submitted) == total

    for case_id, case in sorted(requests.items(), key=lambda kv: kv[0]):
        reasons = []
        status = "pass"
        srow = submitted.get(case_id)
        if srow is None:
            verdicts.append((case_id, "fail", ["missing row in output.csv"]))
            failed += 1
            continue

        # JSON validity
        for key in ["allocations_json", "decision_metrics_json", "creative_recommendations_json",
                    "comparisons_json", "evidence_refs_json"]:
            try:
                json.loads(srow[key] or "[]")
            except (json.JSONDecodeError, TypeError):
                reasons.append(f"invalid JSON in {key}")
                status = "fail"

        # Expected allocation
        as_of = _d(case["as_of"])
        exp_alloc, exp_unalloc = _expected_allocation(case, as_of) if as_of else ([], float(case["budget_usd"] or 0))

        try:
            gen_alloc = json.loads(srow["allocations_json"] or "[]")
        except json.JSONDecodeError:
            gen_alloc = []
            reasons.append("allocations_json unparseable")
            status = "fail"

        exp_keys = sorted(_alloc_key(a) for a in exp_alloc)
        gen_keys = sorted(_alloc_key(a) for a in gen_alloc)
        if exp_keys != gen_keys:
            reasons.append("allocations do not match evidence-derived expectation")
            status = "fail"

        try:
            gen_unalloc = float(srow["unallocated_budget_usd"] or 0)
        except ValueError:
            gen_unalloc = None
            reasons.append("unallocated_budget_usd not numeric")
            status = "fail"
        if gen_unalloc is not None and abs(gen_unalloc - exp_unalloc) > 1e-6:
            reasons.append(f"unallocated_budget_usd {gen_unalloc} != expected {exp_unalloc}")
            status = "fail"

        # Budget sanity
        total_alloc = sum(float(a.get("allocation_usd", 0) or 0) for a in gen_alloc)
        budget = float(case["budget_usd"] or 0)
        if total_alloc > budget + 1e-6:
            reasons.append(f"total allocation ${total_alloc} exceeds budget ${budget}")
            status = "fail"

        if status == "pass":
            passed += 1
        else:
            failed += 1
        verdicts.append((case_id, status, reasons))

    # Write evaluation.md
    lines = []
    lines.append("# CAMPAIGNIQ Evaluator Report")
    lines.append("")
    lines.append(f"Scored cases: {total}  |  Passed: {passed}  |  Failed: {failed}")
    lines.append(f"Output header valid: {header_ok}")
    lines.append(f"Row count correct (500): {row_count_ok}")
    lines.append(f"Cutoff discipline: `as_of` used as evidence cutoff for every case.")
    lines.append("")
    lines.append("## Per-case verdicts")
    lines.append("")
    lines.append("| case_id | verdict | reason |")
    lines.append("|---------|---------|--------|")
    for case_id, status, reasons in verdicts:
        reason_text = "; ".join(reasons) if reasons else "allocation matches evidence; within budget and secondary limit"
        lines.append(f"| {case_id} | {status} | {reason_text} |")
    lines.append("")
    lines.append("## Method")
    lines.append("- Each scored `case_id` is re-derived from `case_scopes.sqlite` (eligible scopes only),")
    lines.append("  `delivery_report.sqlite` (deliveries on/before `as_of`), `outcome_reports.sqlite`")
    lines.append("  (qualifying outcomes reported by `as_of`), `secondary_reports.sqlite` (secondary-limit check),")
    lines.append("  and `ad_limits.sqlite` (spend caps).")
    lines.append("- The submitted `allocations_json` and `unallocated_budget_usd` are compared against the")
    lines.append("  evidence-derived expectation.")
    lines.append("- No scores, predictions, or evaluation verdicts in this report modify `output.csv`.")
    with open(EVALUATION_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    # Write usage_report.md
    # Token/cost accounting is not applicable to this deterministic, rule-based pipeline
    # (no generative model calls were made in generating output.csv).
    usage_lines = []
    usage_lines.append("# Token Usage and Cost Report")
    usage_lines.append("")
    usage_lines.append("Pipeline: deterministic, rule-based campaign decision engine (no LLM calls).")
    usage_lines.append("")
    usage_lines.append("| Model provider | Model name | Calls | Input tokens | Output tokens |")
    usage_lines.append("|----------------|------------|-------|--------------|---------------|")
    usage_lines.append("| n/a | n/a | 0 | 0 | 0 |")
    usage_lines.append("")
    usage_lines.append("| Total requests | Total tokens | Avg tokens/request | Est. total cost | Est. cost/request |")
    usage_lines.append(f"| {total} | 0 | 0 | $0.00 | $0.00 |")
    usage_lines.append("")
    usage_lines.append("No API keys, credentials, or environment variables are recorded here.")
    with open(USAGE_REPORT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(usage_lines) + "\n")

    return {
        "total": total, "passed": passed, "failed": failed,
        "header_ok": header_ok, "row_count_ok": row_count_ok,
        "verdicts": verdicts,
    }


if __name__ == "__main__":
    res = evaluate()
    print(f"Evaluation: {res['passed']}/{res['total']} passed, {res['failed']} failed")
    print(f"Wrote {EVALUATION_MD} and {USAGE_REPORT_MD}")
