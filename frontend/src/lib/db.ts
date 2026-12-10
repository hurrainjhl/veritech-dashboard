/**
 * OFFLINE DB — no InsForge SDK.
 * All data lives in LocalStorage under namespaced keys.
 */

export const EVIDENCE_BUCKET = 'evidence'; // kept for compatibility

export interface CaseRow {
  id: string;
  user_id: string;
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
  user_id: string;
  file_name: string;
  file_size: number;
  file_type: string;
  storage_key: string;
  storage_url: string;
  sha256_hash: string | null;
  status: 'Pending' | 'Processing' | 'Analyzed' | 'Failed';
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

// ─── LocalStorage helpers ────────────────────────────────────────────────────

function lsGet<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function lsSet(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}

// ─── SHA-256 (still computed locally for chain-of-custody) ──────────────────

export async function computeSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Cases ───────────────────────────────────────────────────────────────────

function casesKey(userId: string) {
  return `vt_cases_${userId}`;
}

export async function listCases(userId: string): Promise<CaseRow[]> {
  return lsGet<CaseRow[]>(casesKey(userId), []);
}

export async function getCase(caseId: string): Promise<CaseRow> {
  // Search all users (offline — single user normally)
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('vt_cases_')) {
      const rows = lsGet<CaseRow[]>(k, []);
      const found = rows.find((c) => c.id === caseId);
      if (found) return found;
    }
  }
  throw new Error(`Case ${caseId} not found`);
}

export async function createCase(payload: {
  user_id: string;
  case_name: string;
  investigator: string;
  case_type: string;
  status: string;
  priority: string;
  classification?: string;
  description?: string;
}): Promise<CaseRow> {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  const now = new Date().toISOString();
  const newCase: CaseRow = {
    id: `case-${Date.now()}-${rand}`,
    user_id: payload.user_id,
    case_name: payload.case_name.trim(),
    case_number: `VT-${year}-${rand}`,
    investigator: payload.investigator.trim(),
    case_type: payload.case_type,
    status: payload.status,
    priority: payload.priority,
    classification: payload.classification?.trim() ?? 'Restricted - Level 2',
    description: payload.description?.trim() ?? null,
    date_opened: now.split('T')[0],
    created_at: now,
    updated_at: now,
  };
  const key = casesKey(payload.user_id);
  const existing = lsGet<CaseRow[]>(key, []);
  lsSet(key, [newCase, ...existing]);
  return newCase;
}

export async function updateCaseStatus(
  caseId: string,
  userId: string,
  status: string
): Promise<void> {
  const key = casesKey(userId);
  const rows = lsGet<CaseRow[]>(key, []);
  lsSet(
    key,
    rows.map((c) =>
      c.id === caseId ? { ...c, status, updated_at: new Date().toISOString() } : c
    )
  );
}

export async function updateCaseDetails(
  caseId: string,
  userId: string,
  changes: CaseDetailsUpdate,
): Promise<CaseRow> {
  const key = casesKey(userId);
  const rows = lsGet<CaseRow[]>(key, []);
  const index = rows.findIndex((row) => row.id === caseId);
  if (index < 0) throw new Error('The selected case could not be found.');

  const current = rows[index];
  const updated: CaseRow = {
    ...current,
    ...changes,
    case_name: changes.case_name?.trim() ?? current.case_name,
    investigator: changes.investigator?.trim() ?? current.investigator,
    case_number: changes.case_number === undefined
      ? current.case_number
      : changes.case_number?.trim() || null,
    classification: changes.classification === undefined
      ? current.classification
      : changes.classification?.trim() || null,
    description: changes.description === undefined
      ? current.description
      : changes.description?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  if (!updated.case_name) throw new Error('Case name is required.');
  if (!updated.investigator) throw new Error('Lead investigator is required.');

  rows[index] = updated;
  lsSet(key, rows);
  return updated;
}

export async function deleteCase(caseId: string, userId: string): Promise<void> {
  const key = casesKey(userId);
  const rows = lsGet<CaseRow[]>(key, []);
  if (!rows.some((row) => row.id === caseId)) {
    throw new Error('The selected case could not be found.');
  }
  lsSet(key, rows.filter((row) => row.id !== caseId));
  localStorage.removeItem(evidenceKey(caseId));
}

// ─── Evidence ────────────────────────────────────────────────────────────────

function evidenceKey(caseId: string) {
  return `vt_evidence_${caseId}`;
}

export async function listEvidence(caseId: string): Promise<EvidenceRow[]> {
  return lsGet<EvidenceRow[]>(evidenceKey(caseId), []);
}

export function clearCaseEvidence(caseId: string): void {
  localStorage.removeItem(evidenceKey(caseId));
}

export async function uploadAndRegisterEvidence(params: {
  caseId: string;
  userId: string;
  file: File;
}): Promise<EvidenceRow> {
  const { caseId, userId, file } = params;
  const sha256 = await computeSha256Hex(file);
  const now = new Date().toISOString();
  const id = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inferredType =
    file.type ||
    (file.name.includes('.')
      ? file.name.split('.').pop()!.toUpperCase()
      : 'application/octet-stream');

  const row: EvidenceRow = {
    id,
    case_id: caseId,
    user_id: userId,
    file_name: file.name,
    file_size: file.size,
    file_type: inferredType,
    storage_key: `${userId}/${caseId}/${id}`,
    storage_url: '',
    sha256_hash: sha256,
    status: 'Pending',
    parsed_at: null,
    created_at: now,
    updated_at: now,
  };

  const key = evidenceKey(caseId);
  const existing = lsGet<EvidenceRow[]>(key, []);
  lsSet(key, [row, ...existing]);
  return row;
}

export async function updateEvidenceStatus(
  evidenceId: string,
  caseId: string,
  status: EvidenceRow['status']
): Promise<void> {
  const key = evidenceKey(caseId);
  const rows = lsGet<EvidenceRow[]>(key, []);
  lsSet(
    key,
    rows.map((e) =>
      e.id === evidenceId
        ? {
            ...e,
            status,
            parsed_at: status === 'Analyzed' ? new Date().toISOString() : e.parsed_at,
            updated_at: new Date().toISOString(),
          }
        : e
    )
  );
}
