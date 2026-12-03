"""Cloud Data Provider abstraction.

Provides a clean interface so live AWS CloudWatch / Cost Explorer integrations
can be plugged in later without rewriting the analytics, ML, or UI layers.
"""

from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional


class CloudDataProvider(ABC):
    """Abstract interface for cloud infrastructure telemetry and billing data."""

    @property
    @abstractmethod
    def mode_label(self) -> str:
        """Human-readable mode banner."""

    @property
    @abstractmethod
    def is_simulated(self) -> bool:
        """Whether the provider uses simulated sample data."""

    @abstractmethod
    def list_servers(
        self,
        workload_category: Optional[str] = None,
        server_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Return server inventory."""

    @abstractmethod
    def get_telemetry(
        self,
        days: int = 30,
        server_id: Optional[str] = None,
        workload_category: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Return hourly telemetry records filtered by date range, server, or workload."""
