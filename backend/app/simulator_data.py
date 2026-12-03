"""Realistic cloud server & telemetry generator for Simulation Mode.

Generates 30 days (720 hours) of hourly metrics for 8 virtual servers across
different workload categories, diurnal cycles, weekday/weekend patterns, and
utilization profiles.
"""

from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional
import numpy as np
import pandas as pd

from .database import db_session
from .cloud_provider import CloudDataProvider


SIMULATED_SERVERS: List[Dict[str, Any]] = [
    {
        "id": "srv-web-prod-01",
        "name": "web-prod-cluster-01",
        "instance_type": "sim.xlarge-16",
        "vcpu": 8,
        "ram_gb": 32.0,
        "storage_gb": 250.0,
        "workload_category": "Web / API",
        "region": "us-east-1 (simulated)",
        "status": "running",
        "availability_tier": "High (99.95%)",
        "hourly_cost": 0.360,
        "environment": "Production",
    },
    {
        "id": "srv-web-prod-02",
        "name": "web-prod-checkout-02",
        "instance_type": "sim.large-8",
        "vcpu": 4,
        "ram_gb": 16.0,
        "storage_gb": 200.0,
        "workload_category": "Web / API",
        "region": "us-east-1 (simulated)",
        "status": "running",
        "availability_tier": "High (99.95%)",
        "hourly_cost": 0.180,
        "environment": "Production",
    },
    {
        "id": "srv-db-primary-01",
        "name": "pg-primary-core-01",
        "instance_type": "sim.mem-xlarge",
        "vcpu": 8,
        "ram_gb": 64.0,
        "storage_gb": 1000.0,
        "workload_category": "Database",
        "region": "us-east-1 (simulated)",
        "status": "running",
        "availability_tier": "Critical (99.99%)",
        "hourly_cost": 0.510,
        "environment": "Production",
    },
    {
        "id": "srv-cache-redis-01",
        "name": "redis-session-cache-01",
        "instance_type": "sim.mem-large",
        "vcpu": 4,
        "ram_gb": 32.0,
        "storage_gb": 100.0,
        "workload_category": "Cache / Queue",
        "region": "us-east-1 (simulated)",
        "status": "running",
        "availability_tier": "Standard (99.9%)",
        "hourly_cost": 0.255,
        "environment": "Production",
    },
    {
        "id": "srv-analytics-01",
        "name": "etl-analytics-node-01",
        "instance_type": "sim.comp-large",
        "vcpu": 8,
        "ram_gb": 16.0,
        "storage_gb": 500.0,
        "workload_category": "Analytics / ML",
        "region": "us-west-2 (simulated)",
        "status": "running",
        "availability_tier": "Standard (99.9%)",
        "hourly_cost": 0.310,
        "environment": "Production",
    },
    {
        "id": "srv-staging-legacy",
        "name": "staging-legacy-app-01",
        "instance_type": "sim.large-8",
        "vcpu": 4,
        "ram_gb": 16.0,
        "storage_gb": 150.0,
        "workload_category": "Staging / Dev",
        "region": "us-west-2 (simulated)",
        "status": "running",
        "availability_tier": "Low (Best Effort)",
        "hourly_cost": 0.180,
        "environment": "Staging",
    },
    {
        "id": "srv-worker-batch-02",
        "name": "async-worker-queue-02",
        "instance_type": "sim.medium-4",
        "vcpu": 2,
        "ram_gb": 8.0,
        "storage_gb": 120.0,
        "workload_category": "Batch / Worker",
        "region": "us-east-1 (simulated)",
        "status": "running",
        "availability_tier": "High (99.95%)",
        "hourly_cost": 0.090,
        "environment": "Production",
    },
    {
        "id": "srv-api-gateway-01",
        "name": "api-edge-gateway-01",
        "instance_type": "sim.medium-4",
        "vcpu": 2,
        "ram_gb": 8.0,
        "storage_gb": 80.0,
        "workload_category": "Web / API",
        "region": "us-east-1 (simulated)",
        "status": "running",
        "availability_tier": "High (99.95%)",
        "hourly_cost": 0.090,
        "environment": "Production",
    },
]


