export type UserRole =
  | 'Executive'
  | 'Project Director'
  | 'Quantity Surveyor'
  | 'Procurement Lead'
  | 'Finance Controller'
  | 'Safety Officer';

export type SubscriptionTier = 'Starter' | 'Growth' | 'Enterprise';

export type AgentKey =
  | 'business_development'
  | 'tender_analysis'
  | 'quantity_surveyor'
  | 'proposal'
  | 'procurement'
  | 'project_management'
  | 'finance'
  | 'quality_safety'
  | 'handover';

export type AgentRunStatus =
  | 'queued'
  | 'processing'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected'
  | 'failed';

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  subscriptionTier: SubscriptionTier;
  monthlyAiQuota: number;
  aiUsedThisMonth: number;
  aiConfig: {
    provider: 'openai' | 'gemini';
    model: string;
    requireHumanApproval: boolean;
    ragTopK: number;
    maxAutoApproveUsd: number;
  };
  createdAt: string;
}

export interface TenantMember {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface Project {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  clientName: string;
  location: string;
  status: 'tendering' | 'active' | 'handover' | 'closed';
  overheadMarginPct: number;
  contingencyPct: number;
  physicalProgressPct: number;
  startDate: string;
  targetEndDate: string;
}

export interface BoqItem {
  id: string;
  tenantId: string;
  projectId: string;
  wbsCode: string;
  category: 'Earthwork' | 'Structural' | 'Architectural' | 'MEP' | 'Sitework';
  description: string;
  unit: 'm3' | 'm2' | 'm' | 'kg' | 'ton' | 'unit' | 'ls';
  length: number;
  width: number;
  height: number;
  multiplier: number;
  computedQuantity: number;
  materialUnitCost: number;
  laborUnitCost: number;
  equipmentUnitCost: number;
  baseUnitPrice: number;
  unitPrice: number;
  subtotal: number;
  formulaTrace: string;
  updatedAt: string;
}

export interface MaterialRequirement {
  materialCode: string;
  name: string;
  unit: string;
  netQuantity: number;
  wasteFactorPct: number;
  grossQuantity: number;
  estimatedCost: number;
  sourceWbsCodes: string[];
}

export interface ProjectFinancialRollup {
  directMaterialTotal: number;
  directLaborTotal: number;
  directEquipmentTotal: number;
  directCostTotal: number;
  overheadAndMarginTotal: number;
  contingencyReserve: number;
  grandTotal: number;
  itemCount: number;
}

export interface VaultDocument {
  id: string;
  tenantId: string;
  projectId: string | null;
  title: string;
  docType: 'Tender TOR' | 'Geotech Report' | 'Structural Spec' | 'Vendor Quote' | 'HSE Log' | 'BIM Manifest';
  checksumSha256: string;
  chunkCount: number;
  uploadedBy: string;
  createdAt: string;
}

export interface DocumentChunk {
  id: string;
  tenantId: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
}

export interface AiEmployeeDefinition {
  key: AgentKey;
  name: string;
  department: string;
  responsibility: string;
  tools: string[];
  approvalRequired: boolean;
}

export interface AiAgentRun {
  id: string;
  tenantId: string;
  projectId: string | null;
  agentKey: AgentKey;
  agentName: string;
  status: AgentRunStatus;
  directive: string;
  ragCitations: Array<{ documentTitle: string; chunkIndex: number; score: number; excerpt: string }>;
  toolCalls: Array<{ toolName: string; inputSummary: string; outputSummary: string }>;
  structuredOutput: {
    summary: string;
    confidenceNote: string;
    keyFindings: string[];
    actionItems: Array<{ title: string; ownerRole: string; priority: 'High' | 'Medium' | 'Low' }>;
    metrics?: Record<string, string | number>;
    boqDraftItems?: Array<{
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
    }>;
  } | null;
  errorMessage?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
  createdAt: string;
  completedAt?: string;
}

export interface HorizonJob {
  id: string;
  tenantId: string;
  queue: 'ai-orchestrator' | 'rag-indexer' | 'python-bim-ocr' | 'n8n-webhooks';
  jobClass: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  attempts: number;
  durationMs: number;
  referenceId: string;
  createdAt: string;
}

export interface PythonMicroserviceJob {
  id: string;
  tenantId: string;
  projectId: string;
  serviceType: 'BIM_IFC_TAKEOFF' | 'BLUEPRINT_OCR' | 'SITE_PPE_VISION';
  sourceFilename: string;
  status: 'completed' | 'processing';
  extractedSummary: string;
  extractedRecords: Array<Record<string, string | number>>;
  createdAt: string;
}

export interface N8nWebhookRule {
  id: string;
  tenantId: string;
  eventName: 'tender.analyzed' | 'boq.approved' | 'ai_run.awaiting_approval' | 'hse.ncr_flagged';
  targetUrl: string;
  enabled: boolean;
  lastTriggeredAt?: string;
  lastStatusCode?: number;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  subjectType: string;
  subjectId: string;
  detail: string;
  createdAt: string;
}

export type AiAvatarAnimationState =
  | 'idle'
  | 'working_computer'
  | 'reading_docs'
  | 'analyzing_drawings'
  | 'walking'
  | 'in_meeting'
  | 'presenting'
  | 'awaiting_approval';

export type VirtualOfficeZone = 'workstation' | 'meeting_room' | 'command_center';

export interface AiEmployeeLiveStatus {
  agentKey: AgentKey;
  animationState: AiAvatarAnimationState;
  zone: VirtualOfficeZone;
  currentTaskId: string | null;
  currentTaskTitle: string | null;
  pendingApprovalRunId: string | null;
  completedTasksCount: number;
  approvedTasksCount: number;
  lastActiveAt: string | null;
}

export interface VirtualMeetingState {
  active: boolean;
  topic: string;
  projectId: string | null;
  participantKeys: AgentKey[];
  presenterKey: AgentKey | null;
  briefingSummary: string | null;
  startedAt: string | null;
  startedBy: string | null;
}

export interface AgentChatMessage {
  id: string;
  tenantId: string;
  agentKey: AgentKey;
  projectId: string | null;
  sender: 'director' | 'agent';
  senderName: string;
  text: string;
  citations: string[];
  createdAt: string;
}

export interface ConstructionFloorRecord {
  id: string;
  levelNumber: number;
  label: string;
  structuralType: 'foundation' | 'podium' | 'typical_floor' | 'viaduct' | 'roof_mep';
  progressPct: number;
  status: 'completed' | 'in_progress' | 'delayed' | 'planned';
  delayReason?: string;
  safetyRiskLevel: 'normal' | 'caution' | 'critical';
  safetyNote?: string;
  materialReadinessPct: number;
  materialAlert?: string;
  activeCrewCount: number;
  milestoneName: string;
}

export interface SiteEquipmentRecord {
  id: string;
  name: string;
  type: 'tower_crane' | 'concrete_mixer' | 'excavator' | 'material_yard';
  status: 'operating' | 'standby' | 'maintenance';
  zoneLabel: string;
}

export interface ProjectSiteModel {
  projectId: string;
  tenantId: string;
  siteArchetype: 'viaduct_station' | 'highrise_tower' | 'marine_pier';
  floors: ConstructionFloorRecord[];
  equipment: SiteEquipmentRecord[];
  updatedAt: string;
}

export type RealtimeWsEvent =
  | {
      type: 'sync:snapshot';
      tenantId: string;
      employeeStates: AiEmployeeLiveStatus[];
      meetingState: VirtualMeetingState;
    }
  | {
      type: 'ai_employee:state';
      tenantId: string;
      employeeStates: AiEmployeeLiveStatus[];
      reason?: string;
    }
  | {
      type: 'ai_run:updated';
      tenantId: string;
      run: AiAgentRun;
      employeeStates: AiEmployeeLiveStatus[];
    }
  | {
      type: 'virtual_office:meeting';
      tenantId: string;
      meetingState: VirtualMeetingState;
      employeeStates: AiEmployeeLiveStatus[];
    }
  | {
      type: 'project:site_updated';
      tenantId: string;
      projectId: string;
      siteModel: ProjectSiteModel;
      physicalProgressPct: number;
    };

