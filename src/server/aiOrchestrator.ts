import { GoogleGenAI, Type } from '@google/genai';
import type {
  AgentKey,
  AiAgentRun,
  AiAvatarAnimationState,
  AiEmployeeDefinition,
  AiEmployeeLiveStatus,
  BoqItem,
  Project,
  VirtualOfficeZone,
} from '../shared/types.ts';
import { computeProjectRollup } from './constructionEngine.ts';
import { searchTenantChunks } from './ragEngine.ts';
import type { BuildMindStore } from './store.ts';

export const AI_EMPLOYEES: AiEmployeeDefinition[] = [
  {
    key: 'business_development',
    name: 'Agen Pengembangan Bisnis',
    department: 'Komersial & Pertumbuhan',
    responsibility: 'Penilaian kelayakan lelang (bid/no-bid), analisis profil pemilik proyek, kapasitas jaminan bank, dan skrining margin.',
    tools: ['search_tenant_rag', 'inspect_portfolio_metrics'],
    approvalRequired: true,
  },
  {
    key: 'tender_analysis',
    name: 'Agen Analisis Tender',
    department: 'Manajemen Lelang',
    responsibility: 'Ekstraksi matriks kepatuhan RKS/TOR, klausul denda keterlambatan, syarat jaminan pelaksanaan, dan identifikasi risiko teknis.',
    tools: ['search_tenant_rag', 'extract_compliance_matrix'],
    approvalRequired: true,
  },
  {
    key: 'quantity_surveyor',
    name: 'Agen Quantity Surveyor (QS)',
    department: 'Estimasi & RAB/AHSP',
    responsibility: 'Menyusun usulan dimensi & item pekerjaan WBS; seluruh perhitungan aritmetika & biaya didelegasikan ke Mesin RAB Deterministik.',
    tools: ['search_tenant_rag', 'inspect_project_boq', 'propose_boq_draft_items'],
    approvalRequired: true,
  },
  {
    key: 'proposal',
    name: 'Agen Penyusun Proposal',
    department: 'Proposal Teknis',
    responsibility: 'Menyusun metode pelaksanaan konstruksi, rencana logistik lapangan, dan ringkasan eksekutif dokumen penawaran teknis.',
    tools: ['search_tenant_rag', 'inspect_project_boq'],
    approvalRequired: true,
  },
  {
    key: 'procurement',
    name: 'Agen Pengadaan (Procurement)',
    department: 'Rantai Pasok & Vendor',
    responsibility: 'Menyusun paket RFQ dari kebutuhan material RAB, membandingkan penawaran vendor nasional, dan menandai risiko lead-time.',
    tools: ['search_tenant_rag', 'explode_boq_materials'],
    approvalRequired: true,
  },
  {
    key: 'project_management',
    name: 'Agen Manajemen Proyek',
    department: 'Pengendalian & Jadwal',
    responsibility: 'Analisis lintasan kritis WBS (critical path), penjadwalan milestone, deviasi kurva-S progres fisik, dan mitigasi keterlambatan.',
    tools: ['search_tenant_rag', 'inspect_project_boq'],
    approvalRequired: false,
  },
  {
    key: 'finance',
    name: 'Agen Keuangan Proyek',
    department: 'Kontrol Keuangan',
    responsibility: 'Audit sertifikat tagihan termijn, verifikasi retensi 5%, dan proyeksi arus kas berbasis angka RAB deterministik.',
    tools: ['inspect_project_boq', 'search_tenant_rag'],
    approvalRequired: true,
  },
  {
    key: 'quality_safety',
    name: 'Agen Mutu & K3 (QA/QC & HSE)',
    department: 'QA/QC & K3 Konstruksi',
    responsibility: 'Pemeriksaan titik tahan ITP, kepatuhan uji kuat tekan beton SNI, tinjauan visi komputer APD lapangan, dan rencana CAPA.',
    tools: ['search_tenant_rag', 'inspect_python_vision_logs'],
    approvalRequired: true,
  },
  {
    key: 'handover',
    name: 'Agen Serah Terima (Handover)',
    department: 'Komisioning & PHO/FHO',
    responsibility: 'Verifikasi kelengkapan as-built drawing, buku manual O&M, berita acara komisioning, dan daftar cacat mutu masa pemeliharaan.',
    tools: ['search_tenant_rag', 'inspect_project_boq'],
    approvalRequired: true,
  },
];

export function getAgentDefinition(key: AgentKey): AiEmployeeDefinition {
  const found = AI_EMPLOYEES.find((a) => a.key === key);
  if (!found) {
    throw new Error(`Agen AI tidak dikenal: ${key}`);
  }
  return found;
}

let sharedTtsClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Eksekusi AI memerlukan GEMINI_API_KEY yang terkonfigurasi di panel Settings > Secrets pada server.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Sintesis suara AI memerlukan GEMINI_API_KEY yang terkonfigurasi di panel Settings > Secrets pada server.',
    );
  }
  if (!sharedTtsClient) {
    sharedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedTtsClient;
}

export async function runOrchestratedAgent(params: {
  store: BuildMindStore;
  tenantId: string;
  project: Project | null;
  agentKey: AgentKey;
  directive: string;
  ragTopK: number;
}): Promise<{
  ragCitations: AiAgentRun['ragCitations'];
  toolCalls: AiAgentRun['toolCalls'];
  structuredOutput: NonNullable<AiAgentRun['structuredOutput']>;
}> {
  const { store, tenantId, project, agentKey, directive, ragTopK } = params;
  const agent = getAgentDefinition(agentKey);

  const ragMatches = searchTenantChunks(store.documentChunks, tenantId, directive, ragTopK);
  const ragCitations: AiAgentRun['ragCitations'] = ragMatches.map((m) => ({
    documentTitle: m.chunk.documentTitle,
    chunkIndex: m.chunk.chunkIndex,
    score: m.score,
    excerpt: m.chunk.content.slice(0, 180) + (m.chunk.content.length > 180 ? '...' : ''),
  }));

  const toolCalls: AiAgentRun['toolCalls'] = [
    {
      toolName: 'search_tenant_rag',
      inputSummary: `tenant=${tenantId}, query="${directive.slice(0, 72)}"`,
      outputSummary: `Mengambil ${ragMatches.length} potongan vektor dokumen terisolasi milik perusahaan`,
    },
  ];

  let projectContextText = 'Tidak ada proyek spesifik yang dipilih (analisis portofolio perusahaan).';
  if (project) {
    const projectBoq: BoqItem[] = store.boqItems.filter(
      (b) => b.tenantId === tenantId && b.projectId === project.id,
    );
    const rollup = computeProjectRollup(projectBoq, project.overheadMarginPct, project.contingencyPct);

    toolCalls.push({
      toolName: 'inspect_deterministic_boq',
      inputSummary: `proyek=${project.code} (${projectBoq.length} item WBS)`,
      outputSummary: `Total Kontrak RAB Deterministik: Rp ${Math.round(rollup.grandTotal).toLocaleString('id-ID')}`,
    });

    projectContextText = JSON.stringify({
      projectCode: project.code,
      projectName: project.name,
      clientName: project.clientName,
      location: project.location,
      status: project.status,
      physicalProgressPct: project.physicalProgressPct,
      overheadMarginPct: project.overheadMarginPct,
      contingencyPct: project.contingencyPct,
      deterministicRollupIdr: rollup,
      boqSummary: projectBoq.map((item) => ({
        wbsCode: item.wbsCode,
        category: item.category,
        description: item.description,
        unit: item.unit,
        computedQuantity: item.computedQuantity,
        unitPriceIdr: item.unitPrice,
        subtotalIdr: item.subtotal,
      })),
    });
  }

  const ai = getAiClient();
  const isQs = agentKey === 'quantity_surveyor';

  const systemInstruction = [
    `Anda adalah "${agent.name}" di dalam Ekosistem Konstruksi BuildMind AI (konteks proyek konstruksi Indonesia, standar SNI, mata uang Rupiah IDR).`,
    `Departemen: ${agent.department}. Tanggung Jawab Utama: ${agent.responsibility}`,
    'ATURAN WAJIB: Dilarang mengarang atau menghitung sendiri total biaya finansial. Gunakan hanya angka RAB deterministik yang tersedia pada konteks proyek.',
    'Seluruh teks jawaban (summary, confidenceNote, keyFindings, actionItems) WAJIB ditulis dalam Bahasa Indonesia profesional bidang teknik sipil dan manajemen konstruksi.',
    isQs
      ? 'Jika pengguna meminta usulan item pekerjaan RAB/BOQ baru, sertakan usulan dimensi (length, width, height, multiplier) serta perkiraan harga satuan IDR (materialUnitCost, laborUnitCost, equipmentUnitCost) di boqDraftItems agar mesin RAB deterministik server menghitung volume dan subtotalnya secara presisi.'
      : 'Kosongkan atau abaikan boqDraftItems kecuali mengusulkan item dimensi WBS konkret.',
    'Berikan respons JSON yang valid sesuai skema.',
  ].join('\n');

  const promptPayload = JSON.stringify({
    directive,
    projectContext: projectContextText,
    ragDocuments: ragMatches.map((m) => ({
      documentTitle: m.chunk.documentTitle,
      similarity: m.score,
      content: m.chunk.content,
    })),
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: promptPayload,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: {
            type: Type.STRING,
            description: 'Ringkasan eksekutif temuan teknik dalam 2-3 kalimat Bahasa Indonesia.',
          },
          confidenceNote: {
            type: Type.STRING,
            description: 'Catatan keterlacakan yang merujuk dokumen RAG atau data RAB deterministik.',
          },
          keyFindings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 sampai 5 temuan konkret dalam Bahasa Indonesia berdasarkan data proyek.',
          },
          actionItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                ownerRole: { type: Type.STRING },
                priority: { type: Type.STRING },
              },
              required: ['title', 'ownerRole', 'priority'],
            },
          },
          boqDraftItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                wbsCode: { type: Type.STRING },
                category: { type: Type.STRING },
                description: { type: Type.STRING },
                unit: { type: Type.STRING },
                length: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
                multiplier: { type: Type.NUMBER },
                materialUnitCost: { type: Type.NUMBER },
                laborUnitCost: { type: Type.NUMBER },
                equipmentUnitCost: { type: Type.NUMBER },
              },
              required: [
                'wbsCode',
                'category',
                'description',
                'unit',
                'length',
                'width',
                'height',
                'multiplier',
                'materialUnitCost',
                'laborUnitCost',
                'equipmentUnitCost',
              ],
            },
          },
        },
        required: ['summary', 'confidenceNote', 'keyFindings', 'actionItems'],
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as Partial<NonNullable<AiAgentRun['structuredOutput']>>;

  const validPriorities = new Set(['High', 'Medium', 'Low']);
  const actionItems = (parsed.actionItems ?? []).map((item) => ({
    title: String(item.title || 'Tinjau rekomendasi agen'),
    ownerRole: String(item.ownerRole || 'Project Director'),
    priority: (validPriorities.has(String(item.priority)) ? item.priority : 'Medium') as 'High' | 'Medium' | 'Low',
  }));

  return {
    ragCitations,
    toolCalls,
    structuredOutput: {
      summary: String(parsed.summary || 'Analisis selesai dilaksanakan.'),
      confidenceNote: String(parsed.confidenceNote || 'Berbasis brankas dokumen RAG perusahaan dan data RAB deterministik.'),
      keyFindings: Array.isArray(parsed.keyFindings) ? parsed.keyFindings.map(String) : [],
      actionItems,
      boqDraftItems: Array.isArray(parsed.boqDraftItems) ? parsed.boqDraftItems : undefined,
    },
  };
}