def _generate_server_series(
    server: Dict[str, Any],
    timestamps: List[datetime],
    rng: np.random.Generator,
) -> List[Dict[str, Any]]:
    n = len(timestamps)
    hours = np.array([ts.hour for ts in timestamps], dtype=float)
    weekdays = np.array([ts.weekday() for ts in timestamps], dtype=float)
    t_idx = np.linspace(0.0, 1.0, n)

    # Diurnal wave peaking around 14:00 UTC, lower at 04:00 UTC
    diurnal = 0.5 * (1.0 + np.sin((hours - 8.0) * np.pi / 12.0))
    is_weekday = (weekdays < 5).astype(float)
    weekend_factor = 0.72 + 0.28 * is_weekday

    sid = server["id"]
    ram_cap = server["ram_gb"]

    if sid == "srv-web-prod-01":
        # Over-provisioned 32GB/8vCPU server: low-moderate usage even at peak
        cpu = (18.0 + 20.0 * diurnal * weekend_factor + rng.normal(0, 2.8, n))
        ram = (24.0 + 11.0 * diurnal * weekend_factor + rng.normal(0, 1.8, n))
        req = (1400 + 2200 * diurnal * weekend_factor + rng.normal(0, 150, n))
        storage = 42.0 + 2.5 * t_idx + rng.normal(0, 0.2, n)

    elif sid == "srv-web-prod-02":
        # Growing checkout traffic: trending up over 30 days, hitting >85% at peak
        growth = 14.0 * t_idx
        spike = np.where((hours >= 13) & (hours <= 17) & (is_weekday > 0), 10.0, 0.0)
        cpu = 42.0 + growth + 22.0 * diurnal * weekend_factor + spike + rng.normal(0, 3.2, n)
        ram = 50.0 + 0.85 * growth + 16.0 * diurnal * weekend_factor + rng.normal(0, 2.1, n)
        req = 2800 + 1800 * t_idx + 3500 * diurnal * weekend_factor + rng.normal(0, 220, n)
        storage = 58.0 + 5.0 * t_idx + rng.normal(0, 0.3, n)

    elif sid == "srv-db-primary-01":
        # Memory-bound DB: Low CPU (~22%) but high RAM (~78%) -> MUST NOT be flagged idle
        cpu = 16.0 + 11.0 * diurnal * weekend_factor + rng.normal(0, 2.0, n)
        ram = 72.0 + 9.5 * diurnal * weekend_factor + 2.0 * t_idx + rng.normal(0, 1.4, n)
        req = 3200 + 2600 * diurnal * weekend_factor + rng.normal(0, 180, n)
        storage = 67.0 + 4.5 * t_idx + rng.normal(0, 0.15, n)

    elif sid == "srv-cache-redis-01":
        # Over-provisioned 32GB cache using only ~22% avg (peak ~33%)
        cpu = 9.0 + 7.5 * diurnal * weekend_factor + rng.normal(0, 1.3, n)
        ram = 19.0 + 8.0 * diurnal * weekend_factor + rng.normal(0, 1.5, n)
        req = 4100 + 3100 * diurnal * weekend_factor + rng.normal(0, 260, n)
        storage = 28.0 + 1.0 * t_idx + rng.normal(0, 0.1, n)

    elif sid == "srv-analytics-01":
        # Nightly ETL burst between 01:00 and 04:00 -> high peak demand!
        nightly = np.where((hours >= 1) & (hours <= 4), 1.0, 0.0)
        cpu = 14.0 + 72.0 * nightly + 8.0 * diurnal + rng.normal(0, 3.0, n)
        ram = 22.0 + 56.0 * nightly + 6.0 * diurnal + rng.normal(0, 2.5, n)
        req = 300 + 1900 * nightly + 250 * diurnal + rng.normal(0, 80, n)
        storage = 61.0 + 6.0 * t_idx + rng.normal(0, 0.25, n)

    elif sid == "srv-staging-legacy":
        # Potentially idle: <3% CPU, <11% RAM, negligible requests for 30 days
        cpu = 1.6 + 0.9 * diurnal + rng.normal(0, 0.35, n)
        ram = 8.5 + 1.4 * diurnal + rng.normal(0, 0.4, n)
        req = 8 + 6 * diurnal + rng.normal(0, 2, n)
        storage = 19.0 + rng.normal(0, 0.05, n)

    elif sid == "srv-worker-batch-02":
        # Under-provisioned worker: consistently high CPU & RAM, recent spike
        recent_surge = np.where(t_idx > 0.85, 9.0, 0.0)
        cpu = 64.0 + 18.0 * diurnal + recent_surge + rng.normal(0, 3.5, n)
        ram = 68.0 + 14.0 * diurnal + 0.7 * recent_surge + rng.normal(0, 2.3, n)
        req = 1900 + 1200 * diurnal + 400 * (t_idx > 0.85) + rng.normal(0, 110, n)
        storage = 54.0 + 3.0 * t_idx + rng.normal(0, 0.2, n)

    else:  # srv-api-gateway-01
        cpu = 36.0 + 20.0 * diurnal * weekend_factor + rng.normal(0, 2.5, n)
        ram = 42.0 + 14.0 * diurnal * weekend_factor + rng.normal(0, 1.8, n)
        req = 2600 + 2400 * diurnal * weekend_factor + rng.normal(0, 170, n)
        storage = 35.0 + 1.5 * t_idx + rng.normal(0, 0.1, n)

    cpu = np.clip(cpu, 0.5, 98.5)
    ram = np.clip(ram, 2.0, 96.5)
    req = np.clip(req, 1, 25000).astype(int)
    storage = np.clip(storage, 5.0, 95.0)

    net_in = np.clip(req * 0.028 + rng.normal(3.0, 1.2, n), 0.2, 650.0)
    net_out = np.clip(net_in * 1.45 + rng.normal(2.0, 1.0, n), 0.3, 950.0)

    rows: List[Dict[str, Any]] = []
    for i, ts in enumerate(timestamps):
        ram_pct_val = round(float(ram[i]), 2)
        rows.append(
            {
                "server_id": sid,
                "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "cpu_pct": round(float(cpu[i]), 2),
                "ram_pct": ram_pct_val,
                "ram_used_gb": round(ram_cap * (ram_pct_val / 100.0), 2),
                "network_in_mbps": round(float(net_in[i]), 2),
                "network_out_mbps": round(float(net_out[i]), 2),
                "storage_pct": round(float(storage[i]), 2),
                "request_volume": int(req[i]),
                "hourly_cost": server["hourly_cost"],
            }
        )
    return rows


