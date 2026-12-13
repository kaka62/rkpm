import * as THREE from 'three';
import type { AgentKey, AiAvatarAnimationState } from '../../shared/types.ts';

export interface RoleVisualConfig {
  agentKey: AgentKey;
  shortTitle: string;
  shirtHex: number;
  shirtCss: string;
  pantsHex: number;
  skinHex: number;
  hasHardHat: boolean;
  hardHatHex?: number;
  hasSafetyVest: boolean;
  hasGlasses?: boolean;
  deskPosition: [number, number, number];
  deskRotationY: number;
}

export const AI_ROLE_VISUALS: Record<AgentKey, RoleVisualConfig> = {
  project_management: {
    agentKey: 'project_management',
    shortTitle: 'Manajer Proyek AI',
    shirtHex: 0x1d4ed8,
    shirtCss: '#1d4ed8',
    pantsHex: 0x1e293b,
    skinHex: 0xf1c27d,
    hasHardHat: true,
    hardHatHex: 0xffffff,
    hasSafetyVest: true,
    deskPosition: [-9.5, 0, -4.5],
    deskRotationY: 0,
  },
  quantity_surveyor: {
    agentKey: 'quantity_surveyor',
    shortTitle: 'Quantity Surveyor AI',
    shirtHex: 0x0284c7,
    shirtCss: '#0284c7',
    pantsHex: 0x334155,
    skinHex: 0xe0ac69,
    hasHardHat: true,
    hardHatHex: 0x38bdf8,
    hasSafetyVest: false,
    hasGlasses: true,
    deskPosition: [-5.0, 0, -4.5],
    deskRotationY: 0,
  },
  procurement: {
    agentKey: 'procurement',
    shortTitle: 'Pengadaan AI',
    shirtHex: 0x0d9488,
    shirtCss: '#0d9488',
    pantsHex: 0x1e293b,
    skinHex: 0xf1c27d,
    hasHardHat: false,
    hasSafetyVest: false,
    deskPosition: [-0.5, 0, -4.5],
    deskRotationY: 0,
  },
  finance: {
    agentKey: 'finance',
    shortTitle: 'Keuangan AI',
    shirtHex: 0x0f766e,
    shirtCss: '#0f766e',
    pantsHex: 0x0f172a,
    skinHex: 0xe8b88a,
    hasHardHat: false,
    hasSafetyVest: false,
    hasGlasses: true,
    deskPosition: [4.0, 0, -4.5],
    deskRotationY: 0,
  },
  quality_safety: {
    agentKey: 'quality_safety',
    shortTitle: 'Safety & K3 AI',
    shirtHex: 0xd97706,
    shirtCss: '#d97706',
    pantsHex: 0x1e293b,
    skinHex: 0xd99b66,
    hasHardHat: true,
    hardHatHex: 0xfacc15,
    hasSafetyVest: true,
    deskPosition: [-9.5, 0, 1.5],
    deskRotationY: Math.PI,
  },
  tender_analysis: {
    agentKey: 'tender_analysis',
    shortTitle: 'Analisis Tender AI',
    shirtHex: 0x4338ca,
    shirtCss: '#4338ca',
    pantsHex: 0x1e293b,
    skinHex: 0xf1c27d,
    hasHardHat: false,
    hasSafetyVest: false,
    hasGlasses: true,
    deskPosition: [-5.0, 0, 1.5],
    deskRotationY: Math.PI,
  },
  business_development: {
    agentKey: 'business_development',
    shortTitle: 'Pengembangan Bisnis AI',
    shirtHex: 0x2563eb,
    shirtCss: '#2563eb',
    pantsHex: 0x0f172a,
    skinHex: 0xe0ac69,
    hasHardHat: false,
    hasSafetyVest: false,
    deskPosition: [-0.5, 0, 1.5],
    deskRotationY: Math.PI,
  },
  proposal: {
    agentKey: 'proposal',
    shortTitle: 'Penyusun Proposal AI',
    shirtHex: 0x6366f1,
    shirtCss: '#6366f1',
    pantsHex: 0x334155,
    skinHex: 0xf1c27d,
    hasHardHat: false,
    hasSafetyVest: false,
    deskPosition: [4.0, 0, 1.5],
    deskRotationY: Math.PI,
  },
  handover: {
    agentKey: 'handover',
    shortTitle: 'QC & Handover AI',
    shirtHex: 0x059669,
    shirtCss: '#059669',
    pantsHex: 0x1e293b,
    skinHex: 0xe0ac69,
    hasHardHat: true,
    hardHatHex: 0x10b981,
    hasSafetyVest: true,
    deskPosition: [8.5, 0, -1.5],
    deskRotationY: -Math.PI / 2,
  },
};

