# CAMPAIGNIQ — Enterprise Marketing Control Room

Marketing performance and budget allocation platform for **HackerRank Orchestrate · December 2026**.  
**Creator:** Badal Kumar Sahu ([LinkedIn](https://www.linkedin.com/in/badalsahu200ns))

---

## Dashboard Preview

![CAMPAIGNIQ — Agency Portfolio Overview](code/docs/screenshots/overview.png)

**What the screenshot shows:**
- **Control Room Sidebar (9 sections):** `Overview`, `Client Portfolio`, `Campaign Decisions`, `Performance Analysis`, `Creative Studio`, `Experiments`, `Budget Allocation`, `Results`, and `Settings`, paired with a `Read-Only Ledger · output.csv Protected` topbar indicator.
- **Agency KPI Strip (6 cards):** Live metrics across **30** client campaigns, **500** scored requests (**483** funded, **17** held), **584** proposed allocations committing **$61,736** (**88.0%** of **$70,136** requested), **$8,400** in unallocated reserve, **11** incomplete records, and **62** cases requiring further testing.
- **Portfolio Budget Utilization & Objective Breakdown:** Visualizes the **88.0%** allocated vs. **12.0%** reserve split and reconciles funded cases and spend across `Maximize Net Value`, `Minimize Cost per Outcome`, and `Maximize Confirmed Outcomes` (**500/500** evaluator checks passing).
- **Sticky Right-Side Section Tabs (`Overview Views`):** Switches cleanly between `Budget & Objectives`, `Performance & Status`, `Top Client Allocations`, and `Recent Activity` inside a single viewport.

---

## Platform Sections

1. **Overview:** Agency KPIs, budget utilization, CPO distribution, top client allocations, and recent decisions.
2. **Client Portfolio:** All 30 client campaigns with search, filtering, sorting, and a detailed workspace drawer.
3. **Campaign Decisions:** Per-`case_id` decision explorer showing cutoff rules (`as_of`), primary KPI math, secondary constraint checks, candidate rejections, and source citations.
4. **Performance Analysis:** Funnel conversion & settlement mix charts, market/placement/creative breakdowns, and strictly separated `2–8` day measurement windows.
5. **Creative Studio:** Local image/video asset previews, up to 3-variant side-by-side comparison, and video segment telemetry.
6. **Experiments:** Separated views for 98 completed A/B comparisons and proposed future test plans with budget and deadline feasibility.
7. **Budget Allocation:** Read-only allocation verification ledger (`output.csv` protected), spend breakdowns, and an in-memory What-If Simulator.
8. **Results:** Independent audit centre displaying 500/500 evaluator verdicts, usage stats, and a per-case audit inspector.
9. **Settings:** Read-only protection status (`output.csv` SHA-256), dataset inventory, status glossary, and creator credit.

---

## Repository Layout

```text
├── dataset/        # 500 scored requests, 37 sample plans, 30 briefs, media/, 8 SQLite DBs
├── code/           # Decision engine, evaluator, FastAPI service, tests, and React dashboard
│   └── README.md   # Full architecture, API endpoints, testing, and packaging guide
└── output.csv      # Generated locally by code/main.py (500 scored campaign plans)
```

---

## Quick Start (PowerShell)

```powershell
# 1. Install backend dependencies & build frontend
cd code
python -m pip install -r requirements.txt
cd frontend
npm install
npm run build

# 2. Generate output.csv and evaluation reports (from repo root)
cd ..\..
python code/main.py
python code/evaluator.py

# 3. Run the CAMPAIGNIQ web dashboard (http://127.0.0.1:8000/)
cd code
python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

## Verification

```powershell
# Python engine, API, and security tests (37 tests)
python -m pytest -q code/tests

# Frontend unit tests
cd code\frontend
npm test -- --run
```

For full API endpoint documentation and submission packaging instructions, see [`code/README.md`](code/README.md).
