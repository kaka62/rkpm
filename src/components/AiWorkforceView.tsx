import { useState, type FormEvent } from 'react';
import { Check, Cpu, FileSearch, Play, ShieldAlert, Wrench, X } from 'lucide-react';
import type { WorkspacePayload } from '../lib/api.ts';
import type { AgentKey, AiAgentRun } from '../shared/types.ts';

interface AiWorkforceViewProps {
  workspace: WorkspacePayload;
  selectedProjectId: string;
  onSelectProject: (id: string) => void;
  onRunAgent: (payload: { agentKey: AgentKey; directive: string; projectId: string | null }) => Promise<void>;
  onDecideRun: (runId: string, decision: 'approved' | 'rejected', note: string) => Promise<void>;
}

const SAMPLE_DIRECTIVES: Record<AgentKey, string> = {
  business_development: 'Evaluasi kelayakan tender Dermaga 9 Tanjung Perak Surabaya dengan mempertimbangkan risiko pemancangan laut dan margin overhead 14%.',
  tender_analysis: 'Ekstrak seluruh klausul denda keterlambatan, ketentuan retensi 5%, dan syarat uji tekan beton dari RKS/TOR proyek terpilih.',
  quantity_surveyor: 'Usulkan 2 item pekerjaan RAB pondasi pile cap beton baru untuk proyek terpilih beserta dimensinya agar dihitung otomatis oleh Mesin RAB Deterministik.',
  proposal: 'Susun metode pelaksanaan konstruksi untuk ereksi box girder pracetak dan jadwal pengecoran malam koridor LRT Jakarta.',
  procurement: 'Bandingkan penawaran harga besi ulir BJTD-40 dari Krakatau Steel (#VQ-8841) terhadap kebutuhan material RAB dan tandai risiko waktu kirim.',
  project_management: 'Analisis ketergantungan lintasan kritis (critical path) antara dewatering galian pile cap dan pengecoran kolom pier.',
  finance: 'Audit nilai kontrak RAB deterministik saat ini dan rekomendasikan jadwal penagihan termijn bulanan beserta pemotongan retensi.',
  quality_safety: 'Buat daftar periksa titik tahan ITP untuk pengecoran beton mutu K-350 dan pengujian coupler tulangan utama sesuai SNI 2847.',
  handover: 'Susun daftar kelengkapan dokumen serah terima PHO/FHO, as-built drawing, dan buku manual O&M sebelum serah terima pertama.',
};

