# Backend Test Evidence Fixtures (`backend/test-evidence`)

Small synthetic sample files used by backend parser and local pipeline checks. Contains no real case data.

## Files

| File | Description |
|---|---|
| `clean.txt` | Benign sample text file for baseline parser/agent checks. |
| `suspicious.txt` | Synthetic text containing review-indicator phrases for parser and communication-indicator tests. |
| `network_logs.log` | Sample log text for text/log parser checks. |
| `evidence-bundle.zip` | Small synthetic archive for bundle extraction tests. |

## Dependencies & Usage

- Used by tests under [`../tests/`](../tests/README.md) when testing parsers locally.
- Distinct from the top-level [`../../test-evidence/`](../../test-evidence/README.md) folder.
- No AI model code resides here.

## Status

- **Implementation status:** Static test fixtures.
- **Test status:** Exercised by parser tests (`test_parsers`, `test_parsers_standalone`).
