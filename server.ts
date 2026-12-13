import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AI_EMPLOYEES,
  chatWithAiEmployee,
  computeAiEmployeeStates,
  generateMeetingBriefing,
  getActiveProcessingAnimation,
  runOrchestratedAgent,
  synthesizeAgentSpeech,
  type TransientAgentActivity,
} from './src/server/aiOrchestrator.ts';
import {
  calculateBoqWorkItem,
  computeProjectRollup,
  explodeMaterialRequirements,
} from './src/server/constructionEngine.ts';
import { chunkDocumentText, computeTextEmbedding, searchTenantChunks } from './src/server/ragEngine.ts';
import {
  appendAuditLog,
  createDefaultSiteModelForProject,
  getStore,
  hashPassword,
  persistStore,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type SessionClaims,
} from './src/server/store.ts';
import type {
  AgentChatMessage,
  AgentKey,
  AiAgentRun,
  BoqItem,
  ConstructionFloorRecord,
  Project,
  RealtimeWsEvent,
  SubscriptionTier,
  UserRole,
  VaultDocument,
  VirtualMeetingState,
} from './src/shared/types.ts';

interface AuthRequest extends Request {
  user?: SessionClaims;
}

const PORT = Number(process.env.PORT || 3000);
const LARAVEL_ROOT = path.resolve(process.cwd(), 'laravel-ecosystem');

const VALID_ROLES = new Set<UserRole>([
  'Executive',
  'Project Director',
  'Quantity Surveyor',
  'Procurement Lead',
  'Finance Controller',
  'Safety Officer',
]);

const VALID_TIERS = new Set<SubscriptionTier>(['Starter', 'Growth', 'Enterprise']);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (ipVersion === 6 && (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd'))) {
    return true;
  }
  return false;
}

function validateSafeWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Webhook URL must be a valid absolute URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Webhook URL must use http or https protocol.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('Webhook URL cannot target loopback, link-local, or private network hosts.');
  }
  return parsed.toString();
}

async function listLaravelFilesRecursive(dir: string, base: string): Promise<Array<{ path: string; size: number }>> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: Array<{ path: string; size: number }> = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listLaravelFilesRecursive(full, base)));
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      results.push({
        path: path.relative(base, full).replace(/\\/g, '/'),
        size: stat.size,
      });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = claims;
  next();
}

const transientAgentActivity = new Map<string, TransientAgentActivity>();

interface AuthenticatedSocket extends WebSocket {
  tenantId?: string;
  userEmail?: string;
}

