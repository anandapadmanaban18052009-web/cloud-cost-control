"""FastAPI entry point for Smart Cloud Cost Guardian."""

from contextlib import asynccontextmanager
from typing import Optional
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from .database import init_db, db_session
from .pricing import seed_catalog_if_empty, get_catalog, update_instance_rate, HOURS_PER_MONTH
from .simulator_data import seed_simulated_data_if_empty, SimulatedCloudProvider
from .ml_predictor import (
    train_and_predict_server,
    get_fleet_predictions,
    clear_prediction_cache,
)
from .optimizer import (
    generate_recommendations,
    list_recommendations,
    review_recommendation,
    classify_server_health,
)
from .alerts import generate_alerts, list_alerts, acknowledge_alert
from .whatif import run_what_if_simulation, SCENARIO_PRESETS
from .assistant import answer_cost_question
from .reports import build_optimization_pdf

provider = SimulatedCloudProvider()


def _bootstrap_all(force_reset: bool = False) -> None:
    init_db()
    seed_catalog_if_empty()
    seed_simulated_data_if_empty(force_reset=force_reset)
    if force_reset:
        clear_prediction_cache()
    with db_session() as conn:
        rec_count = conn.execute("SELECT COUNT(*) FROM recommendations").fetchone()[0]
        alert_count = conn.execute("SELECT COUNT(*) FROM alerts").fetchone()[0]
    if force_reset or rec_count == 0:
        generate_recommendations(provider, preserve_reviews=not force_reset)
    if force_reset or alert_count == 0:
        generate_alerts(provider)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _bootstrap_all(force_reset=False)
    yield


app = FastAPI(
    title="Smart Cloud Cost Guardian API",
    version="1.0.0",
    description="AI-Powered Cloud Cost Optimization, Prediction and Resource Management Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ReviewRequest(BaseModel):
    action: str  # "approved" | "rejected" | "pending"
    reviewer: str = "admin@cloudguardian.local"


class WhatIfRequest(BaseModel):
    scenario: str = "NORMAL_DEMAND"
    concurrent_users: Optional[int] = None
    workload_multiplier: Optional[float] = None
    server_id: Optional[str] = "ALL"


class ChatRequest(BaseModel):
    question: str


class PricingUpdateRequest(BaseModel):
    hourly_rate: float


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "mode_label": provider.mode_label,
        "is_simulated": provider.is_simulated,
    }


