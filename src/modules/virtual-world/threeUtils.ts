import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface RendererProfile {
  isSoftwareGl: boolean;
  maxAnisotropy: number;
}

export function createConfiguredRenderer(container: HTMLElement): {
  renderer: THREE.WebGLRenderer;
  profile: RendererProfile;
  disposeEnvironment: (scene: THREE.Scene) => void;
} {
  const probeCanvas = document.createElement('canvas');
  const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
  let rendererName = '';
  if (probeGl) {
    const ext = probeGl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      rendererName = String(probeGl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    }
  }
  const isSoftwareGl = /SwiftShader|llvmpipe|Software|WARP/i.test(rendererName);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });

  const width = Math.max(320, container.clientWidth);
  const height = Math.max(240, container.clientHeight);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRt = pmrem.fromScene(new RoomEnvironment(), 0.04);

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  return {
    renderer,
    profile: { isSoftwareGl, maxAnisotropy },
    disposeEnvironment: (scene: THREE.Scene) => {
      scene.environment = null;
      envRt.dispose();
      pmrem.dispose();
    },
  };
}

export function attachRoomEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRt = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRt.texture;
  return () => {
    scene.environment = null;
    envRt.dispose();
    pmrem.dispose();
  };
}

export function createOfficeTileTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8edf3';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
  for (let x = 0; x < 512; x += 256) {
    for (let y = 0; y < 512; y += 256) {
      ctx.fillRect(x + 4, y + 4, 120, 120);
      ctx.fillRect(x + 132, y + 132, 120, 120);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createConstructionGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#475569';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Subtle aggregate speckles
  ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
  for (let i = 0; i < 400; i++) {
    const x = (i * 73) % 512;
    const y = (i * 139) % 512;
    ctx.fillRect(x, y, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBlueprintTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f3b7a';
  ctx.fillRect(0, 0, 256, 192);

  ctx.strokeStyle = 'rgba(191, 219, 254, 0.4)';
  ctx.lineWidth = 1;
  for (let x = 16; x < 256; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.lineTo(x, 184);
    ctx.stroke();
  }
  for (let y = 16; y < 192; y += 24) {
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(248, y);
    ctx.stroke();
  }

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(28, 32, 160, 118);
  ctx.strokeRect(52, 54, 112, 74);
  ctx.beginPath();
  ctx.moveTo(28, 92);
  ctx.lineTo(188, 92);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createScreenDisplayTexture(
  title: string,
  subtitle: string,
  accentHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#09111f';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 34);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(title.slice(0, 36), 18, 23);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '14px sans-serif';
  ctx.fillText(subtitle.slice(0, 54), 18, 66);

  // Clean data bars
  const bars = [140, 210, 175, 240, 195, 225];
  bars.forEach((h, idx) => {
    const x = 24 + idx * 78;
    ctx.fillStyle = idx === 3 ? '#f59e0b' : '#3b82f6';
    ctx.fillRect(x, 226 - h * 0.52, 46, h * 0.52);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function disposeSceneResources(scene: THREE.Scene): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => disposeMaterial(m));
    } else if (mat) {
      disposeMaterial(mat);
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
  if (std.map) {
    std.map.dispose();
  }
  mat.dispose();
}
