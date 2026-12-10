export type Theme = 'light' | 'dark' | 'cyber';

export interface Case {
  id: string;
  title: string;
  status: 'open' | 'in-progress' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'critical';
  createdAt: string;
  assignedTo?: string;
}

export interface Evidence {
  id: string;
  caseId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  uploadedAt: string;
  uploadedBy: string;
  status: 'pending' | 'processing' | 'analyzed' | 'failed';
}

export interface Agent {
  id: string;
  name: string;
  type: 'osint' | 'data-extraction' | 'analysis' | 'report';
  status: 'idle' | 'running' | 'error';
  progress: number;
  lastRun?: string;
}

export interface GraphNode {
  id: string;
  type: 'person' | 'device' | 'location' | 'organization';
  label: string;
  data: Record<string, any>;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  type: string;
}