@app.get("/api/dashboard")
def get_dashboard(
    days: int = Query(14, ge=1, le=30),
    server_id: str = Query("ALL"),
    workload_category: str = Query("ALL"),
):
    servers = provider.list_servers(
        workload_category=workload_category if workload_category != "ALL" else None,
        server_id=server_id if server_id != "ALL" else None,
    )
    all_servers = provider.list_servers()
    categories = sorted(list({s["workload_category"] for s in all_servers}))

    df = provider.get_telemetry_df(
        days=days,
        server_id=server_id if server_id != "ALL" else None,
        workload_category=workload_category if workload_category != "ALL" else None,
    )

    if df.empty or not servers:
        return {
            "mode_label": provider.mode_label,
            "filters": {"categories": categories, "servers": all_servers},
            "overview": {
                "total_cloud_expenses": 0.0,
                "estimated_monthly_expenses": 0.0,
                "total_active_servers": 0,
                "potentially_idle_servers": 0,
                "avg_cpu_utilization": 0.0,
                "avg_ram_utilization": 0.0,
                "estimated_potential_savings": 0.0,
            },
            "time_series": [],
            "server_comparison": [],
            "daily_spending": [],
            "predicted_vs_actual": [],
            "cost_comparison": {"before_optimization": 0.0, "after_optimization": 0.0, "savings": 0.0},
        }

    total_period_cost = round(float(df["hourly_cost"].sum()), 2)
    est_monthly = round(sum(s["hourly_cost"] * HOURS_PER_MONTH for s in servers), 2)
    avg_cpu = round(float(df["cpu_pct"].mean()), 1)
    avg_ram = round(float(df["ram_pct"].mean()), 1)

    recs = list_recommendations()
    filtered_ids = {s["id"] for s in servers}
    filtered_recs = [r for r in recs if r["server_id"] in filtered_ids]
    potential_savings = round(
        sum(r["estimated_monthly_savings"] for r in filtered_recs if r["estimated_monthly_savings"] > 0),
        2,
    )

    # Server comparison + idle count
    server_comparison = []
    idle_count = 0
    for s in servers:
        sdf = df[df["server_id"] == s["id"]]
        s_avg_cpu = float(sdf["cpu_pct"].mean()) if not sdf.empty else 0.0
        s_avg_ram = float(sdf["ram_pct"].mean()) if not sdf.empty else 0.0
        s_peak_cpu = float(sdf["cpu_pct"].quantile(0.98)) if not sdf.empty else 0.0
        s_peak_ram = float(sdf["ram_pct"].quantile(0.98)) if not sdf.empty else 0.0
        s_avg_req = float(sdf["request_volume"].mean()) if not sdf.empty else 0.0
        pred = train_and_predict_server(provider, s["id"])
        health = classify_server_health(
            s,
            {
                "avg_cpu": s_avg_cpu,
                "avg_ram": s_avg_ram,
                "peak_cpu": s_peak_cpu,
                "peak_ram": s_peak_ram,
                "avg_req": s_avg_req,
            },
            pred["summary"],
        )
        if health == "Potentially Idle":
            idle_count += 1
        server_comparison.append(
            {
                "server_id": s["id"],
                "name": s["name"],
                "cpu_pct": round(s_avg_cpu, 1),
                "ram_pct": round(s_avg_ram, 1),
                "monthly_cost": round(s["hourly_cost"] * HOURS_PER_MONTH, 2),
                "health": health,
            }
        )

    # Resample time series (6-hour buckets for clean charts)
    ts_df = (
        df.set_index("dt")
        .resample("6h")
        .agg(
            {
                "cpu_pct": "mean",
                "ram_pct": "mean",
                "network_in_mbps": "mean",
                "network_out_mbps": "mean",
                "request_volume": "mean",
            }
        )
        .dropna()
        .reset_index()
    )
    time_series = [
        {
            "timestamp": row["dt"].strftime("%m/%d %H:%M"),
            "cpu_pct": round(float(row["cpu_pct"]), 1),
            "ram_pct": round(float(row["ram_pct"]), 1),
            "network_in_mbps": round(float(row["network_in_mbps"]), 1),
            "network_out_mbps": round(float(row["network_out_mbps"]), 1),
        }
        for _, row in ts_df.iterrows()
    ]

    # Daily spending trend
    daily_df = (
        df.assign(date=df["dt"].dt.strftime("%Y-%m-%d"))
        .groupby("date")["hourly_cost"]
        .sum()
        .reset_index()
    )
    daily_spending = [
        {
            "date": row["date"][5:],
            "spend": round(float(row["hourly_cost"]), 2),
            "optimized_spend": round(
                float(row["hourly_cost"]) * max(0.0, 1.0 - (potential_savings / est_monthly if est_monthly else 0.0)),
                2,
            ),
        }
        for _, row in daily_df.iterrows()
    ]

    # Predicted vs actual (use primary selected server or first server)
    target_pred = train_and_predict_server(provider, servers[0]["id"])
    pred_vs_actual = [
        {
            "timestamp": p["timestamp"][5:16].replace("T", " "),
            "actual_cpu": p["actual_cpu_pct"],
            "predicted_cpu": p["predicted_cpu_pct"],
            "actual_ram": p["actual_ram_pct"],
            "predicted_ram": p["predicted_ram_pct"],
        }
        for p in target_pred["actual_vs_predicted"][-36:]
    ]

    after_opt = round(max(0.0, est_monthly - potential_savings), 2)

    return {
        "mode_label": provider.mode_label,
        "filters": {"categories": categories, "servers": all_servers},
        "overview": {
            "total_cloud_expenses": total_period_cost,
            "estimated_monthly_expenses": est_monthly,
            "total_active_servers": len(servers),
            "potentially_idle_servers": idle_count,
            "avg_cpu_utilization": avg_cpu,
            "avg_ram_utilization": avg_ram,
            "estimated_potential_savings": potential_savings,
        },
        "time_series": time_series,
        "server_comparison": server_comparison,
        "daily_spending": daily_spending,
        "predicted_vs_actual": pred_vs_actual,
        "predicted_vs_actual_server": servers[0]["name"],
        "cost_comparison": {
            "before_optimization": est_monthly,
            "after_optimization": after_opt,
            "savings": potential_savings,
        },
    }