export function AiWorkforceView({
  workspace,
  selectedProjectId,
  onSelectProject,
  onRunAgent,
  onDecideRun,
}: AiWorkforceViewProps) {
  const [selectedAgent, setSelectedAgent] = useState<AgentKey>('tender_analysis');
  const [directive, setDirective] = useState(SAMPLE_DIRECTIVES.tender_analysis);
  const [running, setRunning] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const activeEmployee = workspace.employees.find((e) => e.key === selectedAgent) || workspace.employees[0];

  function handlePickAgent(key: AgentKey) {
    setSelectedAgent(key);
    setDirective(SAMPLE_DIRECTIVES[key]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setRunning(true);
    try {
      await onRunAgent({
        agentKey: selectedAgent,
        directive,
        projectId: selectedProjectId || null,
      });
    } finally {
      setRunning(false);
    }
  }

  async function handleDecision(run: AiAgentRun, decision: 'approved' | 'rejected') {
    setDecidingId(run.id);
    try {
      await onDecideRun(run.id, decision, reviewNotes[run.id] || '');
    } finally {
      setDecidingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Orkestrator AI Pusat &amp; 9 Karyawan AI
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Tugaskan pekerjaan ke 9 layanan agen AI independen dengan pencarian RAG terisolasi perusahaan, pemanggilan alat (tool calling), dan gerbang persetujuan manusia.
        </p>
      </div>

      {/* 9 AI Employees Selector Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {workspace.employees.map((emp, idx) => {
          const active = emp.key === selectedAgent;
          return (
            <button
              key={emp.key}
              type="button"
              onClick={() => handlePickAgent(emp.key)}
              className={`text-left p-4 rounded-xl border transition-colors ${
                active
                  ? 'bg-blue-50/70 border-[#1D4ED8]'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono">0{idx + 1}. {emp.department}</span>
                <span>{emp.approvalRequired ? 'Wajib Persetujuan' : 'Catat Otomatis'}</span>
              </div>
              <div className="mt-1 font-display text-sm font-semibold text-slate-900">
                {emp.name}
              </div>
              <p className="mt-1 text-xs text-slate-600 line-clamp-2">{emp.responsibility}</p>
            </button>
          );
        })}
      </div>

      {/* Orchestrator Dispatch Panel */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[#1D4ED8]" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Instruksikan {activeEmployee.name}
              </h2>
              <div className="text-xs text-slate-500">
                Perangkat Alat: <span className="font-mono">{activeEmployee.tools.join(', ')}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">Proyek Target:</label>
            <select
              value={selectedProjectId}
              onChange={(e) => onSelectProject(e.target.value)}
              className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg max-w-xs"
            >
              {workspace.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Instruksi Teknik / Operasional
          </label>
          <textarea
            rows={3}
            required
            value={directive}
            onChange={(e) => setDirective(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Seluruh total biaya dibaca langsung dari mesin RAB deterministik; pencarian RAG hanya mengakses dokumen perusahaan ini.
          </div>
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            <Play className="w-4 h-4" />
            <span>{running ? 'Memproses Orkestrasi...' : 'Jalankan Agen'}</span>
          </button>
        </div>
      </form>

      {/* Orchestrator Execution History & Human Approval Gate */}
      <div className="space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Riwayat Eksekusi Agen &amp; Gerbang Persetujuan
        </h2>
        {workspace.agentRuns.map((run) => (
          <div key={run.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono">{run.id}</span>
                  <span>·</span>
                  <span>{run.createdAt.slice(0, 19).replace('T', ' ')}</span>
                  <span>·</span>
                  <span
                    className={
                      run.status === 'approved'
                        ? 'text-emerald-700 font-medium'
                        : run.status === 'rejected'
                          ? 'text-red-700 font-medium'
                          : 'text-amber-700 font-medium'
                    }
                  >
                    {run.status === 'awaiting_approval'
                      ? 'Menunggu Persetujuan Manusia'
                      : run.status === 'approved'
                        ? 'Disetujui'
                        : run.status === 'rejected'
                          ? 'Ditolak'
                          : run.status}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-slate-900">
                  {run.agentName}
                </h3>
                <p className="mt-1 text-sm text-slate-600">{run.directive}</p>
              </div>

              {run.reviewedBy && (
                <div className="text-right text-xs text-slate-500">
                  <div>Ditinjau oleh {run.reviewedBy}</div>
                  {run.reviewNote && <div className="mt-0.5 text-slate-700">{run.reviewNote}</div>}
                </div>
              )}
            </div>

            {run.structuredOutput && (
              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500">Ringkasan Hasil Terstruktur</div>
                    <p className="mt-1 text-sm text-slate-900 leading-relaxed">
                      {run.structuredOutput.summary}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {run.structuredOutput.confidenceNote}
                    </p>
                  </div>

                  {run.structuredOutput.keyFindings.length > 0 && (
                    <div>
                      <div className="text-xs font-medium text-slate-500">Temuan Utama</div>
                      <ul className="mt-1.5 space-y-1 text-sm text-slate-700 list-disc list-inside">
                        {run.structuredOutput.keyFindings.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {run.structuredOutput.boqDraftItems && run.structuredOutput.boqDraftItems.length > 0 && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="text-xs font-semibold text-slate-800">
                        Usulan Item Pekerjaan RAB ({run.structuredOutput.boqDraftItems.length} item — dihitung deterministik saat disetujui)
                      </div>
                      <div className="mt-2 space-y-1.5 text-xs font-mono text-slate-700">
                        {run.structuredOutput.boqDraftItems.map((b, i) => (
                          <div key={i}>
                            {b.wbsCode} · {b.description} ({b.length}×{b.width}×{b.height}×{b.multiplier} {b.unit})
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 space-y-3">
                  <div>
                    <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Pemanggilan Alat (Tool Calls)</span>
                    </div>
                    <div className="mt-1.5 space-y-1.5">
                      {run.toolCalls.map((tc, i) => (
                        <div key={i} className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                          <div className="font-mono font-medium text-slate-800">{tc.toolName}</div>
                          <div className="text-slate-600 mt-0.5">{tc.outputSummary}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <FileSearch className="w-3.5 h-3.5" />
                      <span>Sitasi Dokumen RAG ({run.ragCitations.length})</span>
                    </div>
                    {run.ragCitations.length === 0 ? (
                      <div className="mt-1 text-xs text-slate-500">Tidak ada potongan dokumen yang cocok.</div>
                    ) : (
                      <div className="mt-1.5 space-y-1.5">
                        {run.ragCitations.map((cit, i) => (
                          <div key={i} className="text-xs border border-slate-200 rounded-lg px-3 py-2">
                            <div className="font-medium text-slate-800">
                              {cit.documentTitle} · <span className="font-mono">skor {cit.score}</span>
                            </div>
                            <div className="text-slate-600 mt-0.5 line-clamp-2">{cit.excerpt}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {run.status === 'awaiting_approval' && (
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-amber-800">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Persetujuan manusia diperlukan sebelum perubahan masuk ke RAB atau alur kerja hilir.</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Catatan persetujuan (opsional)..."
                    value={reviewNotes[run.id] || ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [run.id]: e.target.value }))}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-56"
                  />
                  <button
                    type="button"
                    disabled={decidingId === run.id}
                    onClick={() => handleDecision(run, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Tolak</span>
                  </button>
                  <button
                    type="button"
                    disabled={decidingId === run.id}
                    onClick={() => handleDecision(run, 'approved')}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Setujui Hasil</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
