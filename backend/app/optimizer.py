"""Intelligent Server Optimization Engine.

Combines Scikit-learn ML demand predictions with multi-factor resource
classification rules (CPU, RAM, historical peaks, request volume, and
availability tier) to generate explainable rightsizing, scaling, and idle
resource recommendations.
"""

from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
import numpy as np

from .database import db_session
from .pricing import get_catalog, HOURS_PER_MONTH
from .simulator_data import SimulatedCloudProvider
from .ml_predictor import train_and_predict_server


def classify_server_health(
    server: Dict[str, Any],
    stats: Dict[str, float],
    pred_summary: Dict[str, float],
) -> str:
    """Multi-factor server health classification.

    Important: Low CPU alone never marks a server as idle or over-provisioned.
    Memory usage, peak demand, request volume, and availability tier are all evaluated.
    """
    avg_cpu = stats["avg_cpu"]
    avg_ram = stats["avg_ram"]
    peak_cpu = stats["peak_cpu"]
    peak_ram = stats["peak_ram"]
    avg_req = stats["avg_req"]
    pred_peak_cpu = pred_summary["peak_predicted_cpu_pct"]
    pred_peak_ram = pred_summary["peak_predicted_ram_pct"]

    # 1. Potentially Idle: near-zero CPU, low RAM, negligible peaks and traffic
    if (
        avg_cpu < 5.0
        and avg_ram < 15.0
        and peak_cpu < 10.0
        and avg_req < 30
        and "Critical" not in server["availability_tier"]
    ):
        return "Potentially Idle"

    # 2. High Utilization / Needs Capacity
    if (
        avg_cpu >= 70.0
        or avg_ram >= 80.0
        or pred_peak_cpu >= 86.0
        or pred_peak_ram >= 86.0
    ):
        return "High Utilization"

    # 3. Bursty / Peak-Sensitive (low avg CPU but high peak demand)
    if avg_cpu < 35.0 and peak_cpu >= 70.0:
        return "Healthy (Peak-Sensitive)"

    # 4. Memory-Bound (low CPU but high RAM -> NOT over-provisioned)
    if avg_cpu < 35.0 and avg_ram >= 60.0:
        return "Healthy (Memory-Bound)"

    # 5. Over-Provisioned: both CPU and RAM (avg & peak) are well below capacity
    if (
        avg_cpu < 40.0
        and avg_ram < 45.0
        and peak_cpu < 62.0
        and peak_ram < 62.0
        and pred_peak_cpu < 65.0
        and pred_peak_ram < 65.0
    ):
        return "Over-Provisioned"

    # 6. Low Utilization (moderate-low but not idle/clearly over-provisioned)
    if avg_cpu < 25.0 and avg_ram < 35.0:
        return "Low Utilization"

    return "Healthy"


