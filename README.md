# Smart Cloud Cost Guardian

**AI-Powered Cloud Cost Optimization, Prediction and Resource Management Platform**

> **SIMULATION MODE – Using Sample Cloud Data**: Built to run 100% locally without an AWS account or paid cloud infrastructure. Designed with an abstracted `CloudDataProvider` interface so live AWS CloudWatch and AWS Cost Explorer APIs can be connected in the future without rebuilding the application.

## Key Capabilities

1. **Interactive FinOps Dashboard**: Overview KPIs, CPU/RAM/Network usage over time, server utilization comparison, daily spending trends, predicted vs. actual validation, and before/after optimization cost comparisons — all dynamically filtered by date range, workload category, and server.
2. **Cloud Resource Monitoring**: Per-server telemetry (CPU %, RAM %, Network In/Out, Storage %, Request volume) and multi-factor classification (`Healthy`, `Healthy (Memory-Bound)`, `Healthy (Peak-Sensitive)`, `Over-Provisioned`, `High Utilization`, `Potentially Idle`). Low CPU alone never marks a memory-bound or peak-sensitive server as idle.
3. **AI-Powered Demand Prediction**: Per-server `RandomForestRegressor` (Scikit-learn) trained on lagged CPU/RAM, network, request volume, and temporal features. Computes real `MAE` and `R²` on a chronological 20% holdout test split, forecasts 48h demand, and identifies recurring peak/off-peak hours.
4. **Intelligent Optimization Engine & Approval Queue**: Explainable Rightsizing, Scaling, and Idle Resource Detection recommendations with full rationale, risk considerations, and administrator Approve / Reject workflow.
5. **Interactive What-If Simulator**: Test `HIGH DEMAND`, `NORMAL DEMAND`, and `LOW DEMAND` scenarios or drag the concurrent user slider (500–20,000 users) to recalculate projected CPU/RAM, recommended instance types, and monthly cost impact.
6. **Cloud Cost Analysis & Forecasting**: Daily/weekly/monthly spend, service-wise and server-wise breakdowns, and 6-month cost forecasts using a configurable sample pricing dataset.
7. **AI Cloud Cost Assistant**: Built-in chatbot grounded in live telemetry, ML predictions, recommendations, and alerts.
8. **Smart Alert System**: Severity-graded (`Critical`, `Warning`, `Information`) alerts for CPU surges, RAM pressure, predicted capacity shortages, idle servers, prediction drift, and elevated waste.
9. **PDF Report Generation**: One-click downloadable PDF optimization report generated via ReportLab.

---

## Project Structure

```
cloud-cost-control/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI server & API routes
│   │   ├── database.py          # SQLite schema & session helper
│   │   ├── cloud_provider.py    # Abstract CloudDataProvider interface
│   │   ├── simulator_data.py    # 30-day hourly telemetry generator
│   │   ├── pricing.py           # Configurable instance pricing catalog
│   │   ├── ml_predictor.py      # Scikit-learn RandomForestRegressor
│   │   ├── optimizer.py         # Multi-factor optimization & approvals
│   │   ├── alerts.py            # Smart alert engine
│   │   ├── whatif.py            # Interactive What-If calculations
│   │   ├── assistant.py         # Data-grounded AI Cost Assistant
│   │   └── reports.py           # ReportLab PDF report builder
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api.js
    │   ├── App.jsx
    │   ├── components/          # Layout, LoginScreen, ChatAssistant
    │   └── pages/               # Dashboard, Monitoring, AI, Optimizer, Costs, What-If, Alerts, Reports, Settings
    ├── package.json
    └── vite.config.js
```

---

## Setup & Execution Instructions

### 1. Backend (FastAPI + Scikit-learn + SQLite)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The API will be available at `http://127.0.0.1:8000` (interactive docs at `http://127.0.0.1:8000/docs`).
On first startup, SQLite (`backend/cloud_guardian.db`) is automatically seeded with 30 days of simulated hourly telemetry for 8 virtual servers, ML models are trained, and recommendations/alerts are generated.

### 2. Frontend (React + Vite + Tailwind CSS + Recharts)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### Demo Login Credentials
- **Email**: `admin@cloudguardian.local`
- **Password**: `guardian-demo`
- Or click **"Enter Demo Mode Instantly"** on the login screen.
