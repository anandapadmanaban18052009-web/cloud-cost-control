"""AI Cloud Cost Assistant.

Answers natural-language questions using the application's live monitoring
data, Scikit-learn predictions, optimization recommendations, alerts, and
What-If simulation calculations.
"""

from typing import Dict, Any, List
import re

from .simulator_data import SimulatedCloudProvider
from .optimizer import list_recommendations, classify_server_health
from .alerts import list_alerts
from .ml_predictor import train_and_predict_server
from .whatif import run_what_if_simulation
from .pricing import HOURS_PER_MONTH


def answer_cost_question(
    provider: SimulatedCloudProvider,
    question: str,
) -> Dict[str, Any]:
    q = question.strip().lower()
    servers = provider.list_servers()
    df = provider.get_telemetry_df(days=30)
    recs = list_recommendations()
    alerts = list_alerts()

    total_monthly = sum(s["hourly_cost"] * HOURS_PER_MONTH for s in servers)
    positive_recs = [r for r in recs if r["estimated_monthly_savings"] > 0]
    total_monthly_savings = sum(r["estimated_monthly_savings"] for r in positive_recs)
    pending_recs = [r for r in recs if r["status"] == "pending"]
    approved_recs = [r for r in recs if r["status"] == "approved"]

    # Compute per-server stats
    server_stats: List[Dict[str, Any]] = []
    for s in servers:
        sdf = df[df["server_id"] == s["id"]]
        if sdf.empty:
            continue
        pred = train_and_predict_server(provider, s["id"])
        stats = {
            "avg_cpu": float(sdf["cpu_pct"].mean()),
            "avg_ram": float(sdf["ram_pct"].mean()),
            "peak_cpu": float(sdf["cpu_pct"].quantile(0.98)),
            "peak_ram": float(sdf["ram_pct"].quantile(0.98)),
            "avg_req": float(sdf["request_volume"].mean()),
        }
        health = classify_server_health(s, stats, pred["summary"])
        server_stats.append(
            {
                **s,
                **stats,
                "health": health,
                "monthly_cost": round(s["hourly_cost"] * HOURS_PER_MONTH, 2),
                "pred": pred,
            }
        )

    # 1. Savings / how much can I save
    if any(k in q for k in ["save", "saving", "reduce cost", "cut cost", "optimize"]):
        lines = [
            f"Based on current simulated telemetry and ML forecasts, your fleet's estimated monthly spend is **${total_monthly:,.2f}/mo**.",
            f"You have **{len(positive_recs)} cost-saving recommendations** totaling **${total_monthly_savings:,.2f}/mo** (**${total_monthly_savings * 12:,.2f}/yr** in simulated savings):",
        ]
        for r in positive_recs:
            lines.append(
                f"- **{r['server_name']}** ({r['rec_type']}): {r['current_config']} -> {r['suggested_config']} "
                f"(saves **${r['estimated_monthly_savings']:.2f}/mo**, status: `{r['status']}`)."
            )
        if not positive_recs:
            lines.append("No active cost-reduction recommendations are currently pending.")
        return {
            "answer": "\n".join(lines),
            "sources": ["Optimization Engine", "Pricing Catalog", "30-Day Telemetry"],
            "suggested_followups": [
                "Why is the system recommending a smaller server?",
                "Which resources need attention?",
            ],
        }

    # 2. Why is cloud cost increasing / spending breakdown
    if any(k in q for k in ["increasing", "spend", "expensive", "highest cost", "cost driver", "why is my cloud cost"]):
        sorted_by_cost = sorted(server_stats, key=lambda x: x["monthly_cost"], reverse=True)
        top3 = sorted_by_cost[:3]
        high_util = [s for s in server_stats if s["health"] == "High Utilization"]
        over_prov = [s for s in server_stats if s["health"] in ("Over-Provisioned", "Potentially Idle")]
        lines = [
            f"Your current simulated monthly run-rate is **${total_monthly:,.2f}/mo** across {len(servers)} active servers.",
            "Top cost drivers right now:",
        ]
        for s in top3:
            lines.append(
                f"- **{s['name']}** ({s['workload_category']}): **${s['monthly_cost']:.2f}/mo** "
                f"({s['instance_type']}, avg CPU {s['avg_cpu']:.1f}%, avg RAM {s['avg_ram']:.1f}%, status: {s['health']})."
            )
        if over_prov:
            waste = sum(r["estimated_monthly_savings"] for r in positive_recs)
            lines.append(
                f"\nAdditionally, **{len(over_prov)} server(s)** are over-provisioned or potentially idle, "
                f"contributing **${waste:.2f}/mo** in avoidable simulated spend."
            )
        if high_util:
            lines.append(
                f"Meanwhile, **{', '.join(s['name'] for s in high_util)}** is experiencing growing traffic/load, "
                "which may require capacity expansion."
            )
        return {
            "answer": "\n".join(lines),
            "sources": ["Cost Analysis", "Telemetry Trends", "Server Inventory"],
            "suggested_followups": [
                "How much could I potentially save?",
                "Which server is underutilized?",
            ],
        }

    # 3. Underutilized / idle servers
    if any(k in q for k in ["underutilized", "idle", "unused", "waste", "low usage"]):
        idle_or_over = [
            s for s in server_stats if s["health"] in ("Potentially Idle", "Over-Provisioned", "Low Utilization")
        ]
        mem_bound = [s for s in server_stats if s["health"] == "Healthy (Memory-Bound)"]
        lines = []
        if idle_or_over:
            lines.append(f"I identified **{len(idle_or_over)} underutilized / over-provisioned server(s)**:")
            for s in idle_or_over:
                lines.append(
                    f"- **{s['name']}** (`{s['health']}`): avg CPU **{s['avg_cpu']:.1f}%**, "
                    f"avg RAM **{s['avg_ram']:.1f}%**, peak CPU **{s['peak_cpu']:.1f}%**, "
                    f"cost **${s['monthly_cost']:.2f}/mo**."
                )
        else:
            lines.append("All servers are currently well-utilized relative to their allocated capacity.")
        if mem_bound:
            lines.append(
                "\nNote on multi-factor analysis: "
                + ", ".join(
                    f"**{s['name']}** (CPU {s['avg_cpu']:.1f}% but RAM {s['avg_ram']:.1f}%)"
                    for s in mem_bound
                )
                + " is **not** flagged as underutilized because it is memory-bound."
            )
        return {
            "answer": "\n".join(lines),
            "sources": ["Multi-Factor Resource Classifier", "30-Day Telemetry"],
            "suggested_followups": [
                "How much could I potentially save?",
                "What happens if user demand increases?",
            ],
        }

    # 4. Why smaller server / rightsizing explanation
    if any(k in q for k in ["smaller", "rightsize", "rightsizing", "recommend", "why"]):
        rightsize_recs = [r for r in recs if r["rec_type"] == "Rightsizing"]
        if rightsize_recs:
            lines = ["Here is why the Optimization Engine recommends smaller configurations:"]
            for r in rightsize_recs:
                lines.append(
                    f"- **{r['server_name']}**: Currently `{r['current_config']}`. "
                    f"Observed avg CPU is **{r['observed_avg_cpu']}%** (peak **{r['peak_cpu']}%**) and "
                    f"avg RAM is **{r['observed_avg_ram']}%** (peak **{r['peak_ram']}%**). "
                    f"ML predicts **{r['predicted_cpu']}%** CPU and **{r['predicted_ram']}%** RAM. "
                    f"Moving to `{r['suggested_config']}` retains >=28% peak headroom while saving **${r['estimated_monthly_savings']:.2f}/mo**."
                )
        else:
            lines = ["There are currently no rightsizing recommendations; all servers match their workload peaks."]
        return {
            "answer": "\n".join(lines),
            "sources": ["Optimization Engine", "Scikit-learn RandomForest Forecast"],
            "suggested_followups": [
                "Which resources need attention?",
                "How much could I potentially save?",
            ],
        }

    # 5. What happens if user demand increases / what-if
    if any(k in q for k in ["demand increase", "traffic", "spike", "what if", "what-if", "scale", "more users"]):
        sim = run_what_if_simulation(provider, scenario="HIGH_DEMAND")
        s_sum = sim["summary"]
        scale_servers = [s for s in sim["servers"] if s["status_flag"] == "Scale Up Required"]
        lines = [
            f"Simulating **High Demand (2.0x workload / {sim['concurrent_users']:,} concurrent users)**:",
            f"- Projected fleet cost would change from **${s_sum['current_monthly_cost']:,.2f}/mo** to **${s_sum['simulated_monthly_cost']:,.2f}/mo** ({s_sum['cost_difference']:+,.2f}/mo).",
            f"- **{len(scale_servers)} server(s)** would require capacity expansion to stay under the 75% peak utilization threshold:",
        ]
        for s in scale_servers[:4]:
            lines.append(
                f"  - **{s['server_name']}**: projected CPU **{s['simulated_cpu_pct']}%**, RAM **{s['simulated_ram_pct']}%** -> `{s['recommended_action']}`."
            )
        return {
            "answer": "\n".join(lines),
            "sources": ["What-If Simulator Engine", "Instance Catalog"],
            "suggested_followups": [
                "Which resources need attention?",
                "How much could I potentially save?",
            ],
        }

    # 6. Which resources need attention / alerts / health
    if any(k in q for k in ["attention", "alert", "critical", "warning", "issue", "problem", "status"]):
        crit = [a for a in alerts if a["severity"] == "Critical"]
        warn = [a for a in alerts if a["severity"] == "Warning"]
        lines = [
            f"There are currently **{len(alerts)} active alerts** ({len(crit)} Critical, {len(warn)} Warning) and **{len(pending_recs)} pending recommendations** ({len(approved_recs)} approved):",
        ]
        for a in alerts[:5]:
            lines.append(f"- **[{a['severity']}] {a['title']}**: {a['message']}")
        return {
            "answer": "\n".join(lines),
            "sources": ["Smart Alert System", "Approval Queue"],
            "suggested_followups": [
                "How much could I potentially save?",
                "What happens if user demand increases?",
            ],
        }

    # Fallback: concise live fleet summary
    return {
        "answer": (
            f"**Smart Cloud Cost Guardian (Simulation Mode)** is currently monitoring **{len(servers)} servers** "
            f"at an estimated run-rate of **${total_monthly:,.2f}/mo**.\n"
            f"- **Potential Monthly Savings**: ${total_monthly_savings:,.2f}/mo across {len(positive_recs)} recommendations\n"
            f"- **Active Alerts**: {len(alerts)} total ({sum(1 for a in alerts if a['severity']=='Critical')} Critical)\n"
            f"- **Pending Approvals**: {len(pending_recs)} | **Approved**: {len(approved_recs)}\n\n"
            "Ask me about cost drivers, underutilized servers, rightsizing rationale, demand spikes, or active alerts!"
        ),
        "sources": ["Live Fleet Summary"],
        "suggested_followups": [
            "Why is my cloud cost increasing?",
            "Which server is underutilized?",
            "How much could I potentially save?",
            "What happens if user demand increases?",
        ],
    }
