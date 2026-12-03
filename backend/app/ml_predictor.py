"""AI-Powered Demand Prediction using Scikit-learn RandomForestRegressor.

Trains per-server regression models on historical telemetry features, evaluates
real MAE and R² on a chronological holdout test split, compares predicted vs
actual usage, and forecasts upcoming 48-hour CPU and RAM demand.
"""

from datetime import datetime, timedelta, timezone
import json
from typing import Dict, Any, List, Optional
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score

from .database import db_session
from .simulator_data import SimulatedCloudProvider

FEATURE_COLS = [
    "hour_of_day",
    "day_of_week",
    "is_weekend",
    "cpu_lag_1",
    "cpu_lag_24",
    "ram_lag_1",
    "ram_lag_24",
    "net_lag_1",
    "req_lag_1",
    "cpu_roll_6",
    "ram_roll_6",
]

# In-memory cache keyed by server_id
_PREDICTION_CACHE: Dict[str, Dict[str, Any]] = {}


def clear_prediction_cache() -> None:
    _PREDICTION_CACHE.clear()
    try:
        with db_session() as conn:
            conn.execute("DELETE FROM ml_predictions_cache")
    except Exception:
        pass


def _build_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    work = df.sort_values("dt").copy()
    work["hour_of_day"] = work["dt"].dt.hour
    work["day_of_week"] = work["dt"].dt.day_of_week
    work["is_weekend"] = (work["day_of_week"] >= 5).astype(int)
    work["net_total"] = work["network_in_mbps"] + work["network_out_mbps"]

    work["cpu_lag_1"] = work["cpu_pct"].shift(1)
    work["cpu_lag_24"] = work["cpu_pct"].shift(24)
    work["ram_lag_1"] = work["ram_pct"].shift(1)
    work["ram_lag_24"] = work["ram_pct"].shift(24)
    work["net_lag_1"] = work["net_total"].shift(1)
    work["req_lag_1"] = work["request_volume"].shift(1)
    work["cpu_roll_6"] = work["cpu_pct"].shift(1).rolling(6).mean()
    work["ram_roll_6"] = work["ram_pct"].shift(1).rolling(6).mean()

    work = work.dropna().reset_index(drop=True)
    return work


