# Evidence analysis agents

The Celery evidence pipeline coordinates these 8 agents through `app.services.agent_registry`. Generative agents share `LLMService` (with fast 3s connect timeout); `CommunicationAgent` uses literal indicator rules plus a process-wide cached DistilBERT SST-2 model (reused across tasks without reloading). Agent outputs are leads for analyst review, not forensic conclusions.

| Agent | Main responsibility | Model/runtime notes | Live status |
|---|---|---|---|
| `EntityAgent` | Extract entities from parser output | Shared local generative provider | **UNAVAILABLE** when Ollama is offline / base weights absent |
| `TimelineAgent` | Identify and order evidence-backed events | Shared local generative provider | **UNAVAILABLE** when Ollama is offline / base weights absent |
| `CommunicationAgent` | Surface configured literal indicators and sentiment (supports `str`, `dict`, `list` JSON content) | Literal matching plus cached DistilBERT SST-2; no threat probability | **READY** / **COMPLETED** (real local inference verified) |
| `LocationAgent` | Extract location and coordinate evidence | Shared local generative provider and parsed metadata | **UNAVAILABLE** when Ollama is offline / base weights absent |
| `FinancialAgent` | Identify financial activity in evidence | Shared local generative provider | **UNAVAILABLE** when Ollama is offline / base weights absent |
| `SteganographyAgent` | Interpret image/parser indicators | Shared local generative provider; skipped cleanly (`ready`) on non-image files | **UNAVAILABLE** for images when LLM offline |
| `EncryptedFileAgent` | Report binary statistics and a file-class prediction | Local `encrypted_file_rf.pkl` (257 features) plus optional shared LLM; encryption remains `unconfirmed` | **READY** (RF verified); optional LLM summary unavailable when Ollama offline |
| `VaultAppAgent` | Report vault-app indicators and model availability | Shared local generative provider; `vault_app_rf.pkl` blocked pending 14-feature schema | **UNAVAILABLE** when LLM offline; RF schema-blocked |

`BaseAgent` provides shared validation, response construction, and local-provider calls. See root [AGENT_DIAGNOSTICS.md](../../../../AGENT_DIAGNOSTICS.md) for full Phase 7 root-cause diagnostics and test results.
