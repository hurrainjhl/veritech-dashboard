import hashlib
import html
import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


def _safe_text(value: Any, fallback: str = "Not recorded") -> str:
    if value is None:
        return fallback
    if isinstance(value, (dict, list)):
        value = json.dumps(value, ensure_ascii=False, default=str)
    text = str(value).strip()
    return text if text else fallback


def _paragraph(value: Any, style: ParagraphStyle) -> Paragraph:
    escaped = html.escape(_safe_text(value)).replace("\n", "<br/>")
    return Paragraph(escaped, style)


class ReportService:
    """Create reproducible technical reports from backend-persisted case records.

    This service deliberately makes no legal-admissibility or expert-opinion claim.
    """

    @staticmethod
    def generate_report_files(
        report: Dict[str, Any],
        reports_storage_dir: str,
    ) -> Dict[str, Any]:
        report_id = str(report["report_id"])
        case_id = str(report["case"]["id"])
        safe_case_id = re.sub(r"[^A-Za-z0-9_-]", "_", case_id)
        report_dir = Path(reports_storage_dir).resolve() / safe_case_id
        report_dir.mkdir(parents=True, exist_ok=True)

        json_path = report_dir / f"report_{report_id}.json"
        pdf_path = report_dir / f"report_{report_id}.pdf"
        json_bytes = json.dumps(
            report,
            ensure_ascii=False,
            indent=2,
            sort_keys=True,
            default=str,
        ).encode("utf-8")
        json_hash = hashlib.sha256(json_bytes).hexdigest()

        json_temp = None
        pdf_temp = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="wb", dir=report_dir, prefix=".report-", suffix=".json", delete=False
            ) as handle:
                json_temp = Path(handle.name)
                handle.write(json_bytes)
                handle.flush()
                os.fsync(handle.fileno())

            with tempfile.NamedTemporaryFile(
                mode="wb", dir=report_dir, prefix=".report-", suffix=".pdf", delete=False
            ) as handle:
                pdf_temp = Path(handle.name)

            ReportService._build_pdf(report, str(pdf_temp))
            pdf_hash = hashlib.sha256(pdf_temp.read_bytes()).hexdigest()

            json_replaced = False
            pdf_replaced = False
            try:
                os.replace(json_temp, json_path)
                json_temp = None
                json_replaced = True
                os.replace(pdf_temp, pdf_path)
                pdf_temp = None
                pdf_replaced = True
            except Exception:
                if json_replaced:
                    json_path.unlink(missing_ok=True)
                if pdf_replaced:
                    pdf_path.unlink(missing_ok=True)
                raise

            return {
                "json_path": str(json_path),
                "pdf_path": str(pdf_path),
                "json_sha256": json_hash,
                "pdf_sha256": pdf_hash,
                "json_size_bytes": json_path.stat().st_size,
                "pdf_size_bytes": pdf_path.stat().st_size,
            }
        finally:
            for temporary in (json_temp, pdf_temp):
                if temporary is not None:
                    try:
                        temporary.unlink(missing_ok=True)
                    except OSError:
                        pass

    @staticmethod
    def _build_pdf(report: Dict[str, Any], output_path: str) -> None:
        styles = getSampleStyleSheet()
        title = ParagraphStyle(
            "VeritechTitle", parent=styles["Title"], fontName="Helvetica-Bold",
            fontSize=17, leading=21, alignment=TA_CENTER, textColor=colors.HexColor("#17243A"),
            spaceAfter=5,
        )
        subtitle = ParagraphStyle(
            "VeritechSubtitle", parent=styles["Normal"], fontSize=8, leading=11,
            alignment=TA_CENTER, textColor=colors.HexColor("#64748B"), spaceAfter=10,
        )
        heading = ParagraphStyle(
            "VeritechHeading", parent=styles["Heading2"], fontName="Helvetica-Bold",
            fontSize=11, leading=14, textColor=colors.HexColor("#17243A"),
            spaceBefore=10, spaceAfter=5, keepWithNext=True,
        )
        body = ParagraphStyle(
            "VeritechBody", parent=styles["BodyText"], fontName="Helvetica",
            fontSize=8, leading=11, textColor=colors.HexColor("#263449"), spaceAfter=3,
        )
        small = ParagraphStyle(
            "VeritechSmall", parent=body, fontSize=7, leading=9,
        )
        cell = ParagraphStyle(
            "VeritechCell", parent=small, wordWrap="CJK",
        )
        header_cell = ParagraphStyle(
            "VeritechHeader", parent=cell, fontName="Helvetica-Bold",
            textColor=colors.white,
        )

        story = [
            _paragraph("VERITECH — TECHNICAL FORENSIC REPORT", title),
            _paragraph(
                "PRELIMINARY TECHNICAL DOCUMENT · NOT A CERTIFICATION OF LEGAL ADMISSIBILITY",
                subtitle,
            ),
        ]

        case = report.get("case") or {}
        generated = report.get("generated_at", "Not recorded")
        story.append(_paragraph("Report reference: " + _safe_text(report.get("report_id")), body))
        story.append(_paragraph(
            "Version: " + _safe_text(report.get("report_version")) +
            " · Generated: " + _safe_text(generated) + " (UTC)",
            body,
        ))
        story.append(Spacer(1, 3 * mm))

        def add_section(label: str) -> None:
            story.append(_paragraph(label, heading))

        def add_table(headers, rows, widths):
            data = [[_paragraph(item, header_cell) for item in headers]]
            for row in rows:
                data.append([_paragraph(item, cell) for item in row])
            table = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
            table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#34445D")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F3F6FA")]),
            ]))
            story.append(table)

        add_section("1. Case information and examination scope")
        case_rows = [
            ["Case name", _safe_text(case.get("case_name"))],
            ["Case number", _safe_text(case.get("case_number"))],
            ["Case ID", _safe_text(case.get("id"))],
            ["Investigator", _safe_text(case.get("investigator"))],
            ["Case type / status", _safe_text(case.get("case_type")) + " / " + _safe_text(case.get("status"))],
            ["Priority / classification", _safe_text(case.get("priority")) + " / " + _safe_text(case.get("classification"))],
            ["Case created", _safe_text(case.get("created_at"))],
            ["Report scope", "Snapshot of case records persisted in VERITECH at report-generation time."],
        ]
        add_table(["Field", "Recorded value"], case_rows, [40 * mm, 134 * mm])

        add_section("2. Evidence inventory and integrity")
        evidence_rows = []
        for item in report.get("evidence_inventory", []):
            integrity = item.get("integrity_verification") or {}
            evidence_rows.append([
                _safe_text(item.get("original_filename")),
                _safe_text(item.get("evidence_id")),
                _safe_text(item.get("file_size_bytes")),
                _safe_text(item.get("sha256_hash")),
                _safe_text(item.get("validation_status")),
                _safe_text(item.get("analysis_status")),
                _safe_text(integrity.get("status")),
            ])
        if evidence_rows:
            add_table(
                ["Original filename", "Evidence ID", "Bytes", "SHA-256", "Validation", "Analysis", "Recheck"],
                evidence_rows,
                [33 * mm, 20 * mm, 12 * mm, 38 * mm, 22 * mm, 22 * mm, 20 * mm],
            )
        else:
            story.append(_paragraph("No evidence records were found in the case database.", body))

        story.append(_paragraph(
            "A matching SHA-256 recheck confirms that the stored file currently matches the hash "
            "recorded at ingestion. It does not, by itself, prove the device acquisition process, "
            "the source device's condition, or who created the file.",
            small,
        ))

        findings = report.get("findings") or {}
        add_section("3. Technical findings — extracted entities")
        entity_rows = [
            [
                _safe_text(item.get("name")),
                _safe_text(item.get("type")),
                _safe_text(item.get("source_file")),
                _safe_text(item.get("evidence_id")),
            ]
            for item in findings.get("entities", [])
        ]
        if entity_rows:
            add_table(["Entity / value", "Type", "Source file", "Evidence ID"], entity_rows,
                      [45 * mm, 23 * mm, 60 * mm, 46 * mm])
        else:
            story.append(_paragraph("No parser-backed entity records are available for this case.", body))

        add_section("4. Evidence chronology")
        timeline_rows = [
            [
                _safe_text(item.get("timestamp")),
                _safe_text(item.get("event_type")),
                _safe_text(item.get("description")),
                _safe_text(item.get("source_file")),
            ]
            for item in findings.get("timeline_events", [])
        ]
        if timeline_rows:
            add_table(["Original timestamp", "Event type", "Description", "Source file"],
                      timeline_rows, [34 * mm, 22 * mm, 70 * mm, 48 * mm])
        else:
            story.append(_paragraph("No parser-backed timeline events are available for this case.", body))
        story.append(_paragraph(
            "Timestamps are retained as recorded by the parser. A timestamp without an explicit "
            "timezone is not silently assumed to be PKT or UTC.",
            small,
        ))

        add_section("5. Agent execution and analysis records")
        agent_rows = [
            [_safe_text(item.get("agent_name")), _safe_text(item.get("status")),
             _safe_text(item.get("details")), _safe_text(item.get("updated_at"))]
            for item in report.get("agent_execution", [])
        ]
        if agent_rows:
            add_table(["Agent", "Status", "Details", "Last updated"], agent_rows,
                      [36 * mm, 22 * mm, 70 * mm, 46 * mm])
        else:
            story.append(_paragraph("No per-case agent execution records are available.", body))

        for summary in findings.get("summaries", []):
            text = summary.get("summary") or summary.get("executive_summary") or summary.get("message")
            if text:
                story.append(_paragraph("Evidence summary — " + _safe_text(summary.get("original_filename")), body))
                story.append(_paragraph(text, body))

        add_section("6. Agent findings by evidence")
        agent_findings = findings.get("agent_findings", [])
        if agent_findings:
            for item in agent_findings:
                source_file = item.get("source_file")
                source_label = " · Source artifact: " + _safe_text(source_file) if source_file else ""
                story.append(_paragraph(
                    _safe_text(item.get("agent")) + " · " +
                    _safe_text(item.get("original_filename")) + source_label + " · " +
                    "Evidence ID: " + _safe_text(item.get("evidence_id")),
                    body,
                ))
                story.append(_paragraph(
                    "Status: " + _safe_text(item.get("status")) +
                    " · Summary: " + _safe_text(item.get("summary")),
                    small,
                ))
                if item.get("findings"):
                    findings_text = _safe_text(item.get("findings"))
                    story.append(_paragraph("Structured findings: " + findings_text[:4000], small))
                    if len(findings_text) > 4000:
                        story.append(_paragraph(
                            "Structured findings were shortened in this PDF section; the complete per-file findings remain in the JSON report.",
                            small,
                        ))
        else:
            story.append(_paragraph("No structured per-evidence agent findings are available.", body))

        add_section("7. Audit and processing history")
        audit_rows = [
            [_safe_text(item.get("timestamp")), _safe_text(item.get("action")),
             _safe_text(item.get("user_id")), _safe_text(item.get("details"))]
            for item in report.get("audit_history", [])
        ]
        if audit_rows:
            add_table(["Timestamp (UTC where offset supplied)", "Action", "User ID", "Recorded details"],
                      audit_rows, [35 * mm, 28 * mm, 25 * mm, 86 * mm])
        else:
            story.append(_paragraph("No audit events are recorded for this case.", body))

        add_section("8. Examination environment and provenance")
        environment = report.get("examination_environment") or {}
        for key, value in environment.items():
            story.append(_paragraph(_safe_text(key) + ": " + _safe_text(value), body))

        add_section("9. Limitations and unresolved items")
        for limitation in report.get("limitations", []):
            story.append(_paragraph("• " + _safe_text(limitation), body))

        add_section("10. Analyst notes")
        notes = report.get("analyst_notes", [])
        if notes:
            for note in notes:
                story.append(_paragraph(
                    _safe_text(note.get("author")) + " · " + _safe_text(note.get("created_at")),
                    small,
                ))
                story.append(_paragraph(note.get("content"), body))
        else:
            story.append(_paragraph("No analyst notes are recorded for this case.", body))

        add_section("11. Technical conclusion")
        story.append(_paragraph(
            "This document is a generated snapshot of the records available to VERITECH at the "
            "stated generation time. It does not independently establish authorship, identity, "
            "intent, physical presence, authenticity of the source device, or legal admissibility. "
            "Interpretation and any expert opinion require examination of the original evidence, "
            "the complete acquisition and custody record, and review by a qualified examiner.",
            body,
        ))
        story.append(Spacer(1, 5 * mm))
        story.append(_paragraph(
            "JSON manifest SHA-256: " + _safe_text(report.get("manifest_sha256"), "Recorded separately in report receipt."),
            small,
        ))

        def footer(canvas, document):
            canvas.saveState()
            canvas.setStrokeColor(colors.HexColor("#CBD5E1"))
            canvas.line(18 * mm, 14 * mm, 192 * mm, 14 * mm)
            canvas.setFont("Helvetica", 7)
            canvas.setFillColor(colors.HexColor("#64748B"))
            canvas.drawString(18 * mm, 9 * mm, "VERITECH · Technical report · Preliminary")
            canvas.drawRightString(192 * mm, 9 * mm, f"Page {document.page}")
            canvas.restoreState()

        document = SimpleDocTemplate(
            output_path, pagesize=A4,
            rightMargin=18 * mm, leftMargin=18 * mm,
            topMargin=17 * mm, bottomMargin=20 * mm,
            title="VERITECH Technical Forensic Report",
            author="VERITECH",
        )
        document.build(story, onFirstPage=footer, onLaterPages=footer)


report_service = ReportService()
