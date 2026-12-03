"""Interactive What-If Workload Simulator.

Performs real capacity, utilization, instance-matching, and cost calculations
against the simulated server fleet and configurable pricing catalog.
"""

from typing import Dict, Any, List, Optional
from .pricing import get_catalog, HOURS_PER_MONTH
from .simulator_data import SimulatedCloudProvider

SCENARIO_PRESETS: Dict[str, Dict[str, Any]] = {
    "HIGH_DEMAND": {
        "label": "High Demand",
        "concurrent_users": 10000,
        "workload_multiplier": 2.0,
        "description": "Traffic surge (2.0x baseline) — evaluates capacity bottlenecks and scale-up needs.",
    },
    "NORMAL_DEMAND": {
        "label": "Normal Demand",
        "concurrent_users": 5000,
        "workload_multiplier": 1.0,
        "description": "Regular production workload (1.0x baseline) — maintains balanced capacity.",
    },
    "LOW_DEMAND": {
        "label": "Low Demand",
        "concurrent_users": 2000,
        "workload_multiplier": 0.4,
        "description": "Off-peak / reduced user traffic (0.4x baseline) — evaluates downsizing excess capacity.",
    },
}

BASELINE_USERS = 5000


def run_what_if_simulation(
    provider: SimulatedCloudProvider,
    scenario: str = "NORMAL_DEMAND",
    concurrent_users: Optional[int] = None,
    workload_multiplier: Optional[float] = None,
    server_id: Optional[str] = None,
) -> Dict[str, Any]:
    preset = SCENARIO_PRESETS.get(scenario, SCENARIO_PRESETS["NORMAL_DEMAND"])

    if concurrent_users is not None:
        users = max(100, min(50000, int(concurrent_users)))
        multiplier = round(users / BASELINE_USERS, 2)
    elif workload_multiplier is not None:
        multiplier = max(0.1, min(5.0, float(workload_multiplier)))
        users = int(round(BASELINE_USERS * multiplier))
    else:
        users = preset["concurrent_users"]
        multiplier = preset["workload_multiplier"]

    catalog = get_catalog()
    servers = provider.list_servers(
        server_id=server_id if server_id and server_id != "ALL" else None
    )
    df = provider.get_telemetry_df(
        days=7, server_id=server_id if server_id and server_id != "ALL" else None
    )

    server_results: List[Dict[str, Any]] = []
    total_current_monthly = 0.0
    total_simulated_monthly = 0.0

    for srv in servers:
        sid = srv["id"]
        sdf = df[df["server_id"] == sid]
        base_cpu = float(sdf["cpu_pct"].mean()) if not sdf.empty else 30.0
        base_ram = float(sdf["ram_pct"].mean()) if not sdf.empty else 40.0
        peak_cpu = float(sdf["cpu_pct"].quantile(0.95)) if not sdf.empty else base_cpu * 1.2
        peak_ram = float(sdf["ram_pct"].quantile(0.95)) if not sdf.empty else base_ram * 1.15

        # CPU scales nearly linearly with user traffic (with 10% OS floor);
        # RAM has a static OS/cache footprint (~35% of baseline) + traffic-proportional portion.
        os_cpu_floor = 2.0
        sim_cpu = min(99.5, os_cpu_floor + max(0.0, base_cpu - os_cpu_floor) * multiplier)
        sim_peak_cpu = min(99.5, os_cpu_floor + max(0.0, peak_cpu - os_cpu_floor) * multiplier)

        static_ram_pct = base_ram * 0.40
        dynamic_ram_pct = base_ram * 0.60 * multiplier
        sim_ram = min(98.5, static_ram_pct + dynamic_ram_pct)
        sim_peak_ram = min(98.5, (peak_ram * 0.40) + (peak_ram * 0.60 * multiplier))

        cur_vcpu = srv["vcpu"]
        cur_ram_gb = srv["ram_gb"]
        cur_monthly = round(srv["hourly_cost"] * HOURS_PER_MONTH, 2)

        # Required capacity to keep simulated peak <= 75%
        req_vcpu = (sim_peak_cpu / 100.0) * cur_vcpu / 0.75
        req_ram_gb = (sim_peak_ram / 100.0) * cur_ram_gb / 0.75

        # Find cheapest instance in catalog that satisfies required vCPU and RAM
        viable = [
            inst
            for inst in catalog
            if inst["vcpu"] >= req_vcpu and inst["ram_gb"] >= req_ram_gb
        ]
        if viable:
            recommended = min(viable, key=lambda i: i["hourly_rate"])
            rec_instances_count = 1
        else:
            # Need horizontal scaling on largest general/compute node
            largest = max(catalog, key=lambda i: i["vcpu"] + i["ram_gb"] / 4.0)
            rec_instances_count = max(
                2,
                int(
                    max(
                        (req_vcpu / largest["vcpu"]),
                        (req_ram_gb / largest["ram_gb"]),
                    )
                    + 0.99
                ),
            )
            recommended = largest

        sim_monthly = round(recommended["hourly_rate"] * rec_instances_count * HOURS_PER_MONTH, 2)
        cost_diff = round(sim_monthly - cur_monthly, 2)

        if rec_instances_count > 1:
            action = f"Scale Out ({rec_instances_count}x {recommended['instance_type']})"
            status_flag = "Scale Up Required"
        elif recommended["hourly_rate"] > srv["hourly_cost"]:
            action = f"Upgrade to {recommended['instance_type']}"
            status_flag = "Scale Up Required"
        elif recommended["hourly_rate"] < srv["hourly_cost"]:
            action = f"Rightsize to {recommended['instance_type']}"
            status_flag = "Optimization Opportunity"
        else:
            action = f"Maintain {srv['instance_type']}"
            status_flag = "Optimal"

        total_current_monthly += cur_monthly
        total_simulated_monthly += sim_monthly

        server_results.append(
            {
                "server_id": sid,
                "server_name": srv["name"],
                "workload_category": srv["workload_category"],
                "current_instance": srv["instance_type"],
                "current_cpu_pct": round(base_cpu, 1),
                "current_ram_pct": round(base_ram, 1),
                "simulated_cpu_pct": round(sim_cpu, 1),
                "simulated_ram_pct": round(sim_ram, 1),
                "simulated_peak_cpu_pct": round(sim_peak_cpu, 1),
                "simulated_peak_ram_pct": round(sim_peak_ram, 1),
                "recommended_instance": (
                    f"{rec_instances_count}x {recommended['instance_type']}"
                    if rec_instances_count > 1
                    else recommended["instance_type"]
                ),
                "recommended_action": action,
                "status_flag": status_flag,
                "current_monthly_cost": cur_monthly,
                "simulated_monthly_cost": sim_monthly,
                "cost_difference": cost_diff,
            }
        )

    total_diff = round(total_simulated_monthly - total_current_monthly, 2)
    return {
        "scenario": scenario,
        "concurrent_users": users,
        "workload_multiplier": multiplier,
        "summary": {
            "current_monthly_cost": round(total_current_monthly, 2),
            "simulated_monthly_cost": round(total_simulated_monthly, 2),
            "cost_difference": total_diff,
            "cost_difference_pct": round(
                (total_diff / total_current_monthly) * 100.0 if total_current_monthly else 0.0,
                1,
            ),
            "servers_needing_scale_up": sum(
                1 for r in server_results if r["status_flag"] == "Scale Up Required"
            ),
            "servers_with_savings": sum(
                1 for r in server_results if r["status_flag"] == "Optimization Opportunity"
            ),
        },
        "servers": server_results,
        "note": (
            "Simulated What-If estimates calculated from historical server baselines and "
            "the configurable sample pricing catalog."
        ),
    }