export interface TransientAgentActivity {
  animationState: AiAvatarAnimationState;
  zone: VirtualOfficeZone;
  taskTitle: string;
  taskId: string;
}

export function getActiveProcessingAnimation(agentKey: AgentKey): AiAvatarAnimationState {
  if (agentKey === 'tender_analysis' || agentKey === 'business_development') {
    return 'reading_docs';
  }
  if (agentKey === 'quantity_surveyor' || agentKey === 'quality_safety') {
    return 'analyzing_drawings';
  }
  return 'working_computer';
}

export function computeAiEmployeeStates(
  store: BuildMindStore,
  tenantId: string,
  transientByTenantAgent: Map<string, TransientAgentActivity>,
): AiEmployeeLiveStatus[] {
  const tenantRuns = store.agentRuns.filter((r) => r.tenantId === tenantId);
  const meeting = store.tenantMeetings[tenantId];

  return AI_EMPLOYEES.map((emp) => {
    const empRuns = tenantRuns.filter((r) => r.agentKey === emp.key);
    const pendingRun = empRuns.find((r) => r.status === 'awaiting_approval') || null;
    const latestRun = empRuns[0] || null;
    const completedTasksCount = empRuns.length;
    const approvedTasksCount = empRuns.filter((r) => r.status === 'approved').length;

    const transient = transientByTenantAgent.get(`${tenantId}:${emp.key}`);

    let animationState: AiAvatarAnimationState = 'idle';
    let zone: VirtualOfficeZone = 'workstation';
    let currentTaskId: string | null = null;
    let currentTaskTitle: string | null = null;

    if (transient) {
      animationState = transient.animationState;
      zone = transient.zone;
      currentTaskId = transient.taskId;
      currentTaskTitle = transient.taskTitle;
    } else if (meeting?.active && meeting.participantKeys.includes(emp.key)) {
      animationState = meeting.presenterKey === emp.key ? 'presenting' : 'in_meeting';
      zone = 'meeting_room';
      currentTaskId = 'meeting_active';
      currentTaskTitle = `Rapat: ${meeting.topic}`;
    } else if (pendingRun) {
      animationState = 'awaiting_approval';
      zone = 'command_center';
      currentTaskId = pendingRun.id;
      currentTaskTitle = pendingRun.directive;
    }

    return {
      agentKey: emp.key,
      animationState,
      zone,
      currentTaskId,
      currentTaskTitle,
      pendingApprovalRunId: pendingRun ? pendingRun.id : null,
      completedTasksCount,
      approvedTasksCount,
      lastActiveAt: latestRun?.completedAt || latestRun?.createdAt || null,
    };
  });
}

