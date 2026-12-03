"""SQLite database setup and helper utilities for Smart Cloud Cost Guardian."""

import os
import shutil
import sqlite3
from pathlib import Path
from contextlib import contextmanager

BUNDLED_DB_PATH = Path(__file__).resolve().parent.parent / "cloud_guardian.db"


def _resolve_db_path() -> Path:
    """Use /tmp on read-only serverless environments (e.g. Vercel), otherwise local file."""
    if os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        tmp_db = Path("/tmp/cloud_guardian.db")
        if not tmp_db.exists() and BUNDLED_DB_PATH.exists():
            shutil.copy2(BUNDLED_DB_PATH, tmp_db)
        return tmp_db
    return BUNDLED_DB_PATH


DB_PATH = _resolve_db_path()


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    """Create tables if they do not exist."""
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS instance_catalog (
                instance_type TEXT PRIMARY KEY,
                vcpu INTEGER NOT NULL,
                ram_gb REAL NOT NULL,
                hourly_rate REAL NOT NULL,
                family TEXT NOT NULL,
                description TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS servers (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                instance_type TEXT NOT NULL,
                vcpu INTEGER NOT NULL,
                ram_gb REAL NOT NULL,
                storage_gb REAL NOT NULL,
                workload_category TEXT NOT NULL,
                region TEXT NOT NULL,
                status TEXT NOT NULL,
                availability_tier TEXT NOT NULL,
                hourly_cost REAL NOT NULL,
                environment TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS telemetry (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                server_id TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                cpu_pct REAL NOT NULL,
                ram_pct REAL NOT NULL,
                ram_used_gb REAL NOT NULL,
                network_in_mbps REAL NOT NULL,
                network_out_mbps REAL NOT NULL,
                storage_pct REAL NOT NULL,
                request_volume INTEGER NOT NULL,
                hourly_cost REAL NOT NULL,
                FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_telemetry_server_ts
                ON telemetry(server_id, timestamp);

            CREATE TABLE IF NOT EXISTS recommendations (
                id TEXT PRIMARY KEY,
                server_id TEXT NOT NULL,
                server_name TEXT NOT NULL,
                rec_type TEXT NOT NULL,
                current_config TEXT NOT NULL,
                suggested_config TEXT NOT NULL,
                observed_avg_cpu REAL NOT NULL,
                observed_avg_ram REAL NOT NULL,
                peak_cpu REAL NOT NULL,
                peak_ram REAL NOT NULL,
                predicted_cpu REAL NOT NULL,
                predicted_ram REAL NOT NULL,
                current_monthly_cost REAL NOT NULL,
                projected_monthly_cost REAL NOT NULL,
                estimated_monthly_savings REAL NOT NULL,
                estimated_yearly_savings REAL NOT NULL,
                reason TEXT NOT NULL,
                risk_considerations TEXT NOT NULL,
                confidence_score REAL NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                reviewed_by TEXT,
                reviewed_at TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS alerts (
                id TEXT PRIMARY KEY,
                server_id TEXT NOT NULL,
                server_name TEXT NOT NULL,
                severity TEXT NOT NULL,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                metric_value REAL,
                threshold_value REAL,
                timestamp TEXT NOT NULL,
                acknowledged INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS ml_predictions_cache (
                server_id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )
