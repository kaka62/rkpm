import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Box,
  Building2,
  Calculator,
  Code2,
  FolderLock,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { AiWorkforceView } from './components/AiWorkforceView.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { BoqEngineView } from './components/BoqEngineView.tsx';
import { DocumentVaultView } from './components/DocumentVaultView.tsx';
import { GovernanceView } from './components/GovernanceView.tsx';
import { IntegrationsView } from './components/IntegrationsView.tsx';
import { LaravelBlueprintView } from './components/LaravelBlueprintView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { VirtualWorldView } from './components/VirtualWorldView.tsx';
import { api, setAuthToken, type AuthUser, type WorkspacePayload } from './lib/api.ts';

type NavTab =
  | 'overview'
  | 'virtual_world'
  | 'workforce'
  | 'boq'
  | 'vault'
  | 'integrations'
  | 'governance'
  | 'laravel';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Ringkasan Eksekutif', icon: LayoutDashboard },
  { id: 'virtual_world', label: 'Dunia Virtual 3D', icon: Box },
  { id: 'workforce', label: 'Tenaga Kerja AI', icon: Bot },
  { id: 'boq', label: 'Mesin RAB & Biaya', icon: Calculator },
  { id: 'vault', label: 'Brankas Dokumen (RAG)', icon: FolderLock },
  { id: 'integrations', label: 'Antrean & Integrasi', icon: Activity },
  { id: 'governance', label: 'SaaS & Tata Kelola', icon: ShieldCheck },
  { id: 'laravel', label: 'Cetak Biru Laravel 12', icon: Code2 },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [adminEmailHint, setAdminEmailHint] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [activeTenantId, setActiveTenantId] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  useEffect(() => {
    api
      .authStatus()
      .then((status) => {
        setClaimed(status.claimed);
        setAdminEmailHint(status.adminEmailHint);
        if (status.activeUser) setUser(status.activeUser);
      })
      .finally(() => setAuthReady(true));
  }, []);

  const refreshWorkspace = useCallback(async (tenantOverride?: string) => {
    try {
      const targetTenant = tenantOverride ?? (activeTenantId || undefined);
      const data = await api.getWorkspace(targetTenant);
      setWorkspace(data);
      setActiveTenantId(data.activeTenant.id);
      setSelectedProjectId((prev) =>
        data.projects.some((p) => p.id === prev) ? prev : data.projects[0]?.id || '',
      );
    } catch (err: unknown) {
      setBannerError(err instanceof Error ? err.message : 'Gagal memuat ruang kerja.');
    }
  }, [activeTenantId]);

  useEffect(() => {
    if (user) {
      refreshWorkspace();
    }
  }, [user, refreshWorkspace]);

  function notifySuccess(msg: string) {
    setBannerError(null);
    setBannerSuccess(msg);
    setTimeout(() => setBannerSuccess(null), 4000);
  }

  function handleError(err: unknown) {
    setBannerSuccess(null);
    setBannerError(err instanceof Error ? err.message : 'Operasi gagal.');
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setWorkspace(null);
    setClaimed(true);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Memuat ruang kerja BuildMind...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        claimed={claimed}
        adminEmailHint={adminEmailHint}
        onAuthenticated={(u) => {
          setClaimed(true);
          setUser(u);
        }}
      />
    );
  }

  if (!workspace) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Menyiapkan data perusahaan...
      </div>
    );
  }

  const currentTabTitle = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Ringkasan Eksekutif';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Workspace Sidebar */}
      <aside className="w-full lg:w-[264px] bg-[#0F172A] text-slate-200 flex flex-col shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5 text-white font-display text-lg font-semibold tracking-tight">
            <Building2 className="w-5 h-5 text-blue-400" />
            <span>BuildMind</span>
          </div>

          <div className="mt-4">
            <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
              Perusahaan Aktif (Tenant)
            </label>
            <select
              value={workspace.activeTenant.id}
              onChange={(e) => {
                setActiveTenantId(e.target.value);
                refreshWorkspace(e.target.value);
              }}
              className="w-full px-3 py-2 text-xs font-medium bg-slate-900 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-blue-500"
            >
              {workspace.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav className="p-3 flex-1 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1D4ED8] text-white font-medium'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block p-4 border-t border-slate-800 text-xs text-slate-400">
          <div className="font-medium text-slate-200 truncate">{user.name}</div>
          <div className="truncate">{user.email}</div>
          <div className="mt-1 text-slate-400">{user.role}</div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="text-xs sm:text-sm text-slate-500 truncate">
            <span className="font-medium text-slate-900">{workspace.activeTenant.name}</span>
            <span className="mx-2 text-slate-300">/</span>
            <span>{currentTabTitle}</span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-[1280px] w-full mx-auto space-y-6">
          {bannerError && (
            <div className="px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
              <span>{bannerError}</span>
              <button type="button" onClick={() => setBannerError(null)} className="text-xs font-medium underline">
                Tutup
              </button>
            </div>
          )}

          {bannerSuccess && (
            <div className="px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center justify-between">
              <span>{bannerSuccess}</span>
              <button type="button" onClick={() => setBannerSuccess(null)} className="text-xs font-medium underline">
                Tutup
              </button>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewView
              workspace={workspace}
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onNavigate={(tab) => setActiveTab(tab)}
              onCreateProject={async (payload) => {
                try {
                  const res = await api.createProject(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  setSelectedProjectId(res.project.id);
                  notifySuccess(`Proyek ${res.project.code} berhasil ditambahkan.`);
                } catch (err) {
                  handleError(err);
                }
              }}
            />
          )}

          {activeTab === 'virtual_world' && (
            <VirtualWorldView
              workspace={workspace}
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onRefreshWorkspace={() => refreshWorkspace()}
              onRunAgent={async (payload) => {
                try {
                  const res = await api.runAiAgent(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(`${res.run.agentName} selesai menjalankan tugas.`);
                } catch (err) {
                  handleError(err);
                }
              }}
              onDecideRun={async (runId, decision, note) => {
                try {
                  const res = await api.decideAiRun(runId, decision, note, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(
                    res.committedBoqCount > 0
                      ? `Disetujui dan menghitung ${res.committedBoqCount} item RAB secara deterministik.`
                      : `Keputusan Direktur: ${decision === 'approved' ? 'disetujui' : 'ditolak'}.`,
                  );
                } catch (err) {
                  handleError(err);
                }
              }}
              onChatEmployee={async (payload) => {
                try {
                  return await api.chatAiEmployee(payload, workspace.activeTenant.id);
                } catch (err) {
                  handleError(err);
                  return null;
                }
              }}
              onControlMeeting={async (payload) => {
                try {
                  await api.controlVirtualMeeting(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(
                    payload.action === 'start'
                      ? 'Rapat koordinasi Virtual 3D dimulai.'
                      : 'Rapat koordinasi Virtual 3D selesai.',
                  );
                } catch (err) {
                  handleError(err);
                }
              }}
              onUpdateFloor={async (projectId, payload) => {
                try {
                  await api.updateProjectFloor(projectId, payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess('Progres lantai dan indikator K3 diperbarui secara real-time.');
                } catch (err) {
                  handleError(err);
                }
              }}
            />
          )}

          {activeTab === 'workforce' && (
            <AiWorkforceView
              workspace={workspace}
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onRunAgent={async (payload) => {
                try {
                  const res = await api.runAiAgent(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(`${res.run.agentName} selesai dijalankan.`);
                } catch (err) {
                  handleError(err);
                }
              }}
              onDecideRun={async (runId, decision, note) => {
                try {
                  const res = await api.decideAiRun(runId, decision, note, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(
                    res.committedBoqCount > 0
                      ? `Disetujui dan menghitung ${res.committedBoqCount} item RAB secara deterministik.`
                      : `Status hasil agen diperbarui menjadi ${decision === 'approved' ? 'disetujui' : 'ditolak'}.`,
                  );
                } catch (err) {
                  handleError(err);
                }
              }}
            />
          )}

          {activeTab === 'boq' && (
            <BoqEngineView
              workspace={workspace}
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onAddBoqItem={async (payload) => {
                try {
                  await api.addBoqItem(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess('Item pekerjaan ditambahkan dan dihitung secara deterministik.');
                } catch (err) {
                  handleError(err);
                }
              }}
              onUpdateBoqItem={async (id, payload) => {
                try {
                  await api.updateBoqItem(id, payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess('Volume dan biaya RAB berhasil dihitung ulang.');
                } catch (err) {
                  handleError(err);
                }
              }}
              onDeleteBoqItem={async (id) => {
                try {
                  await api.deleteBoqItem(id, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess('Item RAB berhasil dihapus.');
                } catch (err) {
                  handleError(err);
                }
              }}
            />
          )}

          {activeTab === 'vault' && (
            <DocumentVaultView
              workspace={workspace}
              onAddDocument={async (payload) => {
                try {
                  const res = await api.addDocument(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(`Dokumen berhasil diindeks ke ${res.chunkCount} potongan vektor.`);
                } catch (err) {
                  handleError(err);
                }
              }}
              onSearchDocuments={async (q) => {
                const res = await api.searchDocuments(q, workspace.activeTenant.id);
                return res.matches;
              }}
            />
          )}

          {activeTab === 'integrations' && (
            <IntegrationsView
              workspace={workspace}
              selectedProjectId={selectedProjectId}
              onDispatchPython={async (payload) => {
                try {
                  await api.dispatchPythonJob(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(`Layanan Python ${payload.serviceType} selesai dijalankan.`);
                } catch (err) {
                  handleError(err);
                }
              }}
              onCreateN8nRule={async (payload) => {
                try {
                  await api.createN8nRule(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(`Webhook n8n untuk ${payload.eventName} berhasil disimpan.`);
                } catch (err) {
                  handleError(err);
                }
              }}
              onToggleN8nRule={async (id) => {
                try {
                  await api.toggleN8nRule(id, workspace.activeTenant.id);
                  await refreshWorkspace();
                } catch (err) {
                  handleError(err);
                }
              }}
            />
          )}

          {activeTab === 'governance' && (
            <GovernanceView
              workspace={workspace}
              onUpdateConfig={async (payload) => {
                try {
                  await api.updateTenantConfig(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess('Kebijakan langganan & tata kelola AI diperbarui.');
                } catch (err) {
                  handleError(err);
                }
              }}
              onCreateTenant={async (payload) => {
                try {
                  const res = await api.createTenant(payload, workspace.activeTenant.id);
                  setActiveTenantId(res.tenantId);
                  await refreshWorkspace(res.tenantId);
                  notifySuccess(`Tenant perusahaan baru ${payload.name} berhasil dibuat.`);
                } catch (err) {
                  handleError(err);
                }
              }}
              onAddMember={async (payload) => {
                try {
                  await api.addMember(payload, workspace.activeTenant.id);
                  await refreshWorkspace();
                  notifySuccess(`Peran ${payload.role} berhasil diberikan kepada ${payload.email}.`);
                } catch (err) {
                  handleError(err);
                }
              }}
            />
          )}

          {activeTab === 'laravel' && <LaravelBlueprintView />}
        </main>
      </div>
    </div>
  );
}