export async function chatWithAiEmployee(params: {
  store: BuildMindStore;
  tenantId: string;
  project: Project | null;
  agentKey: AgentKey;
  message: string;
  ragTopK: number;
}): Promise<{ reply: string; citations: string[] }> {
  const { store, tenantId, project, agentKey, message, ragTopK } = params;
  const agent = getAgentDefinition(agentKey);
  const ragMatches = searchTenantChunks(store.documentChunks, tenantId, message, ragTopK);
  const citations = Array.from(new Set(ragMatches.map((m) => m.chunk.documentTitle)));

  const projectBoq = project
    ? store.boqItems.filter((b) => b.tenantId === tenantId && b.projectId === project.id)
    : [];
  const rollup = project
    ? computeProjectRollup(projectBoq, project.overheadMarginPct, project.contingencyPct)
    : null;
  const siteModel = project
    ? store.projectSiteModels.find((s) => s.projectId === project.id && s.tenantId === tenantId)
    : null;
  const recentRuns = store.agentRuns
    .filter((r) => r.tenantId === tenantId && r.agentKey === agentKey)
    .slice(0, 3)
    .map((r) => ({
      status: r.status,
      directive: r.directive,
      summary: r.structuredOutput?.summary,
    }));

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: JSON.stringify({
      pertanyaanDirektur: message,
      proyekAktif: project
        ? {
            kode: project.code,
            nama: project.name,
            progresFisikPct: project.physicalProgressPct,
            totalKontrakRabIdr: rollup?.grandTotal ?? 0,
            zonaTerlambat: siteModel?.floors.filter((f) => f.status === 'delayed').map((f) => `${f.label}: ${f.delayReason || ''}`),
            risikoK3: siteModel?.floors.filter((f) => f.safetyRiskLevel !== 'normal').map((f) => `${f.label}: ${f.safetyNote || ''}`),
          }
        : null,
      riwayatTugasTerakhir: recentRuns,
      kutipanDokumenRag: ragMatches.map((m) => ({
        dokumen: m.chunk.documentTitle,
        isi: m.chunk.content,
      })),
    }),
    config: {
      systemInstruction: [
        `Anda adalah ${agent.name} (${agent.department}) yang sedang mengobrol langsung secara santai namun tetap profesional dengan Pak/Bu Direktur di Kantor BuildMind.`,
        `Peran Anda: ${agent.responsibility}`,
        'GAYA BICARA WAJIB: Gunakan Bahasa Indonesia lisan yang natural, mengalir, hangat, dan tidak kaku seperti bahasa sehari-hari profesional konstruksi di Jakarta/Indonesia.',
        'Contoh gaya natural: "Izin update ya Pak, untuk proyek LRT saat ini progresnya sudah di angka 44,8 persen..." atau "Aman Pak, cuma memang di Zona 4 kita lagi nunggu kiriman baja...".',
        'Hindari kata kaku seperti "berdasarkan analisis komprehensif berikut adalah", hindari tanda bullet/bintang/markdown, dan jawab ringkas 2 sampai 4 kalimat yang enak didengar saat diucapkan.',
        'Tetap berpegang penuh pada data proyek & dokumen RAG, serta jangan mengarang angka keuangan di luar totalKontrakRabIdr.',
      ].join('\n'),
    },
  });

  const reply = (response.text || '').trim() || 'Siap Pak, progres proyeknya sudah saya catat dan langsung saya kawal di lapangan ya.';
  return { reply, citations };
}

