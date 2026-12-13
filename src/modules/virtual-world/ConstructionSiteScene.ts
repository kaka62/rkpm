import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ConstructionFloorRecord, ProjectSiteModel } from '../../shared/types.ts';
import {
  attachRoomEnvironment,
  createConfiguredRenderer,
  createConstructionGroundTexture,
  disposeSceneResources,
} from './threeUtils.ts';

export class ConstructionSiteScene {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private disposeEnv: () => void;

  private siteGroup = new THREE.Group();
  private craneJibPivot: THREE.Group | null = null;
  private craneOperating = false;
  private mixerDrum: THREE.Mesh | null = null;
  private mixerOperating = false;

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
  private maxAnisotropy = 1;

  private selectedFloorId: string | null = null;
  private isolatedMaxLevel: number | null = null;
  private currentModel: ProjectSiteModel | null = null;

  private onSelectFloor: (floor: ConstructionFloorRecord) => void;
  private onContextLost: (lost: boolean) => void;

  constructor(
    container: HTMLElement,
    options: {
      onSelectFloor: (floor: ConstructionFloorRecord) => void;
      onContextLost: (lost: boolean) => void;
    },
  ) {
    this.container = container;
    this.onSelectFloor = options.onSelectFloor;
    this.onContextLost = options.onContextLost;

    const { renderer, profile } = createConfiguredRenderer(container);
    this.renderer = renderer;
    this.isSoftwareGl = profile.isSoftwareGl;
    this.maxAnisotropy = profile.maxAnisotropy;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f172a);
    this.scene.fog = new THREE.FogExp2(0x0f172a, 0.0085);
    this.disposeEnv = attachRoomEnvironment(this.renderer, this.scene);

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.1, 180);
    this.camera.position.set(18, 14, 22);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 52;
    this.controls.target.set(0, 3.5, 0);

    this.controls.addEventListener('start', () => {
      this.desiredCamPos = null;
      this.desiredTarget = null;
    });

    this.setupLighting();
    this.buildStaticSiteGround();
    this.scene.add(this.siteGroup);

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.78);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.0);
    sun.position.set(22, 28, 18);
    if (!this.isSoftwareGl) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 85;
      sun.shadow.camera.left = -26;
      sun.shadow.camera.right = 26;
      sun.shadow.camera.top = 26;
      sun.shadow.camera.bottom = -26;
      sun.shadow.bias = -0.0005;
    }
    this.scene.add(sun);
  }

  private buildStaticSiteGround(): void {
    const groundTex = createConstructionGroundTexture(this.maxAnisotropy);
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(44, 0.5, 44),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.9, metalness: 0.04 }),
    );
    ground.position.y = -0.25;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Site safety perimeter fence posts
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.25 });
    for (let x = -18; x <= 18; x += 6) {
      const postN = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.18), fenceMat);
      postN.position.set(x, 0.55, -18);
      const postS = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.18), fenceMat);
      postS.position.set(x, 0.55, 18);
      this.scene.add(postN, postS);
    }
  }

  public updateSite(
    model: ProjectSiteModel,
    selectedFloorId: string | null,
    isolatedMaxLevel: number | null,
  ): void {
    this.currentModel = model;
    this.selectedFloorId = selectedFloorId;
    this.isolatedMaxLevel = isolatedMaxLevel;

    // Clear previous dynamic site meshes cleanly
    while (this.siteGroup.children.length > 0) {
      const child = this.siteGroup.children[0];
      this.siteGroup.remove(child);
      child.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
    this.craneJibPivot = null;
    this.mixerDrum = null;
    this.craneOperating = false;
    this.mixerOperating = false;

    this.renderBuildingFloors(model);
    this.renderEquipmentAndMaterials(model);
  }

  private renderBuildingFloors(model: ProjectSiteModel): void {
    const isViaduct = model.siteArchetype === 'viaduct_station';
    const isMarine = model.siteArchetype === 'marine_pier';
    const floorHeight = isViaduct ? 1.85 : isMarine ? 1.65 : 1.15;

    if (isMarine) {
      // Water plane for Tanjung Perak marine pier
      const water = new THREE.Mesh(
        new THREE.BoxGeometry(24, 0.15, 22),
        new THREE.MeshStandardMaterial({
          color: 0x0369a1,
          roughness: 0.2,
          metalness: 0.3,
          transparent: true,
          opacity: 0.78,
        }),
      );
      water.position.set(-2, 0.08, 0);
      this.siteGroup.add(water);
    }

    model.floors.forEach((floor, idx) => {
      if (this.isolatedMaxLevel !== null && floor.levelNumber > this.isolatedMaxLevel) {
        return;
      }

      const yBase = idx * floorHeight;
      const isSelected = floor.id === this.selectedFloorId;
      const floorGroup = new THREE.Group();
      floorGroup.position.set(-2, yBase, 0);
      floorGroup.userData = { pickType: 'site_floor', floorId: floor.id };

      // Color strictly reflects real status & progress
      let slabColor = 0x64748b;
      if (floor.status === 'completed') slabColor = 0x10b981;
      else if (floor.status === 'delayed') slabColor = 0xd97706;
      else if (floor.status === 'in_progress') slabColor = 0x3b82f6;

      const isPlanned = floor.status === 'planned';
      const deckW = isViaduct ? 14.5 : isMarine ? 13.5 : 9.4;
      const deckD = isViaduct ? 5.6 : isMarine ? 6.2 : 8.4;

      const slabMat = new THREE.MeshStandardMaterial({
        color: slabColor,
        roughness: isPlanned ? 0.8 : 0.48,
        metalness: 0.12,
        transparent: isPlanned,
        opacity: isPlanned ? 0.34 : 0.96,
        emissive: isSelected ? 0x38bdf8 : floor.status === 'delayed' ? 0xb45309 : 0x000000,
        emissiveIntensity: isSelected ? 0.38 : floor.status === 'delayed' ? 0.18 : 0,
      });

      const slabThickness = floor.structuralType === 'foundation' ? 0.45 : 0.24;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(deckW, slabThickness, deckD), slabMat);
      slab.position.y = slabThickness / 2;
      slab.castShadow = !isPlanned;
      slab.receiveShadow = true;
      floorGroup.add(slab);

      // Structural columns / piers
      const colMat = new THREE.MeshStandardMaterial({
        color: isPlanned ? 0x475569 : 0xcbd5e1,
        roughness: 0.65,
        transparent: isPlanned,
        opacity: isPlanned ? 0.28 : 1,
      });

      const colSpanX = deckW * 0.42;
      const colSpanZ = deckD * 0.38;
      const colPositions: Array<[number, number]> = [
        [-colSpanX, -colSpanZ],
        [0, -colSpanZ],
        [colSpanX, -colSpanZ],
        [-colSpanX, colSpanZ],
        [0, colSpanZ],
        [colSpanX, colSpanZ],
      ];

      colPositions.forEach(([cx, cz]) => {
        const colH = floorHeight - slabThickness;
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, colH, 0.42), colMat);
        col.position.set(cx, slabThickness + colH / 2, cz);
        col.castShadow = !isPlanned;
        floorGroup.add(col);
      });

      // Partial progress fill bar on the front edge of the floor
      if (floor.progressPct > 0 && floor.progressPct < 100) {
        const fillW = (deckW - 0.6) * (floor.progressPct / 100);
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(fillW, 0.14, 0.18),
          new THREE.MeshStandardMaterial({
            color: floor.status === 'delayed' ? 0xfbbf24 : 0x38bdf8,
            emissive: floor.status === 'delayed' ? 0xf59e0b : 0x0284c7,
            emissiveIntensity: 0.35,
          }),
        );
        bar.position.set(-(deckW - 0.6) / 2 + fillW / 2, slabThickness + 0.1, deckD / 2 + 0.08);
        floorGroup.add(bar);
      }

      // Safety risk beacon on right flank of floor when caution or critical
      if (floor.safetyRiskLevel !== 'normal') {
        const riskHex = floor.safetyRiskLevel === 'critical' ? 0xef4444 : 0xf59e0b;
        const beaconMat = new THREE.MeshStandardMaterial({
          color: riskHex,
          emissive: riskHex,
          emissiveIntensity: 0.75,
          roughness: 0.25,
        });
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), colMat);
        pole.position.set(deckW / 2 + 0.35, slabThickness + 0.45, 0);
        const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), beaconMat);
        beacon.position.set(deckW / 2 + 0.35, slabThickness + 1.05, 0);
        floorGroup.add(pole, beacon);
      }

      // Delayed area hazard bar
      if (floor.status === 'delayed') {
        const hazardBar = new THREE.Mesh(
          new THREE.BoxGeometry(deckW + 0.2, 0.1, 0.12),
          new THREE.MeshStandardMaterial({
            color: 0xf59e0b,
            emissive: 0xd97706,
            emissiveIntensity: 0.4,
          }),
        );
        hazardBar.position.set(0, slabThickness + 0.55, deckD / 2 + 0.1);
        floorGroup.add(hazardBar);
      }

      this.siteGroup.add(floorGroup);
    });
  }

  private renderEquipmentAndMaterials(model: ProjectSiteModel): void {
    const craneEq = model.equipment.find((e) => e.type === 'tower_crane');
    const mixerEq = model.equipment.find((e) => e.type === 'concrete_mixer');
    const yardEq = model.equipment.find((e) => e.type === 'material_yard');

    // Composite Tower Crane (East side)
    if (craneEq) {
      this.craneOperating = craneEq.status === 'operating';
      const craneGrp = new THREE.Group();
      craneGrp.position.set(10.5, 0, -4.5);

      const yellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.3 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 2.6), darkMat);
      base.position.y = 0.4;
      const mastHeight = Math.max(12, model.floors.length * 1.45 + 3.5);
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.95, mastHeight, 0.95), yellowMat);
      mast.position.y = 0.8 + mastHeight / 2;
      mast.castShadow = true;

      const jibPivot = new THREE.Group();
      jibPivot.position.set(0, 0.8 + mastHeight, 0);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), darkMat);
      cab.position.set(0, 0.5, 0);
      const mainJib = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.55, 0.7), yellowMat);
      mainJib.position.set(-4.8, 1.0, 0);
      mainJib.castShadow = true;
      const counterJib = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.45, 0.7), yellowMat);
      counterJib.position.set(2.8, 1.0, 0);
      const counterWeight = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.2), darkMat);
      counterWeight.position.set(4.1, 0.5, 0);

      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 4.2, 6), darkMat);
      cable.position.set(-9.2, -1.2, 0);
      const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), darkMat);
      hookBlock.position.set(-9.2, -3.3, 0);

      jibPivot.add(cab, mainJib, counterJib, counterWeight, cable, hookBlock);
      craneGrp.add(base, mast, jibPivot);
      this.craneJibPivot = jibPivot;
      this.siteGroup.add(craneGrp);
    }

    // Composite Concrete Mixer Truck (South-East access road)
    if (mixerEq) {
      this.mixerOperating = mixerEq.status === 'operating';
      const truck = new THREE.Group();
      truck.position.set(8.5, 0, 8.2);
      truck.rotation.y = -0.35;

      const chassisMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.4 });
      const cabMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
      const drumMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4, metalness: 0.2 });

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.4, 1.5), chassisMat);
      chassis.position.y = 0.55;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.35, 1.45), cabMat);
      cab.position.set(-1.35, 1.3, 0);
      cab.castShadow = true;

      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 2.4, 12), drumMat);
      drum.rotation.z = Math.PI / 2 - 0.22;
      drum.position.set(0.65, 1.45, 0);
      drum.castShadow = true;
      this.mixerDrum = drum;

      const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.25, 12);
      wheelGeo.rotateX(Math.PI / 2);
      [
        [-1.3, -0.75],
        [-1.3, 0.75],
        [0.9, -0.75],
        [0.9, 0.75],
        [1.7, -0.75],
        [1.7, 0.75],
      ].forEach(([wx, wz]) => {
        const w = new THREE.Mesh(wheelGeo, chassisMat);
        w.position.set(wx, 0.36, wz);
        truck.add(w);
      });

      truck.add(chassis, cab, drum);
      this.siteGroup.add(truck);
    }

    // Material Laydown Yard (South-West staging area)
    if (yardEq) {
      const avgMaterial =
        model.floors.reduce((s, f) => s + f.materialReadinessPct, 0) / Math.max(1, model.floors.length);
      const yard = new THREE.Group();
      yard.position.set(-10.5, 0, 9.5);

      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 0.1, 4.4),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }),
      );
      pad.position.y = 0.05;
      yard.add(pad);

      // Rebar stacks
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.75 });
      for (let i = 0; i < 3; i++) {
        const stack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.35, 0.5), steelMat);
        stack.position.set(-0.6, 0.28 + i * 0.36, -1.0);
        stack.castShadow = true;
        yard.add(stack);
      }

      // Precast concrete pallets
      const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 });
      const blockCount = Math.max(1, Math.round((avgMaterial / 100) * 4));
      for (let i = 0; i < blockCount; i++) {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 1.1), concreteMat);
        blk.position.set(-1.3 + i * 1.25, 0.38, 1.0);
        blk.castShadow = true;
        yard.add(blk);
      }

      this.siteGroup.add(yard);
    }
  }

  public focusOverview(): void {
    const height = this.currentModel ? Math.max(8, this.currentModel.floors.length * 1.2) : 10;
    this.desiredCamPos = new THREE.Vector3(18, Math.max(12, height * 1.15), 22);
    this.desiredTarget = new THREE.Vector3(0, height * 0.32, 0);
  }

  public focusFloor(floor: ConstructionFloorRecord): void {
    if (!this.currentModel) return;
    const idx = this.currentModel.floors.findIndex((f) => f.id === floor.id);
    if (idx === -1) return;
    const isViaduct = this.currentModel.siteArchetype === 'viaduct_station';
    const floorHeight = isViaduct ? 1.85 : 1.15;
    const y = idx * floorHeight + 0.6;
    this.desiredTarget = new THREE.Vector3(-2, y, 0);
    this.desiredCamPos = new THREE.Vector3(12, y + 4.5, 13);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const handlePointerDown = (e: PointerEvent) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (moved > 5 || !this.currentModel) return;

      const rect = canvas.getBoundingClientRect();
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.siteGroup.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (obj.userData?.pickType === 'site_floor' && obj.userData.floorId) {
            const floor = this.currentModel.floors.find((f) => f.id === obj!.userData.floorId);
            if (floor) {
              this.onSelectFloor(floor);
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

      if (this.craneJibPivot && this.craneOperating) {
        this.craneJibPivot.rotation.y = Math.sin(elapsed * 0.25) * 0.48;
      }
      if (this.mixerDrum && this.mixerOperating) {
        this.mixerDrum.rotation.x += dt * 1.4;
      }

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
