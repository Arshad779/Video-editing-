import type { AssetManifestItem, MediaKind } from '../types/editor';

export interface LoadedAssetRuntime {
  id: string;
  name: string;
  mimeType: string;
  kind: MediaKind;
  size: number;
  url: string;
  blob: Blob;
  bitmap?: ImageBitmap;
  audioBuffer?: AudioBuffer;
  peaks?: number[]; // normalized 0..1 waveform peaks (max 400 samples)
  duration?: number;
  width?: number;
  height?: number;
}

class MediaRegistry {
  private assets = new Map<string, LoadedAssetRuntime>();
  private clipVideos = new Map<string, HTMLVideoElement>();
  private audioCtx: AudioContext | null = null;

  getAudioContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.audioCtx = new Ctx();
    }
    return this.audioCtx;
  }

  getAsset(assetId: string): LoadedAssetRuntime | undefined {
    return this.assets.get(assetId);
  }

  getAllAssets(): LoadedAssetRuntime[] {
    return Array.from(this.assets.values());
  }

  getManifest(): AssetManifestItem[] {
    return this.getAllAssets().map((a) => ({
      id: a.id,
      name: a.name,
      mimeType: a.mimeType,
      kind: a.kind,
      size: a.size,
      duration: a.duration,
      width: a.width,
      height: a.height,
    }));
  }

  /**
   * Ensures every video clip gets its OWN dedicated HTMLVideoElement
   * so duplicated/split clips never fight over currentTime or playback state.
   */
  getOrCreateClipVideo(clipId: string, assetId: string): HTMLVideoElement | null {
    const existing = this.clipVideos.get(clipId);
    if (existing) return existing;
    const asset = this.assets.get(assetId);
    if (!asset || asset.kind !== 'video') return null;

    const vid = document.createElement('video');
    vid.src = asset.url;
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.crossOrigin = 'anonymous';
    this.clipVideos.set(clipId, vid);
    return vid;
  }

  releaseClipVideo(clipId: string): void {
    const vid = this.clipVideos.get(clipId);
    if (vid) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch {
        // ignore cleanup error
      }
      this.clipVideos.delete(clipId);
    }
  }

  async registerBlob(
    id: string,
    blob: Blob,
    name: string,
    kindHint?: MediaKind
  ): Promise<LoadedAssetRuntime> {
    const existing = this.assets.get(id);
    if (existing) return existing;

    const mimeType = blob.type || inferMime(name);
    const kind: MediaKind = kindHint || inferKind(mimeType, name);
    const url = URL.createObjectURL(blob);

    const runtime: LoadedAssetRuntime = {
      id,
      name,
      mimeType,
      kind,
      size: blob.size,
      url,
      blob,
    };

    if (kind === 'image') {
      const bmp = await createImageBitmap(blob);
      runtime.bitmap = bmp;
      runtime.width = bmp.width;
      runtime.height = bmp.height;
    } else if (kind === 'video') {
      const probe = document.createElement('video');
      probe.src = url;
      probe.muted = true;
      probe.playsInline = true;
      probe.preload = 'auto';
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () => reject(new Error(`Timed out loading video ${name}`)),
          12000
        );
        probe.onloadeddata = () => {
          window.clearTimeout(timer);
          resolve();
        };
        probe.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error(`Browser cannot decode video format: ${name}`));
        };
      });
      runtime.duration =
        Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 5;
      runtime.width = probe.videoWidth || 1280;
      runtime.height = probe.videoHeight || 720;
      try {
        const ab = await this.decodeAudioSafe(blob);
        if (ab) {
          runtime.audioBuffer = ab;
          runtime.peaks = extractWaveformPeaks(ab, 240);
        }
      } catch {
        // video may have no audio track
      }
      probe.removeAttribute('src');
      probe.load();
    } else if (kind === 'audio') {
      const ab = await this.decodeAudio(blob);
      runtime.audioBuffer = ab;
      runtime.duration = ab.duration;
      runtime.peaks = extractWaveformPeaks(ab, 320);
    }

    this.assets.set(id, runtime);
    return runtime;
  }

  private async decodeAudio(blob: Blob): Promise<AudioBuffer> {
    const ctx = this.getAudioContext();
    const arr = await blob.arrayBuffer();
    return ctx.decodeAudioData(arr);
  }

  private async decodeAudioSafe(blob: Blob): Promise<AudioBuffer | null> {
    try {
      return await this.decodeAudio(blob);
    } catch {
      return null;
    }
  }

  disposeAsset(id: string): void {
    const a = this.assets.get(id);
    if (!a) return;
    URL.revokeObjectURL(a.url);
    if (a.bitmap && typeof a.bitmap.close === 'function') {
      try {
        a.bitmap.close();
      } catch {
        // ignore
      }
    }
    this.assets.delete(id);
  }

  clearAll(): void {
    for (const clipId of Array.from(this.clipVideos.keys())) {
      this.releaseClipVideo(clipId);
    }
    for (const id of Array.from(this.assets.keys())) {
      this.disposeAsset(id);
    }
  }
}

export const mediaRegistry = new MediaRegistry();

export function inferMime(name: string): string {
  const n = name.toLowerCase();
  if (n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'image/jpeg';
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.webp')) return 'image/webp';
  if (n.endsWith('.mp4') || n.endsWith('.m4v')) return 'video/mp4';
  if (n.endsWith('.mov')) return 'video/quicktime';
  if (n.endsWith('.webm')) return 'video/webm';
  if (n.endsWith('.mp3')) return 'audio/mpeg';
  if (n.endsWith('.wav')) return 'audio/wav';
  if (n.endsWith('.m4a') || n.endsWith('.aac')) return 'audio/mp4';
  if (n.endsWith('.ogg')) return 'audio/ogg';
  return 'application/octet-stream';
}

export function inferKind(mimeType: string, name: string): MediaKind {
  const n = name.toLowerCase();
  if (mimeType.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|avif)$/.test(n)) {
    return 'image';
  }
  if (mimeType.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/.test(n)) {
    return 'video';
  }
  return 'audio';
}

export function extractWaveformPeaks(buffer: AudioBuffer, bars = 240): number[] {
  const ch = buffer.getChannelData(0);
  if (!ch.length) return [];
  const step = Math.max(1, Math.floor(ch.length / bars));
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    const start = i * step;
    if (start >= ch.length) break;
    const end = Math.min(ch.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(ch[j]);
      if (v > max) max = v;
    }
    out.push(Number(max.toFixed(3)));
  }
  return out;
}

/**
 * Reliable async seek that waits for `seeked` event with a safety timeout,
 * eliminating stale-frame glitches during paused scrubbing and export.
 */
export function seekVideoElement(
  vid: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 240
): Promise<void> {
  const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 9999;
  const clamped = Math.max(0, Math.min(dur - 0.01, targetTime));
  if (Math.abs(vid.currentTime - clamped) < 0.025 && vid.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      vid.removeEventListener('seeked', finish);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    vid.addEventListener('seeked', finish, { once: true });
    try {
      vid.currentTime = clamped;
    } catch {
      finish();
    }
  });
}
