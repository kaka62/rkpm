import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HardHat,
  Layers,
  Mic,
  MicOff,
  Monitor,
  Send,
  ShieldAlert,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { api, getAuthToken, type WorkspacePayload } from '../lib/api.ts';
import {
  ANIMATION_STATE_LABELS_ID,
  AI_ROLE_VISUALS,
} from '../modules/virtual-world/avatars.ts';
import { ConstructionSiteScene } from '../modules/virtual-world/ConstructionSiteScene.ts';
import {
  VirtualOfficeScene,
  type OfficeCameraPreset,
} from '../modules/virtual-world/VirtualOfficeScene.ts';
import type {
  AgentChatMessage,
  AgentKey,
  AiAgentRun,
  AiEmployeeLiveStatus,
  ConstructionFloorRecord,
  ProjectSiteModel,
  RealtimeWsEvent,
  VirtualMeetingState,
} from '../shared/types.ts';

type WorldViewMode = 'office_3d' | 'site_3d' | 'command_center_3d' | 'fallback_2d';
type DrawerTab = 'employee' | 'meeting' | 'command_center' | 'floor' | null;

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VirtualWorldViewProps {
  workspace: WorkspacePayload;
  selectedProjectId: string;
  onSelectProject: (id: string) => void;
  onRunAgent: (payload: { agentKey: AgentKey; directive: string; projectId: string | null }) => Promise<void>;
  onDecideRun: (runId: string, decision: 'approved' | 'rejected', note: string) => Promise<void>;
  onChatEmployee: (payload: {
    agentKey: AgentKey;
    message: string;
    projectId: string | null;
  }) => Promise<{ userMessage: AgentChatMessage; agentMessage: AgentChatMessage } | null>;
  onControlMeeting: (payload: {
    action: 'start' | 'end';
    topic?: string;
    projectId?: string | null;
    participantKeys?: AgentKey[];
    presenterKey?: AgentKey;
  }) => Promise<void>;
  onUpdateFloor: (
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
  ) => Promise<void>;
  onRefreshWorkspace: () => Promise<void>;
}

const FORMAT_IDR = (val: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);

