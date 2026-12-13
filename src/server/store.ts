import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AgentChatMessage,
  AiAgentRun,
  AuditLogEntry,
  BoqItem,
  DocumentChunk,
  HorizonJob,
  N8nWebhookRule,
  Project,
  ProjectSiteModel,
  PythonMicroserviceJob,
  Tenant,
  TenantMember,
  UserRole,
  VaultDocument,
  VirtualMeetingState,
} from '../shared/types.ts';
import { calculateBoqWorkItem } from './constructionEngine.ts';
import { chunkDocumentText, computeTextEmbedding } from './ragEngine.ts';

export interface AdminCredentialRecord {
  email: string;
  name: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

export interface BuildMindStore {
  seedLocale?: string;
  adminAccount: AdminCredentialRecord | null;
  tenants: Tenant[];
  members: TenantMember[];
  projects: Project[];
  boqItems: BoqItem[];
  documents: VaultDocument[];
  documentChunks: DocumentChunk[];
  agentRuns: AiAgentRun[];
  horizonJobs: HorizonJob[];
  pythonJobs: PythonMicroserviceJob[];
  n8nRules: N8nWebhookRule[];
  auditLogs: AuditLogEntry[];
  projectSiteModels: ProjectSiteModel[];
  agentChats: AgentChatMessage[];
  tenantMeetings: Record<string, VirtualMeetingState>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'buildmind_store.json');

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

let cachedStore: BuildMindStore | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function makeBoq(
  id: string,
  tenantId: string,
  projectId: string,
  wbsCode: string,
  category: BoqItem['category'],
  description: string,
  unit: BoqItem['unit'],
  length: number,
  width: number,
  height: number,
  multiplier: number,
  materialUnitCost: number,
  laborUnitCost: number,
  equipmentUnitCost: number,
  overheadMarginPct: number,
): BoqItem {
  const calc = calculateBoqWorkItem({
    length,
    width,
    height,
    multiplier,
    unit,
    materialUnitCost,
    laborUnitCost,
    equipmentUnitCost,
    overheadMarginPct,
  });

  return {
    id,
    tenantId,
    projectId,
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
    updatedAt: '2026-12-10T09:15:00.000Z',
  };
}

function createInitialStore(existingAdmin: AdminCredentialRecord | null = null): BuildMindStore {
  const t1 = 'ten_adhi_nusantara';
  const t2 = 'ten_wijaya_mandiri';

  const tenants: Tenant[] = [
    {
      id: t1,
      name: 'PT Adhi Karya Nusantara Tbk',
      slug: 'adhi-nusantara',
      subscriptionTier: 'Enterprise',
      monthlyAiQuota: 2500,
      aiUsedThisMonth: 418,
      aiConfig: {
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        requireHumanApproval: true,
        ragTopK: 4,
        maxAutoApproveUsd: 250000000,
      },
      createdAt: '2026-06-14T08:00:00.000Z',
    },
    {
      id: t2,
      name: 'PT Wijaya Konstruksi Mandiri',
      slug: 'wijaya-mandiri',
      subscriptionTier: 'Growth',
      monthlyAiQuota: 800,
      aiUsedThisMonth: 192,
      aiConfig: {
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        requireHumanApproval: true,
        ragTopK: 3,
        maxAutoApproveUsd: 75000000,
      },
      createdAt: '2026-09-02T10:30:00.000Z',
    },
  ];

  const members: TenantMember[] = [
    { id: 'usr_1', tenantId: t1, name: 'Ir. Hendra Wijaya, MT', email: 'hendra.wijaya@adhikarya-id.co.id', role: 'Executive', isActive: true },
    { id: 'usr_2', tenantId: t1, name: 'Rizky Pratama, ST', email: 'rizky.qs@adhikarya-id.co.id', role: 'Quantity Surveyor', isActive: true },
    { id: 'usr_3', tenantId: t1, name: 'Siti Nurhaliza, SE', email: 'siti.procurement@adhikarya-id.co.id', role: 'Procurement Lead', isActive: true },
    { id: 'usr_4', tenantId: t1, name: 'Budi Santoso, SKM', email: 'budi.k3@adhikarya-id.co.id', role: 'Safety Officer', isActive: true },
    { id: 'usr_5', tenantId: t2, name: 'Dewi Anggraini, ST, MM', email: 'dewi.anggraini@wijayamandiri.co.id', role: 'Project Director', isActive: true },
    { id: 'usr_6', tenantId: t2, name: 'Fajar Nugroho, Ak', email: 'fajar.finance@wijayamandiri.co.id', role: 'Finance Controller', isActive: true },
  ];

  const projects: Project[] = [
    {
      id: 'prj_lrt_jakarta',
      tenantId: t1,
      code: 'AKN-JKT-01',
      name: 'Pembangunan Jalan Layang & Stasiun LRT Koridor Timur Jakarta',
      clientName: 'Otorita Transportasi Jabodetabek',
      location: 'Cawang – Bekasi Timur, DKI Jakarta',
      status: 'active',
      overheadMarginPct: 12.5,
      contingencyPct: 5.0,
      physicalProgressPct: 44.8,
      startDate: '2026-04-01',
      targetEndDate: '2027-11-30',
    },
    {
      id: 'prj_pelabuhan_sby',
      tenantId: t1,
      code: 'AKN-SBY-04',
      name: 'Dermaga Peti Kemas Laut Dalam & Pondasi Crane Tanjung Perak',
      clientName: 'PT Pelabuhan Nusantara Terminal',
      location: 'Dermaga 9 Tanjung Perak, Surabaya',
      status: 'tendering',
      overheadMarginPct: 14.0,
      contingencyPct: 6.5,
      physicalProgressPct: 0,
      startDate: '2027-02-01',
      targetEndDate: '2028-08-15',
    },
    {
      id: 'prj_ikn_hub',
      tenantId: t2,
      code: 'WKM-IKN-02',
      name: 'Gedung Pusat Inovasi Nusantara (14 Lantai Hybrid Kayu-Beton)',
      clientName: 'Otorita Ibu Kota Nusantara (OIKN)',
      location: 'KIPP Sub-WP 1A, Penajam Paser Utara, Kalimantan Timur',
      status: 'active',
      overheadMarginPct: 11.0,
      contingencyPct: 4.5,
      physicalProgressPct: 62.3,
      startDate: '2026-02-15',
      targetEndDate: '2027-05-20',
    },
  ];

  const boqItems: BoqItem[] = [
    makeBoq('boq_1', t1, 'prj_lrt_jakarta', '01.02', 'Earthwork', 'Galian Struktur Pile Cap & Dewatering Zona Cawang', 'm3', 42, 12, 3.2, 4, 240000, 185000, 310000, 12.5),
    makeBoq('boq_2', t1, 'prj_lrt_jakarta', '02.01', 'Structural', 'Pengecoran Kolom Pier Beton Bertulang (K-350 / fc 30 MPa)', 'm3', 2.4, 2.4, 9.5, 16, 1850000, 680000, 420000, 12.5),
    makeBoq('boq_3', t1, 'prj_lrt_jakarta', '02.04', 'Structural', 'Ereksi Box Girder Pracetak & Post-Tensioning Bentang Layang', 'm3', 18.5, 6.2, 2.1, 12, 2750000, 950000, 1150000, 12.5),
    makeBoq('boq_4', t1, 'prj_lrt_jakarta', '04.01', 'MEP', 'Pekerjaan Conduit Daya Traksi Stasiun & Sistem Pentanahan', 'm', 480, 1, 1, 2, 580000, 340000, 145000, 12.5),
    makeBoq('boq_5', t1, 'prj_pelabuhan_sby', '02.01', 'Structural', 'Slab Pile Cap Beton Mutu Marine C40 Tahan Sulfat', 'm3', 68, 18, 1.8, 2, 2250000, 790000, 560000, 14.0),
    makeBoq('boq_6', t2, 'prj_ikn_hub', '02.02', 'Structural', 'Dinding Inti Geser (Core Shear Wall) Beton Bertulang Lt 1-14', 'm3', 24, 0.45, 48, 2, 1780000, 650000, 380000, 11.0),
    makeBoq('boq_7', t2, 'prj_ikn_hub', '03.05', 'Architectural', 'Raised Floor Akustik & Partisi Tahan Api Zona Perkantoran IKN', 'm2', 45, 28, 1, 10, 780000, 390000, 75000, 11.0),
  ];

  const rawDocs: Array<{
    id: string;
    tenantId: string;
    projectId: string | null;
    title: string;
    docType: VaultDocument['docType'];
    content: string;
  }> = [
    {
      id: 'doc_rks_lrt',
      tenantId: t1,
      projectId: 'prj_lrt_jakarta',
      title: 'RKS Bab 4.2 — Spesifikasi Beton Pier K-350 & Daktilitas Gempa SNI 2847',
      docType: 'Tender TOR',
      content:
        'Seluruh kolom pier beton bertulang cor di tempat wajib mencapai kuat tekan minimum fc 30 MPa (setara K-350) pada umur 28 hari dengan rasio air-semen maksimum 0,42 sesuai SNI 2847:2019. Baja tulangan ulir wajib memenuhi mutu BJTD-40 dengan sambungan mekanis coupler pada zona sambungan lewatan.\n\nDenda keterlambatan sebesar 1 permil (0,1%) per hari kalender dari nilai bagian kontrak yang terlambat. Kontraktor wajib menjaga retensi 5% dan melampirkan laporan uji tekan silinder beton ITP sebelum penagihan termijn bulanan disetujui.',
    },
    {
      id: 'doc_geotek_sby',
      tenantId: t1,
      projectId: 'prj_pelabuhan_sby',
      title: 'Laporan Penyelidikan Tanah Sondir & Bor BH-01 s.d. BH-08 — Tanjung Perak',
      docType: 'Geotech Report',
      content:
        'Lapisan tanah bawah permukaan di Dermaga 9 Tanjung Perak terdiri atas lempung kelanauan lunak laut setebal 11,5 meter (SPT N=2-4) di atas lapisan pasir padat tersementasi pada elevasi -18,0m LWS. Kadar sulfat air laut mensyaratkan penggunaan semen tahan sulfat Tipe V atau campuran pozolan slag untuk seluruh pile cap terendam.\n\nTiang pancang spun pile atau bore pile wajib masuk minimum 4,0 meter ke lapisan pasir padat untuk membatasi penurunan diferensial akibat beban roda crane dermaga 65 ton.',
    },
    {
      id: 'doc_penawaran_besi',
      tenantId: t1,
      projectId: 'prj_lrt_jakarta',
      title: 'Penawaran Harga Vendor #VQ-8841 — Krakatau Steel & Adhimix Precast',
      docType: 'Vendor Quote',
      content:
        'Penawaran berlaku 30 hari kalender: Besi tulangan ulir SNI BJTD-40 diameter D16-D32 harga franco stockyard Cawang Rp 15.400/kg, minimum pemesanan 45 ton dengan waktu kirim 14 hari. Beton Ready-Mix K-350 slump 12±2 cm harga Rp 1.280.000/m3 termasuk biaya lembur pengecoran malam.',
    },
    {
      id: 'doc_ikn_spek',
      tenantId: t2,
      projectId: 'prj_ikn_hub',
      title: 'Spesifikasi Teknis Struktur & Proteksi Kebakaran Gedung Hijau IKN',
      docType: 'Structural Spec',
      content:
        'Dinding inti geser beton bertulang melayani kekakuan lateral beban angin dan gempa untuk Lantai 1 hingga 14. Sekat tahan api antara pelat lantai kayu rekayasa (CLT) dan core beton wajib menggunakan collar intumescent ketahanan 2 jam pada seluruh penetrasi jalur MEP.',
    },
  ];

  const documents: VaultDocument[] = [];
  const documentChunks: DocumentChunk[] = [];

  for (const doc of rawDocs) {
    const pieces = chunkDocumentText(doc.content);
    documents.push({
      id: doc.id,
      tenantId: doc.tenantId,
      projectId: doc.projectId,
      title: doc.title,
      docType: doc.docType,
      checksumSha256: crypto.createHash('sha256').update(doc.content).digest('hex'),
      chunkCount: pieces.length,
      uploadedBy: doc.tenantId === t1 ? 'hendra.wijaya@adhikarya-id.co.id' : 'dewi.anggraini@wijayamandiri.co.id',
      createdAt: '2026-12-09T11:20:00.000Z',
    });

    pieces.forEach((piece, idx) => {
      documentChunks.push({
        id: `${doc.id}_chk_${idx}`,
        tenantId: doc.tenantId,
        documentId: doc.id,
        documentTitle: doc.title,
        chunkIndex: idx,
        content: piece,
        embedding: computeTextEmbedding(piece),
      });
    });
  }

  const agentRuns: AiAgentRun[] = [
    {
      id: 'run_seed_tender_1',
      tenantId: t1,
      projectId: 'prj_pelabuhan_sby',
      agentKey: 'tender_analysis',
      agentName: 'Agen Analisis Tender',
      status: 'awaiting_approval',
      directive: 'Audit risiko geoteknik tanah lempung lunak Tanjung Perak dan syarat ketahanan beton lingkungan laut sebelum pengajuan penawaran.',
      ragCitations: [
        {
          documentTitle: 'Laporan Penyelidikan Tanah Sondir & Bor BH-01 s.d. BH-08 — Tanjung Perak',
          chunkIndex: 0,
          score: 0.86,
          excerpt: 'Lapisan tanah bawah permukaan di Dermaga 9 Tanjung Perak terdiri atas lempung kelanauan lunak laut setebal 11,5 meter...',
        },
      ],
      toolCalls: [
        {
          toolName: 'search_tenant_rag',
          inputSummary: 'query="lempung lunak Tanjung Perak sulfat pile cap"',
          outputSummary: 'Ditemukan 2 potongan dokumen relevan dari Laporan Bor BH-01 s.d. BH-08',
        },
      ],
      structuredOutput: {
        summary: 'Strata tanah Dermaga 9 Tanjung Perak mensyaratkan campuran beton tahan sulfat Tipe V dan pemancangan tiang hingga kedalaman pasir padat -18,0m LWS.',
        confidenceNote: 'Bersumber dari laporan penyelidikan tanah BH-01 s.d. BH-08; penyesuaian biaya wajib diproses oleh Mesin RAB/BOQ.',
        keyFindings: [
          'Lapisan lempung lunak 11,5m berisiko menimbulkan negative skin friction pada pondasi dangkal.',
          'Paparan sulfat air laut mewajibkan semen Tipe V atau blended slag untuk pile cap.',
          'Beban roda crane 65 ton mensyaratkan penetrasi minimum 4,0m ke dalam lapisan pasir padat.',
        ],
        actionItems: [
          { title: 'Tambahkan koefisien aditif beton tahan sulfat pada WBS 02.01', ownerRole: 'Quantity Surveyor', priority: 'High' },
          { title: 'Konfirmasi ketersediaan ponton pancang laut untuk Q1 2027', ownerRole: 'Procurement Lead', priority: 'Medium' },
        ],
        metrics: {
          identifiedRiskCount: 3,
          recommendedContingencyPct: 6.5,
        },
      },
      createdAt: '2026-12-12T10:12:00.000Z',
      completedAt: '2026-12-12T10:12:04.000Z',
    },
    {
      id: 'run_seed_hse_1',
      tenantId: t1,
      projectId: 'prj_lrt_jakarta',
      agentKey: 'quality_safety',
      agentName: 'Agen Mutu & K3 (QA/QC & HSE)',
      status: 'approved',
      directive: 'Verifikasi kesiapan pengecoran malam Zona Cawang dan titik tahan ITP untuk Kolom Pier P-08 s.d. P-12.',
      ragCitations: [
        {
          documentTitle: 'RKS Bab 4.2 — Spesifikasi Beton Pier K-350 & Daktilitas Gempa SNI 2847',
          chunkIndex: 0,
          score: 0.81,
          excerpt: 'Seluruh kolom pier beton bertulang cor di tempat wajib mencapai kuat tekan minimum fc 30 MPa (setara K-350)...',
        },
      ],
      toolCalls: [
        {
          toolName: 'check_python_vision_ppe',
          inputSummary: 'manifest_shift_malam_cawang.jpg',
          outputSummary: '18/18 pekerja lengkap mengenakan helm proyek, body harness, dan rompi visibilitas tinggi.',
        },
      ],
      structuredOutput: {
        summary: 'Titik tahan ITP pengecoran malam Pier P-08 hingga P-12 disetujui dengan catatan uji slump di lapangan sebelum tuang.',
        confidenceNote: 'Terverifikasi terhadap RKS Bab 4.2 dan inspeksi APD shift malam.',
        keyFindings: [
          'Rasio air-semen terkunci <= 0,42 pada surat jalan batching plant.',
          'Catatan torsi coupler mekanis tulangan utama terverifikasi 100%.',
        ],
        actionItems: [
          { title: 'Ambil 6 benda uji silinder beton per 50 m3 pengecoran', ownerRole: 'Safety Officer', priority: 'High' },
        ],
      },
      reviewedBy: 'hendra.wijaya@adhikarya-id.co.id',
      reviewedAt: '2026-12-12T11:45:00.000Z',
      reviewNote: 'Disetujui untuk jendela pengecoran malam pukul 22.00 WIB.',
      createdAt: '2026-12-12T11:30:00.000Z',
      completedAt: '2026-12-12T11:30:03.000Z',
    },
  ];

  const horizonJobs: HorizonJob[] = [
    {
      id: 'job_hrz_101',
      tenantId: t1,
      queue: 'ai-orchestrator',
      jobClass: 'App\\Jobs\\ExecuteAiAgentJob',
      status: 'completed',
      attempts: 1,
      durationMs: 3120,
      referenceId: 'run_seed_tender_1',
      createdAt: '2026-12-12T10:12:00.000Z',
    },
    {
      id: 'job_hrz_102',
      tenantId: t1,
      queue: 'python-bim-ocr',
      jobClass: 'App\\Jobs\\DispatchPythonIfcTakeoffJob',
      status: 'completed',
      attempts: 1,
      durationMs: 4850,
      referenceId: 'py_ifc_001',
      createdAt: '2026-12-12T09:40:00.000Z',
    },
    {
      id: 'job_hrz_103',
      tenantId: t2,
      queue: 'rag-indexer',
      jobClass: 'App\\Jobs\\IndexDocumentVectorsJob',
      status: 'completed',
      attempts: 1,
      durationMs: 920,
      referenceId: 'doc_ikn_spek',
      createdAt: '2026-12-09T11:20:05.000Z',
    },
  ];

  const pythonJobs: PythonMicroserviceJob[] = [
    {
      id: 'py_ifc_001',
      tenantId: t1,
      projectId: 'prj_lrt_jakarta',
      serviceType: 'BIM_IFC_TAKEOFF',
      sourceFilename: 'Viaduct_LRT_Cawang_RevC.ifc',
      status: 'completed',
      extractedSummary: 'Parser geometri IFC4 mengekstrak volume 16 kolom pier (IfcColumn) dan 12 segmen box girder (IfcBeam).',
      extractedRecords: [
        { elemen: 'IfcColumn (Pier P01-P16)', jumlah: 16, volumeKotorM3: 875.52, rasioBesiKgM3: 118 },
        { elemen: 'IfcBeam (Box Girder)', jumlah: 12, volumeKotorM3: 2890.44, tendonPostTension: 48 },
      ],
      createdAt: '2026-12-12T09:40:00.000Z',
    },
  ];

  const n8nRules: N8nWebhookRule[] = [
    {
      id: 'n8n_1',
      tenantId: t1,
      eventName: 'ai_run.awaiting_approval',
      targetUrl: 'https://n8n.internal.buildmind.example/webhook/notifikasi-persetujuan',
      enabled: true,
      lastTriggeredAt: '2026-12-12T10:12:04.000Z',
      lastStatusCode: 200,
    },
    {
      id: 'n8n_2',
      tenantId: t1,
      eventName: 'boq.approved',
      targetUrl: 'https://n8n.internal.buildmind.example/webhook/sinkronisasi-erp-rab',
      enabled: true,
    },
    {
      id: 'n8n_3',
      tenantId: t2,
      eventName: 'tender.analyzed',
      targetUrl: 'https://n8n.internal.buildmind.example/webhook/crm-lelang-wijaya',
      enabled: false,
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_1',
      tenantId: t1,
      actorEmail: 'hendra.wijaya@adhikarya-id.co.id',
      actorRole: 'Executive',
      action: 'ai_run.approved',
      subjectType: 'ai_agent_run',
      subjectId: 'run_seed_hse_1',
      detail: 'Menyetujui izin titik tahan ITP pengecoran malam Zona Cawang dari Agen Mutu & K3.',
      createdAt: '2026-12-12T11:45:00.000Z',
    },
    {
      id: 'aud_2',
      tenantId: t1,
      actorEmail: 'rizky.qs@adhikarya-id.co.id',
      actorRole: 'Quantity Surveyor',
      action: 'boq.recalculated',
      subjectType: 'project',
      subjectId: 'prj_lrt_jakarta',
      detail: 'Menjalankan perhitungan ulang RAB deterministik untuk 4 item WBS dengan margin overhead 12,50%.',
      createdAt: '2026-12-12T09:15:00.000Z',
    },
  ];

  const projectSiteModels = createInitialSiteModels();

  return {
    seedLocale: 'id-ID-v1',
    adminAccount: existingAdmin,
    tenants,
    members,
    projects,
    boqItems,
    documents,
    documentChunks,
    agentRuns,
    horizonJobs,
    pythonJobs,
    n8nRules,
    auditLogs,
    projectSiteModels,
    agentChats: [],
    tenantMeetings: {},
  };
}

export function createDefaultSiteModelForProject(project: Project): ProjectSiteModel {
  return {
    projectId: project.id,
    tenantId: project.tenantId,
    siteArchetype: 'highrise_tower',
    floors: [
      {
        id: `${project.id}_f0`,
        levelNumber: 0,
        label: 'Fondasi & Pile Cap',
        structuralType: 'foundation',
        progressPct: project.status === 'tendering' ? 0 : 100,
        status: project.status === 'tendering' ? 'planned' : 'completed',
        safetyRiskLevel: 'normal',
        materialReadinessPct: 92,
        activeCrewCount: project.status === 'tendering' ? 0 : 18,
        milestoneName: 'Uji Pondasi & Galian Dasar',
      },
      {
        id: `${project.id}_f1`,
        levelNumber: 1,
        label: 'Lantai 1 — Podium Struktur',
        structuralType: 'podium',
        progressPct: project.status === 'tendering' ? 0 : 65,
        status: project.status === 'tendering' ? 'planned' : 'in_progress',
        safetyRiskLevel: 'normal',
        materialReadinessPct: 84,
        activeCrewCount: project.status === 'tendering' ? 0 : 24,
        milestoneName: 'Pengecoran Pelat & Kolom Lantai 1',
      },
      {
        id: `${project.id}_f2`,
        levelNumber: 2,
        label: 'Lantai 2 — Struktur Tipikal',
        structuralType: 'typical_floor',
        progressPct: 0,
        status: 'planned',
        safetyRiskLevel: 'normal',
        materialReadinessPct: 75,
        activeCrewCount: 0,
        milestoneName: 'Bekisting & Tulangan Lantai 2',
      },
      {
        id: `${project.id}_f3`,
        levelNumber: 3,
        label: 'Atap & MEP Utama',
        structuralType: 'roof_mep',
        progressPct: 0,
        status: 'planned',
        safetyRiskLevel: 'normal',
        materialReadinessPct: 60,
        activeCrewCount: 0,
        milestoneName: 'Pemasangan Rangka Atap & Mekanikal',
      },
    ],
    equipment: [
      {
        id: `${project.id}_eq1`,
        name: 'Tower Crane TC-01',
        type: 'tower_crane',
        status: project.status === 'tendering' ? 'standby' : 'operating',
        zoneLabel: 'Sektor Pusat',
      },
      {
        id: `${project.id}_eq2`,
        name: 'Stockyard Besi & Beton',
        type: 'material_yard',
        status: 'operating',
        zoneLabel: 'Gerbang Logistik',
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

function createInitialSiteModels(): ProjectSiteModel[] {
  const iknFloors: ProjectSiteModel['floors'] = [
    {
      id: 'ikn_f0',
      levelNumber: 0,
      label: 'Basement & Fondasi Rakit',
      structuralType: 'foundation',
      progressPct: 100,
      status: 'completed',
      safetyRiskLevel: 'normal',
      materialReadinessPct: 100,
      activeCrewCount: 8,
      milestoneName: 'Serah Terima Struktur Bawah',
    },
    ...Array.from({ length: 12 }, (_, idx) => {
      const floorNo = idx + 1;
      const isDelayed = floorNo === 11;
      const isDone = floorNo <= 7;
      const pct = isDone ? 100 : floorNo <= 10 ? 78 : isDelayed ? 32 : 12;
      return {
        id: `ikn_f${floorNo}`,
        levelNumber: floorNo,
        label: `Lantai ${floorNo} — ${floorNo <= 3 ? 'Podium Publik' : 'Zona Inovasi CLT'}`,
        structuralType: (floorNo <= 3 ? 'podium' : 'typical_floor') as 'podium' | 'typical_floor',
        progressPct: pct,
        status: (isDone ? 'completed' : isDelayed ? 'delayed' : 'in_progress') as
          | 'completed'
          | 'delayed'
          | 'in_progress',
        delayReason: isDelayed ? 'Keterlambatan pengiriman panel kayu CLT & collar tahan api 2 jam.' : undefined,
        safetyRiskLevel: (floorNo === 11 || floorNo === 12 ? 'caution' : 'normal') as 'normal' | 'caution',
        safetyNote: floorNo === 11 ? 'Zona penetrasi shaft MEP terbuka — wajib pagar pengaman tepi.' : undefined,
        materialReadinessPct: isDelayed ? 48 : isDone ? 100 : 86,
        materialAlert: isDelayed ? 'Stok collar intumescent 2-jam tersisa 48% di gudang.' : undefined,
        activeCrewCount: isDone ? 6 : 18,
        milestoneName: `Struktur Core & Pelat Lantai ${floorNo}`,
      };
    }),
    {
      id: 'ikn_f13',
      levelNumber: 13,
      label: 'Lantai 13–14 — Atap Hijau & Ruang MEP',
      structuralType: 'roof_mep',
      progressPct: 0,
      status: 'planned',
      safetyRiskLevel: 'normal',
      materialReadinessPct: 62,
      activeCrewCount: 0,
      milestoneName: 'Topping Off & Chiller MEP',
    },
  ];

  return [
    {
      projectId: 'prj_lrt_jakarta',
      tenantId: 'ten_adhi_nusantara',
      siteArchetype: 'viaduct_station',
      floors: [
        {
          id: 'lrt_f0',
          levelNumber: 0,
          label: 'Zona 1 — Galian & Pile Cap Cawang',
          structuralType: 'foundation',
          progressPct: 100,
          status: 'completed',
          safetyRiskLevel: 'normal',
          materialReadinessPct: 100,
          activeCrewCount: 14,
          milestoneName: 'Dewatering & Pile Cap Selesai 100%',
        },
        {
          id: 'lrt_f1',
          levelNumber: 1,
          label: 'Zona 2 — Kolom Pier P01–P16 (K-350)',
          structuralType: 'podium',
          progressPct: 86,
          status: 'in_progress',
          safetyRiskLevel: 'caution',
          safetyNote: 'Pengecoran malam Pier P12: wajib inspeksi body harness & pencahayaan kerja.',
          materialReadinessPct: 92,
          activeCrewCount: 28,
          milestoneName: 'Uji Kuat Tekan Silinder ITP Pier',
        },
        {
          id: 'lrt_f2',
          levelNumber: 2,
          label: 'Zona 3 — Lantai Concourse Stasiun',
          structuralType: 'typical_floor',
          progressPct: 54,
          status: 'in_progress',
          safetyRiskLevel: 'normal',
          materialReadinessPct: 85,
          activeCrewCount: 22,
          milestoneName: 'Pelat Lantai & Akses Tangga Stasiun',
        },
        {
          id: 'lrt_f3',
          levelNumber: 3,
          label: 'Zona 4 — Lintasan Box Girder Layang',
          structuralType: 'viaduct',
          progressPct: 28,
          status: 'delayed',
          delayReason: 'Keterlambatan kedatangan tendon post-tension & baja BJTD-40 batch #4 di stockyard Cawang.',
          safetyRiskLevel: 'critical',
          safetyNote: 'Zona angkat segmen Box Girder 65 ton — radius ayun crane wajib steril dari lalu lintas.',
          materialReadinessPct: 44,
          materialAlert: 'Defisit stok besi BJTD-40 D32 (lead-time 14 hari dari Krakatau Steel).',
          activeCrewCount: 19,
          milestoneName: 'Ereksi & Stressing Box Girder P08–P12',
        },
        {
          id: 'lrt_f4',
          levelNumber: 4,
          label: 'Zona 5 — Peron & Sistem Traksi MEP',
          structuralType: 'typical_floor',
          progressPct: 12,
          status: 'in_progress',
          safetyRiskLevel: 'normal',
          materialReadinessPct: 78,
          activeCrewCount: 10,
          milestoneName: 'Conduit Daya Traksi & Pentanahan',
        },
        {
          id: 'lrt_f5',
          levelNumber: 5,
          label: 'Zona 6 — Rangka Kanopi Atap Stasiun',
          structuralType: 'roof_mep',
          progressPct: 0,
          status: 'planned',
          safetyRiskLevel: 'normal',
          materialReadinessPct: 68,
          activeCrewCount: 0,
          milestoneName: 'Fabrikasi Rangka Baja Atap',
        },
      ],
      equipment: [
        {
          id: 'lrt_eq1',
          name: 'Tower Crane Launcher TC-JKT-01',
          type: 'tower_crane',
          status: 'operating',
          zoneLabel: 'Bentang Pier P08–P12',
        },
        {
          id: 'lrt_eq2',
          name: 'Truck Mixer Ready-Mix K-350 #04',
          type: 'concrete_mixer',
          status: 'operating',
          zoneLabel: 'Akses Gerbang Cawang',
        },
        {
          id: 'lrt_eq3',
          name: 'Excavator PC-200',
          type: 'excavator',
          status: 'standby',
          zoneLabel: 'Zona Galian Timur',
        },
        {
          id: 'lrt_eq4',
          name: 'Stockyard Besi BJTD-40 & Precast',
          type: 'material_yard',
          status: 'operating',
          zoneLabel: 'Yard Logistik Cawang',
        },
      ],
      updatedAt: '2026-12-12T11:45:00.000Z',
    },
    {
      projectId: 'prj_pelabuhan_sby',
      tenantId: 'ten_adhi_nusantara',
      siteArchetype: 'marine_pier',
      floors: [
        {
          id: 'sby_f0',
          levelNumber: 0,
          label: 'Tahap 1 — Tiang Pancang Spun Pile (-18m LWS)',
          structuralType: 'foundation',
          progressPct: 0,
          status: 'planned',
          safetyRiskLevel: 'caution',
          safetyNote: 'Lapisan lempung lunak laut 11,5m (SPT N=2-4) — wajib ponton pancang stabil.',
          materialReadinessPct: 60,
          activeCrewCount: 0,
          milestoneName: 'Mobilisasi Ponton Pancang Laut',
        },
        {
          id: 'sby_f1',
          levelNumber: 1,
          label: 'Tahap 2 — Pile Cap Beton Marine C40 Tipe V',
          structuralType: 'podium',
          progressPct: 0,
          status: 'delayed',
          delayReason: 'Menunggu persetujuan eksekutif atas penyesuaian RAB aditif beton tahan sulfat Tipe V.',
          safetyRiskLevel: 'normal',
          materialReadinessPct: 55,
          materialAlert: 'Perlu kontrak semen Tipe V tahan sulfat.',
          activeCrewCount: 0,
          milestoneName: 'Pengecoran Pile Cap Dermaga',
        },
        {
          id: 'sby_f2',
          levelNumber: 2,
          label: 'Tahap 3 — Pelat Dermaga & Rel Crane 65T',
          structuralType: 'viaduct',
          progressPct: 0,
          status: 'planned',
          safetyRiskLevel: 'normal',
          materialReadinessPct: 40,
          activeCrewCount: 0,
          milestoneName: 'Pemasangan Rel Gantry Crane 65T',
        },
      ],
      equipment: [
        {
          id: 'sby_eq1',
          name: 'Gantry Crane Dermaga (Simulasi Rencana)',
          type: 'tower_crane',
          status: 'standby',
          zoneLabel: 'Dermaga 9 Tanjung Perak',
        },
        {
          id: 'sby_eq2',
          name: 'Area Material Spun Pile Laut',
          type: 'material_yard',
          status: 'standby',
          zoneLabel: 'Lapangan Penumpukan SBY',
        },
      ],
      updatedAt: '2026-12-12T10:15:00.000Z',
    },
    {
      projectId: 'prj_ikn_hub',
      tenantId: 'ten_wijaya_mandiri',
      siteArchetype: 'highrise_tower',
      floors: iknFloors,
      equipment: [
        {
          id: 'ikn_eq1',
          name: 'Luffing Tower Crane TC-IKN-02',
          type: 'tower_crane',
          status: 'operating',
          zoneLabel: 'Core Shear Wall Lt 11',
        },
        {
          id: 'ikn_eq2',
          name: 'Concrete Pump & Mixer IKN',
          type: 'concrete_mixer',
          status: 'operating',
          zoneLabel: 'Akses KIPP 1A',
        },
        {
          id: 'ikn_eq3',
          name: 'Stockyard Panel CLT & Baja',
          type: 'material_yard',
          status: 'operating',
          zoneLabel: 'Zona Laydown Barat',
        },
      ],
      updatedAt: '2026-12-12T10:30:00.000Z',
    },
  ];
}

export async function getStore(): Promise<BuildMindStore> {
  if (cachedStore && cachedStore.seedLocale === 'id-ID-v1') return cachedStore;

  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as BuildMindStore;
    if (parsed.seedLocale !== 'id-ID-v1') {
      cachedStore = createInitialStore(parsed.adminAccount ?? null);
      await persistStore(cachedStore);
      return cachedStore;
    }

    let dirty = false;
    if (!Array.isArray(parsed.projectSiteModels) || parsed.projectSiteModels.length === 0) {
      const initialSites = createInitialSiteModels();
      parsed.projectSiteModels = parsed.projects.map(
        (p) => initialSites.find((s) => s.projectId === p.id) || createDefaultSiteModelForProject(p),
      );
      dirty = true;
    }
    if (!Array.isArray(parsed.agentChats)) {
      parsed.agentChats = [];
      dirty = true;
    }
    if (!parsed.tenantMeetings || typeof parsed.tenantMeetings !== 'object') {
      parsed.tenantMeetings = {};
      dirty = true;
    }

    cachedStore = parsed;
    if (dirty) {
      await persistStore(cachedStore);
    }
    return cachedStore;
  } catch {
    cachedStore = createInitialStore(null);
    await persistStore(cachedStore);
    return cachedStore;
  }
}

export async function persistStore(store: BuildMindStore): Promise<void> {
  cachedStore = store;
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify(store, null, 2), 'utf8');
    await fs.rename(tmpFile, DATA_FILE);
  });
  await writeQueue;
}

export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface SessionClaims {
  email: string;
  name: string;
  role: UserRole;
  exp: number;
}

export function signSessionToken(claims: Omit<SessionClaims, 'exp'>): string {
  const payload: SessionClaims = {
    ...claims,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const claims = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (!claims.exp || claims.exp < Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

export function appendAuditLog(
  store: BuildMindStore,
  tenantId: string,
  actorEmail: string,
  actorRole: string,
  action: string,
  subjectType: string,
  subjectId: string,
  detail: string,
): void {
  store.auditLogs.unshift({
    id: `aud_${crypto.randomBytes(5).toString('hex')}`,
    tenantId,
    actorEmail,
    actorRole,
    action,
    subjectType,
    subjectId,
    detail,
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 300) {
    store.auditLogs = store.auditLogs.slice(0, 300);
  }
}
