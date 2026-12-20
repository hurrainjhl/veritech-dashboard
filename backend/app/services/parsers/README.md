# Evidence parsers

The parser package detects common file types and converts supported evidence into structured data for the worker and agents. Parsers provide processing results, not independently verified forensic conclusions.

| Module | Responsibility | Current notes |
|---|---|---|
| `file_detector.py` | Determine MIME type and high-level category | Unidentified octet-stream data routes as `binary` |
| `text_parser.py` | Extract text and basic text statistics | Output is evidence input, not a model conclusion |
| `email_parser.py` | Parse message headers and bodies | Supplies communication text |
| `office_parser.py` | Extract supported office-document contents | Requires the configured document parser dependencies |
| `image_parser.py` | Extract image metadata and available text | Does not establish steganographic content |
| `encrypted_parser.py` | Calculate entropy, byte frequencies and statistical indicators | Does not claim unknown binary is encrypted based only on entropy |

## Binary-analysis contract

For unknown binary input, the parser returns measured entropy, byte frequencies, an entropy band and heuristic statistics. It uses `file_type=unknown_binary`, `encryption_status=unconfirmed`, and `confirmed_encrypted=null`. High entropy and a chi-square statistic are not proof of encryption, compression, maliciousness, or file type.

The EncryptedFileAgent's Random Forest expects byte frequencies for all values 0–255 followed by Shannon entropy. Its predicted class must not be presented as confirmed encryption or file identification. The model's class scores are uncalibrated.

## Validation

Run parser tests from `backend/`:

```powershell
.\venv\Scripts\python.exe -m unittest tests.test_parsers tests.test_parsers_standalone
```

The Windows environment may lack the native `libmagic` dependency; `FileDetector` then uses its documented fallback, which should be considered when interpreting file-type results.
