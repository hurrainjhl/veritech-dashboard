import { defaultAppSettings, getAppSettings, normalizeApiBaseUrl } from '../lib/appSettings';
import {
  getAccessToken,
  notifySessionExpired,
} from './authSession';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

export function getApiBaseUrl(): string {
  try {
    return normalizeApiBaseUrl(getAppSettings().apiBaseUrl);
  } catch {
    return defaultAppSettings().apiBaseUrl;
  }
}

export interface CreateCaseRequest {
  case_name: string;
  investigator: string;
  case_type: string;
  status: string;
  priority?: string;
  classification?: string | null;
  description?: string | null;
}

export interface ApiCaseResponse {
  id: string;
  case_name: string;
  status: string;
  priority: string;
  investigator: string;
  created_at: string;
}

export interface Message {
  message: string;
}

export interface FeedbackPayload {
  entity_type: string;
  entity_name: string;
  correct_name?: string;
  action: 'confirm' | 'correct';
}

export async function apiRawFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers,
  });
  if (response.status === 401 && token) notifySessionExpired();
  return response;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await apiRawFetch(path, init);
  if (!response.ok) {
    const body = await response.text();
    let detail = body || response.statusText;
    try {
      const parsed = JSON.parse(body) as { detail?: unknown };
      if (typeof parsed.detail === 'string') detail = parsed.detail;
    } catch {
      // Keep the response body as the explicit error detail.
    }
    throw new Error(`Request failed (${response.status}): ${detail}`);
  }
  return response;
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  return response.json() as Promise<T>;
}

export interface ApiEvidenceRecord {
  id: string;
  case_id: string;
  original_filename: string;
  file_size_bytes: number;
  sha256_hash: string;
  detected_format?: string | null;
  file_category?: string | null;
  validation_status?: string | null;
  identification_basis?: string | null;
  validation_details?: string | null;
  is_read_only: boolean;
  read_only_warning?: string | null;
  analysis_status: string;
  uploaded_at: string;
  uploaded_by_user_id?: string | null;
}

export interface ApiAuditEvent {
  id: string;
  case_id: string;
  user_id?: string | null;
  action: string;
  details: Record<string, unknown>;
  timestamp: string;
}

export interface ApiAuditHistoryResponse {
  case_id: string;
  total_events: number;
  events: ApiAuditEvent[];
}

export interface CaseReportListItem {
  report_id: string;
  report_version: number;
  report_type: string;
  generated_at: string;
  json_sha256?: string;
  pdf_sha256?: string;
  evidence_count: number;
  pdf_url: string;
  json_url: string;
}

export interface CaseReportListResponse {
  case_id: string;
  reports: CaseReportListItem[];
}

export interface CaseReportReceipt {
  report_id: string;
  report_version: number;
  report_type: string;
  report_status: string;
  generated_at: string;
  json_sha256: string;
  pdf_sha256: string;
  evidence_count: number;
  entity_count: number;
  timeline_event_count: number;
  audit_event_count: number;
  integrity: { matched: number; mismatched: number; unavailable: number };
  limitations: string[];
  pdf_url: string;
  json_url: string;
}

export interface ApiSummaryResponse {
  case_id: string;
  total_files: number;
  summaries: Array<Record<string, unknown>>;
}

export interface ApiGraphResponse {
  nodes?: Array<Record<string, unknown>>;
  edges?: Array<Record<string, unknown>>;
}

export interface ApiTimelineResponse {
  events?: Array<Record<string, unknown>>;
}

export interface ApiEntitiesResponse {
  entities?: Array<Record<string, unknown>>;
}

export interface AgentStatusDetail {
  agent_name: string;
  status: string;
  details?: string | null;
  updated_at?: string | null;
  assigned_model?: string | null;
}

export interface ApiAgentsStatusResponse {
  agents?: Record<string, string>;
  details?: AgentStatusDetail[] | null;
}

export interface GlobalAgentsHealthResponse {
  llm_provider?: {
    status: string;
    provider: string;
    model?: string;
    error?: string | null;
  };
  distilbert?: {
    status: string;
    model?: string;
    loaded?: boolean;
    error?: string | null;
  };
  counts?: {
    total: number;
    ready: number;
    unavailable: number;
    failed: number;
  };
  agents: Array<{
    key: string;
    agent_name: string;
    class_name: string;
    assigned_model: string;
    status: string;
    details: string;
    uses_llm: boolean;
    ml_model?: string | null;
  }>;
}

export interface CaseNote {
  id: string;
  case_id: string;
  author: string;
  content: string;
  created_at: string;
}

