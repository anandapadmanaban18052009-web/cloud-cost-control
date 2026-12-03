"""Smart Alert System for Cloud Cost Guardian.

Monitors telemetry, ML forecasts, and spending trends to generate
Critical, Warning, and Information alerts.
"""

from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
import numpy as np

from .database import db_session
from .simulator_data import SimulatedCloudProvider
from .ml_predictor import train_and_predict_server


def generate_alerts(provider: SimulatedCloudProvider) -> List[Dict[str, Any]]:
    servers = provider.list_servers()
    df_all = provider.get_telemetry_df(days=7)
    if df_all.empty:
        return []

    alerts: List[Dict[str, Any]] = []
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    # Preserve acknowledged flags
    ack_map: Dict[str, int] = {}
    with db_session() as conn:
        for row in conn.execute("SELECT id, acknowledged FROM alerts").fetchall():
            ack_map[row["id"]] = row["acknowledged"]

    for srv in servers:
        sid = srv["id"]
        sname = srv["name"]
        sdf = df_all[df_all["server_id"] == sid].sort_values("dt")
        if len(sdf) < 24:
            continue

        recent_6 = sdf.tail(6)
        prior_48 = sdf.iloc[-54:-6] if len(sdf) >= 54 else sdf.iloc[:-6]
        latest_ts = sdf["timestamp"].iloc[-1]

        recent_cpu = float(recent_6["cpu_pct"].mean())
        prior_cpu = float(prior_48["cpu_pct"].mean()) if len(prior_48) > 0 else recent_cpu
        recent_ram = float(recent_6["ram_pct"].mean())
        avg_req = float(sdf["request_volume"].mean())

        pred = train_and_predict_server(provider, sid)
        pred_peak_cpu = pred["summary"]["peak_predicted_cpu_pct"]
        pred_peak_ram = pred["summary"]["peak_predicted_ram_pct"]
        cpu_mae = pred["metrics"]["cpu_mae"]

        # 1. Unexpected CPU surge
        if recent_cpu - prior_cpu >= 12.0 or recent_cpu >= 85.0:
            sev = "Critical" if recent_cpu >= 88.0 else "Warning"
            aid = f"alert-cpu-surge-{sid}"
            alerts.append(
                {
                    "id": aid,
                    "server_id": sid,
                    "server_name": sname,
                    "severity": sev,
                    "category": "Unexpected CPU Increase",
                    "title": f"CPU Surge Detected on {sname}",
                    "message": (
                        f"Recent 6h average CPU reached {recent_cpu:.1f}% "
                        f"(up from {prior_cpu:.1f}% baseline)."
                    ),
                    "metric_value": round(recent_cpu, 1),
                    "threshold_value": 85.0,
                    "timestamp": latest_ts,
                    "acknowledged": ack_map.get(aid, 0),
                }
            )

        # 2. High RAM usage
        if recent_ram >= 80.0:
            sev = "Critical" if recent_ram >= 88.0 else "Warning"
            aid = f"alert-high-ram-{sid}"
            alerts.append(
                {
                    "id": aid,
                    "server_id": sid,
                    "server_name": sname,
                    "severity": sev,
                    "category": "High RAM Usage",
                    "title": f"High Memory Pressure on {sname}",
                    "message": (
                        f"Memory utilization averaged {recent_ram:.1f}% over the last 6 hours "
                        f"({srv['ram_gb'] * recent_ram / 100:.1f} GB / {srv['ram_gb']:.0f} GB)."
                    ),
                    "metric_value": round(recent_ram, 1),
                    "threshold_value": 80.0,
                    "timestamp": latest_ts,
                    "acknowledged": ack_map.get(aid, 0),
                }
            )

        # 3. Predicted capacity shortage
        if pred_peak_cpu >= 86.0 or pred_peak_ram >= 86.0:
            aid = f"alert-pred-shortage-{sid}"
            alerts.append(
                {
                    "id": aid,
                    "server_id": sid,
                    "server_name": sname,
                    "severity": "Critical",
                    "category": "Predicted Capacity Shortage",
                    "title": f"48h Capacity Shortage Forecasted for {sname}",
                    "message": (
                        f"ML forecast projects peak CPU of {pred_peak_cpu:.1f}% and "
                        f"peak RAM of {pred_peak_ram:.1f}% within the next 48 hours."
                    ),
                    "metric_value": round(max(pred_peak_cpu, pred_peak_ram), 1),
                    "threshold_value": 86.0,
                    "timestamp": now_str,
                    "acknowledged": ack_map.get(aid, 0),
                }
            )

        # 4. Potentially idle server
        if recent_cpu < 5.0 and recent_ram < 15.0 and avg_req < 30:
            aid = f"alert-idle-{sid}"
            alerts.append(
                {
                    "id": aid,
                    "server_id": sid,
                    "server_name": sname,
                    "severity": "Information",
                    "category": "Potentially Idle Server",
                    "title": f"Potentially Idle Resource: {sname}",
                    "message": (
                        f"Running 24/7 with {recent_cpu:.1f}% CPU, {recent_ram:.1f}% RAM, "
                        f"and ~{avg_req:.0f} req/hr. Review for scheduled stop or decommissioning."
                    ),
                    "metric_value": round(recent_cpu, 1),
                    "threshold_value": 5.0,
                    "timestamp": latest_ts,
                    "acknowledged": ack_map.get(aid, 0),
                }
            )

        # 5. Significant difference between predicted and actual usage
        actual_vs_pred = pred.get("actual_vs_predicted", [])
        if actual_vs_pred:
            diffs = [
                abs(p["actual_cpu_pct"] - p["predicted_cpu_pct"])
                for p in actual_vs_pred[-12:]
            ]
            recent_diff = float(np.mean(diffs))
            if recent_diff > max(8.0, cpu_mae * 1.8):
                aid = f"alert-pred-drift-{sid}"
                alerts.append(
                    {
                        "id": aid,
                        "server_id": sid,
                        "server_name": sname,
                        "severity": "Warning",
                        "category": "Prediction Drift",
                        "title": f"Actual vs Predicted Divergence on {sname}",
                        "message": (
                            f"Recent 12h actual CPU diverged from ML forecast by "
                            f"{recent_diff:.1f}% MAE (baseline test MAE: {cpu_mae:.1f}%)."
                        ),
                        "metric_value": round(recent_diff, 1),
                        "threshold_value": round(max(8.0, cpu_mae * 1.8), 1),
                        "timestamp": latest_ts,
                        "acknowledged": ack_map.get(aid, 0),
                    }
                )

    # 6. Fleet-level unusual cost / overspend notice
    total_monthly = sum(s["hourly_cost"] * 730.0 for s in servers)
    with db_session() as conn:
        recs = conn.execute(
            "SELECT SUM(estimated_monthly_savings) FROM recommendations WHERE estimated_monthly_savings > 0"
        ).fetchone()
        waste = float(recs[0] or 0.0)
    if waste > 0.15 * total_monthly:
        aid = "alert-fleet-cost-waste"
        alerts.append(
            {
                "id": aid,
                "server_id": "FLEET",
                "server_name": "All Cloud Servers",
                "severity": "Warning",
                "category": "Unusual Cost Increase",
                "title": "Elevated Cloud Spend Due to Over-Provisioning & Idle Nodes",
                "message": (
                    f"Simulated monthly run-rate is ${total_monthly:.2f}/mo with "
                    f"${waste:.2f}/mo ({(waste/total_monthly)*100:.1f}%) in identified optimization opportunities."
                ),
                "metric_value": round(waste, 2),
                "threshold_value": round(0.15 * total_monthly, 2),
                "timestamp": now_str,
                "acknowledged": ack_map.get(aid, 0),
            }
        )

    sev_order = {"Critical": 0, "Warning": 1, "Information": 2}
    alerts.sort(key=lambda a: (sev_order.get(a["severity"], 3), a["server_name"]))

    with db_session() as conn:
        conn.execute("DELETE FROM alerts")
        conn.executemany(
            """
            INSERT INTO alerts
            (id, server_id, server_name, severity, category, title, message,
             metric_value, threshold_value, timestamp, acknowledged)
            VALUES
            (:id, :server_id, :server_name, :severity, :category, :title, :message,
             :metric_value, :threshold_value, :timestamp, :acknowledged)
            """,
            alerts,
        )

    return alerts


def list_alerts(severity: Optional[str] = None) -> List[Dict[str, Any]]:
    query = "SELECT * FROM alerts WHERE 1=1"
    params: List[Any] = []
    if severity and severity != "ALL":
        query += " AND severity = ?"
        params.append(severity)
    with db_session() as conn:
        rows = [dict(r) for r in conn.execute(query, params).fetchall()]
    sev_order = {"Critical": 0, "Warning": 1, "Information": 2}
    rows.sort(key=lambda a: (sev_order.get(a["severity"], 3), a["server_name"]))
    return rows


def acknowledge_alert(alert_id: str) -> Optional[Dict[str, Any]]:
    with db_session() as conn:
        cur = conn.execute(
            "UPDATE alerts SET acknowledged = 1 WHERE id = ?", (alert_id,)
        )
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        return dict(row) if row else None