export function VirtualWorldView({
  workspace,
  selectedProjectId,
  onSelectProject,
  onRunAgent,
  onDecideRun,
  onChatEmployee,
  onControlMeeting,
  onUpdateFloor,
  onRefreshWorkspace,
}: VirtualWorldViewProps) {
  const [mode, setMode] = useState<WorldViewMode>('office_3d');
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(null);
  const [selectedAgentKey, setSelectedAgentKey] = useState<AgentKey>('project_management');
  const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);
  const [isolatedMaxLevel, setIsolatedMaxLevel] = useState<number | null>(null);

  const [hudVisible, setHudVisible] = useState(true);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [webglLost, setWebglLost] = useState(false);

  // Real-time WebSocket synced state (initialized from authoritative server payload)
  const [liveEmployeeStates, setLiveEmployeeStates] = useState<AiEmployeeLiveStatus[]>(
    workspace.employeeStates,
  );
  const [liveMeetingState, setLiveMeetingState] = useState<VirtualMeetingState>(
    workspace.meetingState,
  );
  const [liveSiteModels, setLiveSiteModels] = useState<ProjectSiteModel[]>(
    workspace.projectSiteModels,
  );
  const [liveChats, setLiveChats] = useState<AgentChatMessage[]>(workspace.agentChats);
  const [wsConnected, setWsConnected] = useState(false);

  // Chat & Voice state
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  // Quick Task Dispatch & Meeting Form State
  const [taskDirective, setTaskDirective] = useState('');
  const [taskSubmitting, setTaskSubmitting] = useState(false);
  const [meetingTopic, setMeetingTopic] = useState(
    'Evaluasi Progres Fisik, K3 & Kesiapan Material Proyek',
  );
  const [meetingParticipants, setMeetingParticipants] = useState<AgentKey[]>([
    'project_management',
    'quantity_surveyor',
    'procurement',
    'finance',
    'quality_safety',
  ]);
  const [meetingPresenter, setMeetingPresenter] = useState<AgentKey>('project_management');
  const [meetingBusy, setMeetingBusy] = useState(false);
  const [floorSaving, setFloorSaving] = useState(false);
  const [decisionNote, setDecisionNote] = useState('');

  // Scene refs
  const officeContainerRef = useRef<HTMLDivElement | null>(null);
  const siteContainerRef = useRef<HTMLDivElement | null>(null);
  const officeSceneRef = useRef<VirtualOfficeScene | null>(null);
  const siteSceneRef = useRef<ConstructionSiteScene | null>(null);
  const prevMeetingActiveRef = useRef<boolean>(workspace.meetingState.active);

  // Keep synced when workspace props refresh
  useEffect(() => {
    setLiveEmployeeStates(workspace.employeeStates);
    setLiveMeetingState(workspace.meetingState);
    setLiveSiteModels(workspace.projectSiteModels);
    setLiveChats(workspace.agentChats);
  }, [
    workspace.employeeStates,
    workspace.meetingState,
    workspace.projectSiteModels,
    workspace.agentChats,
  ]);

  useEffect(() => {
    const wasActive = prevMeetingActiveRef.current;
    prevMeetingActiveRef.current = liveMeetingState.active;
    if (!wasActive && liveMeetingState.active && liveMeetingState.briefingSummary) {
      void speakIndonesian(
        liveMeetingState.briefingSummary,
        liveMeetingState.presenterKey || 'project_management',
        'meeting_briefing',
        true,
      );
    }
  }, [liveMeetingState.active, liveMeetingState.briefingSummary, liveMeetingState.presenterKey]);

  const activeProject = useMemo(
    () => workspace.projects.find((p) => p.id === selectedProjectId) || workspace.projects[0] || null,
    [workspace.projects, selectedProjectId],
  );

  const activeSiteModel = useMemo(
    () => liveSiteModels.find((s) => s.projectId === activeProject?.id) || null,
    [liveSiteModels, activeProject],
  );

  useEffect(() => {
    setIsolatedMaxLevel(null);
    if (activeSiteModel?.floors.length) {
      setSelectedFloorId((prev) =>
        activeSiteModel.floors.some((f) => f.id === prev) ? prev : activeSiteModel.floors[0].id,
      );
    } else {
      setSelectedFloorId(null);
    }
  }, [activeSiteModel?.projectId]);

  // WebSocket real-time connection to /ws
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;

    let closedByUser = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let socket: WebSocket | null = null;

    const connect = () => {
      if (closedByUser) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}&tenantId=${encodeURIComponent(workspace.activeTenant.id)}`;
      socket = new WebSocket(url);

      socket.onopen = () => {
        setWsConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as RealtimeWsEvent;
          if (payload.tenantId !== workspace.activeTenant.id) return;

          if (payload.type === 'sync:snapshot') {
            setLiveEmployeeStates(payload.employeeStates);
            setLiveMeetingState(payload.meetingState);
          } else if (payload.type === 'ai_employee:state') {
            setLiveEmployeeStates(payload.employeeStates);
          } else if (payload.type === 'ai_run:updated') {
            setLiveEmployeeStates(payload.employeeStates);
            void onRefreshWorkspace();
          } else if (payload.type === 'virtual_office:meeting') {
            setLiveMeetingState(payload.meetingState);
            setLiveEmployeeStates(payload.employeeStates);
          } else if (payload.type === 'project:site_updated') {
            setLiveSiteModels((prev) => {
              const idx = prev.findIndex((s) => s.projectId === payload.projectId);
              if (idx === -1) return [...prev, payload.siteModel];
              const copy = [...prev];
              copy[idx] = payload.siteModel;
              return copy;
            });
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closedByUser) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [workspace.activeTenant.id, onRefreshWorkspace]);

  // Mount & dispose 3D Virtual Office scene (shared for office_3d and command_center_3d)
  const isOfficeCanvasActive = mode === 'office_3d' || mode === 'command_center_3d';
  useEffect(() => {
    if (!isOfficeCanvasActive || !officeContainerRef.current) return;
    setWebglLost(false);

    const scene = new VirtualOfficeScene(officeContainerRef.current, {
      onPick: (pick) => {
        if (pick.type === 'ai_employee') {
          setSelectedAgentKey(pick.agentKey);
          setDrawerTab('employee');
          scene.focusOnAgent(pick.agentKey);
        } else if (pick.type === 'meeting_room') {
          setDrawerTab('meeting');
          scene.focusPreset('meeting_room');
        } else if (pick.type === 'command_center') {
          setDrawerTab('command_center');
          scene.focusPreset('command_center');
        } else if (pick.type === 'director_desk') {
          scene.focusPreset('director_desk');
          setDrawerTab('command_center');
        }
      },
      onContextLost: (lost) => setWebglLost(lost),
    });

    officeSceneRef.current = scene;
    scene.syncState(liveEmployeeStates, liveMeetingState, activeProject);
    if (mode === 'command_center_3d') {
      scene.focusPreset('command_center');
      setDrawerTab('command_center');
    }

    return () => {
      officeSceneRef.current = null;
      scene.dispose();
    };
  }, [isOfficeCanvasActive]);

  // Sync office scene whenever live employee/meeting state or active project changes
  useEffect(() => {
    if (officeSceneRef.current) {
      officeSceneRef.current.syncState(liveEmployeeStates, liveMeetingState, activeProject);
    }
  }, [liveEmployeeStates, liveMeetingState, activeProject]);

  // Move camera cleanly when toggling between office_3d and command_center_3d
  useEffect(() => {
    if (!officeSceneRef.current) return;
    if (mode === 'command_center_3d') {
      officeSceneRef.current.focusPreset('command_center');
      setDrawerTab('command_center');
    } else if (mode === 'office_3d') {
      officeSceneRef.current.focusPreset('overview');
    }
  }, [mode]);

  // Mount & dispose 3D Construction Site scene
  useEffect(() => {
    if (mode !== 'site_3d' || !siteContainerRef.current) return;
    setWebglLost(false);

    const siteScene = new ConstructionSiteScene(siteContainerRef.current, {
      onSelectFloor: (floor) => {
        setSelectedFloorId(floor.id);
        setDrawerTab('floor');
        siteScene.focusFloor(floor);
      },
      onContextLost: (lost) => setWebglLost(lost),
    });

    siteSceneRef.current = siteScene;
    if (activeSiteModel) {
      siteScene.updateSite(activeSiteModel, selectedFloorId, isolatedMaxLevel);
      siteScene.focusOverview();
    }

    return () => {
      siteSceneRef.current = null;
      siteScene.dispose();
    };
  }, [mode]);

  // Update 3D construction site meshes whenever floors or slice changes
  useEffect(() => {
    if (siteSceneRef.current && activeSiteModel) {
      siteSceneRef.current.updateSite(activeSiteModel, selectedFloorId, isolatedMaxLevel);
    }
  }, [activeSiteModel, selectedFloorId, isolatedMaxLevel]);

  useEffect(() => {
    return () => {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function stopVoicePlayback() {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingAudioId(null);
    setLoadingAudioId(null);
  }

  async function speakIndonesian(
    text: string,
    agentKey: AgentKey = selectedAgentKey,
    clipId = 'preview',
    autoTriggered = false,
  ) {
    if (autoTriggered && !voiceEnabled) return;

    if (!autoTriggered && playingAudioId === clipId) {
      stopVoicePlayback();
      return;
    }

    stopVoicePlayback();

    const cacheKey = `${agentKey}:${text}`;
    let dataUrl = audioCacheRef.current.get(cacheKey);

    try {
      if (!dataUrl) {
        setLoadingAudioId(clipId);
        const res = await api.synthesizeVoice({ agentKey, text }, workspace.activeTenant.id);
        dataUrl = `data:${res.mimeType};base64,${res.audioBase64}`;
        audioCacheRef.current.set(cacheKey, dataUrl);
      }

      setLoadingAudioId(null);
      const audio = new Audio(dataUrl);
      activeAudioRef.current = audio;
      setPlayingAudioId(clipId);
      audio.onended = () => {
        if (activeAudioRef.current === audio) {
          activeAudioRef.current = null;
          setPlayingAudioId(null);
        }
      };
      audio.onerror = () => {
        if (activeAudioRef.current === audio) {
          activeAudioRef.current = null;
          setPlayingAudioId(null);
        }
      };
      await audio.play();
    } catch {
      setLoadingAudioId(null);
      // Fallback ke speechSynthesis browser jika TTS server tidak tersedia
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'id-ID';
      utterance.rate = 0.98;
      utterance.pitch = 1.02;
      const voices = window.speechSynthesis.getVoices();
      const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
      if (idVoice) utterance.voice = idVoice;
      setPlayingAudioId(clipId);
      utterance.onend = () => setPlayingAudioId(null);
      window.speechSynthesis.speak(utterance);
    }
  }

  function toggleVoiceRecognition() {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setChatInput('Browser ini belum mendukung mikrofon suara langsung; silakan ketik pesan Anda.');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'id-ID';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  }

  async function handleSendChat() {
    const trimmed = chatInput.trim();
    if (!trimmed || chatSending) return;
    setChatSending(true);
    setChatInput('');
    try {
      const res = await onChatEmployee({
        agentKey: selectedAgentKey,
        message: trimmed,
        projectId: activeProject?.id || null,
      });
      if (res) {
        setLiveChats((prev) => [...prev, res.userMessage, res.agentMessage]);
        void speakIndonesian(res.agentMessage.text, selectedAgentKey, res.agentMessage.id, true);
      }
    } finally {
      setChatSending(false);
    }
  }

  async function handleDispatchTask() {
    if (!taskDirective.trim() || taskSubmitting) return;
    setTaskSubmitting(true);
    try {
      await onRunAgent({
        agentKey: selectedAgentKey,
        directive: taskDirective.trim(),
        projectId: activeProject?.id || null,
      });
      setTaskDirective('');
    } finally {
      setTaskSubmitting(false);
    }
  }

  async function handleStartMeeting() {
    if (!meetingTopic.trim() || meetingBusy) return;
    setMeetingBusy(true);
    try {
      await onControlMeeting({
        action: 'start',
        topic: meetingTopic.trim(),
        projectId: activeProject?.id || null,
        participantKeys: meetingParticipants,
        presenterKey: meetingPresenter,
      });
    } finally {
      setMeetingBusy(false);
    }
  }

  async function handleEndMeeting() {
    setMeetingBusy(true);
    try {
      await onControlMeeting({ action: 'end' });
    } finally {
      setMeetingBusy(false);
    }
  }

  const selectedEmployeeDef = workspace.employees.find((e) => e.key === selectedAgentKey) || workspace.employees[0];
  const selectedEmployeeStatus = liveEmployeeStates.find((s) => s.agentKey === selectedAgentKey);
  const selectedEmployeeRuns = workspace.agentRuns.filter((r) => r.agentKey === selectedAgentKey);
  const selectedEmployeeChats = liveChats.filter((c) => c.agentKey === selectedAgentKey);
  const pendingApprovalRuns = workspace.agentRuns.filter((r) => r.status === 'awaiting_approval');
  const selectedFloor = activeSiteModel?.floors.find((f) => f.id === selectedFloorId) || null;

  const delayedFloors = activeSiteModel?.floors.filter((f) => f.status === 'delayed') || [];
  const safetyRiskFloors = activeSiteModel?.floors.filter((f) => f.safetyRiskLevel !== 'normal') || [];

  return (
    <div className="space-y-4">
      {/* Top World Mode & Project Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'office_3d', label: 'Kantor Virtual 3D', icon: Users },
              { id: 'site_3d', label: 'Lokasi Proyek 3D', icon: Building },
              { id: 'command_center_3d', label: 'Pusat Komando AI', icon: Monitor },
              { id: 'fallback_2d', label: 'Dasbor 2D (Fallback)', icon: Layers },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeProject?.id || ''}
            onChange={(e) => onSelectProject(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-800"
          >
            {workspace.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>

          <span
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
              wsConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {wsConnected ? 'Sync Real-Time Aktif' : 'Menghubungkan WS'}
          </span>

          {mode !== 'fallback_2d' && (
            <button
              type="button"
              onClick={() => setHudVisible((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              {hudVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{hudVisible ? 'Mode Sinema' : 'Tampilkan Kontrol'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 3D Viewport + Slide-over Inspector OR 2D Fallback */}
      {mode === 'fallback_2d' ? (
        <Fallback2DView
          workspace={workspace}
          activeProject={activeProject}
          activeSiteModel={activeSiteModel}
          liveEmployeeStates={liveEmployeeStates}
          liveMeetingState={liveMeetingState}
          pendingApprovalRuns={pendingApprovalRuns}
          onInspectEmployee={(key) => {
            setSelectedAgentKey(key);
            setDrawerTab('employee');
          }}
          onInspectFloor={(floor) => {
            setSelectedFloorId(floor.id);
            setDrawerTab('floor');
          }}
          onOpenMeeting={() => setDrawerTab('meeting')}
          onOpenCommandCenter={() => setDrawerTab('command_center')}
        />
      ) : (
        <div className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden h-[660px] flex">
          {/* Isolated WebGL Container (no backdrop-filter overlays!) */}
          <div className="relative flex-1 min-w-0 h-full">
            {isOfficeCanvasActive && <div ref={officeContainerRef} className="w-full h-full" />}
            {mode === 'site_3d' && <div ref={siteContainerRef} className="w-full h-full" />}

            {webglLost && (
              <div className="absolute inset-0 bg-slate-950 flex flex-col items-center justify-center p-6 text-center text-white">
                <AlertTriangle className="w-10 h-10 text-amber-400 mb-3" />
                <div className="text-base font-semibold">Konteks Grafis 3D WebGL Terhenti</div>
                <p className="text-xs text-slate-400 mt-1 max-w-md">
                  Gunakan Dasbor 2D Fallback untuk tetap memantau seluruh Pegawai AI dan proyek konstruksi tanpa 3D.
                </p>
                <button
                  type="button"
                  onClick={() => setMode('fallback_2d')}
                  className="mt-4 px-4 py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg"
                >
                  Buka Dasbor 2D Fallback
                </button>
              </div>
            )}

            {/* Top-Left Compact Legend / Project Strip (solid slate surface, zero backdrop-blur) */}
            {hudVisible && (
              <div className="absolute top-3 left-3 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 max-w-md">
                {isOfficeCanvasActive ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-white">Kantor Virtual BuildMind</span>
                    <span className="text-slate-400">|</span>
                    <span className="tabular-nums">
                      Aktif:{' '}
                      {
                        liveEmployeeStates.filter(
                          (s) =>
                            s.animationState === 'working_computer' ||
                            s.animationState === 'reading_docs' ||
                            s.animationState === 'analyzing_drawings',
                        ).length
                      }
                    </span>
                    <span className="text-amber-300 tabular-nums">
                      Tunggu Izin: {pendingApprovalRuns.length}
                    </span>
                    {liveMeetingState.active && (
                      <span className="text-emerald-300 font-medium">Rapat Berlangsung</span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-white">
                      {activeProject?.code} ({activeProject?.physicalProgressPct ?? 0}%)
                    </span>
                    <span className="text-amber-300 tabular-nums">
                      Terlambat: {delayedFloors.length} zona
                    </span>
                    <span className="text-rose-300 tabular-nums">
                      Risiko K3: {safetyRiskFloors.length} titik
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Bottom Control Dock (solid slate, leaves center canvas clear) */}
            {hudVisible && (
              <div className="absolute bottom-3 left-3 right-3 bg-slate-900 border border-slate-700 rounded-xl text-slate-200">
                <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isOfficeCanvasActive ? (
                      <>
                        {(
                          [
                            { id: 'overview', label: 'Ikhtisar Kantor' },
                            { id: 'command_center', label: 'Pusat Komando AI' },
                            { id: 'meeting_room', label: 'Ruang Rapat' },
                            { id: 'director_desk', label: 'Meja Direktur' },
                          ] as Array<{ id: OfficeCameraPreset; label: string }>
                        ).map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              officeSceneRef.current?.focusPreset(preset.id);
                              if (preset.id === 'meeting_room') setDrawerTab('meeting');
                              if (preset.id === 'command_center') setDrawerTab('command_center');
                            }}
                            className="px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setIsolatedMaxLevel(null);
                            siteSceneRef.current?.focusOverview();
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md"
                        >
                          Ikhtisar Bangunan
                        </button>
                        {activeSiteModel && (
                          <div className="flex items-center gap-2 ml-2 text-[11px]">
                            <span className="text-slate-400">Isolasi Lantai:</span>
                            <select
                              value={isolatedMaxLevel === null ? 'all' : String(isolatedMaxLevel)}
                              onChange={(e) =>
                                setIsolatedMaxLevel(e.target.value === 'all' ? null : Number(e.target.value))
                              }
                              className="px-2 py-1 bg-slate-800 border border-slate-700 rounded-md text-slate-100"
                            >
                              <option value="all">Semua Lantai / Zona</option>
                              {activeSiteModel.floors.map((f) => (
                                <option key={f.id} value={f.levelNumber}>
                                  S.d. {f.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDockExpanded((e) => !e)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-white px-2 py-1"
                  >
                    <span>{dockExpanded ? 'Ciutkan' : 'Perluas'}</span>
                    {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {dockExpanded && (
                  <div className="p-2.5 flex items-center gap-2 overflow-x-auto">
                    {isOfficeCanvasActive
                      ? workspace.employees.map((emp) => {
                          const st = liveEmployeeStates.find((s) => s.agentKey === emp.key);
                          const anim = st?.animationState || 'idle';
                          const meta = ANIMATION_STATE_LABELS_ID[anim];
                          const isSelected = drawerTab === 'employee' && selectedAgentKey === emp.key;
                          return (
                            <button
                              key={emp.key}
                              type="button"
                              onClick={() => {
                                setSelectedAgentKey(emp.key);
                                setDrawerTab('employee');
                                officeSceneRef.current?.focusOnAgent(emp.key);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-left shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-blue-950 border-blue-500 text-white'
                                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-750'
                              }`}
                            >
                              <div className="text-[11px] font-semibold truncate max-w-[145px]">
                                {AI_ROLE_VISUALS[emp.key]?.shortTitle || emp.name}
                              </div>
                              <div className="text-[10px] mt-0.5 font-medium" style={{ color: meta.color === '#64748b' ? '#94a3b8' : '#fbbf24' }}>
                                {meta.label}
                              </div>
                            </button>
                          );
                        })
                      : activeSiteModel?.floors.map((floor) => {
                          const isSelected = drawerTab === 'floor' && selectedFloorId === floor.id;
                          return (
                            <button
                              key={floor.id}
                              type="button"
                              onClick={() => {
                                setSelectedFloorId(floor.id);
                                setDrawerTab('floor');
                                siteSceneRef.current?.focusFloor(floor);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-left shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-blue-950 border-blue-500 text-white'
                                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-750'
                              }`}
                            >
                              <div className="text-[11px] font-semibold truncate max-w-[160px]">
                                {floor.label}
                              </div>
                              <div className="text-[10px] text-slate-300 mt-0.5 tabular-nums">
                                Progres {floor.progressPct}% •{' '}
                                <span
                                  className={
                                    floor.status === 'delayed'
                                      ? 'text-amber-400 font-semibold'
                                      : floor.status === 'completed'
                                        ? 'text-emerald-400'
                                        : 'text-sky-400'
                                  }
                                >
                                  {floor.status === 'delayed'
                                    ? 'TERLAMBAT'
                                    : floor.status === 'completed'
                                      ? 'SELESAI'
                                      : floor.status === 'in_progress'
                                        ? 'BERJALAN'
                                        : 'RENCANA'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Slide-over Right Inspector Panel (Rendered side-by-side cleanly, zero backdrop-blur) */}
          {drawerTab && (
            <aside className="w-full sm:w-[390px] bg-white border-l border-slate-200 h-full flex flex-col shrink-0 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="text-xs font-semibold text-slate-900">
                  {drawerTab === 'employee' && 'Profil, Tugas & Interaksi Pegawai AI'}
                  {drawerTab === 'meeting' && 'Ruang Rapat Virtual 3D'}
                  {drawerTab === 'command_center' && 'Pusat Komando AI Direktur'}
                  {drawerTab === 'floor' && 'Inspeksi Lantai & Zona Proyek'}
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerTab(null)}
                  className="p-1 text-slate-500 hover:text-slate-900 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {drawerTab === 'employee' && selectedEmployeeDef && (
                  <EmployeeInspectorContent
                    employee={selectedEmployeeDef}
                    liveStatus={selectedEmployeeStatus}
                    runs={selectedEmployeeRuns}
                    chats={selectedEmployeeChats}
                    activeProjectName={activeProject ? `${activeProject.code} — ${activeProject.name}` : 'Portofolio'}
                    chatInput={chatInput}
                    onChatInputChange={setChatInput}
                    chatSending={chatSending}
                    onSendChat={handleSendChat}
                    voiceEnabled={voiceEnabled}
                    onToggleVoice={() => {
                      setVoiceEnabled((v) => !v);
                      stopVoicePlayback();
                    }}
                    isListening={isListening}
                    onToggleListen={toggleVoiceRecognition}
                    playingAudioId={playingAudioId}
                    loadingAudioId={loadingAudioId}
                    onSpeak={(text, clipId) => speakIndonesian(text, selectedAgentKey, clipId, false)}
                    taskDirective={taskDirective}
                    onTaskDirectiveChange={setTaskDirective}
                    taskSubmitting={taskSubmitting}
                    onDispatchTask={handleDispatchTask}
                    onDecideRun={onDecideRun}
                  />
                )}

                {drawerTab === 'meeting' && (
                  <div className="space-y-4">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="text-xs font-semibold text-slate-900">
                        {liveMeetingState.active ? 'Rapat Sedang Berlangsung' : 'Undang Pegawai AI ke Ruang Rapat'}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Pegawai AI yang diundang akan berjalan menuju meja rapat 3D dan presenter memaparkan ringkasan nyata proyek.
                      </p>
                    </div>

                    {liveMeetingState.active ? (
                      <div className="space-y-3">
                        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-1.5">
                          <div className="text-xs font-semibold text-blue-900">
                            Topik: {liveMeetingState.topic}
                          </div>
                          <div className="text-[11px] text-blue-800">
                            Presenter:{' '}
                            {workspace.employees.find((e) => e.key === liveMeetingState.presenterKey)?.name ||
                              liveMeetingState.presenterKey}
                          </div>
                          <p className="text-xs text-slate-800 leading-relaxed pt-1">
                            {liveMeetingState.briefingSummary}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              liveMeetingState.briefingSummary &&
                              speakIndonesian(
                                liveMeetingState.briefingSummary,
                                liveMeetingState.presenterKey || 'project_management',
                                'meeting_briefing',
                                false,
                              )
                            }
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-700 hover:underline pt-1"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>
                              {loadingAudioId === 'meeting_briefing'
                                ? 'Menyiapkan suara natural...'
                                : playingAudioId === 'meeting_briefing'
                                  ? 'Hentikan Suara'
                                  : 'Putar Suara Presentasi'}
                            </span>
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={meetingBusy}
                          onClick={handleEndMeeting}
                          className="w-full py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                        >
                          {meetingBusy ? 'Menutup Rapat...' : 'Selesaikan Rapat & Kembalikan ke Meja'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Topik Rapat</label>
                          <input
                            type="text"
                            value={meetingTopic}
                            onChange={(e) => setMeetingTopic(e.target.value)}
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Presenter Utama</label>
                          <select
                            value={meetingPresenter}
                            onChange={(e) => setMeetingPresenter(e.target.value as AgentKey)}
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            {workspace.employees.map((e) => (
                              <option key={e.key} value={e.key}>
                                {e.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1.5">
                            Peserta Pegawai AI ({meetingParticipants.length})
                          </label>
                          <div className="space-y-1.5 max-h-44 overflow-y-auto border border-slate-200 rounded-lg p-2">
                            {workspace.employees.map((emp) => {
                              const checked = meetingParticipants.includes(emp.key);
                              return (
                                <label key={emp.key} className="flex items-center gap-2 text-xs text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      setMeetingParticipants((prev) =>
                                        prev.includes(emp.key)
                                          ? prev.filter((k) => k !== emp.key)
                                          : [...prev, emp.key],
                                      );
                                    }}
                                  />
                                  <span>{emp.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={meetingBusy || meetingParticipants.length === 0}
                          onClick={handleStartMeeting}
                          className="w-full py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                        >
                          {meetingBusy ? 'Memanggil Peserta...' : 'Mulai Rapat Koordinasi 3D'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {drawerTab === 'command_center' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-[11px] text-slate-500">Menunggu Persetujuan</div>
                        <div className="text-lg font-bold text-amber-600 tabular-nums">
                          {pendingApprovalRuns.length}
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="text-[11px] text-slate-500">Nilai RAB Proyek Aktif</div>
                        <div className="text-xs font-bold text-slate-900 tabular-nums mt-1">
                          {activeProject
                            ? FORMAT_IDR(workspace.projectRollups[activeProject.id]?.grandTotal || 0)
                            : '-'}
                        </div>
                      </div>
                    </div>

                    {/* Human Approval Gate */}
                    <div>
                      <div className="text-xs font-semibold text-slate-900 mb-2">
                        Gerbang Persetujuan Direktur (Human-in-the-Loop)
                      </div>
                      {pendingApprovalRuns.length === 0 ? (
                        <div className="p-3 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg">
                          Tidak ada rekomendasi AI yang menunggu persetujuan saat ini.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {pendingApprovalRuns.map((run) => (
                            <div key={run.id} className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-900">{run.agentName}</span>
                                <span className="px-2 py-0.5 text-[10px] font-medium bg-amber-100 text-amber-800 rounded">
                                  Menunggu Izin
                                </span>
                              </div>
                              <p className="text-xs text-slate-700">
                                {run.structuredOutput?.summary || run.directive}
                              </p>
                              <input
                                type="text"
                                value={decisionNote}
                                onChange={(e) => setDecisionNote(e.target.value)}
                                placeholder="Catatan keputusan Direktur (opsional)..."
                                className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onDecideRun(run.id, 'approved', decisionNote)}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Setujui</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDecideRun(run.id, 'rejected', decisionNote)}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium bg-rose-600 text-white rounded hover:bg-rose-700"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Tolak</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Site Risks & Delays Monitor */}
                    <div>
                      <div className="text-xs font-semibold text-slate-900 mb-2">
                        Peringatan Proyek & Risiko K3 ({activeProject?.code})
                      </div>
                      {delayedFloors.length === 0 && safetyRiskFloors.length === 0 ? (
                        <div className="p-3 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg">
                          Seluruh zona konstruksi terpantau aman dan sesuai jadwal.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {delayedFloors.map((f) => (
                            <div key={f.id} className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs">
                              <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Keterlambatan: {f.label}</span>
                              </div>
                              {f.delayReason && <div className="text-amber-800 mt-1">{f.delayReason}</div>}
                            </div>
                          ))}
                          {safetyRiskFloors.map((f) => (
                            <div key={`${f.id}_k3`} className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs">
                              <div className="font-semibold text-rose-900 flex items-center gap-1.5">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>
                                  Risiko K3 ({f.safetyRiskLevel.toUpperCase()}): {f.label}
                                </span>
                              </div>
                              {f.safetyNote && <div className="text-rose-800 mt-1">{f.safetyNote}</div>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {drawerTab === 'floor' && selectedFloor && activeProject && (
                  <FloorInspectorContent
                    floor={selectedFloor}
                    equipment={activeSiteModel?.equipment || []}
                    saving={floorSaving}
                    onUpdate={async (patch) => {
                      setFloorSaving(true);
                      try {
                        await onUpdateFloor(activeProject.id, { floorId: selectedFloor.id, ...patch });
                      } finally {
                        setFloorSaving(false);
                      }
                    }}
                  />
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Standalone Inspector Drawer when triggered inside 2D Fallback mode */}
      {mode === 'fallback_2d' && drawerTab && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
            <div className="text-sm font-semibold text-slate-900">
              {drawerTab === 'employee' && 'Profil, Tugas & Interaksi Pegawai AI'}
              {drawerTab === 'floor' && 'Inspeksi Lantai & Zona Proyek'}
              {drawerTab === 'meeting' && 'Ruang Rapat Virtual'}
              {drawerTab === 'command_center' && 'Pusat Komando AI'}
            </div>
            <button
              type="button"
              onClick={() => setDrawerTab(null)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Tutup Panel
            </button>
          </div>
          {drawerTab === 'employee' && selectedEmployeeDef && (
            <EmployeeInspectorContent
              employee={selectedEmployeeDef}
              liveStatus={selectedEmployeeStatus}
              runs={selectedEmployeeRuns}
              chats={selectedEmployeeChats}
              activeProjectName={activeProject ? `${activeProject.code} — ${activeProject.name}` : 'Portofolio'}
              chatInput={chatInput}
              onChatInputChange={setChatInput}
              chatSending={chatSending}
              onSendChat={handleSendChat}
              voiceEnabled={voiceEnabled}
              onToggleVoice={() => {
                setVoiceEnabled((v) => !v);
                stopVoicePlayback();
              }}
              isListening={isListening}
              onToggleListen={toggleVoiceRecognition}
              playingAudioId={playingAudioId}
              loadingAudioId={loadingAudioId}
              onSpeak={(text, clipId) => speakIndonesian(text, selectedAgentKey, clipId, false)}
              taskDirective={taskDirective}
              onTaskDirectiveChange={setTaskDirective}
              taskSubmitting={taskSubmitting}
              onDispatchTask={handleDispatchTask}
              onDecideRun={onDecideRun}
            />
          )}
          {drawerTab === 'floor' && selectedFloor && activeProject && (
            <FloorInspectorContent
              floor={selectedFloor}
              equipment={activeSiteModel?.equipment || []}
              saving={floorSaving}
              onUpdate={async (patch) => {
                setFloorSaving(true);
                try {
                  await onUpdateFloor(activeProject.id, { floorId: selectedFloor.id, ...patch });
                } finally {
                  setFloorSaving(false);
                }
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function EmployeeInspectorContent({
  employee,
  liveStatus,
  runs,
  chats,
  activeProjectName,
  chatInput,
  onChatInputChange,
  chatSending,
  onSendChat,
  voiceEnabled,
  onToggleVoice,
  isListening,
  onToggleListen,
  playingAudioId,
  loadingAudioId,
  onSpeak,
  taskDirective,
  onTaskDirectiveChange,
  taskSubmitting,
  onDispatchTask,
  onDecideRun,
}: {
  employee: WorkspacePayload['employees'][number];
  liveStatus?: AiEmployeeLiveStatus;
  runs: AiAgentRun[];
  chats: AgentChatMessage[];
  activeProjectName: string;
  chatInput: string;
  onChatInputChange: (val: string) => void;
  chatSending: boolean;
  onSendChat: () => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  isListening: boolean;
  onToggleListen: () => void;
  playingAudioId: string | null;
  loadingAudioId: string | null;
  onSpeak: (text: string, clipId: string) => void;
  taskDirective: string;
  onTaskDirectiveChange: (val: string) => void;
  taskSubmitting: boolean;
  onDispatchTask: () => void;
  onDecideRun: (runId: string, decision: 'approved' | 'rejected', note: string) => Promise<void>;
}) {
  const animState = liveStatus?.animationState || 'idle';
  const meta = ANIMATION_STATE_LABELS_ID[animState];

  return (
    <div className="space-y-4">
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-semibold text-slate-900">{employee.name}</div>
          <span
            className="px-2 py-0.5 text-[10px] font-semibold text-white rounded"
            style={{ backgroundColor: meta.color }}
          >
            {meta.label}
          </span>
        </div>
        <div className="text-[11px] font-medium text-slate-500">{employee.department}</div>
        <p className="text-xs text-slate-600">{employee.responsibility}</p>
        <div className="grid grid-cols-2 gap-2 pt-2 text-[11px]">
          <div className="bg-white border border-slate-200 rounded p-2">
            <span className="text-slate-500">Total Tugas:</span>{' '}
            <strong className="tabular-nums text-slate-900">{liveStatus?.completedTasksCount ?? runs.length}</strong>
          </div>
          <div className="bg-white border border-slate-200 rounded p-2">
            <span className="text-slate-500">Disetujui:</span>{' '}
            <strong className="tabular-nums text-emerald-700">{liveStatus?.approvedTasksCount ?? 0}</strong>
          </div>
        </div>
      </div>

      {/* Chat & Voice Interaction */}
      <div className="border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-800">Diskusi Suara & Teks ({activeProjectName.split(' — ')[0]})</span>
          <button
            type="button"
            onClick={onToggleVoice}
            className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900"
          >
            {voiceEnabled ? <Volume2 className="w-3.5 h-3.5 text-blue-600" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{voiceEnabled ? 'Suara Aktif' : 'Suara Mati'}</span>
          </button>
        </div>

        <div className="p-3 space-y-2 max-h-52 overflow-y-auto bg-white">
          {chats.length === 0 ? (
            <div className="text-xs text-slate-400 text-center py-4">
              Ajukan pertanyaan langsung kepada {employee.name} via teks atau mikrofon suara.
            </div>
          ) : (
            chats.map((msg) => (
              <div
                key={msg.id}
                className={`p-2.5 rounded-lg text-xs ${
                  msg.sender === 'director'
                    ? 'bg-blue-50 text-blue-950 ml-6 border border-blue-100'
                    : 'bg-slate-100 text-slate-800 mr-6'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-0.5">
                  <span>{msg.senderName}</span>
                  {msg.sender === 'agent' && (
                    <button
                      type="button"
                      onClick={() => onSpeak(msg.text, msg.id)}
                      className="text-blue-600 hover:underline inline-flex items-center gap-0.5"
                    >
                      <Volume2 className="w-3 h-3" />{' '}
                      {loadingAudioId === msg.id
                        ? 'Memuat suara...'
                        : playingAudioId === msg.id
                          ? 'Hentikan'
                          : 'Dengarkan'}
                    </button>
                  )}
                </div>
                <p className="leading-relaxed">{msg.text}</p>
              </div>
            ))
          )}
        </div>

        <div className="p-2 border-t border-slate-200 bg-slate-50 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleListen}
            title="Bicara dalam Bahasa Indonesia"
            className={`p-2 rounded-lg border ${
              isListening
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          <input
            type="text"
            value={chatInput}
            onChange={(e) => onChatInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSendChat();
            }}
            placeholder="Tanya progres, RAB, atau risiko..."
            className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          />
          <button
            type="button"
            disabled={chatSending || !chatInput.trim()}
            onClick={onSendChat}
            className="p-2 bg-[#1D4ED8] text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dispatch Formal Task */}
      <div className="p-3 border border-slate-200 rounded-lg space-y-2">
        <div className="text-xs font-semibold text-slate-900">Beri Tugas Resmi (AI Orchestrator)</div>
        <textarea
          rows={2}
          value={taskDirective}
          onChange={(e) => onTaskDirectiveChange(e.target.value)}
          placeholder={`Instruksi resmi untuk ${employee.name}...`}
          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
        />
        <button
          type="button"
          disabled={taskSubmitting || !taskDirective.trim()}
          onClick={onDispatchTask}
          className="w-full py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
        >
          {taskSubmitting ? 'Memproses di Server...' : 'Jalankan Tugas Agen AI'}
        </button>
      </div>

      {/* Task History */}
      <div>
        <div className="text-xs font-semibold text-slate-900 mb-2">Riwayat Tugas ({runs.length})</div>
        {runs.length === 0 ? (
          <div className="text-xs text-slate-400">Belum ada tugas terekam untuk pegawai AI ini.</div>
        ) : (
          <div className="space-y-2">
            {runs.slice(0, 4).map((run) => (
              <div key={run.id} className="p-2.5 border border-slate-200 rounded-lg text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-900 truncate max-w-[200px]">{run.directive}</span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                      run.status === 'awaiting_approval'
                        ? 'bg-amber-100 text-amber-800'
                        : run.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {run.status}
                  </span>
                </div>
                {run.structuredOutput?.summary && (
                  <p className="text-[11px] text-slate-600">{run.structuredOutput.summary}</p>
                )}
                {run.status === 'awaiting_approval' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onDecideRun(run.id, 'approved', 'Disetujui dari Kantor Virtual 3D')}
                      className="flex-1 py-1 text-[11px] font-medium bg-emerald-600 text-white rounded"
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecideRun(run.id, 'rejected', 'Ditolak dari Kantor Virtual 3D')}
                      className="flex-1 py-1 text-[11px] font-medium bg-rose-600 text-white rounded"
                    >
                      Tolak
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FloorInspectorContent({
  floor,
  equipment,
  saving,
  onUpdate,
}: {
  floor: ConstructionFloorRecord;
  equipment: ProjectSiteModel['equipment'];
  saving: boolean;
  onUpdate: (patch: {
    progressPct?: number;
    status?: ConstructionFloorRecord['status'];
    safetyRiskLevel?: ConstructionFloorRecord['safetyRiskLevel'];
  }) => Promise<void>;
}) {
  const [progress, setProgress] = useState(floor.progressPct);
  const [status, setStatus] = useState(floor.status);
  const [safetyRisk, setSafetyRisk] = useState(floor.safetyRiskLevel);

  useEffect(() => {
    setProgress(floor.progressPct);
    setStatus(floor.status);
    setSafetyRisk(floor.safetyRiskLevel);
  }, [floor]);

  return (
    <div className="space-y-4">
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
        <div className="text-sm font-semibold text-slate-900">{floor.label}</div>
        <div className="text-xs text-slate-600">Milestone: {floor.milestoneName}</div>
        <div className="grid grid-cols-2 gap-2 pt-2 text-[11px]">
          <div className="bg-white border border-slate-200 rounded p-2">
            <span className="text-slate-500">Kesiapan Material:</span>{' '}
            <strong className="tabular-nums text-slate-900">{floor.materialReadinessPct}%</strong>
          </div>
          <div className="bg-white border border-slate-200 rounded p-2">
            <span className="text-slate-500">Pekerja Aktif:</span>{' '}
            <strong className="tabular-nums text-slate-900">{floor.activeCrewCount} org</strong>
          </div>
        </div>
        {floor.delayReason && (
          <div className="mt-2 p-2 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900">
            <strong>Keterlambatan:</strong> {floor.delayReason}
          </div>
        )}
        {floor.materialAlert && (
          <div className="mt-2 p-2 bg-orange-50 border border-orange-200 rounded text-[11px] text-orange-900">
            <strong>Material:</strong> {floor.materialAlert}
          </div>
        )}
        {floor.safetyNote && (
          <div className="mt-2 p-2 bg-rose-50 border border-rose-200 rounded text-[11px] text-rose-900">
            <strong>K3 / Safety:</strong> {floor.safetyNote}
          </div>
        )}
      </div>

      <div className="p-3 border border-slate-200 rounded-lg space-y-3">
        <div className="text-xs font-semibold text-slate-900">Perbarui Progres & Status Lapangan</div>

        <div>
          <div className="flex justify-between text-xs text-slate-700 mb-1">
            <span>Progres Fisik Zona</span>
            <span className="font-semibold tabular-nums">{progress}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Status Pekerjaan</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ConstructionFloorRecord['status'])}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="planned">Direncanakan</option>
            <option value="in_progress">Sedang Berjalan</option>
            <option value="delayed">Terlambat (Perlu Mitigasi)</option>
            <option value="completed">Selesai 100%</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Indikator Risiko K3</label>
          <select
            value={safetyRisk}
            onChange={(e) => setSafetyRisk(e.target.value as ConstructionFloorRecord['safetyRiskLevel'])}
            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="normal">Normal / Aman</option>
            <option value="caution">Waspada (APD Ketat)</option>
            <option value="critical">Risiko Tinggi (Zona Kritis)</option>
          </select>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => onUpdate({ progressPct: progress, status, safetyRiskLevel: safetyRisk })}
          className="w-full py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? 'Menyimpan & Sinkronisasi...' : 'Simpan & Perbarui Visualisasi 3D'}
        </button>
      </div>

      <div>
        <div className="text-xs font-semibold text-slate-900 mb-2">Peralatan & Material Lapangan</div>
        <div className="space-y-1.5">
          {equipment.map((eq) => (
            <div key={eq.id} className="p-2 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
              <div>
                <div className="font-medium text-slate-800">{eq.name}</div>
                <div className="text-[11px] text-slate-500">{eq.zoneLabel}</div>
              </div>
              <span
                className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                  eq.status === 'operating'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {eq.status === 'operating' ? 'BEROPERASI' : 'SIAGA'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Fallback2DView({
  workspace,
  activeProject,
  activeSiteModel,
  liveEmployeeStates,
  liveMeetingState,
  pendingApprovalRuns,
  onInspectEmployee,
  onInspectFloor,
  onOpenMeeting,
  onOpenCommandCenter,
}: {
  workspace: WorkspacePayload;
  activeProject: WorkspacePayload['projects'][number] | null;
  activeSiteModel: ProjectSiteModel | null;
  liveEmployeeStates: AiEmployeeLiveStatus[];
  liveMeetingState: VirtualMeetingState;
  pendingApprovalRuns: AiAgentRun[];
  onInspectEmployee: (key: AgentKey) => void;
  onInspectFloor: (floor: ConstructionFloorRecord) => void;
  onOpenMeeting: () => void;
  onOpenCommandCenter: () => void;
}) {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Dasbor 2D Fallback — Kantor Virtual & Proyek Konstruksi
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Mode ringan tanpa WebGL 3D dengan sinkronisasi real-time penuh untuk seluruh Pegawai AI dan lantai proyek.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onOpenMeeting}
            className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            {liveMeetingState.active ? 'Rapat Sedang Aktif' : 'Mulai Rapat AI'}
          </button>
          <button
            type="button"
            onClick={onOpenCommandCenter}
            className="px-3 py-2 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg"
          >
            Gerbang Persetujuan ({pendingApprovalRuns.length})
          </button>
        </div>
      </div>

      {/* Pegawai AI 2D Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {workspace.employees.map((emp) => {
          const st = liveEmployeeStates.find((s) => s.agentKey === emp.key);
          const anim = st?.animationState || 'idle';
          const meta = ANIMATION_STATE_LABELS_ID[anim];
          return (
            <button
              key={emp.key}
              type="button"
              onClick={() => onInspectEmployee(emp.key)}
              className="text-left bg-white border border-slate-200 hover:border-blue-400 rounded-xl p-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HardHat className="w-4 h-4 text-blue-600" />
                  <span className="text-sm font-semibold text-slate-900">{emp.name}</span>
                </div>
                <span
                  className="px-2 py-0.5 text-[10px] font-semibold text-white rounded"
                  style={{ backgroundColor: meta.color }}
                >
                  {meta.label}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-1">{emp.department}</div>
              {st?.currentTaskTitle && (
                <div className="mt-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded p-2 truncate">
                  {st.currentTaskTitle}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Site Floors 2D Table */}
      {activeSiteModel && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="text-sm font-semibold text-slate-900">
              Progres Lantai & Zona Konstruksi — {activeProject?.name}
            </div>
            <span className="text-xs font-semibold text-blue-700 tabular-nums">
              Total Progres: {activeProject?.physicalProgressPct ?? 0}%
            </span>
          </div>
          <div className="divide-y divide-slate-200">
            {activeSiteModel.floors.map((floor) => (
              <div
                key={floor.id}
                onClick={() => onInspectFloor(floor)}
                className="px-5 py-3 hover:bg-slate-50 cursor-pointer flex flex-wrap items-center justify-between gap-4 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{floor.label}</div>
                  <div className="text-slate-500">{floor.milestoneName}</div>
                </div>
                <div className="flex items-center gap-4 tabular-nums">
                  <span className="font-medium text-slate-700">Material {floor.materialReadinessPct}%</span>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      floor.safetyRiskLevel === 'critical'
                        ? 'bg-rose-100 text-rose-800'
                        : floor.safetyRiskLevel === 'caution'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    K3: {floor.safetyRiskLevel.toUpperCase()}
                  </span>
                  <span className="w-14 text-right font-bold text-slate-900">{floor.progressPct}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
