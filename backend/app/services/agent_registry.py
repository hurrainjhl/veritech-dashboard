"""Canonical registry, model mapping, and live readiness diagnostics for all 8 agents."""

from typing import Any, Dict, List

from app.core.config import settings
from app.services.agents import (
    CommunicationAgent,
    EncryptedFileAgent,
    EntityAgent,
    FinancialAgent,
    LocationAgent,
    SteganographyAgent,
    TimelineAgent,
    VaultAppAgent,
)
from app.services.agents.communication_agent import get_cached_distilbert_status
from app.services.llm_service import llm_service
from app.services.ml_model_service import ml_model_service

AGENT_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "key": "entity",
        "class_name": "EntityAgent",
        "display_name": "Entity Extraction",
        "factory": EntityAgent,
        "uses_llm": True,
        "ml_model": None,
        "description": "Extracts people, IPs, emails, phones, wallets, URLs & locations",
    },
    {
        "key": "timeline",
        "class_name": "TimelineAgent",
        "display_name": "Timeline Reconstruction",
        "factory": TimelineAgent,
        "uses_llm": True,
        "ml_model": None,
        "description": "Extracts and orders evidence-backed timestamps",
    },
    {
        "key": "communication",
        "class_name": "CommunicationAgent",
        "display_name": "Communication Analysis",
        "factory": CommunicationAgent,
        "uses_llm": False,
        "ml_model": "distilbert-base-uncased-finetuned-sst-2-english",
        "description": "Literal threat indicators plus separate DistilBERT SST-2 sentiment",
    },
    {
        "key": "location",
        "class_name": "LocationAgent",
        "display_name": "Location Analysis",
        "factory": LocationAgent,
        "uses_llm": True,
        "ml_model": None,
        "description": "Extracts explicit place mentions and image EXIF GPS coordinates",
    },
    {
        "key": "financial",
        "class_name": "FinancialAgent",
        "display_name": "Financial Analysis",
        "factory": FinancialAgent,
        "uses_llm": True,
        "ml_model": None,
        "description": "Extracts transactions and evidence-backed anomalies",
    },
    {
        "key": "steganography",
        "class_name": "SteganographyAgent",
        "display_name": "Steganography Analysis",
        "factory": SteganographyAgent,
        "uses_llm": True,
        "ml_model": None,
        "description": "Reviews image-parser indicators only (requires image evidence)",
    },
    {
        "key": "encrypted_file",
        "class_name": "EncryptedFileAgent",
        "display_name": "Encrypted File Analysis",
        "factory": EncryptedFileAgent,
        "uses_llm": True,
        "ml_model": "encrypted_file_rf.pkl",
        "description": "Entropy/byte-frequency RF classifier plus optional LLM summary",
    },
    {
        "key": "vault_app",
        "class_name": "VaultAppAgent",
        "display_name": "Vault App Analysis",
        "factory": VaultAppAgent,
        "uses_llm": True,
        "ml_model": "vault_app_rf.pkl",
        "description": "Explicit vault-app indicators; RF classifier blocked pending 14-feature schema",
    },
]

DISPLAY_NAME_BY_KEY = {item["key"]: item["display_name"] for item in AGENT_DEFINITIONS}
KEY_BY_DISPLAY_NAME = {item["display_name"]: item["key"] for item in AGENT_DEFINITIONS}


def create_agents() -> Dict[str, Any]:
    """Instantiate all 8 registered evidence-analysis agents."""
    return {item["key"]: item["factory"]() for item in AGENT_DEFINITIONS}


def is_provider_unavailable_error(message: str) -> bool:
    """Distinguish external model/runtime unavailability from code or data failures."""
    text = (message or "").lower()
    markers = (
        "unable to connect to the local ollama service",
        "is not installed",
        "not available locally",
        "transformers lora inference is unavailable",
        "gated hugging face",
        "no text content to analyze",
    )
    return any(marker in text for marker in markers)


