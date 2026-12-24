import { apiFetch, apiJson } from '../services/api';

export const EVIDENCE_BUCKET = 'evidence';

export interface CaseRow {
  id: string;
  case_name: string;
  case_number: string | null;
  investigator: string;
  case_type: string;
  status: string;
  priority: string;
  classification: string | null;
  description: string | null;
  date_opened: string;
  created_at: string;
  updated_at: string;
}

export type CaseDetailsUpdate = Partial<Pick<
  CaseRow,
  'case_name' | 'case_number' | 'investigator' | 'case_type' | 'status' | 'priority' | 'classification' | 'description'
>>;

export interface EvidenceRow {
  id: string;
  case_id: string;
  file_name: string;
  file_size: number;
  file_type: string;
  storage_key: string;
  storage_url: string;
  sha256_hash: string | null;
  status: 'Pending' | 'Processing' | 'Analyzed' | 'Failed' | 'Unsupported' | 'Corrupt' | 'Type mismatch' | 'Unknown';
  validation_status: string | null;
  detected_format: string | null;
  identification_basis: string | null;
  validation_details: string | null;
  parsed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EntityRow {
  id: string;
  case_id: string;
  evidence_id: string | null;
  entity_type: string;
  value: string;
  confidence: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface ApiCase extends Omit<CaseRow, 'date_opened'> {
  owner_id: string | null;
}

interface ApiEvidence {
  id: string;
  case_id: string;
  filename: string;
  original_filename: string;
  file_size_bytes: number;
  mime_type: string | null;
  sha256_hash: string;
  analysis_status: string;
  validation_status?: string | null;
  detected_format?: string | null;
  identification_basis?: string | null;
  validation_details?: string | null;
  uploaded_at: string;
}

function mapCase(row: ApiCase): CaseRow {
  return {
    ...row,
    date_opened: row.created_at.slice(0, 10),
  };
}

function mapEvidence(row: ApiEvidence): EvidenceRow {
  const lifecycleStatus = row.analysis_status?.toLowerCase();
  const validationStatus = row.validation_status?.toLowerCase();
  const status: EvidenceRow['status'] =
    lifecycleStatus === 'completed' || lifecycleStatus === 'parsed'
      ? 'Analyzed'
      : lifecycleStatus === 'failed'
        ? 'Failed'
        : lifecycleStatus === 'analyzing' || lifecycleStatus === 'processing' || lifecycleStatus === 'queued'
          ? 'Processing'
          : validationStatus === 'unsupported' || lifecycleStatus === 'unsupported'
            ? 'Unsupported'
            : validationStatus === 'corrupt' || lifecycleStatus === 'corrupt'
              ? 'Corrupt'
              : validationStatus === 'type_mismatch' || lifecycleStatus === 'type_mismatch'
                ? 'Type mismatch'
                : validationStatus === 'unknown' || lifecycleStatus === 'unknown'
                  ? 'Unknown'
                  : 'Pending';
  return {
    id: row.id,
    case_id: row.case_id,
    file_name: row.original_filename,
    file_size: row.file_size_bytes,
    file_type: row.mime_type || 'unknown',
    storage_key: row.filename,
    storage_url: '',
    sha256_hash: row.sha256_hash,
    status,
    validation_status: row.validation_status ?? null,
    detected_format: row.detected_format ?? null,
    identification_basis: row.identification_basis ?? null,
    validation_details: row.validation_details ?? null,
    parsed_at: status === 'Analyzed' ? row.uploaded_at : null,
    created_at: row.uploaded_at,
    updated_at: row.uploaded_at,
  };
}

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function listCases(): Promise<CaseRow[]> {
  const rows = await apiJson<ApiCase[]>('/api/cases');
  return rows.map(mapCase);
}

export async function getCase(caseId: string): Promise<CaseRow> {
  const row = await apiJson<ApiCase>(`/api/cases/${encodeURIComponent(caseId)}`);
  return mapCase(row);
}

export async function createCase(payload: {
  case_name: string;
  investigator: string;
  case_type: string;
  status: string;
  priority: string;
  classification?: string;
  description?: string;
}): Promise<CaseRow> {
  const row = await apiJson<ApiCase>('/api/cases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return mapCase(row);
}

export async function updateCaseStatus(caseId: string, status: string): Promise<void> {
  await updateCaseDetails(caseId, { status });
}

export async function updateCaseDetails(
  caseId: string,
  changes: CaseDetailsUpdate,
): Promise<CaseRow> {
  const row = await apiJson<ApiCase>(`/api/cases/${encodeURIComponent(caseId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(changes),
  });
  return mapCase(row);
}

export async function deleteCase(caseId: string): Promise<void> {
  await apiFetch(`/api/cases/${encodeURIComponent(caseId)}`, { method: 'DELETE' });
}

export async function listEvidence(caseId: string): Promise<EvidenceRow[]> {
  const rows = await apiJson<ApiEvidence[]>(
    `/api/cases/${encodeURIComponent(caseId)}/evidence`,
  );
  return rows.map(mapEvidence);
}

export async function uploadAndRegisterEvidence(params: {
  caseId: string;
  file: File;
  autoAnalyze?: boolean;
}): Promise<EvidenceRow> {
  const { caseId, file, autoAnalyze = true } = params;
  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('auto_analyze', String(autoAnalyze));
  const result = await apiJson<{ file_id: string }>(
    `/api/cases/${encodeURIComponent(caseId)}/evidence`,
    { method: 'POST', body: formData },
  );
  const rows = await listEvidence(caseId);
  const evidence = rows.find((row) => row.id === result.file_id);
  if (!evidence) {
    throw new Error('Evidence was uploaded but its server record could not be loaded.');
  }
  return evidence;
}

export async function getCaseWorkspace<T>(caseId: string): Promise<T> {
  const response = await apiJson<{ data: T }>(
    `/api/cases/${encodeURIComponent(caseId)}/workspace`,
  );
  return response.data;
}

export async function saveCaseWorkspace(
  caseId: string,
  data: unknown,
): Promise<void> {
  await apiJson(`/api/cases/${encodeURIComponent(caseId)}/workspace`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
}

export interface BatchEvidenceUploadResponse {
  case_id: string;
  total_files: number;
  uploaded_files: number;
  failed_files: number;
  results: Array<{
    filename: string;
    status: 'uploaded' | 'stored_analysis_failed' | 'failed';
    file_id?: string;
    sha256_hash?: string;
    file_size_bytes?: number;
    task_id?: string | null;
    stored?: boolean;
    http_status?: number;
    message?: string;
  }>;
}

export async function uploadEvidenceBatch(params: {
  caseId: string;
  files: File[];
  autoAnalyze?: boolean;
}): Promise<{ response: BatchEvidenceUploadResponse; evidence: EvidenceRow[] }> {
  const { caseId, files, autoAnalyze = true } = params;
  const formData = new FormData();
  files.forEach((file) => formData.append('files', file, file.name));
  formData.append('auto_analyze', String(autoAnalyze));

  const response = await apiJson<BatchEvidenceUploadResponse>(
    `/api/cases/${encodeURIComponent(caseId)}/evidence/batch`,
    { method: 'POST', body: formData },
  );
  const evidence = await listEvidence(caseId);
  return { response, evidence };
}