export interface CrossCaseAlert {
  id: string;
  alert_type: string;
  description: string;
  entity_type: string;
  entity_value: string;
  matched_case_ids: string[];
  severity: string;
  is_dismissed: boolean;
  created_at: string;
}

export interface ApiFeedbackResponse {
  status?: string;
  message?: string;
}

export const api = {
  getCases: () => apiJson<ApiCaseResponse[]>('/api/cases'),

  createCase: (data: CreateCaseRequest) =>
    apiJson('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  uploadBinaryEvidence: async (caseId: string, file: File, autoAnalyze = true) => {
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('auto_analyze', String(autoAnalyze));
    return apiJson(`/api/cases/${encodeURIComponent(caseId)}/evidence`, {
      method: 'POST',
      body: formData,
    });
  },

  uploadEvidence: (caseId: string, formData: FormData) =>
    apiJson(`/api/cases/${encodeURIComponent(caseId)}/evidence`, {
      method: 'POST',
      body: formData,
    }),

  getEvidence: (caseId: string) =>
    apiJson<ApiEvidenceRecord[]>(`/api/cases/${encodeURIComponent(caseId)}/evidence`),

  analyzeCaseEvidence: (caseId: string, evidenceIds: string[]) =>
    apiJson<{ case_id: string; task_id: string; status: string; message: string }>(
      `/api/cases/${encodeURIComponent(caseId)}/analyze`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evidence_ids: evidenceIds }),
      },
    ),

  getAuditHistory: (caseId: string) =>
    apiJson<ApiAuditHistoryResponse>(`/api/cases/${encodeURIComponent(caseId)}/audit`),

  getCaseReports: (caseId: string) =>
    apiJson<CaseReportListResponse>(`/api/cases/${encodeURIComponent(caseId)}/reports`),

  generateCaseReport: (caseId: string) =>
    apiJson<CaseReportReceipt>(`/api/cases/${encodeURIComponent(caseId)}/reports`, { method: 'POST' }),

  downloadCaseReportFile: (caseId: string, reportId: string, format: 'pdf' | 'json') =>
    apiFetch(
      `/api/cases/${encodeURIComponent(caseId)}/reports/${encodeURIComponent(reportId)}/${format}`,
    ),

  getSummary: <T = ApiSummaryResponse>(caseId: string) =>
    apiJson<T>(`/api/cases/${encodeURIComponent(caseId)}/summary`),

  getTaskStatus: (taskId: string) =>
    apiJson<Record<string, unknown>>(`/api/tasks/${encodeURIComponent(taskId)}/status`),

  getGraph: <T = ApiGraphResponse>(caseId: string) =>
    apiJson<T>(`/api/cases/${encodeURIComponent(caseId)}/graph`),

  getTimeline: <T = ApiTimelineResponse>(caseId: string) =>
    apiJson<T>(`/api/cases/${encodeURIComponent(caseId)}/timeline`),

  getEntities: <T = ApiEntitiesResponse>(caseId: string) =>
    apiJson<T>(`/api/cases/${encodeURIComponent(caseId)}/entities`),

  getAgentStatuses: <T = ApiAgentsStatusResponse>(caseId: string) =>
    apiJson<T>(`/api/cases/${encodeURIComponent(caseId)}/agents`),

  getGlobalAgentsStatus: () =>
    apiJson<GlobalAgentsHealthResponse>('/api/agents/status'),

  getCaseNotes: (caseId: string) =>
    apiJson<CaseNote[]>(`/api/cases/${encodeURIComponent(caseId)}/notes`),

  addCaseNote: (caseId: string, content: string, author: string) =>
    apiJson<CaseNote>(`/api/cases/${encodeURIComponent(caseId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, author }),
    }),

  getCrossCaseAlerts: (includeDismissed = false) =>
    apiJson<CrossCaseAlert[]>(`/api/alerts?include_dismissed=${includeDismissed}`),

  dismissCrossCaseAlert: (alertId: string) =>
    apiJson<CrossCaseAlert>(`/api/alerts/${encodeURIComponent(alertId)}/dismiss`, {
      method: 'POST',
    }),

  submitFeedback: (caseId: string, payload: FeedbackPayload) =>
    apiJson<ApiFeedbackResponse>(`/api/cases/${encodeURIComponent(caseId)}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  sendChatMessage: (caseId: string, msg: Message) =>
    apiJson<Record<string, unknown>>(`/api/cases/${encodeURIComponent(caseId)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ case_id: caseId, question: msg.message, include_context: true }),
    }),
};