def seed_simulated_data_if_empty(force_reset: bool = False) -> None:
    """Populate SQLite with 30 days of hourly simulated cloud data if empty."""
    with db_session() as conn:
        if force_reset:
            conn.execute("DELETE FROM telemetry")
            conn.execute("DELETE FROM recommendations")
            conn.execute("DELETE FROM alerts")
            conn.execute("DELETE FROM servers")

        count = conn.execute("SELECT COUNT(*) FROM servers").fetchone()[0]
        if count > 0:
            return

        now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        start = now - timedelta(hours=719)
        timestamps = [start + timedelta(hours=i) for i in range(720)]
        created_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")

        rng = np.random.default_rng(seed=42)

        for srv in SIMULATED_SERVERS:
            row = {**srv, "created_at": created_at}
            conn.execute(
                """
                INSERT INTO servers
                (id, name, instance_type, vcpu, ram_gb, storage_gb, workload_category,
                 region, status, availability_tier, hourly_cost, environment, created_at)
                VALUES
                (:id, :name, :instance_type, :vcpu, :ram_gb, :storage_gb, :workload_category,
                 :region, :status, :availability_tier, :hourly_cost, :environment, :created_at)
                """,
                row,
            )
            telemetry_rows = _generate_server_series(srv, timestamps, rng)
            conn.executemany(
                """
                INSERT INTO telemetry
                (server_id, timestamp, cpu_pct, ram_pct, ram_used_gb, network_in_mbps,
                 network_out_mbps, storage_pct, request_volume, hourly_cost)
                VALUES
                (:server_id, :timestamp, :cpu_pct, :ram_pct, :ram_used_gb, :network_in_mbps,
                 :network_out_mbps, :storage_pct, :request_volume, :hourly_cost)
                """,
                telemetry_rows,
            )


class SimulatedCloudProvider(CloudDataProvider):
    """SQLite-backed simulated cloud data provider."""

    @property
    def mode_label(self) -> str:
        return "SIMULATION MODE – Using Sample Cloud Data"

    @property
    def is_simulated(self) -> bool:
        return True

    def list_servers(
        self,
        workload_category: Optional[str] = None,
        server_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        query = "SELECT * FROM servers WHERE 1=1"
        params: List[Any] = []
        if workload_category and workload_category != "ALL":
            query += " AND workload_category = ?"
            params.append(workload_category)
        if server_id and server_id != "ALL":
            query += " AND id = ?"
            params.append(server_id)
        query += " ORDER BY id ASC"
        with db_session() as conn:
            return [dict(r) for r in conn.execute(query, params).fetchall()]

    def get_telemetry(
        self,
        days: int = 30,
        server_id: Optional[str] = None,
        workload_category: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        with db_session() as conn:
            max_ts_row = conn.execute("SELECT MAX(timestamp) AS max_ts FROM telemetry").fetchone()
            if not max_ts_row or not max_ts_row["max_ts"]:
                return []
            max_dt = datetime.strptime(max_ts_row["max_ts"], "%Y-%m-%dT%H:%M:%SZ")
            cutoff = (max_dt - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")

            query = """
                SELECT t.*, s.name AS server_name, s.workload_category, s.instance_type,
                       s.vcpu, s.ram_gb, s.availability_tier, s.status
                FROM telemetry t
                JOIN servers s ON s.id = t.server_id
                WHERE t.timestamp >= ?
            """
            params: List[Any] = [cutoff]
            if server_id and server_id != "ALL":
                query += " AND t.server_id = ?"
                params.append(server_id)
            if workload_category and workload_category != "ALL":
                query += " AND s.workload_category = ?"
                params.append(workload_category)
            query += " ORDER BY t.timestamp ASC"
            return [dict(r) for r in conn.execute(query, params).fetchall()]

    def get_telemetry_df(
        self,
        days: int = 30,
        server_id: Optional[str] = None,
        workload_category: Optional[str] = None,
    ) -> pd.DataFrame:
        rows = self.get_telemetry(days=days, server_id=server_id, workload_category=workload_category)
        if not rows:
            return pd.DataFrame()
        df = pd.DataFrame(rows)
        df["dt"] = pd.to_datetime(df["timestamp"])
        return df
