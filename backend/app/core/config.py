import os
import secrets
from typing import List, Optional, Union
from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # App Settings
    PROJECT_NAME: str = "VERITECH Local AI Forensic Analyst"
    ENVIRONMENT: str = "development"
    API_V1_STR: str = "/api"

    # Security & JWT
    SECRET_KEY: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # CORS
    ALLOWED_ORIGINS: Union[str, List[str]] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
    ]

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, list):
            return v
        return []

    @field_validator("HF_TOKEN", mode="before")
    @classmethod
    def empty_hf_token_is_unset(cls, value):
        if value is None or not str(value).strip():
            return None
        return value

    # PostgreSQL Database
    DATABASE_URL: str = "postgresql+asyncpg://veritech:veritech_secret@localhost:5432/veritech_db"

    # Celery & Redis
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/0"

    # Neo4j Graph Database
    NEO4J_URI: str = "bolt://localhost:7687"
    NEO4J_USER: str = "neo4j"
    NEO4J_PASSWORD: str = "veritech_graph_secret"
    NEO4J_DATABASE: str = "neo4j"

    # Evidence & Report Storage
    EVIDENCE_STORAGE_DIR: str = "./storage/evidence"
    REPORTS_STORAGE_DIR: str = "./storage/reports"

    # Local-only Ollama inference
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    # Explicit opt-in for the isolated Docker worker to reach host Ollama.
    OLLAMA_ALLOW_DOCKER_HOST: bool = False
    OLLAMA_MODEL: str = "llama3.1:8b"
    OLLAMA_AUTO_PULL: bool = False
    OLLAMA_PULL_TIMEOUT_SECONDS: float = 1800.0
    OLLAMA_TIMEOUT_SECONDS: float = 120.0
    OLLAMA_NUM_PREDICT: int = 1024
    LLM_MAX_INPUT_CHARS: int = 16000
    LLM_PROVIDER: str = "ollama"

    # Local ML model artifacts
    LOCAL_ML_MODELS_DIR: str = "./app/models"
    ENCRYPTED_FILE_RF_SCHEMA: str = ""
    VAULT_APP_RF_SCHEMA: str = ""
    LORA_ADAPTER_PATH: str = "./app/models/ollama-3.1"
    BASE_MODEL_NAME: str = "meta-llama/Llama-3.1-8B"
    HF_TOKEN: Optional[SecretStr] = None
    LORA_LOCAL_FILES_ONLY: bool = True
    LORA_MAX_INPUT_TOKENS: int = 8192

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()

# Ensure critical storage directories exist
os.makedirs(settings.EVIDENCE_STORAGE_DIR, exist_ok=True)
os.makedirs(settings.REPORTS_STORAGE_DIR, exist_ok=True)
