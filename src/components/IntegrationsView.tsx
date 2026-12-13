import { useState, type FormEvent } from 'react';
import { Activity, Box, Webhook } from 'lucide-react';
import type { WorkspacePayload } from '../lib/api.ts';
import type { N8nWebhookRule } from '../shared/types.ts';

interface IntegrationsViewProps {
  workspace: WorkspacePayload;
  selectedProjectId: string;
  onDispatchPython: (payload: {
    projectId: string;
    serviceType: 'BIM_IFC_TAKEOFF' | 'BLUEPRINT_OCR' | 'SITE_PPE_VISION';
    sourceFilename: string;
  }) => Promise<void>;
  onCreateN8nRule: (payload: { eventName: N8nWebhookRule['eventName']; targetUrl: string }) => Promise<void>;
  onToggleN8nRule: (id: string) => Promise<void>;
}

export function IntegrationsView({
  workspace,
  selectedProjectId,
  onDispatchPython,
  onCreateN8nRule,
  onToggleN8nRule,
}: IntegrationsViewProps) {
  const [serviceType, setServiceType] = useState<'BIM_IFC_TAKEOFF' | 'BLUEPRINT_OCR' | 'SITE_PPE_VISION'>('BIM_IFC_TAKEOFF');
  const [sourceFilename, setSourceFilename] = useState('Dermaga_TanjungPerak_Rev2.ifc');
  const [projectId, setProjectId] = useState(selectedProjectId || workspace.projects[0]?.id || '');
  const [dispatching, setDispatching] = useState(false);

  const [eventName, setEventName] = useState<N8nWebhookRule['eventName']>('boq.approved');
  const [targetUrl, setTargetUrl] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  async function handlePythonSubmit(e: FormEvent) {
    e.preventDefault();
    if (!projectId) return;
    setDispatching(true);
    try {
      await onDispatchPython({ projectId, serviceType, sourceFilename });
    } finally {
      setDispatching(false);
    }
  }

  async function handleRuleSubmit(e: FormEvent) {
    e.preventDefault();
    setSavingRule(true);
    try {
      await onCreateN8nRule({ eventName, targetUrl });
      setTargetUrl('');
    } finally {
      setSavingRule(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Monitor Antrean Horizon, Layanan Python BIM/OCR &amp; Otomasi n8n
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pantau antrean worker Redis/Horizon, jalankan pemrosesan BIM/IFC, OCR, dan visi komputer K3, serta atur webhook otomatisasi n8n.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Python Microservice Bridge */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Box className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Jembatan Microservice Python (BIM / IFC / OCR / Visi K3)
            </h2>
          </div>

          <form onSubmit={handlePythonSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pipeline Microservice</label>
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value as typeof serviceType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="BIM_IFC_TAKEOFF">Ekstraksi Elemen BIM IFC4</option>
                  <option value="BLUEPRINT_OCR">Ekstraksi Gambar Kerja PaddleOCR</option>
                  <option value="SITE_PPE_VISION">Deteksi APD K3 Lapangan (Vision)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Proyek Target</label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {workspace.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.code}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={sourceFilename}
                onChange={(e) => setSourceFilename(e.target.value)}
                className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={dispatching}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
              >
                {dispatching ? 'Mengirim...' : 'Jalankan Layanan'}
              </button>
            </div>
          </form>

          <div className="pt-2 space-y-3">
            {workspace.pythonJobs.map((job) => (
              <div key={job.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono font-medium text-slate-800">{job.serviceType} · {job.sourceFilename}</span>
                  <span className="text-emerald-700 font-medium">Selesai</span>
                </div>
                <p className="text-xs text-slate-700">{job.extractedSummary}</p>
                <div className="font-mono text-[11px] text-slate-600 space-y-1">
                  {job.extractedRecords.map((rec, i) => (
                    <div key={i}>{JSON.stringify(rec)}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* n8n External Workflow Automation */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Webhook className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Webhook Otomasi Alur Kerja n8n
            </h2>
          </div>

          <form onSubmit={handleRuleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={eventName}
                onChange={(e) => setEventName(e.target.value as N8nWebhookRule['eventName'])}
                className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
              >
                <option value="tender.analyzed">tender.analyzed</option>
                <option value="boq.approved">boq.approved</option>
                <option value="ai_run.awaiting_approval">ai_run.awaiting_approval</option>
                <option value="hse.ncr_flagged">hse.ncr_flagged</option>
              </select>
              <input
                type="url"
                required
                placeholder="https://hooks.contoh.id/n8n/..."
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={savingRule}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg"
            >
              {savingRule ? 'Menyimpan...' : 'Tambah Pemicu Webhook'}
            </button>
          </form>

          <div className="divide-y divide-slate-200 pt-2">
            {workspace.n8nRules.map((rule) => (
              <div key={rule.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-medium text-slate-900">{rule.eventName}</div>
                  <div className="text-xs text-slate-500 truncate">{rule.targetUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleN8nRule(rule.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${
                    rule.enabled
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {rule.enabled ? 'Aktif' : 'Dijeda'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Horizon Queue Job History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            Log Eksekusi Antrean Redis / Horizon ({workspace.horizonJobs.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">ID Pekerjaan</th>
                <th className="py-2.5 px-4">Antrean</th>
                <th className="py-2.5 px-4">Kelas Job</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Durasi</th>
                <th className="py-2.5 px-4 text-right">Waktu Kirim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {workspace.horizonJobs.map((job) => (
                <tr key={job.id}>
                  <td className="py-2.5 px-4 font-mono text-slate-700">{job.id}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{job.queue}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-800">{job.jobClass}</td>
                  <td className={`py-2.5 px-4 font-medium ${job.status === 'completed' ? 'text-emerald-700' : 'text-red-700'}`}>
                    {job.status === 'completed' ? 'Selesai' : job.status === 'failed' ? 'Gagal' : job.status}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{job.durationMs} ms</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                    {job.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
