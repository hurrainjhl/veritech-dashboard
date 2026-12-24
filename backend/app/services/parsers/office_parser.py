"""
Office Document Parser
Handles .docx, .xlsx, and .pptx files for forensic analysis.
Uses python-docx, openpyxl, and python-pptx to extract text, tables, and metadata.
"""

import logging
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from .transaction_extractor import extract_transaction_rows

logger = logging.getLogger(__name__)


class OfficeParser:
    """
    Parses Microsoft Office Open XML documents (.docx, .xlsx, .pptx).
    Extracts text content, structured tables/sheets/slides, and document metadata.
    """

    def __init__(self):
        logger.info("OfficeParser initialized")

    def parse(self, file_path: str) -> Dict[str, Any]:
        """
        Parse an Office document and extract forensic text & metadata.
        """
        try:
            path = Path(file_path)
            if not path.exists():
                return {"error": "File not found", "success": False}

            stat = path.stat()
            metadata = {
                "file_name": path.name,
                "file_size": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_ctime).isoformat(),
                "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            }

            if stat.st_size == 0:
                return {
                    "file_type": path.suffix.lstrip(".").lower() or "office",
                    "content": "",
                    "lines": [],
                    "metadata": metadata,
                    "error": "Empty file (0 bytes)",
                    "success": False,
                }

            ext = path.suffix.lstrip(".").lower()
            if ext == "docx":
                result = self._parse_docx(path)
            elif ext in ("xlsx", "xlsm"):
                result = self._parse_xlsx(path)
            elif ext == "pptx":
                result = self._parse_pptx(path)
            else:
                return {
                    "file_type": ext,
                    "metadata": metadata,
                    "error": f"Unsupported office format: .{ext}",
                    "success": False,
                }

            result["metadata"] = metadata
            result["success"] = True
            return result

        except Exception as e:
            logger.error(f"Error parsing office document {file_path}: {e}")
            return {
                "error": str(e),
                "success": False,
                "file_path": file_path,
            }

    def _parse_docx(self, path: Path) -> Dict[str, Any]:
        from docx import Document

        doc = Document(str(path))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]

        tables_text: List[str] = []
        tables_data: List[List[List[str]]] = []
        for table in doc.tables:
            rows_data: List[List[str]] = []
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells]
                rows_data.append(cells)
                if any(cells):
                    tables_text.append(" | ".join(cells))
            tables_data.append(rows_data)

        props = doc.core_properties
        doc_props = {
            "author": props.author,
            "title": props.title,
            "subject": props.subject,
            "created": props.created.isoformat() if props.created else None,
            "modified": props.modified.isoformat() if props.modified else None,
            "last_modified_by": props.last_modified_by,
        }

        all_lines = paragraphs + tables_text
        content = "\n".join(all_lines)

        return {
            "file_type": "docx",
            "content": content,
            "lines": all_lines,
            "line_count": len(all_lines),
            "paragraph_count": len(paragraphs),
            "table_count": len(tables_data),
            "tables": tables_data[:20],
            "document_properties": doc_props,
        }

    def _parse_xlsx(self, path: Path) -> Dict[str, Any]:
        import openpyxl

        wb = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
        try:
            sheets_summary: Dict[str, Any] = {}
            all_lines: List[str] = []
            structured_transactions: List[Dict[str, Any]] = []

            for sheet_name in wb.sheetnames:
                ws = wb[sheet_name]
                rows: List[List[str]] = []
                raw_rows: List[Dict[str, Any]] = []
                headers: Optional[List[str]] = None
                for row_idx, row in enumerate(ws.iter_rows(values_only=True)):
                    if row_idx >= 5000:
                        break
                    row_vals = [str(cell) if cell is not None else "" for cell in row]
                    if any(v.strip() for v in row_vals):
                        rows.append(row_vals)
                        all_lines.append(f"[{sheet_name}] " + " | ".join(v for v in row_vals if v.strip()))
                        if headers is None:
                            headers = [value.strip() or f"column_{idx + 1}" for idx, value in enumerate(row_vals)]
                        else:
                            padded = row_vals + [""] * max(0, len(headers) - len(row_vals))
                            raw_row = {headers[idx]: padded[idx] for idx in range(len(headers))}
                            raw_row["__source_row_number__"] = row_idx + 1
                            raw_rows.append(raw_row)

                if raw_rows:
                    for transaction in extract_transaction_rows(raw_rows, source_prefix=sheet_name, first_data_row=2):
                        transaction["source_sheet"] = sheet_name
                        structured_transactions.append(transaction)
                sheets_summary[sheet_name] = {
                    "row_count": len(rows),
                    "preview_rows": rows[:50],
                }

            props = wb.properties
            doc_props = {
                "creator": getattr(props, "creator", None),
                "title": getattr(props, "title", None),
                "created": props.created.isoformat() if getattr(props, "created", None) else None,
                "modified": props.modified.isoformat() if getattr(props, "modified", None) else None,
                "last_modified_by": getattr(props, "lastModifiedBy", None),
            }

            content = "\n".join(all_lines)
            return {
                "file_type": "xlsx",
                "content": content,
                "lines": all_lines,
                "line_count": len(all_lines),
                "sheet_names": list(wb.sheetnames),
                "sheets": sheets_summary,
                "transactions": structured_transactions,
                "document_properties": doc_props,
            }
        finally:
            wb.close()

    def _parse_pptx(self, path: Path) -> Dict[str, Any]:
        from pptx import Presentation

        prs = Presentation(str(path))
        slides_data: List[Dict[str, Any]] = []
        all_lines: List[str] = []

        for idx, slide in enumerate(prs.slides, start=1):
            slide_texts: List[str] = []
            for shape in slide.shapes:
                if getattr(shape, "has_text_frame", False):
                    txt = shape.text_frame.text.strip()
                    if txt:
                        slide_texts.append(txt)
                if getattr(shape, "has_table", False):
                    for row in shape.table.rows:
                        cells = [cell.text.strip() for cell in row.cells]
                        if any(cells):
                            slide_texts.append(" | ".join(cells))

            if getattr(slide, "has_notes_slide", False) and slide.notes_slide.notes_text_frame:
                notes = slide.notes_slide.notes_text_frame.text.strip()
                if notes:
                    slide_texts.append(f"[Notes] {notes}")

            slides_data.append({
                "slide_number": idx,
                "text": "\n".join(slide_texts),
            })
            for line in slide_texts:
                all_lines.append(f"[Slide {idx}] {line}")

        props = prs.core_properties
        doc_props = {
            "author": props.author,
            "title": props.title,
            "created": props.created.isoformat() if props.created else None,
            "modified": props.modified.isoformat() if props.modified else None,
            "last_modified_by": props.last_modified_by,
        }

        content = "\n".join(all_lines)
        return {
            "file_type": "pptx",
            "content": content,
            "lines": all_lines,
            "line_count": len(all_lines),
            "slide_count": len(slides_data),
            "slides": slides_data,
            "document_properties": doc_props,
        }