def train_and_predict_server(
    provider: SimulatedCloudProvider,
    server_id: str,
    forecast_hours: int = 48,
    use_cache: bool = True,
) -> Dict[str, Any]:
    if use_cache and forecast_hours == 48:
        if server_id in _PREDICTION_CACHE:
            return _PREDICTION_CACHE[server_id]
        try:
            with db_session() as conn:
                row = conn.execute(
                    "SELECT payload_json FROM ml_predictions_cache WHERE server_id = ?",
                    (server_id,),
                ).fetchone()
                if row:
                    cached = json.loads(row["payload_json"])
                    _PREDICTION_CACHE[server_id] = cached
                    return cached
        except Exception:
            pass

    servers = provider.list_servers(server_id=server_id)
    if not servers:
        raise ValueError(f"Server '{server_id}' not found")
    server = servers[0]

    df = provider.get_telemetry_df(days=30, server_id=server_id)
    if df.empty or len(df) < 72:
        raise ValueError(f"Insufficient telemetry data for server '{server_id}'")

    feat_df = _build_feature_frame(df)
    split_idx = int(len(feat_df) * 0.8)
    train_df = feat_df.iloc[:split_idx]
    test_df = feat_df.iloc[split_idx:]

    X_train = train_df[FEATURE_COLS]
    X_test = test_df[FEATURE_COLS]

    y_cpu_train = train_df["cpu_pct"]
    y_cpu_test = test_df["cpu_pct"]

    y_ram_train = train_df["ram_pct"]
    y_ram_test = test_df["ram_pct"]

    cpu_model = RandomForestRegressor(
        n_estimators=20, max_depth=7, min_samples_leaf=3, random_state=42, n_jobs=1
    )
    ram_model = RandomForestRegressor(
        n_estimators=20, max_depth=7, min_samples_leaf=3, random_state=42, n_jobs=1
    )

    cpu_model.fit(X_train, y_cpu_train)
    ram_model.fit(X_train, y_ram_train)

    cpu_test_pred = np.clip(cpu_model.predict(X_test), 0.5, 99.0)
    ram_test_pred = np.clip(ram_model.predict(X_test), 1.0, 98.0)

    # Real evaluation metrics on chronological holdout test set
    cpu_mae = round(float(mean_absolute_error(y_cpu_test, cpu_test_pred)), 2)
    cpu_r2 = round(float(r2_score(y_cpu_test, cpu_test_pred)), 3)
    ram_mae = round(float(mean_absolute_error(y_ram_test, ram_test_pred)), 2)
    ram_r2 = round(float(r2_score(y_ram_test, ram_test_pred)), 3)

    # Retrain on full dataset for forward 48h forecasting
    X_full = feat_df[FEATURE_COLS]
    cpu_model_full = RandomForestRegressor(
        n_estimators=20, max_depth=7, min_samples_leaf=3, random_state=42, n_jobs=1
    )
    ram_model_full = RandomForestRegressor(
        n_estimators=20, max_depth=7, min_samples_leaf=3, random_state=42, n_jobs=1
    )
    cpu_model_full.fit(X_full.values, feat_df["cpu_pct"].values)
    ram_model_full.fit(X_full.values, feat_df["ram_pct"].values)

    # Iterative multi-step forecast
    history = df.sort_values("dt").copy()
    cpu_hist = list(history["cpu_pct"].values)
    ram_hist = list(history["ram_pct"].values)
    net_hist = list((history["network_in_mbps"] + history["network_out_mbps"]).values)
    req_hist = list(history["request_volume"].values)
    last_dt = history["dt"].iloc[-1]

    # Hourly profile for request/network estimation during forecast
    hourly_net_mean = (
        history.assign(hr=history["dt"].dt.hour)
        .groupby("hr")[["network_in_mbps", "network_out_mbps"]]
        .sum()
        .sum(axis=1)
        .to_dict()
    )
    hourly_req_mean = (
        history.assign(hr=history["dt"].dt.hour)
        .groupby("hr")["request_volume"]
        .mean()
        .to_dict()
    )

    forecast_points: List[Dict[str, Any]] = []
    for step in range(1, forecast_hours + 1):
        target_dt = last_dt + timedelta(hours=step)
        hr = target_dt.hour
        dow = target_dt.weekday()
        is_wknd = 1 if dow >= 5 else 0

        row_features = np.array(
            [
                [
                    hr,
                    dow,
                    is_wknd,
                    cpu_hist[-1],
                    cpu_hist[-24],
                    ram_hist[-1],
                    ram_hist[-24],
                    net_hist[-1],
                    req_hist[-1],
                    float(np.mean(cpu_hist[-6:])),
                    float(np.mean(ram_hist[-6:])),
                ]
            ],
            dtype=float,
        )

        pred_cpu = float(np.clip(cpu_model_full.predict(row_features)[0], 0.5, 99.0))
        pred_ram = float(np.clip(ram_model_full.predict(row_features)[0], 1.0, 98.0))

        cpu_hist.append(pred_cpu)
        ram_hist.append(pred_ram)
        net_hist.append(float(hourly_net_mean.get(hr, net_hist[-1])))
        req_hist.append(float(hourly_req_mean.get(hr, req_hist[-1])))

        forecast_points.append(
            {
                "timestamp": target_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "predicted_cpu_pct": round(pred_cpu, 2),
                "predicted_ram_pct": round(pred_ram, 2),
                "cpu_lower_bound": round(max(0.5, pred_cpu - cpu_mae), 2),
                "cpu_upper_bound": round(min(99.5, pred_cpu + cpu_mae), 2),
            }
        )

    # Compare predicted vs actual on recent test window (last 72 hours of test set)
    recent_test = test_df.tail(72).reset_index(drop=True)
    recent_cpu_pred = cpu_test_pred[-len(recent_test) :]
    recent_ram_pred = ram_test_pred[-len(recent_test) :]
    actual_vs_predicted: List[Dict[str, Any]] = []
    for idx, row in recent_test.iterrows():
        actual_vs_predicted.append(
            {
                "timestamp": row["timestamp"],
                "actual_cpu_pct": round(float(row["cpu_pct"]), 2),
                "predicted_cpu_pct": round(float(recent_cpu_pred[idx]), 2),
                "actual_ram_pct": round(float(row["ram_pct"]), 2),
                "predicted_ram_pct": round(float(recent_ram_pred[idx]), 2),
            }
        )

    # Recurring high-demand and low-demand periods by hour of day
    hourly_stats = (
        df.assign(hr=df["dt"].dt.hour)
        .groupby("hr")[["cpu_pct", "ram_pct"]]
        .mean()
        .reset_index()
    )
    hourly_stats["combined"] = (hourly_stats["cpu_pct"] + hourly_stats["ram_pct"]) / 2.0
    high_threshold = float(hourly_stats["combined"].quantile(0.75))
    low_threshold = float(hourly_stats["combined"].quantile(0.25))

    high_demand_hours = [
        f"{int(r['hr']):02d}:00 UTC"
        for _, r in hourly_stats[hourly_stats["combined"] >= high_threshold].iterrows()
    ]
    low_demand_hours = [
        f"{int(r['hr']):02d}:00 UTC"
        for _, r in hourly_stats[hourly_stats["combined"] <= low_threshold].iterrows()
    ]

    pred_cpus = [p["predicted_cpu_pct"] for p in forecast_points]
    pred_rams = [p["predicted_ram_pct"] for p in forecast_points]

    result = {
        "server_id": server_id,
        "server_name": server["name"],
        "workload_category": server["workload_category"],
        "model_type": "RandomForestRegressor (Scikit-learn)",
        "train_samples": int(len(train_df)),
        "test_samples": int(len(test_df)),
        "metrics": {
            "cpu_mae": cpu_mae,
            "cpu_r2": cpu_r2,
            "ram_mae": ram_mae,
            "ram_r2": ram_r2,
        },
        "summary": {
            "avg_predicted_cpu_pct": round(float(np.mean(pred_cpus)), 2),
            "peak_predicted_cpu_pct": round(float(np.max(pred_cpus)), 2),
            "avg_predicted_ram_pct": round(float(np.mean(pred_rams)), 2),
            "peak_predicted_ram_pct": round(float(np.max(pred_rams)), 2),
        },
        "recurring_patterns": {
            "high_demand_periods": high_demand_hours,
            "low_demand_periods": low_demand_hours,
        },
        "actual_vs_predicted": actual_vs_predicted,
        "forecast": forecast_points,
        "disclaimer": (
            "Estimates only: ML forecasts are statistical projections derived from "
            "historical simulated telemetry and are not guaranteed future outcomes."
        ),
    }

    if forecast_hours == 48:
        _PREDICTION_CACHE[server_id] = result
        try:
            now_str = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            with db_session() as conn:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO ml_predictions_cache (server_id, payload_json, updated_at)
                    VALUES (?, ?, ?)
                    """,
                    (server_id, json.dumps(result), now_str),
                )
        except Exception:
            pass
    return result


def get_fleet_predictions(provider: SimulatedCloudProvider) -> List[Dict[str, Any]]:
    servers = provider.list_servers()
    return [train_and_predict_server(provider, s["id"]) for s in servers]
