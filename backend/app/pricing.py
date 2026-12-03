"""Configurable sample instance catalog and pricing dataset.

Note: These are configurable simulated rates for demonstration purposes and do not
represent live AWS billing or guaranteed pricing.
"""

from typing import List, Dict, Any
from .database import db_session

DEFAULT_INSTANCE_CATALOG: List[Dict[str, Any]] = [
    {
        "instance_type": "sim.micro-1",
        "vcpu": 2,
        "ram_gb": 2.0,
        "hourly_rate": 0.022,
        "family": "General Purpose",
        "description": "Lightweight burstable compute for low-traffic services",
    },
    {
        "instance_type": "sim.small-2",
        "vcpu": 2,
        "ram_gb": 4.0,
        "hourly_rate": 0.045,
        "family": "General Purpose",
        "description": "Balanced entry compute for small APIs and staging",
    },
    {
        "instance_type": "sim.medium-4",
        "vcpu": 2,
        "ram_gb": 8.0,
        "hourly_rate": 0.090,
        "family": "General Purpose",
        "description": "Standard web and microservice node",
    },
    {
        "instance_type": "sim.large-8",
        "vcpu": 4,
        "ram_gb": 16.0,
        "hourly_rate": 0.180,
        "family": "General Purpose",
        "description": "Production application and API server",
    },
    {
        "instance_type": "sim.xlarge-16",
        "vcpu": 8,
        "ram_gb": 32.0,
        "hourly_rate": 0.360,
        "family": "General Purpose",
        "description": "High-throughput web/app cluster node",
    },
    {
        "instance_type": "sim.mem-large",
        "vcpu": 4,
        "ram_gb": 32.0,
        "hourly_rate": 0.255,
        "family": "Memory Optimized",
        "description": "In-memory cache, analytics, and database workloads",
    },
    {
        "instance_type": "sim.mem-xlarge",
        "vcpu": 8,
        "ram_gb": 64.0,
        "hourly_rate": 0.510,
        "family": "Memory Optimized",
        "description": "Large relational database and heavy data processing",
    },
    {
        "instance_type": "sim.comp-large",
        "vcpu": 8,
        "ram_gb": 16.0,
        "hourly_rate": 0.310,
        "family": "Compute Optimized",
        "description": "CPU-intensive batch workers and ML inference",
    },
]

HOURS_PER_MONTH = 730.0


def seed_catalog_if_empty() -> None:
    with db_session() as conn:
        count = conn.execute("SELECT COUNT(*) FROM instance_catalog").fetchone()[0]
        if count == 0:
            conn.executemany(
                """
                INSERT INTO instance_catalog
                (instance_type, vcpu, ram_gb, hourly_rate, family, description)
                VALUES (:instance_type, :vcpu, :ram_gb, :hourly_rate, :family, :description)
                """,
                DEFAULT_INSTANCE_CATALOG,
            )


def get_catalog() -> List[Dict[str, Any]]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM instance_catalog ORDER BY hourly_rate ASC"
        ).fetchall()
        return [dict(r) for r in rows]


def update_instance_rate(instance_type: str, new_hourly_rate: float) -> bool:
    with db_session() as conn:
        cur = conn.execute(
            "UPDATE instance_catalog SET hourly_rate = ? WHERE instance_type = ?",
            (round(new_hourly_rate, 4), instance_type),
        )
        if cur.rowcount == 0:
            return False
        # Propagate updated simulated hourly rate to matching servers and telemetry
        conn.execute(
            "UPDATE servers SET hourly_cost = ? WHERE instance_type = ?",
            (round(new_hourly_rate, 4), instance_type),
        )
        conn.execute(
            """
            UPDATE telemetry
            SET hourly_cost = ?
            WHERE server_id IN (SELECT id FROM servers WHERE instance_type = ?)
            """,
            (round(new_hourly_rate, 4), instance_type),
        )
        return True
