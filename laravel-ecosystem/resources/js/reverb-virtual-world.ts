import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type * as THREE from 'three';

/**
 * Integrasi Laravel Reverb (protokol WebSocket Pusher/Reverb) + Loader Aset Blender (.glb/.gltf)
 * untuk lingkungan produksi Laravel 12.
 */
export interface ReverbChannelSubscription {
  channel: string;
  close: () => void;
}

export function subscribeToReverbChannel(params: {
  reverbHost: string;
  reverbPort: number;
  appKey: string;
  channelName: string;
  onEvent: (eventName: string, data: Record<string, unknown>) => void;
}): ReverbChannelSubscription {
  const protocol = params.reverbPort === 443 ? 'wss' : 'ws';
  const url = `${protocol}://${params.reverbHost}:${params.reverbPort}/app/${encodeURIComponent(params.appKey)}?protocol=7&client=js&version=8.4.0`;
  const ws = new WebSocket(url);

  ws.addEventListener('open', () => {
    ws.send(
      JSON.stringify({
        event: 'pusher:subscribe',
        data: { channel: params.channelName },
      }),
    );
  });

  ws.addEventListener('message', (msg) => {
    try {
      const parsed = JSON.parse(String(msg.data)) as { event?: string; data?: string | Record<string, unknown> };
      if (!parsed.event || parsed.event.startsWith('pusher:')) return;
      const payload =
        typeof parsed.data === 'string'
          ? (JSON.parse(parsed.data) as Record<string, unknown>)
          : parsed.data || {};
      params.onEvent(parsed.event, payload);
    } catch {
      // Abaikan frame yang tidak valid
    }
  });

  return {
    channel: params.channelName,
    close: () => ws.close(),
  };
}

export async function loadBlenderGlbAsset(
  url: string,
  fallbackFactory: () => THREE.Group,
): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(url);
    return gltf.scene;
  } catch {
    return fallbackFactory();
  }
}
