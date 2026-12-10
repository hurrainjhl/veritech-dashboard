import os
import json
from datetime import datetime, timezone
from typing import Dict, Any
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors
from app.core.config import settings


class ReportService:
    """
    Forensic Report Generation Service.
    Produces preliminary case analysis reports in both structured JSON and court-admissible PDF format.
    """

    @staticmethod
    def generate_json_report(case_id: str, case_name: str, analysis_data: Dict[str, Any]) -> str:
        """
        Saves a structured JSON report.
        """
        report_filename = f"report_{case_id}_{int(datetime.now(timezone.utc).timestamp())}.json"
        report_path = os.path.join(settings.REPORTS_STORAGE_DIR, report_filename)

        report_content = {
            "metadata": {
                "system": "VERITECH Local AI Forensic Analyst",
                "case_id": case_id,
                "case_name": case_name,
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "classification": "LAW ENFORCEMENT SENSITIVE",
            },
            "findings": analysis_data,
        }

        with open(report_path, "w", encoding="utf-8") as f:
            json.dump(report_content, f, indent=2)

        return report_path

    @staticmethod
    def generate_pdf_report(case_id: str, case_name: str, investigator: str, analysis_data: Dict[str, Any]) -> str:
        """
        Generates a preliminary forensic summary PDF report using ReportLab.
        """
        report_filename = f"forensic_report_{case_id}_{int(datetime.now(timezone.utc).timestamp())}.pdf"
        report_path = os.path.join(settings.REPORTS_STORAGE_DIR, report_filename)

        doc = SimpleDocTemplate(
            report_path,
            pagesize=letter,
            rightMargin=54,
            leftMargin=54,
            topMargin=54,
            bottomMargin=54,
        )

        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            "TitleStyle",
            parent=styles["Heading1"],
            fontSize=22,
            leading=26,
            textColor=colors.HexColor("#0f172a"),
            spaceAfter=12,
        )
        heading2_style = ParagraphStyle(
            "Heading2Style",
            parent=styles["Heading2"],
            fontSize=14,
            leading=18,
            textColor=colors.HexColor("#1e293b"),
            spaceBefore=14,
            spaceAfter=6,
        )
        body_style = ParagraphStyle(
            "BodyStyle",
            parent=styles["Normal"],
            fontSize=10,
            leading=14,
            textColor=colors.HexColor("#334155"),
        )

        story = []

        # Header Title
        story.append(Paragraph("VERITECH FORENSIC SUMMARY REPORT", title_style))
        story.append(Paragraph("<b>CONFIDENTIAL // LAW ENFORCEMENT SENSITIVE</b>", body_style))
        story.append(Spacer(1, 12))

        # Case Metadata Table
        meta_data = [
            ["Case ID:", case_id, "Generated:", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")],
            ["Case Name:", case_name, "Lead Investigator:", investigator],
        ]
        meta_table = Table(meta_data, colWidths=[90, 160, 110, 140])
        meta_table.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fafc")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0f172a")),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
            ])
        )
        story.append(meta_table)
        story.append(Spacer(1, 16))

        # Executive Summary
        story.append(Paragraph("1. Executive Summary", heading2_style))
        summary_text = analysis_data.get("summary", "Analysis completed. Relevant digital artifacts and associations extracted.")
        story.append(Paragraph(summary_text, body_style))
        story.append(Spacer(1, 12))

        # Extracted Entities Section
        story.append(Paragraph("2. Extracted Entities & Artifacts", heading2_style))
        entities = analysis_data.get("entities", [])
        if entities:
            ent_rows = [["Entity ID", "Name / Identifier", "Type", "Key Properties"]]
            for ent in entities[:10]:
                props_summary = ", ".join(f"{k}:{v}" for k, v in ent.get("properties", {}).items())[:40]
                ent_rows.append([ent.get("id", ""), ent.get("name", ""), ent.get("type", "").capitalize(), props_summary])
            ent_table = Table(ent_rows, colWidths=[90, 150, 90, 170])
            ent_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0284c7")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ])
            )
            story.append(ent_table)
        else:
            story.append(Paragraph("No entities catalogued.", body_style))
        story.append(Spacer(1, 14))

        # Timeline Section
        story.append(Paragraph("3. Chronological Reconstruction", heading2_style))
        timeline = analysis_data.get("timeline", [])
        if timeline:
            time_rows = [["Timestamp", "Event Type", "Description"]]
            for ev in timeline[:8]:
                time_rows.append([str(ev.get("timestamp", ""))[:19], ev.get("event_type", ""), ev.get("description", "")[:60]])
            time_table = Table(time_rows, colWidths=[120, 110, 270])
            time_table.setStyle(
                TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#334155")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
                ])
            )
            story.append(time_table)
        else:
            story.append(Paragraph("No timeline events logged.", body_style))

        # Build document
        try:
            doc.build(story)
        except Exception as e:
            print(f"[ReportService] Error generating PDF: {e}")

        return report_path


report_service = ReportService()