const DEFAULT_MEETING_STATE: VirtualMeetingState = {
  active: false,
  topic: '',
  projectId: null,
  participantKeys: [],
  presenterKey: null,
  briefingSummary: null,
  startedAt: null,
  startedBy: null,
};

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  function broadcastToTenant(tenantId: string, event: RealtimeWsEvent): void {
    const serialized = JSON.stringify(event);
    for (const client of wss.clients) {
      const wsClient = client as AuthenticatedSocket;
      if (wsClient.readyState === WebSocket.OPEN && wsClient.tenantId === tenantId) {
        wsClient.send(serialized);
      }
    }
  }

  httpServer.on('upgrade', async (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', 'http://localhost');
      if (url.pathname !== '/ws') {
        return;
      }
      const token = url.searchParams.get('token') || '';
      const claims = verifySessionToken(token);
      if (!claims) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const store = await getStore();
      const requestedTenant = url.searchParams.get('tenantId') || '';
      const tenant = store.tenants.find((t) => t.id === requestedTenant) || store.tenants[0];
      const tenantId = tenant?.id || '';

      wss.handleUpgrade(request, socket, head, (ws) => {
        const client = ws as AuthenticatedSocket;
        client.tenantId = tenantId;
        client.userEmail = claims.email;

        const snapshot: RealtimeWsEvent = {
          type: 'sync:snapshot',
          tenantId,
          employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
          meetingState: store.tenantMeetings[tenantId] || DEFAULT_MEETING_STATE,
        };
        client.send(JSON.stringify(snapshot));

        client.on('message', async (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as { type?: string; tenantId?: string };
            if (msg.type === 'switch_tenant' && msg.tenantId) {
              const latestStore = await getStore();
              if (latestStore.tenants.some((t) => t.id === msg.tenantId)) {
                client.tenantId = msg.tenantId;
                const nextSnapshot: RealtimeWsEvent = {
                  type: 'sync:snapshot',
                  tenantId: msg.tenantId,
                  employeeStates: computeAiEmployeeStates(latestStore, msg.tenantId, transientAgentActivity),
                  meetingState: latestStore.tenantMeetings[msg.tenantId] || DEFAULT_MEETING_STATE,
                };
                client.send(JSON.stringify(nextSnapshot));
              }
            }
          } catch {
            // Ignore malformed client frames
          }
        });
      });
    } catch {
      socket.destroy();
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'buildmind-ecosystem' });
  });

  app.get('/api/auth/status', async (req, res) => {
    const store = await getStore();
    const header = req.headers.authorization;
    let activeUser: SessionClaims | null = null;
    if (header && header.startsWith('Bearer ')) {
      activeUser = verifySessionToken(header.slice('Bearer '.length).trim());
    }
    res.json({
      claimed: Boolean(store.adminAccount),
      adminEmailHint: store.adminAccount?.email ?? null,
      activeUser,
    });
  });

  app.post('/api/auth/claim', async (req, res) => {
    const store = await getStore();
    if (store.adminAccount) {
      res.status(409).json({ error: 'Workspace administrator is already claimed. Please sign in.' });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || 'Executive Admin').trim();
    const password = String(req.body?.password || '');

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid administrator email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Administrator password must be at least 6 characters.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    store.adminAccount = {
      email,
      name: name || 'Executive Admin',
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };

    appendAuditLog(
      store,
      store.tenants[0]?.id || 'ten_apex_civil',
      email,
      'Executive',
      'workspace.admin_claimed',
      'admin_account',
      email,
      'Initialized BuildMind workspace executive administrator account.',
    );
    await persistStore(store);

    const claims = { email, name: store.adminAccount.name, role: 'Executive' as UserRole };
    const token = signSessionToken(claims);
    res.status(201).json({ token, user: claims });
  });

  app.post('/api/auth/login', async (req, res) => {
    const store = await getStore();
    if (!store.adminAccount) {
      res.status(400).json({ error: 'Workspace is not initialized yet. Create the administrator account first.' });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (
      email !== store.adminAccount.email ||
      !verifyPassword(password, store.adminAccount.passwordSalt, store.adminAccount.passwordHash)
    ) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    const claims = {
      email: store.adminAccount.email,
      name: store.adminAccount.name,
      role: 'Executive' as UserRole,
    };
    const token = signSessionToken(claims);
    res.json({ token, user: claims });
  });

  app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const requestedTenantId = String(req.headers['x-tenant-id'] || req.query.tenantId || '');
    const activeTenant =
      store.tenants.find((t) => t.id === requestedTenantId) || store.tenants[0];

    if (!activeTenant) {
      res.status(404).json({ error: 'No tenants configured.' });
      return;
    }

    const tid = activeTenant.id;
    const projects = store.projects.filter((p) => p.tenantId === tid);
    const boqItems = store.boqItems.filter((b) => b.tenantId === tid);

    const projectRollups: Record<string, ReturnType<typeof computeProjectRollup>> = {};
    const projectMaterials: Record<string, ReturnType<typeof explodeMaterialRequirements>> = {};
    for (const p of projects) {
      const pItems = boqItems.filter((i) => i.projectId === p.id);
      projectRollups[p.id] = computeProjectRollup(pItems, p.overheadMarginPct, p.contingencyPct);
      projectMaterials[p.id] = explodeMaterialRequirements(pItems);
    }

    res.json({
      tenants: store.tenants,
      activeTenant,
      members: store.members.filter((m) => m.tenantId === tid),
      projects,
      boqItems,
      projectRollups,
      projectMaterials,
      documents: store.documents.filter((d) => d.tenantId === tid),
      employees: AI_EMPLOYEES,
      employeeStates: computeAiEmployeeStates(store, tid, transientAgentActivity),
      meetingState: store.tenantMeetings[tid] || DEFAULT_MEETING_STATE,
      projectSiteModels: store.projectSiteModels.filter((s) => s.tenantId === tid),
      agentChats: store.agentChats.filter((c) => c.tenantId === tid).slice(-80),
      agentRuns: store.agentRuns.filter((r) => r.tenantId === tid),
      horizonJobs: store.horizonJobs.filter((j) => j.tenantId === tid),
      pythonJobs: store.pythonJobs.filter((p) => p.tenantId === tid),
      n8nRules: store.n8nRules.filter((n) => n.tenantId === tid),
      auditLogs: store.auditLogs.filter((a) => a.tenantId === tid).slice(0, 60),
    });
  });

  app.post('/api/tenants', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const name = String(req.body?.name || '').trim();
    const tier = String(req.body?.subscriptionTier || 'Growth') as SubscriptionTier;
    if (!name || name.length < 2) {
      res.status(400).json({ error: 'Company name must be at least 2 characters.' });
      return;
    }

    const finalTier: SubscriptionTier = VALID_TIERS.has(tier) ? tier : 'Growth';
    const quota = finalTier === 'Enterprise' ? 2500 : finalTier === 'Growth' ? 800 : 250;
    const id = `ten_${crypto.randomBytes(4).toString('hex')}`;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || id;

    store.tenants.push({
      id,
      name,
      slug,
      subscriptionTier: finalTier,
      monthlyAiQuota: quota,
      aiUsedThisMonth: 0,
      aiConfig: {
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        requireHumanApproval: true,
        ragTopK: 4,
        maxAutoApproveUsd: 10000,
      },
      createdAt: new Date().toISOString(),
    });

    store.members.push({
      id: `usr_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: id,
      name: req.user!.name,
      email: req.user!.email,
      role: 'Executive',
      isActive: true,
    });

    appendAuditLog(store, id, req.user!.email, req.user!.role, 'tenant.created', 'tenant', id, `Provisioned tenant ${name} (${finalTier}).`);
    await persistStore(store);
    res.status(201).json({ tenantId: id });
  });

  app.patch('/api/tenants/config', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }

    const tier = req.body?.subscriptionTier as SubscriptionTier | undefined;
    if (tier && VALID_TIERS.has(tier)) {
      tenant.subscriptionTier = tier;
      tenant.monthlyAiQuota = tier === 'Enterprise' ? 2500 : tier === 'Growth' ? 800 : 250;
    }

    if (typeof req.body?.requireHumanApproval === 'boolean') {
      tenant.aiConfig.requireHumanApproval = req.body.requireHumanApproval;
    }
    if (typeof req.body?.ragTopK === 'number') {
      tenant.aiConfig.ragTopK = Math.min(8, Math.max(1, Math.round(req.body.ragTopK)));
    }
    if (typeof req.body?.maxAutoApproveUsd === 'number') {
      tenant.aiConfig.maxAutoApproveUsd = Math.max(0, Number(req.body.maxAutoApproveUsd));
    }

    appendAuditLog(
      store,
      tenant.id,
      req.user!.email,
      req.user!.role,
      'tenant.config_updated',
      'tenant',
      tenant.id,
      `Updated SaaS tier (${tenant.subscriptionTier}) and AI governance settings.`,
    );
    await persistStore(store);
    res.json({ tenant });
  });

  app.post('/api/members', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }

    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || 'Quantity Surveyor') as UserRole;

    if (!name || !email.includes('@')) {
      res.status(400).json({ error: 'Valid name and email are required.' });
      return;
    }
    if (!VALID_ROLES.has(role)) {
      res.status(400).json({ error: 'Invalid RBAC role.' });
      return;
    }

    const member = {
      id: `usr_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: tenant.id,
      name,
      email,
      role,
      isActive: true,
    };
    store.members.push(member);
    appendAuditLog(store, tenant.id, req.user!.email, req.user!.role, 'member.added', 'member', member.id, `Added ${email} as ${role}.`);
    await persistStore(store);
    res.status(201).json({ member });
  });

  app.post('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }

    const code = String(req.body?.code || '').trim();
    const name = String(req.body?.name || '').trim();
    const clientName = String(req.body?.clientName || '').trim();
    const location = String(req.body?.location || 'Site Sector A').trim();
    const overheadMarginPct = Math.max(0, Math.min(50, Number(req.body?.overheadMarginPct ?? 12.5)));
    const contingencyPct = Math.max(0, Math.min(30, Number(req.body?.contingencyPct ?? 5)));

    if (!code || !name || !clientName) {
      res.status(400).json({ error: 'Project code, name, and client name are required.' });
      return;
    }

    const project: Project = {
      id: `prj_${crypto.randomBytes(4).toString('hex')}`,
      tenantId: tenant.id,
      code,
      name,
      clientName,
      location,
      status: 'tendering',
      overheadMarginPct,
      contingencyPct,
      physicalProgressPct: 0,
      startDate: new Date().toISOString().slice(0, 10),
      targetEndDate: '2027-12-31',
    };
    store.projects.push(project);
    store.projectSiteModels.push(createDefaultSiteModelForProject(project));
    appendAuditLog(store, tenant.id, req.user!.email, req.user!.role, 'project.created', 'project', project.id, `Created project ${code} — ${name}.`);
    await persistStore(store);
    res.status(201).json({ project });
  });

  app.patch('/api/projects/:id/floors', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const project = store.projects.find((p) => p.id === req.params.id && p.tenantId === tenantId);
    if (!project) {
      res.status(404).json({ error: 'Proyek tidak ditemukan pada perusahaan aktif.' });
      return;
    }

    let siteModel = store.projectSiteModels.find((s) => s.projectId === project.id && s.tenantId === tenantId);
    if (!siteModel) {
      siteModel = createDefaultSiteModelForProject(project);
      store.projectSiteModels.push(siteModel);
    }

    const floorId = String(req.body?.floorId || '');
    const floor = siteModel.floors.find((f) => f.id === floorId);
    if (!floor) {
      res.status(404).json({ error: 'Zona/lantai konstruksi tidak ditemukan.' });
      return;
    }

    if (typeof req.body?.progressPct === 'number') {
      floor.progressPct = Math.max(0, Math.min(100, Math.round(req.body.progressPct)));
    }
    const validStatuses = new Set<ConstructionFloorRecord['status']>(['completed', 'in_progress', 'delayed', 'planned']);
    if (req.body?.status && validStatuses.has(req.body.status)) {
      floor.status = req.body.status;
      if (floor.status === 'completed') floor.progressPct = 100;
      if (floor.status !== 'delayed') floor.delayReason = undefined;
    }
    if (typeof req.body?.delayReason === 'string') {
      floor.delayReason = req.body.delayReason.trim() || undefined;
    }
    const validRisks = new Set<ConstructionFloorRecord['safetyRiskLevel']>(['normal', 'caution', 'critical']);
    if (req.body?.safetyRiskLevel && validRisks.has(req.body.safetyRiskLevel)) {
      floor.safetyRiskLevel = req.body.safetyRiskLevel;
      if (floor.safetyRiskLevel === 'normal' && req.body?.safetyNote === undefined) {
        floor.safetyNote = undefined;
      }
    }
    if (typeof req.body?.safetyNote === 'string') {
      floor.safetyNote = req.body.safetyNote.trim() || undefined;
    }
    if (typeof req.body?.materialReadinessPct === 'number') {
      floor.materialReadinessPct = Math.max(0, Math.min(100, Math.round(req.body.materialReadinessPct)));
    }

    const avgProgress =
      siteModel.floors.reduce((acc, f) => acc + f.progressPct, 0) / Math.max(1, siteModel.floors.length);
    project.physicalProgressPct = Number(avgProgress.toFixed(1));
    siteModel.updatedAt = new Date().toISOString();

    appendAuditLog(
      store,
      tenantId,
      req.user!.email,
      req.user!.role,
      'project.floor_updated',
      'project_site',
      project.id,
      `Memperbarui ${floor.label}: progres ${floor.progressPct}% (${floor.status}), K3 ${floor.safetyRiskLevel}.`,
    );
    await persistStore(store);

    broadcastToTenant(tenantId, {
      type: 'project:site_updated',
      tenantId,
      projectId: project.id,
      siteModel,
      physicalProgressPct: project.physicalProgressPct,
    });

    res.json({ siteModel, physicalProgressPct: project.physicalProgressPct });
  });

  app.post('/api/boq/items', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const projectId = String(req.body?.projectId || '');
    const project = store.projects.find((p) => p.id === projectId && p.tenantId === tenantId);
    if (!project) {
      res.status(404).json({ error: 'Project not found in active tenant.' });
      return;
    }

    const wbsCode = String(req.body?.wbsCode || '02.99').trim();
    const category = (req.body?.category || 'Structural') as BoqItem['category'];
    const description = String(req.body?.description || '').trim();
    const unit = (req.body?.unit || 'm3') as BoqItem['unit'];
    const length = Number(req.body?.length ?? 1);
    const width = Number(req.body?.width ?? 1);
    const height = Number(req.body?.height ?? 1);
    const multiplier = Number(req.body?.multiplier ?? 1);
    const materialUnitCost = Number(req.body?.materialUnitCost ?? 0);
    const laborUnitCost = Number(req.body?.laborUnitCost ?? 0);
    const equipmentUnitCost = Number(req.body?.equipmentUnitCost ?? 0);

    if (!description) {
      res.status(400).json({ error: 'Work item description is required.' });
      return;
    }

    const calc = calculateBoqWorkItem({
      length,
      width,
      height,
      multiplier,
      unit,
      materialUnitCost,
      laborUnitCost,
      equipmentUnitCost,
      overheadMarginPct: project.overheadMarginPct,
    });

    const item: BoqItem = {
      id: `boq_${crypto.randomBytes(4).toString('hex')}`,
      tenantId,
      projectId: project.id,
      wbsCode,
      category,
      description,
      unit,
      length,
      width,
      height,
      multiplier,
      computedQuantity: calc.computedQuantity,
      materialUnitCost,
      laborUnitCost,
      equipmentUnitCost,
      baseUnitPrice: calc.baseUnitPrice,
      unitPrice: calc.unitPrice,
      subtotal: calc.subtotal,
      formulaTrace: calc.formulaTrace,
      updatedAt: new Date().toISOString(),
    };

    store.boqItems.push(item);
    appendAuditLog(
      store,
      tenantId,
      req.user!.email,
      req.user!.role,
      'boq.item_added',
      'boq_item',
      item.id,
      `Added ${wbsCode} (${description}) — Deterministic Subtotal $${item.subtotal.toFixed(2)}.`,
    );
    await persistStore(store);
    res.status(201).json({ item });
  });

  app.patch('/api/boq/items/:id', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const item = store.boqItems.find((b) => b.id === req.params.id && b.tenantId === tenantId);
    if (!item) {
      res.status(404).json({ error: 'BOQ item not found in active tenant.' });
      return;
    }
    const project = store.projects.find((p) => p.id === item.projectId && p.tenantId === tenantId);
    const margin = project?.overheadMarginPct ?? 12.5;

    if (req.body?.length !== undefined) item.length = Number(req.body.length);
    if (req.body?.width !== undefined) item.width = Number(req.body.width);
    if (req.body?.height !== undefined) item.height = Number(req.body.height);
    if (req.body?.multiplier !== undefined) item.multiplier = Number(req.body.multiplier);
    if (req.body?.materialUnitCost !== undefined) item.materialUnitCost = Number(req.body.materialUnitCost);
    if (req.body?.laborUnitCost !== undefined) item.laborUnitCost = Number(req.body.laborUnitCost);
    if (req.body?.equipmentUnitCost !== undefined) item.equipmentUnitCost = Number(req.body.equipmentUnitCost);

    const calc = calculateBoqWorkItem({
      length: item.length,
      width: item.width,
      height: item.height,
      multiplier: item.multiplier,
      unit: item.unit,
      materialUnitCost: item.materialUnitCost,
      laborUnitCost: item.laborUnitCost,
      equipmentUnitCost: item.equipmentUnitCost,
      overheadMarginPct: margin,
    });

    item.computedQuantity = calc.computedQuantity;
    item.baseUnitPrice = calc.baseUnitPrice;
    item.unitPrice = calc.unitPrice;
    item.subtotal = calc.subtotal;
    item.formulaTrace = calc.formulaTrace;
    item.updatedAt = new Date().toISOString();

    appendAuditLog(
      store,
      tenantId,
      req.user!.email,
      req.user!.role,
      'boq.item_recalculated',
      'boq_item',
      item.id,
      `Recalculated ${item.wbsCode} — New Deterministic Subtotal $${item.subtotal.toFixed(2)}.`,
    );
    await persistStore(store);
    res.json({ item });
  });

  app.delete('/api/boq/items/:id', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const idx = store.boqItems.findIndex((b) => b.id === req.params.id && b.tenantId === tenantId);
    if (idx === -1) {
      res.status(404).json({ error: 'BOQ item not found.' });
      return;
    }
    const [removed] = store.boqItems.splice(idx, 1);
    appendAuditLog(store, tenantId, req.user!.email, req.user!.role, 'boq.item_deleted', 'boq_item', removed.id, `Removed ${removed.wbsCode} (${removed.description}).`);
    await persistStore(store);
    res.json({ ok: true });
  });

  app.post('/api/documents', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const title = String(req.body?.title || '').trim();
    const docType = (req.body?.docType || 'Tender TOR') as VaultDocument['docType'];
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;
    const content = String(req.body?.content || '').trim();

    if (!title || content.length < 20) {
      res.status(400).json({ error: 'Document title and at least 20 characters of text content are required.' });
      return;
    }

    const docId = `doc_${crypto.randomBytes(4).toString('hex')}`;
    const chunks = chunkDocumentText(content);

    store.documents.unshift({
      id: docId,
      tenantId,
      projectId,
      title,
      docType,
      checksumSha256: crypto.createHash('sha256').update(content).digest('hex'),
      chunkCount: chunks.length,
      uploadedBy: req.user!.email,
      createdAt: new Date().toISOString(),
    });

    chunks.forEach((chunkText, idx) => {
      store.documentChunks.push({
        id: `${docId}_chk_${idx}`,
        tenantId,
        documentId: docId,
        documentTitle: title,
        chunkIndex: idx,
        content: chunkText,
        embedding: computeTextEmbedding(chunkText),
      });
    });

    store.horizonJobs.unshift({
      id: `job_hrz_${crypto.randomBytes(3).toString('hex')}`,
      tenantId,
      queue: 'rag-indexer',
      jobClass: 'App\\Jobs\\IndexDocumentVectorsJob',
      status: 'completed',
      attempts: 1,
      durationMs: 340,
      referenceId: docId,
      createdAt: new Date().toISOString(),
    });

    appendAuditLog(store, tenantId, req.user!.email, req.user!.role, 'document.indexed', 'document', docId, `Indexed "${title}" into ${chunks.length} pgvector chunks.`);
    await persistStore(store);
    res.status(201).json({ documentId: docId, chunkCount: chunks.length });
  });

  app.post('/api/documents/search', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const query = String(req.body?.query || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    const matches = searchTenantChunks(store.documentChunks, tenantId, query, 5).map((m) => ({
      documentTitle: m.chunk.documentTitle,
      chunkIndex: m.chunk.chunkIndex,
      score: m.score,
      content: m.chunk.content,
    }));
    res.json({ matches });
  });

  app.post('/api/ai/run', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }

    if (tenant.aiUsedThisMonth >= tenant.monthlyAiQuota) {
      res.status(429).json({ error: 'Monthly tenant AI execution quota reached. Upgrade subscription tier in SaaS Settings.' });
      return;
    }

    const agentKey = String(req.body?.agentKey || '') as AgentKey;
    const directive = String(req.body?.directive || '').trim();
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;

    if (!directive) {
      res.status(400).json({ error: 'Directive prompt is required for AI Orchestrator.' });
      return;
    }

    const project = projectId
      ? store.projects.find((p) => p.id === projectId && p.tenantId === tenantId) || null
      : null;
    const agentDef = AI_EMPLOYEES.find((a) => a.key === agentKey);
    if (!agentDef) {
      res.status(400).json({ error: 'Invalid AI Employee selection.' });
      return;
    }

    const runId = `run_${crypto.randomBytes(4).toString('hex')}`;
    const jobId = `job_hrz_${crypto.randomBytes(3).toString('hex')}`;
    const startedAt = Date.now();
    const transientKey = `${tenantId}:${agentKey}`;

    transientAgentActivity.set(transientKey, {
      animationState: getActiveProcessingAnimation(agentKey),
      zone: 'workstation',
      taskId: runId,
      taskTitle: directive,
    });
    broadcastToTenant(tenantId, {
      type: 'ai_employee:state',
      tenantId,
      employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
      reason: `${agentDef.name} mulai mengerjakan tugas.`,
    });

    try {
      const result = await runOrchestratedAgent({
        store,
        tenantId,
        project,
        agentKey,
        directive,
        ragTopK: tenant.aiConfig.ragTopK,
      });

      const needsApproval = tenant.aiConfig.requireHumanApproval && agentDef.approvalRequired;
      const run: AiAgentRun = {
        id: runId,
        tenantId,
        projectId: project?.id ?? null,
        agentKey,
        agentName: agentDef.name,
        status: needsApproval ? 'awaiting_approval' : 'approved',
        directive,
        ragCitations: result.ragCitations,
        toolCalls: result.toolCalls,
        structuredOutput: result.structuredOutput,
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      };

      store.agentRuns.unshift(run);
      tenant.aiUsedThisMonth += 1;

      store.horizonJobs.unshift({
        id: jobId,
        tenantId,
        queue: 'ai-orchestrator',
        jobClass: 'App\\Jobs\\ExecuteAiAgentJob',
        status: 'completed',
        attempts: 1,
        durationMs: Math.max(250, Date.now() - startedAt),
        referenceId: runId,
        createdAt: new Date().toISOString(),
      });

      appendAuditLog(
        store,
        tenantId,
        req.user!.email,
        req.user!.role,
        'ai_run.executed',
        'ai_agent_run',
        runId,
        `Executed ${agentDef.name} (${run.status}) for ${project ? project.code : 'Portfolio'}.`,
      );
      transientAgentActivity.delete(transientKey);
      await persistStore(store);

      broadcastToTenant(tenantId, {
        type: 'ai_run:updated',
        tenantId,
        run,
        employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
      });

      res.status(201).json({ run });
    } catch (error: unknown) {
      transientAgentActivity.delete(transientKey);
      broadcastToTenant(tenantId, {
        type: 'ai_employee:state',
        tenantId,
        employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
      });
      const message = error instanceof Error ? error.message : 'AI Orchestrator failed to execute agent.';
      store.horizonJobs.unshift({
        id: jobId,
        tenantId,
        queue: 'ai-orchestrator',
        jobClass: 'App\\Jobs\\ExecuteAiAgentJob',
        status: 'failed',
        attempts: 1,
        durationMs: Math.max(100, Date.now() - startedAt),
        referenceId: runId,
        createdAt: new Date().toISOString(),
      });
      await persistStore(store);
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/runs/:id/decide', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const run = store.agentRuns.find((r) => r.id === req.params.id && r.tenantId === tenantId);
    if (!run) {
      res.status(404).json({ error: 'Agent run not found in active tenant.' });
      return;
    }

    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const note = String(req.body?.note || '').trim();

    run.status = decision;
    run.reviewedBy = req.user!.email;
    run.reviewedAt = new Date().toISOString();
    run.reviewNote =
      note || (decision === 'approved' ? 'Disetujui melalui tinjauan eksekutif.' : 'Ditolak oleh peninjau.');

    let committedBoqCount = 0;
    if (decision === 'approved' && run.projectId && run.structuredOutput?.boqDraftItems?.length) {
      const project = store.projects.find((p) => p.id === run.projectId && p.tenantId === tenantId);
      if (project) {
        for (const draft of run.structuredOutput.boqDraftItems) {
          const calc = calculateBoqWorkItem({
            length: draft.length,
            width: draft.width,
            height: draft.height,
            multiplier: draft.multiplier,
            unit: draft.unit,
            materialUnitCost: draft.materialUnitCost,
            laborUnitCost: draft.laborUnitCost,
            equipmentUnitCost: draft.equipmentUnitCost,
            overheadMarginPct: project.overheadMarginPct,
          });
          store.boqItems.push({
            id: `boq_${crypto.randomBytes(4).toString('hex')}`,
            tenantId,
            projectId: project.id,
            wbsCode: draft.wbsCode,
            category: draft.category,
            description: draft.description,
            unit: draft.unit,
            length: draft.length,
            width: draft.width,
            height: draft.height,
            multiplier: draft.multiplier,
            computedQuantity: calc.computedQuantity,
            materialUnitCost: draft.materialUnitCost,
            laborUnitCost: draft.laborUnitCost,
            equipmentUnitCost: draft.equipmentUnitCost,
            baseUnitPrice: calc.baseUnitPrice,
            unitPrice: calc.unitPrice,
            subtotal: calc.subtotal,
            formulaTrace: calc.formulaTrace,
            updatedAt: new Date().toISOString(),
          });
          committedBoqCount += 1;
        }
      }
    }

    appendAuditLog(
      store,
      tenantId,
      req.user!.email,
      req.user!.role,
      `ai_run.${decision}`,
      'ai_agent_run',
      run.id,
      `${decision === 'approved' ? 'MENYETUJUI' : 'MENOLAK'} hasil ${run.agentName}${committedBoqCount ? ` dan menghitung ${committedBoqCount} item RAB secara deterministik` : ''}.`,
    );
    await persistStore(store);

    broadcastToTenant(tenantId, {
      type: 'ai_run:updated',
      tenantId,
      run,
      employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
    });

    res.json({ run, committedBoqCount });
  });

  app.post('/api/ai/chat', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant tidak ditemukan.' });
      return;
    }

    const agentKey = String(req.body?.agentKey || '') as AgentKey;
    const message = String(req.body?.message || '').trim();
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;

    if (!message) {
      res.status(400).json({ error: 'Pesan untuk pegawai AI wajib diisi.' });
      return;
    }

    const agentDef = AI_EMPLOYEES.find((a) => a.key === agentKey);
    if (!agentDef) {
      res.status(400).json({ error: 'Pegawai AI tidak valid.' });
      return;
    }

    const project = projectId
      ? store.projects.find((p) => p.id === projectId && p.tenantId === tenantId) || null
      : null;

    const userMsg: AgentChatMessage = {
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      tenantId,
      agentKey,
      projectId: project?.id ?? null,
      sender: 'director',
      senderName: req.user!.name,
      text: message,
      citations: [],
      createdAt: new Date().toISOString(),
    };
    store.agentChats.push(userMsg);

    const transientKey = `${tenantId}:${agentKey}`;
    transientAgentActivity.set(transientKey, {
      animationState: 'working_computer',
      zone: 'workstation',
      taskId: userMsg.id,
      taskTitle: `Berdiskusi dengan Direktur: ${message.slice(0, 60)}`,
    });
    broadcastToTenant(tenantId, {
      type: 'ai_employee:state',
      tenantId,
      employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
    });

    try {
      const { reply, citations } = await chatWithAiEmployee({
        store,
        tenantId,
        project,
        agentKey,
        message,
        ragTopK: tenant.aiConfig.ragTopK,
      });

      const agentMsg: AgentChatMessage = {
        id: `msg_${crypto.randomBytes(4).toString('hex')}`,
        tenantId,
        agentKey,
        projectId: project?.id ?? null,
        sender: 'agent',
        senderName: agentDef.name,
        text: reply,
        citations,
        createdAt: new Date().toISOString(),
      };
      store.agentChats.push(agentMsg);
      if (store.agentChats.length > 400) {
        store.agentChats = store.agentChats.slice(-400);
      }

      transientAgentActivity.delete(transientKey);
      await persistStore(store);

      broadcastToTenant(tenantId, {
        type: 'ai_employee:state',
        tenantId,
        employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
      });

      res.status(201).json({ userMessage: userMsg, agentMessage: agentMsg });
    } catch (error: unknown) {
      transientAgentActivity.delete(transientKey);
      broadcastToTenant(tenantId, {
        type: 'ai_employee:state',
        tenantId,
        employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
      });
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Gagal menghubungi layanan AI untuk obrolan.',
      });
    }
  });

  app.post('/api/ai/tts', requireAuth, async (req: AuthRequest, res) => {
    const agentKey = String(req.body?.agentKey || 'project_management') as AgentKey;
    const text = String(req.body?.text || '').trim();

    if (!text) {
      res.status(400).json({ error: 'Teks suara wajib diisi.' });
      return;
    }

    if (!AI_EMPLOYEES.some((e) => e.key === agentKey)) {
      res.status(400).json({ error: 'Pegawai AI tidak valid.' });
      return;
    }

    try {
      const audio = await synthesizeAgentSpeech({
        agentKey,
        text: text.slice(0, 1200),
      });
      res.json(audio);
    } catch (error: unknown) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Gagal menghasilkan suara AI natural.',
      });
    }
  });

  app.post('/api/virtual-office/meeting', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const tenant = store.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant tidak ditemukan.' });
      return;
    }

    const action = req.body?.action === 'end' ? 'end' : 'start';
    if (action === 'end') {
      store.tenantMeetings[tenantId] = { ...DEFAULT_MEETING_STATE };
      appendAuditLog(
        store,
        tenantId,
        req.user!.email,
        req.user!.role,
        'virtual_office.meeting_ended',
        'virtual_meeting',
        tenantId,
        'Menutup rapat koordinasi Ruang Rapat Virtual 3D.',
      );
      await persistStore(store);
      const employeeStates = computeAiEmployeeStates(store, tenantId, transientAgentActivity);
      broadcastToTenant(tenantId, {
        type: 'virtual_office:meeting',
        tenantId,
        meetingState: store.tenantMeetings[tenantId],
        employeeStates,
      });
      res.json({ meetingState: store.tenantMeetings[tenantId], employeeStates });
      return;
    }

    const topic = String(req.body?.topic || 'Evaluasi Progres, K3 & Mitigasi Keterlambatan Proyek').trim();
    const projectId = req.body?.projectId ? String(req.body.projectId) : null;
    const project = projectId
      ? store.projects.find((p) => p.id === projectId && p.tenantId === tenantId) || null
      : null;

    const requestedParticipants = Array.isArray(req.body?.participantKeys)
      ? (req.body.participantKeys as AgentKey[]).filter((k) => AI_EMPLOYEES.some((e) => e.key === k))
      : [];
    const participantKeys: AgentKey[] =
      requestedParticipants.length > 0
        ? requestedParticipants
        : ['project_management', 'quantity_surveyor', 'procurement', 'finance', 'quality_safety'];

    const presenterKey: AgentKey =
      req.body?.presenterKey && participantKeys.includes(req.body.presenterKey)
        ? req.body.presenterKey
        : participantKeys[0];

    for (const k of participantKeys) {
      transientAgentActivity.set(`${tenantId}:${k}`, {
        animationState: 'walking',
        zone: 'meeting_room',
        taskId: 'meeting_walk',
        taskTitle: `Menuju Ruang Rapat: ${topic}`,
      });
    }
    broadcastToTenant(tenantId, {
      type: 'ai_employee:state',
      tenantId,
      employeeStates: computeAiEmployeeStates(store, tenantId, transientAgentActivity),
      reason: 'Pegawai AI berjalan menuju Ruang Rapat 3D.',
    });

    let briefingSummary = '';
    try {
      briefingSummary = await generateMeetingBriefing({
        store,
        tenantId,
        project,
        topic,
        participantKeys,
        presenterKey,
      });
    } catch {
      briefingSummary = `Rapat koordinasi membahas "${topic}" dipimpin oleh Direktur bersama ${participantKeys.length} Pegawai AI.`;
    } finally {
      for (const k of participantKeys) {
        transientAgentActivity.delete(`${tenantId}:${k}`);
      }
    }

    const meetingState: VirtualMeetingState = {
      active: true,
      topic,
      projectId: project?.id ?? null,
      participantKeys,
      presenterKey,
      briefingSummary,
      startedAt: new Date().toISOString(),
      startedBy: req.user!.email,
    };
    store.tenantMeetings[tenantId] = meetingState;

    appendAuditLog(
      store,
      tenantId,
      req.user!.email,
      req.user!.role,
      'virtual_office.meeting_started',
      'virtual_meeting',
      tenantId,
      `Memulai rapat virtual "${topic}" dengan ${participantKeys.length} pegawai AI.`,
    );
    await persistStore(store);

    const employeeStates = computeAiEmployeeStates(store, tenantId, transientAgentActivity);
    broadcastToTenant(tenantId, {
      type: 'virtual_office:meeting',
      tenantId,
      meetingState,
      employeeStates,
    });

    res.status(201).json({ meetingState, employeeStates });
  });

  app.post('/api/python/dispatch', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const projectId = String(req.body?.projectId || '');
    const project = store.projects.find((p) => p.id === projectId && p.tenantId === tenantId);
    if (!project) {
      res.status(404).json({ error: 'Proyek tidak ditemukan pada perusahaan aktif.' });
      return;
    }

    const serviceType = String(req.body?.serviceType || 'BIM_IFC_TAKEOFF') as
      | 'BIM_IFC_TAKEOFF'
      | 'BLUEPRINT_OCR'
      | 'SITE_PPE_VISION';
    const sourceFilename = String(req.body?.sourceFilename || 'Gambar_Kerja_RevA.ifc').trim();

    let extractedSummary = '';
    let extractedRecords: Array<Record<string, string | number>> = [];

    if (serviceType === 'BIM_IFC_TAKEOFF') {
      extractedSummary = `Parser geometri IFC4 mengekstrak volume elemen beton struktur dan baja dari ${sourceFilename}.`;
      extractedRecords = [
        { elemen: 'IfcSlab (Pelat Dermaga)', jumlah: 4, volumeKotorM3: 312.4, satuan: 'm3' },
        { elemen: 'IfcWall (Dinding Penahan)', jumlah: 8, volumeKotorM3: 184.0, satuan: 'm3' },
      ];
    } else if (serviceType === 'BLUEPRINT_OCR') {
      extractedSummary = `Ekstraksi tata letak PaddleOCR mendeteksi 14 notasi tulangan dan 3 catatan mutu beton pada ${sourceFilename}.`;
      extractedRecords = [
        { lembar: 'S-204', mutuTerdeteksi: 'Beton K-350 / fc 30 MPa', notasiBesi: 'D22-150 BJTD-40' },
        { lembar: 'S-205', mutuTerdeteksi: 'Selimut Beton Minimum 50mm Laut', notasiBesi: 'Sengkang D16-200' },
      ];
    } else {
      extractedSummary = `Inspeksi visi komputer YOLOv8 memindai ${sourceFilename}: 22 pekerja terdeteksi, 21 patuh APD lengkap, 1 peringatan tali helm.`;
      extractedRecords = [
        { zona: 'Bekisting Pile Cap Dermaga', pekerjaTerdeteksi: 22, kepatuhanHelmPct: 100, kepatuhanHarnessPct: 95.4 },
      ];
    }

    const jobId = `py_${crypto.randomBytes(4).toString('hex')}`;
    store.pythonJobs.unshift({
      id: jobId,
      tenantId,
      projectId: project.id,
      serviceType,
      sourceFilename,
      status: 'completed',
      extractedSummary,
      extractedRecords,
      createdAt: new Date().toISOString(),
    });

    store.horizonJobs.unshift({
      id: `job_hrz_${crypto.randomBytes(3).toString('hex')}`,
      tenantId,
      queue: 'python-bim-ocr',
      jobClass: `App\\Jobs\\Python${serviceType}Job`,
      status: 'completed',
      attempts: 1,
      durationMs: 1420,
      referenceId: jobId,
      createdAt: new Date().toISOString(),
    });

    appendAuditLog(store, tenantId, req.user!.email, req.user!.role, 'python_service.dispatched', 'python_job', jobId, `Menjalankan layanan ${serviceType} untuk berkas ${sourceFilename}.`);
    await persistStore(store);
    res.status(201).json({ jobId });
  });

  app.post('/api/n8n/rules', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const eventName = String(req.body?.eventName || 'tender.analyzed') as
      | 'tender.analyzed'
      | 'boq.approved'
      | 'ai_run.awaiting_approval'
      | 'hse.ncr_flagged';
    const rawUrl = String(req.body?.targetUrl || '').trim();

    let safeUrl: string;
    try {
      safeUrl = validateSafeWebhookUrl(rawUrl);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid webhook URL.' });
      return;
    }

    const rule = {
      id: `n8n_${crypto.randomBytes(4).toString('hex')}`,
      tenantId,
      eventName,
      targetUrl: safeUrl,
      enabled: true,
    };
    store.n8nRules.unshift(rule);
    appendAuditLog(store, tenantId, req.user!.email, req.user!.role, 'n8n.rule_created', 'n8n_rule', rule.id, `Configured n8n webhook for ${eventName}.`);
    await persistStore(store);
    res.status(201).json({ rule });
  });

  app.patch('/api/n8n/rules/:id/toggle', requireAuth, async (req: AuthRequest, res) => {
    const store = await getStore();
    const tenantId = String(req.headers['x-tenant-id'] || '');
    const rule = store.n8nRules.find((r) => r.id === req.params.id && r.tenantId === tenantId);
    if (!rule) {
      res.status(404).json({ error: 'Webhook rule not found.' });
      return;
    }
    rule.enabled = !rule.enabled;
    await persistStore(store);
    res.json({ rule });
  });

  app.get('/api/laravel-files', requireAuth, async (_req, res) => {
    try {
      const files = await listLaravelFilesRecursive(LARAVEL_ROOT, LARAVEL_ROOT);
      res.json({ files });
    } catch {
      res.status(500).json({ error: 'Unable to enumerate Laravel blueprint files.' });
    }
  });

  app.get('/api/laravel-files/content', requireAuth, async (req, res) => {
    const relPath = String(req.query.path || '');
    if (!relPath) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }

    const resolved = path.resolve(LARAVEL_ROOT, relPath);
    if (!resolved.startsWith(LARAVEL_ROOT + path.sep)) {
      res.status(403).json({ error: 'Access denied outside laravel-ecosystem directory.' });
      return;
    }

    try {
      const content = await fs.readFile(resolved, 'utf8');
      res.json({ path: relPath, content });
    } catch {
      res.status(404).json({ error: 'Blueprint file not found.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`BuildMind AI Construction Ecosystem listening on http://0.0.0.0:${PORT} (HTTP + WebSocket /ws)`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start BuildMind server:', err);
  process.exit(1);
});
