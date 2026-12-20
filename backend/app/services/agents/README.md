# Evidence analysis agents

The Celery evidence pipeline coordinates these agents. Generative agents share `LLMService`; use requires the selected local provider to be installed and available. Agent outputs are leads for analyst review, not forensic conclusions.

| Agent | Main responsibility | Model/runtime notes |
|---|---|---|
| `EntityAgent` | Extract entities from parser output | Shared local generative provider |
| `TimelineAgent` | Identify and order evidence-backed events | Shared local generative provider |
| `CommunicationAgent` | Surface configured literal indicators and sentiment | Literal matching plus optional DistilBERT SST-2; no threat probability or generative threat conclusion |
| `LocationAgent` | Extract location and coordinate evidence | Shared local generative provider and parsed metadata |
| `FinancialAgent` | Identify financial activity in evidence | Shared local generative provider |
| `SteganographyAgent` | Interpret image/parser indicators | Shared local generative provider; not a steganography decoder |
| `EncryptedFileAgent` | Report binary statistics and a file-class prediction | Local Random Forest plus optional shared LLM; encryption remains unconfirmed |
| `VaultAppAgent` | Report vault-app indicators and model availability | Shared local generative provider; Random Forest prediction is blocked until its 14-feature training schema is recovered |

`BaseAgent` provides shared validation, response construction, and local-provider calls. The CommunicationAgent's SST-2 class score is uncalibrated sentiment output and is not threat likelihood.