@app.get("/api/servers")
def get_servers(
    workload_category: str = Query("ALL"),
    days: int = Query(7, ge=1, le=30),
):
    servers = provider.list_servers(
        workload_category=workload_category if workload_category != "ALL" else None
    )
    df = provider.get_telemetry_df(days=days)
    enriched = []
    for s in servers:
        sdf = df[df["server_id"] == s["id"]].sort_values("dt")
        if sdf.empty:
            continue
        latest = sdf.iloc[-1]
        avg_cpu = float(sdf["cpu_pct"].mean())
        avg_ram = float(sdf["ram_pct"].mean())
        peak_cpu = float(sdf["cpu_pct"].quantile(0.98))
        peak_ram = float(sdf["ram_pct"].quantile(0.98))
        avg_req = float(sdf["request_volume"].mean())

        pred = train_and_predict_server(provider, s["id"])
        health = classify_server_health(
            s,
            {
                "avg_cpu": avg_cpu,
                "avg_ram": avg_ram,
                "peak_cpu": peak_cpu,
                "peak_ram": peak_ram,
                "avg_req": avg_req,
            },
            pred["summary"],
        )

        # Last 24h mini history for sparkline/detail
        hist = sdf.tail(48)[
            ["timestamp", "cpu_pct", "ram_pct", "network_in_mbps", "network_out_mbps", "request_volume"]
        ].to_dict(orient="records")

        enriched.append(
            {
                **s,
                "monthly_cost": round(s["hourly_cost"] * HOURS_PER_MONTH, 2),
                "current_cpu_pct": round(float(latest["cpu_pct"]), 1),
                "current_ram_pct": round(float(latest["ram_pct"]), 1),
                "current_ram_used_gb": round(float(latest["ram_used_gb"]), 2),
                "avg_cpu_pct": round(avg_cpu, 1),
                "avg_ram_pct": round(avg_ram, 1),
                "peak_cpu_pct": round(peak_cpu, 1),
                "peak_ram_pct": round(peak_ram, 1),
                "network_in_mbps": round(float(latest["network_in_mbps"]), 1),
                "network_out_mbps": round(float(latest["network_out_mbps"]), 1),
                "storage_pct": round(float(latest["storage_pct"]), 1),
                "request_volume": int(latest["request_volume"]),
                "health_classification": health,
                "history": hist,
            }
        )
    return {"mode_label": provider.mode_label, "servers": enriched}


@app.get("/api/predictions")
def get_all_predictions(server_id: Optional[str] = Query(None)):
    if server_id and server_id != "ALL":
        return {
            "mode_label": provider.mode_label,
            "predictions": [train_and_predict_server(provider, server_id)],
        }
    return {
        "mode_label": provider.mode_label,
        "predictions": get_fleet_predictions(provider),
    }