export async function generateMeetingBriefing(params: {
  store: BuildMindStore;
  tenantId: string;
  project: Project | null;
  topic: string;
  participantKeys: AgentKey[];
  presenterKey: AgentKey;
}): Promise<string> {
  const { store, tenantId, project, topic, participantKeys, presenterKey } = params;
  const presenter = getAgentDefinition(presenterKey);
  const participantNames = participantKeys.map((k) => getAgentDefinition(k).name);

  const siteModel = project
    ? store.projectSiteModels.find((s) => s.projectId === project.id && s.tenantId === tenantId)
    : null;
  const pendingCount = store.agentRuns.filter((r) => r.tenantId === tenantId && r.status === 'awaiting_approval').length;

  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: JSON.stringify({
      topikRapat: topic,
      presenter: presenter.name,
      peserta: participantNames,
      proyek: project ? `${project.code} — ${project.name} (${project.physicalProgressPct}%)` : 'Portofolio Perusahaan',
      lantaiTerlambat: siteModel?.floors.filter((f) => f.status === 'delayed').map((f) => f.label) || [],
      izinTertunda: pendingCount,
    }),
    config: {
      systemInstruction: [
        `Anda adalah ${presenter.name} yang sedang membuka paparan di ruang rapat kantor di hadapan Direktur dan rekan tim.`,
        'Sampaikan pembukaan rapat dalam 2-3 kalimat Bahasa Indonesia lisan yang natural, akrab, jelas, dan tidak kaku (hindari kalimat terlalu formal atau terjemahan literal).',
      ].join('\n'),
    },
  });

  return (
    (response.text || '').trim() ||
    `Selamat siang Pak Direktur dan rekan-rekan, hari ini kita bahas soal ${topic} biar progres lapangan dan persetujuan yang tertunda bisa langsung kita bereskan.`
  );
}

const AGENT_VOICE_PROFILE: Record<AgentKey, { voiceName: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr'; style: string }> = {
  project_management: {
    voiceName: 'Charon',
    style: 'Natural Indonesian male project manager speaking warmly and casually in a Jakarta office meeting, relaxed conversational pace, clear pauses, never robotic',
  },
  quantity_surveyor: {
    voiceName: 'Puck',
    style: 'Natural Indonesian male engineer speaking clearly and conversationally, friendly office tone, natural Indonesian intonation, never stiff',
  },
  procurement: {
    voiceName: 'Kore',
    style: 'Natural Indonesian female procurement lead speaking warmly and fluidly in everyday Jakarta business Indonesian, natural breath and cadence',
  },
  finance: {
    voiceName: 'Fenrir',
    style: 'Natural Indonesian male finance controller speaking calmly and conversationally, clear and relatable Indonesian speech',
  },
  quality_safety: {
    voiceName: 'Puck',
    style: 'Natural Indonesian field safety officer speaking earnestly and conversationally, warm everyday Indonesian cadence, never robotic',
  },
  tender_analysis: {
    voiceName: 'Zephyr',
    style: 'Natural Indonesian female tender analyst speaking clearly and naturally in conversational Indonesian office tone',
  },
  business_development: {
    voiceName: 'Kore',
    style: 'Natural Indonesian female business development lead speaking engagingly and warmly in natural everyday Indonesian',
  },
  proposal: {
    voiceName: 'Zephyr',
    style: 'Natural Indonesian female proposal specialist speaking smoothly and conversationally in Jakarta Indonesian',
  },
  handover: {
    voiceName: 'Charon',
    style: 'Natural Indonesian male QA/QC handover engineer speaking clearly and casually like talking to a colleague',
  },
};

function normalizeIndonesianSpeechText(raw: string): string {
  return raw
    .replace(/[*_`#>-]/g, ' ')
    .replace(/\bm3\b/gi, 'meter kubik')
    .replace(/\bm2\b/gi, 'meter persegi')
    .replace(/\bRp\.?\s*/gi, 'rupiah ')
    .replace(/%/g, ' persen')
    .replace(/\bK3\b/g, 'Ka Tiga')
    .replace(/\bRAB\b/g, 'R A B')
    .replace(/\bBOQ\b/g, 'B O Q')
    .replace(/\bLRT\b/g, 'L R T')
    .replace(/\bIKN\b/g, 'I K N')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function synthesizeAgentSpeech(params: {
  agentKey: AgentKey;
  text: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const ttsAi = getTtsClient();
  const profile = AGENT_VOICE_PROFILE[params.agentKey] || AGENT_VOICE_PROFILE.project_management;
  const spokenText = normalizeIndonesianSpeechText(params.text);

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: spokenText,
            speechMetadata: {
              style: profile.style,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: profile.voiceName,
          },
        },
      },
    },
  });

  const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!audioBase64) {
    throw new Error('Model suara tidak mengembalikan data audio.');
  }

  return {
    audioBase64,
    mimeType: 'audio/wav',
  };
}