def _find_best_rightsize_instance(
    server: Dict[str, Any],
    peak_cpu: float,
    peak_ram_pct: float,
    pred_peak_cpu: float,
    pred_peak_ram_pct: float,
    catalog: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """Find the cheapest instance in catalog that maintains >= 25% headroom above peaks."""
    cur_vcpu = server["vcpu"]
    cur_ram = server["ram_gb"]
    cur_rate = server["hourly_cost"]

    eff_peak_cpu_pct = max(peak_cpu, pred_peak_cpu)
    eff_peak_ram_pct = max(peak_ram_pct, pred_peak_ram_pct)

    required_vcpu_units = (eff_peak_cpu_pct / 100.0) * cur_vcpu / 0.72  # keep <=72% peak
    required_ram_gb = (eff_peak_ram_pct / 100.0) * cur_ram / 0.72

    candidates = [
        inst
        for inst in catalog
        if inst["hourly_rate"] < cur_rate
        and inst["vcpu"] >= required_vcpu_units
        and inst["ram_gb"] >= required_ram_gb
    ]
    if not candidates:
        return None
    return min(candidates, key=lambda c: c["hourly_rate"])


def _find_scale_up_instance(
    server: Dict[str, Any],
    catalog: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    """Find the next cost-effective larger instance for capacity expansion."""
    cur_vcpu = server["vcpu"]
    cur_ram = server["ram_gb"]
    cur_rate = server["hourly_cost"]

    candidates = [
        inst
        for inst in catalog
        if inst["hourly_rate"] > cur_rate
        and inst["vcpu"] >= cur_vcpu
        and inst["ram_gb"] >= cur_ram
        and (inst["vcpu"] > cur_vcpu or inst["ram_gb"] > cur_ram)
    ]
    if not candidates:
        return None
    return min(candidates, key=lambda c: c["hourly_rate"])


def generate_recommendations(
    provider: SimulatedCloudProvider,
    preserve_reviews: bool = True,
) -> List[Dict[str, Any]]:
    """Run ML + rule-based analysis and store optimization recommendations."""
    catalog = get_catalog()
    servers = provider.list_servers()
    df_all = provider.get_telemetry_df(days=30)
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    existing_reviews: Dict[str, Dict[str, Any]] = {}
    if preserve_reviews:
        with db_session() as conn:
            for row in conn.execute(
                "SELECT id, status, reviewed_by, reviewed_at FROM recommendations"
            ).fetchall():
                existing_reviews[row["id"]] = dict(row)

    new_recs: List[Dict[str, Any]] = []

    for srv in servers:
        sid = srv["id"]
        sdf = df_all[df_all["server_id"] == sid]
        if sdf.empty:
            continue

        avg_cpu = float(sdf["cpu_pct"].mean())
        avg_ram = float(sdf["ram_pct"].mean())
        peak_cpu = float(sdf["cpu_pct"].quantile(0.98))
        peak_ram = float(sdf["ram_pct"].quantile(0.98))
        avg_req = float(sdf["request_volume"].mean())

        pred = train_and_predict_server(provider, sid)
        pred_summary = pred["summary"]
        pred_avg_cpu = pred_summary["avg_predicted_cpu_pct"]
        pred_avg_ram = pred_summary["avg_predicted_ram_pct"]
        pred_peak_cpu = pred_summary["peak_predicted_cpu_pct"]
        pred_peak_ram = pred_summary["peak_predicted_ram_pct"]

        health = classify_server_health(
            srv,
            {
                "avg_cpu": avg_cpu,
                "avg_ram": avg_ram,
                "peak_cpu": peak_cpu,
                "peak_ram": peak_ram,
                "avg_req": avg_req,
            },
            pred_summary,
        )

        cur_monthly = round(srv["hourly_cost"] * HOURS_PER_MONTH, 2)
        cur_cfg = f"{srv['instance_type']} ({srv['vcpu']} vCPU, {srv['ram_gb']:.0f} GB RAM)"

        rec: Optional[Dict[str, Any]] = None

        if health == "Potentially Idle":
            rec_id = f"rec-idle-{sid}"
            rec = {
                "id": rec_id,
                "server_id": sid,
                "server_name": srv["name"],
                "rec_type": "Idle Resource Detection",
                "current_config": cur_cfg,
                "suggested_config": "Decommission or Schedule Stop (Manual Review Required)",
                "observed_avg_cpu": round(avg_cpu, 1),
                "observed_avg_ram": round(avg_ram, 1),
                "peak_cpu": round(peak_cpu, 1),
                "peak_ram": round(peak_ram, 1),
                "predicted_cpu": round(pred_avg_cpu, 1),
                "predicted_ram": round(pred_avg_ram, 1),
                "current_monthly_cost": cur_monthly,
                "projected_monthly_cost": 0.0,
                "estimated_monthly_savings": cur_monthly,
                "estimated_yearly_savings": round(cur_monthly * 12, 2),
                "reason": (
                    f"Server has averaged {avg_cpu:.1f}% CPU and {avg_ram:.1f}% RAM "
                    f"with only ~{avg_req:.0f} requests/hr over the past 30 days. "
                    f"ML predicts continued near-zero demand ({pred_avg_cpu:.1f}% CPU). "
                    f"Non-critical environment ({srv['environment']})."
                ),
                "risk_considerations": (
                    "Low risk for Staging/Dev, but verify no scheduled cron jobs or "
                    "internal DNS dependencies rely on this node before stopping. "
                    "Resources are never automatically deleted."
                ),
                "confidence_score": 0.94,
            }

        elif health == "Over-Provisioned":
            target = _find_best_rightsize_instance(
                srv, peak_cpu, peak_ram, pred_peak_cpu, pred_peak_ram, catalog
            )
            if target:
                proj_monthly = round(target["hourly_rate"] * HOURS_PER_MONTH, 2)
                savings = round(max(0.0, cur_monthly - proj_monthly), 2)
                avg_ram_gb = srv["ram_gb"] * (avg_ram / 100.0)
                peak_ram_gb = srv["ram_gb"] * (peak_ram / 100.0)
                rec_id = f"rec-rightsize-{sid}"
                rec = {
                    "id": rec_id,
                    "server_id": sid,
                    "server_name": srv["name"],
                    "rec_type": "Rightsizing",
                    "current_config": cur_cfg,
                    "suggested_config": (
                        f"{target['instance_type']} ({target['vcpu']} vCPU, "
                        f"{target['ram_gb']:.0f} GB RAM)"
                    ),
                    "observed_avg_cpu": round(avg_cpu, 1),
                    "observed_avg_ram": round(avg_ram, 1),
                    "peak_cpu": round(peak_cpu, 1),
                    "peak_ram": round(peak_ram, 1),
                    "predicted_cpu": round(pred_avg_cpu, 1),
                    "predicted_ram": round(pred_avg_ram, 1),
                    "current_monthly_cost": cur_monthly,
                    "projected_monthly_cost": proj_monthly,
                    "estimated_monthly_savings": savings,
                    "estimated_yearly_savings": round(savings * 12, 2),
                    "reason": (
                        f"Allocated {srv['ram_gb']:.0f} GB RAM & {srv['vcpu']} vCPU, "
                        f"but average RAM is {avg_ram_gb:.1f} GB ({avg_ram:.1f}%) and "
                        f"peak RAM is {peak_ram_gb:.1f} GB ({peak_ram:.1f}%). "
                        f"ML forecasts {pred_peak_cpu:.1f}% peak CPU and {pred_peak_ram:.1f}% peak RAM, "
                        f"fitting comfortably within {target['instance_type']} with >=28% headroom."
                    ),
                    "risk_considerations": (
                        "Moderate-low risk: requires brief maintenance window for instance "
                        "resize. Keep auto-scaling alerts enabled in case traffic surges "
                        "beyond historical 98th-percentile peaks."
                    ),
                    "confidence_score": 0.89,
                }

        elif health == "High Utilization":
            target = _find_scale_up_instance(srv, catalog)
            if target:
                proj_monthly = round(target["hourly_rate"] * HOURS_PER_MONTH, 2)
                delta = round(cur_monthly - proj_monthly, 2)  # negative = investment
                rec_id = f"rec-scaleup-{sid}"
                rec = {
                    "id": rec_id,
                    "server_id": sid,
                    "server_name": srv["name"],
                    "rec_type": "Scaling (Capacity Increase)",
                    "current_config": cur_cfg,
                    "suggested_config": (
                        f"{target['instance_type']} ({target['vcpu']} vCPU, "
                        f"{target['ram_gb']:.0f} GB RAM)"
                    ),
                    "observed_avg_cpu": round(avg_cpu, 1),
                    "observed_avg_ram": round(avg_ram, 1),
                    "peak_cpu": round(peak_cpu, 1),
                    "peak_ram": round(peak_ram, 1),
                    "predicted_cpu": round(pred_avg_cpu, 1),
                    "predicted_ram": round(pred_avg_ram, 1),
                    "current_monthly_cost": cur_monthly,
                    "projected_monthly_cost": proj_monthly,
                    "estimated_monthly_savings": delta,
                    "estimated_yearly_savings": round(delta * 12, 2),
                    "reason": (
                        f"Sustained high demand: avg CPU {avg_cpu:.1f}% (peak {peak_cpu:.1f}%), "
                        f"avg RAM {avg_ram:.1f}% (peak {peak_ram:.1f}%). ML predicts upcoming "
                        f"peaks of {pred_peak_cpu:.1f}% CPU / {pred_peak_ram:.1f}% RAM, risking "
                        f"throttling or latency degradation without capacity expansion."
                    ),
                    "risk_considerations": (
                        "Performance protection recommendation: increases monthly spend by "
                        f"${abs(delta):.2f}/mo (simulated) to prevent SLA breaches and request queuing."
                    ),
                    "confidence_score": 0.91,
                }

        if rec is not None:
            prev = existing_reviews.get(rec["id"])
            rec["status"] = prev["status"] if prev else "pending"
            rec["reviewed_by"] = prev["reviewed_by"] if prev else None
            rec["reviewed_at"] = prev["reviewed_at"] if prev else None
            rec["created_at"] = now_str
            new_recs.append(rec)

    with db_session() as conn:
        conn.execute("DELETE FROM recommendations")
        conn.executemany(
            """
            INSERT INTO recommendations
            (id, server_id, server_name, rec_type, current_config, suggested_config,
             observed_avg_cpu, observed_avg_ram, peak_cpu, peak_ram, predicted_cpu,
             predicted_ram, current_monthly_cost, projected_monthly_cost,
             estimated_monthly_savings, estimated_yearly_savings, reason,
             risk_considerations, confidence_score, status, reviewed_by, reviewed_at,
             created_at)
            VALUES
            (:id, :server_id, :server_name, :rec_type, :current_config, :suggested_config,
             :observed_avg_cpu, :observed_avg_ram, :peak_cpu, :peak_ram, :predicted_cpu,
             :predicted_ram, :current_monthly_cost, :projected_monthly_cost,
             :estimated_monthly_savings, :estimated_yearly_savings, :reason,
             :risk_considerations, :confidence_score, :status, :reviewed_by, :reviewed_at,
             :created_at)
            """,
            new_recs,
        )

    return new_recs


def list_recommendations(status: Optional[str] = None) -> List[Dict[str, Any]]:
    query = "SELECT * FROM recommendations WHERE 1=1"
    params: List[Any] = []
    if status and status != "ALL":
        query += " AND status = ?"
        params.append(status)
    query += " ORDER BY estimated_monthly_savings DESC"
    with db_session() as conn:
        return [dict(r) for r in conn.execute(query, params).fetchall()]


def review_recommendation(
    rec_id: str,
    action: str,
    reviewer: str = "admin@cloudguardian.local",
) -> Optional[Dict[str, Any]]:
    if action not in ("approved", "rejected", "pending"):
        raise ValueError("Invalid action; must be 'approved', 'rejected', or 'pending'")
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with db_session() as conn:
        cur = conn.execute(
            """
            UPDATE recommendations
            SET status = ?, reviewed_by = ?, reviewed_at = ?
            WHERE id = ?
            """,
            (action, reviewer, now_str, rec_id),
        )
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM recommendations WHERE id = ?", (rec_id,)).fetchone()
        return dict(row) if row else None