@app.get("/api/predictions/{server_id}")
def get_server_prediction(server_id: str):
    try:
        return train_and_predict_server(provider, server_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/api/predictions/retrain")
def retrain_predictions():
    clear_prediction_cache()
    preds = get_fleet_predictions(provider)
    return {"retrained_servers": len(preds)}


@app.get("/api/recommendations")
def get_recommendations_api(status: str = Query("ALL")):
    recs = list_recommendations(status=status)
    total_monthly_savings = round(
        sum(r["estimated_monthly_savings"] for r in recs if r["estimated_monthly_savings"] > 0),
        2,
    )
    approved_savings = round(
        sum(
            r["estimated_monthly_savings"]
            for r in recs
            if r["status"] == "approved" and r["estimated_monthly_savings"] > 0
        ),
        2,
    )
    return {
        "mode_label": provider.mode_label,
        "summary": {
            "total_count": len(recs),
            "pending_count": sum(1 for r in recs if r["status"] == "pending"),
            "approved_count": sum(1 for r in recs if r["status"] == "approved"),
            "rejected_count": sum(1 for r in recs if r["status"] == "rejected"),
            "total_monthly_savings": total_monthly_savings,
            "approved_monthly_savings": approved_savings,
        },
        "recommendations": recs,
    }


@app.post("/api/recommendations/{rec_id}/review")
def review_recommendation_api(rec_id: str, body: ReviewRequest):
    try:
        updated = review_recommendation(rec_id, body.action, body.reviewer)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not updated:
        raise HTTPException(status_code=404, detail="Recommendation not found")
    return updated


@app.post("/api/recommendations/recompute")
def recompute_recommendations():
    recs = generate_recommendations(provider, preserve_reviews=True)
    alerts = generate_alerts(provider)
    return {"recommendations_count": len(recs), "alerts_count": len(alerts)}


@app.get("/api/costs")
def get_cost_analysis():
    servers = provider.list_servers()
    df = provider.get_telemetry_df(days=30)
    recs = list_recommendations()

    total_30d = round(float(df["hourly_cost"].sum()), 2)
    est_monthly = round(sum(s["hourly_cost"] * HOURS_PER_MONTH for s in servers), 2)
    potential_savings = round(
        sum(r["estimated_monthly_savings"] for r in recs if r["estimated_monthly_savings"] > 0),
        2,
    )
    post_opt_monthly = round(max(0.0, est_monthly - potential_savings), 2)

    daily = (
        df.assign(date=df["dt"].dt.strftime("%Y-%m-%d"))
        .groupby("date")["hourly_cost"]
        .sum()
        .reset_index()
    )
    daily_list = [
        {"date": r["date"][5:], "cost": round(float(r["hourly_cost"]), 2)}
        for _, r in daily.iterrows()
    ]

    weekly = (
        df.assign(week=df["dt"].dt.tz_localize(None).dt.to_period("W").apply(lambda p: str(p.start_time.date())))
        .groupby("week")["hourly_cost"]
        .sum()
        .reset_index()
    )
    weekly_list = [
        {"week": r["week"][5:], "cost": round(float(r["hourly_cost"]), 2)}
        for _, r in weekly.iterrows()
    ]

    service_breakdown = (
        df.groupby("workload_category")["hourly_cost"]
        .sum()
        .reset_index()
        .sort_values("hourly_cost", ascending=False)
    )
    service_list = [
        {
            "service": r["workload_category"],
            "cost_30d": round(float(r["hourly_cost"]), 2),
            "share_pct": round(float(r["hourly_cost"] / total_30d * 100.0), 1) if total_30d else 0.0,
        }
        for _, r in service_breakdown.iterrows()
    ]

    server_list = []
    for s in sorted(servers, key=lambda x: x["hourly_cost"], reverse=True):
        m_cost = round(s["hourly_cost"] * HOURS_PER_MONTH, 2)
        s_rec = next((r for r in recs if r["server_id"] == s["id"]), None)
        opt_cost = (
            round(s_rec["projected_monthly_cost"], 2)
            if s_rec and s_rec["estimated_monthly_savings"] > 0
            else m_cost
        )
        server_list.append(
            {
                "server_id": s["id"],
                "name": s["name"],
                "workload_category": s["workload_category"],
                "instance_type": s["instance_type"],
                "monthly_cost": m_cost,
                "optimized_monthly_cost": opt_cost,
                "monthly_savings": round(max(0.0, m_cost - opt_cost), 2),
            }
        )

    # 6-month cost forecast (baseline vs optimized)
    months = ["Month +1", "Month +2", "Month +3", "Month +4", "Month +5", "Month +6"]
    forecast_6m = []
    for idx, m in enumerate(months):
        growth_factor = 1.0 + (0.03 * idx)  # 3% simulated organic growth/mo
        forecast_6m.append(
            {
                "month": m,
                "projected_unoptimized": round(est_monthly * growth_factor, 2),
                "projected_optimized": round(post_opt_monthly * (1.0 + 0.018 * idx), 2),
            }
        )

    return {
        "mode_label": provider.mode_label,
        "disclaimer": (
            "Simulated Estimates: Costs are computed using the configurable sample pricing "
            "dataset and do not represent live AWS billing or guaranteed savings."
        ),
        "summary": {
            "total_30d_spend": total_30d,
            "current_monthly_run_rate": est_monthly,
            "post_optimization_monthly": post_opt_monthly,
            "estimated_monthly_savings": potential_savings,
            "estimated_yearly_savings": round(potential_savings * 12, 2),
        },
        "daily_spending": daily_list,
        "weekly_spending": weekly_list,
        "service_breakdown": service_list,
        "server_breakdown": server_list,
        "forecast_6m": forecast_6m,
    }


@app.post("/api/simulator/what-if")
def simulate_what_if(body: WhatIfRequest):
    return {
        "mode_label": provider.mode_label,
        "presets": SCENARIO_PRESETS,
        **run_what_if_simulation(
            provider,
            scenario=body.scenario,
            concurrent_users=body.concurrent_users,
            workload_multiplier=body.workload_multiplier,
            server_id=body.server_id,
        ),
    }


@app.get("/api/alerts")
def get_alerts_api(severity: str = Query("ALL")):
    alerts = list_alerts(severity=severity)
    return {
        "mode_label": provider.mode_label,
        "summary": {
            "total": len(alerts),
            "critical": sum(1 for a in alerts if a["severity"] == "Critical"),
            "warning": sum(1 for a in alerts if a["severity"] == "Warning"),
            "information": sum(1 for a in alerts if a["severity"] == "Information"),
        },
        "alerts": alerts,
    }


@app.post("/api/alerts/{alert_id}/acknowledge")
def acknowledge_alert_api(alert_id: str):
    updated = acknowledge_alert(alert_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Alert not found")
    return updated


@app.post("/api/assistant/chat")
def assistant_chat(body: ChatRequest):
    if not body.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty")
    return answer_cost_question(provider, body.question)


@app.get("/api/reports/summary")
def get_report_summary():
    servers = provider.list_servers()
    recs = list_recommendations()
    alerts = list_alerts()
    est_monthly = round(sum(s["hourly_cost"] * HOURS_PER_MONTH for s in servers), 2)
    potential_savings = round(
        sum(r["estimated_monthly_savings"] for r in recs if r["estimated_monthly_savings"] > 0),
        2,
    )
    return {
        "mode_label": provider.mode_label,
        "total_servers": len(servers),
        "current_monthly_cost": est_monthly,
        "post_optimization_cost": round(max(0.0, est_monthly - potential_savings), 2),
        "estimated_monthly_savings": potential_savings,
        "estimated_yearly_savings": round(potential_savings * 12, 2),
        "recommendations": recs,
        "alerts_count": len(alerts),
    }


@app.get("/api/reports/pdf")
def download_report_pdf():
    pdf_bytes = build_optimization_pdf(provider)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="smart-cloud-cost-guardian-report.pdf"'
        },
    )


@app.get("/api/pricing")
def get_pricing_catalog():
    return {
        "mode_label": provider.mode_label,
        "catalog": get_catalog(),
    }


@app.put("/api/pricing/{instance_type}")
def update_pricing_rate(instance_type: str, body: PricingUpdateRequest):
    if body.hourly_rate <= 0:
        raise HTTPException(status_code=400, detail="Hourly rate must be positive")
    ok = update_instance_rate(instance_type, body.hourly_rate)
    if not ok:
        raise HTTPException(status_code=404, detail="Instance type not found")
    generate_recommendations(provider, preserve_reviews=True)
    generate_alerts(provider)
    return {"updated": True, "instance_type": instance_type, "hourly_rate": body.hourly_rate}


@app.post("/api/simulation/reset")
def reset_simulation():
    _bootstrap_all(force_reset=True)
    return {"status": "reset_complete", "mode_label": provider.mode_label}
