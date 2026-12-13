import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  AgentKey,
  AiEmployeeLiveStatus,
  Project,
  VirtualMeetingState,
} from '../../shared/types.ts';
import {
  AI_ROLE_VISUALS,
  createRobloxAvatar,
  setAvatarVisualState,
  tickAvatarRig,
  type StylizedAvatarRig,
} from './avatars.ts';
import {
  attachRoomEnvironment,
  createBlueprintTexture,
  createConfiguredRenderer,
  createOfficeTileTexture,
  createScreenDisplayTexture,
  disposeSceneResources,
} from './threeUtils.ts';

export type OfficeCameraPreset = 'overview' | 'command_center' | 'meeting_room' | 'director_desk';

export type OfficePickResult =
  | { type: 'ai_employee'; agentKey: AgentKey }
  | { type: 'meeting_room' }
  | { type: 'command_center' }
  | { type: 'director_desk' };

const PRESET_VIEWS: Record<OfficeCameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [0, 16, 22], target: [0, 1.2, -2.5] },
  command_center: { pos: [0, 6.2, -3.5], target: [0, 2.4, -12.5] },
  meeting_room: { pos: [-10.5, 6.5, 16.5], target: [-10.5, 1.2, 8.8] },
  director_desk: { pos: [11.5, 5.8, 15.8], target: [10.8, 1.3, 8.8] },
};

const MEETING_SEATS: Array<[number, number, number, number]> = [
  [-12.4, 0, 7.2, 0.3],
  [-10.5, 0, 7.0, 0],
  [-8.6, 0, 7.2, -0.3],
  [-12.4, 0, 10.6, Math.PI - 0.3],
  [-10.5, 0, 10.8, Math.PI],
  [-8.6, 0, 10.6, Math.PI + 0.3],
  [-13.2, 0, 8.9, Math.PI / 2],
  [-7.8, 0, 8.9, -Math.PI / 2],
];

const COMMAND_CENTER_SPOTS: Array<[number, number, number]> = [
  [-3.8, 0, -9.8],
  [-1.9, 0, -9.5],
  [0, 0, -9.4],
  [1.9, 0, -9.5],
  [3.8, 0, -9.8],
];

export class VirtualOfficeScene {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private disposeEnv: () => void;
  private avatars = new Map<AgentKey, StylizedAvatarRig>();
  private commandScreenMesh!: THREE.Mesh;
  private meetingScreenMesh!: THREE.Mesh;

  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private pointerNdc = new THREE.Vector2();
  private isSoftwareGl = false;

  private animFrameId = 0;
  private lastTickTime = performance.now();
  private lastDrawTime = 0;
  private disposed = false;

  private desiredCamPos: THREE.Vector3 | null = null;
  private desiredTarget: THREE.Vector3 | null = null;

  private onPick: (pick: OfficePickResult) => void;
  private onContextLost: (lost: boolean) => void;