export const ANIMATION_STATE_LABELS_ID: Record<AiAvatarAnimationState, { label: string; color: string }> = {
  idle: { label: 'SIAGA (IDLE)', color: '#64748b' },
  working_computer: { label: 'BEKERJA DI PC', color: '#2563eb' },
  reading_docs: { label: 'MEMBACA DOKUMEN', color: '#4f46e5' },
  analyzing_drawings: { label: 'ANALISIS GAMBAR', color: '#0284c7' },
  walking: { label: 'BERJALAN', color: '#0d9488' },
  in_meeting: { label: 'DALAM RAPAT', color: '#059669' },
  presenting: { label: 'PRESENTASI', color: '#7c3aed' },
  awaiting_approval: { label: 'MENUNGGU IZIN', color: '#d97706' },
};

export interface StylizedAvatarRig {
  agentKey: AgentKey;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torsoGroup: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  handDocProp: THREE.Mesh;
  statusRing: THREE.Mesh;
  nameSprite: THREE.Sprite;
  currentState: AiAvatarAnimationState;
  targetPosition: THREE.Vector3;
  targetFacingY: number;
}

function drawBadgeTexture(shortTitle: string, state: AiAvatarAnimationState, accentCss: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 104;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 384, 104);

  // Card background
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  roundRect(ctx, 8, 8, 368, 84, 14);
  ctx.fill();

  ctx.strokeStyle = state === 'awaiting_approval' ? '#f59e0b' : accentCss;
  ctx.lineWidth = 3;
  roundRect(ctx, 8, 8, 368, 84, 14);
  ctx.stroke();

  // Title
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(shortTitle, 192, 41);

  // State pill bar
  const meta = ANIMATION_STATE_LABELS_ID[state];
  ctx.fillStyle = meta.color;
  roundRect(ctx, 64, 54, 256, 26, 8);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(meta.label, 192, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function createRobloxAvatar(config: RoleVisualConfig): StylizedAvatarRig {
  const root = new THREE.Group();
  root.userData = { pickType: 'ai_employee', agentKey: config.agentKey };

  // Ground selection/status ring at y = 0.02
  const ringGeo = new THREE.RingGeometry(0.46, 0.56, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: config.shirtHex,
    emissive: config.shirtHex,
    emissiveIntensity: 0.25,
    roughness: 0.4,
    metalness: 0.1,
  });
  const statusRing = new THREE.Mesh(ringGeo, ringMat);
  statusRing.position.y = 0.02;
  root.add(statusRing);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const pantsMat = new THREE.MeshStandardMaterial({ color: config.pantsHex, roughness: 0.78, metalness: 0.05 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: config.shirtHex, roughness: 0.65, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: config.skinHex, roughness: 0.58, metalness: 0.02 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.15 });

  // Articulated legs (hip pivot at y = 0.72)
  function makeLeg(xOffset: number): THREE.Group {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.72, 0);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.62, 0.26), pantsMat);
    legMesh.position.y = -0.34;
    legMesh.castShadow = true;
    legPivot.add(legMesh);

    const shoeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, 0.32), shoeMat);
    shoeMesh.position.set(0, -0.66, 0.03);
    shoeMesh.castShadow = true;
    legPivot.add(shoeMesh);
    return legPivot;
  }

  const leftLegPivot = makeLeg(-0.15);
  const rightLegPivot = makeLeg(0.15);
  bodyPivot.add(leftLegPivot, rightLegPivot);

  // Torso (boxy Roblox silhouette with collar & optional safety vest)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.08, 0);
  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.7, 0.34), shirtMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  if (config.hasSafetyVest) {
    const vestMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      roughness: 0.55,
      metalness: 0.08,
    });
    const vestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.58, 0.37), vestMat);
    vestMesh.position.y = -0.02;
    torsoGroup.add(vestMesh);

    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfef08a,
      emissiveIntensity: 0.18,
      roughness: 0.35,
    });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.38), stripeMat);
    stripe.position.y = -0.14;
    torsoGroup.add(stripe);
  } else {
    // Crisp tie / ID badge
    const tieMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.02), tieMat);
    badge.position.set(0.16, 0.12, 0.18);
    torsoGroup.add(badge);
  }
  bodyPivot.add(torsoGroup);

  // Articulated arms (shoulder pivot at y = 1.38)
  function makeArm(xOffset: number): THREE.Group {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOffset, 1.38, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.44, 0.22), shirtMat);
    sleeve.position.y = -0.22;
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), skinMat);
    hand.position.y = -0.5;
    hand.castShadow = true;
    armPivot.add(hand);
    return armPivot;
  }

  const leftArmPivot = makeArm(-0.41);
  const rightArmPivot = makeArm(0.41);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  // Tablet/document prop attached to right hand (shown when reading_docs / analyzing_drawings / presenting)
  const docMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
  const handDocProp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.36), docMat);
  handDocProp.position.set(0, -0.54, 0.18);
  handDocProp.visible = false;
  rightArmPivot.add(handDocProp);

  // Head pivot (y = 1.46)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.46, 0);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), skinMat);
  headMesh.position.y = 0.24;
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Eyes (facing +Z)
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.03), eyeMat);
  leftEye.position.set(-0.1, 0.26, 0.22);
  const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.03), eyeMat);
  rightEye.position.set(0.1, 0.26, 0.22);
  headPivot.add(leftEye, rightEye);

  if (config.hasGlasses) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.6 });
    const rimL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.02), frameMat);
    rimL.position.set(-0.1, 0.26, 0.235);
    const rimR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.02), frameMat);
    rimR.position.set(0.1, 0.26, 0.235);
    headPivot.add(rimL, rimR);
  }

  if (config.hasHardHat) {
    const hatMat = new THREE.MeshStandardMaterial({
      color: config.hardHatHex ?? 0xfacc15,
      roughness: 0.32,
      metalness: 0.18,
    });
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), hatMat);
    dome.position.y = 0.48;
    dome.castShadow = true;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.62), hatMat);
    brim.position.set(0, 0.41, 0.06);
    headPivot.add(dome, brim);
  } else {
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.14, 0.47), hairMat);
    hairTop.position.y = 0.47;
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.26, 0.12), hairMat);
    hairBack.position.set(0, 0.33, -0.2);
    headPivot.add(hairTop, hairBack);
  }

  bodyPivot.add(headPivot);

  // Floating nameplate sprite above avatar
  const badgeTex = drawBadgeTexture(config.shortTitle, 'idle', config.shirtCss);
  const spriteMat = new THREE.SpriteMaterial({ map: badgeTex, transparent: true, depthTest: false });
  const nameSprite = new THREE.Sprite(spriteMat);
  nameSprite.position.set(0, 2.45, 0);
  nameSprite.scale.set(2.3, 0.62, 1);
  root.add(nameSprite);

  return {
    agentKey: config.agentKey,
    root,
    bodyPivot,
    torsoGroup,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    handDocProp,
    statusRing,
    nameSprite,
    currentState: 'idle',
    targetPosition: new THREE.Vector3(...config.deskPosition),
    targetFacingY: config.deskRotationY,
  };
}

