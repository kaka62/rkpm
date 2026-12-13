import { useState, type FormEvent } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, Plus, X } from 'lucide-react';
import type { WorkspacePayload } from '../lib/api.ts';

interface OverviewViewProps {
  workspace: WorkspacePayload;
  selectedProjectId: string;
  onSelectProject: (projectId: string) => void;
  onNavigate: (tab: 'workforce' | 'boq' | 'vault' | 'governance') => void;
  onCreateProject: (payload: {
    code: string;
    name: string;
    clientName: string;
    location: string;
    overheadMarginPct: number;
    contingencyPct: number;
  }) => Promise<void>;
}

function formatIdr(val: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function OverviewView({
  workspace,
  selectedProjectId,
  onSelectProject,
  onNavigate,
  onCreateProject,
}: OverviewViewProps) {
  const [showNewProject, setShowNewProject] = useState(false);
  const [code, setCode] = useState('AKN-BDG-09');
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [location, setLocation] = useState('');
  const [overheadMarginPct, setOverheadMarginPct] = useState(12.5);
  const [contingencyPct, setContingencyPct] = useState(5.0);
  const [saving, setSaving] = useState(false);

  const totalContractPortfolio = workspace.projects.reduce(
    (sum, p) => sum + (workspace.projectRollups[p.id]?.grandTotal || 0),
    0,
  );
  const pendingApprovals = workspace.agentRuns.filter((r) => r.status === 'awaiting_approval');
  const activeProjects = workspace.projects.filter((p) => p.status === 'active').length;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onCreateProject({
        code,
        name,
        clientName,
        location,
        overheadMarginPct,
        contingencyPct,
      });
      setShowNewProject(false);
      setName('');
      setClientName('');
      setLocation('');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Portofolio Konstruksi Eksekutif
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {workspace.activeTenant.name} · Paket {workspace.activeTenant.subscriptionTier} · {workspace.projects.length} proyek aktif &amp; tender di Indonesia
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('workforce')}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            Buka Orkestrator AI
          </button>
          <button
            onClick={() => setShowNewProject((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Proyek</span>
          </button>
        </div>
      </div>

      {showNewProject && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">Buat Proyek Perusahaan Baru</h2>
            <button type="button" onClick={() => setShowNewProject(false)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kode Proyek</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Nama Proyek</label>
              <input
                type="text"
                required
                placeholder="cth. Pembangunan Gardu Induk 150 kV & Pondasi Sipil Bandung"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pemilik Proyek / Klien</label>
              <input
                type="text"
                required
                placeholder="cth. PT PLN (Persero) UIP Jawa Bagian Tengah"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lokasi Proyek</label>
              <input
                type="text"
                placeholder="cth. Gedebage, Bandung, Jawa Barat"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Overhead %</label>
                <input
                  type="number"
                  step="0.5"
                  value={overheadMarginPct}
                  onChange={(e) => setOverheadMarginPct(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kontingensi %</label>
                <input
                  type="number"
                  step="0.5"
                  value={contingencyPct}
                  onChange={(e) => setContingencyPct(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewProject(false)}
              className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg"
            >
              {saving ? 'Menyimpan...' : 'Simpan Proyek'}
            </button>
          </div>
        </form>
      )}

      {/* 4-Column Deterministic Portfolio KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Portofolio RAB Deterministik</div>
          <div className="mt-2 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatIdr(totalContractPortfolio)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {workspace.boqItems.length} item WBS terlacak
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Proyek Konstruksi Berjalan</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {activeProjects} / {workspace.projects.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {workspace.members.length} personel terdaftar
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Menunggu Persetujuan Manusia</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {pendingApprovals.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Output AI menunggu otorisasi pimpinan
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Pemakaian Kuota AI Bulanan</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {workspace.activeTenant.aiUsedThisMonth} / {workspace.activeTenant.monthlyAiQuota}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {workspace.documents.length} dokumen RAG terindeks
          </div>
        </div>
      </div>

      {/* Main Split: Project Register + Human Approval & Audit Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">Daftar Proyek Indonesia</h2>
            <button
              onClick={() => onNavigate('boq')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
            >
              <span>Buka Mesin RAB</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Kode &amp; Nama Proyek</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Progres</th>
                  <th className="py-2.5 px-4 text-right">Nilai Kontrak RAB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {workspace.projects.map((p) => {
                  const rollup = workspace.projectRollups[p.id];
                  const isSelected = p.id === selectedProjectId;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onSelectProject(p.id)}
                      className={`cursor-pointer transition-colors ${isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono">{p.code}</span> · {p.clientName} · {p.location}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={p.status === 'active' ? 'text-emerald-700' : 'text-amber-700'}>
                          {p.status === 'active' ? 'Pelaksanaan Aktif' : p.status === 'tendering' ? 'Proses Lelang' : p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {p.physicalProgressPct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatIdr(rollup?.grandTotal || 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">Antrean Persetujuan Manusia</h2>
              <button
                onClick={() => onNavigate('workforce')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline"
              >
                Tinjau Semua
              </button>
            </div>
            {pendingApprovals.length === 0 ? (
              <div className="mt-4 py-6 text-center text-sm text-slate-500">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto mb-1.5" />
                Seluruh hasil kerja Agen AI telah ditinjau.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-200">
                {pendingApprovals.slice(0, 3).map((run) => (
                  <div key={run.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-medium text-slate-800">{run.agentName}</span>
                      <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                        <Clock className="w-3 h-3" /> Menunggu Persetujuan
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700 line-clamp-2">
                      {run.structuredOutput?.summary || run.directive}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">Aktivitas Audit Terbaru</h2>
              <button
                onClick={() => onNavigate('governance')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline"
              >
                Lihat Log Lengkap
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-200">
              {workspace.auditLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono text-slate-700">{log.action}</span>
                    <span className="font-mono tabular-nums">{log.createdAt.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 line-clamp-1">{log.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