def classify_agent_execution_status(
    agent_key: str,
    agent_result: Dict[str, Any] | None,
    parsed_file_count: int,
) -> tuple[str, str]:
    """Map an agent execution dictionary to an accurate dashboard status + detail."""
    if not agent_result:
        return "unavailable", "No parsed evidence was available for this agent."

    findings = agent_result.get("findings")
    if agent_result.get("success"):
        if isinstance(findings, dict) and findings.get("applicable") is False:
            reason = str(findings.get("message") or "Not applicable to uploaded file type.")
            return "ready", f"Skipped for current evidence: {reason}"

        if isinstance(findings, dict) and findings.get("llm_error"):
            llm_err = str(findings["llm_error"])
            if agent_key == "encrypted_file":
                rf = findings.get("ml_file_classification") or {}
                rf_state = rf.get("prediction_status")
                if rf_state == "available":
                    return (
                        "completed",
                        f"ML file-class prediction completed; LLM summary unavailable ({llm_err}).",
                    )
            return "unavailable", f"Primary analysis incomplete: {llm_err}"

        if agent_key == "communication" and isinstance(findings, dict):
            bert = findings.get("sentiment_model") or {}
            if bert.get("status") != "available":
                reason = bert.get("reason") or bert.get("error") or "Sentiment model unavailable"
                return (
                    "completed",
                    f"Literal indicator scan completed; DistilBERT SST-2: {reason}",
                )
            return (
                "completed",
                f"Literal indicators + DistilBERT SST-2 ({bert.get('label')}) on {parsed_file_count} file(s).",
            )

        if agent_key == "vault_app" and isinstance(findings, dict):
            return (
                "completed",
                "LLM indicator check completed; vault_app_rf.pkl remains blocked pending 14-feature schema.",
            )

        return (
            "completed",
            f"Processed {parsed_file_count} parsed file(s) with configured local analysis.",
        )

    error_text = str(agent_result.get("error") or "Local analysis failed.")
    if is_provider_unavailable_error(error_text):
        return "unavailable", error_text
    return "failed", error_text


def inspect_agents_health() -> Dict[str, Any]:
    """Return real per-agent readiness diagnostics without fabricating inference."""
    llm_check = llm_service.check_provider_sync()
    bert_check = get_cached_distilbert_status()
    enc_rf = ml_model_service.metadata("encrypted_file_rf.pkl")
    vault_rf = ml_model_service.metadata("vault_app_rf.pkl")

    active_llm_label = (
        f"transformers_lora ({settings.BASE_MODEL_NAME})"
        if settings.LLM_PROVIDER.strip().lower() == "transformers_lora"
        else f"ollama ({settings.OLLAMA_MODEL})"
    )

    items: List[Dict[str, Any]] = []
    for meta in AGENT_DEFINITIONS:
        key = meta["key"]
        uses_llm = meta["uses_llm"]
        ml_model = meta["ml_model"]

        if key == "communication":
            status = "ready" if bert_check["status"] == "ready" else "unavailable"
            detail = (
                "Literal indicator rules ready; DistilBERT SST-2 sentiment cached locally."
                if status == "ready"
                else f"Literal indicator rules ready; DistilBERT unavailable ({bert_check.get('error')})."
            )
            assigned_model = f"indicator rules + {ml_model}"
        elif key == "encrypted_file":
            rf_ok = enc_rf["exists"] and enc_rf.get("usable")
            llm_ok = llm_check["status"] == "ready"
            if rf_ok and llm_ok:
                status = "ready"
                detail = "Random Forest (257 features) and local LLM ready."
            elif rf_ok:
                status = "ready"
                detail = (
                    f"Random Forest (257 features) ready; optional LLM summary unavailable "
                    f"({llm_check.get('error')})."
                )
            else:
                status = "unavailable"
                detail = enc_rf.get("error") or "encrypted_file_rf.pkl missing or unusable."
            assigned_model = f"encrypted_file_rf.pkl + {active_llm_label}"
        elif key == "vault_app":
            llm_ok = llm_check["status"] == "ready"
            if llm_ok:
                status = "ready"
                detail = (
                    "Local LLM ready; vault_app_rf.pkl blocked pending 14-feature training schema."
                )
            else:
                status = "unavailable"
                detail = (
                    f"LLM unavailable ({llm_check.get('error')}); "
                    "vault_app_rf.pkl blocked pending 14-feature training schema."
                )
            assigned_model = f"{active_llm_label} + vault_app_rf.pkl (schema-blocked)"
        else:
            status = llm_check["status"]
            detail = (
                f"Assigned local provider {active_llm_label} is ready."
                if status == "ready"
                else str(llm_check.get("error") or f"{active_llm_label} unavailable.")
            )
            assigned_model = active_llm_label

        items.append(
            {
                "key": key,
                "agent_name": meta["display_name"],
                "class_name": meta["class_name"],
                "assigned_model": assigned_model,
                "status": status,
                "details": detail,
                "uses_llm": uses_llm,
                "ml_model": ml_model,
            }
        )

    counts = {
        "total": len(items),
        "ready": sum(1 for item in items if item["status"] == "ready"),
        "unavailable": sum(1 for item in items if item["status"] == "unavailable"),
        "failed": sum(1 for item in items if item["status"] == "failed"),
    }
    return {
        "llm_provider": llm_check,
        "distilbert": bert_check,
        "counts": counts,
        "agents": items,
    }