  constructor(
    container: HTMLElement,
    options: {
      onPick: (pick: OfficePickResult) => void;
      onContextLost: (lost: boolean) => void;
    },
  ) {
    this.container = container;
    this.onPick = options.onPick;
    this.onContextLost = options.onContextLost;

    const { renderer, profile } = createConfiguredRenderer(container);
    this.renderer = renderer;
    this.isSoftwareGl = profile.isSoftwareGl;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);
    this.scene.fog = new THREE.FogExp2(0x0f172a, 0.011);
    this.disposeEnv = attachRoomEnvironment(this.renderer, this.scene);

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 140);
    this.camera.position.set(...PRESET_VIEWS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 38;
    this.controls.target.set(...PRESET_VIEWS.overview.target);

    this.controls.addEventListener('start', () => {
      this.desiredCamPos = null;
      this.desiredTarget = null;
    });

    this.setupLighting();
    this.buildOfficeArchitecture(profile.maxAnisotropy);
    this.buildWorkstations(profile.maxAnisotropy);
    this.buildMeetingRoom();
    this.buildDirectorSuite();
    this.buildCommandCenter();
    this.buildAvatars();

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.9);
    keyLight.position.set(14, 22, 16);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 65;
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 20;
      keyLight.shadow.camera.bottom = -20;
      keyLight.shadow.bias = -0.0004;
    }
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    fillLight.position.set(-16, 12, -10);
    this.scene.add(fillLight);
  }

  private buildOfficeArchitecture(maxAnisotropy: number): void {
    const floorTex = createOfficeTileTexture(maxAnisotropy);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.06,
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(34, 0.4, 28), floorMat);
    floor.position.set(0, -0.2, -1);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Subtle perimeter low walls so camera never clips awkwardly
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.1 });
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(34, 5.2, 0.35), wallMat);
    northWall.position.set(0, 2.6, -15);
    northWall.receiveShadow = true;
    this.scene.add(northWall);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 28), wallMat);
    westWall.position.set(-17, 1.8, -1);
    this.scene.add(westWall);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 28), wallMat);
    eastWall.position.set(17, 1.8, -1);
    this.scene.add(eastWall);

    // Decorative green indoor planter boxes for spatial warmth
    const potMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
    const planterPositions: Array<[number, number]> = [
      [-15.2, -7],
      [15.2, -7],
      [-15.2, 4],
      [15.2, 4],
    ];
    for (const [px, pz] of planterPositions) {
      const grp = new THREE.Group();
      grp.position.set(px, 0, pz);
      const pot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 1.1), potMat);
      pot.position.y = 0.35;
      pot.castShadow = true;
      const bush = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.9, 0.85), leafMat);
      bush.position.y = 1.1;
      bush.castShadow = true;
      grp.add(pot, bush);
      this.scene.add(grp);
    }
  }

  private buildWorkstations(maxAnisotropy: number): void {
    const deskTopMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.05 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.65 });
    const chairMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const monitorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.4 });
    const blueprintTex = createBlueprintTexture(maxAnisotropy);

    Object.values(AI_ROLE_VISUALS).forEach((cfg) => {
      const [dx, , dz] = cfg.deskPosition;
      const station = new THREE.Group();
      station.position.set(dx, 0, dz);
      station.rotation.y = cfg.deskRotationY;
      station.userData = { pickType: 'ai_employee', agentKey: cfg.agentKey };

      // Desk offset slightly in +Z relative to chair/avatar standing spot
      const deskGroup = new THREE.Group();
      deskGroup.position.set(0, 0, 0.95);

      const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 1.05), deskTopMat);
      top.position.y = 0.76;
      top.castShadow = true;
      top.receiveShadow = true;
      deskGroup.add(top);

      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.9), legMat);
      legL.position.set(-0.95, 0.38, 0);
      const legR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.9), legMat);
      legR.position.set(0.95, 0.38, 0);
      deskGroup.add(legL, legR);

      // Monitor
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.12), legMat);
      stand.position.set(0, 0.91, 0.18);
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.52, 0.05), monitorMat);
      bezel.position.set(0, 1.15, 0.18);
      bezel.castShadow = true;

      const screenTex = createScreenDisplayTexture(cfg.shortTitle, 'Sinkronisasi Real-Time', cfg.shirtCss);
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.84, 0.44),
        new THREE.MeshBasicMaterial({ map: screenTex }),
      );
      screen.position.set(0, 1.15, 0.15);
      screen.rotation.y = Math.PI;
      deskGroup.add(stand, bezel, screen);

      // Blueprint sheet on desk for technical roles
      if (cfg.agentKey === 'quantity_surveyor' || cfg.agentKey === 'project_management' || cfg.agentKey === 'quality_safety') {
        const bp = new THREE.Mesh(
          new THREE.PlaneGeometry(0.58, 0.42),
          new THREE.MeshStandardMaterial({ map: blueprintTex, roughness: 0.6 }),
        );
        bp.rotation.x = -Math.PI / 2;
        bp.position.set(-0.55, 0.805, -0.1);
        deskGroup.add(bp);
      }

      // Ergonomic chair behind avatar
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.54), chairMat);
      seat.position.set(0, 0.46, -0.25);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.08), chairMat);
      back.position.set(0, 0.82, -0.5);
      station.add(deskGroup, seat, back);

      this.scene.add(station);
    });
  }

  private buildMeetingRoom(): void {
    const grp = new THREE.Group();
    grp.position.set(-10.5, 0, 8.9);
    grp.userData = { pickType: 'meeting_room' };

    // Carpet pad
    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 0.04, 6.8),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.9 }),
    );
    carpet.position.y = 0.02;
    carpet.receiveShadow = true;
    grp.add(carpet);

    // Glass perimeter frame
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfdbfe,
      transparent: true,
      opacity: 0.22,
      roughness: 0.1,
      metalness: 0.1,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });

    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(8.8, 2.8, 0.08), glassMat);
    backGlass.position.set(0, 1.4, -3.4);
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 6.8), glassMat);
    sideGlass.position.set(-4.4, 1.4, 0);
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.12, 0.12), frameMat);
    topRail.position.set(0, 2.82, -3.4);
    grp.add(backGlass, sideGlass, topRail);

    // Conference table
    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.1, 2.3),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 }),
    );
    tableTop.position.y = 0.78;
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    const ped1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 1.1), frameMat);
    ped1.position.set(-1.5, 0.375, 0);
    const ped2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 1.1), frameMat);
    ped2.position.set(1.5, 0.375, 0);
    grp.add(tableTop, ped1, ped2);

    // Presentation wall screen
    const screenBg = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.8, 0.1), frameMat);
    screenBg.position.set(0, 1.9, -3.28);
    const tex = createScreenDisplayTexture('Ruang Rapat Virtual 3D', 'Klik untuk memimpin rapat AI', '#059669');
    this.meetingScreenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 1.55),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    this.meetingScreenMesh.position.set(0, 1.9, -3.21);
    grp.add(screenBg, this.meetingScreenMesh);

    this.scene.add(grp);
  }

  private buildDirectorSuite(): void {
    const grp = new THREE.Group();
    grp.position.set(10.8, 0, 8.8);
    grp.userData = { pickType: 'director_desk' };

    const carpet = new THREE.Mesh(
      new THREE.BoxGeometry(7.6, 0.05, 6.4),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 }),
    );
    carpet.position.y = 0.025;
    carpet.receiveShadow = true;
    grp.add(carpet);

    // Executive walnut desk
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.42, metalness: 0.08 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.8, 1.3), woodMat);
    desk.position.set(0, 0.4, -0.5);
    desk.castShadow = true;
    desk.receiveShadow = true;
    grp.add(desk);

    // Executive chair
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 });
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.7), leatherMat);
    chairSeat.position.set(0, 0.52, 0.75);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.95, 0.12), leatherMat);
    chairBack.position.set(0, 1.0, 1.08);
    grp.add(chairSeat, chairBack);

    // Director desk display
    const dirTex = createScreenDisplayTexture('Meja Direktur Utama', 'Kendali Persetujuan & Strategi', '#1d4ed8');
    const mon = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.56),
      new THREE.MeshBasicMaterial({ map: dirTex }),
    );
    mon.position.set(0, 1.15, -0.55);
    grp.add(mon);

    // Executive plaque stand
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.28, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.65 }),
    );
    plaque.position.set(-0.9, 0.94, -1.05);
    grp.add(plaque);

    this.scene.add(grp);
  }

  private buildCommandCenter(): void {
    const grp = new THREE.Group();
    grp.position.set(0, 0, -11.4);
    grp.userData = { pickType: 'command_center' };

    // Raised Command Deck platform
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(13.6, 0.22, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 }),
    );
    deck.position.y = 0.11;
    deck.receiveShadow = true;
    grp.add(deck);

    // Glowing perimeter trim
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(13.7, 0.06, 5.3),
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x2563eb,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      }),
    );
    trim.position.y = 0.05;
    grp.add(trim);

    // Curved command console desk
    const consoleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.92, 0.95),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 }),
    );
    consoleMesh.position.set(0, 0.68, 0.5);
    consoleMesh.castShadow = true;
    grp.add(consoleMesh);

    // Big central AI Command Center wall screen
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(8.6, 3.2, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.6 }),
    );
    frame.position.set(0, 2.75, -2.6);
    const cmdTex = createScreenDisplayTexture(
      'PUSAT KOMANDO AI BUILDMIND',
      'Monitoring Proyek & Gerbang Persetujuan Direktur',
      '#1d4ed8',
    );
    this.commandScreenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(8.2, 2.85),
      new THREE.MeshBasicMaterial({ map: cmdTex }),
    );
    this.commandScreenMesh.position.set(0, 2.75, -2.49);
    grp.add(frame, this.commandScreenMesh);

    this.scene.add(grp);
  }

  private buildAvatars(): void {
    Object.values(AI_ROLE_VISUALS).forEach((cfg) => {
      const rig = createRobloxAvatar(cfg);
      rig.root.position.set(...cfg.deskPosition);
      rig.root.rotation.y = cfg.deskRotationY;
      this.avatars.set(cfg.agentKey, rig);
      this.scene.add(rig.root);
    });
  }

  public syncState(
    employeeStates: AiEmployeeLiveStatus[],
    meetingState: VirtualMeetingState,
    activeProject: Project | null,
  ): void {
    let approvalSpotIndex = 0;

    employeeStates.forEach((st) => {
      const rig = this.avatars.get(st.agentKey);
      const cfg = AI_ROLE_VISUALS[st.agentKey];
      if (!rig || !cfg) return;

      let targetPos: [number, number, number] = [...cfg.deskPosition];
      let targetYaw = cfg.deskRotationY;

      if (st.zone === 'meeting_room') {
        if (st.animationState === 'presenting') {
          targetPos = [-10.5, 0, 6.2];
          targetYaw = 0;
        } else {
          const seatIdx = Math.max(0, meetingState.participantKeys.indexOf(st.agentKey));
          const seat = MEETING_SEATS[seatIdx % MEETING_SEATS.length];
          targetPos = [seat[0], seat[1], seat[2]];
          targetYaw = seat[3];
        }
      } else if (st.zone === 'command_center') {
        const spot = COMMAND_CENTER_SPOTS[approvalSpotIndex % COMMAND_CENTER_SPOTS.length];
        approvalSpotIndex += 1;
        targetPos = [spot[0], spot[1], spot[2]];
        targetYaw = 0;
      }

      setAvatarVisualState(rig, st.animationState, targetPos, targetYaw, cfg);
    });

    // Update Command Center display with real project & pending count
    const pendingCount = employeeStates.filter((s) => s.animationState === 'awaiting_approval').length;
    const activeWorkCount = employeeStates.filter(
      (s) =>
        s.animationState === 'working_computer' ||
        s.animationState === 'reading_docs' ||
        s.animationState === 'analyzing_drawings',
    ).length;

    const cmdMat = this.commandScreenMesh.material as THREE.MeshBasicMaterial;
    const oldCmdTex = cmdMat.map;
    cmdMat.map = createScreenDisplayTexture(
      activeProject ? `PROYEK ${activeProject.code} (${activeProject.physicalProgressPct}%)` : 'PUSAT KOMANDO AI',
      `Aktif: ${activeWorkCount} agen | Menunggu Persetujuan: ${pendingCount}`,
      pendingCount > 0 ? '#d97706' : '#1d4ed8',
    );
    cmdMat.needsUpdate = true;
    oldCmdTex?.dispose();

    // Update Meeting Room screen with active meeting topic
    const mtgMat = this.meetingScreenMesh.material as THREE.MeshBasicMaterial;
    const oldMtgTex = mtgMat.map;
    mtgMat.map = createScreenDisplayTexture(
      meetingState.active ? 'RAPAT KOORDINASI AKTIF' : 'RUANG RAPAT VIRTUAL 3D',
      meetingState.active ? meetingState.topic : 'Klik ruang rapat untuk memulai briefing AI',
      meetingState.active ? '#7c3aed' : '#059669',
    );
    mtgMat.needsUpdate = true;
    oldMtgTex?.dispose();
  }

  public focusPreset(preset: OfficeCameraPreset): void {
    const view = PRESET_VIEWS[preset];
    this.desiredCamPos = new THREE.Vector3(...view.pos);
    this.desiredTarget = new THREE.Vector3(...view.target);
  }

  public focusOnAgent(agentKey: AgentKey): void {
    const rig = this.avatars.get(agentKey);
    if (!rig) return;
    const pos = rig.root.position;
    this.desiredTarget = new THREE.Vector3(pos.x, 1.3, pos.z);
    this.desiredCamPos = new THREE.Vector3(pos.x + 2.6, 3.2, pos.z + 4.4);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const handlePointerDown = (e: PointerEvent) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 5) return;

      const rect = canvas.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.scene.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (obj.userData?.pickType) {
            const pickType = obj.userData.pickType as OfficePickResult['type'];
            if (pickType === 'ai_employee' && obj.userData.agentKey) {
              this.onPick({ type: 'ai_employee', agentKey: obj.userData.agentKey as AgentKey });
              return;
            }
            if (pickType === 'meeting_room') {
              this.onPick({ type: 'meeting_room' });
              return;
            }
            if (pickType === 'command_center') {
              this.onPick({ type: 'command_center' });
              return;
            }
            if (pickType === 'director_desk') {
              this.onPick({ type: 'director_desk' });
              return;
            }
          }
          obj = obj.parent;
        }
      }
    };

    const handleResize = () => {
      if (this.disposed) return;
      const w = Math.max(320, this.container.clientWidth);
      const h = Math.max(240, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      this.onContextLost(true);
    };
    const handleContextRestored = () => {
      this.onContextLost(false);
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);
    window.addEventListener('resize', handleResize);

    const observer = new ResizeObserver(handleResize);
    observer.observe(this.container);

    this.cleanupListeners = () => {
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      window.removeEventListener('resize', handleResize);
      observer.disconnect();
    };
  }

  private cleanupListeners: () => void = () => {};

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.animFrameId = requestAnimationFrame(tick);

      if (this.isSoftwareGl && now - this.lastDrawTime < 55) {
        return;
      }
      this.lastDrawTime = now;

      const dt = Math.min(0.05, (now - this.lastTickTime) / 1000);
      this.lastTickTime = now;
      const elapsed = now / 1000;

      if (this.desiredCamPos && this.desiredTarget) {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.desiredCamPos.x, 5.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.desiredCamPos.y, 5.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.desiredCamPos.z, 5.5, dt);

        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.desiredTarget.x, 5.5, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.desiredTarget.y, 5.5, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.desiredTarget.z, 5.5, dt);

        if (this.camera.position.distanceTo(this.desiredCamPos) < 0.08) {
          this.desiredCamPos = null;
          this.desiredTarget = null;
        }
      }

      this.avatars.forEach((rig) => tickAvatarRig(rig, dt, elapsed));

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };

    this.animFrameId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.cleanupListeners();
    this.controls.dispose();
    this.disposeEnv();
    disposeSceneResources(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
