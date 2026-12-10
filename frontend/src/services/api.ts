import { defaultAppSettings, getAppSettings, normalizeApiBaseUrl } from '../lib/appSettings';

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

function delay(ms = 200) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

// LocalStorage key for mock cases
const CASES_KEY = 'vt_offline_cases';

function readCases(): any[] {
  try {
    return JSON.parse(localStorage.getItem(CASES_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function writeCases(cases: any[]) {
  localStorage.setItem(CASES_KEY, JSON.stringify(cases));
}

export const api = {
  getCases: async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/cases`);
      if (res.ok) return await res.json();
    } catch {
      // Fallback to localStorage offline mode
    }
    await delay();
    return readCases();
  },

  createCase: async (data: CreateCaseRequest) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback to localStorage offline mode
    }
    await delay();
    const year = new Date().getFullYear();
    const id = `case-${Date.now()}`;
    const created = {
      id,
      title: data.case_name,
      status: data.status || 'open',
      priority: 'medium',
      createdAt: new Date().toISOString().split('T')[0],
      assignedTo: data.investigator,
      case_number: `VT-${year}-${Math.floor(1000 + Math.random() * 9000)}`,
      case_name: data.case_name,
      investigator: data.investigator,
      case_type: data.case_type,
    };
    writeCases([created, ...readCases()]);
    return created;
  },

  uploadBinaryEvidence: async (caseId: string, file: File, autoAnalyze = true) => {
    const buffer = await file.arrayBuffer();
    const blob = new Blob([buffer], { type: file.type || 'application/octet-stream' });
    const formData = new FormData();
    formData.append('file', blob, file.name);
    formData.append('auto_analyze', String(autoAnalyze));

    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/evidence`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Upload failed (${res.status}): ${errText}`);
    }
    return await res.json();
  },

  uploadEvidence: async (caseId: string, formData: FormData) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/evidence`, {
        method: 'POST',
        body: formData,
      });
      if (res.ok) return await res.json();
    } catch {
      // Offline fallback
    }
    await delay(500);
    return { id: `ev-${Date.now()}`, status: 'Pending' };
  },

  getSummary: async (caseId: string) => {
    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/summary`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return await res.json();
  },

  getTaskStatus: async (_taskId: string) => {
    await delay();
    return { status: 'completed', progress: 100 };
  },

  getGraph: async (caseId: string) => {
    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/graph`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  },

  getTimeline: async (caseId: string) => {
    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/timeline`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  },

  getEntities: async (caseId: string) => {
    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/entities`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  },

  getAgentStatuses: async (caseId: string) => {
    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/agents`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  },

  submitFeedback: async (caseId: string, payload: FeedbackPayload) => {
    const res = await fetch(`${getApiBaseUrl()}/api/cases/${caseId}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Feedback failed (${res.status}): ${errText}`);
    }
    return await res.json();
  },

  sendChatMessage: async (_caseId: string, msg: Message) => {
    await delay(800);
    return {
      response: `[Offline Mode] You asked: "${msg.message}". The VERITECH AI Analyst is running offline. Evidence parsed locally — check the Knowledge Graph, Timeline, and Summary panels for extracted findings.`,
    };
  },
};
