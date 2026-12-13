import { useState, type FormEvent } from 'react';
import { Building2, Shield, Users } from 'lucide-react';
import type { WorkspacePayload } from '../lib/api.ts';
import type { SubscriptionTier, UserRole } from '../shared/types.ts';

interface GovernanceViewProps {
  workspace: WorkspacePayload;
  onUpdateConfig: (payload: {
    subscriptionTier: SubscriptionTier;
    requireHumanApproval: boolean;
    ragTopK: number;
    maxAutoApproveUsd: number;
  }) => Promise<void>;
  onCreateTenant: (payload: { name: string; subscriptionTier: SubscriptionTier }) => Promise<void>;
  onAddMember: (payload: { name: string; email: string; role: UserRole }) => Promise<void>;
}

const ROLE_LABELS: Record<UserRole, string> = {
  Executive: 'Direksi / Eksekutif',
  'Project Director': 'Direktur Proyek',
  'Quantity Surveyor': 'Quantity Surveyor (QS)',
  'Procurement Lead': 'Kepala Pengadaan',
  'Finance Controller': 'Pengendali Keuangan',
  'Safety Officer': 'Ahli K3 Konstruksi',
};

export function GovernanceView({
  workspace,
  onUpdateConfig,
  onCreateTenant,
  onAddMember,
}: GovernanceViewProps) {
  const tenant = workspace.activeTenant;
  const [tier, setTier] = useState<SubscriptionTier>(tenant.subscriptionTier);
  const [requireApproval, setRequireApproval] = useState(tenant.aiConfig.requireHumanApproval);
  const [ragTopK, setRagTopK] = useState(tenant.aiConfig.ragTopK);
  const [maxAutoApproveUsd, setMaxAutoApproveUsd] = useState(tenant.aiConfig.maxAutoApproveUsd);
  const [savingConfig, setSavingConfig] = useState(false);

  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyTier, setNewCompanyTier] = useState<SubscriptionTier>('Growth');
  const [creatingTenant, setCreatingTenant] = useState(false);

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole>('Quantity Surveyor');
  const [addingMember, setAddingMember] = useState(false);

  async function handleConfigSave(e: FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await onUpdateConfig({
        subscriptionTier: tier,
        requireHumanApproval: requireApproval,
        ragTopK,
        maxAutoApproveUsd,
      });
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleTenantCreate(e: FormEvent) {
    e.preventDefault();
    setCreatingTenant(true);
    try {
      await onCreateTenant({ name: newCompanyName, subscriptionTier: newCompanyTier });
      setNewCompanyName('');
    } finally {
      setCreatingTenant(false);
    }
  }

  async function handleMemberAdd(e: FormEvent) {
    e.preventDefault();
    setAddingMember(true);
    try {
      await onAddMember({ name: memberName, email: memberEmail, role: memberRole });
      setMemberName('');
      setMemberEmail('');
    } finally {
      setAddingMember(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Tata Kelola SaaS Multi-Tenant, RBAC &amp; Log Audit
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola paket langganan perusahaan, kebijakan persetujuan AI, kontrol akses berbasis peran (RBAC), dan jejak audit permanen.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Subscription & AI Config */}
        <form onSubmit={handleConfigSave} className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Kebijakan AI &amp; Langganan ({tenant.name})
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Paket Langganan</label>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as SubscriptionTier)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Starter">Starter (250 eksekusi AI/bln)</option>
                <option value="Growth">Growth (800 eksekusi AI/bln)</option>
                <option value="Enterprise">Enterprise (2.500 eksekusi AI/bln)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Potongan Vektor RAG Top-K</label>
              <input
                type="number"
                min={1}
                max={8}
                value={ragTopK}
                onChange={(e) => setRagTopK(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-between py-2 border-y border-slate-200">
            <div>
              <div className="text-sm font-medium text-slate-900">Wajibkan Gerbang Persetujuan Manusia</div>
              <div className="text-xs text-slate-500">Mewajibkan otorisasi pimpinan sebelum rekomendasi AI masuk ke RAB</div>
            </div>
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(e) => setRequireApproval(e.target.checked)}
              className="w-4 h-4 accent-[#1D4ED8]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Batas Maksimal Persetujuan Otomatis (Rp)</label>
            <input
              type="number"
              min={0}
              step={5000000}
              value={maxAutoApproveUsd}
              onChange={(e) => setMaxAutoApproveUsd(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg"
          >
            {savingConfig ? 'Menyimpan...' : 'Simpan Kebijakan Perusahaan'}
          </button>
        </form>

        {/* Provision New Tenant Company */}
        <form onSubmit={handleTenantCreate} className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#1D4ED8]" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Daftarkan Tenant Perusahaan Kontraktor Baru
            </h2>
          </div>
          <p className="text-xs text-slate-600">
            Setiap perusahaan mendapatkan proyek, jadwal RAB, indeks vektor RAG, dan kuota eksekusi AI yang terisolasi penuh.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nama Badan Hukum Perusahaan</label>
            <input
              type="text"
              required
              placeholder="cth. PT Pembangunan Infrastruktur Nusantara Tbk"
              value={newCompanyName}
              onChange={(e) => setNewCompanyName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Paket SaaS Awal</label>
            <select
              value={newCompanyTier}
              onChange={(e) => setNewCompanyTier(e.target.value as SubscriptionTier)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="Starter">Starter</option>
              <option value="Growth">Growth</option>
              <option value="Enterprise">Enterprise</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={creatingTenant}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg"
          >
            {creatingTenant ? 'Menyiapkan...' : 'Buat Tenant Perusahaan'}
          </button>
        </form>
      </div>

      {/* RBAC Team Directory */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            Daftar Personel &amp; Peran RBAC ({workspace.members.length})
          </h2>
        </div>

        <form onSubmit={handleMemberAdd} className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            required
            placeholder="Nama lengkap & gelar"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            required
            placeholder="nama@perusahaan.co.id"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <select
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as UserRole)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          >
            <option value="Executive">Direksi / Eksekutif</option>
            <option value="Project Director">Direktur Proyek</option>
            <option value="Quantity Surveyor">Quantity Surveyor (QS)</option>
            <option value="Procurement Lead">Kepala Pengadaan</option>
            <option value="Finance Controller">Pengendali Keuangan</option>
            <option value="Safety Officer">Ahli K3 Konstruksi</option>
          </select>
          <button
            type="submit"
            disabled={addingMember}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-lg"
          >
            {addingMember ? 'Menambahkan...' : 'Tetapkan Peran'}
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Personel</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Peran RBAC</th>
                <th className="py-2.5 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {workspace.members.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{m.name}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{m.email}</td>
                  <td className="py-2.5 px-4 text-slate-800">{ROLE_LABELS[m.role] || m.role}</td>
                  <td className="py-2.5 px-4 text-right text-xs font-medium text-emerald-700">Aktif</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Audit Log */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Log Audit Permanen Perusahaan
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 font-medium text-slate-500">
                <th className="py-2.5 px-4">Waktu</th>
                <th className="py-2.5 px-4">Aktor</th>
                <th className="py-2.5 px-4">Aksi</th>
                <th className="py-2.5 px-4">Rincian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {workspace.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {log.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700">{log.actorEmail} · {log.actorRole}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-900">{log.action}</td>
                  <td className="py-2.5 px-4 text-slate-600">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
