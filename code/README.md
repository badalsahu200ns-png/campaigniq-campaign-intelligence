# CAMPAIGNIQ — Enterprise Marketing Control Room

**Product:** CAMPAIGNIQ Marketing Performance & Budget Allocation Platform  
**Creator:** Badal Kumar Sahu ([LinkedIn](https://www.linkedin.com/in/badalsahu200ns))

---

## Dashboard Preview

![CAMPAIGNIQ — Agency Portfolio Overview](docs/screenshots/overview.png)

**What this screenshot shows:**
- **Left Control Room Sidebar (9 sections):** `Overview`, `Client Portfolio`, `Campaign Decisions`, `Performance Analysis`, `Creative Studio`, `Experiments`, `Budget Allocation`, `Results`, and `Settings`, anchored with creator attribution (`Badal Kumar Sahu`) and a `Read-Only Ledger · output.csv Protected` indicator in the topbar.
- **Agency KPI Strip (6 cards):** Summarizes the live repository state across **30** client campaigns, **500** scored requests (**483** funded, **17** held), **584** proposed allocations committing **$61,736** (**88.0%** of **$70,136** requested), **$8,400** held in unallocated reserve, **11** incomplete records across 28 impacted cases, and **62** cases flagged for further testing.
- **Portfolio Budget Utilization & Objective Breakdown:** Displays the split between committed rollout spend (**$61,736 / 88.0%**) and conservative unallocated reserve (**$8,400 / 12.0%**), alongside reconciliation across `Maximize Net Value`, `Minimize Cost per Outcome`, and `Maximize Confirmed Outcomes` (**500/500** evaluator checks passing).
- **Sticky Right-Side Section Tabs (`Overview Views`):** Switches between `Budget & Objectives`, `Performance & Status`, `Top Client Allocations`, and `Recent Activity` without vertical scrolling.

---

## 1. Architecture

CAMPAIGNIQ separates its deterministic, read-only decision engine and evaluator from the read-only FastAPI service and React enterprise dashboard:

```text
d:\d\
├── dataset/                   # Intact kickoff inputs (CSVs, 8 SQLite DBs, 30 briefs, media/)
├── output.csv                 # 500 scored campaign plans (protected, never modified by dashboard)
└── code/
    ├── main.py                # Entry point to regenerate output.csv via engine.run_all()
    ├── data_access.py         # Parameterized read-only SQLite access layer
    ├── engine.py              # Deterministic campaign allocation engine (preserved)
    ├── evaluator.py           # Independent read-only evaluator (500/500 checks)
    ├── dashboard_service.py   # Read-only analytics, brief parser, and audit aggregator
    ├── api.py                 # FastAPI service exposing /api/* + static frontend serving
    ├── requirements.txt       # Python runtime and test dependencies
    ├── evaluation/
    │   ├── main.py            # Evaluator CLI entry point
    │   ├── evaluation.md      # 500 per-case evaluator verdicts
    │   └── usage_report.md    # Token and cost analysis (deterministic pipeline)
    ├── tests/
    │   ├── test_engine.py     # 11 engine, data-access, and 37/37 sample allocation tests
    │   ├── test_api.py        # 15 core FastAPI endpoint tests
    │   └── test_dashboard_api.py # 11 enriched endpoint, security, and consistency tests
    └── frontend/              # React 19 + TypeScript + Vite editorial web dashboard
```

---

## 2. Installation

### Python Backend
```powershell
cd d:\d\code
python -m pip install -r requirements.txt
```

### Frontend Dashboard
```powershell
cd d:\d\code\frontend
npm install
```

---

## 3. Startup Commands (PowerShell)

### Backend API Server
```powershell
cd d:\d\code
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```
If `d:\d\code\frontend\dist` has been built (`npm run build`), FastAPI serves both the API (`/api/*`) and the compiled web dashboard at `http://127.0.0.1:8000/`.

### Frontend Development Server (with Vite proxy to `:8000`)
```powershell
cd d:\d\code\frontend
npm run dev
```
Open `http://localhost:5173/`.

### Reproducing `output.csv` and Evaluator Reports
```powershell
cd d:\d
python code/main.py
python code/evaluation/main.py
```

---

## 4. API Endpoints (Read-Only `GET`)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Service health check |
| `GET /api/system/info` | Dataset counts, `output.csv` SHA-256 protection status, creator info, status glossary |
| `GET /api/dashboard/summary` | Agency portfolio KPIs, objective breakdown, CPO histogram, recent activity |
| `GET /api/campaigns` | Paginated, searchable, sortable client portfolio (30 campaigns) |
| `GET /api/campaigns/{campaign_id}` | Campaign brief, ads, media descriptors, associated requests, linked A/B tests |
| `GET /api/cases` | Paginated, filterable scored cases (500 requests) |
| `GET /api/cases/{case_id}` | Full Decision Explorer payload: request, brief, allocations, candidate evaluations (funded vs rejected), A/B tests, proposed tests, video insights, evidence refs, verdict |
| `GET /api/performance` | Delivery, funnel, outcome, and secondary metrics grouped strictly by measurement window |
| `GET /api/creatives` | Creative catalog (client + peer), delivery rollups, video segment timestamps |
| `GET /api/media/{media_path}` | Safe path-contained streaming for local image/video assets |
| `GET /api/comparisons` | Completed A/B comparisons (`ab_tests.sqlite`) and proposed future test plans |
| `GET /api/budget/allocations` | Read-only allocation ledger, cap/eligibility checks, breakdowns by ad/market/placement |
| `GET /api/budget/simulate` | Read-only in-memory what-if simulation (`is_simulation: true`, never writes to disk) |
| `GET /api/evidence/{case_id}` | Evidence refs, candidate evaluations, and verdict for a case |
| `GET /api/evaluation` | Evaluator summary, usage report, reason breakdown, and paginated verdicts |
| `GET /api/evaluation/{case_id}` | 10-point per-case audit breakdown |

---

## 5. Dataset Requirements

The backend expects `dataset/` at the repository root (or configured via `CAMPAIGNIQ_DATASET_DIR`) containing:
- `marketing_requests.csv`, `sample_marketing_requests.csv`, `sample_output.csv`
- `campaign_briefs/*.md` (30 client campaign briefs)
- `media/` (brand asset folders)
- `ads.sqlite`, `case_scopes.sqlite`, `delivery_report.sqlite`, `outcome_reports.sqlite`, `secondary_reports.sqlite`, `ad_limits.sqlite`, `ab_tests.sqlite`, `video_segment_metrics.sqlite`

---

## 6. Dashboard Features

1. **Overview**: Agency KPIs, portfolio budget utilization bar, CPO distribution, top client allocations, objective breakdown, and clickable recent decision activity.
2. **Client Portfolio**: Searchable/sortable table of 30 client campaigns with a slide-over Campaign Workspace drawer.
3. **Campaign Decisions**: Master-detail explorer across all 500 `case_id`s showing funded vs. rejected candidates, primary KPI math, secondary constraint verification, evidence citations, and rationale.
4. **Performance Analysis**: Delivery, funnel conversion, qualifying outcomes, CPO, and separated secondary measurement windows (`window_days` never mixed).
5. **Creative Studio**: Image/video previews from local assets, side-by-side comparison (up to 3 variants), and timestamped video segment retention/CTA metrics.
6. **Experiments**: Separated tabs for 98 completed A/B comparisons vs. proposed future test plans with budget/deadline feasibility.
7. **Budget Allocation**: Read-only allocation ledger with cap/eligibility checks plus a clearly labeled in-memory What-If Simulator.
8. **Evidence & Evaluation**: Audit centre displaying `evaluation.md` verdicts, `usage_report.md` stats, and a 10-point per-case audit inspector.
9. **Settings**: About CAMPAIGNIQ, creator credit & LinkedIn, `output.csv` SHA-256 verification, dataset inventory, and status definitions.

---

## 7. Testing Commands

```powershell
# Python backend, API, and engine regression tests (37 tests)
cd d:\d
python -m pytest -q code/tests

# Independent evaluator (500/500 cases)
python code/evaluator.py

# Frontend unit/UI tests and production build
cd d:\d\code\frontend
npm test
npm run build
```

---

## 8. Packaging `code.zip` (Excluding Caches, `node_modules`, and `dataset/`)

Stage clean contents into a temporary staging folder and compress into `code.zip` without `node_modules/`, `dist/`, `__pycache__/`, `.pytest_cache/`, or `dataset/`:
```powershell
$stage = "d:\d\submission-stage"
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Path $stage | Out-Null
robocopy "d:\d\code" $stage /E /XD node_modules dist __pycache__ .pytest_cache /XF *.pyc api_pytest_out.txt pytest_out.txt
Compress-Archive -Path "$stage\*" -DestinationPath "d:\d\code.zip" -Force
Remove-Item -Recurse -Force $stage
```

---

## 9. Engine Reasoning, Evaluator Logic & Known Limitations

- **How comparisons & allocations work:** `engine.py` evaluates eligible scopes (`eligible = 1`), deliveries on/before `as_of`, confirmed qualifying outcomes reported on/before `as_of`, and confirmed secondary metrics meeting the limit, then allocates greedily by objective (`cost_per_outcome`, `net_value`, `max_confirmed_outcomes`) within scope and ad spend caps.
- **How the evaluator works:** `evaluator.py` independently re-queries the raw SQLite evidence stores and checks CSV schema, JSON validity, allocation reconciliation, and budget bounds for all 500 cases.
- **Nondeterminism:** None — the pipeline is 100% deterministic with 0 LLM calls.
- **Known Limitations:**
  1. In the preserved engine, `creative_recommendations_json` and `comparisons_json` in `output.csv` are emitted as `[]` by `engine.py`; the dashboard surfaces the underlying `ab_tests.sqlite`, `video_segment_metrics.sqlite`, and derived follow-up test proposals directly alongside the submitted columns while keeping `output.csv` unchanged.
  2. For some `net_value` requests (such as `case_36`) where `outcome_value_usd` is blank in `marketing_requests.csv` and per-ad unit values appear only in free-text `question` prose, the preserved rule-based engine treats `outcome_value_usd` as missing (`[]` allocated). This is left intact to preserve the 500/500 baseline and `output.csv` hash.
  3. Frontend Vitest tests mock `fetch` responses rather than hitting a live uvicorn process; live endpoint payloads are covered by `tests/test_api.py` and `tests/test_dashboard_api.py`.
