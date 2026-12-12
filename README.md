# CAMPAIGNIQ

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

## Quick Start (Windows PowerShell)

### 1. Install Backend Dependencies

From the repository root:

```powershell
python -m pip install -r code/requirements.txt
```

### 2. Install and Build the Frontend

```powershell
cd code/frontend

npm.cmd install
npm.cmd run build

cd ../..
```

The production frontend build is generated in:

```text
code/frontend/dist/
```

### 3. Generate Campaign Data and Evaluation Reports

Run these commands from the repository root:

```powershell
python code/main.py
python code/evaluator.py
```

These scripts generate the campaign output and evaluation reports.

### 4. Start the CAMPAIGNIQ API and Dashboard

```powershell
cd code

python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Open the local dashboard:

**http://127.0.0.1:8000/**

API health check:

**http://127.0.0.1:8000/api/health**

To stop the local server, press `Ctrl + C`.

---

## Production Deployment

CAMPAIGNIQ uses a separately deployed frontend and backend.

| Component | Platform | URL |
|---|---|---|
| Frontend Dashboard | Vercel | https://campaigniq-campaign-intelligence-8n.vercel.app/ |
| Backend API | Render | https://campaigniq-api.onrender.com |
| API Health Check | Render | https://campaigniq-api.onrender.com/api/health |
| Source Code | GitHub | https://github.com/badalsahu200ns-png/campaigniq-campaign-intelligence |

### Frontend Environment Configuration

Configure the following environment variable in Vercel:

```text
VITE_API_BASE_URL=https://campaigniq-api.onrender.com
```

Enable it for the Production environment.

The frontend uses this configuration to communicate with the deployed backend, including retrieving creative assets such as images and videos.

After changing environment variables, trigger a new Vercel deployment.

---

## Verification and Testing

Run the backend Python test suite from the repository root:

```powershell
python -m pytest -q code/tests
```

Run the frontend unit tests:

```powershell
cd code/frontend

npm.cmd test -- --run
```

Run a production frontend build:

```powershell
npm.cmd run build
```

### Production API Verification

Check whether the deployed backend is healthy:

```powershell
Invoke-RestMethod "https://campaigniq-api.onrender.com/api/health"
```

Check creative asset availability:

```powershell
$r = Invoke-RestMethod "https://campaigniq-api.onrender.com/api/creatives?page=1&page_size=5"

$r.items | Select-Object ad_id, media_type, media_exists, media_url |
    Format-Table -AutoSize
```

---

## Documentation

For detailed API endpoint documentation, project architecture, and submission packaging instructions, see [`code/README.md`](https://github.com/badalsahu200ns-png/campaigniq-campaign-intelligence/blob/main/code/README.md).
## Author

**Badal Kumar Sahu**

- **LinkedIn:** [linkedin.com/in/badalsahu200ns](https://www.linkedin.com/in/badalsahu200ns/)
- **GitHub:** [github.com/badalsahu200ns-png](https://github.com/badalsahu200ns-png)
- **Project Repository:** [CAMPAIGNIQ](https://github.com/badalsahu200ns-png/campaigniq-campaign-intelligence)
- **Live Application:** [Open CAMPAIGNIQ](https://campaigniq-campaign-intelligence-8n.vercel.app/)
