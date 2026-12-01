import { ALL_MOTIONS, ALL_TRANSITIONS, TEMPLATES_LIBRARY } from '../data/presets';
import type {
  AudioClip,
  AudioVolumeKeyframe,
  ClipKeyframe,
  ComputedTimelineClip,
  EasingType,
  ProjectSettings,
  VisualClip,
} from '../types/editor';

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const easeInOut = (p: number) =>
  p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

export function applyEasing(t: number, easing: EasingType = 'easeInOut'): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return x;
    case 'easeIn':
      return x * x * x;
    case 'easeOut':
      return 1 - Math.pow(1 - x, 3);
    case 'spring': {
      if (x === 0 || x === 1) return x;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    case 'easeInOut':
    default:
      return easeInOut(x);
  }
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatTimePrecise(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const secs = (s % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${secs}`;
}

export function formatTimecodeSMPTE(sec: number, fps = 30): string {
  const s = Math.max(0, sec);
  const totalFrames = Math.floor(s * fps);
  const frames = totalFrames % fps;
  const totalSecs = Math.floor(s);
  const secs = totalSecs % 60;
  const mins = Math.floor(totalSecs / 60) % 60;
  const hrs = Math.floor(totalSecs / 3600);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
    secs
  ).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function evaluateSpeedCurveProgress(
  points: Array<{ t: number; v: number }> | undefined,
  p: number
): number {
  const clampedP = clamp(p, 0, 1);
  if (!points || points.length < 2) return clampedP;
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const steps = 32;
  let totalArea = 0;
  let targetArea = 0;
  const sampleAt = (u: number) => {
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (u <= b.t || i === sorted.length - 2) {
        const span = Math.max(0.0001, b.t - a.t);
        const k = clamp((u - a.t) / span, 0, 1);
        return clamp(a.v + (b.v - a.v) * k, 0.1, 8);
      }
    }
    return 1;
  };
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps;
    const u1 = (i + 1) / steps;
    const val = sampleAt((u0 + u1) / 2);
    const seg = val / steps;
    totalArea += seg;
    if (u1 <= clampedP) {
      targetArea += seg;
    } else if (u0 < clampedP) {
      targetArea += val * (clampedP - u0);
    }
  }
  return totalArea > 0 ? clamp(targetArea / totalArea, 0, 1) : clampedP;
}

export function interpolateClipKeyframes(
  clip: VisualClip,
  normT: number
): {
  scale: number;
  posX: number;
  posY: number;
  rotation: number;
  opacity: number;
} {
  const base = {
    scale: clip.scale ?? 1,
    posX: clip.posX ?? 0,
    posY: clip.posY ?? 0,
    rotation: clip.rotation ?? 0,
    opacity: clip.opacity ?? 100,
  };
  const kfs: ClipKeyframe[] | undefined = clip.keyframes;
  if (!kfs || !kfs.length) return base;

  const sorted = [...kfs].sort((a, b) => a.t - b.t);
  const p = clamp(normT, 0, 1);

  if (sorted.length === 1 || p <= sorted[0].t) {
    const k = sorted[0];
    return {
      scale: k.scale,
      posX: k.posX,
      posY: k.posY,
      rotation: k.rotation,
      opacity: k.opacity,
    };
  }
  const last = sorted[sorted.length - 1];
  if (p >= last.t) {
    return {
      scale: last.scale,
      posX: last.posX,
      posY: last.posY,
      rotation: last.rotation,
      opacity: last.opacity,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.t && p <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const u = easeInOut((p - a.t) / span);
      return {
        scale: a.scale + (b.scale - a.scale) * u,
        posX: a.posX + (b.posX - a.posX) * u,
        posY: a.posY + (b.posY - a.posY) * u,
        rotation: a.rotation + (b.rotation - a.rotation) * u,
        opacity: a.opacity + (b.opacity - a.opacity) * u,
      };
    }
  }
  return base;
}

export function interpolateAudioVolumeKeyframes(
  keyframes: AudioVolumeKeyframe[] | undefined,
  normT: number,
  fallbackVol: number
): number {
  if (!keyframes || !keyframes.length) return fallbackVol;
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  const p = clamp(normT, 0, 1);
  if (p <= sorted[0].t) return sorted[0].v;
  if (p >= sorted[sorted.length - 1].t) return sorted[sorted.length - 1].v;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.t && p <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      return a.v + (b.v - a.v) * ((p - a.t) / span);
    }
  }
  return fallbackVol;
}

export function interpolateNumberTrack(
  values: number[] | undefined,
  normT: number
): number {
  if (!values || !values.length) return 0;
  if (values.length === 1) return values[0];
  const p = clamp(normT, 0, 1) * (values.length - 1);
  const idx = Math.min(values.length - 2, Math.floor(p));
  const frac = p - idx;
  return values[idx] + (values[idx + 1] - values[idx]) * easeInOut(frac);
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

function pick(list: string[], i: number, sd: number): string {
  let st = 3;
  while (gcd(st, list.length) > 1) st++;
  return list[(i * st + sd) % list.length];
}

export function getVoiceDuration(audioClips: AudioClip[]): number {
  const voiceClips = audioClips.filter((a) => a.track === 0 && !a.muted);
  if (!voiceClips.length) return 0;
  return voiceClips.reduce(
    (max, a) => Math.max(max, Math.max(0, a.startOffset + a.delay) + a.dur),
    0
  );
}

export function getTotalDuration(
  visualClips: VisualClip[],
  audioClips: AudioClip[],
  settings: ProjectSettings
): number {
  const mainClips = visualClips.filter((c) => c.track === 0);
  const v1Sum = mainClips.reduce((acc, c) => acc + c.dur, 0);
  const voiceDur = getVoiceDuration(audioClips);
  if (voiceDur > 0 && settings.fitToVoice && mainClips.length > 0) {
    return voiceDur;
  }
  const overlayEnd = visualClips
    .filter((c) => c.track === 1)
    .reduce((max, c) => Math.max(max, c.startTime + c.dur), 0);
  return Math.max(v1Sum, overlayEnd, voiceDur > 0 && mainClips.length === 0 ? voiceDur : 0);
}

export function computeV1Timeline(
  visualClips: VisualClip[],
  audioClips: AudioClip[],
  settings: ProjectSettings,
  seed: number
): ComputedTimelineClip[] {
  const mainClips = visualClips.filter((c) => c.track === 0);
  if (!mainClips.length) return [];

  const totalV1Raw = mainClips.reduce((acc, c) => acc + c.dur, 0) || 1;
  const voiceDur = getVoiceDuration(audioClips);
  const targetD =
    voiceDur > 0 && settings.fitToVoice ? voiceDur : totalV1Raw;
  const k = targetD / totalV1Raw;

  const tpl = TEMPLATES_LIBRARY.find((t) => t.id === settings.templateId);
  const lm = tpl?.mot?.length ? tpl.mot : ALL_MOTIONS;
  const lt = tpl?.tr?.length ? tpl.tr : ALL_TRANSITIONS;

  let t = 0;
  let pf = '';
  let pt = '';

  return mainClips.map((clip, i) => {
    let fx = clip.fx === 'auto' ? pick(lm, i, seed) : clip.fx;
    let tr = clip.tr === 'auto' ? pick(lt, i, seed + 1) : clip.tr;
    if (clip.fx === 'auto' && fx === pf && lm.length > 1) {
      fx = lm[(lm.indexOf(fx) + 1) % lm.length];
    }
    if (clip.tr === 'auto' && tr === pt && lt.length > 1) {
      tr = lt[(lt.indexOf(tr) + 1) % lt.length];
    }
    pf = fx;
    pt = tr;
    const d = Math.max(0.25, clip.dur * k);
    const out: ComputedTimelineClip = {
      clip,
      index: i,
      a: t,
      b: t + d,
      d,
      fx,
      tr,
    };
    t += d;
    return out;
  });
}

export function computeCanvasDims(
  settings: ProjectSettings,
  overrideShortSide?: number
): [number, number] {
  const shortSide = overrideShortSide || Number(settings.quality) || 720;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

  switch (settings.aspectRatio) {
    case '9:16':
      return [even(shortSide), even((shortSide * 16) / 9)];
    case '1:1':
      return [even(shortSide), even(shortSide)];
    case '4:5':
      return [even(shortSide), even((shortSide * 5) / 4)];
    case 'custom': {
      const cw = Math.max(320, settings.customWidth || 1280);
      const ch = Math.max(320, settings.customHeight || 720);
      if (overrideShortSide) {
        const ratio = cw / ch;
        return ratio >= 1
          ? [even(overrideShortSide * ratio), even(overrideShortSide)]
          : [even(overrideShortSide), even(overrideShortSide / ratio)];
      }
      return [even(cw), even(ch)];
    }
    case '16:9':
    default:
      return [even((shortSide * 16) / 9), even(shortSide)];
  }
}

export interface DetectedExportFormat {
  mimeType: string;
  container: 'MP4' | 'WEBM';
  ext: 'mp4' | 'webm';
  isMp4Supported: boolean;
  codecLabel: string;
}

export function detectExportFormat(): DetectedExportFormat {
  if (typeof window === 'undefined' || !window.MediaRecorder) {
    return {
      mimeType: '',
      container: 'WEBM',
      ext: 'webm',
      isMp4Supported: false,
      codecLabel: 'MediaRecorder unavailable in this browser',
    };
  }

  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.4D401E,mp4a.40.2',
    'video/mp4;codecs=h264,aac',
    'video/mp4',
  ];
  for (const m of mp4Candidates) {
    if (MediaRecorder.isTypeSupported(m)) {
      return {
        mimeType: m,
        container: 'MP4',
        ext: 'mp4',
        isMp4Supported: true,
        codecLabel: m,
      };
    }
  }

  const webmCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  for (const m of webmCandidates) {
    if (MediaRecorder.isTypeSupported(m)) {
      return {
        mimeType: m,
        container: 'WEBM',
        ext: 'webm',
        isMp4Supported: false,
        codecLabel: m,
      };
    }
  }

  return {
    mimeType: '',
    container: 'WEBM',
    ext: 'webm',
    isMp4Supported: false,
    codecLabel: 'Default browser MediaRecorder container',
  };
}

export function check4KCapability(): { supported: boolean; reason: string } {
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  if (mem !== undefined && mem < 4) {
    return {
      supported: false,
      reason: `Device reports ${mem} GB RAM; 4K browser encoding requires >= 4 GB RAM.`,
    };
  }
  if (cores < 4) {
    return {
      supported: false,
      reason: `Device reports ${cores} CPU threads; 4K canvas encoding may drop frames.`,
    };
  }
  return {
    supported: true,
    reason: 'Device meets minimum 4K browser encoding requirements.',
  };
}
