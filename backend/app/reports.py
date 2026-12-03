"""PDF Cloud Optimization Report Generator using ReportLab."""

import io
from datetime import datetime, timezone
from typing import List, Dict, Any
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

from .simulator_data import SimulatedCloudProvider
from .optimizer import list_recommendations, classify_server_health
from .ml_predictor import train_and_predict_server
from .pricing import HOURS_PER_MONTH


def build_optimization_pdf(provider: SimulatedCloudProvider) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
    )
    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0B132B")
    emerald = colors.HexColor("#059669")
    slate = colors.HexColor("#475569")
    light_bg = colors.HexColor("#F1F5F9")

    title_style = ParagraphStyle(
        "TitleStyle", parent=styles["Title"], textColor=navy, fontSize=20, spaceAfter=6
    )
    h2_style = ParagraphStyle(
        "H2Style", parent=styles["Heading2"], textColor=navy, fontSize=13, spaceBefore=14, spaceAfter=6
    )
    sub_style = ParagraphStyle(
        "SubStyle", parent=styles["Normal"], textColor=slate, fontSize=9.5, spaceAfter=10
    )
    body_style = ParagraphStyle(
        "BodyStyle", parent=styles["Normal"], fontSize=9.5, leading=13
    )

    servers = provider.list_servers()
    df = provider.get_telemetry_df(days=30)
    recs = list_recommendations()

    total_monthly = sum(s["hourly_cost"] * HOURS_PER_MONTH for s in servers)
    positive_recs = [r for r in recs if r["estimated_monthly_savings"] > 0]
    potential_savings = sum(r["estimated_monthly_savings"] for r in positive_recs)
    post_opt_cost = max(0.0, total_monthly - potential_savings)

    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    elements: List[Any] = [
        Paragraph("Smart Cloud Cost Guardian — Optimization Report", title_style),
        Paragraph(
            f"Generated: {now_str} | Mode: SIMULATION MODE – Using Sample Cloud Data",
            sub_style,
        ),
        Paragraph(
            "<i>Disclaimer: Cost figures and ML demand forecasts in this report are simulated "
            "estimates based on sample telemetry and configurable pricing rates, not live AWS billing.</i>",
            body_style,
        ),
        Spacer(1, 10),
    ]

    # 1. Executive Cost Summary
    elements.append(Paragraph("1. Executive Cost & Savings Summary", h2_style))
    summary_data = [
        ["Metric", "Simulated Value"],
        ["Total Active Servers", str(len(servers))],
        ["Estimated Current Monthly Spend", f"${total_monthly:,.2f} / mo"],
        ["Estimated Post-Optimization Spend", f"${post_opt_cost:,.2f} / mo"],
        ["Estimated Potential Monthly Savings", f"${potential_savings:,.2f} / mo"],
        ["Estimated Potential Annual Savings", f"${potential_savings * 12:,.2f} / yr"],
        [
            "Recommendations (Pending / Approved / Rejected)",
            f"{sum(1 for r in recs if r['status']=='pending')} / "
            f"{sum(1 for r in recs if r['status']=='approved')} / "
            f"{sum(1 for r in recs if r['status']=='rejected')}",
        ],
    ]
    t_sum = Table(summary_data, colWidths=[3.4 * inch, 3.6 * inch])
    t_sum.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), navy),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_bg]),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(t_sum)

    # 2. Server Utilization & ML Prediction Accuracy Summary
    elements.append(Paragraph("2. Server Utilization & AI Prediction Summary", h2_style))
    srv_rows = [["Server", "Instance", "Avg CPU", "Avg RAM", "Pred Peak CPU", "CPU R² / MAE", "Health Status"]]
    for s in servers:
        sdf = df[df["server_id"] == s["id"]]
        avg_cpu = float(sdf["cpu_pct"].mean()) if not sdf.empty else 0.0
        avg_ram = float(sdf["ram_pct"].mean()) if not sdf.empty else 0.0
        peak_cpu = float(sdf["cpu_pct"].quantile(0.98)) if not sdf.empty else 0.0
        peak_ram = float(sdf["ram_pct"].quantile(0.98)) if not sdf.empty else 0.0
        avg_req = float(sdf["request_volume"].mean()) if not sdf.empty else 0.0
        pred = train_and_predict_server(provider, s["id"])
        health = classify_server_health(
            s,
            {"avg_cpu": avg_cpu, "avg_ram": avg_ram, "peak_cpu": peak_cpu, "peak_ram": peak_ram, "avg_req": avg_req},
            pred["summary"],
        )
        srv_rows.append(
            [
                s["name"],
                s["instance_type"],
                f"{avg_cpu:.1f}%",
                f"{avg_ram:.1f}%",
                f"{pred['summary']['peak_predicted_cpu_pct']:.1f}%",
                f"{pred['metrics']['cpu_r2']:.2f} / {pred['metrics']['cpu_mae']:.1f}%",
                health,
            ]
        )

    t_srv = Table(
        srv_rows,
        colWidths=[1.45 * inch, 0.95 * inch, 0.65 * inch, 0.65 * inch, 0.85 * inch, 0.95 * inch, 1.5 * inch],
    )
    t_srv.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), navy),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_bg]),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(t_srv)

    # 3. Optimization Recommendations & Approval Status
    elements.append(Paragraph("3. Optimization Recommendations & Approval Queue", h2_style))
    rec_rows = [["Server", "Type", "Current -> Suggested", "Monthly Impact", "Status"]]
    for r in recs:
        impact = (
            f"Save ${r['estimated_monthly_savings']:.2f}/mo"
            if r["estimated_monthly_savings"] >= 0
            else f"+${abs(r['estimated_monthly_savings']):.2f}/mo"
        )
        rec_rows.append(
            [
                r["server_name"],
                r["rec_type"],
                f"{r['current_config']} -> {r['suggested_config']}",
                impact,
                r["status"].upper(),
            ]
        )
    t_rec = Table(
        rec_rows,
        colWidths=[1.35 * inch, 1.15 * inch, 2.55 * inch, 1.1 * inch, 0.85 * inch],
    )
    t_rec.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), emerald),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, light_bg]),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(t_rec)

    doc.build(elements)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
