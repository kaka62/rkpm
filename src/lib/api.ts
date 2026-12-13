import type {
  AgentChatMessage,
  AgentKey,
  AiAgentRun,
  AiEmployeeDefinition,
  AiEmployeeLiveStatus,
  AuditLogEntry,
  BoqItem,
  ConstructionFloorRecord,
  HorizonJob,
  MaterialRequirement,
  N8nWebhookRule,
  Project,
  ProjectFinancialRollup,
  ProjectSiteModel,
  PythonMicroserviceJob,
  SubscriptionTier,
  Tenant,
  TenantMember,
  UserRole,
  VaultDocument,
  VirtualMeetingState,
} from '../shared/types.ts';

export interface WorkspacePayload {
  tenants: Tenant[];
  activeTenant: Tenant;
  members: TenantMember[];
  projects: Project[];
  boqItems: BoqItem[];
  projectRollups: Record<string, ProjectFinancialRollup>;
  projectMaterials: Record<string, MaterialRequirement[]>;
  documents: VaultDocument[];
  employees: AiEmployeeDefinition[];
  employeeStates: AiEmployeeLiveStatus[];
  meetingState: VirtualMeetingState;
  projectSiteModels: ProjectSiteModel[];
  agentChats: AgentChatMessage[];
  agentRuns: AiAgentRun[];
  horizonJobs: HorizonJob[];
  pythonJobs: PythonMicroserviceJob[];
  n8nRules: N8nWebhookRule[];
  auditLogs: AuditLogEntry[];
}

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
}

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  tenantId?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (tenantId) {
    headers.set('X-Tenant-ID', tenantId);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  authStatus: () =>
    apiFetch<{ claimed: boolean; adminEmailHint: string | null; activeUser: AuthUser | null }>('/api/auth/status'),

  claimAdmin: (payload: { name: string; email: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getWorkspace: (tenantId?: string) =>
    apiFetch<WorkspacePayload>('/api/workspace', {}, tenantId),

  createTenant: (payload: { name: string; subscriptionTier: SubscriptionTier }, tenantId: string) =>
    apiFetch<{ tenantId: string }>('/api/tenants', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  updateTenantConfig: (
    payload: {
      subscriptionTier?: SubscriptionTier;
      requireHumanApproval?: boolean;
      ragTopK?: number;
      maxAutoApproveUsd?: number;
    },
    tenantId: string,
  ) => apiFetch<{ tenant: Tenant }>('/api/tenants/config', { method: 'PATCH', body: JSON.stringify(payload) }, tenantId),

  addMember: (payload: { name: string; email: string; role: UserRole }, tenantId: string) =>
    apiFetch<{ member: TenantMember }>('/api/members', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  createProject: (
    payload: {
      code: string;
      name: string;
      clientName: string;
      location: string;
      overheadMarginPct: number;
      contingencyPct: number;
    },
    tenantId: string,
  ) => apiFetch<{ project: Project }>('/api/projects', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  addBoqItem: (
    payload: {
      projectId: string;
      wbsCode: string;
      category: BoqItem['category'];
      description: string;
      unit: BoqItem['unit'];
      length: number;
      width: number;
      height: number;
      multiplier: number;
      materialUnitCost: number;
      laborUnitCost: number;
      equipmentUnitCost: number;
    },
    tenantId: string,
  ) => apiFetch<{ item: BoqItem }>('/api/boq/items', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  updateBoqItem: (
    id: string,
    payload: Partial<
      Pick<
        BoqItem,
        'length' | 'width' | 'height' | 'multiplier' | 'materialUnitCost' | 'laborUnitCost' | 'equipmentUnitCost'
      >
    >,
    tenantId: string,
  ) => apiFetch<{ item: BoqItem }>(`/api/boq/items/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }, tenantId),

  deleteBoqItem: (id: string, tenantId: string) =>
    apiFetch<{ ok: boolean }>(`/api/boq/items/${id}`, { method: 'DELETE' }, tenantId),

  addDocument: (
    payload: { title: string; docType: VaultDocument['docType']; projectId: string | null; content: string },
    tenantId: string,
  ) => apiFetch<{ documentId: string; chunkCount: number }>('/api/documents', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  searchDocuments: (query: string, tenantId: string) =>
    apiFetch<{ matches: Array<{ documentTitle: string; chunkIndex: number; score: number; content: string }> }>(
      '/api/documents/search',
      { method: 'POST', body: JSON.stringify({ query }) },
      tenantId,
    ),

  runAiAgent: (payload: { agentKey: AgentKey; directive: string; projectId: string | null }, tenantId: string) =>
    apiFetch<{ run: AiAgentRun }>('/api/ai/run', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  decideAiRun: (runId: string, decision: 'approved' | 'rejected', note: string, tenantId: string) =>
    apiFetch<{ run: AiAgentRun; committedBoqCount: number }>(
      `/api/ai/runs/${runId}/decide`,
      { method: 'POST', body: JSON.stringify({ decision, note }) },
      tenantId,
    ),

  chatAiEmployee: (
    payload: { agentKey: AgentKey; message: string; projectId: string | null },
    tenantId: string,
  ) =>
    apiFetch<{ userMessage: AgentChatMessage; agentMessage: AgentChatMessage }>(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId,
    ),

  synthesizeVoice: (payload: { agentKey: AgentKey; text: string }, tenantId: string) =>
    apiFetch<{ audioBase64: string; mimeType: string }>(
      '/api/ai/tts',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId,
    ),

  controlVirtualMeeting: (
    payload: {
      action: 'start' | 'end';
      topic?: string;
      projectId?: string | null;
      participantKeys?: AgentKey[];
      presenterKey?: AgentKey;
    },
    tenantId: string,
  ) =>
    apiFetch<{ meetingState: VirtualMeetingState; employeeStates: AiEmployeeLiveStatus[] }>(
      '/api/virtual-office/meeting',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId,
    ),

  updateProjectFloor: (
    projectId: string,
    payload: {
      floorId: string;
      progressPct?: number;
      status?: ConstructionFloorRecord['status'];
      delayReason?: string;
      safetyRiskLevel?: ConstructionFloorRecord['safetyRiskLevel'];
      safetyNote?: string;
      materialReadinessPct?: number;
    },
    tenantId: string,
  ) =>
    apiFetch<{ siteModel: ProjectSiteModel; physicalProgressPct: number }>(
      `/api/projects/${projectId}/floors`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      tenantId,
    ),

  dispatchPythonJob: (
    payload: {
      projectId: string;
      serviceType: 'BIM_IFC_TAKEOFF' | 'BLUEPRINT_OCR' | 'SITE_PPE_VISION';
      sourceFilename: string;
    },
    tenantId: string,
  ) => apiFetch<{ jobId: string }>('/api/python/dispatch', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  createN8nRule: (payload: { eventName: N8nWebhookRule['eventName']; targetUrl: string }, tenantId: string) =>
    apiFetch<{ rule: N8nWebhookRule }>('/api/n8n/rules', { method: 'POST', body: JSON.stringify(payload) }, tenantId),

  toggleN8nRule: (id: string, tenantId: string) =>
    apiFetch<{ rule: N8nWebhookRule }>(`/api/n8n/rules/${id}/toggle`, { method: 'PATCH' }, tenantId),

  listLaravelFiles: () => apiFetch<{ files: Array<{ path: string; size: number }> }>('/api/laravel-files'),

  getLaravelFileContent: (filePath: string) =>
    apiFetch<{ path: string; content: string }>(`/api/laravel-files/content?path=${encodeURIComponent(filePath)}`),
};