export function setAvatarVisualState(
  rig: StylizedAvatarRig,
  newState: AiAvatarAnimationState,
  targetPos: [number, number, number],
  targetFacingY: number,
  config: RoleVisualConfig,
): void {
  rig.targetPosition.set(targetPos[0], targetPos[1], targetPos[2]);
  rig.targetFacingY = targetFacingY;

  if (rig.currentState !== newState) {
    rig.currentState = newState;
    const oldTex = rig.nameSprite.material.map;
    rig.nameSprite.material.map = drawBadgeTexture(config.shortTitle, newState, config.shirtCss);
    rig.nameSprite.material.needsUpdate = true;
    oldTex?.dispose();

    const ringMat = rig.statusRing.material as THREE.MeshStandardMaterial;
    const stateColorHex =
      newState === 'awaiting_approval'
        ? 0xf59e0b
        : newState === 'idle'
          ? 0x64748b
          : config.shirtHex;
    ringMat.color.setHex(stateColorHex);
    ringMat.emissive.setHex(stateColorHex);
    ringMat.emissiveIntensity = newState === 'idle' ? 0.12 : 0.45;
  }
}

const _moveDelta = new THREE.Vector3();

export function tickAvatarRig(rig: StylizedAvatarRig, dt: number, elapsed: number): void {
  // Smoothly walk toward targetPosition when displaced
  _moveDelta.subVectors(rig.targetPosition, rig.root.position);
  _moveDelta.y = 0;
  const dist = _moveDelta.length();
  const isMoving = dist > 0.08;

  if (isMoving) {
    const step = Math.min(dist, dt * 3.4);
    _moveDelta.normalize().multiplyScalar(step);
    rig.root.position.add(_moveDelta);
    const moveYaw = Math.atan2(_moveDelta.x, _moveDelta.z);
    rig.root.rotation.y = dampAngle(rig.root.rotation.y, moveYaw, 10, dt);
  } else {
    rig.root.position.x = rig.targetPosition.x;
    rig.root.position.z = rig.targetPosition.z;
    rig.root.rotation.y = dampAngle(rig.root.rotation.y, rig.targetFacingY, 8, dt);
  }

  const state: AiAvatarAnimationState = isMoving ? 'walking' : rig.currentState;
  const dampSpeed = Math.min(1, dt * 10);

  // Target joint angles based strictly on real state
  let bodyY = 0;
  let torsoRotX = 0;
  let headRotX = 0;
  let headRotY = 0;
  let leftArmX = 0;
  let rightArmX = 0;
  let rightArmZ = -0.05;
  let leftLegX = 0;
  let rightLegX = 0;
  let showDoc = false;

  switch (state) {
    case 'walking': {
      const swing = Math.sin(elapsed * 9) * 0.58;
      leftLegX = swing;
      rightLegX = -swing;
      leftArmX = -swing * 0.7;
      rightArmX = swing * 0.7;
      bodyY = Math.abs(Math.sin(elapsed * 9)) * 0.05;
      break;
    }
    case 'working_computer': {
      // Seated/leaning typing rhythm
      bodyY = -0.18;
      leftLegX = -0.75;
      rightLegX = -0.75;
      torsoRotX = 0.08;
      leftArmX = -0.95 + Math.sin(elapsed * 14) * 0.14;
      rightArmX = -0.95 + Math.cos(elapsed * 14) * 0.14;
      headRotX = 0.12;
      break;
    }
    case 'reading_docs': {
      showDoc = true;
      rightArmX = -0.85;
      leftArmX = -0.4;
      headRotX = 0.24 + Math.sin(elapsed * 2.2) * 0.05;
      break;
    }
    case 'analyzing_drawings': {
      showDoc = true;
      torsoRotX = 0.18;
      rightArmX = -0.75 + Math.sin(elapsed * 2.8) * 0.18;
      leftArmX = -0.65;
      headRotX = 0.3;
      headRotY = Math.sin(elapsed * 1.8) * 0.22;
      break;
    }
    case 'in_meeting': {
      bodyY = -0.18;
      leftLegX = -0.75;
      rightLegX = -0.75;
      leftArmX = -0.55;
      rightArmX = -0.55;
      headRotY = Math.sin(elapsed * 0.9) * 0.14;
      break;
    }
    case 'presenting': {
      showDoc = true;
      rightArmX = -1.1 + Math.sin(elapsed * 3.5) * 0.25;
      rightArmZ = -0.25;
      leftArmX = -0.35;
      headRotY = Math.sin(elapsed * 1.4) * 0.22;
      break;
    }
    case 'awaiting_approval': {
      // Raised hand signaling human approval needed
      rightArmX = -2.35 + Math.sin(elapsed * 3.2) * 0.1;
      rightArmZ = -0.15;
      headRotY = Math.sin(elapsed * 1.5) * 0.12;
      break;
    }
    case 'idle':
    default: {
      // Calm resting pose — never fakes typing or working
      bodyY = Math.sin(elapsed * 1.6) * 0.015;
      headRotY = Math.sin(elapsed * 0.7 + rig.root.position.x) * 0.08;
      break;
    }
  }

  rig.handDocProp.visible = showDoc;
  rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, bodyY, dampSpeed);
  rig.torsoGroup.rotation.x = THREE.MathUtils.lerp(rig.torsoGroup.rotation.x, torsoRotX, dampSpeed);
  rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, headRotX, dampSpeed);
  rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, headRotY, dampSpeed);
  rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, leftArmX, dampSpeed);
  rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, rightArmX, dampSpeed);
  rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, rightArmZ, dampSpeed);
  rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, leftLegX, dampSpeed);
  rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, rightLegX, dampSpeed);
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}
