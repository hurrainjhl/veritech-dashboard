# Phase 1 — Universal Evidence Upload and Identification

**Status:** IN PROGRESS  
**Baseline:** Phase 0 audit  
**Scope rule:** Establish a trustworthy ingestion and identification contract. Do not attempt broad parser rewrites in this phase.

## Objective

An authenticated analyst can submit evidence through the active frontend; the backend stores the original, calculates and verifies its SHA-256, identifies its format from content, records validation and lifecycle status, and accurately reports unsupported, mismatched, corrupt or failed evidence.

The backend must become the authoritative source of evidence processing status and results. Browser-side parsing must not create competing findings or overwrite backend results.

## Work packages

### 1.1 Authoritative upload contract
- Map the active upload API, task lifecycle and frontend consumers.
- Define lifecycle states: `received`, `hashing`, `stored`, `validating`, `identified`, `queued`, `processing`, `parsed`, `partial`, `unsupported`, `corrupt`, `type_mismatch`, `failed`.
- Keep API and frontend status mapping consistent.
- Migrate away from browser-side parsing incrementally, preserving the existing investigation workspace.

### 1.2 Content-based identification
- Return extension, detected MIME, content signature/format, category, parser support, validation status, identification basis and diagnostic details as separate fields.
- Use libmagic as one signal, not as the sole authority.
- Add safe signature checks for supported binary/container formats.
- Validate text using bounded content sampling and explicit encoding/printability checks.
- Identify extension/content conflicts as `type_mismatch`; never silently route them to a parser.
- Distinguish recognized-but-unsupported, corrupt, unknown and binary-unknown formats.
- High entropy or an unknown extension must never be treated as proof of encryption.

### 1.3 Evidence metadata and integrity
- Review additive Alembic changes before modifying persistent schema.
- Record the authenticated uploader and structured chain-of-custody events.
- Verify the stored SHA-256 before processing and expose integrity outcomes.
- Mark evidence read-only only after the permission operation succeeds; record warnings otherwise.
- Document retention/deletion policy before changing deletion behavior.

### 1.4 Upload workflow
- Preserve streaming upload and the current 50 GiB per-file limit as the initial baseline.
- Add a batch upload contract with per-file outcomes.
- Treat resumable/chunked uploads as a separate capability.
- Preserve case ownership checks and ensure workers only process registered evidence.
- Keep original evidence immutable; validation and parsing operate on controlled copies or read-only handles.

### 1.5 Tests and acceptance
Test correct signatures, misleading extensions, MIME/signature conflicts, empty/truncated/corrupt files, unknown and unsupported formats, SHA-256 stability/tampering, read-only success/failure, size boundaries, interrupted upload cleanup, authorization, batch partial failures and parser-routing safety.

## Acceptance criteria

- [ ] Authenticated single-file upload is backend-authoritative.
- [ ] Batch upload returns independent status for each file.
- [ ] Original evidence is stored without content mutation.
- [ ] SHA-256 is calculated and re-verified before processing.
- [ ] Format identification is based on content, not filename alone.
- [ ] Extension/MIME/signature conflicts are explicitly surfaced.
- [ ] Unsupported and corrupt files are not reported as parsed.
- [ ] Unknown files are not automatically classified as encrypted.
- [ ] Lifecycle states are consistent across API, worker and frontend.
- [ ] Browser parsing cannot overwrite or contradict backend findings.
- [ ] Automated tests cover the validation and security boundaries.

## Exclusions

- Full PDF, PCAP, disk-image and other new parser implementations.
- ZIP bomb/path traversal hardening beyond any narrowly necessary immediate mitigation.
- Broad agent redesign, graph redesign, model training or report redesign.
- Resumable upload implementation.
- Case deletion/retention redesign before policy approval.

## Implementation log

No Phase 1 application-code change is recorded in this specification yet. Update this section only after each bounded change is committed and its tests have been run or explicitly marked unverified.

## Known risks carried from Phase 0

- FileDetector currently permits extension OR MIME matches to claim support.
- libmagic may be unavailable; extension fallback is not content validation.
- PDF and PCAP may be labelled supported despite no matching parser route.
- Unknown categories currently fall through to EncryptedParser in the worker.
- Read-only permission failure can be represented inaccurately in evidence metadata.
- Browser-side parsing overlaps with backend processing.

## Completion rule

Phase 1 is complete only when all acceptance criteria are verified in the active backend/frontend workflow. Documentation-only changes do not count as implementation completion.
